// 3D build replays on the website: one build's page (/b/<id>), the theme inspiration board (/themes),
// the profile's public builds, and the Account page's "My builds" and AI-training setting.
// Kept apart from app.js so the two can change independently; app.js imports these.
import { app, esc, num, percent, ordinal, avatar, get, request, go, API, MODES } from "./app.js";
import { loadReplay, mountViewer, drawThumbnail } from "./replay.js";

const VISIBILITY = {
  private: { label: "Private", help: "Only you can see it" },
  unlisted: { label: "Unlisted", help: "Anyone with the link" },
  public: { label: "Public", help: "On your profile and the theme board" },
};

function dateLabel(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function themeUrl(theme) {
  return "/themes/" + encodeURIComponent(String(theme ?? "").trim().toLowerCase());
}

function resultLine(b) {
  const parts = [MODES[b.mode] ?? b.mode];
  if (b.placement) parts.push(`${ordinal(b.placement)}${b.players ? ` of ${b.players}` : ""}`);
  if (b.score != null) parts.push(`${num(b.score)} points`);
  return parts.join(" · ");
}

// ---------------------------------------------------------------- thumbnails

const thumbCache = new Map();

/** Draws each canvas[data-replay] once it scrolls into view. */
function fillThumbnails(root) {
  const canvases = root.querySelectorAll("canvas[data-replay]");
  const draw = async (canvas) => {
    const id = canvas.dataset.replay;
    try {
      if (!thumbCache.has(id)) thumbCache.set(id, loadReplay(API, id));
      drawThumbnail(canvas, await thumbCache.get(id));
    } catch {
      thumbCache.delete(id);
      canvas.classList.add("thumb-failed");
    }
  };
  if (!("IntersectionObserver" in window)) { canvases.forEach(draw); return; }
  const seen = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      seen.unobserve(e.target);
      draw(e.target);
    }
  }, { rootMargin: "200px" });
  canvases.forEach((c) => seen.observe(c));
}

function buildCard(b, { showOwner = true, showTheme = false } = {}) {
  return `
    <a class="build-card" href="/b/${esc(b.id)}" data-link>
      <canvas class="build-thumb" data-replay="${esc(b.id)}" width="320" height="240" aria-hidden="true"></canvas>
      <span class="build-card-text">
        ${showTheme ? `<b>${esc(b.theme ?? "No theme")}</b>` : ""}
        ${showOwner && b.owner ? `<span class="build-owner"><img src="${avatar(b.owner.uuid, 16)}" alt="" width="16" height="16"> ${esc(b.owner.name)}</span>` : ""}
        <span class="muted">${esc(resultLine(b))}${b.crowdScore != null ? ` · crowd ${percent(b.crowdScore, 0)}` : ""}</span>
      </span>
    </a>`;
}

// ---------------------------------------------------------------- /b/<id>

