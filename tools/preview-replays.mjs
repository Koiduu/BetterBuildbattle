// Sample 3D build replays for tools/preview.mjs: a few builds drawn in code, in the mod's BBR1 format,
// and the replay, theme board and AI-consent routes answered from them. Shapes match api/src/routes/replays.ts.
import zlib from "node:zlib";

function bbr1(sx, sy, sz, draw) {
  const cells = Array(sx * sy * sz).fill("minecraft:air");
  const set = (x, y, z, b) => { if (x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz) cells[(y * sz + z) * sx + x] = b; };
  for (let x = 0; x < sx; x++) for (let z = 0; z < sz; z++) set(x, 0, z, "minecraft:white_terracotta");
  draw(set);
  const palette = ["minecraft:air"], index = new Map([["minecraft:air", 0]]), out = [];
  const v = (n) => { while (n > 0x7f) { out.push((n & 0x7f) | 0x80); n >>>= 7; } out.push(n); };
  const ids = cells.map((c) => { if (!index.has(c)) { index.set(c, palette.length); palette.push(c); } return index.get(c); });
  v(1); v(sx); v(sy); v(sz); v(palette.length);
  for (const name of palette) { const b = Buffer.from(name); v(b.length); out.push(...b); }
  for (let i = 0; i < ids.length;) { let r = 1; while (i + r < ids.length && ids[i + r] === ids[i]) r++; v(ids[i]); v(r); i += r; }
  return { blocks: Buffer.concat([Buffer.from("BBR1"), zlib.gzipSync(Buffer.from(out))]),
    count: cells.filter((c) => c !== "minecraft:air").length, size: [sx, sy, sz] };
}

function pirateShip(set) {
  for (let x = 0; x < 27; x++) for (let z = 0; z < 27; z++) set(x, 1, z, "minecraft:water");
  for (let x = 4; x < 23; x++) for (let z = 9; z < 18; z++) {
    const w = Math.abs(z - 13), len = x < 7 ? 7 - x : x > 19 ? x - 19 : 0;
    if (w + len > 4) continue;
    for (let y = 1; y <= 6 - w; y++) set(x, y, z, "minecraft:dark_oak_planks");
    set(x, 7 - w, z, w + len === 4 ? "minecraft:dark_oak_fence" : "minecraft:spruce_planks");
  }
  for (let y = 7; y < 21; y++) set(13, y, 13, "minecraft:dark_oak_log[axis=y]");
  for (let y = 10; y < 19; y++) for (let z = 9; z < 18; z++) if (Math.abs(z - 13) <= (y - 9) / 2) set(14, y, z, "minecraft:white_wool");
  for (let z = 11; z < 16; z++) set(14, 16, z, "minecraft:black_wool");
  set(20, 8, 13, "minecraft:oak_stairs[facing=east,half=bottom]");
  set(8, 8, 13, "minecraft:lantern");
}

function island(set) {
  for (let x = 0; x < 27; x++) for (let z = 0; z < 27; z++) {
    const d = Math.hypot(x - 13, z - 13);
    set(x, 1, z, d < 9 ? "minecraft:sand" : "minecraft:water");
    if (d < 6) set(x, 2, z, "minecraft:sand");
    if (d < 3) set(x, 3, z, "minecraft:grass_block");
  }
  for (let y = 4; y < 12; y++) set(13 + (y > 8 ? 1 : 0), y, 13, "minecraft:jungle_log[axis=y]");
  for (let x = 8; x < 20; x++) for (let z = 8; z < 19; z++) {
    if (Math.abs(x - 14) + Math.abs(z - 13) < 6) set(x, 12, z, "minecraft:jungle_leaves");
    if (Math.abs(x - 14) + Math.abs(z - 13) < 3) set(x, 13, z, "minecraft:jungle_leaves");
  }
  set(17, 3, 16, "minecraft:chest[facing=west]");
  set(17, 3, 15, "minecraft:gold_block");
  set(9, 3, 11, "minecraft:poppy");
}

function cottage(set) {
  for (let x = 2; x < 25; x++) for (let z = 2; z < 25; z++) set(x, 1, z, "minecraft:grass_block");
  for (let x = 7; x < 20; x++) for (let z = 8; z < 19; z++) for (let y = 2; y < 7; y++) {
    if (!(x === 7 || x === 19 || z === 8 || z === 18)) continue;
    const corner = (x === 7 || x === 19) && (z === 8 || z === 18);
    set(x, y, z, corner ? "minecraft:stripped_oak_log[axis=y]"
      : y === 4 && (x === 10 || x === 16 || z === 11 || z === 15) ? "minecraft:glass_pane" : "minecraft:white_concrete");
  }
  for (let i = 0; i < 7; i++) for (let x = 6; x < 21; x++) {
    set(x, 7 + i, 7 + i, "minecraft:dark_oak_stairs[facing=south,half=bottom]");
    set(x, 7 + i, 19 - i, "minecraft:dark_oak_stairs[facing=north,half=bottom]");
  }
  for (let x = 6; x < 21; x++) set(x, 14, 13, "minecraft:dark_oak_slab[type=bottom]");
  set(13, 2, 8, "minecraft:oak_door[facing=south,half=lower]");
  set(13, 3, 8, "minecraft:oak_door[facing=south,half=upper]");
  for (let x = 3; x < 24; x += 2) set(x, 2, 4, ["minecraft:poppy", "minecraft:dandelion", "minecraft:blue_orchid"][x % 3]);
  for (let y = 9; y < 17; y++) set(17, y, 15, "minecraft:bricks");
}

