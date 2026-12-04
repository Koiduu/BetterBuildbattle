// The Speed Builders update on the website: patch notes, Speed Builders leaderboards, comparing
// two players, and the profile's weekly challenges, achievement rarity, best times and share card.
// Kept apart from app.js so the two can change independently; app.js imports these.
import { app, esc, num, percent, title, avatar, get, go, me, meReady, NAME_RE } from "./app.js";
import { drawCard, CARD_W, CARD_H } from "./card.js";
import { CARD_THEMES } from "./style-options.js";
import { has } from "./plans.js";
import { latestDownloads } from "./mod-downloads.js";
import { stageAtViewport } from "./motion.js";
import { confirmFeedback, feedbackLabel } from "./button-feedback.js";
import { pageSkeleton } from "./skeleton.js";

export const downloadUrl = (loader) => `/download/${loader}`;

const secs = (ms) => (ms == null ? "–" : (ms / 1000).toFixed(2) + "s");

function dateLabel(iso) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

// ---------------------------------------------------------------- Updates

export async function updatesPage() {
  document.title = "Updates · Better Battle";
  app.innerHTML = pageSkeleton("Updates", { cards: 2, rows: 5, label: "Loading updates" });
  const { updates } = await fetch("/updates.json").then((r) => r.json());
  const downloadSlot = `<div class="update-downloads" data-update-downloads>
    <p class="sub"><a href="/install" data-link>Install guide</a> · Step-by-step setup for both loaders.</p>
  </div>`;
  app.innerHTML = `
    <section class="intro">
      <h1>Updates</h1>
      <p>What's new in the Better Battle mod and on this site. In game, press B and choose What's New.</p>
    </section>
    ${updates.map((u, i) => `
      <section class="card update${i === 0 ? " latest" : ""}">
        <div class="card-head">
          <div>
            <h2>${esc(u.title)}</h2>
            <p class="sub">Version ${esc(u.version)} · ${dateLabel(u.date)}</p>
          </div>
          ${i === 0 ? `<span class="chip pink">Latest</span>` : ""}
        </div>
        ${u.summary ? `<p class="update-summary">${esc(u.summary)}</p>` : ""}
        ${i === 0 ? downloadSlot : ""}
        <div class="update-sections">
          ${(u.sections ?? []).map((s) => `
            <div>
              <h3>${esc(s.heading)}</h3>
              <ul>${s.items.map((it) => `<li>${esc(it)}</li>`).join("")}</ul>
            </div>`).join("")}
        </div>
      </section>`).join("")}
    <section class="card get-mod">
      <div>
        <h2>Get the update</h2>
        <p>Every new feature can be switched off in the mod's Settings screen if you'd rather play normally.</p>
      </div>
      ${downloadSlot}
    </section>`;
  const slots = [...app.querySelectorAll("[data-update-downloads]")];
  const downloads = await latestDownloads();
  const choices = downloads.map(({ loader, version, size }) => `
    <div class="download-choice">
      <a class="btn${loader === "fabric" ? " primary" : ""}" href="${downloadUrl(loader)}" download>
        Download for ${{ fabric: "26.3 (Fabric)", fabric262: "26.2 (Fabric)", fabric261: "26.1 (Fabric)", forge: "1.8.9 (Forge)" }[loader]}
      </a>
      <p class="sub">Latest build v${esc(version)}${size ? ` · ${esc(size)}` : ""}</p>
    </div>`).join("");
  const status = downloads.length === 0 ? "Downloads are temporarily unavailable. "
    : downloads.length === 1 ? "The other loader is temporarily unavailable. " : "";
  for (const slot of slots) {
    slot.innerHTML = `${choices ? `<div class="download-choices">${choices}</div>` : ""}
      <p class="sub">${status}<a href="/install" data-link>Install guide</a> · Step-by-step setup for both loaders.</p>`;
  }
}

// ---------------------------------------------------------------- Install

export function playerJourney(onInstall = false) {
  const chapters = [
    ["Install the mod", "Pick the build for your Minecraft version, then join Hypixel and queue for Build Battle."],
    ["Finish your first game", "The mod saves the match on your computer before syncing. You can look back at the result even if you didn't win."],
    ["Earn your next level", "Games and weekly challenges earn XP toward your Aspiring Level. Press B in-game to see how close you are."],
    ["Unlock achievements", "Your first game earns Aspiring. Later achievements give you a reason to try a new mode or beat a personal best."],
    ["See how far you've climbed", "Link Minecraft to put your Better Battle stats on your profile. The global leaderboard still ranks by Hypixel Build Battle score."],
  ];
  return `
    <section class="card journey" aria-labelledby="journey-title">
      <div class="card-head">
        <div><p class="journey-kicker">THE BETTER BATTLE MOD</p><h2 id="journey-title">From your first plot to the rankings</h2></div>
        ${onInstall ? '<a href="/leaderboard" data-link>View the rankings</a>' : '<a class="btn small primary" href="/install" data-link>Install the mod</a>'}
      </div>
      <ol class="journey-chapters" role="list">
        ${chapters.map(([heading, text], i) => `<li>
          <span class="journey-number" aria-hidden="true">${String(i + 1).padStart(2, "0")}</span>
          <h3>${heading}</h3><p>${text}</p></li>`).join("")}
      </ol>
    </section>`;
}

