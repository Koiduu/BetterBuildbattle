// Link previews: Discord, Slack, X and others read <meta property="og:..."> tags but never run the site's
// JavaScript, so the server writes them into index.html for the pages people share.
// Reads only what's already in the database: a crawler can never trigger a Hypixel or Mojang call.
// Pages that aren't profiles get a drawn card too (GET /bb/v1/og.png?path=..., services/card.ts pageCard).
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { pool } from "../db/pool";
import { redis } from "../db/redis";
import { titleProgress } from "./titles";
import { can, planOf } from "./plans";
import { RESERVED } from "./style";
import { CREW_COLORS } from "../../../web/crew-options.js";
import type { PageCardData } from "../../../web/card.js";

const SITE = "Better Battle";
const PINK = "#ff66aa", GOLD = "#ffaa00", GREEN = "#55ff55", AQUA = "#55ffff";
const DEFAULT = {
  title: SITE,
  description: "Every Build Battle player on Hypixel, ranked. Look up anyone's score, wins, rank history and achievements.",
};

export interface PageMeta {
  title: string;
  description: string;
  /** A ready-made image (the profile card). */
  image?: string;
  /** Or a card the server draws from this (pageCard). */
  card?: Omit<PageCardData, "url">;
  path: string;
  largeImage?: boolean;
  /** The embed's side bar in Discord (theme-color). */
  color?: string;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB = process.env.WEB_DIR ?? path.resolve(here, "../../../web");

interface Update { version: string; date: string; title: string; summary?: string }
let updatesCache: { mtime: number; latest: Update | null } | null = null;

/** The newest entry in web/updates.json, read again when the file changes. */
export async function latestUpdate(): Promise<Update | null> {
  const file = path.join(WEB, "updates.json");
  const mtime = (await stat(file)).mtimeMs;
  if (updatesCache?.mtime !== mtime) {
    const list: Update[] = JSON.parse(await readFile(file, "utf8")).updates ?? [];
    updatesCache = { mtime, latest: list[0] ?? null };
  }
  return updatesCache.latest;
}

const crewHex = (code: string) => (CREW_COLORS as Record<string, { hex: string }>)[code]?.hex ?? AQUA;
/** Cut at a word boundary so Discord doesn't cut mid-word. */
export const shorten = (s: string, max = 200) => (s.length <= max ? s : s.slice(0, max - 1).replace(/\s+\S*$/, "") + "…");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number | null | undefined) => (n == null ? "–" : Number(n).toLocaleString("en-US"));

