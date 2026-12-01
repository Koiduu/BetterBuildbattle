import assert from "node:assert/strict";
import test from "node:test";
import { BUILD_ID, blockedByReset, resetPersonalBest } from "./speedBuilders";

/** A stand-in for Postgres holding spb_personal_bests, users and spb_best_resets for the queries the reset runs. */
function fakeDb(bests: { user_id: number; build_id: string; time_ms: number; set_at: number }[], flagged: number[] = []) {
  const names: Record<number, string> = { 1: "Sadiedoge", 2: "Koidu", 3: "Flaggy" };
  const resets: { user_id: number; build_id: string; removed_ms: number | null }[] = [];
  return {
    bests,
    resets,
    async query(sql: string, params: unknown[] = []) {
      if (sql.startsWith("SELECT p.user_id")) {
        const rows = bests
          .filter((b) => b.build_id === params[0] && !flagged.includes(b.user_id))
          .sort((a, b) => a.time_ms - b.time_ms || a.set_at - b.set_at)
          .slice(0, 1)
          .map((b) => ({ user_id: String(b.user_id), time_ms: b.time_ms, mc_name: names[b.user_id], name: "Eclipse (Hard)" }));
        return { rows, rowCount: rows.length };
      }
      if (sql.startsWith("DELETE FROM spb_personal_bests")) {
        const i = bests.findIndex((b) => b.user_id === params[0] && b.build_id === params[1]);
        const rows = i < 0 ? [] : bests.splice(i, 1).map((b) => ({ time_ms: b.time_ms }));
        return { rows, rowCount: rows.length };
      }
      if (sql.includes("INSERT INTO spb_best_resets")) {
        resets.push({ user_id: params[0] as number, build_id: params[1] as string, removed_ms: params[2] as number | null });
        return { rows: [], rowCount: 1 };
      }
      throw new Error("unexpected query: " + sql);
    },
  };
}

test("reset: a wrong world record is removed and the next fastest player holds it", async () => {
  const db = fakeDb([
    { user_id: 1, build_id: "eclipse_hard", time_ms: 5600, set_at: 3 },    // the bad 5.6s
    { user_id: 3, build_id: "eclipse_hard", time_ms: 9000, set_at: 1 },    // flagged: never a record
    { user_id: 2, build_id: "eclipse_hard", time_ms: 14900, set_at: 2 },
    { user_id: 1, build_id: "bench_simple", time_ms: 5600, set_at: 3 },
  ], [3]);
  const r = await resetPersonalBest(db, 1, "eclipse_hard");
  assert.equal(r.removedMs, 5600);
  assert.equal(r.heldRecord, true);
  assert.deepEqual(r.record, { build: "eclipse_hard", name: "Eclipse (Hard)", holder: "Koidu", timeMs: 14900 });
  assert.equal(db.bests.filter((b) => b.user_id === 1).length, 1, "only that build's best goes");
  assert.deepEqual(db.resets, [{ user_id: 1, build_id: "eclipse_hard", removed_ms: 5600 }]);
});

test("reset: a best that wasn't the record leaves the record alone", async () => {
  const db = fakeDb([
    { user_id: 2, build_id: "eclipse_hard", time_ms: 14900, set_at: 2 },
    { user_id: 1, build_id: "eclipse_hard", time_ms: 30000, set_at: 3 },
  ]);
  const r = await resetPersonalBest(db, 1, "eclipse_hard");
  assert.equal(r.heldRecord, false);
  assert.equal(r.record?.holder, "Koidu");
});

test("reset: the only time on a build leaves no record; no best at all is still remembered", async () => {
  const db = fakeDb([{ user_id: 1, build_id: "eclipse_hard", time_ms: 5600, set_at: 1 }]);
  const r = await resetPersonalBest(db, 1, "eclipse_hard");
  assert.equal(r.heldRecord, true);
  assert.equal(r.record, null);
  const none = await resetPersonalBest(db, 1, "eclipse_hard");
  assert.equal(none.removedMs, null);
  assert.equal(none.heldRecord, false);
  assert.equal(db.resets.length, 2);
});

test("reset: games played before it don't set a best again, later ones do", () => {
  const resetAt = new Date("2026-12-01T10:00:00Z");
  assert.equal(blockedByReset(resetAt, "2026-11-30T06:55:00Z"), true);
  assert.equal(blockedByReset(resetAt, "2026-12-01T10:00:00Z"), true);
  assert.equal(blockedByReset(resetAt, "2026-12-01T10:05:00Z"), false);
  assert.equal(blockedByReset(null, "2026-11-30T06:55:00Z"), false);
});

test("reset: build ids are checked", () => {
  assert.ok(BUILD_ID.test("eclipse_hard"));
  assert.ok(!BUILD_ID.test("../users"));
  assert.ok(!BUILD_ID.test("Eclipse Hard"));
  assert.ok(!BUILD_ID.test(""));
});