let journeyObserver;
export function watchJourney(root) {
  journeyObserver?.disconnect();
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
  journeyObserver ??= new IntersectionObserver((entries, observer) => {
    for (const { isIntersecting, target } of entries) {
      if (!isIntersecting) continue;
      target.classList.add("chapter-in");
      observer.unobserve(target);
    }
  }, { threshold: .25 });
  root.querySelectorAll(".journey-chapters li").forEach((chapter) => journeyObserver.observe(chapter));
}

export async function installPage() {
  document.title = "Install · Better Battle";
  const step = (n, html) => `<li><span class="step">${n}</span><div>${html}</div></li>`;
  const ext = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  const tab = (id, label, selected = false) => `<button type="button" role="tab" id="install-tab-${id}"
    data-pick="${id}" aria-controls="install-panel-${id}" aria-selected="${selected}" tabindex="${selected ? 0 : -1}">${label}</button>`;
  app.innerHTML = `
    <section class="intro">
      <h1>Install Better Battle</h1>
      <p>A client-side mod for Hypixel Build Battle. It saves your games, grades your builds, tracks achievements and
        Speed Builders times, and fills in your profile on this site.</p>
      <p><a class="btn" href="https://youtu.be/7j7ssNA2GYo" target="_blank" rel="noopener noreferrer">
        <svg width="14" height="14" viewBox="0 0 8 8" shape-rendering="crispEdges" aria-hidden="true" style="vertical-align:-2px"><path fill="currentColor" d="M1 0h2v1H1zM1 1h3v1H1zM1 2h4v1H1zM1 3h5v2H1zM1 5h4v1H1zM1 6h3v1H1zM1 7h2v1H1z"/></svg>
        Watch the install guide on YouTube</a></p>
    </section>

    <section class="card download-options">
      <h2>Customise your download</h2>
      <label class="option">
        <input type="checkbox" id="opt-online" checked>
        <span><b>Online features</b>
          <span class="muted">Uploads your games to your profile here, and turns on My heads (the custom heads you paint on this site),
            /bb rank, crews, lobbies, voice and teammate pings.</span></span>
      </label>
      <details class="why">
        <summary>Why might I turn this off?</summary>
        <p>To prove the online features are really you, the mod uses Minecraft's own login check: it asks Mojang's session
          server to confirm you own your account, the same handshake every Minecraft server uses when you join. For that,
          the mod hands your game's login token to Minecraft's own code, which sends it <b>only to Mojang</b>
          (<code>sessionserver.mojang.com</code>). Better Battle never sees, stores or sends your token, password or email.</p>
        <p>Some virus scanners and mod checkers flag any mod that touches the login token as a possible "token logger",
          because stealing mods use the same call. If that worries you, turn online features off: the mod then never
          touches the token or talks to Mojang, and keeps your games, achievements and Speed Builders times on your PC only.
          You lose your website profile, My heads, /bb rank, crews, lobbies, voice and teammate pings.</p>
        <p>You can change your mind later in the mod: <b>B → Settings → Online features</b>. The mod's source is on
          <a href="https://github.com/Koiduu/BetterBuildbattle" target="_blank" rel="noopener">GitHub</a> if you want to check.</p>
      </details>
      <p class="sub" id="opt-note" hidden>Your download will start with online features off. It has its own file name and checksum,
        so the checksum below won't match it.</p>
    </section>

    <div class="toggle install-pick" role="tablist" aria-label="Minecraft version">
      ${tab("fabric", "Minecraft 26.3 (Fabric)", true)}
      ${tab("fabric262", "Minecraft 26.2 (Fabric)")}
      ${tab("fabric261", "Minecraft 26.1 (Fabric)")}
      ${tab("forge", "Minecraft 1.8.9 (Forge)")}
    </div>

    <section class="card" role="tabpanel" id="install-panel-fabric" aria-labelledby="install-tab-fabric">
      <h2>Minecraft 26.3 with Fabric</h2>
      <ol class="steps">
        ${step(1, `Install ${ext("https://fabricmc.net/use/installer/", "Fabric Loader")} 0.20.1 or newer for Minecraft 26.3.`)}
        ${step(2, `Download ${ext("https://modrinth.com/mod/fabric-api", "Fabric API")} for 26.3. Better Battle needs it.`)}
        ${step(3, `<a class="btn primary" href="${downloadUrl("fabric")}" data-download="fabric" download>Download Better Battle for Fabric</a>`)}
        ${step(4, `Put both jars in your <code>mods</code> folder, start Minecraft with the Fabric profile and join Hypixel.`)}
      </ol>
      <div class="release-info" data-release-info="fabric"></div>
    </section>

    <section class="card" role="tabpanel" id="install-panel-fabric262" aria-labelledby="install-tab-fabric262" hidden>
      <h2>Minecraft 26.2 with Fabric</h2>
      <ol class="steps">
        ${step(1, `Install ${ext("https://fabricmc.net/use/installer/", "Fabric Loader")} 0.20.1 or newer for Minecraft 26.2.`)}
        ${step(2, `Download ${ext("https://modrinth.com/mod/fabric-api", "Fabric API")} for 26.2. Better Battle needs it.`)}
        ${step(3, `<a class="btn primary" href="${downloadUrl("fabric262")}" data-download="fabric262" download>Download Better Battle for Fabric 26.2</a>`)}
        ${step(4, `Put both jars in your <code>mods</code> folder, start Minecraft with the Fabric profile and join Hypixel.`)}
      </ol>
      <div class="release-info" data-release-info="fabric262"></div>
    </section>

    <section class="card" role="tabpanel" id="install-panel-fabric261" aria-labelledby="install-tab-fabric261" hidden>
      <h2>Minecraft 26.1 with Fabric</h2>
      <ol class="steps">
        ${step(1, `Install ${ext("https://fabricmc.net/use/installer/", "Fabric Loader")} 0.20.1 or newer for Minecraft 26.1.`)}
        ${step(2, `Download ${ext("https://modrinth.com/mod/fabric-api", "Fabric API")} for 26.1. Better Battle needs it.`)}
        ${step(3, `<a class="btn primary" href="${downloadUrl("fabric261")}" data-download="fabric261" download>Download Better Battle for Fabric 26.1</a>`)}
        ${step(4, `Put both jars in your <code>mods</code> folder, start Minecraft with the Fabric profile and join Hypixel.`)}
      </ol>
      <div class="release-info" data-release-info="fabric261"></div>
    </section>

    <section class="card" role="tabpanel" id="install-panel-forge" aria-labelledby="install-tab-forge" hidden>
      <h2>Minecraft 1.8.9 with Forge</h2>
      <ol class="steps">
        ${step(1, `Install ${ext("https://files.minecraftforge.net/net/minecraftforge/forge/index_1.8.9.html", "Forge")} 11.15.1.2318 for Minecraft 1.8.9.`)}
        ${step(2, `<a class="btn primary" href="${downloadUrl("forge")}" data-download="forge" download>Download Better Battle for Forge</a>`)}
        ${step(3, `Put the jar in your <code>mods</code> folder, start Minecraft with the Forge profile and join Hypixel.`)}
      </ol>
      <div class="release-info" data-release-info="forge"></div>
    </section>

    <p id="download-status" class="sub" role="status" hidden></p>

    <p class="sub">Works with the official launcher, Prism, MultiMC and other launchers that load Fabric or Forge mods.
      Clients with their own mod system may not load it.</p>

    ${playerJourney(true)}

    <div class="cols even">
      <section class="card">
        <h2>Once you're in</h2>
        <ul class="plain ticks">
          <li>Press <b>B</b> (or type <code>/bb</code>) for your level, achievements, weekly challenges and last game.</li>
          <li>To claim your profile here: <a href="/account" data-link>open Account</a>, get a code and run <code>/bb link &lt;code&gt;</code>.</li>
          <li>Don't want the extras? <b>Settings</b> in the B menu switches each one off.</li>
        </ul>
      </section>
      <section class="card">
        <h2>Is it fair play?</h2>
        <p class="muted">Better Battle only reads chat, the scoreboard and your own clicks. It never presses anything for you,
          never shows where blocks go and never helps you guess. Whether a mod is allowed is up to Hypixel, so check their
          rules on allowed modifications. You use any mod at your own risk.</p>
      </section>
    </div>

    <p class="muted">Stuck? See <a href="/support" data-link>Support</a>. Curious what changed? See <a href="/updates" data-link>Updates</a>.</p>`;

  watchJourney(app);
  const online = app.querySelector("#opt-online");
  const applyOptions = () => {
    for (const a of app.querySelectorAll("[data-download]")) {
      a.href = downloadUrl(a.dataset.download) + (online.checked ? "" : "?online=0");
    }
    app.querySelector("#opt-note").hidden = online.checked;
  };
  online.addEventListener("change", applyOptions);
  applyOptions();
  const picker = app.querySelector(".install-pick");
  const tabs = [...picker.querySelectorAll("button")];
  const select = (tab) => {
    if (tab.getAttribute("aria-selected") === "true") return;
    for (const other of tabs) {
      const selected = other === tab;
      other.setAttribute("aria-selected", String(selected));
      other.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(other.getAttribute("aria-controls"));
      panel.hidden = !selected;
      panel.classList.toggle("install-enter", selected);
    }
  };
  picker.addEventListener("click", (e) => {
    const tab = e.target.closest("button");
    if (tab) select(tab);
  });
  picker.addEventListener("keydown", (e) => {
    const i = tabs.indexOf(e.target);
    if (i < 0 || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const j = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1
      : (i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    tabs[j].focus();
    select(tabs[j]);
  });

  const status = app.querySelector("#download-status");
  const unavailable = () => {
    if (!status.isConnected) return;
    status.hidden = false;
    status.innerHTML = `Downloads are temporarily unavailable. Please try again later or visit <a href="/support" data-link>Support</a>.`;
  };
  try {
    const response = await fetch("/bb/v1/mod/latest");
    if (!response.ok) throw new Error("Release details unavailable");
    const release = await response.json();
    if (!status.isConnected) return;
    for (const loader of ["fabric", "fabric262", "fabric261", "forge"]) {
      const info = app.querySelector(`[data-release-info="${loader}"]`);
      const asset = release[loader];
      if (!asset) {
        info.innerHTML = `<p class="sub">This download is temporarily unavailable.</p>`;
        continue;
      }
      const version = esc(release.version || asset.version);
      const built = release.builtAt && Number.isFinite(Date.parse(release.builtAt))
        ? dateLabel(release.builtAt)
        : "unknown date";
      info.innerHTML = `<p class="sub">Version ${version} · built ${esc(built)}</p>`;
      if (!asset.sha256) {
        info.innerHTML += `<p class="sub">SHA-256 checksum unavailable; this download cannot be verified.</p>`;
        continue;
      }
      info.innerHTML += `
        <details>
          <summary>Check the file</summary>
          <p>SHA-256: <code>${esc(asset.sha256)}</code></p>
          <p>Windows: <code>certutil -hashfile ${esc(asset.file)} SHA256</code></p>
          <p>macOS/Linux: <code>shasum -a 256 ${esc(asset.file)}</code></p>
        </details>`;
    }
  } catch {
    unavailable();
  }
}

// ---------------------------------------------------------------- Speed Builders

/** "World records" or "Only me" on the Speed Builders pages. Remembered in this browser. */
const SPB_VIEW_KEY = "bb_spb_view";
function spbView() {
  try { return localStorage.getItem(SPB_VIEW_KEY) === "me" ? "me" : "wr"; } catch { return "wr"; }
}
function setSpbView(view) {
  try { localStorage.setItem(SPB_VIEW_KEY, view); } catch {}
}
function spbViewToggle(view) {
  return `<div class="toggle" role="group" aria-label="Show">
      <button type="button" data-spb-view="wr" aria-pressed="${view === "wr"}">World records</button>
      <button type="button" data-spb-view="me" aria-pressed="${view === "me"}">Only me</button>
    </div>`;
}
function bindSpbToggle(rerender) {
  app.querySelectorAll("[data-spb-view]").forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.spbView === spbView()) return;
    setSpbView(b.dataset.spbView);
    rerender();
  }));
}
/** Why "Only me" has nothing to show, or null when it can. */
function onlyMeBlocked() {
  if (!me) return `<a href="/login" data-link>Log in</a> to see only your own times.`;
  if (!me.minecraft) return `<a href="/account" data-link>Link your Minecraft account</a> to see only your own times.`;
  return null;
}

