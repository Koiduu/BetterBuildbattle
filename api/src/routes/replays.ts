// 3D build replays, the theme inspiration board and the AI-training consent setting.
//
// The mod uploads the blocks of the player's own plot after each round (never anyone else's). A replay is
// private until its owner chooses unlisted (anyone with the link) or public (their profile and the theme
// board). Scores come from the game's own synced row, not from the upload.
import crypto from "node:crypto";
import { z } from "zod";
import { Raw, fail, type Req, type Router } from "../http";
import { pool } from "../db/pool";
import { rateLimit, readWebSession, requireModToken, requireWebSession } from "../plugins/auth";
import { decodeReplay, MAX_COMPRESSED, ReplayFormatError, themeKey } from "../lib/replayFormat";

export const VISIBILITY = ["private", "unlisted", "public"] as const;
type Visibility = (typeof VISIBILITY)[number];
const ID = /^[A-Za-z0-9_-]{12}$/;
const NAME = /^[A-Za-z0-9_]{1,16}$/;
const REPLAY_MODES = new Set(["solo", "teams", "pro"]);

const Upload = z.object({
  matchNonce: z.string().uuid(),
  modVersion: z.string().max(40).optional(),
  mcVersion: z.enum(["26.3", "26.2", "26.1", "1.8.9"]),
  mode: z.string().max(20).optional(),
  theme: z.string().max(80).nullable().optional(),
  blocks: z.string().max(Math.ceil(MAX_COMPRESSED / 3) * 4 + 4),
});

/** Who may open a build: its owner always; anyone else only once it's unlisted or public. */
export function visibleTo(row: { user_id: number; visibility: string }, viewer: { id: number } | null) {
  return row.visibility !== "private" || (viewer != null && viewer.id === row.user_id);
}

