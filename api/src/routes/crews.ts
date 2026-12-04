// Crews: create, join by invite, manage members, the crew page, crew leaderboards, reports and the admin tools.
// Crews are free for everyone. The only paid extra is a cosmetic banner (FEATURES.crewBanner in lib/plans.ts).
import crypto from "node:crypto";
import { z } from "zod";
import { Router, fail, type Req } from "../http";
import { pool } from "../db/pool";
import { rateLimit, readWebSession, requireModToken, requireWebSession } from "../plugins/auth";
import { requireAdmin } from "./admin";
import { BANNERS } from "../lib/style";
import { FEATURES, PLANS, can, planOf } from "../lib/plans";
import { titleProgress } from "../lib/titles";
import {
  CREW, CREW_COLORS, canInvite, canKick, chatTag, cleanDescription, cleanName, cleanTag, crewProblem, type CrewRole,
} from "../lib/crews";
import {
  CREW_BOARDS, crewBoardById, crewBoardPage, crewChallenge, crewOf, crewStandings, crewTotals, crewWeeklyProgress,
  logCrewEvent, updateCrewBoards,
} from "../services/crews";
import { currentWeek } from "../services/weekly";

const TAG = z.string().trim().regex(/^[A-Za-z0-9]{2,5}$/);
const NAME = z.string().regex(/^[A-Za-z0-9_]{1,16}$/);
const code = () => crypto.randomBytes(6).toString("base64url");

const ERR_STATUS: Record<string, number> = { inappropriate: 400, bad_name: 400, bad_tag: 400, reserved_tag: 400, bad_color: 400, bad_description: 400 };

function check(input: Parameters<typeof crewProblem>[0]) {
  const problem = crewProblem(input);
  if (problem) fail(ERR_STATUS[problem] ?? 400, problem);
}

/** Unique-index clashes turn into name_taken / tag_taken. */
function clash(e: any): never {
  if (e?.code === "23505") {
    const what = String(e.constraint ?? e.detail ?? "");
    if (what.includes("tag")) fail(409, "tag_taken");
    if (what.includes("name")) fail(409, "name_taken");
    if (what.includes("crew_members")) fail(409, "already_in_crew");
  }
  throw e;
}

async function myName(userId: number): Promise<string | null> {
  return (await pool.query("SELECT mc_name FROM users WHERE id = $1", [userId])).rows[0]?.mc_name ?? null;
}

async function crewByTag(tag: string) {
  const r = await pool.query(
    `SELECT c.*, o.mc_name AS owner_name, o.plan, o.plan_until, o.plan_comped
     FROM crews c LEFT JOIN crew_members om ON om.crew_id = c.id AND om.role = 'owner'
     LEFT JOIN users o ON o.id = om.user_id WHERE c.tag = $1`, [tag]);
  return r.rows[0] ?? null;
}

/** The viewer's role in this crew, or a 403. */
async function roleIn(req: Req, crewId: number): Promise<CrewRole> {
  const r = await pool.query("SELECT role FROM crew_members WHERE user_id = $1 AND crew_id = $2", [req.user.id, crewId]);
  if (!r.rowCount) fail(403, "not_a_member");
  return r.rows[0].role;
}

/** A member of this crew by Minecraft name. */
async function memberByName(crewId: number, name: string) {
  const r = await pool.query(
    "SELECT m.user_id, m.role, u.mc_name FROM crew_members m JOIN users u ON u.id = m.user_id WHERE m.crew_id = $1 AND u.mc_name = $2",
    [crewId, name]);
  if (!r.rowCount) fail(404, "no_such_member");
  return { userId: Number(r.rows[0].user_id), role: r.rows[0].role as CrewRole, name: r.rows[0].mc_name as string };
}