export async function speedBuildersPage() {
  document.title = "Speed Builders · Better Battle";
  const view = spbView();
  app.innerHTML = `
    <section class="card">
      <div class="card-head">
        <div>
          <h2>${view === "me" ? "My Speed Builders times" : "Speed Builders records"}</h2>
          <p class="sub">${view === "me" ? "Your fastest Perfect Build on every build you've finished" : "The fastest Perfect Build on every build, from players using Better Battle"}</p>
        </div>
        ${spbViewToggle(view)}
      </div>
      <div id="spb-body"><div class="loading" style="height:360px"></div></div>
    </section>`;
  bindSpbToggle(speedBuildersPage);
  const body = document.getElementById("spb-body");
  if (view === "me") {
    await meReady;
    const blocked = onlyMeBlocked();
    if (blocked) { body.innerHTML = `<div class="empty">${blocked}</div>`; return; }
    const rows = await get(`/players/${encodeURIComponent(me.minecraft.name)}/spb-bests`).catch(() => []);
    if (!document.body.contains(body)) return;
    body.innerHTML = rows.length
      ? `<div class="table-scroll"><table>
          <thead><tr><th>Build</th><th class="right">Your best</th><th class="right">Set</th></tr></thead>
          <tbody>${rows.map((b) => `
            <tr>
              <td><a href="/speed-builders/${esc(b.build)}" data-link><b>${esc(b.name)}</b></a></td>
              <td class="right num">${secs(b.timeMs)}</td>
              <td class="right muted">${dateLabel(b.setAt)}</td>
            </tr>`).join("")}</tbody>
        </table></div>`
      : `<div class="empty">No times yet. They appear once you finish a Speed Builders round with a Perfect Build while using the mod.</div>`;
    return;
  }
  const builds = await get("/spb/builds");
  if (!document.body.contains(body)) return;
  body.innerHTML = builds.length
    ? `<div class="table-scroll"><table>
        <thead><tr><th>Build</th><th class="right">Record</th><th>Held by</th><th class="right">Players</th></tr></thead>
        <tbody>${builds.map((b) => `
          <tr>
            <td><a href="/speed-builders/${esc(b.build)}" data-link><b>${esc(b.name)}</b></a></td>
            <td class="right num">${secs(b.timeMs)}</td>
            <td>${b.holder ? `<a class="player" href="/p/${esc(b.holder)}" data-link>${esc(b.holder)}</a>` : "–"}</td>
            <td class="right">${num(b.players)}</td>
          </tr>`).join("")}</tbody>
      </table></div>`
    : `<div class="empty">No records yet. They appear as Better Battle players finish Speed Builders rounds.</div>`;
}

