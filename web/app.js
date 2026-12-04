import {
  updatesPage, speedBuildersPage, speedBuildPage, comparePage, installPage, playerJourney, watchJourney,
  loadWeekly, renderAchievements, spbBestsSection, loadSpbBests, openShareCard,
} from "./features.js";
import {
  plansPage, insightsPage, wrappedPage, groupsPage, groupPage, resolveVanity, renderPlanCard, supporterChip,
  supporterMark, decorateProfile, featuredAchievement, positionsSection, loadPositions, boardPicker, boardTable,
} from "./plans.js";
import { profileSkeleton, leaderboardSkeleton, pageSkeleton, reveal, tally, watchReveals } from "./skeleton.js";
import { updateLaunchScreen } from "./launch.js";
import { elasticPage, stageAtViewport } from "./motion.js";
import { navSounds } from "./nav-sounds.js";
import { setUpMenu, setMenuAccount } from "./menu.js";
import { announceFeedback, clearFeedback, confirmFeedback, feedbackLabel } from "./button-feedback.js";
import { buildPage, themesPage, themePage, profileBuildsSection, loadProfileBuilds, accountBuildsSections, setUpAccountBuilds } from "./builds.js";
import { headsPage } from "./heads.js";
import { crewsPage, crewPage, decorateProfileCrew } from "./crews.js";

const API = "/bb/v1";
const app = document.getElementById("app");
watchReveals(app);
elasticPage();
navSounds();
setUpMenu();
const SUPPORT = { email: "koidusupport@gmail.com", discord: "https://discord.gg/zgQcwWpkrq" };
let flashNotice = null;
let accountNotice = null;

const MODES = {
  solo: "Solo",
  teams: "Teams",
  pro: "Pro",
  gtb: "Guess the Build",
  speed_builders: "Speed Builders",
};

const GRADE_COLORS = { SS: "#ffaa00", S: "#ff55ff", A: "#55ffff", B: "#c6c6c6", C: "#9d9da6" };
const HEAT_COLORS = ["#141416", "#1d4a12", "#2f7a1c", "#4fb82a", "#80ff20"];
const NAME_RE = /^[A-Za-z0-9_]{1,16}$/;

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

function num(n) {
  return n == null ? "–" : Number(n).toLocaleString("en-US");
}

function percent(x, digits = 1) {
  return x == null ? "–" : (x * 100).toFixed(digits) + "%";
}

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function timeAgo(iso) {
  if (!iso) return "never";
  const secs = (Date.now() - new Date(iso)) / 1000;
  if (secs < 60) return "just now";
  if (secs < 3600) return `${Math.floor(secs / 60)} min ago`;
  if (secs < 86400) return `${Math.floor(secs / 3600)} h ago`;
  return `${Math.floor(secs / 86400)} d ago`;
}

function avatar(uuid, size) {
  return `https://mc-heads.net/avatar/${encodeURIComponent(uuid)}/${size}`;
}

function title(t) {
  if (!t) return "";
  return `<span class="mc-title${t.bold ? " bold" : ""}" style="color:${esc(t.hex)}">${esc(t.name)}</span>`;
}