export async function buildPage(id) {
  document.title = "Build · Better Battle";
  app.innerHTML = `<div class="loading" style="height:520px"></div>`;
  let b;
  try {
    b = await get("/replays/" + encodeURIComponent(id));
  } catch (err) {
    app.innerHTML = `<div class="card empty">${err.status === 404
      ? "This build doesn't exist, or its owner keeps it private."
      : "Couldn't load this build. Try again in a moment."} <a href="/themes" data-link>See the theme board</a></div>`;
    return;
  }
  const theme = b.theme ?? "No theme";
  document.title = `${theme} · Better Battle`;
  app.innerHTML = `
    <section class="intro build-intro">
      <div>
        <h1>${esc(theme)}</h1>
        <p>${b.owner ? `Built by <a href="/p/${esc(b.owner.name)}" data-link>${esc(b.owner.name)}</a> · ` : ""}${dateLabel(b.playedAt)}</p>
      </div>
      <div class="tags">
        <span class="chip">${esc(MODES[b.mode] ?? b.mode)}</span>
        ${b.placement ? `<span class="chip">${ordinal(b.placement)}${b.players ? ` of ${b.players}` : ""}</span>` : ""}
        ${b.score != null ? `<span class="chip">${num(b.score)} points</span>` : ""}
        ${b.crowdScore != null ? `<span class="chip pink">Crowd score ${percent(b.crowdScore)}</span>` : ""}
      </div>
    </section>

    <section class="card viewer-card">
      <div class="viewer-wrap">
        <canvas class="viewer" id="viewer" tabindex="0" aria-label="3D view of the build. Drag or use the arrow keys to turn it, scroll or + and - to zoom."></canvas>
        <p class="viewer-hint muted" id="viewer-hint">Loading the blocks…</p>
      </div>
      <div class="viewer-tools">
        <label class="layer-field">
          <span>Layers</span>
          <input type="range" id="layer" min="0" max="${Math.max(0, b.size[1] - 1)}" value="${Math.max(0, b.size[1] - 1)}" aria-label="Show layers up to">
          <output id="layer-out">all</output>
        </label>
        <button class="btn small" id="view-reset" type="button">Reset view</button>
        <button class="btn small" id="view-spin" type="button" aria-pressed="true">Turning</button>
        <span class="muted">${num(b.blockCount)} blocks · ${b.size.join(" × ")}</span>
      </div>
    </section>

    <section class="card share-card-row">
      <div>
        <h2 class="minor">${b.visibility === "private" ? "Only you can see this build" : "Share this build"}</h2>
        <p class="sub">${esc(VISIBILITY[b.visibility].help)}.${b.theme ? ` <a href="${themeUrl(b.theme)}" data-link>How others built ${esc(theme)}</a>` : ""}</p>
      </div>
      <div class="form-row">
        ${b.mine ? visibilityPicker(b) : ""}
        <button class="btn primary" id="share-build" type="button" ${b.visibility === "private" ? "disabled" : ""}>Copy link</button>
        ${b.mine ? `<button class="btn danger small" id="delete-build" type="button">Delete</button>` : ""}
      </div>
    </section>`;

  let viewer = null;
  try {
    const replay = await loadReplay(API, b.id);
    const canvas = document.getElementById("viewer");
    if (!canvas) return;   // left the page while loading
    viewer = mountViewer(canvas, replay);
    const hint = document.getElementById("viewer-hint");
    if (viewer) {
      hint.textContent = "Drag to turn · scroll to zoom";
    } else {
      // no WebGL: a flat picture instead
      const flat = document.createElement("canvas");
      flat.className = "viewer";
      flat.width = 960; flat.height = 640;
      canvas.replaceWith(flat);
      drawThumbnail(flat, replay);
      hint.textContent = "Your browser can't show 3D, so this is a flat picture.";
      document.querySelector(".viewer-tools")?.setAttribute("hidden", "");
    }
  } catch {
    document.getElementById("viewer-hint").textContent = "Couldn't load the blocks.";
  }
  const layer = document.getElementById("layer"), out = document.getElementById("layer-out");
  layer?.addEventListener("input", () => {
    const v = Number(layer.value);
    out.textContent = v >= Number(layer.max) ? "all" : `up to ${v + 1}`;
    viewer?.setLayer(v);
  });
  document.getElementById("view-reset")?.addEventListener("click", () => viewer?.reset());
  const spin = document.getElementById("view-spin");
  spin?.addEventListener("click", () => {
    const on = spin.getAttribute("aria-pressed") !== "true";
    spin.setAttribute("aria-pressed", String(on));
    spin.textContent = on ? "Turning" : "Still";
    viewer?.spin(on);
  });
  document.getElementById("viewer")?.addEventListener("pointerdown", () => {
    spin?.setAttribute("aria-pressed", "false");
    if (spin) spin.textContent = "Still";
  });

  document.getElementById("share-build").addEventListener("click", async (e) => {
    const url = `${location.origin}/b/${b.id}`;
    try {
      if (navigator.share) await navigator.share({ title: `${theme} on Better Battle`, url });
      else { await navigator.clipboard.writeText(url); e.target.textContent = "Link copied"; }
    } catch { /* closed the share sheet */ }
  });
  if (b.mine) {
    wireVisibility(app, () => buildPage(b.id));
    document.getElementById("delete-build").addEventListener("click", async () => {
      if (!confirm("Delete this build for good? It can't be brought back.")) return;
      await request("DELETE", "/me/replays/" + encodeURIComponent(b.id));
      go("/account");
    });
  }
}