export async function speedBuildPage(id) {
  document.title = "Speed Builders · Better Battle";
  app.innerHTML = pageSkeleton();
  let board;
  try {
    [board] = await Promise.all([get("/spb/builds/" + encodeURIComponent(id)), meReady]);
  } catch (err) {
    app.innerHTML = `<div class="card empty">No one has a time on this build yet. <a href="/speed-builders" data-link>All builds</a></div>`;
    return;
  }
  document.title = `${board.name} · Speed Builders · Better Battle`;
  const view = spbView();
  const record = board.rows[0];
  const myName = me?.minecraft?.name?.toLowerCase();
  const rows = view === "me" ? board.rows.filter((r) => r.name.toLowerCase() === myName) : board.rows;
  const mine = rows[0];
  const sub = view === "me"
    ? (mine ? `Your best ${secs(mine.timeMs)}` : "You have no time on this build yet")
    : `${record ? `Record ${secs(record.timeMs)} by ${esc(record.name)}` : "No times yet"} · ${num(board.rows.length)} players`;
  const blocked = view === "me" ? onlyMeBlocked() : null;
  app.innerHTML = `
    <p class="crumbs"><a href="/speed-builders" data-link>Speed Builders</a> / ${esc(board.name)}</p>
    <section class="card">
      <div class="card-head">
        <div>
          <h2>${esc(board.name)}</h2>
          <p class="sub">${blocked ? "Only your own times" : sub}</p>
        </div>
        ${spbViewToggle(view)}
      </div>
      ${blocked ? `<div class="empty">${blocked}</div>` : !rows.length ? `<div class="empty">No time on this build yet. Finish it with a Perfect Build while using the mod.</div>` : `
      <div class="table-scroll"><table>
        <thead><tr>${view === "me" ? "" : "<th>#</th>"}<th>Player</th><th class="right">Time</th>${view === "me" ? "" : `<th class="right">Behind</th>`}<th class="right">Precision</th><th class="right">Set</th></tr></thead>
        <tbody>${rows.map((r) => `
          <tr>
            ${view === "me" ? "" : `<td class="num">${num(r.rank)}</td>`}
            <td><a class="player" href="/p/${esc(r.name)}" data-link>${esc(r.name)}</a></td>
            <td class="right num">${secs(r.timeMs)}</td>
            ${view === "me" ? "" : `<td class="right muted">${r.rank === 1 ? "–" : "+" + secs(r.timeMs - record.timeMs)}</td>`}
            <td class="right">${percent(r.precision, 0)}</td>
            <td class="right muted">${dateLabel(r.setAt)}</td>
          </tr>`).join("")}</tbody>
      </table></div>`}
    </section>`;
  bindSpbToggle(() => speedBuildPage(id));
}