async function request(method, path, payload) {
  const res = await fetch(API + path, {
    method,
    headers: payload === undefined ? {} : { "content-type": "application/json" },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(body.error || res.statusText);
    err.status = res.status;
    err.body = body;
    throw err;
  }
  return body;
}

const get = (path) => request("GET", path);

// Routing

const routes = [
  { path: /^\/$/, page: homePage, nav: "home" },
  { path: /^\/leaderboard\/?$/, page: leaderboardPage, nav: "leaderboard" },
  { path: /^\/p\/([A-Za-z0-9_]{1,16})\/?$/, page: profilePage },
  { path: /^\/login\/?$/, page: () => authPage("login") },
  { path: /^\/signup\/?$/, page: () => authPage("signup") },
  { path: /^\/forgot\/?$/, page: forgotPage },
  { path: /^\/reset\/?$/, page: resetPage },
  { path: /^\/account\/?$/, page: accountPage },
  { path: /^\/updates\/?$/, page: updatesPage, nav: "updates" },
  { path: /^\/install\/?$/, page: installPage },
  { path: /^\/plans\/?$/, page: plansPage, nav: "plans" },
  { path: /^\/heads\/?$/, page: headsPage, nav: "heads" },
  { path: /^\/insights\/?$/, page: insightsPage },
  { path: /^\/wrapped\/?$/, page: wrappedPage },
  { path: /^\/groups\/?$/, page: groupsPage },
  { path: /^\/groups\/([a-z0-9]{6,20})\/?$/, page: groupPage },
  { path: /^\/crews\/?$/, page: crewsPage, nav: "crews" },
  { path: /^\/crew\/([A-Za-z0-9]{2,5})\/?$/, page: crewPage, nav: "crews" },
  { path: /^\/speed-builders\/?$/, page: speedBuildersPage, nav: "spb" },
  { path: /^\/speed-builders\/([a-z0-9_]{1,48})\/?$/, page: speedBuildPage, nav: "spb" },
  { path: /^\/compare(?:\/([A-Za-z0-9_]{1,16}))?(?:\/([A-Za-z0-9_]{1,16}))?(?:\/([A-Za-z0-9_]{1,16}))?(?:\/([A-Za-z0-9_]{1,16}))?\/?$/, page: comparePage },
  { path: /^\/privacy\/?$/, page: privacyPage },
  { path: /^\/terms\/?$/, page: termsPage },
  { path: /^\/cookies\/?$/, page: cookiesPage },
  { path: /^\/support\/?$/, page: supportPage },
  { path: /^\/challenges\/submit\/?$/, page: submitChallengePage },
  { path: /^\/b\/([A-Za-z0-9_-]{12})\/?$/, page: buildPage },
  { path: /^\/themes\/?$/, page: themesPage, nav: "themes" },
  { path: /^\/themes\/([^/]{1,240})\/?$/, page: themePage, nav: "themes" },
];

function go(url) {
  history.pushState(null, "", url);
  render();
}

async function render() {
  const route = routes.find((r) => r.path.test(location.pathname));
  document.querySelectorAll("[data-nav]").forEach((link) => {
    if (route && link.dataset.nav === route.nav) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
  clearInterval(linkPoll);
  closeSuggestions();
  updateLaunchScreen();

  app.onclick = null;   // pages that listen on the whole page set this; it must not outlive them
  // Every page unfolds top to bottom as it lands (style.css, #app.page-enter). A page that has to wait for
  // something before drawing shows this generic placeholder meanwhile instead of the previous page; pages
  // that draw straight away replace it before the browser paints, and pages with their own shape swap theirs in.
  app.classList.add("page-enter");
  app.innerHTML = pageSkeleton();

  if (!route) {
    // A supporter's own link, e.g. /koidu
    const name = await resolveVanity(location.pathname);
    if (name) return profilePage(name);
    document.title = "Page not found · Better Battle";
    app.innerHTML = `<div class="card empty">Page not found. <a href="/" data-link>Back to home</a></div>`;
    return;
  }
  try {
    await route.page(...location.pathname.match(route.path).slice(1));
  } catch (err) {
    console.error(err);
    app.innerHTML = `<div class="card empty">Something went wrong loading this page. <a href="${esc(location.pathname)}" data-link>Try again</a></div>`;
  }
}

document.addEventListener("click", (e) => {
  const link = e.target.closest("a[data-link]");
  if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  // A mouse click shouldn't leave a focus frame on the nav; keyboard users (detail 0) keep it.
  if (e.detail > 0 && link.closest(".pills")) link.blur();
  go(link.getAttribute("href"));
});

window.addEventListener("popstate", render);

function supportContact() {
  const links = [];
  if (SUPPORT.email) links.push(`<a href="mailto:${esc(SUPPORT.email)}">${esc(SUPPORT.email)}</a>`);
  if (SUPPORT.discord) links.push(`<a href="${esc(SUPPORT.discord)}" target="_blank" rel="noopener noreferrer">Join the Better Battle Discord</a>`);
  return links.length ? links.join(" · ") : "Contact details coming soon";
}

function legalPage(name, content, showLastUpdated = true, updated = "13 November 2026") {
  document.title = `${name} · Better Battle`;
  app.innerHTML = `
    <article class="card legal-page">
      <header class="legal-head">
        <h1>${name}</h1>
        ${showLastUpdated ? `<p class="sub">Last updated ${updated}</p>` : ""}
      </header>
      ${content}
    </article>`;
}

function privacyPage() {
  legalPage("Privacy", `
    <section><h2>Who runs Better Battle</h2>
      <p>Better Battle is a hobby project run by Koidu, not a company. It is not affiliated with Hypixel, Mojang or Microsoft. Koidu decides how the data on this page is used. Contact: <a href="mailto:koidusupport@gmail.com">koidusupport@gmail.com</a> or the Discord linked below.</p></section>
    <section id="ai-disclosure"><h2>Use of AI</h2>
      <p>Message by Koidu. This project does contain AI-generated material, and the use of Claude and Devin AI was used when creating this project. If you are against this, I fully understand if you decide not to use it.</p></section>
    <section><h2>Website accounts</h2>
      <p>An account stores your email and an Argon2id password hash, never your password itself. If you use Discord login, we receive your Discord ID, username and avatar URL. Discord login asks only for the <code>identify</code> scope, not your email.</p>
      <p>When linked, we store your Minecraft UUID and name, bio and pinned matches.</p></section>
    <section><h2>Discord bot</h2>
      <p>The bot stores your Discord ID and the Minecraft name and UUID you verify with <code>/verify</code>. <code>/unverify</code> removes that link.</p>
      <p>It stores moderation warnings with the Discord user ID, moderator ID, reason and time. It also stores support tickets with the Discord user ID, the topic you typed, and open and close times. The ticket conversation stays in Discord's private thread.</p>
      <p>The bot reads no other messages. Discord's own AutoMod filters messages.</p></section>
    <section><h2>Mod data</h2>
      <p>When you log in with the mod, the server verifies your Minecraft name with Mojang's session server. Your game's login token goes only to Mojang, never to Better Battle, and the mod never sees or sends your Microsoft password. With <b>Online features</b> off (a choice on the Install page, or in the mod's Settings), the mod skips this login and sends nothing to Better Battle.</p>
      <p>Each sync sends your finished games: time, mode, theme, placement, player count, score, grade, duration, blocks placed and broken, palette, and your votes with the builder name. Votes are visible only to Better Battle admins and are used to check results. Syncs also send local achievement claims, mod and Minecraft version, and the names and UUIDs of players seen in your lobbies.</p>
      <p>For Speed Builders, each round adds the build's name, your time if you got a Perfect Build, accuracy, precision, and blocks placed and broken. Games also carry the names of any one-off challenges they met (used for weekly challenges), and Guess the Build games carry your number of correct guesses. You can stop saving votes, and turn off the timer, recap and other extras, in the mod's Settings screen.</p>
      <p>The mod also saves this information on your PC in a SQLite file. A <code>/bb debug</code> log stays on your PC unless you share it.</p></section>
    <section><h2>3D build replays</h2>
      <p>After each Solo, Teams or Pro round, once building time is over, the mod saves the blocks of your own plot and nothing else: which block is where, relative to the plot's corner, with the theme and mode. It never saves anyone else's plot, and it can't help you build, because it only reads your plot after the round. Your score, place and crowd score come from the game you synced. The replay is uploaded with your other games, and you can turn it off with "Save 3D replays of my builds" in the mod's Settings.</p>
      <p>We store replays to show your build in 3D on its own page and, if you choose, on your profile and the theme board. Every build starts private. You can make each one unlisted (anyone with the link can open it), public (shown on your profile and on the theme board for its theme, with your name), or delete it, from your Account page. Replays are deleted with your account and are included when you download your data.</p></section>
    <section><h2>AI training</h2>
      <p>Your Account page has a setting, "Allow my builds to be used to train AI models". It is off unless you turn it on, and you can change it at any time. We store your choice with the time you made it, and keep a record of each change.</p>
      <p>Nothing is trained on builds today. Replays are kept as theme, blocks and crowd score so that a training set could be made later. If that happens, it would only include builds of players who have the setting on at that time, without names or account details, and this page would be updated first. Turning it off keeps your builds out of anything made after that.</p></section>
    <section id="click-rate"><h2>Click rate check</h2>
      <p>To spot autoclickers, the mod counts how fast you click while you play. It counts clicks only: not where you click, what you build or anything you type. Normally nothing is sent.</p>
      <p>If you click at an average of 20 or more clicks per second for at least 10 seconds, the mod sends a short summary of that stretch with your next sync: the game mode, when it started, how long it lasted, the number of clicks, the average, lowest and highest clicks per second, and the timing between clicks. It is linked to your account.</p>
      <p>Only the site owner sees these summaries, through a private alert from our Discord bot. They are never public, never shown to other players, and never used on their own to punish anyone: the owner looks at them as a hint, together with other information. They are deleted after 90 days, or straight away if you delete your account, and are included when you download your data.</p></section>
    <section id="unusual-guessing"><h2>Unusual guessing hints (Guess the Build)</h2>
      <p>In Guess the Build, the mod notes when each <em>other</em> player guessed the word correctly: how long after the builder started, how many hint letters were showing, how soon after a letter appeared, and the word. It never keeps anything anyone typed. This is sent with the mod user's games and deleted after 90 days.</p>
      <p>The server looks for guessing that is unusually fast or early. Nothing is shown about a player until there are at least 20 of their rounds from at least 3 different mod users, so one person can't single anyone out. Then mod users who have the "Unusual guessing hints" setting on see a small mark next to that player's name. The mark only means the timing looks unusual. It is not proof of cheating, and we never call anyone a cheater because of it. Nothing about it is shown on the website.</p>
      <p>The site owner reviews these cases and can dismiss them, which removes the mark. Players this applies to don't need a Better Battle account. If you think you've been marked wrongly, or want your guessing data removed, contact us below and we will review it.</p></section>
    <section><h2>Bug reports (/bb report)</h2>
      <p>The mod keeps a short log of your last few games in memory so you can send it to us if something goes wrong. It is sent only when you type <code>/bb report</code>, never automatically, and it disappears when you close the game.</p>
      <p>A report contains the game's own messages (such as the theme, your score and place, votes you cast, rewards and who joined or left), the scoreboard, what the mod worked out from them, your mod and Minecraft versions, and anything you write after the command. It is linked to your Minecraft account.</p>
      <p>It never contains chat: messages written by you or other players, private messages, and guild, party and friend messages are left out on your PC before anything is kept. If you play nicked, your nick is left out too.</p>
      <p>Only Better Battle admins can read reports. They are deleted after 90 days, or straight away if you delete your account, and are included when you download your data.</p></section>
    <section><h2>Password reset emails</h2>
      <p>If you ask for a password reset, we email a one-time link to the address on your account through our email provider, Resend, who see your email address. The link works for one hour; we store only a hash of it.</p></section>
    <section><h2>Other players and public profiles</h2>
      <p>Better Battle fetches public Build Battle stats from the official Hypixel API by UUID for leaderboard players, players seen in lobbies, and players someone searches for. Players who have never signed up can appear in the global ranking. We keep only their name, UUID and public Hypixel Build Battle stats while they are in the ranking, and do not record who saw them or in which lobby. They can ask us on Discord to be removed.</p>
      <p>Profiles are public. They can show a name, Hypixel stats, rank, bio, pins, Better Battle matches, builds you made public, achievements, weekly challenge progress, Speed Builders best times and heatmap. Your best time on each Speed Builders build also appears with your name on that build's public leaderboard, and anyone can compare two profiles side by side. Email, Discord ID and votes are never public.</p></section>
    <section><h2>Services involved</h2>
      <p>Cloudflare carries all traffic and sees IP addresses. Player heads load from mc-heads.net, which sees the visitor's IP. Discord avatars load from cdn.discordapp.com. The server contacts Hypixel and Mojang, fetches player heads from mc-heads.net to draw profile card images, and contacts Discord only if you use Discord login.</p>
      <p>If you buy a plan, payment is handled by Stripe, who receive your payment details and email. We store only your Stripe customer and subscription IDs, your plan and when it ends. We never receive your card number.</p>
      <p>Custom heads you paint are stored with your account, and the site owner looks at each one before it is used. Once approved, the drawing is uploaded to Mojang as the skin of a Better Battle Minecraft account, so Mojang can sign it as a head texture. The head's name and your account are not sent to Mojang. Deleting a head removes it from Better Battle; the texture itself stays on Mojang's servers.</p>
      <p>IP addresses are used only in memory for rate limiting and are never written to the database.</p></section>
    <section><h2>How long data stays</h2>
      <p>Your Better Battle account data stays until you delete your account. Deleting removes your Better Battle data immediately. Public Hypixel stats in the global ranking stay unless you ask support to remove them. Login sessions expire after 30 days. Click rate summaries, Guess the Build timings and bug reports are deleted after 90 days.</p></section>
    <section id="legal-basis"><h2>Why we may use your data</h2>
      <p>We use your account, games and profile to run the service you signed up for. We use public Hypixel stats, lobby sightings, click rate summaries and Guess the Build timings because we have a legitimate interest in fair rankings and in keeping cheating out of the community; you can object to this, and we will look at your request. AI training uses your builds only if you turn the setting on, and you can withdraw that at any time. Payments are handled to fulfil your plan.</p></section>
    <section><h2>Your choices and age</h2>
      <p>You can delete your account or download a copy of your data from the Account page. To ask for a copy, a correction or removal of your data, or to object to how it is used, email <a href="mailto:koidusupport@gmail.com">koidusupport@gmail.com</a> or contact us on Discord. Public Hypixel stats can also be removed on request. If you live in the EU or UK and are not happy with our answer, you can complain to your local data protection authority.</p>
      <p>You must be at least 13, or older if your country requires it, to make an account. If we learn that an account belongs to someone under 13, we delete it. Parents or guardians can ask us to do so by email or on Discord.</p>
      <p class="contact-block">${supportContact()}</p></section>`, true, "4 December 2026");
}

function termsPage() {
  legalPage("Terms", `
    <section><h2>About the service</h2>
      <p>Better Battle is a hobby project run by Koidu, not a company. It is not affiliated with Hypixel, Mojang or Microsoft.</p>
      <p>The site and mod are provided as-is, without warranty. They may change or go offline.</p></section>
    <section><h2>Accounts and games</h2>
      <p>You must be at least 13, or older if your country requires it, to make an account.</p>
      <p>Do not cheat, bot or fake synced games. Faked results can be removed, and the account can be hidden from leaderboards.</p></section>
    <section><h2>Profiles and bios</h2>
      <p>Bios must not be hateful, sexual or harassing, and must not contain personal information about other people. Bios that break this rule can be removed.</p></section>
    <section><h2>Using the mod</h2>
      <p>Using the mod on Hypixel is at your own risk under Hypixel's rules. The mod reads chat and the scoreboard; it never plays for you.</p>
      <p>To keep rankings fair, the mod includes a click rate check and, in Guess the Build, unusual guessing hints. The <a href="/privacy#click-rate" data-link>Privacy page</a> explains what they collect and who sees it.</p></section>
    <section><h2>Paid plans</h2>
      <p>The mod, achievements and rankings are free. Architect and Master Builder are optional monthly subscriptions that add cosmetic and statistics features on this website and in Discord. They never change anything inside a game and give no advantage in Build Battle.</p>
      <p>Payments are taken by Stripe. Better Battle never sees or stores your card details. A subscription renews every month until you cancel it, which you can do at any time from your Account page; you keep the plan until the end of the period you have paid for.</p>
      <p>If you are under 18, you need a parent's or guardian's permission to buy a plan. If you bought one by mistake, contact us on Discord within 14 days and we will refund it. Where the law gives you a right to cancel within 14 days, that right applies.</p>
      <p>Features can change over time. If a paid feature you rely on is removed, you can cancel and ask for a refund of the current period. If the service shuts down, subscriptions are cancelled and the unused part of the current period is refunded.</p>
      <p>Deleting your account cancels your subscription immediately. Accounts that break these terms can lose their plan without a refund.</p></section>
    <section><h2>Changes</h2>
      <p>These terms can change. The date at the top shows the latest version.</p></section>`, true, "4 December 2026");
}

function cookiesPage() {
  legalPage("Cookies", `
    <section><h2>Login cookies</h2>
      <p><code>bb_session</code> is an HttpOnly login cookie that lasts 30 days. It is cleared when you log out. <code>bb_oauth</code> is a short-lived state cookie used only during Discord login.</p></section>
    <section><h2>Browser storage</h2>
      <p>A password reset link temporarily uses <code>sessionStorage</code> so the reset code can be removed from your address bar. The admin page stores its token and display name in <code>localStorage</code>.</p></section>
    <section><h2>Other requests</h2>
      <p>Better Battle does not use analytics, ads or tracking cookies. Cloudflare carries site traffic. Player heads load from mc-heads.net and Discord avatars load from cdn.discordapp.com.</p></section>`);
}

function supportPage() {
  legalPage("Support", `
    <section><h2>Installing the mod</h2>
      <p>Put the Fabric (26.3, 26.2 or 26.1) or Forge 1.8.9 jar in your Minecraft <code>mods</code> folder. The <a href="/install" data-link>install page</a> has step-by-step instructions for each.</p></section>
    <section><h2>Linking your account</h2>
      <p>Get a code from the Account page, then run <code>/bb link &lt;code&gt;</code> in game.</p></section>
    <section><h2>“Couldn't upload your games”</h2>
      <p>Your games are saved on your computer and upload by themselves once the server answers. The message says why the upload failed. Run <code>/bb sync</code> to try again straight away; it tells you if it worked. If a single game is invalid, the mod skips it so the rest can upload.</p></section>
    <section><h2>Stats are not updating</h2>
      <p>Hypixel totals refresh every few days.</p></section>
    <section><h2>Getting a copy of your data</h2>
      <p>Sign in and use Download my data on the Account page. For help, corrections or removal requests, contact us on Discord.</p></section>
    <section><h2>Using the Discord bot</h2>
      <p>Use the Better Battle bot: <code>/download</code>, <code>/stats</code>, <code>/verify</code>, and the Open a ticket button in the support channel.</p></section>
    <section><h2>Deleting your account</h2>
      <p>Use the Delete account section at the bottom of the Account page. If your account has no password, type <code>DELETE</code> to confirm.</p></section>
    <section><h2>Challenge ideas</h2>
      <p>Got an idea for a Better Battle challenge? <a href="/challenges/submit" data-link>Submit it here</a>. Approved ideas are added to the mod.</p></section>
    <section><h2>Contact</h2>
      <p>For account data copies, corrections or removal requests, contact us on Discord.</p>
      <p class="contact-block">${supportContact()}</p></section>`, false);
}

const CHALLENGE_MODES = [["any", "Any mode"], ["solo", "Solo"], ["teams", "Teams"], ["pro", "Pro"], ["gtb", "Guess the Build"], ["speed_builders", "Speed Builders"]];
const CHALLENGE_ERRORS = {
  too_fast: "That was quick! Take a second to check your idea, then send it again.",
  form_expired: "This page has been open a long time. Refresh it and try again.",
  too_many_links: "Please keep it to two links at most.",
  looks_like_spam: "That looks like spam. Write it out normally and try again.",
  daily_limit: "You've sent the most ideas allowed today. Thanks! Try again tomorrow.",
  rate_limited: "You've sent a few ideas already. Try again in an hour.",
  already_submitted: "Someone has already sent this exact idea.",
  bad_request: "Check the fields: the title needs 4 to 80 characters and the description 20 to 1000.",
};

function submitChallengePage() {
  document.title = "Submit a challenge · Better Battle";
  const startedAt = Date.now();
  app.innerHTML = `
    <article class="card legal-page">
      <header class="legal-head">
        <h1>Submit a challenge</h1>
        <p class="sub">Share an idea for a community challenge. We read every one, and approved ideas are added to the mod.</p>
      </header>
      <form id="challenge-form" class="challenge-form" novalidate>
        <label class="field"><span>Challenge name</span>
          <input name="title" required minlength="4" maxlength="80" placeholder="Win a Guess the Build game without the word hint"></label>
        <label class="field"><span>Game mode</span>
          <select name="mode">${CHALLENGE_MODES.map(([v, l]) => `<option value="${v}">${l}</option>`).join("")}</select></label>
        <label class="field"><span>How it works</span>
          <textarea name="description" required minlength="20" maxlength="1000" rows="6" placeholder="What do you have to do, and how should the mod check it?"></textarea>
          <small><span id="challenge-count">0</span> / 1000</small></label>
        <label class="field"><span>Minecraft name <small>(optional, for credit)</small></span>
          <input name="mcName" maxlength="16" pattern="[A-Za-z0-9_]{1,16}" autocomplete="off"></label>
        <label class="field"><span>Discord or email <small>(optional, if you'd like a reply)</small></span>
          <input name="contact" maxlength="120" autocomplete="off"></label>
        <label class="challenge-hp" aria-hidden="true">Website <input name="website" tabindex="-1" autocomplete="off"></label>
        <p class="form-error" id="challenge-error" role="alert" hidden></p>
        <button class="btn" type="submit">Send idea</button>
        <p class="sub">Up to 3 ideas an hour. Please keep it about Build Battle.</p>
      </form>
    </article>`;
  const form = document.getElementById("challenge-form");
  const error = document.getElementById("challenge-error");
  form.description.addEventListener("input", () => { document.getElementById("challenge-count").textContent = form.description.value.length; });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    error.hidden = true;
    const data = Object.fromEntries(new FormData(form));
    if (data.title.trim().length < 4 || data.description.trim().length < 20) {
      error.textContent = CHALLENGE_ERRORS.bad_request;
      error.hidden = false;
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await request("POST", "/challenges/submit", { ...data, startedAt });
      form.outerHTML = `<section><h2>Thanks!</h2><p>Your idea was sent. If it's approved, it'll show up in a future update of the mod.</p>
        <p><a href="/challenges/submit" data-link>Send another idea</a></p></section>`;
    } catch (err) {
      error.textContent = CHALLENGE_ERRORS[err.message] ?? "Couldn't send your idea. Try again in a minute.";
      error.hidden = false;
      button.disabled = false;
    }
  });
}

// Search box in the top bar

const searchForm = document.getElementById("search-form");
const searchInput = document.getElementById("search-input");
const suggestions = document.getElementById("suggest");
let searchTimer;
let searchGeneration = 0;

function closeSuggestions() {
  clearTimeout(searchTimer);
  searchGeneration++;
  suggestions.hidden = true;
}

searchInput.addEventListener("input", () => {
  closeSuggestions();
  const q = searchInput.value.trim();
  if (!NAME_RE.test(q)) return;
  const generation = searchGeneration;
  searchTimer = setTimeout(async () => {
    const rows = await get("/search?q=" + encodeURIComponent(q)).catch(() => []);
    if (generation !== searchGeneration || !searchForm.contains(document.activeElement)) return;
    if (rows.length) stageAtViewport();
    suggestions.innerHTML = rows
      .map((r) => `<li><a href="/p/${esc(r.name)}" data-link><b>${esc(r.name)}</b><span>${num(r.score)}</span></a></li>`)
      .join("");
    suggestions.hidden = rows.length === 0;
  }, 200);
});

searchForm.addEventListener("focusout", (e) => {
  if (!searchForm.contains(e.relatedTarget)) closeSuggestions();
});
suggestions.addEventListener("mousedown", (e) => {
  if (e.button === 0) e.preventDefault();
});
document.addEventListener("pointerdown", (e) => {
  if (!searchForm.contains(e.target)) closeSuggestions();
});
searchForm.addEventListener("keydown", (e) => {
  if (suggestions.hidden) return;
  if (e.key === "Escape") {
    e.preventDefault();
    searchInput.focus();
    closeSuggestions();
  } else if (e.key === "ArrowDown" && e.target === searchInput) {
    e.preventDefault();
    suggestions.querySelector("a")?.focus();
  }
});

searchForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = searchInput.value.trim();
  if (!NAME_RE.test(q)) return;
  searchInput.value = "";
  go("/p/" + q);
});

