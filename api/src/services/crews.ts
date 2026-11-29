// Crews with the database: who is in which crew, the crew leaderboards and the weekly crew challenge.
// Crew boards are Redis sorted sets keyed by crew id, like the player boards in boards.ts. They are rebuilt
// nightly with the player boards, whenever they're older than CREW_BOARD_TTL, and for one crew after
// each sync or membership change.
import type { PoolClient } from "pg";
import { pool } from "../db/pool";
import { redis } from "../db/redis";
import { CREW, CREW_PROGRESS, chatTag } from "../lib/crews";
import { catalog } from "./achievementEngine";
import { updateProgressBoards } from "./boards";
import { levelForXp } from "./level";
import { currentWeek } from "./weekly";

type Db = Pick<PoolClient, "query">;

export interface CrewBoard {
  id: string;
  name: string;
  short: string;
  /** Column of crewTotals() the board ranks by. */
  column: "score" | "average" | "wins" | "games" | "xp" | "week_xp" | "week_wins" | "week_games";
  /** A weekly board: counts games since Monday 00:00 UTC, and only games played after joining the crew. */
  weekly?: boolean;
}

export const CREW_BOARDS: CrewBoard[] = [
  { id: "score", name: "Combined Build Battle score", short: "Score", column: "score" },
  { id: "average", name: `Average Build Battle score (${CREW.averageMinMembers}+ members)`, short: "Avg score", column: "average" },
  { id: "wins", name: "Combined wins", short: "Wins", column: "wins" },
  { id: "games", name: "Combined games played", short: "Games", column: "games" },
  { id: "xp", name: "Combined Aspiring XP", short: "XP", column: "xp" },
  { id: "weekxp", name: "XP this week (resets Monday)", short: "Week XP", column: "week_xp", weekly: true },
  { id: "weekwins", name: "Wins this week (resets Monday)", short: "Week wins", column: "week_wins", weekly: true },
  { id: "weekgames", name: "Games this week (resets Monday)", short: "Week games", column: "week_games", weekly: true },
];

export const crewBoardById = (id: string) => CREW_BOARDS.find((b) => b.id === id);
export const crewBoardKey = (id: string) => `lb:crew:${id}`;
const BUILT_KEY = "lb:crew:built";
const CREW_BOARD_TTL = 600;

const WEEK_START = "date_trunc('week', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'";

/**
 * Totals for every crew (or one). Hypixel numbers come from tracked_players, Better Battle numbers from
 * synced games. Flagged accounts don't count.
 */
export async function crewTotals(db: Db, crewId?: number) {
  const r = await db.query(
    `SELECT c.id, count(u.id)::int AS members,
            coalesce(sum(t.bb_score), 0)::float8 AS score,
            coalesce(sum(t.bb_wins), 0)::float8 AS wins,
            coalesce(sum(t.bb_games), 0)::float8 AS games,
            coalesce(sum(p.xp), 0)::float8 AS xp,
            coalesce(sum(w.xp), 0)::float8 AS week_xp,
            coalesce(sum(w.wins), 0)::float8 AS week_wins,
            coalesce(sum(w.games), 0)::float8 AS week_games
     FROM crews c
     JOIN crew_members m ON m.crew_id = c.id
     JOIN users u ON u.id = m.user_id AND NOT u.flagged
     LEFT JOIN tracked_players t ON t.mc_uuid = u.mc_uuid
     LEFT JOIN user_progress p ON p.user_id = u.id
     LEFT JOIN LATERAL (
       SELECT count(*) AS games, count(*) FILTER (WHERE x.placement = 1) AS wins, sum(x.xp_earned) AS xp
       FROM matches x WHERE x.user_id = u.id AND NOT x.flagged
         AND x.played_at >= greatest(${WEEK_START}, m.joined_at)) w ON true
     WHERE ($1::bigint IS NULL OR c.id = $1)
     GROUP BY c.id`, [crewId ?? null]);
  return r.rows.map((row: any) => ({
    ...row,
    id: Number(row.id),
    average: row.members >= CREW.averageMinMembers ? Math.round(row.score / row.members) : 0,
  })) as ({ id: number; members: number; average: number } & Record<CrewBoard["column"], number>)[];
}

/** Rebuilds every crew board. Nightly (from rebuildLeaderboard) and when the boards are stale. */
export async function rebuildCrewBoards() {
  const totals = await crewTotals(pool);
  const multi = redis.multi();
  for (const board of CREW_BOARDS) {
    const key = crewBoardKey(board.id);
    multi.del(key);
    const args: (string | number)[] = [];
    for (const t of totals) if (t[board.column] > 0) args.push(t[board.column], String(t.id));
    if (args.length) multi.zadd(key, ...args);
  }
  multi.set(BUILT_KEY, "1", "EX", CREW_BOARD_TTL);
  await multi.exec();
}