// ---------------------------------------------------------------- Compare

/** Three or four players: one table. A Master Builder perk. */
async function compareMany(names) {
  await meReady;
  if (!has("master")) {
    app.innerHTML = `
      <section class="card">
        <h2>Compare up to 4 players</h2>
        <div class="upsell"><div><b>More than two at once</b><p>Line up your whole friend group in one table. Included with Master Builder.</p></div>
          <a class="btn primary" href="/plans" data-link>See plans</a></div>
        <p class="muted" style="margin-top:10px"><a href="/compare/${esc(names[0])}/${esc(names[1])}" data-link>Compare just ${esc(names[0])} and ${esc(names[1])}</a></p>
      </section>`;
    return;
  }
  app.innerHTML = pageSkeleton();
  let players;
  try {
    players = await Promise.all([...new Set(names.map((n) => n.toLowerCase()))].map((n) => get("/players/" + encodeURIComponent(n))));
  } catch {
    app.innerHTML = `<div class="card empty">Couldn't find one of those players. <a href="/compare" data-link>Try again</a></div>`;
    return;
  }
  document.title = `${players.map((p) => p.name).join(" vs ")} · Better Battle`;
  const rows = [
    ["Global rank", (p) => p.rank, false, (v) => (v ? "#" + num(v) : "–")],
    ["Build Battle score", (p) => p.score, true],
    ["Wins", (p) => p.hypixel.wins, true],
    ["Games played", (p) => p.hypixel.gamesPlayed, true],
    ["Solo wins", (p) => p.hypixel.modeWins.solo, true],
    ["Teams wins", (p) => p.hypixel.modeWins.teams, true],
    ["Pro wins", (p) => p.hypixel.modeWins.pro, true],
    ["Guess the Build wins", (p) => p.hypixel.modeWins.gtb, true],
    ["Speed Builders wins", (p) => p.hypixel.modeWins.speedBuilders, true],
    ["Aspiring Level", (p) => p.betterBattle?.level, true],
    ["Aspiring Points", (p) => p.betterBattle?.ap, true],
    ["Crowd score", (p) => p.betterBattle?.crowdScore, true, (v) => percent(v)],
  ];
  app.innerHTML = `
    <section class="card">
      <h2>${players.map((p) => esc(p.name)).join(` <span class="muted">vs</span> `)}</h2>
      <div class="table-scroll" style="margin-top:12px"><table class="cmp">
        <thead><tr><th></th>${players.map((p) => `<th class="right"><a class="player" href="/p/${esc(p.name)}" data-link>
          <img src="${avatar(p.uuid, 32)}" alt="" width="24" height="24">${esc(p.name)}</a></th>`).join("")}</tr></thead>
        <tbody>${rows.map(([label, pick, higher, fmt]) => {
          const values = players.map(pick);
          const known = values.filter((v) => v != null);
          const best = known.length ? (higher ? Math.max(...known) : Math.min(...known)) : null;
          const single = known.filter((v) => v === best).length === 1;
          return `<tr><td>${esc(label)}</td>${values.map((v) =>
            `<td class="right num${v != null && v === best && single ? " better" : ""}">${fmt ? fmt(v) : num(v)}</td>`).join("")}</tr>`;
        }).join("")}</tbody>
      </table></div>
    </section>`;
}