/** Preview text for a path, or null to keep the defaults. Never throws. */
export async function metaFor(pathname: string): Promise<PageMeta | null> {
  try {
    let profile = pathname.match(/^\/p\/([A-Za-z0-9_]{1,16})\/?$/);
    // A vanity link (battle.aspir3.net/<name>) previews as the profile it points to.
    const slug = pathname.match(/^\/([a-z0-9][a-z0-9_-]{2,19})\/?$/i);
    if (!profile && slug && !RESERVED.has(slug[1].toLowerCase())) {
      const v = await pool.query(
        "SELECT mc_name, plan, plan_until, plan_comped FROM users WHERE vanity = $1 AND mc_name IS NOT NULL", [slug[1].toLowerCase()]);
      if (v.rowCount && can(planOf(v.rows[0]), "vanity")) profile = ["", v.rows[0].mc_name] as unknown as RegExpMatchArray;
    }
    if (profile) {
      const r = await pool.query(
        `SELECT t.mc_name, t.mc_uuid, t.bb_score, t.bb_wins, p.level, p.ap
         FROM tracked_players t
         LEFT JOIN users u ON u.mc_uuid = t.mc_uuid
         LEFT JOIN user_progress p ON p.user_id = u.id
         WHERE t.mc_name = $1 AND t.last_checked IS NOT NULL
         ORDER BY t.last_checked DESC LIMIT 1`, [profile[1]]);
      const p = r.rows[0];
      if (!p) return null;
      const current = titleProgress(p.bb_score ?? 0).current;
      const title = current.name;
      const parts = [`${title}`, `${fmt(p.bb_score)} Build Battle score`, `${fmt(p.bb_wins)} wins`];
      if (p.level != null) parts.push(`Aspiring Level ${fmt(p.level)}`);
      return {
        title: `${p.mc_name} · ${SITE}`,
        description: parts.join(" · "),
        image: `/bb/v1/players/${p.mc_name}/card.png`,
        largeImage: true,
        path: `/p/${p.mc_name}`,
        color: current.hex ?? PINK,
      };
    }
    const build = pathname.match(/^\/speed-builders\/([a-z0-9_]{1,48})\/?$/);
    if (build) {
      const r = await pool.query(
        `SELECT b.name, pb.time_ms, u.mc_name FROM spb_builds b
         LEFT JOIN LATERAL (SELECT p.time_ms, p.user_id FROM spb_personal_bests p JOIN users x ON x.id = p.user_id
                            WHERE p.build_id = b.id AND NOT x.flagged ORDER BY p.time_ms, p.set_at LIMIT 1) pb ON true
         LEFT JOIN users u ON u.id = pb.user_id
         WHERE b.id = $1`, [build[1]]);
      const b = r.rows[0];
      if (!b) return null;
      return {
        title: `${b.name} · Speed Builders · ${SITE}`,
        description: b.time_ms
          ? `Record: ${(b.time_ms / 1000).toFixed(2)}s by ${b.mc_name}. Can you beat it?`
          : "No times yet. Be the first.",
        path: `/speed-builders/${build[1]}`, color: GREEN,
        card: { kicker: "Speed Builders", title: String(b.name), accent: GREEN,
          text: b.time_ms ? `Record by ${b.mc_name}. Can you beat it?` : "No times yet. Be the first.",
          stats: b.time_ms ? [["Record", `${(b.time_ms / 1000).toFixed(2)}s`], ["Held by", String(b.mc_name)]] : [] },
      };
    }
    if (/^\/speed-builders\/?$/.test(pathname)) {
      const r = await pool.query("SELECT count(*)::int AS builds FROM spb_builds");
      return {
        title: `Speed Builders records · ${SITE}`,
        description: "The fastest Perfect Build on every Speed Builders build. Set a time with the mod and take a record.",
        path: "/speed-builders", color: GREEN,
        card: { kicker: "Speed Builders", title: "World records", text: "The fastest Perfect Build on every build. Can you take one?",
          stats: [["Builds", fmt(r.rows[0]?.builds)]], accent: GREEN },
      };
    }
    if (/^\/updates\/?$/.test(pathname)) {
      const u = await latestUpdate().catch(() => null);
      if (!u) return { title: `Updates · ${SITE}`, description: "What's new in the Better Battle mod and website.", path: "/updates", color: GOLD };
      return {
        title: `${u.version}: ${u.title} · ${SITE} updates`,
        description: shorten(u.summary ?? "What's new in the Better Battle mod and website."),
        path: "/updates", color: GOLD,
        card: { kicker: `Update ${u.version}`, title: u.title, text: u.summary, accent: GOLD },
      };
    }
    if (/^\/leaderboard\/?$/.test(pathname)) {
      const n = await rankedPlayers();
      return {
        title: `Leaderboard · ${SITE}`,
        description: `Every Build Battle player on Hypixel, ranked by score. ${fmt(n)} players so far.`,
        path: "/leaderboard", color: GOLD,
        card: { kicker: "Leaderboard", title: "Every Build Battle player, ranked", stats: [["Players ranked", fmt(n)]], accent: GOLD },
      };
    }
    const crew = pathname.match(/^\/crew\/([A-Za-z0-9]{2,5})\/?$/);
    if (crew) {
      const r = await pool.query(
        `SELECT c.name, c.tag, c.color, c.description, count(m.user_id)::int AS members,
                coalesce(sum(t.bb_score), 0)::float8 AS score, coalesce(sum(t.bb_wins), 0)::float8 AS wins
         FROM crews c
         LEFT JOIN crew_members m ON m.crew_id = c.id
         LEFT JOIN users u ON u.id = m.user_id AND NOT u.flagged
         LEFT JOIN tracked_players t ON t.mc_uuid = u.mc_uuid
         WHERE c.tag = $1 GROUP BY c.id`, [crew[1]]);
      const c = r.rows[0];
      if (!c) return null;
      const counts = `${fmt(c.members)} ${c.members === 1 ? "member" : "members"} · ${fmt(c.score)} combined score · ${fmt(c.wins)} wins`;
      return {
        title: `[${c.tag}] ${c.name} · Crews · ${SITE}`,
        description: c.description ? `${shorten(c.description, 150)} · ${counts}` : counts,
        path: `/crew/${c.tag}`, color: crewHex(c.color),
        card: { kicker: `Crew [${c.tag}]`, title: String(c.name), text: c.description || undefined, accent: crewHex(c.color),
          stats: [["Members", fmt(c.members)], ["Combined score", fmt(c.score)], ["Wins", fmt(c.wins)]] },
      };
    }
    if (/^\/crews\/?$/.test(pathname)) {
      const r = await pool.query("SELECT count(*)::int AS n FROM crews");
      return {
        title: `Crews · ${SITE}`,
        description: "Team up with up to 20 players under one tag. Combined stats, crew leaderboards and a crew challenge every week. Free for everyone.",
        path: "/crews", color: AQUA,
        card: { kicker: "Crews", title: "Team up under one tag", text: "Combined stats, crew leaderboards and a crew challenge every week. Free for everyone.",
          stats: [["Crews", fmt(r.rows[0]?.n)]], accent: AQUA },
      };
    }
    if (/^\/themes\/?$/.test(pathname)) {
      return { title: `Themes · ${SITE}`, description: "Every Build Battle theme, with 3D replays of the builds players made for it.", path: "/themes", color: GOLD };
    }
    if (/^\/heads\/?$/.test(pathname)) {
      return { title: `Heads · ${SITE}`, description: "Paint your own Minecraft head, pixel by pixel.", path: "/heads", color: PINK };
    }
    if (/^\/plans\/?$/.test(pathname)) {
      return { title: `Plans · ${SITE}`, description: "Support Better Battle and get insights, Wrapped, private leaderboards and a styled profile.", path: "/plans", color: PINK };
    }
    if (/^\/install\/?$/.test(pathname)) {
      return { title: `Install the mod · ${SITE}`, description: "Better Battle for Fabric and Forge: live stats, records and achievements while you play Build Battle.", path: "/install", color: GREEN };
    }
    if (pathname === "/") {
      const n = await rankedPlayers();
      return {
        ...DEFAULT, path: "/", color: PINK,
        card: { kicker: "Build Battle stats", title: "Every Build Battle player, ranked.", text: "Look up anyone who has played Build Battle on Hypixel.",
          stats: [["Players ranked", fmt(n)]], accent: PINK },
      };
    }
  } catch {
    // a preview is never worth a failed page load
  }
  return null;
}

