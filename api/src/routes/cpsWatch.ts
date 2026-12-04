// Autoclick check: the mod sends long runs of 20+ clicks a second that its own player made, and AspireBot
// picks them up to tell the owner. Nothing public reads cps_flags. The privacy page explains it, rows go after 90 days and are in the data download.
import { z } from "zod";
import { Router } from "../http";
import { pool } from "../db/pool";
import { rateLimit, requireModToken } from "../plugins/auth";
import { requireSightingsToken } from "./sightings";

// The same bar as the mod's ClickWatch, checked again here so an older or edited client can't lower it
export const CPS_WATCH = { minSeconds: 10, minAvgCps: 20, keepDays: 90 };

const RunIn = z.object({
  startedAt: z.number().int().min(0),
  seconds: z.number().int().min(1).max(3600),
  clicks: z.number().int().min(1).max(200_000),
  avgCps: z.number().min(0).max(1000),
  minCps: z.number().int().min(0).max(1000),
  maxCps: z.number().int().min(0).max(1000),
  intervalMeanMs: z.number().min(0).max(1000),
  intervalSdMs: z.number().min(0).max(1000),
  mode: z.string().max(32).nullable().default(null),
});

const RunsBody = z.object({
  modVersion: z.string().max(40).optional(),
  mcVersion: z.string().max(20).optional(),
  runs: z.array(z.unknown()).max(20),
});

export function cpsModRoutes(app: Router) {
  app.post("/mod/cps", [requireModToken, rateLimit(20, 60_000, "/mod/cps")], async (req) => {
    const body = RunsBody.parse(req.body);
    const me = await pool.query("SELECT mc_name FROM users WHERE id = $1", [req.user.id]);
    const name = me.rows[0]?.mc_name;
    if (!name) return { saved: 0 };
    await pool.query("DELETE FROM cps_flags WHERE created_at < now() - $1::int * interval '1 day'", [CPS_WATCH.keepDays]);
    let saved = 0;
    const now = Date.now();
    for (const raw of body.runs) {
      const run = RunIn.safeParse(raw);
      if (!run.success) continue;
      const r = run.data;
      if (r.seconds < CPS_WATCH.minSeconds || r.avgCps < CPS_WATCH.minAvgCps) continue;
      // A start time in the future or from long ago is a broken clock; keep the run, stamped now
      const started = r.startedAt > now + 60_000 || r.startedAt < now - 7 * 86_400_000 ? now : r.startedAt;
      const result = await pool.query(
        `INSERT INTO cps_flags (user_id, mc_name, mode, started_at, seconds, clicks, avg_cps, min_cps, max_cps,
                                interval_mean_ms, interval_sd_ms, mod_version)
         VALUES ($1, $2, $3, to_timestamp($4 / 1000.0), $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (user_id, started_at) DO NOTHING`,
        [req.user.id, name, r.mode, started, r.seconds, r.clicks, r.avgCps, r.minCps, r.maxCps,
          r.intervalMeanMs, r.intervalSdMs, body.modVersion ?? null]);
      saved += result.rowCount ?? 0;
    }
    if (saved) console.log(`CPS flag: ${name} (${saved} run${saved === 1 ? "" : "s"})`);
    return { saved };
  });
}

/** For AspireBot: flags after the last id it has seen, oldest first, with how many each player has had. */
export function cpsBotRoutes(app: Router) {
  app.get("/sightings/cps-flags", [requireSightingsToken, rateLimit(30, 60_000, "/sightings/cps-flags")], async (req) => {
    const { after } = z.object({ after: z.coerce.number().int().min(0).default(0) }).parse(req.query);
    const r = await pool.query(
      `SELECT f.id, f.mc_name, f.mode, f.started_at, f.seconds, f.clicks, f.avg_cps, f.min_cps, f.max_cps,
              f.interval_mean_ms, f.interval_sd_ms, f.mod_version, u.mc_uuid,
              (SELECT count(*)::int FROM cps_flags g WHERE g.user_id = f.user_id) AS total
       FROM cps_flags f JOIN users u ON u.id = f.user_id
       WHERE f.id > $1 ORDER BY f.id LIMIT 50`, [after]);
    return {
      flags: r.rows.map((row: any) => ({
        id: Number(row.id), name: row.mc_name, uuid: row.mc_uuid ?? null, mode: row.mode,
        startedAt: new Date(row.started_at).toISOString(), seconds: row.seconds, clicks: row.clicks,
        avgCps: row.avg_cps, minCps: row.min_cps, maxCps: row.max_cps,
        intervalMeanMs: row.interval_mean_ms, intervalSdMs: row.interval_sd_ms,
        modVersion: row.mod_version, total: row.total,
      })),
    };
  });
}
