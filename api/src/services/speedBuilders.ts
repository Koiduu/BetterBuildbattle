// Speed Builders bests and Better Battle world records. Flagged accounts never hold a record.
import { pool } from "../db/pool";

export interface RecordRow { build: string; name: string; holder: string | null; timeMs: number; players: number }

/** The fastest perfect time on every build, with how many players have a time on it. */
export async function worldRecords(): Promise<RecordRow[]> {
  const r = await pool.query(
    `WITH ok AS (
       SELECT p.build_id, p.time_ms, p.set_at, u.mc_name
       FROM spb_personal_bests p JOIN users u ON u.id = p.user_id
       WHERE NOT u.flagged)
     SELECT b.id, b.name, w.mc_name, w.time_ms, c.n
     FROM spb_builds b
     JOIN LATERAL (SELECT * FROM ok WHERE ok.build_id = b.id ORDER BY time_ms, set_at LIMIT 1) w ON true
     JOIN LATERAL (SELECT count(*)::int AS n FROM ok WHERE ok.build_id = b.id) c ON true
     ORDER BY c.n DESC, b.name`);
  return r.rows.map((x: any) => ({ build: x.id, name: x.name, holder: x.mc_name, timeMs: x.time_ms, players: x.n }));
}

/** Top times on one build. */
export async function buildLeaderboard(buildId: string, limit = 50) {
  const b = await pool.query("SELECT id, name FROM spb_builds WHERE id = $1", [buildId]);
  if (!b.rowCount) return null;
  const r = await pool.query(
    `SELECT u.mc_name, p.time_ms, p.accuracy, p.set_at
     FROM spb_personal_bests p JOIN users u ON u.id = p.user_id
     WHERE p.build_id = $1 AND NOT u.flagged
     ORDER BY p.time_ms, p.set_at LIMIT $2`, [buildId, limit]);
  return {
    build: b.rows[0].id,
    name: b.rows[0].name,
    rows: r.rows.map((x: any, i: number) => ({
      rank: i + 1, name: x.mc_name, timeMs: x.time_ms, precision: x.accuracy, setAt: x.set_at,
    })),
  };
}

/** A player's best on every build they've finished, and where it ranks. */
export async function playerBests(userId: number) {
  const r = await pool.query(
    `SELECT b.id, b.name, p.time_ms, p.set_at,
            1 + (SELECT count(*) FROM spb_personal_bests o JOIN users ou ON ou.id = o.user_id
                 WHERE o.build_id = p.build_id AND NOT ou.flagged AND o.time_ms < p.time_ms)::int AS rank,
            (SELECT count(*) FROM spb_personal_bests o JOIN users ou ON ou.id = o.user_id
             WHERE o.build_id = p.build_id AND NOT ou.flagged)::int AS players
     FROM spb_personal_bests p JOIN spb_builds b ON b.id = p.build_id
     WHERE p.user_id = $1 ORDER BY rank, p.time_ms LIMIT 100`, [userId]);
  return r.rows.map((x: any) => ({
    build: x.id, name: x.name, timeMs: x.time_ms, setAt: x.set_at, rank: x.rank, players: x.players,
  }));
}

/** A Speed Builders build id as the mod and server write them: "eclipse_hard". */
/** "window_simple" → "Window (Simple)": the one name a build is shown under, whatever the mod sent. */
export function buildDisplayName(id: string): string {
  const title = (t: string) => t.split("_").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  const m = id.match(/^(.*)_(simple|easy|medium|hard|insane)$/);
  return m ? `${title(m[1])} (${title(m[2])})` : title(id);
}

export const BUILD_ID = /^[a-z0-9_]{1,48}$/;

interface Queryable { query(sql: string, params?: unknown[]): Promise<{ rows: any[]; rowCount: number | null }> }

export interface ResetResult {
  build: string;
  removedMs: number | null;   // the best that was cleared, or null if the player had none on this build
  heldRecord: boolean;        // it was the Better Battle world record
  record: { build: string; name: string; holder: string | null; timeMs: number } | null;   // the record now, if any
}

/** The fastest time on one build that counts as its record (flagged accounts never hold one). */
async function recordFor(client: Queryable, buildId: string) {
  const r = await client.query(
    `SELECT p.user_id, p.time_ms, u.mc_name, b.name FROM spb_personal_bests p
     JOIN users u ON u.id = p.user_id JOIN spb_builds b ON b.id = p.build_id
     WHERE p.build_id = $1 AND NOT u.flagged ORDER BY p.time_ms, p.set_at LIMIT 1`, [buildId]);
  return r.rows[0] as { user_id: number | string; time_ms: number; mc_name: string | null; name: string } | undefined;
}

/**
 * Clears one player's own best on one build (/bb pb reset), e.g. a time the mod filed under the wrong build.
 * Records are worked out from the bests, so the next fastest player's time becomes the record by itself; the
 * new one is returned for the mod's timer. Games played before the reset can't set a best on the build again.
 * Run inside a transaction.
 */
export async function resetPersonalBest(client: Queryable, userId: number, buildId: string): Promise<ResetResult> {
  const before = await recordFor(client, buildId);
  const del = await client.query(
    "DELETE FROM spb_personal_bests WHERE user_id = $1 AND build_id = $2 RETURNING time_ms", [userId, buildId]);
  const removedMs: number | null = del.rows[0]?.time_ms ?? null;
  await client.query(
    `INSERT INTO spb_best_resets (user_id, build_id, removed_ms, reset_at) VALUES ($1, $2, $3, now())
     ON CONFLICT (user_id, build_id) DO UPDATE SET removed_ms = EXCLUDED.removed_ms, reset_at = EXCLUDED.reset_at`,
    [userId, buildId, removedMs]);
  const heldRecord = removedMs !== null && before !== undefined && Number(before.user_id) === userId;
  const after = await recordFor(client, buildId);
  return {
    build: buildId,
    removedMs,
    heldRecord,
    record: after ? { build: buildId, name: after.name, holder: after.mc_name, timeMs: after.time_ms } : null,
  };
}

/** A game played before the player cleared their best on a build doesn't set a best there again. */
export function blockedByReset(resetAt: Date | string | null | undefined, playedAt: Date | string): boolean {
  if (!resetAt) return false;
  return new Date(playedAt).getTime() <= new Date(resetAt).getTime();
}