// Home

async function homePage() {
  document.title = "Better Battle";
  const notice = flashNotice;
  flashNotice = null;
  app.innerHTML = `
    ${notice ? `<p class="status-notice" role="status">${esc(notice)}</p>` : ""}
    <section class="intro">
      <h1>Every Build Battle player, ranked.</h1>
      <p>Look up anyone who has played Build Battle on Hypixel.</p>
      <form class="big-search" id="home-search">
        <label for="home-q" class="sr-only">Minecraft username</label>
        <input id="home-q" placeholder="Minecraft username" maxlength="16" autocomplete="off" spellcheck="false">
        <button class="btn primary" type="submit">View profile</button>
      </form>
      <p class="muted" id="home-stats" style="font-size:13px">&nbsp;</p>
    </section>
    <section class="card">
      <div class="card-head">
        <h2>Top builders</h2>
        <a href="/leaderboard" data-link>See all</a>
      </div>
      <div id="home-top">${leaderboardSkeleton(10)}</div>
    </section>
    ${playerJourney()}`;

  watchJourney(app);

  document.getElementById("home-search").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = document.getElementById("home-q").value.trim();
    if (NAME_RE.test(q)) go("/p/" + q);
  });

  const [stats, board] = await Promise.all([get("/stats").catch(() => null), get("/leaderboard")]);
  if (stats) {
    document.getElementById("home-stats").textContent =
      `${num(stats.rankedPlayers)} players ranked so far, ${num(stats.modUsers)} using the mod`;
  }
  document.getElementById("home-top").innerHTML = leaderboardTable(board.rows.slice(0, 10));
}

