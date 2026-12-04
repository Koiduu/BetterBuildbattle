// A soft tick when the mouse moves onto a top-menu item, each item its own pitch, like a picker wheel.
// Clips: web/sounds/tick-1..8.wav, cut from "UI Picker Wheel Ticks" by Chisper on Pixabay (Pixabay Content
// License, see web/sounds/LICENSE.txt). Rules:
//  - Nothing loads or plays until the visitor has clicked or pressed a key (browsers block sound before that).
//  - Mouse only: never on touch screens, and never for keyboard focus.
//  - Off by default for people who ask for reduced motion; the "Menu sounds" switch in the side menu
//    (web/menu.js) turns it on or off for everyone and remembers the choice.

const KEY = "bb-nav-sounds";
const VOLUME = 0.3;
const COUNT = 8;
const hover = matchMedia("(hover: hover) and (pointer: fine)");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

let ctx = null;
let gain = null;
let buffers = null;
let unlocked = false;
let last = { link: null, at: 0 };

function saved() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

/** On unless the visitor turned it off, or asked for reduced motion and never turned it on. */
function enabled() {
  const choice = saved();
  return choice ? choice === "on" : !reduced.matches;
}

async function load() {
  if (buffers || !window.AudioContext) return;
  ctx = new AudioContext();
  gain = ctx.createGain();
  gain.gain.value = VOLUME;
  gain.connect(ctx.destination);
  buffers = [];
  await Promise.all(Array.from({ length: COUNT }, async (_, i) => {
    try {
      const res = await fetch(`/sounds/tick-${i + 1}.wav`);
      buffers[i] = await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      buffers[i] = null;   // a missing tick just stays quiet
    }
  }));
}

function play(i) {
  const buffer = buffers?.[i % COUNT];
  if (!buffer || ctx.state !== "running") return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(gain);
  source.start();
}

function paintToggle(button) {
  const on = enabled();
  button.setAttribute("aria-pressed", String(on));
  button.title = on ? "Menu sounds: on" : "Menu sounds: off";
  button.setAttribute("aria-label", "Menu sounds");
}

export function navSounds() {
  const nav = document.querySelector(".pills");
  const toggle = document.getElementById("sound-toggle");
  if (!nav) return;

  // Sounds only ever play with a mouse, so the setting is hidden on touch screens.
  const row = toggle?.closest("[data-sound-row]") ?? toggle;
  const showToggle = () => { if (row) row.hidden = !hover.matches; };
  showToggle();
  hover.addEventListener?.("change", showToggle);

  if (toggle) {
    paintToggle(toggle);
    reduced.addEventListener?.("change", () => paintToggle(toggle));
    toggle.addEventListener("click", () => {
      try { localStorage.setItem(KEY, enabled() ? "off" : "on"); } catch { /* private mode: lasts this page */ }
      paintToggle(toggle);
      if (enabled() && unlocked) { void load().then(() => play(3)); }
    });
  }

  const unlock = () => {
    unlocked = true;
    for (const type of ["pointerdown", "keydown"]) removeEventListener(type, unlock, true);
    if (!enabled() || !hover.matches) return;
    void load().then(() => ctx?.state === "suspended" && ctx.resume());
  };
  for (const type of ["pointerdown", "keydown"]) addEventListener(type, unlock, true);

  const links = [...nav.querySelectorAll("a")];
  nav.addEventListener("pointerover", (e) => {
    if (e.pointerType !== "mouse" || !unlocked || !enabled() || !hover.matches) return;
    const link = e.target.closest("a");
    if (!link || link.contains(e.relatedTarget)) return;   // moving within the same item
    const now = performance.now();
    if (link === last.link && now - last.at < 120) return;
    last = { link, at: now };
    if (!buffers) { void load(); return; }
    if (ctx.state === "suspended") void ctx.resume();
    play(links.indexOf(link));
  });
}
