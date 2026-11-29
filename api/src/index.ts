import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./db/pool";
import { migrate } from "./db/migrate";
import { Router, createServer } from "./http";
import { accountRoutes } from "./routes/account";
import { modRoutes } from "./routes/mod";
import { publicRoutes } from "./routes/public";
import { adminRoutes } from "./routes/admin";
import { billingRoutes } from "./routes/billing";
import { downloadRoutes } from "./routes/download";
import { perkRoutes } from "./routes/perks";
import { sightingRoutes } from "./routes/sightings";
import { challengeRoutes } from "./routes/challenges";
import { replayRoutes } from "./routes/replays";
import { voiceRoutes } from "./routes/voice";
import { headRoutes } from "./routes/heads";
import { startSkinUploader } from "./jobs/skinUploader";
import { lfgRoutes } from "./routes/lfg";
import { pingRoutes } from "./routes/pings";
import { crewRoutes } from "./routes/crews";
import { pickCrewWeekly } from "./services/crews";
import { ensureBoards } from "./services/boards";
import { seedCatalog, catalog } from "./services/achievementEngine";
import { runCrawler, crawlLeaderboards, checkKey } from "./jobs/crawler";
import { daily, snapshotRanks, rebuildLeaderboard } from "./jobs/daily";
import { metaFor, withMeta } from "./lib/pageMeta";
import { siteOrigin } from "./lib/site";

const here = path.dirname(fileURLToPath(import.meta.url));
const PREFIX = "/bb/v1";

const api = new Router(PREFIX);
const downloads = new Router("");
accountRoutes(api);
modRoutes(api);
publicRoutes(api);
adminRoutes(api);
billingRoutes(api);
perkRoutes(api);
sightingRoutes(api);
challengeRoutes(api);
replayRoutes(api);
voiceRoutes(api);
headRoutes(api);
lfgRoutes(api);
pingRoutes(api);
crewRoutes(api);
downloadRoutes(api, downloads);
api.get("/health", async () => {
  await pool.query("SELECT 1");
  return { ok: true };
});

/** Pick 3 weekly challenges for the current week (idempotent). */
async function pickWeekly() {
  const w = (await pool.query("SELECT date_trunc('week', now())::date::text AS w")).rows[0].w;
  const have = await pool.query("SELECT 1 FROM weekly_challenges WHERE week_start = $1", [w]);
  if (have.rowCount) return;
  const picks = [...catalog.weekly_pool].sort(() => Math.random() - 0.5).slice(0, 3);
  for (const c of picks) {
    await pool.query(
      "INSERT INTO weekly_challenges (week_start, id, text, xp) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [w, c.id, c.text, c.xp]);
  }
}

// The database container can take a few seconds longer to start than the app.
async function waitForDatabase() {
  for (let attempt = 1; ; attempt++) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err: any) {
      const msg = String(err?.message ?? err);
      if (err?.code === "28P01" || msg.includes("password authentication failed")) {
        console.error(
          "\nThe database password in .env (DB_PASSWORD) doesn't match the one the database was created with.\n" +
          "Either put the old DB_PASSWORD back in .env, or wipe the database and start fresh with:\n" +
          "  bb reset\n  bb start\n");
        process.exit(1);
      }
      if (attempt >= 30) throw err;
      console.log(`Waiting for the database... (${msg.split("\n")[0]})`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

await waitForDatabase();
await migrate();
await seedCatalog();
await pickWeekly();
await pickCrewWeekly();
await ensureBoards().catch((e) => console.error("Couldn't build the leaderboards", e));

const server = createServer([api, downloads], {
  apiPrefix: PREFIX,
  staticDir: process.env.WEB_DIR ?? path.resolve(here, "../../web"),
  log: process.env.LOG_REQUESTS === "1" ? (m) => console.log(m) : () => {},
  page: async (html, pathname) => withMeta(html, await metaFor(pathname), siteOrigin()),
});
const port = Number(process.env.PORT ?? 4000);
server.listen(port, process.env.HOST ?? "0.0.0.0", () => {
  console.log(`Better Battle listening on :${port}`);
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) return;
  void import("./bot/index")
    .then(({ startDiscordBot }) => startDiscordBot(token, process.env.DISCORD_GUILD_ID ?? ""))
    .catch((error) => {
      const reason = String(error instanceof Error ? error.message : error).replace(/\s+/g, " ").slice(0, 240);
      console.error(`Discord bot failed to start: ${reason}`);
    });
});

const ac = new AbortController();
const shutdown = () => { ac.abort(); server.close(); pool.end().finally(() => process.exit(0)); };
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

if (process.env.NO_JOBS !== "1") {
  if (process.env.HYPIXEL_API_KEY) {
    await checkKey();
    runCrawler(ac.signal).catch((e) => console.error("crawler stopped", e));
    crawlLeaderboards().catch((e) => console.error("leaderboard crawl failed", e));
    setInterval(
      () => crawlLeaderboards().catch((e) => console.error("leaderboard crawl failed", e)),
      60 * 60_000,
    );
  } else {
    console.warn("HYPIXEL_API_KEY not set: crawler disabled, rankings will not update");
  }
  startSkinUploader(ac.signal);
  daily(0, 5, snapshotRanks);
  daily(3, 0, rebuildLeaderboard);
  daily(0, 1, pickWeekly);
  daily(0, 1, pickCrewWeekly);
}