/** Refreshes one crew on every board, or takes it off them all when it's gone. */
export async function updateCrewBoards(crewId: number) {
  const [t] = await crewTotals(pool, crewId);
  const multi = redis.multi();
  for (const board of CREW_BOARDS) {
    const key = crewBoardKey(board.id);
    if (t && t[board.column] > 0) multi.zadd(key, t[board.column], String(crewId));
    else multi.zrem(key, String(crewId));
  }
  await multi.exec();
}

/** A page of one crew board, best first. */
export async function crewBoardPage(id: string, page: number, per = 50) {
  if (!(await redis.exists(BUILT_KEY))) await rebuildCrewBoards();
  const key = crewBoardKey(id);
  const raw = await redis.zrevrange(key, (page - 1) * per, page * per - 1, "WITHSCORES");
  const ids: number[] = [];
  const values = new Map<number, number>();
  for (let i = 0; i < raw.length; i += 2) { ids.push(Number(raw[i])); values.set(Number(raw[i]), Number(raw[i + 1])); }
  const info = ids.length
    ? await pool.query(
        `SELECT c.id, c.name, c.tag, c.color, (SELECT count(*)::int FROM crew_members m WHERE m.crew_id = c.id) AS members
         FROM crews c WHERE c.id = ANY($1::bigint[])`, [ids])
    : { rows: [] as any[] };
  const by = new Map(info.rows.map((r: any) => [Number(r.id), r]));
  return {
    total: await redis.zcard(key),
    rows: ids.filter((i) => by.has(i)).map((i, n) => {
      const c = by.get(i);
      return { rank: (page - 1) * per + n + 1, tag: String(c.tag).toUpperCase(), name: c.name, color: c.color, members: c.members, value: values.get(i)! };
    }),
  };
}

/** Where one crew stands on every crew board. */
export async function crewStandings(crewId: number) {
  if (!(await redis.exists(BUILT_KEY))) await rebuildCrewBoards();
  const multi = redis.multi();
  for (const b of CREW_BOARDS) { multi.zrevrank(crewBoardKey(b.id), String(crewId)); multi.zcard(crewBoardKey(b.id)); }
  const res = await multi.exec();
  return CREW_BOARDS.map((b, i) => {
    const idx = res?.[i * 2]?.[1] as number | null;
    return { id: b.id, short: b.short, rank: idx === null || idx === undefined ? null : idx + 1, of: Number(res?.[i * 2 + 1]?.[1] ?? 0) };
  });
}

// ---------------------------------------------------------------- membership lookups

export interface MyCrew { id: number; name: string; tag: string; color: string; role: "owner" | "officer" | "member" }

export async function crewOf(db: Db, userId: number): Promise<MyCrew | null> {
  const r = await db.query(
    `SELECT c.id, c.name, c.tag, c.color, m.role FROM crew_members m JOIN crews c ON c.id = m.crew_id WHERE m.user_id = $1`,
    [userId]);
  if (!r.rowCount) return null;
  const row = r.rows[0];
  return { id: Number(row.id), name: row.name, tag: String(row.tag).toUpperCase(), color: row.color, role: row.role };
}

/** What the mod keeps to show a player's tag: null when they're not in a crew. */
export async function modCrewTag(userId: number) {
  const c = await crewOf(pool, userId);
  return c ? { tag: c.tag, name: c.name, color: c.color, chat: chatTag(c.tag, c.color), role: c.role } : null;
}

export async function logCrewEvent(db: Db, crewId: number, kind: string, actor: string | null, target: string | null = null, detail: string | null = null) {
  await db.query("INSERT INTO crew_events (crew_id, kind, actor, target, detail) VALUES ($1, $2, $3, $4, $5)",
    [crewId, kind, actor, target, detail]);
}

// ---------------------------------------------------------------- weekly crew challenge

type ChallengeDef = { id: string; text: string; xp: number; target: number };
const POOL = (): ChallengeDef[] => catalog.crew_weekly_pool ?? [];


/** Picks this week's crew challenge once (idempotent). Called at boot and every Monday with the player challenges. */
export async function pickCrewWeekly() {
  const pool_ = POOL().filter((c) => CREW_PROGRESS[c.id]);
  if (!pool_.length) return;
  const { week } = await currentWeek(pool);
  // A different challenge from last week's when there's a choice.
  const last = await pool.query("SELECT id FROM crew_weekly_challenges WHERE week_start = $1::date - 7", [week]);
  const choices = pool_.length > 1 ? pool_.filter((c) => c.id !== last.rows[0]?.id) : pool_;
  const c = choices[Math.floor(Math.random() * choices.length)];
  await pool.query(
    "INSERT INTO crew_weekly_challenges (week_start, id, text, xp, target) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING",
    [week, c.id, c.text, c.xp, c.target]);
}