export async function comparePage(a, b, c, d) {
  document.title = "Compare · Better Battle";
  if (c) return compareMany([a, b, c, d].filter(Boolean));
  if (!b) {
    app.innerHTML = `
      <section class="card">
        <h2>Compare ${a ? esc(a) + " with someone" : "two players"}</h2>
        <form class="big-search" id="compare-form" style="margin-top:12px">
          ${a ? "" : `<label class="sr-only" for="cmp-a">First player</label><input id="cmp-a" placeholder="First player" maxlength="16" autocomplete="off" spellcheck="false">`}
          <label class="sr-only" for="cmp-b">Player to compare with</label>
          <input id="cmp-b" placeholder="${a ? "Another player" : "Second player"}" maxlength="16" autocomplete="off" spellcheck="false">
          <button class="btn primary" type="submit">Compare</button>
        </form>
      </section>`;
    document.getElementById("compare-form").addEventListener("submit", (e) => {
      e.preventDefault();
      const first = a ?? document.getElementById("cmp-a").value.trim();
      const second = document.getElementById("cmp-b").value.trim();
      if (NAME_RE.test(first) && NAME_RE.test(second)) go(`/compare/${first}/${second}`);
    });
    return;
  }

  app.innerHTML = pageSkeleton();
  const load = async (name) => {
    const n = encodeURIComponent(name);
    const [p, ach, spb] = await Promise.all([
      get("/players/" + n),
      get(`/players/${n}/achievements`).catch(() => ({ unlocked: [] })),
      get(`/players/${n}/spb-bests`).catch(() => []),
    ]);
    return { p, ach: ach.unlocked, spb };
  };
  let left, right;
  try {
    [left, right] = await Promise.all([load(a), load(b)]);
  } catch (err) {
    app.innerHTML = `<div class="card empty">Couldn't find one of those players. <a href="/compare" data-link>Try again</a></div>`;
    return;
  }
  const L = left.p, R = right.p;
  document.title = `${L.name} vs ${R.name} · Better Battle`;

  // [label, left, right, higher is better?]
  const rows = [
    ["Global rank", L.rank, R.rank, false, (v) => (v ? "#" + num(v) : "–")],
    ["Build Battle score", L.score, R.score, true],
    ["Wins", L.hypixel.wins, R.hypixel.wins, true],
    ["Games played", L.hypixel.gamesPlayed, R.hypixel.gamesPlayed, true],
    ...Object.entries({ solo: "Solo wins", teams: "Teams wins", pro: "Pro wins", gtb: "Guess the Build wins", speedBuilders: "Speed Builders wins" })
      .map(([k, label]) => [label, L.hypixel.modeWins[k], R.hypixel.modeWins[k], true]),
    ["Aspiring Level", L.betterBattle?.level, R.betterBattle?.level, true],
    ["Aspiring Points", L.betterBattle?.ap, R.betterBattle?.ap, true],
    ["Crowd score", L.betterBattle?.crowdScore, R.betterBattle?.crowdScore, true, (v) => percent(v)],
    ["Best win streak", L.betterBattle?.bestWinStreak, R.betterBattle?.bestWinStreak, true],
    ["Achievements", left.ach.length || null, right.ach.length || null, true],
  ];
  const cell = (v, other, higher, fmt) => {
    const better = v != null && other != null && v !== other && (higher ? v > other : v < other);
    return `<td class="right num${better ? " better" : ""}">${fmt ? fmt(v) : num(v)}</td>`;
  };

  const leftIds = new Set(left.ach.map((x) => x.id));
  const rightIds = new Set(right.ach.map((x) => x.id));
  const onlyLeft = left.ach.filter((x) => !rightIds.has(x.id));
  const onlyRight = right.ach.filter((x) => !leftIds.has(x.id));
  const achList = (list) => list.length
    ? list.slice(0, 8).map((x) => `<li>${esc(x.name)}</li>`).join("") + (list.length > 8 ? `<li class="muted">and ${num(list.length - 8)} more</li>` : "")
    : `<li class="muted">None</li>`;

  const rightBest = new Map(right.spb.map((x) => [x.build, x]));
  const shared = left.spb.filter((x) => rightBest.has(x.build)).map((x) => ({ l: x, r: rightBest.get(x.build) }));
  const leftFaster = shared.filter((s) => s.l.timeMs < s.r.timeMs).length;

  const head = (p) => `
    <a class="player cmp-head" href="/p/${esc(p.name)}" data-link>
      <img src="${avatar(p.uuid, 64)}" alt="" width="48" height="48">
      <span><b>${esc(p.name)}</b>${title(p.title.current)}</span>
    </a>`;

  app.innerHTML = `
    <section class="card">
      <div class="cmp-top">${head(L)}<span class="cmp-vs">vs</span>${head(R)}</div>
      <div class="table-scroll"><table class="cmp">
        <thead><tr><th></th><th class="right">${esc(L.name)}</th><th class="right">${esc(R.name)}</th></tr></thead>
        <tbody>${rows.map(([label, l, r, higher, fmt]) => `
          <tr><td>${esc(label)}</td>${cell(l, r, higher, fmt)}${cell(r, l, higher, fmt)}</tr>`).join("")}</tbody>
      </table></div>
      <p class="sub" style="margin-top:8px">Level, points, crowd score and streaks need the Better Battle mod.</p>
    </section>
    <div class="cols even">
      <section class="card">
        <h2>Only ${esc(L.name)} has</h2>
        <ul class="plain">${achList(onlyLeft)}</ul>
      </section>
      <section class="card">
        <h2>Only ${esc(R.name)} has</h2>
        <ul class="plain">${achList(onlyRight)}</ul>
      </section>
    </div>
    ${shared.length ? `
    <section class="card">
      <div class="card-head">
        <div>
          <h2>Speed Builders head to head</h2>
          <p class="sub">${num(shared.length)} ${shared.length === 1 ? "build" : "builds"} both have finished. Faster: ${esc(L.name)} on ${num(leftFaster)}, ${esc(R.name)} on ${num(shared.length - leftFaster)}.</p>
        </div>
      </div>
      <div class="table-scroll"><table class="cmp">
        <thead><tr><th>Build</th><th class="right">${esc(L.name)}</th><th class="right">${esc(R.name)}</th></tr></thead>
        <tbody>${shared.map((s) => `
          <tr><td><a href="/speed-builders/${esc(s.l.build)}" data-link>${esc(s.l.name)}</a></td>
          ${cell(s.l.timeMs, s.r.timeMs, false, secs)}${cell(s.r.timeMs, s.l.timeMs, false, secs)}</tr>`).join("")}</tbody>
      </table></div>
    </section>` : ""}
    <form class="inline-form" id="add-third">
      <label class="sr-only" for="third">Add a third player</label>
      <input id="third" placeholder="Add a third player" maxlength="16" autocomplete="off" spellcheck="false">
      <button class="btn" type="submit">Add</button>
      <span class="muted">Up to 4 with Master Builder</span>
    </form>
    <p class="muted"><a href="/compare/${esc(L.name)}" data-link>Compare ${esc(L.name)} with someone else</a></p>`;
  document.getElementById("add-third").addEventListener("submit", (e) => {
    e.preventDefault();
    const third = document.getElementById("third").value.trim();
    if (NAME_RE.test(third)) go(`/compare/${L.name}/${R.name}/${third}`);
  });
}