function visibilityPicker(b) {
  return `
    <label class="visibility-field">
      <span class="sr-only">Who can see it (private: only you, unlisted: anyone with the link, public: your profile and the theme board)</span>
      <select data-visibility="${esc(b.id)}">
        ${Object.entries(VISIBILITY).map(([k, v]) => `<option value="${k}"${k === b.visibility ? " selected" : ""} title="${esc(v.help)}">${v.label}</option>`).join("")}
      </select>
    </label>`;
}

function wireVisibility(root, after) {
  root.querySelectorAll("select[data-visibility]").forEach((select) => {
    select.addEventListener("change", async () => {
      select.disabled = true;
      try {
        await request("PUT", "/me/replays/" + encodeURIComponent(select.dataset.visibility), { visibility: select.value });
        after?.(select.value);
      } catch {
        alert("Couldn't change who can see it. Try again.");
      } finally {
        select.disabled = false;
      }
    });
  });
}

// ---------------------------------------------------------------- /themes

export async function themesPage() {
  document.title = "Themes · Better Battle";
  const q = new URLSearchParams(location.search).get("q") ?? "";
  app.innerHTML = `
    <section class="intro">
      <h1>Theme board</h1>
      <p>How other players built each theme: the best-scored public builds, in 3D. Only builds their owners made public show up here.</p>
    </section>
    <form class="card theme-search" id="theme-search" role="search">
      <label for="theme-q" class="sr-only">Search themes</label>
      <input id="theme-q" name="q" placeholder="Search themes, like Pirates" value="${esc(q)}" maxlength="60" autocomplete="off">
      <button class="btn primary" type="submit">Search</button>
    </form>
    <section id="theme-list"><div class="loading" style="height:320px"></div></section>`;

  const list = document.getElementById("theme-list");
  const load = async (query) => {
    list.innerHTML = `<div class="loading" style="height:320px"></div>`;
    let themes = [];
    try {
      themes = await get("/themes" + (query ? "?q=" + encodeURIComponent(query) : ""));
    } catch {
      list.innerHTML = `<div class="card empty">Couldn't load the themes. Try again in a moment.</div>`;
      return;
    }
    if (!themes.length) {
      list.innerHTML = `<div class="card empty">${query
        ? `No public builds for "${esc(query)}" yet.`
        : "No public builds yet. Share one of yours from your Account page."}</div>`;
      return;
    }
    list.innerHTML = `<div class="build-grid">${themes.map((t) => `
      <a class="build-card" href="/themes/${encodeURIComponent(t.key)}" data-link>
        <canvas class="build-thumb" data-replay="${esc(t.topId)}" width="320" height="240" aria-hidden="true"></canvas>
        <span class="build-card-text">
          <b>${esc(t.theme)}</b>
          <span class="muted">${num(t.builds)} ${t.builds === 1 ? "build" : "builds"} by ${num(t.builders)} ${t.builders === 1 ? "player" : "players"}</span>
        </span>
      </a>`).join("")}</div>`;
    fillThumbnails(list);
  };
  document.getElementById("theme-search").addEventListener("submit", (e) => {
    e.preventDefault();
    const value = document.getElementById("theme-q").value.trim();
    history.replaceState(null, "", "/themes" + (value ? "?q=" + encodeURIComponent(value) : ""));
    load(value);
  });
  load(q.trim());
}

export async function themePage(key) {
  const decoded = decodeURIComponent(key);
  document.title = "Theme · Better Battle";
  app.innerHTML = `<div class="loading" style="height:420px"></div>`;
  let t;
  try {
    t = await get("/themes/" + encodeURIComponent(decoded));
  } catch (err) {
    app.innerHTML = `<div class="card empty">${err.status === 404
      ? `No public builds for "${esc(decoded)}" yet.` : "Couldn't load this theme."} <a href="/themes" data-link>All themes</a></div>`;
    return;
  }
  document.title = `${t.theme} · Themes · Better Battle`;
  app.innerHTML = `
    <section class="intro">
      <p class="sub"><a href="/themes" data-link>Theme board</a></p>
      <h1>How others built ${esc(t.theme)}</h1>
      <p>The best-scored public builds for this theme, one per player, ranked by crowd score: the share of the
        most votes the lobby could have given. ${num(t.total)} public ${t.total === 1 ? "build" : "builds"} in all.</p>
    </section>
    <div class="build-grid">${t.builds.map((b) => buildCard(b)).join("")}</div>`;
  fillThumbnails(app);
}

