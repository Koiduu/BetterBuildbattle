// Crews on the website: the crews page (leaderboard, this week's crew challenge, start or join a crew), a crew's
// own page (members, combined stats, activity, managing it) and the crew tag on profiles. Crews are free for
// everyone; the server decides every rule (api/src/routes/crews.ts) and this only shows the result.
import { app, esc, num, avatar, title, get, go, request, me, meReady, MODES, timeAgo } from "./app.js";
import { BANNERS } from "./style-options.js";
import { CREW_COLORS, CREW_LIMITS } from "./crew-options.js";
import { crewsSkeleton, pageSkeleton } from "./skeleton.js";

const hex = (code) => CREW_COLORS[code]?.hex ?? "#FFFFFF";
/** "[ASP]" in the crew's colour. */
export const crewTag = (tag, color) => `<span class="crew-tag" style="color:${esc(hex(color))}">[${esc(tag)}]</span>`;

const ERRORS = {
  no_minecraft: "Link your Minecraft account on the Account page first.",
  bad_invite: "That invite code doesn't work. Ask for a new one.",
  crew_full: "That crew is full.",
  already_in_crew: "You're already in a crew. Leave it first.",
  bad_name: `Names are ${CREW_LIMITS.nameMin}-${CREW_LIMITS.nameMax} letters, digits, spaces, _ ' or -.`,
  bad_tag: `Tags are ${CREW_LIMITS.tagMin}-${CREW_LIMITS.tagMax} letters or digits.`,
  reserved_tag: "That tag is kept for Better Battle. Pick another.",
  bad_color: "Pick one of the colours.",
  bad_description: `Descriptions are up to ${CREW_LIMITS.descriptionMax} characters.`,
  inappropriate: "That has a word we don't allow. Try something else.",
  name_taken: "Another crew already has that name.",
  tag_taken: "Another crew already has that tag.",
  transfer_first: "Hand the crew to another member before you leave.",
  owner_only: "Only the owner can do that.",
  officers_only: "Only the owner and officers can do that.",
  cannot_kick: "You can't remove that member.",
  plan_required: "Crew banners come with the Architect plan.",
  rate_limited: "Slow down a little, then try again.",
};
const errorText = (err) => ERRORS[err?.body?.error] ?? "That didn't work. Try again.";

const colorOptions = (selected) => Object.entries(CREW_COLORS)
  .map(([code, c]) => `<option value="${code}"${code === selected ? " selected" : ""} style="color:${c.hex}">${esc(c.name)}</option>`).join("");

const ROLE = { owner: "Owner", officer: "Officer", member: "Member" };

// ---------------------------------------------------------------- /crews