/** Members, stats and activity: everything the crew page shows. */
async function crewPage(crew: any, viewerId: number | null) {
  const { week, endsAt } = await currentWeek(pool);
  const [members, totals, activity, wins, standings, weekly] = await Promise.all([
    pool.query(
      `SELECT u.mc_name, u.mc_uuid, m.role, m.joined_at, t.bb_score, t.bb_wins, t.bb_games, p.level, p.xp, p.ap,
              (SELECT count(*)::int FROM user_achievements a WHERE a.user_id = u.id) AS achievements,
              coalesce(w.games, 0)::int AS week_games, coalesce(w.wins, 0)::int AS week_wins, coalesce(w.xp, 0)::int AS week_xp
       FROM crew_members m JOIN users u ON u.id = m.user_id
       LEFT JOIN tracked_players t ON t.mc_uuid = u.mc_uuid
       LEFT JOIN user_progress p ON p.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT count(*) AS games, count(*) FILTER (WHERE placement = 1) AS wins, sum(xp_earned) AS xp
         FROM matches x WHERE x.user_id = u.id AND NOT x.flagged AND x.played_at >= greatest($2::date, m.joined_at)) w ON true
       WHERE m.crew_id = $1
       ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'officer' THEN 1 ELSE 2 END, t.bb_score DESC NULLS LAST`, [crew.id, week]),
    crewTotals(pool, crew.id),
    pool.query("SELECT kind, actor, target, detail, at FROM crew_events WHERE crew_id = $1 ORDER BY at DESC LIMIT $2", [crew.id, CREW.activityShown]),
    pool.query(
      `SELECT u.mc_name, x.mode::text AS mode, x.theme, x.played_at FROM crew_members m JOIN users u ON u.id = m.user_id
       JOIN matches x ON x.user_id = u.id AND x.placement = 1 AND NOT x.flagged AND x.played_at >= now() - interval '7 days'
       WHERE m.crew_id = $1 ORDER BY x.played_at DESC LIMIT 15`, [crew.id]),
    crewStandings(crew.id),
    crewWeeklyProgress(pool, crew.id),
  ]);
  const t = totals[0];
  const viewer = viewerId == null ? null
    : (await pool.query("SELECT role FROM crew_members WHERE user_id = $1 AND crew_id = $2", [viewerId, crew.id])).rows[0]?.role ?? null;
  const viewerCrew = viewerId == null ? null : await crewOf(pool, viewerId);
  const bannerOn = can(planOf(crew), "crewBanner") && crew.banner && BANNERS[crew.banner] ? crew.banner : null;
  // Recent activity: crew events and wins, newest first.
  const feed = [
    ...activity.rows.map((e: any) => ({ kind: e.kind, actor: e.actor, target: e.target, detail: e.detail, at: e.at })),
    ...wins.rows.map((w: any) => ({ kind: "win", actor: w.mc_name, target: null, detail: w.theme ? `${w.mode} · ${w.theme}` : w.mode, at: w.played_at })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, CREW.activityShown);
  return {
    id: Number(crew.id),
    name: crew.name, tag: String(crew.tag).toUpperCase(), color: crew.color, colorHex: CREW_COLORS[crew.color]?.hex ?? "#FFFFFF",
    description: crew.description, createdAt: crew.created_at, banner: bannerOn,
    owner: crew.owner_name, maxMembers: CREW.maxMembers,
    viewerRole: viewer, viewerInOtherCrew: !viewer && !!viewerCrew,
    invite: canInvite(viewer) ? crew.invite_code : null,
    totals: t ? { members: t.members, score: t.score, average: t.members ? Math.round(t.score / t.members) : 0, wins: t.wins, games: t.games, xp: t.xp,
                  weekXp: t.week_xp, weekWins: t.week_wins, weekGames: t.week_games,
                  achievements: members.rows.reduce((s: number, m: any) => s + m.achievements, 0),
                  levels: members.rows.reduce((s: number, m: any) => s + (m.level ?? 0), 0) } : null,
    standings, weekly, weekEndsAt: endsAt,
    members: members.rows.map((m: any) => ({
      name: m.mc_name, uuid: m.mc_uuid, role: m.role, joinedAt: m.joined_at,
      score: m.bb_score, title: m.bb_score == null ? null : titleProgress(m.bb_score).current,
      wins: m.bb_wins, games: m.bb_games, level: m.level, xp: m.xp, ap: m.ap, achievements: m.achievements,
      weekGames: m.week_games, weekWins: m.week_wins, weekXp: m.week_xp,
    })),
    activity: feed,
  };
}

export function crewRoutes(app: Router) {
  // ---------------------------------------------------------------- public

  app.get("/crews/boards", async () => CREW_BOARDS.map((b) => ({ id: b.id, name: b.name, short: b.short, weekly: !!b.weekly })));

  app.get("/crews/leaderboard", [rateLimit(60, 60_000)], async (req) => {
    const { board, page } = z.object({ board: z.string().default("score"), page: z.coerce.number().int().min(1).max(200).default(1) }).parse(req.query);
    const b = crewBoardById(board);
    if (!b) return fail(400, "unknown_board");
    const { total, rows } = await crewBoardPage(b.id, page);
    return { board: { id: b.id, name: b.name, short: b.short }, page, total, rows };
  });

  app.get("/crews/search", [rateLimit(60, 60_000)], async (req) => {
    const q = String(req.query.q ?? "").trim().slice(0, 24);
    if (!q) return [];
    const like = q.replace(/[%_\\]/g, "\\$&") + "%";
    const r = await pool.query(
      `SELECT c.name, c.tag, c.color, (SELECT count(*)::int FROM crew_members m WHERE m.crew_id = c.id) AS members
       FROM crews c WHERE c.tag ILIKE $1 OR c.name ILIKE $1 ORDER BY members DESC LIMIT 8`, [like]);
    return r.rows.map((c: any) => ({ name: c.name, tag: String(c.tag).toUpperCase(), color: c.color, members: c.members }));
  });

  app.get("/crews/weekly", async () => crewChallenge());

  app.get("/crews/:tag", [rateLimit(60, 60_000)], async (req) => {
    const tag = TAG.parse(req.params.tag);
    const crew = await crewByTag(tag);
    if (!crew) return fail(404, "not_found");
    const viewer = await readWebSession(req);
    return crewPage(crew, viewer?.id ?? null);
  });

  /** A player's crew, for the tag on their profile. */
  app.get("/players/:name/crew", [rateLimit(60, 60_000)], async (req) => {
    const name = NAME.parse(req.params.name);
    const r = await pool.query(
      `SELECT c.name, c.tag, c.color, m.role FROM users u JOIN crew_members m ON m.user_id = u.id JOIN crews c ON c.id = m.crew_id
       WHERE u.mc_name = $1`, [name]);
    if (!r.rowCount) return { crew: null };
    const c = r.rows[0];
    return { crew: { name: c.name, tag: String(c.tag).toUpperCase(), color: c.color, colorHex: CREW_COLORS[c.color]?.hex ?? "#FFFFFF", role: c.role } };
  });

  // ---------------------------------------------------------------- your crew

  app.get("/me/crew", [requireWebSession], async (req) => {
    const c = await crewOf(pool, req.user.id);
    return { crew: c, maxMembers: CREW.maxMembers, colors: CREW_COLORS };
  });

  app.post("/crews", [requireWebSession, rateLimit(5, 60_000)], async (req) => {
    const body = z.object({
      name: z.string().max(64), tag: z.string().max(16), color: z.string().max(1).default("b"), description: z.string().max(400).default(""),
    }).parse(req.body);
    if (!req.user.mcUuid) fail(400, "no_minecraft");
    check(body);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const c = await client.query(
        "INSERT INTO crews (name, tag, color, description, invite_code) VALUES ($1, $2, $3, $4, $5) RETURNING id, tag",
        [cleanName(body.name), cleanTag(body.tag), body.color, cleanDescription(body.description), code()]);
      await client.query("INSERT INTO crew_members (user_id, crew_id, role) VALUES ($1, $2, 'owner')", [req.user.id, c.rows[0].id]);
      await logCrewEvent(client, Number(c.rows[0].id), "created", await myName(req.user.id));
      await client.query("COMMIT");
      await updateCrewBoards(Number(c.rows[0].id)).catch(() => {});
      return { tag: String(c.rows[0].tag).toUpperCase() };
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      clash(e);
    } finally {
      client.release();
    }
  });

  /** Join with an invite code (from a link or typed in). One crew at a time; the size cap is checked under a lock. */
  app.post("/crews/join", [requireWebSession, rateLimit(10, 60_000)], async (req) => {
    const { code: invite } = z.object({ code: z.string().trim().min(4).max(32) }).parse(req.body);
    if (!req.user.mcUuid) fail(400, "no_minecraft");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const c = await client.query("SELECT id, tag FROM crews WHERE invite_code = $1 FOR UPDATE", [invite]);
      if (!c.rowCount) fail(404, "bad_invite");
      const crewId = Number(c.rows[0].id);
      const current = await client.query("SELECT crew_id FROM crew_members WHERE user_id = $1", [req.user.id]);
      if (current.rowCount) {
        if (Number(current.rows[0].crew_id) === crewId) { await client.query("ROLLBACK"); return { tag: String(c.rows[0].tag).toUpperCase() }; }
        fail(409, "already_in_crew");
      }
      const n = await client.query("SELECT count(*)::int AS n FROM crew_members WHERE crew_id = $1", [crewId]);
      if (n.rows[0].n >= CREW.maxMembers) fail(400, "crew_full");
      await client.query("INSERT INTO crew_members (user_id, crew_id) VALUES ($1, $2)", [req.user.id, crewId]);
      await logCrewEvent(client, crewId, "joined", await myName(req.user.id));
      await client.query("COMMIT");
      await updateCrewBoards(crewId).catch(() => {});
      return { tag: String(c.rows[0].tag).toUpperCase() };
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      clash(e);
    } finally {
      client.release();
    }
  });

  /** Name and tag: owner only. Colour, description and banner: owner and officers. */
  app.put("/crews/:tag", [requireWebSession, rateLimit(20, 60_000)], async (req) => {
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    const role = await roleIn(req, crew.id);
    if (!canInvite(role)) fail(403, "officers_only");
    const body = z.object({
      name: z.string().max(64).optional(), tag: z.string().max(16).optional(), color: z.string().max(1).optional(),
      description: z.string().max(400).optional(), banner: z.string().max(32).nullable().optional(),
    }).parse(req.body);
    if ((body.name !== undefined || body.tag !== undefined) && role !== "owner") fail(403, "owner_only");
    check({ name: body.name, tag: body.tag, color: body.color, description: body.description });
    if (body.banner !== undefined && body.banner !== null) {
      if (!BANNERS[body.banner]) fail(400, "unknown_banner");
      if (!can(planOf(crew), "crewBanner")) {
        fail(402, "plan_required", { feature: "crewBanner", requires: FEATURES.crewBanner, requiresName: PLANS[FEATURES.crewBanner].name });
      }
    }
    const sets: string[] = [];
    const args: unknown[] = [crew.id];
    const set = (col: string, v: unknown) => { args.push(v); sets.push(`${col} = $${args.length}`); };
    if (body.name !== undefined) set("name", cleanName(body.name));
    if (body.tag !== undefined) set("tag", cleanTag(body.tag));
    if (body.color !== undefined) set("color", body.color);
    if (body.description !== undefined) set("description", cleanDescription(body.description));
    if (body.banner !== undefined) set("banner", body.banner);
    if (!sets.length) return { tag: String(crew.tag).toUpperCase() };
    try {
      const r = await pool.query(`UPDATE crews SET ${sets.join(", ")} WHERE id = $1 RETURNING tag, name`, args);
      if (body.name !== undefined || body.tag !== undefined) {
        await logCrewEvent(pool, crew.id, "renamed", await myName(req.user.id), null, `${r.rows[0].name} [${String(r.rows[0].tag).toUpperCase()}]`);
      }
      return { tag: String(r.rows[0].tag).toUpperCase() };
    } catch (e) {
      clash(e);
    }
  });

  app.post("/crews/:tag/leave", [requireWebSession, rateLimit(10, 60_000, "/crews/leave")], async (req) => {
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    const role = await roleIn(req, crew.id);
    const n = (await pool.query("SELECT count(*)::int AS n FROM crew_members WHERE crew_id = $1", [crew.id])).rows[0].n;
    // An owner hands the crew over first; the last member leaving disbands it (the trigger removes the empty crew).
    if (role === "owner" && n > 1) fail(400, "transfer_first");
    const name = await myName(req.user.id);
    await pool.query("DELETE FROM crew_members WHERE user_id = $1 AND crew_id = $2", [req.user.id, crew.id]);
    if (n > 1) await logCrewEvent(pool, crew.id, "left", name);
    await updateCrewBoards(crew.id).catch(() => {});
    return { ok: true, disbanded: n <= 1 };
  });

  app.post("/crews/:tag/kick", [requireWebSession, rateLimit(30, 60_000)], async (req) => {
    const { name } = z.object({ name: NAME }).parse(req.body);
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    const role = await roleIn(req, crew.id);
    const target = await memberByName(crew.id, name);
    if (target.userId === req.user.id || !canKick(role, target.role)) fail(403, "cannot_kick");
    await pool.query("DELETE FROM crew_members WHERE user_id = $1 AND crew_id = $2", [target.userId, crew.id]);
    await logCrewEvent(pool, crew.id, "kicked", await myName(req.user.id), target.name);
    await updateCrewBoards(crew.id).catch(() => {});
    return { ok: true };
  });

  /** Owner only: make someone an officer, or a plain member again. */
  app.post("/crews/:tag/role", [requireWebSession, rateLimit(30, 60_000)], async (req) => {
    const { name, role: next } = z.object({ name: NAME, role: z.enum(["officer", "member"]) }).parse(req.body);
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    if (await roleIn(req, crew.id) !== "owner") fail(403, "owner_only");
    const target = await memberByName(crew.id, name);
    if (target.role === "owner") fail(400, "is_owner");
    if (target.role === next) return { ok: true };
    await pool.query("UPDATE crew_members SET role = $2 WHERE user_id = $1", [target.userId, next]);
    await logCrewEvent(pool, crew.id, next === "officer" ? "promoted" : "demoted", await myName(req.user.id), target.name);
    return { ok: true };
  });

  /** Owner only: hand the crew to another member. The old owner stays on as an officer. */
  app.post("/crews/:tag/transfer", [requireWebSession, rateLimit(10, 60_000)], async (req) => {
    const { name } = z.object({ name: NAME }).parse(req.body);
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    if (await roleIn(req, crew.id) !== "owner") fail(403, "owner_only");
    const target = await memberByName(crew.id, name);
    if (target.userId === req.user.id) return { ok: true };
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE crew_members SET role = 'officer' WHERE user_id = $1", [req.user.id]);
      await client.query("UPDATE crew_members SET role = 'owner' WHERE user_id = $1", [target.userId]);
      await logCrewEvent(client, crew.id, "owner", await myName(req.user.id), target.name);
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    return { ok: true };
  });

  /** A new invite code; the old one stops working. */
  app.post("/crews/:tag/invite", [requireWebSession, rateLimit(10, 60_000)], async (req) => {
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    if (!canInvite(await roleIn(req, crew.id))) fail(403, "officers_only");
    const r = await pool.query("UPDATE crews SET invite_code = $2 WHERE id = $1 RETURNING invite_code", [crew.id, code()]);
    return { invite: r.rows[0].invite_code };
  });

  app.delete("/crews/:tag", [requireWebSession, rateLimit(10, 60_000, "DELETE /crews")], async (req) => {
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    if (await roleIn(req, crew.id) !== "owner") fail(403, "owner_only");
    await pool.query("DELETE FROM crews WHERE id = $1", [crew.id]);
    await updateCrewBoards(crew.id).catch(() => {});
    return { ok: true };
  });

  /** Report a crew's name, tag or description. Once per crew per player while a report is open. */
  app.post("/crews/:tag/report", [requireWebSession, rateLimit(5, 60 * 60_000, "/crews/report")], async (req) => {
    const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(req.body);
    const crew = await crewByTag(TAG.parse(req.params.tag));
    if (!crew) return fail(404, "not_found");
    await pool.query(
      "INSERT INTO crew_reports (crew_id, reporter_id, reason) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [crew.id, req.user.id, reason]);
    return { ok: true };
  });

  // ---------------------------------------------------------------- mod

  /** /bb crew: a short summary for chat. */
  app.get("/mod/crew", [requireModToken, rateLimit(20, 60_000, "/mod/crew")], async (req) => {
    const mine = await crewOf(pool, req.user.id);
    if (!mine) return { crew: null };
    const [[t], standings, weekly, top] = await Promise.all([
      crewTotals(pool, mine.id), crewStandings(mine.id), crewWeeklyProgress(pool, mine.id),
      pool.query(
        `SELECT u.mc_name, coalesce(w.xp, 0)::int AS xp FROM crew_members m JOIN users u ON u.id = m.user_id
         LEFT JOIN LATERAL (SELECT sum(xp_earned) AS xp FROM matches x WHERE x.user_id = u.id AND NOT x.flagged
           AND x.played_at >= greatest(date_trunc('week', now()), m.joined_at)) w ON true
         WHERE m.crew_id = $1 ORDER BY xp DESC LIMIT 3`, [mine.id]),
    ]);
    const rank = (id: string) => standings.find((s) => s.id === id)?.rank ?? null;
    return {
      crew: {
        name: mine.name, tag: mine.tag, color: mine.color, chat: chatTag(mine.tag, mine.color), role: mine.role,
        members: t?.members ?? 1, maxMembers: CREW.maxMembers,
        score: t?.score ?? 0, wins: t?.wins ?? 0, weekXp: t?.week_xp ?? 0,
        scoreRank: rank("score"), weekXpRank: rank("weekxp"), crews: standings.find((s) => s.id === "score")?.of ?? 0,
        weekly: weekly ? { text: weekly.text, progress: weekly.progress, target: weekly.target, xp: weekly.xp, done: weekly.done } : null,
        topThisWeek: top.rows.map((r: any) => ({ name: r.mc_name, xp: r.xp })),
      },
    };
  });

  // ---------------------------------------------------------------- admin

  app.get("/admin/crews", [requireAdmin], async (req) => {
    const q = String(req.query.q ?? "").trim().slice(0, 24);
    const r = await pool.query(
      `SELECT c.id, c.name, c.tag, c.color, c.description, c.created_at, o.mc_name AS owner,
              (SELECT count(*)::int FROM crew_members m WHERE m.crew_id = c.id) AS members,
              (SELECT count(*)::int FROM crew_reports r WHERE r.crew_id = c.id AND r.status = 'new') AS open_reports
       FROM crews c LEFT JOIN crew_members om ON om.crew_id = c.id AND om.role = 'owner' LEFT JOIN users o ON o.id = om.user_id
       WHERE $1 = '' OR c.name ILIKE '%' || $1 || '%' OR c.tag ILIKE '%' || $1 || '%'
       ORDER BY open_reports DESC, c.created_at DESC LIMIT 200`, [q]);
    return r.rows.map((c: any) => ({ ...c, id: Number(c.id), tag: String(c.tag).toUpperCase() }));
  });

  app.get("/admin/crew-reports", [requireAdmin], async () => {
    const r = await pool.query(
      `SELECT r.id, r.reason, r.status, r.created_at, c.id AS crew_id, c.name, c.tag, c.description, u.mc_name AS reporter
       FROM crew_reports r JOIN crews c ON c.id = r.crew_id LEFT JOIN users u ON u.id = r.reporter_id
       ORDER BY (r.status = 'new') DESC, r.created_at DESC LIMIT 200`);
    return r.rows.map((x: any) => ({ ...x, id: Number(x.id), crew_id: Number(x.crew_id), tag: String(x.tag).toUpperCase() }));
  });

  app.post("/admin/crew-reports/:id/status", [requireAdmin], async (req) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const { status } = z.object({ status: z.enum(["new", "dismissed", "actioned"]) }).parse(req.body);
    await pool.query("UPDATE crew_reports SET status = $2 WHERE id = $1", [id, status]);
    return { ok: true };
  });

  /** Rename a crew or clear its description. Goes through the same checks as players get, minus the reserved tags. */
  app.post("/admin/crews/:id/rename", [requireAdmin], async (req) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const body = z.object({ name: z.string().max(64).optional(), tag: z.string().max(16).optional(), description: z.string().max(400).optional() }).parse(req.body);
    const problem = crewProblem(body);
    if (problem && problem !== "reserved_tag") fail(400, problem);
    const sets: string[] = [];
    const args: unknown[] = [id];
    const set = (col: string, v: unknown) => { args.push(v); sets.push(`${col} = $${args.length}`); };
    if (body.name !== undefined) set("name", cleanName(body.name));
    if (body.tag !== undefined) set("tag", cleanTag(body.tag));
    if (body.description !== undefined) set("description", cleanDescription(body.description));
    if (!sets.length) return { ok: true };
    try {
      const r = await pool.query(`UPDATE crews SET ${sets.join(", ")} WHERE id = $1 RETURNING name, tag`, args);
      if (!r.rowCount) return fail(404, "not_found");
      await logCrewEvent(pool, id, "renamed", "Better Battle staff", null, `${r.rows[0].name} [${String(r.rows[0].tag).toUpperCase()}]`);
      await pool.query("UPDATE crew_reports SET status = 'actioned' WHERE crew_id = $1 AND status = 'new'", [id]);
      return { ok: true, tag: String(r.rows[0].tag).toUpperCase() };
    } catch (e) {
      clash(e);
    }
  });

  app.delete("/admin/crews/:id", [requireAdmin], async (req) => {
    const { id } = z.object({ id: z.coerce.number().int().positive() }).parse(req.params);
    const r = await pool.query("DELETE FROM crews WHERE id = $1", [id]);
    if (!r.rowCount) fail(404, "not_found");
    await updateCrewBoards(id).catch(() => {});
    return { ok: true };
  });
}