// ---------------------------------------------------------------- profile: public builds

export function profileBuildsSection() {
  return `<section class="card" id="profile-builds" hidden></section>`;
}

export async function loadProfileBuilds(name) {
  const card = document.getElementById("profile-builds");
  if (!card) return;
  let builds = [];
  try { builds = await get("/players/" + encodeURIComponent(name) + "/replays"); } catch { return; }
  if (!builds.length || !document.body.contains(card)) return;
  card.hidden = false;
  card.innerHTML = `
    <div class="card-head"><div><h2>Builds</h2><p class="sub">Shared in 3D</p></div></div>
    <div class="build-grid small">${builds.map((b) => buildCard(b, { showOwner: false, showTheme: true })).join("")}</div>`;
  fillThumbnails(card);
}

// ---------------------------------------------------------------- Account: my builds, AI training

export function accountBuildsSections() {
  return `
    <section class="card" id="my-builds-card"></section>
    <section class="card" id="ai-consent-card"></section>`;
}

export async function setUpAccountBuilds() {
  const card = document.getElementById("my-builds-card");
  if (!card) return;
  card.innerHTML = `<h2>My builds</h2><div class="loading" style="height:120px"></div>`;
  let builds = [];
  try { builds = await get("/me/replays"); } catch { card.innerHTML = `<h2>My builds</h2><p class="muted">Couldn't load your builds.</p>`; }
  if (document.body.contains(card)) {
    card.innerHTML = `
      <div class="card-head">
        <div>
          <h2>My builds</h2>
          <p class="sub">The mod saves your own plot after each Solo, Teams and Pro round. Every build starts private.</p>
        </div>
      </div>
      ${builds.length ? `<ul class="my-builds">${builds.map((b) => `
        <li>
          <canvas class="build-thumb mini" data-replay="${esc(b.id)}" width="96" height="72" aria-hidden="true"></canvas>
          <div class="my-build-text">
            <a href="/b/${esc(b.id)}" data-link><b>${esc(b.theme ?? "No theme")}</b></a>
            <span class="muted">${esc(resultLine(b))} · ${dateLabel(b.playedAt)}</span>
          </div>
          ${visibilityPicker(b)}
        </li>`).join("")}</ul>`
        : `<p class="muted">No builds yet. Play a Solo, Teams or Pro game with the mod (version with 3D replays) and
            "Save 3D replays of my builds" on in its Settings, then link your Minecraft account here.</p>`}`;
    wireVisibility(card);
    fillThumbnails(card);
  }
  await renderConsent();
}

async function renderConsent() {
  const card = document.getElementById("ai-consent-card");
  if (!card) return;
  let c;
  try { c = await get("/me/ai-consent"); } catch { card.hidden = true; return; }
  card.innerHTML = `
    <h2>AI training</h2>
    <label class="check-field">
      <input type="checkbox" id="ai-consent"${c.allowed ? " checked" : ""}>
      <span>Allow my builds to be used to train AI models</span>
    </label>
    <p class="sub">Off unless you turn it on, and you can change it at any time. Nothing is trained on builds today.
      If Better Battle ever trains a model, it will only use builds of players who have this on at that time,
      without names. ${c.changedAt ? `Last changed ${new Date(c.changedAt).toLocaleString("en-GB")}.` : "You haven't changed it."}
      <a href="/privacy" data-link>Privacy</a></p>
    <p class="form-error" id="ai-consent-error" role="alert" hidden></p>`;
  const box = document.getElementById("ai-consent");
  box.addEventListener("change", async () => {
    box.disabled = true;
    try {
      await request("PUT", "/me/ai-consent", { allowed: box.checked });
      await renderConsent();
    } catch {
      box.checked = !box.checked;
      box.disabled = false;
      const err = document.getElementById("ai-consent-error");
      err.textContent = "Couldn't save that. Try again.";
      err.hidden = false;
    }
  });
}