export async function crewsPage() {
  document.title = "Crews · Better Battle";
  app.innerHTML = crewsSkeleton();   // straight away, before the account check
  await meReady;
  const query = new URLSearchParams(location.search);
  const invite = query.get("code") ?? "";
  const boardId = /^[a-z]{1,16}$/.test(query.get("board") ?? "") ? query.get("board") : "score";
  const page = Math.max(1, Number(query.get("page")) || 1);
  const [boards, board, weekly, mine] = await Promise.all([
    get("/crews/boards").catch(() => []),
    get(`/crews/leaderboard?board=${boardId}&page=${page}`).catch(() => null),
    get("/crews/weekly").catch(() => null),
    me ? get("/me/crew").catch(() => null) : null,
  ]);
  const crew = mine?.crew;
  const link = (b, p = 1) => `/crews?${b === "score" ? "" : `board=${b}&`}${p > 1 ? `page=${p}` : ""}`.replace(/[?&]$/, "");
  const pages = board ? Math.max(1, Math.ceil(board.total / 50)) : 1;
  const ends = weekly ? Math.max(0, new Date(weekly.weekEndsAt) - Date.now()) : 0;

  app.innerHTML = `
    <section class="intro">
      <h1>Crews</h1>
      <p>Team up with up to ${num(mine?.maxMembers ?? 20)} players under one tag, like ${crewTag("ASP", "b")}. Your crew gets its own page,
        combined stats, a place on the crew leaderboards and a crew challenge every week. Free for everyone.</p>
    </section>
    <div class="cols even">
      ${weekly ? `
      <section class="card">
        <h2>This week's crew challenge</h2>
        <p class="crew-challenge"><b>${esc(weekly.text)}</b></p>
        <p class="sub">Everyone in the crew who plays towards it gets <b>+${num(weekly.xp)} XP</b> when the crew finishes it.
          Ends in ${Math.floor(ends / 86400000)}d ${Math.floor(ends % 86400000 / 3600000)}h.</p>
      </section>` : ""}
      <section class="card">
        ${crew ? `
          <h2>Your crew</h2>
          <a class="row-item link" href="/crew/${esc(crew.tag)}" data-link>
            <div class="row-text"><b>${crewTag(crew.tag, crew.color)} ${esc(crew.name)}</b><span>You're ${crew.role === "owner" ? "the owner" : crew.role === "officer" ? "an officer" : "a member"}</span></div>
          </a>`
        : me ? `
          <h2>Join a crew</h2>
          <p class="sub">Paste the invite code or link a crew gave you. You can be in one crew at a time.</p>
          <form class="inline-form" id="join-form">
            <label class="sr-only" for="join-code">Invite code</label>
            <input id="join-code" placeholder="Invite code" maxlength="200" autocomplete="off" spellcheck="false" value="${esc(invite)}">
            <button class="btn primary" type="submit">Join</button>
          </form>
          <p class="form-error" id="join-error" hidden></p>`
        : `<h2>Start or join a crew</h2><p class="sub">Log in to start a crew or join one with an invite.</p>
           <div class="row-actions" style="margin-top:12px"><a class="btn primary" href="/login" data-link>Log in</a></div>`}
      </section>
    </div>
    ${me && !crew ? `
    <section class="card">
      <h2>Start a crew</h2>
      <form class="form crew-form" id="create-form" novalidate>
        <div class="crew-form-row">
          <label class="field"><span>Name</span><input name="name" required minlength="${CREW_LIMITS.nameMin}" maxlength="${CREW_LIMITS.nameMax}" placeholder="Aspiring Builders"></label>
          <label class="field crew-tag-field"><span>Tag</span><input name="tag" required minlength="${CREW_LIMITS.tagMin}" maxlength="${CREW_LIMITS.tagMax}" placeholder="ASP" autocomplete="off" spellcheck="false"></label>
          <label class="field"><span>Colour</span><select name="color">${colorOptions("b")}</select></label>
        </div>
        <label class="field"><span>Description <small>(optional)</small></span><textarea name="description" maxlength="${CREW_LIMITS.descriptionMax}" rows="2"></textarea></label>
        <p class="crew-preview" id="crew-preview"></p>
        <p class="form-error" id="create-error" hidden></p>
        <div class="form-row"><button class="btn primary" type="submit">Start crew</button></div>
      </form>
    </section>` : ""}
    <section class="card">
      <div class="card-head">
        <div><h2>Crew leaderboard</h2><p class="sub">${board ? `${esc(board.board.name)} · ${num(board.total)} crews` : "Couldn't load the leaderboard."}</p></div>
        <div class="toggle" role="group" aria-label="Leaderboard">
          ${boards.map((b) => `<a class="btn small${b.id === boardId ? " primary" : ""}" href="${link(b.id)}" data-link aria-current="${b.id === boardId}">${esc(b.short)}</a>`).join("")}
        </div>
      </div>
      ${board?.rows.length ? `
      <div class="table-scroll"><table>
        <thead><tr><th>#</th><th>Crew</th><th class="right">Members</th><th class="right">${esc(board.board.short)}</th></tr></thead>
        <tbody>${board.rows.map((r) => `
          <tr${crew && r.tag === crew.tag ? ` class="me"` : ""}>
            <td class="num">${num(r.rank)}</td>
            <td><a class="player" href="/crew/${esc(r.tag)}" data-link>${crewTag(r.tag, r.color)} ${esc(r.name)}</a></td>
            <td class="right">${num(r.members)}</td>
            <td class="right num">${num(r.value)}</td>
          </tr>`).join("")}</tbody>
      </table></div>
      <div class="pager">
        ${page > 1 ? `<a class="btn" href="${link(boardId, page - 1)}" data-link>Previous</a>` : ""}
        <span class="muted">Page ${num(page)} of ${num(pages)}</span>
        ${page < pages ? `<a class="btn" href="${link(boardId, page + 1)}" data-link>Next</a>` : ""}
      </div>` : `<div class="empty">No crews here yet.${me && !crew ? " Start the first one above." : ""}</div>`}
    </section>`;

  document.getElementById("join-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const error = document.getElementById("join-error");
    // A pasted link works as well as the code on its own.
    const raw = document.getElementById("join-code").value.trim();
    const code = raw.match(/[?&]code=([^&#\s]+)/)?.[1] ?? raw;
    try {
      const { tag } = await request("POST", "/crews/join", { code });
      go("/crew/" + tag);
    } catch (err) {
      error.textContent = errorText(err);
      error.hidden = false;
    }
  });
  const form = document.getElementById("create-form");
  if (form) {
    const preview = () => {
      const f = new FormData(form);
      const tag = String(f.get("tag") || "TAG").toUpperCase();
      document.getElementById("crew-preview").innerHTML =
        `How it looks: ${crewTag(tag, f.get("color"))} <b>${esc(me.minecraft?.name ?? "You")}</b>`;
    };
    form.addEventListener("input", preview);
    preview();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = new FormData(form);
      const error = document.getElementById("create-error");
      try {
        const { tag } = await request("POST", "/crews", {
          name: String(f.get("name")), tag: String(f.get("tag")), color: String(f.get("color")), description: String(f.get("description") ?? ""),
        });
        go("/crew/" + tag);
      } catch (err) {
        error.textContent = errorText(err);
        error.hidden = false;
      }
    });
  }
}

