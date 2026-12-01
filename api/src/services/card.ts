// The profile card as a PNG, for link previews in Discord and elsewhere. Drawn with the same
// web/card.js the site's Share card button uses. Reads only the database and Redis, plus the
// player's head from mc-heads.net; never Hypixel or Mojang.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCanvas, loadImage, GlobalFonts } from "@napi-rs/canvas";
import { drawCard, drawPageCard, CARD_W, CARD_H, type PageCardData } from "../../../web/card.js";
import { pool } from "../db/pool";
import { globalRank } from "../jobs/crawler";
import { titleProgress } from "../lib/titles";
import { CARD_THEMES, publicStyle } from "../lib/style";

const here = path.dirname(fileURLToPath(import.meta.url));
const WEB = process.env.WEB_DIR ?? path.resolve(here, "../../../web");
const FONT = "Pixelify Sans";
const DIGITS = "Geist Pixel Digits";   // digits only; letters fall through to Pixelify
let fontReady = false;

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; png: Buffer }>();

const fmt = (n: number | null | undefined) => (n == null ? "–" : Number(n).toLocaleString("en-US"));

const FONTS = { display: `'${DIGITS}', '${FONT}', sans-serif`, body: `'${DIGITS}', '${FONT}', sans-serif` };

function loadFonts() {
  if (fontReady) return;
  fontReady = GlobalFonts.registerFromPath(path.join(WEB, "fonts/PixelifySans-Variable.ttf"), FONT) != null;
  GlobalFonts.registerFromPath(path.resolve(here, "../../assets/fonts/GeistPixelDigits.ttf"), DIGITS);
}

async function face(uuid: string) {
  try {
    const res = await fetch(`https://mc-heads.net/avatar/${uuid}/160`, { signal: AbortSignal.timeout(2500) });
    if (!res.ok) return null;
    return await loadImage(Buffer.from(await res.arrayBuffer()));
  } catch {
    return null;   // the card has a letter placeholder
  }
}

/** PNG bytes for a player's card, or null if we don't know them. origin: the site, e.g. https://battle.aspir3.net */
export async function profileCard(name: string, origin: string): Promise<Buffer | null> {
  const key = name.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.png;

  const r = await pool.query(
    `SELECT t.mc_name, t.mc_uuid, t.bb_score, t.bb_wins, t.bb_games, t.hypixel_bb,
            p.level, p.ap, u.id AS user_id, u.plan, u.plan_until, u.plan_comped, u.card_theme, u.accent, u.banner,
            u.featured_achievement, u.vanity
     FROM tracked_players t
     LEFT JOIN users u ON u.mc_uuid = t.mc_uuid
     LEFT JOIN user_progress p ON p.user_id = u.id
     WHERE t.mc_name = $1 AND t.last_checked IS NOT NULL AND NOT t.no_bb_stats
     ORDER BY t.last_checked DESC LIMIT 1`, [name]);
  const p = r.rows[0];
  if (!p) return null;

  const { rank } = await globalRank(p.mc_uuid);
  const hyp = p.hypixel_bb ?? {};
  let stats: [string, string][];
  if (p.level != null) {
    const m = await pool.query(
      `SELECT avg(CASE WHEN score IS NOT NULL THEN crowd_score END) AS crowd,
              (SELECT count(*) FROM user_achievements WHERE user_id = $1)::int AS achievements
       FROM matches WHERE user_id = $1`, [p.user_id]);
    const crowd = m.rows[0].crowd;
    stats = [
      ["Global rank", rank ? "#" + fmt(rank) : "–"],
      ["Build Battle score", fmt(p.bb_score)],
      ["Wins", fmt(hyp.wins ?? p.bb_wins)],
      ["Crowd score", crowd == null ? "–" : (Number(crowd) * 100).toFixed(1) + "%"],
      ["Achievements", fmt(m.rows[0].achievements)],
      ["Aspiring Points", fmt(p.ap)],
    ];
  } else {
    stats = [
      ["Global rank", rank ? "#" + fmt(rank) : "–"],
      ["Build Battle score", fmt(p.bb_score)],
      ["Wins", fmt(hyp.wins ?? p.bb_wins)],
      ["Games played", fmt(hyp.games_played ?? p.bb_games)],
      ["Correct guesses", fmt(hyp.correct_guesses)],
      ["Speed Builders wins", fmt(hyp.wins_speed_builders)],
    ];
  }

  loadFonts();
  const style = publicStyle(p);
  const canvas = createCanvas(CARD_W, CARD_H);
  drawCard(canvas.getContext("2d"), {
    name: p.mc_name,
    title: titleProgress(p.bb_score ?? 0).current,
    level: p.level,
    stats,
    url: `${new URL(origin).host}/p/${p.mc_name}`,
    supporter: style.supporter,
  }, await face(p.mc_uuid), FONTS,
  style.cardTheme ? CARD_THEMES[style.cardTheme] : undefined);
  const png = await canvas.encode("png");

  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), png });
  return png;
}

/** PNG bytes for a page's link-preview card (updates, a crew, a Speed Builders build…). Cached by its content. */
export async function pageCard(data: PageCardData): Promise<Buffer> {
  const key = "page:" + JSON.stringify(data);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.png;
  loadFonts();
  const canvas = createCanvas(CARD_W, CARD_H);
  drawPageCard(canvas.getContext("2d"), data, FONTS);
  const png = await canvas.encode("png");
  if (cache.size > 500) cache.delete(cache.keys().next().value!);
  cache.set(key, { at: Date.now(), png });
  return png;
}