export interface CrewWeekly { id: string; text: string; xp: number; target: number; progress: number; done: boolean; weekEndsAt: string }

async function thisWeeksChallenge(db: Db) {
  const { week, endsAt } = await currentWeek(db);
  const r = await db.query("SELECT id, text, xp, target FROM crew_weekly_challenges WHERE week_start = $1", [week]);
  return { week, endsAt, challenge: r.rows[0] as ChallengeDef | undefined };
}

/** The week's crew challenge, without a crew. */
export async function crewChallenge() {
  const { endsAt, challenge } = await thisWeeksChallenge(pool);
  return challenge ? { ...challenge, weekEndsAt: endsAt } : null;
}

/** Progress and who has played towards it. Only games after each member joined count, so hopping crews doesn't help. */
async function measure(db: Db, crewId: number, week: string, id: string) {
  const r = await db.query(
    `SELECT ${CREW_PROGRESS[id]}::float8 AS progress, array_agg(DISTINCT x.user_id) AS contributors
     FROM crew_members m
     JOIN matches x ON x.user_id = m.user_id AND NOT x.flagged
       AND x.played_at >= greatest($2::date, m.joined_at) AND x.played_at < $2::date + 7
     WHERE m.crew_id = $1`, [crewId, week]);
  return { progress: Math.floor(Number(r.rows[0]?.progress ?? 0)), contributors: ((r.rows[0]?.contributors ?? []) as unknown[]).filter((v) => v != null).map(Number) };
}

export async function crewWeeklyProgress(db: Db, crewId: number): Promise<CrewWeekly | null> {
  const { week, endsAt, challenge } = await thisWeeksChallenge(db);
  if (!challenge || !CREW_PROGRESS[challenge.id]) return null;
  const [{ progress }, done] = await Promise.all([
    measure(db, crewId, week, challenge.id),
    db.query("SELECT 1 FROM crew_weekly_results WHERE crew_id = $1 AND week_start = $2 AND completed_at IS NOT NULL", [crewId, week]),
  ]);
  return { ...challenge, progress: Math.min(progress, challenge.target), done: !!done.rowCount || progress >= challenge.target, weekEndsAt: endsAt };
}

/**
 * After a member's sync: saves the crew's progress and, the first time it reaches the target, gives the XP to
 * every member who played towards it. Returns that XP for the syncing player (0 most of the time).
 */
export async function afterCrewSync(userId: number): Promise<number> {
  const crew = await crewOf(pool, userId);
  if (!crew) return 0;
  const client = await pool.connect();
  let paid: { user_id: number; xp: number }[] = [];
  let reward = 0;
  try {
    await client.query("BEGIN");
    const { week, challenge } = await thisWeeksChallenge(client);
    if (!challenge || !CREW_PROGRESS[challenge.id]) { await client.query("ROLLBACK"); return 0; }
    const { progress, contributors } = await measure(client, crew.id, week, challenge.id);
    await client.query(
      `INSERT INTO crew_weekly_results (crew_id, week_start, progress) VALUES ($1, $2, $3)
       ON CONFLICT (crew_id, week_start) DO UPDATE SET progress = EXCLUDED.progress`, [crew.id, week, progress]);
    // The row lock from the upsert means only one sync can be the one that finishes it.
    const finished = progress >= challenge.target && contributors.length > 0 && (await client.query(
      `UPDATE crew_weekly_results SET completed_at = now()
       WHERE crew_id = $1 AND week_start = $2 AND completed_at IS NULL RETURNING 1`, [crew.id, week])).rowCount;
    if (finished) {
      reward = challenge.xp;
      paid = (await client.query(
        `UPDATE user_progress SET xp = xp + $2, updated_at = now() WHERE user_id = ANY($1::bigint[]) RETURNING user_id, xp`,
        [contributors, challenge.xp])).rows.map((r: any) => ({ user_id: Number(r.user_id), xp: Number(r.xp) }));
      for (const p of paid) await client.query("UPDATE user_progress SET level = $2 WHERE user_id = $1", [p.user_id, levelForXp(p.xp)]);
      await logCrewEvent(client, crew.id, "challenge", null, null, challenge.text);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  if (paid.length) {
    const rows = await pool.query(
      "SELECT u.mc_uuid, p.xp, p.ap FROM users u JOIN user_progress p ON p.user_id = u.id WHERE u.id = ANY($1::bigint[])",
      [paid.map((p) => p.user_id)]);
    for (const r of rows.rows) await updateProgressBoards(r.mc_uuid, Number(r.xp), Number(r.ap)).catch(() => {});
  }
  await updateCrewBoards(crew.id).catch(() => {});
  return paid.some((p) => p.user_id === userId) ? reward : 0;
}
