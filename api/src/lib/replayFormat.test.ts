import assert from "node:assert/strict";
import test from "node:test";
import zlib from "node:zlib";
import { decodeReplay, encodeReplay, ReplayFormatError, themeKey } from "./replayFormat";
import { visibleTo, rankBuilds } from "../routes/replays";

// Written by the mod's BuildReplay.encode (mod/core/src/test/ReplayTest.java has the same string):
// 3 x 2 x 2, a stone floor and one oak stair at (1, 1, 0).
const FROM_THE_MOD = "QkJSMR+LCAAAAAAAAP9jZGZiYubNzcxLTS5KTCuxSsws4kfwikvy81KVEPz8xOz44hKgmuLotMTkzLx027z8opKMWEY2BkYmRgYWAMKRhnxOAAAA";

test("reads a replay the mod wrote", () => {
  const r = decodeReplay(Buffer.from(FROM_THE_MOD, "base64"));
  assert.deepEqual([r.sizeX, r.sizeY, r.sizeZ], [3, 2, 2]);
  assert.deepEqual(r.palette, ["minecraft:air", "minecraft:stone", "minecraft:oak_stairs[facing=north]"]);
  assert.equal(r.blockCount, 7);
  const at = (x: number, y: number, z: number) => r.palette[r.cells[(y * r.sizeZ + z) * r.sizeX + x]];
  assert.equal(at(0, 0, 0), "minecraft:stone");
  assert.equal(at(1, 1, 0), "minecraft:oak_stairs[facing=north]");
  assert.equal(at(1, 1, 1), "minecraft:air");
});

test("round-trips its own writer", () => {
  const cells = Array.from({ length: 4 * 3 * 5 }, (_, i) => (i % 7 === 0 ? "minecraft:glass" : "minecraft:air"));
  const r = decodeReplay(encodeReplay(4, 3, 5, cells));
  cells.forEach((c, i) => assert.equal(r.palette[r.cells[i]], c));
});

test("turns down anything that isn't a sound replay", () => {
  const bad = (data: Buffer) => assert.throws(() => decodeReplay(data), ReplayFormatError);
  bad(Buffer.from("nope"));
  bad(Buffer.concat([Buffer.from("BBR1"), Buffer.from("not gzip")]));
  // a cell count that doesn't fill the box
  const short = [1, 2, 2, 2, 1, 13, ...Buffer.from("minecraft:air"), 0, 3];
  bad(Buffer.concat([Buffer.from("BBR1"), zlib.gzipSync(Buffer.from(short))]));
  // too big a side
  bad(encodeReplay(65, 1, 1, Array(65).fill("minecraft:stone")));
  // a block name that isn't one
  bad(encodeReplay(1, 1, 1, ["<script>alert(1)</script>"]));
});

test("themes match whatever their case and spacing", () => {
  assert.equal(themeKey("  Pirate Ship "), "pirate ship");
});

test("who can see a build", () => {
  const owner = { id: 7, mcUuid: null };
  const other = { id: 8, mcUuid: null };
  assert.equal(visibleTo({ user_id: 7, visibility: "private" }, owner), true);
  assert.equal(visibleTo({ user_id: 7, visibility: "private" }, other), false);
  assert.equal(visibleTo({ user_id: 7, visibility: "private" }, null), false);
  assert.equal(visibleTo({ user_id: 7, visibility: "unlisted" }, null), true);
  assert.equal(visibleTo({ user_id: 7, visibility: "public" }, other), true);
});

test("the board ranks by crowd score, then score, one build per player", () => {
  const ranked = rankBuilds([
    { id: "a", user_id: 1, crowd_score: 0.5, score: 100 },
    { id: "b", user_id: 2, crowd_score: 0.9, score: 50 },
    { id: "c", user_id: 1, crowd_score: 0.8, score: 300 },
    { id: "d", user_id: 3, crowd_score: null, score: 400 },
    { id: "e", user_id: 4, crowd_score: 0.9, score: 80 },
  ], 10);
  assert.deepEqual(ranked.map((r) => r.id), ["e", "b", "c", "d"]);
});
