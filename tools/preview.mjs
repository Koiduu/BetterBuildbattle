// Preview the website with sample data. No database, no API key, no npm install.
//   node tools/preview.mjs   →  http://localhost:5173
// Response shapes match api/src/routes/public.ts.
import http from "node:http";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { replayRoute } from "./preview-replays.mjs";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../web");
const PORT = Number(process.env.PORT ?? 5173);
const modVersion = JSON.parse(fs.readFileSync(path.join(WEB, "updates.json"), "utf8")).updates[0].version;
const modJars = Object.fromEntries(["fabric", "fabric262", "forge"].map((loader) => {
  const [name, mc] = { fabric: ["fabric", "26.3"], fabric262: ["fabric", "26.2"], forge: ["forge", "1.8.9"] }[loader];
  const file = `betterbattle-${name}-${mc}-${modVersion}.jar`;
  const jarPath = path.resolve(WEB, "../mod", `${name}-${mc}`, "build/libs", file);
  if (!fs.existsSync(jarPath)) return [loader, null];
  const body = fs.readFileSync(jarPath);
  return [loader, { body, asset: { file, version: modVersion, size: body.length,
    sha256: createHash("sha256").update(body).digest("hex"), download: `/download/${loader}` } }];
}));

const TITLES = [
  ["Rookie", 0, "#FFFFFF", false], ["Untrained", 100, "#AAAAAA", false], ["Amateur", 250, "#555555", false],
  ["Prospect", 500, "#55FF55", false], ["Apprentice", 1000, "#00AA00", false], ["Experienced", 2000, "#55FFFF", false],
  ["Seasoned", 3500, "#00AAAA", false], ["Trained", 5000, "#5555FF", false], ["Skilled", 7500, "#0000AA", false],
  ["Talented", 10000, "#AA00AA", false], ["Professional", 15000, "#FF55FF", false], ["Artisan", 20000, "#FF5555", false],
  ["Expert", 40000, "#AA0000", false], ["Master", 75000, "#FFAA00", false], ["Legend", 100000, "#55FF55", true],
  ["Grandmaster", 200000, "#55FFFF", true], ["Celestial", 300000, "#FF55FF", true], ["Divine", 400000, "#FF5555", true],
  ["Ascended", 500000, "#FFAA00", true],
].map(([name, min, hex, bold]) => ({ name, min, hex, bold }));
function titleProgress(score) {
  let cur = TITLES[0];
  for (const t of TITLES) if (score >= t.min) cur = t;
  const next = TITLES.find((t) => t.min > score) ?? null;
  return { current: cur, next, into: score - cur.min, span: next ? next.min - cur.min : 0,
           pct: next ? (score - cur.min) / (next.min - cur.min) : 1 };
}

// ---- sample players (Koidu's Hypixel numbers are real; everything else is made up) ----
const NAMES = ["Celestia", "Bricklayer", "Ambrosia", "Koidu", "Pixelsmith", "Voxelle", "Terracotta", "MossyCobble",
  "Quartzlight", "OakenShield", "Lumen", "Kestrel", "Marbleous", "Glazed", "Nimbus", "Redstone_Ruby"];