// Leaderboard

function leaderboardTable(rows) {
  if (!rows.length) {
    return `<div class="empty">Nobody ranked yet. Players show up here as they're found.</div>`;
  }
  const body = rows.map((r) => `
    <tr data-rank="${r.rank}">
      <td class="num">${num(r.rank)}</td>
      <td>
        <a class="player" href="/p/${esc(r.name)}" data-link>
          <img src="${avatar(r.uuid, 32)}" alt="" width="28" height="28" loading="lazy">
          ${esc(r.name ?? "Unknown")}
          ${r.usesMod ? `<span class="bb-tag" title="Uses Better Battle">BB</span>` : ""}${supporterMark(r.supporter)}
        </a>
      </td>
      <td>${title(r.title)}</td>
      <td class="right num">${num(r.score)}</td>
      <td class="right">${num(r.wins)}</td>
      <td class="right">${r.level ? num(r.level) : `<span class="muted">–</span>`}</td>
    </tr>`).join("");

  return `
    <div class="table-scroll">
      <table>
        <thead>
          <tr><th>#</th><th>Player</th><th>Title</th><th class="right">Score</th><th class="right">Wins</th><th class="right">Level</th></tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

async function leaderboardPage() {
  const query = new URLSearchParams(location.search);
  const page = Math.max(1, Number(query.get("page")) || 1);
  const boardId = /^[a-z]{1,16}$/.test(query.get("board") ?? "") ? query.get("board") : "score";
  const link = (n) => `/leaderboard?${boardId === "score" ? "" : `board=${boardId}&`}page=${n}`;
  document.title = "Leaderboard · Better Battle";
  app.innerHTML = `
    <section class="card">
      <div class="card-head">
        <div>
          <h2>Leaderboard</h2>
          <p class="sub" id="lb-sub">Ranked by Build Battle score</p>
        </div>
      </div>
      <div class="lb-bar">
        <span class="lb-pick" id="lb-pick"></span>
        <div class="pager" id="lb-pager"></div>
      </div>
      <form class="lb-find" id="lb-find" role="search">
        <label class="sr-only" for="lb-q">Find a player or position</label>
        <input id="lb-q" type="search" placeholder="Find a player or position, e.g. Koidu or 250" maxlength="16" autocomplete="off">
        <button class="btn" type="submit">Find</button>
        <span class="muted" id="lb-find-msg" role="status"></span>
      </form>
      <div id="lb-body">${leaderboardSkeleton(50)}</div>
    </section>`;

  const [board, picker] = await Promise.all([
    get(`/leaderboard?page=${page}${boardId === "score" ? "" : "&board=" + boardId}`).catch(() => null),
    boardPicker(boardId),
  ]);
  if (!board) {
    document.getElementById("lb-body").innerHTML = `<div class="empty">That leaderboard doesn't exist. <a href="/leaderboard" data-link>Back to score</a></div>`;
    return;
  }
  const pages = Math.max(1, Math.ceil(board.total / 50));

  document.getElementById("lb-pick").innerHTML = picker;
  document.getElementById("board-pick")?.addEventListener("change", (e) => {
    go(e.target.value === "score" ? "/leaderboard" : "/leaderboard?board=" + e.target.value);
  });
  document.getElementById("lb-sub").textContent =
    `Ranked by ${board.board ? board.board.name : "Build Battle score"}, ${num(board.total)} players`;
  document.getElementById("lb-body").innerHTML = board.board ? boardTable(board) : leaderboardTable(board.rows);
  const find = Number(query.get("find")) || 0;
  const hit = find ? app.querySelector(`tr[data-rank="${find}"]`) : null;
  if (hit) { hit.classList.add("lb-hit"); hit.scrollIntoView({ block: "center" }); }
  document.getElementById("lb-find").addEventListener("submit", async (e) => {
    e.preventDefault();
    const q = document.getElementById("lb-q").value.trim();
    const msg = document.getElementById("lb-find-msg");
    if (!q) return;
    msg.textContent = "Looking…";
    try {
      const r = await get(`/leaderboard/find?board=${boardId}&q=${encodeURIComponent(q)}`);
      msg.textContent = "";
      go(`/leaderboard?${boardId === "score" ? "" : `board=${boardId}&`}page=${r.page}&find=${r.rank}`);
    } catch (err) {
      msg.textContent = err.body?.error === "not_on_board" ? `${q} isn't on this leaderboard.`
        : err.body?.error === "not_found" ? "No player with that name." : "Couldn't search. Try again.";
    }
  });
  document.getElementById("lb-pager").innerHTML = `
    ${page > 1 ? `<a class="btn" href="${link(page - 1)}" data-link>Previous</a>` : ""}
    <span class="muted">Page ${num(page)} of ${num(pages)}</span>
    ${page < pages ? `<a class="btn" href="${link(page + 1)}" data-link>Next</a>` : ""}`;
}

// Profile

function profileError(err, name) {
  if (err.status === 404 && err.body?.error === "never_played_build_battle") {
    return `${esc(err.body.name ?? name)} hasn't played Build Battle yet.`;
  }
  if (err.status === 404) return `There's no Minecraft player called ${esc(name)}.`;
  if (err.status === 503 && err.body?.error === "mojang_unavailable") {
    return "Mojang didn't answer, so we couldn't look up that name. Try again in a minute.";
  }
  if (err.status === 503) {
    return err.body?.reason === "api_key"
      ? "Hypixel rejected our API key, so stats can't be loaded right now. If you run this site, check the logs (bb logs)."
      : "Hypixel didn't answer. Try again in a minute.";
  }
  return "Couldn't load this profile. Try again in a minute.";
}

function stat(label, value, note, key = "") {
  return `
    <div class="stat">
      <span class="stat-label">${esc(label)}</span>
      <span class="stat-value"${key ? ` data-morph="${key}"` : ""} data-tally>${value}</span>
      <span class="stat-note">${esc(note)}</span>
    </div>`;
}

function tile(label, value, key = "") {
  return `<div class="tile"><span>${esc(label)}</span><b${key ? ` data-morph="${key}"` : ""} data-tally>${num(value)}</b></div>`;
}

function meter(left, right, fraction, color) {
  const width = Math.max(0, Math.min(100, fraction * 100)).toFixed(1);
  return `
    <div class="meter">
      <div class="meter-label"><span>${left}</span><span class="muted">${right}</span></div>
      <div class="bar"><div style="width:${width}%${color ? `;background:${esc(color)}` : ""}"></div></div>
    </div>`;
}