// ---------------------------------------------------------------- Profile: weekly challenges

let countdownTimer;

function untilLabel(iso) {
  const ms = new Date(iso) - Date.now();
  if (ms <= 0) return "any moment";
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440), h = Math.floor((min % 1440) / 60), m = min % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}

/** Fills #weekly and #weekly-reset on the profile. */
export async function loadWeekly(name) {
  const box = document.getElementById("weekly");
  const reset = document.getElementById("weekly-reset");
  const w = await get(`/players/${encodeURIComponent(name)}/weekly`).catch(() => null);
  if (!w || !w.challenges.length) {
    box.innerHTML = `<p class="muted">No challenges yet this week.</p>`;
    return;
  }
  box.innerHTML = w.challenges.map((c) => {
    const target = c.target ?? 1;
    const frac = Math.min(1, c.progress / target);
    return `
      <div class="row-item weekly${c.done ? " done" : ""}">
        <div class="badge">${c.done ? "✓" : `${Math.round(frac * 100)}%`}</div>
        <div class="row-text">
          <b>${esc(c.text)}</b>
          <span>${c.target ? `${num(c.progress)} / ${num(c.target)} · ` : ""}${num(c.xp)} XP</span>
          ${c.target ? `<div class="bar"><div style="width:${(frac * 100).toFixed(1)}%"></div></div>` : ""}
        </div>
      </div>`;
  }).join("");

  clearInterval(countdownTimer);
  const tick = () => {
    if (!document.body.contains(reset)) return clearInterval(countdownTimer);
    reset.textContent = `new challenges in ${untilLabel(w.weekEndsAt)}`;
    reset.title = `Resets ${new Date(w.weekEndsAt).toLocaleString()} (Monday 00:00 UTC)`;
  };
  tick();
  countdownTimer = setInterval(tick, 30_000);
}

// ---------------------------------------------------------------- Profile: achievements with rarity

let rarity;

async function rarityTable() {
  rarity ??= get("/achievements/rarity").catch(() => ({ players: 0, counts: {} }));
  return rarity;
}

function rarityLabel(r, id) {
  if (!r.players) return "";
  const share = (r.counts[id] ?? 0) / r.players;
  const text = share < 0.001 ? "<0.1%" : share < 0.1 ? (share * 100).toFixed(1) + "%" : Math.round(share * 100) + "%";
  const tier = share <= 0.01 ? "legendary" : share <= 0.05 ? "epic" : share <= 0.2 ? "rare" : "";
  return `<span class="rarity ${tier}" title="${num(r.counts[id] ?? 0)} of ${num(r.players)} Better Battle players">${text} of players</span>`;
}

/** Fills #achievements and #ach-count, with how rare each one is and a Recent/Rarest toggle. */
export async function renderAchievements(achievements) {
  const box = document.getElementById("achievements");
  document.getElementById("ach-count").textContent = `${num(achievements.unlocked.length)} of ${num(achievements.total)}`;
  if (!achievements.unlocked.length) {
    box.innerHTML = `<p class="muted">None yet.</p>`;
    return;
  }
  const r = await rarityTable();
  let sort = "recent", all = false;
  const draw = () => {
    const list = [...achievements.unlocked];
    if (sort === "rarest") list.sort((x, y) => (r.counts[x.id] ?? 0) - (r.counts[y.id] ?? 0));
    const shown = all ? list : list.slice(0, 6);
    box.innerHTML = `
      <div class="toggle small" role="group" aria-label="Sort achievements">
        <button data-sort="recent" aria-pressed="${sort === "recent"}">Recent</button>
        <button data-sort="rarest" aria-pressed="${sort === "rarest"}">Rarest</button>
      </div>
      ${shown.map((a) => `
        <div class="row-item">
          <div class="badge">+${num(a.points)}</div>
          <div class="row-text"><b>${esc(a.name)}</b><span>${esc(a.description)}</span>${rarityLabel(r, a.id)}</div>
        </div>`).join("")}
      ${list.length > 6 ? `<button class="btn small more" data-all>${all ? "Show fewer" : `Show all ${num(list.length)}`}</button>` : ""}`;
  };
  box.addEventListener("click", (e) => {
    const s = e.target.closest("button[data-sort]");
    if (s) { sort = s.dataset.sort; draw(); }
    if (e.target.closest("button[data-all]")) { all = !all; draw(); }
  });
  draw();
}