const day = 86400_000;
export const SAMPLE_BUILDS = [
  { id: "pirateship01", theme: "Pirates", owner: "Koidu", score: 168, players: 12, placement: 1, draw: pirateShip, at: 2 },
  { id: "pirateisle02", theme: "Pirates", owner: "Tingyar", score: 141, players: 12, placement: 2, draw: island, at: 5 },
  { id: "cozycottage3", theme: "Cottage", owner: "Koidu", score: 120, players: 10, placement: 3, draw: cottage, at: 1 },
].map((b) => ({ ...b, ...bbr1(27, 24, 27, b.draw), mode: "solo", playedAt: new Date(Date.now() - b.at * day).toISOString() }));

const visibility = { pirateship01: "public", pirateisle02: "public", cozycottage3: "private" };
let aiConsent = { allowed: false, changedAt: null };

function summary(b, players) {
  const owner = players.find((x) => x.name === b.owner);
  return {
    id: b.id, theme: b.theme, mode: b.mode, playedAt: b.playedAt, placement: b.placement, players: b.players, score: b.score,
    crowdScore: Math.min(1, b.score / ((b.players - 1) * 18)), size: b.size, blockCount: b.count, visibility: visibility[b.id],
    owner: { name: b.owner, uuid: owner?.uuid ?? "069a79f4-44e9-4726-a5be-fca90e38aaf5" },
  };
}

function readJson(req) {
  return new Promise((resolve) => {
    let d = "";
    req.on("data", (c) => (d += c));
    req.on("end", () => { try { resolve(JSON.parse(d || "{}")); } catch { resolve({}); } });
  });
}

/** Answers a replay route, or returns false when the route isn't one. signedIn: the preview's sample login. */
export function replayRoute(req, res, route, { json, players, signedIn, mine = "Koidu" }) {
  const pub = SAMPLE_BUILDS.filter((b) => visibility[b.id] === "public");
  let m = route.match(/^\/replays\/([A-Za-z0-9_-]{12})(\/blocks)?$/);
  if (m) {
    const b = SAMPLE_BUILDS.find((x) => x.id === m[1]);
    const own = signedIn && b?.owner === mine;
    if (!b || (visibility[b.id] === "private" && !own)) return json(res, 404, { error: "not_found" }), true;
    if (m[2]) { res.writeHead(200, { "content-type": "application/octet-stream" }); res.end(b.blocks); return true; }
    return json(res, 200, { ...summary(b, players), mine: own }), true;
  }
  if (route === "/themes") {
    const q = (new URL(req.url, "http://x").searchParams.get("q") ?? "").toLowerCase();
    const keys = [...new Set(pub.map((b) => b.theme.toLowerCase()))].filter((k) => k.includes(q));
    return json(res, 200, keys.map((k) => {
      const bs = pub.filter((b) => b.theme.toLowerCase() === k).sort((a, b) => b.score - a.score);
      return { key: k, theme: bs[0].theme, builds: bs.length, builders: new Set(bs.map((b) => b.owner)).size, topId: bs[0].id };
    })), true;
  }
  m = route.match(/^\/themes\/(.+)$/);
  if (m) {
    const key = decodeURIComponent(m[1]).trim().toLowerCase();
    const bs = pub.filter((b) => b.theme.toLowerCase() === key).sort((a, b) => b.score - a.score);
    if (!bs.length) return json(res, 404, { error: "not_found" }), true;
    return json(res, 200, { key, theme: bs[0].theme, total: bs.length, builds: bs.map((b) => summary(b, players)) }), true;
  }
  m = route.match(/^\/players\/([^/]+)\/replays$/);
  if (m) {
    const name = decodeURIComponent(m[1]).toLowerCase();
    return json(res, 200, pub.filter((b) => b.owner.toLowerCase() === name).map((b) => summary(b, players))), true;
  }
  if (route === "/me/replays") {
    return json(res, 200, signedIn ? SAMPLE_BUILDS.filter((b) => b.owner === mine).map((b) => summary(b, players)) : []), true;
  }
  m = route.match(/^\/me\/replays\/([A-Za-z0-9_-]{12})$/);
  if (m && req.method === "PUT") {
    readJson(req).then((body) => { visibility[m[1]] = body.visibility; json(res, 200, { id: m[1], visibility: body.visibility }); });
    return true;
  }
  if (route === "/me/ai-consent" && req.method === "GET") return json(res, 200, aiConsent), true;
  if (route === "/me/ai-consent" && req.method === "PUT") {
    readJson(req).then((body) => {
      if (!!body.allowed !== aiConsent.allowed) aiConsent = { allowed: !!body.allowed, changedAt: new Date().toISOString() };
      json(res, 200, aiConsent);
    });
    return true;
  }
  return false;
}