async function profilePage(name) {
  document.title = `${name} · Better Battle`;
  app.innerHTML = profileSkeleton();

  let p;
  try {
    [p] = await Promise.all([get("/players/" + encodeURIComponent(name)), meReady]);
  } catch (err) {
    app.innerHTML = `<div class="card empty">${profileError(err, name)}</div>`;
    return;
  }

  document.title = `${p.name} · Better Battle`;
  if (p.name !== name) history.replaceState(null, "", "/p/" + p.name);

  const bb = p.betterBattle;
  const t = p.title;
  const wins = p.hypixel.modeWins;

  const levelMeter = bb
    ? meter(`<b>Level ${num(bb.level)}</b>`, `${num(bb.xpIntoLevel)} / ${num(bb.xpForNext)} XP`, bb.xpIntoLevel / bb.xpForNext)
    : "";
  const titleMeter = t.next
    ? meter(`${title(t.current)} <span class="muted">to</span> ${title(t.next)}`, `${num(t.into)} / ${num(t.span)}`, t.pct, t.next.hex)
    : `<div class="meter-label"><span>${title(t.current)} <span class="muted">(top title)</span></span></div>`;

  await reveal(() => { app.innerHTML = `
    <section class="profile-top">
      <div class="who">
        <img class="avatar" data-morph="avatar" src="${avatar(p.uuid, 96)}" alt="" width="96" height="96">
        <div class="who-text">
          <div class="tags">
            <span class="chip">${title(t.current)}</span>
            ${bb ? `<span class="chip pink">Better Battle</span>` : ""}
            ${supporterChip(p.style?.supporter)}
          </div>
          <h1 data-morph="name">${esc(p.name)}</h1>
          ${p.bio ? `<p class="bio">${esc(p.bio)}</p>` : ""}
          ${levelMeter}
          ${titleMeter}
        </div>
      </div>
      <div class="stats">
        ${stat("Global rank", p.rank ? "#" + num(p.rank) : "–", `out of ${num(p.rankedPlayers)} players`, "stat-1")}
        ${stat("Build Battle score", num(p.score), `${num(p.hypixel.wins)} wins`, "stat-2")}
        ${bb
          ? stat("Crowd score", percent(bb.crowdScore), "average share of max votes", "stat-3")
          : stat("Games played", num(p.hypixel.gamesPlayed), "all modes", "stat-3")}
        ${bb
          ? stat("Aspiring Points", num(bb.ap), `${num(bb.themesBuilt)} themes built`, "stat-4")
          : stat("Correct guesses", num(p.hypixel.correctGuesses), "Guess the Build", "stat-4")}
      </div>
    </section>

    <section class="card sync" data-morph="sync">
      <div class="sync-text">
        <span class="dot${bb ? "" : " off"}"></span>
        <div>
          <b>${bb ? "Synced with the Better Battle mod" : "Hypixel stats only"}</b>
          <span>Stats updated ${timeAgo(p.lastChecked)}</span>
        </div>
      </div>
      ${profileAction(p)}
      <a class="btn" href="/compare/${esc(p.name)}" data-link>Compare</a>
      <button class="btn" id="share-card">Share card</button>
      <button class="btn primary" id="share" data-feedback>${feedbackLabel("Share profile", "Copied")}</button>
    </section>

    <div class="cols">
      <section class="card" data-morph="graph-card">
        <div class="card-head">
          <div>
            <h2>Rank history</h2>
            <p class="sub">Global rank by Build Battle score</p>
          </div>
          <div class="toggle" id="range" role="group" aria-label="Time range">
            <button data-days="30">30d</button>
            <button data-days="90" aria-pressed="true">90d</button>
            <button data-days="365">1y</button>
          </div>
        </div>
        <div class="graph" id="graph"></div>
      </section>
      <section class="card" data-morph="wins-card">
        <h2>Wins by mode</h2>
        <div class="tiles">
          ${tile("Solo", wins.solo, "tile-1")}
          ${tile("Teams", wins.teams, "tile-2")}
          ${tile("Pro", wins.pro, "tile-3")}
          ${tile("Guess the Build", wins.gtb, "tile-4")}
          ${tile("Speed Builders", wins.speedBuilders, "tile-5")}
          ${tile("Total votes", p.hypixel.totalVotes, "tile-6")}
        </div>
      </section>
    </div>

    ${positionsSection()}

    ${profileBuildsSection()}

    ${bb ? modSections(bb) : getModCard()}`; }, app);
  tally(app);

  decorateProfile(p);
  loadPositions(p.name);
  loadProfileBuilds(p.name);
  decorateProfileCrew(p.name);

  document.getElementById("share-card").addEventListener("click", () => openShareCard(p));

  document.getElementById("share").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    const url = `${location.origin}/p/${p.name}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${p.name} on Better Battle`, url });
      } else {
        await navigator.clipboard.writeText(url);
        confirmFeedback(button, "Profile link copied.");
      }
    } catch (err) {
      if (err?.name !== "AbortError") announceFeedback("Couldn't share the link. You can copy it from the address bar.");
    }
  });

  const showRange = async (days) => {
    for (const b of document.querySelectorAll("#range button")) {
      b.setAttribute("aria-pressed", String(Number(b.dataset.days) === days));
    }
    const points = await get(`/players/${encodeURIComponent(p.name)}/rank-history?days=${days}`).catch(() => []);
    drawGraph(document.getElementById("graph"), points, days);
  };

  document.getElementById("range").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-days]");
    if (b) showRange(Number(b.dataset.days));
  });

  showRange(90);
  if (bb) loadModData(p.name, p.style);
}

function profileAction(p) {
  if (me?.minecraft?.uuid === p.uuid) return `<a class="btn" href="/account" data-link>Edit profile</a>`;
  if (p.claimed || me?.minecraft) return "";
  return `<a class="btn" href="${me ? "/account" : "/signup"}" data-link>This is me</a>`;
}

function getModCard() {
  return `
    <section class="card get-mod">
      <div>
        <h2>See the rest of this profile with the mod</h2>
        <p>Better Battle adds your recent games, levels, achievements, weekly challenges and Speed Builders best times. Fabric 26.3, 26.2 and 26.1, and Forge 1.8.9.</p>
      </div>
      <a class="btn primary" href="/install" data-link>Get the mod</a>
    </section>`;
}

function modSections(bb) {
  const modeButtons = Object.entries(MODES)
    .map(([key, label]) => `<button data-mode="${key}">${label}</button>`)
    .join("");

  const grades = ["SS", "S", "A"]
    .map((g) => `<div><b style="color:${GRADE_COLORS[g]}">${num(bb.grades[g])}</b><span>${g} grades</span></div>`)
    .join("");

  return `
    <section class="card">
      <div class="card-head">
        <div>
          <h2>Activity</h2>
          <p class="sub">Games per day, last 26 weeks</p>
        </div>
        <div class="heat-totals">
          <div><b>${num(bb.games)}</b><span>games</span></div>
          <div><b>${num(bb.bestWinStreak)}</b><span>best streak</span></div>
          <div><b>${num(Math.round(bb.playtimeSec / 3600))}h</b><span>played</span></div>
          ${grades}
        </div>
      </div>
      <div class="heat-scroll" id="heat"><div class="loading" style="height:115px"></div></div>
      <div class="legend">Less ${HEAT_COLORS.map((c) => `<i style="background:${c}"></i>`).join("")} More</div>
    </section>

    <div class="cols even">
      <section class="card">
        <div class="card-head">
          <h2>Achievements</h2>
          <span class="muted" id="ach-count"></span>
        </div>
        <div class="ach-grid" id="achievements"><div class="loading" style="height:120px"></div></div>
      </section>
      <section class="card">
        <div class="card-head">
          <h2>This week</h2>
          <span class="muted" style="font-size:12px" id="weekly-reset">resets Monday</span>
        </div>
        <div class="list" id="weekly"></div>
      </section>
    </div>

    <section class="card">
      <h2>Pinned builds</h2>
      <div class="pin-grid" id="pins"></div>
    </section>

    ${spbBestsSection()}

    <section class="card">
      <div class="card-head">
        <h2>Recent games</h2>
        <div class="toggle" id="mode-filter" role="group" aria-label="Mode">
          <button data-mode="" aria-pressed="true">All</button>
          ${modeButtons}
        </div>
      </div>
      <div id="games"><div class="loading" style="height:220px"></div></div>
    </section>`;
}

async function loadModData(name, style) {
  const n = encodeURIComponent(name);
  const [heat, achievements, pins] = await Promise.all([
    get(`/players/${n}/heatmap`).catch(() => []),
    get(`/players/${n}/achievements`).catch(() => ({ unlocked: [], total: 0 })),
    get(`/players/${n}/pins`).catch(() => []),
  ]);

  drawHeatmap(heat);
  await renderAchievements(achievements);
  document.getElementById("achievements")?.insertAdjacentHTML("beforebegin", featuredAchievement(style, achievements));
  loadWeekly(name);
  loadSpbBests(name);

  document.getElementById("pins").innerHTML = pins.length
    ? pins.map((m) => `
        <div class="row-item">
          <div class="badge" style="background:${GRADE_COLORS[m.grade] ?? "#b5aac1"}">${esc(m.grade ?? "–")}</div>
          <div class="row-text">
            <b>${esc(m.theme ?? "Untitled")}</b>
            <span>${esc(MODES[m.mode] ?? m.mode)}, ${m.placement ? ordinal(m.placement) : "–"} of ${num(m.players)}</span>
          </div>
          <span class="num">${num(m.score)}</span>
        </div>`).join("")
    : `<p class="muted">Nothing pinned yet.</p>`;

  const showGames = async (mode) => {
    for (const b of document.querySelectorAll("#mode-filter button")) {
      b.setAttribute("aria-pressed", String(b.dataset.mode === mode));
    }
    const rows = await get(`/players/${n}/matches${mode ? "?mode=" + mode : ""}`).catch(() => []);
    document.getElementById("games").innerHTML = rows.length ? gamesTable(rows) : `<div class="empty">No games here yet.</div>`;
  };

  document.getElementById("mode-filter").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-mode]");
    if (b) showGames(b.dataset.mode);
  });

  showGames("");
}