// ---------------------------------------------------------------- Profile: Speed Builders bests

export function spbBestsSection() {
  return `
    <section class="card" id="spb-card" hidden>
      <div class="card-head">
        <div>
          <h2>Speed Builders bests</h2>
          <p class="sub">Fastest Perfect Build on each build, and where it ranks</p>
        </div>
        <a href="/speed-builders" data-link>All records</a>
      </div>
      <div id="spb-bests"></div>
    </section>`;
}

export async function loadSpbBests(name) {
  const rows = await get(`/players/${encodeURIComponent(name)}/spb-bests`).catch(() => []);
  const card = document.getElementById("spb-card");
  if (!rows.length || !card) return;
  card.hidden = false;
  document.getElementById("spb-bests").innerHTML = `
    <div class="table-scroll"><table>
      <thead><tr><th>Build</th><th class="right">Best</th><th class="right">Rank</th></tr></thead>
      <tbody>${rows.slice(0, 15).map((b) => `
        <tr>
          <td><a href="/speed-builders/${esc(b.build)}" data-link>${esc(b.name)}</a></td>
          <td class="right num">${secs(b.timeMs)}</td>
          <td class="right">${b.rank === 1 ? `<span class="place win">Record</span>` : `#${num(b.rank)} <span class="muted">of ${num(b.players)}</span>`}</td>
        </tr>`).join("")}</tbody>
    </table></div>`;
}

// ---------------------------------------------------------------- Profile: share card

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** The profile card as a canvas, drawn by card.js (the server draws link previews with the same code). */
async function cardCanvas(p, achievementCount) {
  const c = document.createElement("canvas");
  c.width = CARD_W;
  c.height = CARD_H;
  await Promise.all([
    document.fonts.load("700 64px 'Pixelify Sans'"),
    document.fonts.load("700 64px 'Geist Pixel Digits'", "0123456789"),
  ]).catch(() => {});
  const bb = p.betterBattle;
  drawCard(c.getContext("2d"), {
    name: p.name,
    title: p.title.current,
    level: bb ? bb.level : null,
    stats: cardStats(p, achievementCount),
    url: `${location.host}/p/${p.name}`,
    supporter: p.style?.supporter ?? null,
  }, await loadImage(avatar(p.uuid, 160)), {
    display: "'Geist Pixel Digits', 'Pixelify Sans', 'Courier New', monospace",
    body: "Verdana, sans-serif",
  }, CARD_THEMES[p.style?.cardTheme] ?? undefined);
  return c;
}

function cardStats(p, achievementCount) {
  const bb = p.betterBattle;
  return [
    ["Global rank", p.rank ? "#" + num(p.rank) : "–"],
    ["Build Battle score", num(p.score)],
    ["Wins", num(p.hypixel.wins)],
    bb ? ["Crowd score", percent(bb.crowdScore)] : ["Games played", num(p.hypixel.gamesPlayed)],
    bb ? ["Achievements", num(achievementCount)] : ["Correct guesses", num(p.hypixel.correctGuesses)],
    bb ? ["Aspiring Points", num(bb.ap)] : ["Speed Builders wins", num(p.hypixel.modeWins.speedBuilders)],
  ];
}

/** "Share card" button: preview, download, copy. */
export async function openShareCard(p) {
  const n = encodeURIComponent(p.name);
  const ach = p.betterBattle ? await get(`/players/${n}/achievements`).catch(() => ({ unlocked: [] })) : { unlocked: [] };
  const canvas = await cardCanvas(p, ach.unlocked.length);
  const dialog = document.createElement("dialog");
  if (document.querySelector(".share-dialog[open]")) return;
  dialog.className = "card share-dialog";
  dialog.setAttribute("aria-labelledby", "share-title");
  dialog.innerHTML = `
    <div class="card-head"><h2 id="share-title">Share card</h2><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <p class="sub">Post it in Discord or anywhere else.</p>
    <div class="share-preview"></div>
    <div class="row-actions">
      <button class="btn primary" data-download>Download PNG</button>
      <button class="btn" data-copy data-feedback>${feedbackLabel("Copy image", "Copied")}</button>
      <span class="muted" data-status role="status"></span>
    </div>`;
  dialog.querySelector(".share-preview").append(canvas);
  document.body.append(dialog);
  const status = dialog.querySelector("[data-status]");
  const blob = () => new Promise((resolve) => canvas.toBlob(resolve, "image/png"));

  dialog.addEventListener("click", async (e) => {
    if (e.target === dialog || e.target.closest("[data-close]")) dialog.close();
    if (e.target.closest("[data-download]")) {
      try {
        const url = URL.createObjectURL(await blob());
        const a = Object.assign(document.createElement("a"), { href: url, download: `${p.name}-better-battle.png` });
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        status.textContent = "Couldn't make the image in this browser.";
      }
    }
    const copy = e.target.closest("[data-copy]");
    if (copy) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob() })]);
        confirmFeedback(copy);
        status.textContent = "Copied. Paste it into Discord.";
      } catch {
        status.textContent = "Your browser can't copy images. Use Download instead.";
      }
    }
  });
  dialog.addEventListener("close", () => dialog.remove());
  stageAtViewport();
  dialog.showModal();
}