/** Best crowd score first (it's fair across lobby sizes), then score; one build per player so no one fills a board. */
export function rankBuilds<T extends { user_id: number; crowd_score: number | null; score: number | null }>(rows: T[], limit: number) {
  const sorted = [...rows].sort((a, b) =>
    (b.crowd_score ?? -1) - (a.crowd_score ?? -1) || (b.score ?? -1) - (a.score ?? -1));
  const seen = new Set<number>();
  const out: T[] = [];
  for (const r of sorted) {
    if (seen.has(r.user_id)) continue;
    seen.add(r.user_id);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

const SUMMARY = `r.id, r.user_id, r.played_at, r.mode, r.theme, r.placement, r.players, r.score, r.crowd_score,
  r.size_x, r.size_y, r.size_z, r.block_count, r.visibility, u.mc_name, u.mc_uuid`;

function summary(r: any) {
  return {
    id: r.id,
    theme: r.theme,
    mode: r.mode,
    playedAt: r.played_at,
    placement: r.placement,
    players: r.players,
    score: r.score,
    crowdScore: r.crowd_score,
    size: [r.size_x, r.size_y, r.size_z],
    blockCount: r.block_count,
    visibility: r.visibility as Visibility,
    owner: r.mc_name ? { name: r.mc_name, uuid: r.mc_uuid } : null,
  };
}

async function loadVisible(req: Req, id: string, columns: string) {
  if (!ID.test(id)) fail(404, "not_found");
  const viewer = await readWebSession(req);
  const res = await pool.query(
    `SELECT ${columns} FROM build_replays r JOIN users u ON u.id = r.user_id WHERE r.id = $1`, [id]);
  const row = res.rows[0];
  // A private build answers exactly like a missing one, so links can't be probed
  if (!row || !visibleTo(row, viewer) || (row.flagged && viewer?.id !== row.user_id)) fail(404, "not_found");
  return { row, viewer };
}

async function getConsent(userId: number) {
  const r = await pool.query("SELECT ai_training_consent, ai_training_consent_at FROM users WHERE id = $1", [userId]);
  if (!r.rowCount) fail(401, "not_logged_in");
  return { allowed: r.rows[0].ai_training_consent as boolean, changedAt: r.rows[0].ai_training_consent_at as string | null };
}

export function replayRoutes(app: Router) {
  // ---- the mod: one finished round of the player's own plot
  app.post("/mod/replays", [requireModToken, rateLimit(30, 60_000, "/mod/replays")], async (req) => {
    const body = Upload.parse(req.body);
    const data = Buffer.from(body.blocks, "base64");
    if (data.length > MAX_COMPRESSED) fail(413, "replay_too_large");
    let replay;
    try {
      replay = decodeReplay(data);
    } catch (e) {
      return fail(400, "bad_replay", { reason: e instanceof ReplayFormatError ? e.message : "unreadable" });
    }
    if (replay.blockCount === 0) fail(400, "empty_replay");
    const match = await pool.query(
      `SELECT played_at, mode::text AS mode, theme, placement, players, score, crowd_score
       FROM matches WHERE user_id = $1 AND client_nonce = $2 ORDER BY played_at DESC LIMIT 1`,
      [req.user.id, body.matchNonce]);
    if (!match.rowCount) fail(404, "match_not_found");
    const m = match.rows[0];
    if (!REPLAY_MODES.has(m.mode)) fail(400, "mode_not_saved");
    const id = crypto.randomBytes(9).toString("base64url");
    const inserted = await pool.query(
      `INSERT INTO build_replays (id, user_id, match_nonce, played_at, mode, theme, placement, players, score, crowd_score,
         size_x, size_y, size_z, block_count, palette_size, blocks, mc_version, mod_version)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       ON CONFLICT (user_id, match_nonce) DO NOTHING RETURNING id`,
      [id, req.user.id, body.matchNonce, m.played_at, m.mode, m.theme ?? body.theme ?? null, m.placement, m.players,
       m.score, m.crowd_score, replay.sizeX, replay.sizeY, replay.sizeZ, replay.blockCount, replay.palette.length,
       data, body.mcVersion, body.modVersion ?? null]);
    if (inserted.rowCount) return { id };
    const existing = await pool.query(
      "SELECT id FROM build_replays WHERE user_id = $1 AND match_nonce = $2", [req.user.id, body.matchNonce]);
    return { id: existing.rows[0]?.id ?? null, existing: true };
  });

  // ---- one build: its details, and its blocks for the 3D view
  app.get("/replays/:id", [rateLimit(120, 60_000)], async (req) => {
    const { row, viewer } = await loadVisible(req, req.params.id, `${SUMMARY}, u.flagged`);
    return { ...summary(row), mine: viewer?.id === row.user_id };
  });

  app.get("/replays/:id/blocks", [rateLimit(120, 60_000)], async (req) => {
    const { row } = await loadVisible(req, req.params.id, "r.user_id, r.visibility, r.blocks, u.flagged");
    return new Raw(row.blocks, "application/octet-stream", {
      "cache-control": row.visibility === "public" ? "public, max-age=3600" : "private, no-store",
    });
  });

  // ---- the owner's own builds
  app.get("/me/replays", [requireWebSession], async (req) => {
    const r = await pool.query(
      `SELECT ${SUMMARY} FROM build_replays r JOIN users u ON u.id = r.user_id
       WHERE r.user_id = $1 ORDER BY r.played_at DESC LIMIT 200`, [req.user.id]);
    return r.rows.map(summary);
  });

  app.put("/me/replays/:id", [requireWebSession, rateLimit(60, 60_000, "/me/replays/:id")], async (req) => {
    if (!ID.test(req.params.id)) fail(404, "not_found");
    const { visibility } = z.object({ visibility: z.enum(VISIBILITY) }).parse(req.body);
    const r = await pool.query(
      `UPDATE build_replays SET visibility = $3, updated_at = now() WHERE id = $1 AND user_id = $2 RETURNING id`,
      [req.params.id, req.user.id, visibility]);
    if (!r.rowCount) fail(404, "not_found");
    return { id: req.params.id, visibility };
  });

  app.delete("/me/replays/:id", [requireWebSession, rateLimit(60, 60_000, "DELETE /me/replays")], async (req) => {
    if (!ID.test(req.params.id)) fail(404, "not_found");
    const r = await pool.query("DELETE FROM build_replays WHERE id = $1 AND user_id = $2", [req.params.id, req.user.id]);
    if (!r.rowCount) fail(404, "not_found");
    return { ok: true };
  });

  // ---- "Allow my builds to be used to train AI models": off by default, changeable any time
  app.get("/me/ai-consent", [requireWebSession], async (req) => getConsent(req.user.id));

  app.put("/me/ai-consent", [requireWebSession, rateLimit(20, 60_000, "/me/ai-consent")], async (req) => {
    const { allowed } = z.object({ allowed: z.boolean() }).parse(req.body);
    const before = await getConsent(req.user.id);
    if (before.allowed === allowed) return before;
    await pool.query("UPDATE users SET ai_training_consent = $2, ai_training_consent_at = now() WHERE id = $1",
      [req.user.id, allowed]);
    await pool.query("INSERT INTO ai_consent_log (user_id, allowed) VALUES ($1, $2)", [req.user.id, allowed]);
    return getConsent(req.user.id);
  });

  // ---- a player's public builds, for their profile
  app.get("/players/:name/replays", [rateLimit(60, 60_000)], async (req) => {
    if (!NAME.test(req.params.name)) fail(400, "bad_name");
    const r = await pool.query(
      `SELECT ${SUMMARY} FROM build_replays r JOIN users u ON u.id = r.user_id
       WHERE u.mc_name = $1 AND r.visibility = 'public' AND NOT u.flagged
       ORDER BY r.played_at DESC LIMIT 60`, [req.params.name]);
    return r.rows.map(summary);
  });

  // ---- the theme inspiration board: only public builds
  app.get("/themes", [rateLimit(60, 60_000)], async (req) => {
    const q = String(req.query.q ?? "").trim().toLowerCase().slice(0, 60);
    const r = await pool.query(
      `SELECT r.theme_key, mode() WITHIN GROUP (ORDER BY r.theme) AS theme, count(*)::int AS builds,
              count(DISTINCT r.user_id)::int AS builders, max(r.crowd_score) AS best_crowd_score,
              (array_agg(r.id ORDER BY r.crowd_score DESC NULLS LAST, r.score DESC NULLS LAST))[1] AS top_id
       FROM build_replays r JOIN users u ON u.id = r.user_id
       WHERE r.visibility = 'public' AND NOT u.flagged AND r.theme_key IS NOT NULL AND r.theme_key <> ''
         AND ($1 = '' OR r.theme_key LIKE '%' || $1 || '%')
       GROUP BY r.theme_key
       ORDER BY count(*) DESC, r.theme_key
       LIMIT 200`, [q.replace(/[%_\\]/g, "")]);
    return r.rows.map((t) => ({
      key: t.theme_key, theme: t.theme, builds: t.builds, builders: t.builders,
      bestCrowdScore: t.best_crowd_score, topId: t.top_id,
    }));
  });

  app.get("/themes/:theme", [rateLimit(60, 60_000)], async (req) => {
    const key = themeKey(req.params.theme).slice(0, 80);
    if (!key) fail(404, "not_found");
    const r = await pool.query(
      `SELECT ${SUMMARY} FROM build_replays r JOIN users u ON u.id = r.user_id
       WHERE r.theme_key = $1 AND r.visibility = 'public' AND NOT u.flagged
       ORDER BY r.crowd_score DESC NULLS LAST, r.score DESC NULLS LAST LIMIT 300`, [key]);
    if (!r.rowCount) fail(404, "not_found");
    const builds = rankBuilds(r.rows, 24);
    return { key, theme: builds[0].theme, total: r.rowCount, builds: builds.map(summary) };
  });
}