function gamesTable(rows) {
  const body = rows.map((m) => {
    const place = m.placement === 1 ? "Win" : m.placement ? ordinal(m.placement) : "–";
    return `
      <tr>
        <td><b>${esc(m.theme ?? "–")}</b></td>
        <td class="muted">${esc(MODES[m.mode] ?? m.mode)}</td>
        <td><span class="place${m.placement === 1 ? " win" : ""}">${place}</span></td>
        <td class="right">${num(m.score)}</td>
        <td class="right">${percent(m.crowd_score, 0)}</td>
        <td class="num" style="font-weight:700;color:${GRADE_COLORS[m.grade] ?? "inherit"}">${esc(m.grade ?? "–")}</td>
        <td class="right" style="color:var(--pink-text)">${m.xp_earned ? "+" + num(m.xp_earned) : "–"}</td>
        <td class="right muted">${timeAgo(m.played_at)}</td>
      </tr>`;
  }).join("");

  return `
    <div class="table-scroll">
      <table>
        <thead>
          <tr><th>Theme</th><th>Mode</th><th>Place</th><th class="right">Score</th><th class="right">Crowd</th><th>Grade</th><th class="right">XP</th><th class="right">When</th></tr>
        </thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

function drawHeatmap(days) {
  const games = new Map(days.map((d) => [String(d.day).slice(0, 10), d.games]));
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  // 26 columns of Monday-to-Sunday, ending with the current week
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - ((today.getUTCDay() + 6) % 7) - 25 * 7);

  let cells = "";
  for (let i = 0; i < 26 * 7; i++) {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + i);
    if (day > today) {
      cells += "<div></div>";
      continue;
    }
    const key = day.toISOString().slice(0, 10);
    const count = games.get(key) ?? 0;
    const level = count === 0 ? 0 : count < 5 ? 1 : count < 10 ? 2 : count < 20 ? 3 : 4;
    cells += `<div style="background:${HEAT_COLORS[level]}" title="${key}: ${count} game${count === 1 ? "" : "s"}"></div>`;
  }

  document.getElementById("heat").innerHTML = `
    <div class="heat">
      <div class="heat-days"><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span><span>Sun</span></div>
      <div class="heat-grid">${cells}</div>
    </div>`;
}

function drawGraph(el, points, days) {
  if (points.length < 2) {
    el.className = "graph empty-graph";
    el.innerHTML = `<p class="empty">Not enough history yet. A point is added every day, so check back tomorrow.</p>`;
    return;
  }
  el.className = "graph";

  const W = 600;
  const H = 200;
  const ranks = points.map((p) => p.rank);
  const best = Math.min(...ranks);
  const worst = Math.max(...ranks);
  const x = (i) => (i / (points.length - 1)) * W;
  // best rank sits at the top
  const y = (rank) => 12 + ((rank - best) / Math.max(1, worst - best)) * (H - 24);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(p.rank).toFixed(1)}`).join(" ");
  const last = points[points.length - 1];

  el.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Rank went from #${num(points[0].rank)} to #${num(last.rank)}">
      <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#2c2c33" stroke-dasharray="4 4"/>
      <path class="rank-line" d="${line}" fill="none" stroke="#55ff55" stroke-width="3" stroke-linejoin="miter" vector-effect="non-scaling-stroke"/>
    </svg>
    <div class="tip end-tip" style="left:100%;top:${(y(last.rank) / H) * 100}%;transform:translate(-100%,-130%)">#${num(last.rank)}</div>
    <div class="axis"><span>${days >= 365 ? "1 year ago" : `${days} days ago`}</span><span>Today</span></div>`;

  const svg = el.querySelector("svg");
  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  el.appendChild(tip);

  svg.addEventListener("mousemove", (e) => {
    const box = svg.getBoundingClientRect();
    const i = Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - box.left) / box.width) * (points.length - 1))));
    const p = points[i];
    tip.hidden = false;
    tip.style.left = (x(i) / W) * 100 + "%";
    tip.style.top = (y(p.rank) / H) * 100 + "%";
    tip.innerHTML = `<span class="muted">${esc(String(p.date).slice(0, 10))}</span> #${num(p.rank)}`;
  });
  svg.addEventListener("mouseleave", () => (tip.hidden = true));
}

// Accounts

let me = null;
let linkPoll;

const DISCORD_ICON = `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>`;

const AUTH_ERRORS = {
  email_taken: `There's already an account with that email. <a href="/login" data-link>Log in instead</a>`,
  wrong_login: "That email and password don't match.",
  rate_limited: "Too many tries. Wait a minute and try again.",
  bad_request: "Enter a valid email and a password of at least 8 characters.",
  discord: "Discord login didn't go through. Try again.",
  discord_off: "Discord login isn't set up on this site yet.",
};

function displayName(user) {
  return user.minecraft?.name ?? user.discord?.name ?? user.email?.split("@")[0] ?? "You";
}

function faceFor(user, size) {
  if (user.minecraft) return avatar(user.minecraft.uuid, size);
  return user.discord?.avatarUrl ?? null;
}

function renderAccountLink() {
  updateLaunchScreen(me);
  setMenuAccount(me, async () => {
    await request("POST", "/auth/logout").catch(() => {});
    setMe(null);
    go("/");
  });
  const link = document.getElementById("account-link");
  if (!me) {
    link.href = "/login";
    link.className = "account-link";
    link.textContent = "Log in";
    return;
  }
  const face = faceFor(me, 32);
  link.href = "/account";
  link.className = "account-link signed-in";
  link.innerHTML = `
    ${face ? `<img src="${esc(face)}" alt="" width="28" height="28">` : `<span class="initial">${esc(displayName(me)[0].toUpperCase())}</span>`}
    <span>${esc(displayName(me))}</span>`;
}

async function loadMe() {
  me = await get("/me").catch(() => null);
  renderAccountLink();
}

function setMe(user) {
  me = user;
  renderAccountLink();
}

function queryError() {
  return new URLSearchParams(location.search).get("error");
}

// ---- Password reset

async function forgotPage() {
  document.title = "Reset your password · Better Battle";
  app.innerHTML = `
    <section class="card auth">
      <div class="auth-head">
        <h1>Reset your password</h1>
        <p class="sub">Enter the email you signed up with and we'll send you a link to choose a new password.</p>
      </div>
      <form class="form" id="forgot-form" novalidate>
        <label class="field">
          <span>Email</span>
          <input type="email" name="email" autocomplete="email" required maxlength="254">
        </label>
        <p class="form-error" id="forgot-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit">Send reset link</button>
      </form>
      <p class="auth-switch">Remembered it? <a href="/login" data-link>Log in</a></p>
    </section>`;
  const form = document.getElementById("forgot-form");
  const errorBox = document.getElementById("forgot-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    if (!email.includes("@")) {
      errorBox.textContent = "Enter the email you signed up with.";
      errorBox.hidden = false;
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      await request("POST", "/auth/forgot", { email });
      form.outerHTML = `<p class="auth-sent" role="status">If there's an account for <b>${esc(email)}</b>, a reset link is on its way. It works for one hour. Check your spam folder if it doesn't arrive in a few minutes.</p>`;
    } catch (err) {
      errorBox.innerHTML = err.message === "email_unavailable"
        ? `Password reset by email isn't available right now. If you signed up with Discord, <a href="/login" data-link>log in with Discord</a>; otherwise ask on <a href="/support" data-link>Support</a>.`
        : err.message === "rate_limited" ? AUTH_ERRORS.rate_limited : "Something went wrong. Try again in a minute.";
      errorBox.hidden = false;
      button.disabled = false;
    }
  });
}

async function resetPage() {
  document.title = "Choose a new password · Better Battle";
  // Keep the token out of the address bar, history and any link this page leads to
  const token = new URLSearchParams(location.search).get("token") ?? sessionStorage.getItem("bb_reset_token") ?? "";
  try { if (token) sessionStorage.setItem("bb_reset_token", token); } catch {}
  if (location.search) history.replaceState(null, "", "/reset");
  if (!token) {
    app.innerHTML = `<section class="card auth"><div class="auth-head"><h1>That link isn't complete</h1>
      <p class="sub">Open the link from your email again, or <a href="/forgot" data-link>ask for a new one</a>.</p></div></section>`;
    return;
  }
  app.innerHTML = `
    <section class="card auth">
      <div class="auth-head">
        <h1>Choose a new password</h1>
        <p class="sub">You'll be logged out everywhere else.</p>
      </div>
      <form class="form" id="reset-form" novalidate>
        <label class="field">
          <span>New password</span>
          <input type="password" name="password" autocomplete="new-password" required minlength="8" maxlength="200">
          <small>At least 8 characters.</small>
        </label>
        <label class="field">
          <span>Type it again</span>
          <input type="password" name="again" autocomplete="new-password" required minlength="8" maxlength="200">
        </label>
        <p class="form-error" id="reset-error" role="alert" hidden></p>
        <button class="btn primary wide" type="submit" data-feedback>Save new password</button>
      </form>
    </section>`;
  const form = document.getElementById("reset-form");
  const errorBox = document.getElementById("reset-error");
  const show = (html) => { errorBox.innerHTML = html; errorBox.hidden = false; };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const password = form.password.value;
    if (password.length < 8) return show("Use at least 8 characters.");
    if (password !== form.again.value) return show("The two passwords don't match.");
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      setMe(await request("POST", "/auth/reset", { token, password }));
      try { sessionStorage.removeItem("bb_reset_token"); } catch {}
      accountNotice = "Password saved.";
      go("/account");
    } catch (err) {
      show(err.message === "reset_link_invalid"
        ? `This link has expired or was already used. <a href="/forgot" data-link>Ask for a new one</a>.`
        : err.message === "rate_limited" ? AUTH_ERRORS.rate_limited : "Something went wrong. Try again in a minute.");
      button.disabled = false;
    }
  });
}

async function authPage(mode) {
  await meReady;
  if (me) {
    history.replaceState(null, "", "/account");
    return accountPage();
  }

  const signup = mode === "signup";
  document.title = `${signup ? "Sign up" : "Log in"} · Better Battle`;
  const providers = await get("/auth/providers").catch(() => ({ discord: false }));
  const error = AUTH_ERRORS[queryError()];

  app.innerHTML = `
    <section class="card auth">
      <div class="auth-head">
        <h1>${signup ? "Create your account" : "Welcome back"}</h1>
        <p class="sub">${signup
          ? "Claim your profile, write a bio and pin your best builds."
          : "Log in to edit your profile and pins."}</p>
      </div>
      ${providers.discord ? `
        <a class="btn discord" href="${API}/auth/discord">${DISCORD_ICON}Continue with Discord</a>
        <div class="or"><span>or with email</span></div>` : ""}
      <form class="form" id="auth-form" novalidate>
        <label class="field">
          <span>Email</span>
          <input type="email" name="email" autocomplete="email" required maxlength="254">
        </label>
        <label class="field">
          <span>Password</span>
          <input type="password" name="password" autocomplete="${signup ? "new-password" : "current-password"}" required minlength="8" maxlength="200">
          ${signup ? `<small>At least 8 characters.</small>` : `<small><a href="/forgot" data-link>Forgot your password?</a></small>`}
        </label>
        <p class="form-error" id="auth-error" role="alert"${error ? "" : " hidden"}>${error ?? ""}</p>
        <button class="btn primary wide" type="submit">${signup ? "Create account" : "Log in"}</button>
      </form>
      ${signup ? `<p class="auth-terms">By creating an account you agree to the <a href="/terms" data-link>Terms</a> and the <a href="/privacy" data-link>Privacy Policy</a>.</p>` : ""}
      <p class="auth-switch">${signup
        ? `Already have an account? <a href="/login" data-link>Log in</a>`
        : `New here? <a href="/signup" data-link>Create an account</a>`}</p>
    </section>`;

  const form = document.getElementById("auth-form");
  const errorBox = document.getElementById("auth-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || password.length < 8) {
      errorBox.innerHTML = AUTH_ERRORS.bad_request;
      errorBox.hidden = false;
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    try {
      setMe(await request("POST", signup ? "/auth/signup" : "/auth/login",
        { email, password }));
      go("/account");
    } catch (err) {
      errorBox.innerHTML = AUTH_ERRORS[err.message] ?? "Something went wrong. Try again in a minute.";
      errorBox.hidden = false;
      button.disabled = false;
    }
  });
}