const SCORES = [512340, 433100, 318220, 291650, 244900, 201550, 176400, 151000, 120300, 98500, 76200, 54300, 41200, 22100, 9800, 3400];
const players = NAMES.map((name, i) => ({
  name, uuid: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`, score: SCORES[i],
  wins: Math.round(SCORES[i] / 48), usesMod: [0, 3, 5, 9].includes(i), level: [0, 3, 5, 9].includes(i) ? [61, 42, 28, 9][[0, 3, 5, 9].indexOf(i)] : null,
}));
players[3].uuid = "koidu";   // mc-heads resolves names too
players[3].wins = 6124;

const json = (res, code, body) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
const redirect = (res, location) => { res.writeHead(302, { location }); res.end(); };
const readBody = async (req) => {
  let text = "";
  for await (const chunk of req) text += chunk;
  try { return JSON.parse(text || "{}"); } catch { return {}; }
};

// ---- sample account (one signed-in user at a time, kept in memory) ----
// Getting a link code links the account to Koidu a few seconds later, as if you typed /bb link in game.
let account = null;
let linkCodeAt = 0;
let koiduBio = "Building since 2014. Mostly organics and pagodas. Find me in Aspiring.";
let koiduPins = ["7", "6", "8"];
const KOIDU = { uuid: "koidu", name: "Koidu" };
const linked = () => account?.minecraft?.name === "Koidu";
const meJson = () => ({ ...account, bio: linked() ? koiduBio : account.bio });
const pinRows = () => koiduPins.map((id, i) => ({ ...matches().find((m) => m.id === id), position: i + 1 }));

function profile(p) {
  const rank = players.indexOf(p) + 1;
  const isKoidu = p.name === "Koidu";
  return {
    name: p.name, uuid: p.uuid, score: p.score, title: titleProgress(p.score), rank, rankedPlayers: 412806,
    bio: isKoidu ? koiduBio : null, claimed: isKoidu || p.name === "Celestia",
    lastChecked: new Date(Date.now() - 42 * 60_000).toISOString(),
    hypixel: {
      wins: p.wins, gamesPlayed: p.wins * 3, correctGuesses: isKoidu ? 14462 : Math.round(p.score / 25), totalVotes: isKoidu ? 60227 : Math.round(p.score / 5),
      modeWins: isKoidu ? { solo: 1102, teams: 2047, pro: 353, gtb: 1866, speedBuilders: 756 }
                        : { solo: Math.round(p.wins * .3), teams: Math.round(p.wins * .3), pro: Math.round(p.wins * .05), gtb: Math.round(p.wins * .25), speedBuilders: Math.round(p.wins * .1) },
    },
    betterBattle: p.usesMod ? {
      memberSince: "2026-11-01T00:00:00Z", bio: isKoidu ? koiduBio : null, level: p.level, xp: 0, xpIntoLevel: 3180, xpForNext: 4700,
      ap: 1265, bestWinStreak: 14, games: 4812, crowdScore: 0.873, themesBuilt: 1284,
      grades: { SS: 214, S: 1032, A: 1588 }, playtimeSec: 612 * 3600,
    } : null,
  };
}

function rankHistory(p, days) {
  const end = players.indexOf(p) + 1 || 50;
  const out = [];
  for (let d = days; d >= 0; d--) {
    const t = (days - d) / days;
    const rank = Math.max(1, Math.round(end + (1 - t) * end * 0.6 + Math.sin(d * 0.7) * end * 0.04));
    out.push({ date: new Date(Date.now() - d * 864e5).toISOString().slice(0, 10), rank, score: Math.round(p.score * (0.9 + 0.1 * t)) });
  }
  return out;
}

const THEMES = ["Volcano", "Bakery", "Pirate Ship", "Castle", "Pagoda", "Ice Cream", "Treehouse", "Haunted Lighthouse", "Space Station", "Waterfall"];
const MODES = ["solo", "solo", "teams", "pro", "speed_builders", "gtb", "solo", "pro", "teams", "solo"];
function matches(mode) {
  const rows = THEMES.map((theme, i) => {
    const placement = [1, 3, 2, 6, 1, 1, 4, 1, 2, 1][i];
    const players = MODES[i] === "teams" ? 12 : MODES[i] === "speed_builders" ? 8 : 12;
    const voters = players - (MODES[i] === "teams" ? 2 : 1);
    const score = MODES[i] === "gtb" || MODES[i] === "speed_builders" ? null : [190, 150, 168, 110, 0, 0, 140, 188, 160, 176][i];
    return { id: String(i), played_at: new Date(Date.now() - (i * 17 + 4) * 60_000).toISOString(), mode: MODES[i], theme, placement, players,
      score, grade: ["SS", "A", "S", "B", "S", "S", "A", "SS", "S", "SS"][i],
      crowd_score: score === null ? null : score / (voters * 18), xp_earned: placement === 1 ? 110 : 30 };
  });
  return mode ? rows.filter((r) => r.mode === mode) : rows;
}

function heatmap() {
  const out = [];
  for (let d = 0; d < 182; d++) {
    const v = (d * 37 + (d % 7) * 11) % 9;
    if (v < 2) continue;
    out.push({ day: new Date(Date.now() - d * 864e5).toISOString().slice(0, 10), games: v * 3 - 4, wins: v });
  }
  return out;
}

const ACH = [
  ["Lumberjack", "Win a game using only wood-type blocks", 20], ["Zero Waste III", "Finish 100 Speed Builders rounds at 100% precision", 20],
  ["Hat Trick", "Win 3 games in a row", 10], ["Theme Collector IV", "Build 500 different themes", 30],
  ["Winner Winner VI", "Win 5,000 Build Battle games", 35], ["Score Climber V", "Reach 200,000 Build Battle score", 30],
  ["Mind Reader V", "Correctly guess 10,000 builds in Guess The Build", 30], ["Aspiring", "Play your first game with Better Battle installed", 5],
].map(([name, description, points], i) => ({ id: "a" + i, name, description, points, category: "general", unlocked_at: new Date().toISOString() }));

async function challengeRoute(req, res) {
  const body = await readBody(req);
  if (String(body.title ?? "").trim().length < 4 || String(body.description ?? "").trim().length < 20) return json(res, 400, { error: "bad_request" });
  if (body.website) return json(res, 200, { ok: true });
  if (Date.now() - Number(body.startedAt) < 5000) return json(res, 400, { error: "too_fast" });
  console.log("challenge submission:", body.title);
  return json(res, 200, { ok: true, id: "1" });
}

async function accountRoute(req, res, route, url) {
  const body = req.method === "GET" ? {} : await readBody(req);
  if (route === "/auth/providers") return json(res, 200, { discord: true });
  if (route === "/auth/signup" || route === "/auth/login") {
    if (!/^\S+@\S+\.\S+$/.test(body.email ?? "") || String(body.password ?? "").length < 8) return json(res, 400, { error: "bad_request" });
    if (body.password === "wrongpass") return json(res, 401, { error: "wrong_login" });
    account = { id: 1, email: body.email, hasPassword: true, discord: null, minecraft: null, bio: null, createdAt: new Date().toISOString() };
    return json(res, 200, meJson());
  }
  if (route === "/auth/logout") { account = null; return json(res, 200, { ok: true }); }
  if (route === "/auth/discord") return redirect(res, "/bb/v1/auth/discord/callback");
  if (route === "/auth/discord/callback") {
    const discord = { id: "1", name: "koidu", avatarUrl: null };
    account = account ? { ...account, discord }
      : { id: 1, email: null, hasPassword: false, discord, minecraft: null, bio: null, createdAt: new Date().toISOString() };
    return redirect(res, "/account");
  }
  if (!account) return json(res, 401, { error: "not_logged_in" });
  if (route === "/me" && req.method === "GET") {
    if (linkCodeAt && Date.now() - linkCodeAt > 6000) { account.minecraft = KOIDU; linkCodeAt = 0; }
    return json(res, 200, meJson());
  }
  if (route === "/me" && req.method === "PUT") {
    const bio = String(body.bio ?? "").trim() || null;
    if (bio && bio.length > 1000) return json(res, 400, { error: "bad_request" });
    if (linked()) koiduBio = bio; else account.bio = bio;
    return json(res, 200, meJson());
  }
  if (route === "/me/link-code") {
    linkCodeAt = Date.now();
    return json(res, 200, { code: "K7QX2M", expiresAt: new Date(Date.now() + 10 * 60_000).toISOString() });
  }
  if (route === "/me/claim/hypixel") {
    if (!account.discord) return json(res, 400, { error: "discord_required" });
    const pl = players.find((x) => x.name.toLowerCase() === String(body.name).toLowerCase());
    if (!pl) return json(res, 404, { error: "not_found" });
    if (pl.name !== "Koidu") return json(res, 400, { error: "discord_mismatch", hypixelDiscord: null });
    account.minecraft = KOIDU;
    return json(res, 200, meJson());
  }
  if (route === "/me/matches") return json(res, 200, linked() && !url.searchParams.get("before") ? matches() : []);
  if (route === "/me/pins" && req.method === "GET") return json(res, 200, linked() ? pinRows() : []);
  if (route === "/me/pins" && req.method === "PUT") {
    if (!linked()) return json(res, 400, { error: "no_minecraft" });
    const ids = body.matchIds ?? [];
    if (ids.length > 10 || new Set(ids).size !== ids.length) return json(res, 400, { error: "bad_request" });
    if (ids.some((id) => !matches().some((m) => m.id === id))) return json(res, 400, { error: "unknown_match" });
    koiduPins = ids;
    return json(res, 200, pinRows());
  }
  return json(res, 404, { error: "not_found" });
}

// ---- Speed Builders and weekly challenges (sample data)
const SPB_BUILDS = [
  { build: "pagoda", name: "Pagoda" }, { build: "tiny_house", name: "Tiny House" },
  { build: "lamp_post", name: "Lamp Post" }, { build: "pirate_ship", name: "Pirate Ship" },
];
function spbBoard(b) {
  const seed = [...b.build].reduce((a, c) => a + c.charCodeAt(0), 0);
  return players.filter((x) => x.usesMod).map((x, i) => ({
    holder: x.name,
    timeMs: 4000 + ((seed * (i + 3)) % 9000),
    precision: [1, 0.96, 0.9, 1, 0.83][i % 5],
    setAt: new Date(Date.now() - (i + 1) * 86400_000).toISOString(),
  })).sort((a, b) => a.timeMs - b.timeMs);
}
function weekly() {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + ((8 - now.getUTCDay()) % 7 || 7)));
  return { weekEndsAt: end.toISOString(), challenges: [
    { id: "w_crowd_85", text: "Get 85%+ crowd score 3 times", xp: 250, progress: 2, target: 3, done: false },
    { id: "w_spb_precision", text: "Finish 5 SPB rounds at 100% precision", xp: 300, progress: 5, target: 5, done: true },
    { id: "w_palette", text: "Win with a /bb palette roll", xp: 400, progress: 0, target: 1, done: false },
  ] };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const loader = p.match(/^\/download\/(fabric|fabric262|forge)$/)?.[1];
  if (loader) {
    const jar = modJars[loader];
    if (!jar) return json(res, 503, { error: "download_unavailable" });
    res.writeHead(200, { "content-type": "application/java-archive",
      "content-disposition": `attachment; filename="${jar.asset.file}"`, "x-checksum-sha256": jar.asset.sha256 });
    return res.end(jar.body);
  }
  if (p.startsWith("/bb/v1/")) {
    const route = p.slice(6);
    if (replayRoute(req, res, route, { json, players, signedIn: linked() })) return;
    if (route === "/mod/latest") return json(res, 200, { version: modVersion, builtAt: new Date().toISOString(),
      fabric: modJars.fabric?.asset ?? null, fabric262: modJars.fabric262?.asset ?? null, forge: modJars.forge?.asset ?? null });
    if (route.startsWith("/auth/") || route === "/me" || route.startsWith("/me/")) return accountRoute(req, res, route, url);
    if (route === "/challenges/submit" && req.method === "POST") return challengeRoute(req, res);
    if (route === "/stats") return json(res, 200, { rankedPlayers: 412806, modUsers: 318 });
    if (route === "/leaderboard") {
      const page = Number(url.searchParams.get("page") ?? 1);
      const rows = page === 1 ? players.map((x, i) => ({ rank: i + 1, uuid: x.uuid, name: x.name, score: x.score,
        title: titleProgress(x.score).current, wins: x.wins, usesMod: x.usesMod, level: x.level })) : [];
      return json(res, 200, { page, total: 412806, rows });
    }
    if (route === "/search") {
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      return json(res, 200, players.filter((x) => x.name.toLowerCase().startsWith(q)).slice(0, 8).map((x) => ({ name: x.name, score: x.score })));
    }
    if (route === "/challenges/weekly") return json(res, 200, [
      { id: "w_crowd_85", text: "Get 85%+ crowd score 3 times", xp: 250 },
      { id: "w_spb_precision", text: "Finish 5 SPB rounds at 100% precision", xp: 300 },
      { id: "w_palette", text: "Win with a /bb palette roll", xp: 400 }]);
    if (route === "/billing/plans") return json(res, 200, { configured: false, plans: [
      { id: "free", name: "Builder", tagline: "Everything you need to play", perks: ["The mod, with every achievement and challenge", "Speed Builders timer, bests and world records", "Your full profile, global rank and share card"], price: { amount: 0, currency: "usd", interval: "month" } },
      { id: "architect", name: "Architect", tagline: "Make your profile yours", perks: ["Supporter badge", "Profile accent colour and banner", "Your position on every Build Battle leaderboard"], price: null },
      { id: "master", name: "Master Builder", tagline: "Every statistic, as deep as it goes", perks: ["Everything in Architect", "Build Battle Wrapped whenever you like", "Theme analytics", "Private leaderboards"], price: null }] });
    if (route === "/boards") return json(res, 200, [{ id: "score", name: "Build Battle score", short: "Score", group: "Overall" }]);
    if (route === "/spb/builds") return json(res, 200, SPB_BUILDS.map((b) => ({ ...b, ...spbBoard(b)[0], players: spbBoard(b).length })));
    const spb = route.match(/^\/spb\/builds\/([a-z0-9_]+)$/);
    if (spb) {
      const b = SPB_BUILDS.find((x) => x.build === spb[1]);
      if (!b) return json(res, 404, { error: "not_found" });
      return json(res, 200, { build: b.build, name: b.name, rows: spbBoard(b).map((r, i) => ({
        rank: i + 1, name: r.holder, timeMs: r.timeMs, precision: r.precision, setAt: r.setAt })) });
    }
    if (route === "/achievements/rarity") {
      return json(res, 200, { players: 318, counts: Object.fromEntries(ACH.map((a, i) => [a.id, [2, 9, 31, 70, 140, 260][i % 6]])) });
    }
    const m = route.match(/^\/players\/([^/]+)(\/[a-z-]+)?$/);
    if (m) {
      const pl = players.find((x) => x.name.toLowerCase() === decodeURIComponent(m[1]).toLowerCase());
      if (!pl) return json(res, 404, { error: "not_found" });
      const sub = m[2];
      if (!sub) return json(res, 200, profile(pl));
      if (sub === "/rank-history") return json(res, 200, rankHistory(pl, Number(url.searchParams.get("days") ?? 90)));
      if (sub === "/leaderboards") return json(res, 200, { name: pl.name, locked: true, requires: "architect",
        boards: [{ id: "score", name: "Build Battle score", short: "Score", group: "Overall", rank: players.indexOf(pl) + 1, of: 412806, value: pl.score, top: 0.01 }],
        lockedBoards: ["Total wins", "Tokens", "Solo wins", "Speed Builders wins"].map((name, i) => ({ id: "b" + i, name, group: "Overall" })) });
      if (!pl.usesMod) return json(res, 200, sub === "/achievements" ? { unlocked: [], total: 0 } : []);
      if (sub === "/matches") return json(res, 200, matches(url.searchParams.get("mode")));
      if (sub === "/heatmap") return json(res, 200, heatmap());
      if (sub === "/achievements") return json(res, 200, { unlocked: ACH, total: 104 });
      if (sub === "/pins") return json(res, 200, pl.name === "Koidu" ? pinRows() : []);
      if (sub === "/weekly") return json(res, 200, weekly());
      if (sub === "/spb-bests") return json(res, 200, SPB_BUILDS.flatMap((b) => {
        const board = spbBoard(b);
        const i = board.findIndex((r) => r.holder === pl.name);
        return i < 0 ? [] : [{ build: b.build, name: b.name, timeMs: board[i].timeMs, setAt: board[i].setAt, rank: i + 1, players: board.length }];
      }));
    }
    return json(res, 404, { error: "not_found" });
  }
  // static files with SPA fallback
  const file = path.join(WEB, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
  const target = fs.existsSync(file) && fs.statSync(file).isFile() ? file : path.join(WEB, "index.html");
  const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".ttf": "font/ttf", ".png": "image/png" }[path.extname(target)] ?? "application/octet-stream";
  res.writeHead(200, { "content-type": type + "; charset=utf-8" });
  fs.createReadStream(target).pipe(res);
});

server.listen(PORT, () => console.log(`Better Battle preview: http://localhost:${PORT}`));