/** How many players are ranked, for the home page and leaderboard previews. Cached for 10 minutes. */
let ranked: { at: number; n: number } | null = null;
async function rankedPlayers() {
  if (ranked && Date.now() - ranked.at < 10 * 60_000) return ranked.n;
  ranked = { at: Date.now(), n: await redis.zcard("lb:bb_score") };   // the same count the home page shows
  return ranked.n;
}

/** Where a page's drawn card is served. The hash changes with the card, so Discord fetches the new one. */
export function cardUrl(m: PageMeta) {
  const v = createHash("sha1").update(JSON.stringify(m.card)).digest("hex").slice(0, 10);
  return `/bb/v1/og.png?path=${encodeURIComponent(m.path)}&v=${v}`;
}

/** index.html with the page's title and preview tags. origin is e.g. "https://battle.aspir3.net". */
export function withMeta(html: string, meta: PageMeta | null, origin: string) {
  const m: PageMeta = meta ?? { ...DEFAULT, path: "/" };
  const image = m.image ?? (m.card ? cardUrl(m) : null);
  const large = !!image && (m.largeImage || !m.image);
  const abs = (u: string) => (u.startsWith("/") ? origin + u : u);
  const tags = [
    `<meta property="og:site_name" content="${SITE}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${esc(m.title)}">`,
    `<meta property="og:description" content="${esc(m.description)}">`,
    `<meta property="og:url" content="${esc(origin + m.path)}">`,
    image ? `<meta property="og:image" content="${esc(abs(image))}">` : "",
    image ? `<meta property="og:image:alt" content="${esc(m.title)}">` : "",
    large ? `<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">` : "",
    `<meta name="twitter:card" content="${large ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${esc(m.title)}">`,
    `<meta name="twitter:description" content="${esc(m.description)}">`,
    image ? `<meta name="twitter:image" content="${esc(abs(image))}">` : "",
    `<meta name="theme-color" content="${esc(m.color ?? PINK)}">`,
  ].filter(Boolean).join("\n");
  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(m.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(m.description)}">`)
    .replace("</head>", `${tags}\n</head>`);
}