async function accountPage() {
  await meReady;
  if (!me) {
    history.replaceState(null, "", "/login");
    return authPage("login");
  }
  document.title = "Your account · Better Battle";
  const providers = await get("/auth/providers").catch(() => ({ discord: false }));
  const error = queryError() === "discord_taken"
    ? "That Discord account is already linked to a different Better Battle account."
    : null;
  if (queryError()) history.replaceState(null, "", "/account");
  const notice = accountNotice;
  accountNotice = null;

  app.innerHTML = `
    <section class="account-top">
      <div>
        <h1>Your account</h1>
        <p class="sub">Signed in as ${esc(me.email ?? me.discord?.name ?? displayName(me))}</p>
      </div>
      <button class="btn" id="logout">Log out</button>
    </section>
    ${error ? `<p class="form-error">${esc(error)}</p>` : ""}
    ${notice ? `<p class="status-notice feedback-notice" role="status"><span aria-hidden="true">✓</span> ${esc(notice)}</p>` : ""}

    <section class="card" id="mc-card"></section>

    <section class="card" id="plan-card"></section>

    <div class="cols even">
      <section class="card">
        <div class="card-head">
          <div>
            <h2>Bio</h2>
            <p class="sub">${me.minecraft ? "Shown on your public profile" : "Shown on your profile once your Minecraft account is linked"}</p>
          </div>
          <span class="muted counter" id="bio-count"></span>
        </div>
        <form class="form" id="bio-form">
          <label class="sr-only" for="bio">Bio</label>
          <textarea id="bio" name="bio" maxlength="1000" rows="5" placeholder="What do you like to build?">${esc(me.bio ?? "")}</textarea>
          <div class="form-row">
            <span class="muted saved" id="bio-status" role="status"></span>
            <button class="btn primary" type="submit" data-feedback>${feedbackLabel("Save bio", "Saved")}</button>
          </div>
        </form>
      </section>
      <section class="card">
        <h2>Sign-in methods</h2>
        <div class="list">
          <div class="row-item">
            <div class="row-icon">@</div>
            <div class="row-text"><b>Email</b><span>${me.email ? esc(me.email) : "Not set"}</span></div>
          </div>
          <div class="row-item">
            <div class="row-icon discord-icon">${DISCORD_ICON}</div>
            <div class="row-text"><b>Discord</b><span>${me.discord ? esc(me.discord.name) : "Not connected"}</span></div>
            ${me.discord
              ? `<span class="chip pink">Connected</span>`
              : providers.discord ? `<a class="btn small" href="${API}/auth/discord">Connect</a>` : ""}
          </div>
        </div>
      </section>
    </div>

    <section class="card voice-card">
      <div class="card-head">
        <div>
          <h2>Voice chat</h2>
          <p class="sub">Talk on the Better Battle Discord with your teammate or your party. Press Voice in the B menu or type <code>/bb voice</code> in game.</p>
        </div>
      </div>
      <label class="check">
        <input type="checkbox" id="voice-on"${me.voiceEnabled ? " checked" : ""}>
        <span>Allow voice chat</span>
      </label>
      <p class="muted">Off unless you turn it on, and you can turn it off any time. Turning it off takes you out of any call straight away. You also need a linked Discord account in the Better Battle server. Everyone in a call has to press Voice themselves and name each other, so nobody can put you in a call. You can leave whenever you like, and you can block or report anyone with Discord's own tools. Calls aren't recorded, and the channel is deleted once it's empty.</p>
      <p class="muted">Better Battle isn't made by or affiliated with Hypixel. Follow Hypixel's rules when you use it.</p>
      <span class="muted saved" id="voice-status" role="status"></span>
    </section>

    <section class="card" id="pins-card"></section>

    ${accountBuildsSections()}

    <section class="card export-card">
      <div>
        <h2>Download my data</h2>
        <p class="muted">Save a copy of the information linked to your account.</p>
      </div>
      <a class="btn" href="${API}/me/export">Download my data</a>
    </section>

    <section class="card danger-card">
      <div>
        <h2>Delete account</h2>
        <p class="muted">This removes your Better Battle account data, including matches, pins and achievements. Public Hypixel stats in the global ranking are not deleted.</p>
      </div>
      <form class="form" id="delete-account-form">
        ${me.hasPassword ? `
          <label class="field">
            <span>Confirm with your password</span>
            <input type="password" name="password" autocomplete="current-password" maxlength="200" required>
          </label>` : `
          <label class="field">
            <span>Type DELETE to confirm</span>
            <input type="text" name="confirm" autocomplete="off" maxlength="6" pattern="DELETE" required>
          </label>`}
        <p class="form-error" id="delete-account-error" role="alert" hidden></p>
        <div class="form-row"><button class="btn danger" type="submit">Delete account</button></div>
      </form>
    </section>`;

  document.getElementById("logout").addEventListener("click", async () => {
    await request("POST", "/auth/logout").catch(() => {});
    setMe(null);
    go("/");
  });

  renderMinecraftCard(providers);
  renderPlanCard(document.getElementById("plan-card"));
  setUpBio();
  setUpVoice();
  setUpPins();
  setUpAccountBuilds();
  setUpAccountDeletion();
}

function renderMinecraftCard(providers) {
  const card = document.getElementById("mc-card");
  if (me.minecraft) {
    card.innerHTML = `
      <div class="card-head">
        <div class="linked">
          <img class="avatar small" src="${avatar(me.minecraft.uuid, 64)}" alt="" width="56" height="56">
          <div>
            <span class="sub">Minecraft account</span>
            <h2 class="linked-name">${esc(me.minecraft.name)}</h2>
          </div>
          <span class="chip pink">Linked</span>
        </div>
        <a class="btn" href="/p/${esc(me.minecraft.name)}" data-link>View your profile</a>
      </div>`;
    return;
  }

  card.innerHTML = `
    <div>
      <h2>Link your Minecraft account</h2>
      <p class="sub">This claims your profile: your games from the mod show up on it, and your bio and pins appear on it.</p>
    </div>
    <div class="link-ways">
      <div class="link-way">
        <div class="step-title"><span class="step">1</span><b>In game, with the mod</b></div>
        <p class="muted">Get a code, then type the command in Minecraft chat while the Better Battle mod is running.</p>
        <div id="code-box"><button class="btn primary" id="get-code">Get a link code</button></div>
      </div>
      <div class="link-way">
        <div class="step-title"><span class="step">2</span><b>Through your Hypixel profile</b></div>
        ${me.discord ? `
          <p class="muted">On Hypixel, open <b>My Profile</b> (your head in the hotbar) → <b>Social Media</b> → <b>Discord</b>, and enter <code>${esc(me.discord.name)}</code>. Then check it here.</p>
          <form class="inline-form" id="hypixel-form">
            <label class="sr-only" for="mc-name">Minecraft username</label>
            <input id="mc-name" placeholder="Minecraft username" maxlength="16" autocomplete="off" spellcheck="false">
            <button class="btn" type="submit">Check</button>
          </form>
          <p class="form-error" id="hypixel-error" role="alert" hidden></p>` : `
          <p class="muted">Uses the Discord link on your Hypixel profile, so it needs Discord connected here first.</p>
          ${providers.discord ? `<a class="btn" href="${API}/auth/discord">${DISCORD_ICON}Connect Discord</a>` : `<p class="muted">Discord login isn't set up on this site yet.</p>`}`}
      </div>
    </div>`;

  document.getElementById("get-code").addEventListener("click", getLinkCode);

  const form = document.getElementById("hypixel-form");
  if (!form) return;
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = document.getElementById("mc-name").value.trim();
    const errorBox = document.getElementById("hypixel-error");
    if (!NAME_RE.test(name)) {
      errorBox.textContent = "That isn't a valid Minecraft username.";
      errorBox.hidden = false;
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    button.textContent = "Checking…";
    try {
      setMe(await request("POST", "/me/claim/hypixel", { name }));
      accountPage();
    } catch (err) {
      errorBox.innerHTML = hypixelError(err, name);
      errorBox.hidden = false;
      button.disabled = false;
      button.textContent = "Check";
    }
  });
}

function hypixelError(err, name) {
  switch (err.message) {
    case "not_found": return `There's no Minecraft player called ${esc(name)}.`;
    case "discord_mismatch": {
      const found = err.body?.hypixelDiscord;
      return found
        ? `${esc(name)}'s Hypixel profile says <code>${esc(found)}</code>, not <code>${esc(me.discord.name)}</code>.`
        : `${esc(name)} hasn't set a Discord on Hypixel yet. It can take a minute to show up after you set it.`;
    }
    case "already_claimed": return `${esc(name)} is already linked to another Better Battle account.`;
    case "already_linked": return "Your account is already linked to a Minecraft account.";
    case "hypixel_unavailable": return "Hypixel didn't answer. Try again in a minute.";
    case "rate_limited": return "Too many tries. Wait a minute and try again.";
    default: return "Couldn't check that right now. Try again in a minute.";
  }
}