// ---------------------------------------------------------------- /crew/:tag

function activityLine(e) {
  const who = (n) => (n ? `<a href="/p/${esc(n)}" data-link>${esc(n)}</a>` : "Someone");
  switch (e.kind) {
    case "created": return `${who(e.actor)} started the crew`;
    case "joined": return `${who(e.actor)} joined`;
    case "left": return `${who(e.actor)} left`;
    case "kicked": return `${who(e.actor)} removed ${who(e.target)}`;
    case "promoted": return `${who(e.actor)} made ${who(e.target)} an officer`;
    case "demoted": return `${who(e.actor)} made ${who(e.target)} a member`;
    case "owner": return `${who(e.actor)} handed the crew to ${who(e.target)}`;
    case "renamed": return `${e.actor ? who(e.actor) : "Better Battle staff"} renamed the crew to ${esc(e.detail)}`;
    case "challenge": return `The crew finished this week's challenge: <b>${esc(e.detail)}</b>`;
    case "win": {
      const [mode, theme] = String(e.detail ?? "").split(" · ");
      return `${who(e.actor)} won a ${esc(MODES[mode] ?? mode)} game${theme ? ` <span class="muted">(${esc(theme)})</span>` : ""}`;
    }
    default: return esc(e.kind);
  }
}

export async function crewPage(tag) {
  document.title = "Crew · Better Battle";
  app.innerHTML = pageSkeleton("", { cards: 2, rows: 5, label: "Loading crew" });
  await meReady;
  let c;
  try {
    c = await get("/crews/" + encodeURIComponent(tag));
  } catch {
    app.innerHTML = `<div class="card empty">There's no crew with the tag ${esc(tag.toUpperCase())}. <a href="/crews" data-link>All crews</a></div>`;
    return;
  }
  if (c.tag !== tag) history.replaceState(null, "", "/crew/" + c.tag);
  document.title = `[${c.tag}] ${c.name} · Better Battle`;
  const role = c.viewerRole;
  const manager = role === "owner" || role === "officer";
  const t = c.totals ?? {};
  const rankOf = (id) => c.standings.find((s) => s.id === id);
  const rankNote = (id) => { const s = rankOf(id); return s?.rank ? `#${num(s.rank)} of ${num(s.of)} crews` : "not ranked"; };
  const stat = (label, value, note) => `
    <div class="stat"><span class="stat-label">${esc(label)}</span><span class="stat-value">${value}</span><span class="stat-note">${esc(note)}</span></div>`;
  const inviteLink = c.invite ? `${location.origin}/crews?code=${c.invite}` : null;
  const w = c.weekly;
  const ends = Math.max(0, new Date(c.weekEndsAt) - Date.now());

  const memberActions = (m) => {
    if (!manager || m.name === me?.minecraft?.name || m.role === "owner") return "";
    const out = [];
    if (role === "owner") {
      out.push(m.role === "officer"
        ? `<button class="btn small" data-act="role" data-role="member" data-name="${esc(m.name)}">Make member</button>`
        : `<button class="btn small" data-act="role" data-role="officer" data-name="${esc(m.name)}">Make officer</button>`);
      out.push(`<button class="btn small" data-act="transfer" data-name="${esc(m.name)}">Make owner</button>`);
    }
    if (role === "owner" || m.role === "member") out.push(`<button class="btn small danger" data-act="kick" data-name="${esc(m.name)}">Remove</button>`);
    return out.join("");
  };

  app.innerHTML = `
    <p class="crumbs"><a href="/crews" data-link>Crews</a> / ${esc(c.name)}</p>
    ${c.banner && BANNERS[c.banner] ? `<div class="profile-banner crew-banner" style="background:${BANNERS[c.banner]}"></div>` : ""}
    <section class="card crew-head">
      <div class="card-head">
        <div>
          <h1 class="crew-name">${crewTag(c.tag, c.color)} ${esc(c.name)}</h1>
          ${c.description ? `<p class="bio">${esc(c.description)}</p>` : ""}
          <p class="sub">${num(t.members ?? c.members.length)} / ${num(c.maxMembers)} members · owned by ${c.owner ? `<a href="/p/${esc(c.owner)}" data-link>${esc(c.owner)}</a>` : "–"} · started ${esc(new Date(c.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }))}</p>
        </div>
        <div class="row-actions">
          ${me && !role ? `<button class="btn small" id="report-crew">Report</button>` : ""}
        </div>
      </div>
      <div class="stats crew-stats">
        ${stat("Combined score", num(t.score), rankNote("score"))}
        ${stat("Average score", num(t.average), rankNote("average"))}
        ${stat("Combined wins", num(t.wins), `${num(t.games)} games · ${rankNote("wins")}`)}
        ${stat("XP this week", num(t.weekXp), rankNote("weekxp"))}
        ${stat("Achievements", num(t.achievements), "unlocked by members")}
        ${stat("Aspiring Levels", num(t.levels), `${num(t.xp)} XP together`)}
      </div>
    </section>
    ${w ? `
    <section class="card">
      <h2>Crew challenge${w.done ? " · done" : ""}</h2>
      <div class="meter" style="max-width:none">
        <div class="meter-label"><span><b>${esc(w.text)}</b> · +${num(w.xp)} XP each</span><span class="muted">${num(w.progress)} / ${num(w.target)}</span></div>
        <div class="bar"><div style="width:${Math.min(100, (w.progress / w.target) * 100).toFixed(1)}%"></div></div>
      </div>
      <p class="sub">Counts members' games this week, from when they joined. New challenge in ${Math.floor(ends / 86400000)}d ${Math.floor(ends % 86400000 / 3600000)}h.</p>
    </section>` : ""}
    <section class="card">
      <h2>Members</h2>
      <div class="table-scroll"><table>
        <thead><tr><th>Player</th><th>Role</th><th class="right">Score</th><th class="right">Wins</th><th class="right">Level</th><th class="right">Week XP</th><th class="right">Week wins</th>${manager ? "<th></th>" : ""}</tr></thead>
        <tbody>${c.members.map((m) => `
          <tr${m.name === me?.minecraft?.name ? ` class="me"` : ""}>
            <td><a class="player" href="/p/${esc(m.name)}" data-link><img src="${avatar(m.uuid, 32)}" alt="" width="24" height="24" loading="lazy">${esc(m.name)}</a> ${m.title ? title(m.title) : ""}</td>
            <td>${ROLE[m.role]}</td>
            <td class="right num">${num(m.score)}</td><td class="right">${num(m.wins)}</td><td class="right">${num(m.level)}</td>
            <td class="right num">${num(m.weekXp)}</td><td class="right">${num(m.weekWins)}</td>
            ${manager ? `<td class="right"><div class="row-actions crew-actions">${memberActions(m)}</div></td>` : ""}
          </tr>`).join("")}</tbody>
      </table></div>
    </section>
    <section class="card">
      <h2>Recent activity</h2>
      ${c.activity.length ? `<div class="list">${c.activity.map((e) => `
        <div class="row-item"><div class="row-text"><b class="crew-activity">${activityLine(e)}</b><span>${esc(timeAgo(e.at))}</span></div></div>`).join("")}</div>`
        : `<p class="muted">Nothing yet.</p>`}
    </section>
    ${manager ? `
    <section class="card">
      <h2>Invite people</h2>
      <p class="sub">Anyone with this link can join while there's room. Making a new link turns the old one off.</p>
      <div class="inline-form">
        <input id="invite-link" readonly value="${esc(inviteLink)}" aria-label="Invite link">
        <button class="btn primary" id="copy-invite">Copy</button>
        <button class="btn" id="new-invite">New link</button>
      </div>
      <p class="sub">Or share the code on its own: <code id="invite-code">${esc(c.invite)}</code></p>
    </section>
    <section class="card">
      <h2>Crew settings</h2>
      <form class="form crew-form" id="edit-form" novalidate>
        ${role === "owner" ? `
        <div class="crew-form-row">
          <label class="field"><span>Name</span><input name="name" value="${esc(c.name)}" minlength="${CREW_LIMITS.nameMin}" maxlength="${CREW_LIMITS.nameMax}"></label>
          <label class="field crew-tag-field"><span>Tag</span><input name="tag" value="${esc(c.tag)}" minlength="${CREW_LIMITS.tagMin}" maxlength="${CREW_LIMITS.tagMax}" autocomplete="off" spellcheck="false"></label>
        </div>` : ""}
        <label class="field"><span>Colour</span><select name="color">${colorOptions(c.color)}</select></label>
        <label class="field"><span>Description</span><textarea name="description" maxlength="${CREW_LIMITS.descriptionMax}" rows="2">${esc(c.description)}</textarea></label>
        <label class="field"><span>Banner <small>(Architect plan)</small></span><select name="banner">
          <option value="">None</option>
          ${Object.keys(BANNERS).map((b) => `<option value="${b}"${b === c.banner ? " selected" : ""}>${esc(b[0].toUpperCase() + b.slice(1))}</option>`).join("")}
        </select><small>Shows while the crew's owner has the Architect or Master Builder plan.</small></label>
        <p class="form-error" id="edit-error" hidden></p>
        <div class="form-row"><span class="saved muted" id="edit-saved"></span><button class="btn primary" type="submit">Save</button></div>
      </form>
    </section>` : ""}
    ${role ? `
    <section class="card">
      <div class="row-actions">
        <button class="btn" id="leave-crew">Leave crew</button>
        ${role === "owner" ? `<button class="btn danger" id="disband-crew">Disband crew</button>` : ""}
      </div>
      <p class="form-error" id="leave-error" hidden></p>
    </section>` : ""}`;

  const show = (id, err) => { const el = document.getElementById(id); if (el) { el.textContent = errorText(err); el.hidden = false; } else alert(errorText(err)); };
  document.getElementById("edit-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const body = { color: String(f.get("color")), description: String(f.get("description") ?? "") };
    if (role === "owner") {
      if (String(f.get("name")) !== c.name) body.name = String(f.get("name"));
      if (String(f.get("tag")).toUpperCase() !== c.tag) body.tag = String(f.get("tag"));
    }
    const banner = String(f.get("banner") ?? "") || null;
    if (banner !== (c.banner ?? null)) body.banner = banner;
    try {
      const r = await request("PUT", "/crews/" + c.tag, body);
      go("/crew/" + r.tag);
    } catch (err) {
      show("edit-error", err);
    }
  });

  app.onclick = async (e) => {
    const act = e.target.closest("button[data-act]");
    if (act) {
      const name = act.dataset.name;
      const ask = { kick: `Remove ${name} from the crew?`, transfer: `Make ${name} the owner? You'll become an officer.`, role: null }[act.dataset.act];
      if (ask && !confirm(ask)) return;
      const body = act.dataset.act === "role" ? { name, role: act.dataset.role } : { name };
      try { await request("POST", `/crews/${c.tag}/${act.dataset.act}`, body); return crewPage(c.tag); } catch (err) { return show("leave-error", err); }
    }
    if (e.target.id === "copy-invite") {
      await navigator.clipboard.writeText(document.getElementById("invite-link").value).catch(() => {});
      e.target.textContent = "Copied";
    }
    if (e.target.id === "new-invite") {
      const r = await request("POST", `/crews/${c.tag}/invite`, {}).catch(() => null);
      if (r) {
        document.getElementById("invite-link").value = `${location.origin}/crews?code=${r.invite}`;
        document.getElementById("invite-code").textContent = r.invite;
      }
    }
    if (e.target.id === "leave-crew" && confirm("Leave this crew?")) {
      try {
        await request("POST", `/crews/${c.tag}/leave`, {});
        app.onclick = null;
        go("/crews");
      } catch (err) { show("leave-error", err); }
    }
    if (e.target.id === "disband-crew" && confirm(`Disband [${c.tag}] ${c.name} for everyone? This can't be undone.`)) {
      await request("DELETE", `/crews/${c.tag}`).catch(() => {});
      app.onclick = null;
      go("/crews");
    }
    if (e.target.id === "report-crew") {
      const reason = prompt(`What's wrong with [${c.tag}] ${c.name}? (name, tag or description)`);
      if (!reason || reason.trim().length < 3) return;
      try {
        await request("POST", `/crews/${c.tag}/report`, { reason: reason.trim().slice(0, 300) });
        e.target.textContent = "Reported";
        e.target.disabled = true;
      } catch (err) { alert(errorText(err)); }
    }
  };
}

// ---------------------------------------------------------------- profiles

/** Adds the player's crew tag to their profile, once the profile is on the page. */
export async function decorateProfileCrew(name) {
  const r = await get(`/players/${encodeURIComponent(name)}/crew`).catch(() => null);
  const tags = app.querySelector(".profile-top .tags");
  if (!r?.crew || !tags) return;
  tags.insertAdjacentHTML("afterbegin",
    `<a class="chip crew-chip" href="/crew/${esc(r.crew.tag)}" data-link title="${esc(r.crew.name)}">${crewTag(r.crew.tag, r.crew.color)}</a>`);
}