async function getLinkCode() {
  const box = document.getElementById("code-box");
  let link;
  try {
    link = await request("POST", "/me/link-code");
  } catch {
    box.insertAdjacentHTML("beforeend", `<p class="form-error">Couldn't get a code. Try again.</p>`);
    return;
  }
  const command = `/bb link ${link.code}`;
  box.innerHTML = `
    <div class="code">
      <code>${esc(command)}</code>
      <button class="btn small" id="copy-code" data-feedback>${feedbackLabel("Copy", "Copied")}</button>
    </div>
    <p class="muted waiting"><span class="dot pulse"></span>Waiting for you in game… The code works for 10 minutes.</p>`;

  document.getElementById("copy-code").addEventListener("click", async (e) => {
    const button = e.currentTarget;
    try {
      await navigator.clipboard.writeText(command);
      confirmFeedback(button, "Link command copied.");
    } catch {
      announceFeedback("Couldn't copy automatically. You can select the command and copy it.");
    }
  });

  const expires = new Date(link.expiresAt).getTime();
  clearInterval(linkPoll);
  linkPoll = setInterval(async () => {
    if (location.pathname !== "/account") return clearInterval(linkPoll);
    if (Date.now() > expires) {
      clearInterval(linkPoll);
      box.innerHTML = `<p class="muted">That code expired.</p><button class="btn primary" id="get-code">Get a new code</button>`;
      document.getElementById("get-code").addEventListener("click", getLinkCode);
      return;
    }
    const fresh = await get("/me").catch(() => null);
    if (fresh?.minecraft) {
      clearInterval(linkPoll);
      setMe(fresh);
      accountPage();
    }
  }, 3000);
}

function setUpVoice() {
  const box = document.getElementById("voice-on");
  const status = document.getElementById("voice-status");
  if (!box) return;
  box.addEventListener("change", async () => {
    box.disabled = true;
    try {
      setMe(await request("PUT", "/me/voice", { enabled: box.checked }));
      status.textContent = box.checked ? "Saved. Voice chat is on for your account." : "Saved. Voice chat is off for your account.";
    } catch {
      box.checked = !box.checked;
      status.textContent = "Couldn't save. Try again.";
    }
    box.disabled = false;
  });
}

function setUpBio() {
  const form = document.getElementById("bio-form");
  const input = document.getElementById("bio");
  const count = document.getElementById("bio-count");
  const status = document.getElementById("bio-status");
  const button = form.querySelector("button");
  const update = () => (count.textContent = `${num(input.value.length)} / 1,000`);
  update();
  input.addEventListener("input", () => {
    update();
    clearFeedback(button);
    status.textContent = "";
  });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (button.disabled) return;
    const bio = input.value;
    button.disabled = true;
    try {
      setMe(await request("PUT", "/me", { bio }));
      if (input.value === bio) {
        confirmFeedback(button);
        status.textContent = "Saved";
      }
    } catch (err) {
      status.textContent = err.body?.error === "inappropriate"
        ? "Your bio has a word that isn't allowed. Change it and save again."
        : "Couldn't save. Try again.";
    } finally {
      button.disabled = false;
    }
  });
}

function setUpAccountDeletion() {
  const form = document.getElementById("delete-account-form");
  const errorBox = document.getElementById("delete-account-error");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = me.hasPassword
      ? { password: form.password.value }
      : { confirm: form.confirm.value };
    if (!me.hasPassword && payload.confirm !== "DELETE") {
      errorBox.textContent = "Type DELETE to confirm.";
      errorBox.hidden = false;
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    errorBox.hidden = true;
    try {
      await request("DELETE", "/me", payload);
      setMe(null);
      flashNotice = "Your account was deleted.";
      go("/");
    } catch (err) {
      errorBox.textContent = ({
        wrong_password: "That password is not correct.",
        confirm_required: "Type DELETE to confirm.",
        rate_limited: "Too many attempts. Wait a minute and try again.",
      })[err.message] ?? "Couldn't delete the account. Try again.";
      errorBox.hidden = false;
      button.disabled = false;
    }
  });
}

function pinRow(m, actions) {
  return `
    <div class="row-item">
      <div class="badge" style="background:${GRADE_COLORS[m.grade] ?? "#b5aac1"}">${esc(m.grade ?? "–")}</div>
      <div class="row-text">
        <b>${esc(m.theme ?? "Untitled")}</b>
        <span>${esc(MODES[m.mode] ?? m.mode)}, ${m.placement ? ordinal(m.placement) : "–"} of ${num(m.players)}, ${timeAgo(m.played_at)}</span>
      </div>
      <span class="num">${num(m.score)}</span>
      <div class="row-actions">${actions}</div>
    </div>`;
}

async function setUpPins() {
  const card = document.getElementById("pins-card");
  if (!me.minecraft) {
    card.innerHTML = `
      <h2>Pinned builds</h2>
      <p class="muted">Link your Minecraft account first. Then you can pin up to 10 of your games to the top of your profile.</p>`;
    return;
  }

  card.innerHTML = `
    <div class="card-head">
      <div>
        <h2>Pinned builds</h2>
        <p class="sub">Up to ${me.plan?.limits?.pins ?? 10} games, shown in this order on your profile${(me.plan?.limits?.pins ?? 10) < 20 ? ` (20 with <a href="/plans" data-link>Architect</a>)` : ""}</p>
      </div>
      <div class="form-row">
        <span class="muted saved" id="pins-status" role="status"></span>
        <button class="btn primary" id="save-pins" data-feedback disabled>${feedbackLabel("Save pins", "Saved")}</button>
      </div>
    </div>
    <div class="list" id="pinned"><div class="loading" style="height:64px"></div></div>
    <div class="card-head">
      <h2 class="minor">Your recent games</h2>
      <span class="muted counter" id="pin-count"></span>
    </div>
    <div class="list" id="recent"><div class="loading" style="height:180px"></div></div>
    <button class="btn more" id="more-games" hidden>Show older games</button>`;

  let [pins, games] = await Promise.all([get("/me/pins").catch(() => []), get("/me/matches").catch(() => [])]);
  let saved = JSON.stringify(pins.map((m) => m.id));

  const status = document.getElementById("pins-status");
  const saveButton = document.getElementById("save-pins");
  const moreButton = document.getElementById("more-games");
  const icon = (d) => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

  const draw = () => {
    const ids = new Set(pins.map((m) => m.id));
    const maxPins = me.plan?.limits?.pins ?? 10;
    const full = pins.length >= maxPins;
    document.getElementById("pin-count").textContent = `${pins.length} of ${maxPins} pinned`;
    document.getElementById("pinned").innerHTML = pins.length
      ? pins.map((m, i) => pinRow(m, `
          <button class="icon-btn" data-up="${i}" aria-label="Move up"${i === 0 ? " disabled" : ""}>${icon("m6 15 6-6 6 6")}</button>
          <button class="icon-btn" data-down="${i}" aria-label="Move down"${i === pins.length - 1 ? " disabled" : ""}>${icon("m6 9 6 6 6-6")}</button>
          <button class="icon-btn" data-unpin="${i}" aria-label="Unpin">${icon("M6 6l12 12M18 6 6 18")}</button>`)).join("")
      : `<p class="muted">Nothing pinned yet. Pick games from the list below.</p>`;
    document.getElementById("recent").innerHTML = games.length
      ? games.map((m, i) => pinRow(m, ids.has(m.id)
          ? `<span class="chip">Pinned</span>`
          : `<button class="btn small" data-pin="${i}"${full ? " disabled" : ""}>Pin</button>`)).join("")
      : `<p class="muted">No games yet. Play a round with the mod and it shows up here.</p>`;
    const changed = JSON.stringify(pins.map((m) => m.id)) !== saved;
    saveButton.disabled = !changed;
    if (changed) {
      clearFeedback(saveButton);
      status.textContent = "Unsaved changes";
    }
  };

  card.addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.pin) pins.push(games[Number(b.dataset.pin)]);
    else if (b.dataset.unpin) pins.splice(Number(b.dataset.unpin), 1);
    else if (b.dataset.up || b.dataset.down) {
      const i = Number(b.dataset.up ?? b.dataset.down);
      const j = b.dataset.up ? i - 1 : i + 1;
      [pins[i], pins[j]] = [pins[j], pins[i]];
    } else return;
    draw();
  });

  saveButton.addEventListener("click", async () => {
    saveButton.disabled = true;
    try {
      pins = await request("PUT", "/me/pins", { matchIds: pins.map((m) => m.id) });
      saved = JSON.stringify(pins.map((m) => m.id));
      draw();
      confirmFeedback(saveButton);
      status.textContent = "Saved";
    } catch {
      status.textContent = "Couldn't save. Try again.";
      saveButton.disabled = false;
    }
  });

  moreButton.hidden = games.length < 25;
  moreButton.addEventListener("click", async () => {
    const older = await get("/me/matches?before=" + encodeURIComponent(games[games.length - 1].played_at)).catch(() => []);
    games = games.concat(older);
    moreButton.hidden = older.length < 25;
    draw();
  });

  draw();
  status.textContent = "";
}

const meReady = loadMe();
render();

// For features.js
export { app, esc, num, percent, ordinal, timeAgo, avatar, title, get, go, request, me, meReady, loadMe, API, MODES, NAME_RE };
