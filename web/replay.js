// Draws saved builds in the browser from their blocks: a 3D view you can orbit, and flat thumbnails.
// No textures: every block is a flat colour (no game art is shipped). Format "BBR1", the same as the mod's
// BuildReplay.java and the API's replayFormat.ts.

const AIR = "minecraft:air";

/** BBR1 bytes → { sizeX, sizeY, sizeZ, palette, cells }. Cells are x fastest, then z, then y. */
export async function decodeReplay(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 5 || String.fromCharCode(...bytes.subarray(0, 4)) !== "BBR1") throw new Error("not a replay");
  const stream = new Blob([bytes.subarray(4)]).stream().pipeThrough(new DecompressionStream("gzip"));
  const raw = new Uint8Array(await new Response(stream).arrayBuffer());
  let pos = 0;
  const varint = () => {
    let value = 0, shift = 0;
    for (;;) {
      if (pos >= raw.length) throw new Error("truncated replay");
      const b = raw[pos++];
      value |= (b & 0x7f) << shift;
      if (!(b & 0x80)) return value >>> 0;
      shift += 7;
    }
  };
  if (varint() !== 1) throw new Error("unknown replay version");
  const sizeX = varint(), sizeY = varint(), sizeZ = varint();
  const n = varint();
  const palette = [];
  const text = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const len = varint();
    palette.push(text.decode(raw.subarray(pos, pos + len)));
    pos += len;
  }
  const cells = new Uint16Array(sizeX * sizeY * sizeZ);
  for (let i = 0; i < cells.length;) {
    const id = varint(), run = varint();
    cells.fill(id, i, i + run);
    i += run;
  }
  return { sizeX, sizeY, sizeZ, palette, cells };
}

export async function loadReplay(api, id) {
  const res = await fetch(`${api}/replays/${encodeURIComponent(id)}/blocks`, { credentials: "same-origin" });
  if (!res.ok) throw new Error(res.status === 404 ? "not_found" : "load_failed");
  return decodeReplay(await res.arrayBuffer());
}

// ---- what each block looks like

const DYES = {
  white: "#e9ecec", orange: "#f07613", magenta: "#bd44b3", light_blue: "#3aafd9", yellow: "#f8c527", lime: "#70b919",
  pink: "#ed8dac", gray: "#3e4447", light_gray: "#8e8e86", cyan: "#158991", purple: "#792aac", blue: "#35399d",
  brown: "#724728", green: "#546d1b", red: "#a12722", black: "#1d1d21",
};
const TERRACOTTA = {
  white: "#d1b2a1", orange: "#a15325", magenta: "#95586c", light_blue: "#716c89", yellow: "#ba8523", lime: "#677534",
  pink: "#a14e4e", gray: "#392a23", light_gray: "#876a61", cyan: "#565b5b", purple: "#764656", blue: "#4a3b5b",
  brown: "#4d3323", green: "#4c532a", red: "#8f3d2e", black: "#251610",
};
const CONCRETE = {
  white: "#cfd5d6", orange: "#e06100", magenta: "#a9309f", light_blue: "#2389c6", yellow: "#f1af15", lime: "#5ea818",
  pink: "#d5658e", gray: "#36393d", light_gray: "#7d7d73", cyan: "#157788", purple: "#64209c", blue: "#2c2e8f",
  brown: "#603b1f", green: "#495b24", red: "#8e2020", black: "#080a0f",
};
const PLANKS = {
  oak: "#a2834f", spruce: "#725c38", birch: "#c5b77b", jungle: "#a07351", acacia: "#a85a32", dark_oak: "#42290f",
  mangrove: "#763631", cherry: "#e3b3ad", bamboo: "#c2af52", crimson: "#653147", warped: "#2b6963", pale_oak: "#e5d8d5",
};
const BARK = {
  oak: "#6d5533", spruce: "#3b2511", birch: "#d8d7d2", jungle: "#554419", acacia: "#696259", dark_oak: "#3c2e1a",
  mangrove: "#544329", cherry: "#351820", crimson: "#5c1a1e", warped: "#3a3a4d", pale_oak: "#574d4c",
};
const LEAVES = {
  oak: "#3f7d1c", spruce: "#3a5a3a", birch: "#5a7a3a", jungle: "#3c8a1a", acacia: "#4a7a1c", dark_oak: "#36661a",
  mangrove: "#4c7a1c", cherry: "#e9a6c6", azalea: "#5f7c2d", flowering_azalea: "#6f7c4d", pale_oak: "#8a9a86",
};
const NAMED = {
  stone: "#7d7d7d", smooth_stone: "#9f9f9f", cobblestone: "#7f7f7f", mossy_cobblestone: "#6e7a5f",
  stone_bricks: "#7a7979", mossy_stone_bricks: "#6e7a5f", cracked_stone_bricks: "#767574", chiseled_stone_bricks: "#777676",
  granite: "#956756", polished_granite: "#9a6a59", diorite: "#bcbcbc", polished_diorite: "#c1c1c3",
  andesite: "#888889", polished_andesite: "#848686", deepslate: "#505053", cobbled_deepslate: "#4d4d50",
  polished_deepslate: "#484849", deepslate_bricks: "#464646", deepslate_tiles: "#363637", tuff: "#6c6d66", calcite: "#dfe0dc",
  blackstone: "#2a2329", polished_blackstone: "#353039", basalt: "#515156", smooth_basalt: "#48484e",
  obsidian: "#0f0b19", crying_obsidian: "#20093b", sandstone: "#d8cb9b", cut_sandstone: "#d9cd9e", smooth_sandstone: "#e0d6aa",
  chiseled_sandstone: "#d8ca9b", red_sandstone: "#ba6521", smooth_red_sandstone: "#b5621f", sand: "#dbcfa3", red_sand: "#be6621",
  gravel: "#847f7e", dirt: "#866043", coarse_dirt: "#77553b", rooted_dirt: "#90674c", dirt_path: "#947a41", farmland: "#8f6646",
  grass_block: "#6aa53c", podzol: "#5c3f18", mycelium: "#6f6265", mud: "#3c393d", packed_mud: "#8e6b50", mud_bricks: "#89684f",
  clay: "#a0a6b3", snow: "#f9fefe", snow_block: "#f9fefe", powder_snow: "#f8fdfd", ice: "#91b7fd", packed_ice: "#8db4fa",
  blue_ice: "#74a8fd", water: "#3f76e4", lava: "#d96415", netherrack: "#6f3636", nether_bricks: "#2c1519",
  red_nether_bricks: "#450709", chiseled_nether_bricks: "#2f171c", soul_sand: "#513e32", soul_soil: "#4b3a2f",
  end_stone: "#dbde9e", end_stone_bricks: "#dadf9e", purpur_block: "#a97ea9", purpur_pillar: "#ab81ab",
  prismarine: "#63a093", prismarine_bricks: "#63ab9e", dark_prismarine: "#335b4b", sea_lantern: "#cfe0da",
  glowstone: "#f0c35a", shroomlight: "#f19b46", froglight: "#f5e8b8", ochre_froglight: "#f5e8b8",
  verdant_froglight: "#e5f4e2", pearlescent_froglight: "#f5e1ea", redstone_lamp: "#a4683c",
  quartz_block: "#ebe5de", smooth_quartz: "#ece6df", quartz_bricks: "#eae5dd", quartz_pillar: "#ebe6e0",
  chiseled_quartz_block: "#e7e2da", bricks: "#966253", copper_block: "#c06c50", cut_copper: "#bf6b51",
  exposed_copper: "#a17e68", weathered_copper: "#6c9d73", oxidized_copper: "#52a385", iron_block: "#dcdcdc",
  gold_block: "#f6d03d", diamond_block: "#62ede4", emerald_block: "#2acb57", lapis_block: "#1f43a6",
  redstone_block: "#af1804", coal_block: "#101010", netherite_block: "#423d3f", amethyst_block: "#8561bf",
  budding_amethyst: "#84609f", bookshelf: "#6b5838", chiseled_bookshelf: "#7a6440", crafting_table: "#7d5e3a",
  hay_block: "#a68b0c", pumpkin: "#c27416", carved_pumpkin: "#b8691a", jack_o_lantern: "#e09a2b", melon: "#6f9420",
  sponge: "#c3c24a", wet_sponge: "#ab9f3e", slime_block: "#77c060", honey_block: "#fab935", honeycomb_block: "#e59c20",
  bone_block: "#e0dcc8", moss_block: "#596d2d", moss_carpet: "#596d2d", sculk: "#0d1e24", dried_kelp_block: "#323b27",
  red_mushroom_block: "#c82e2d", brown_mushroom_block: "#956f51", mushroom_stem: "#cbc4b9", magma_block: "#8e3f1f",
  beacon: "#74ddd6", glass: "#d6f2f7", glass_pane: "#d6f2f7", tinted_glass: "#2c2633", iron_bars: "#8b8d8b",
  terracotta: "#985e43", white_terracotta: TERRACOTTA.white, nether_wart_block: "#73020a", warped_wart_block: "#167e86",
  target: "#e3b3a7", tnt: "#d1352a", note_block: "#593b29", jukebox: "#5f3c2a", furnace: "#6e6e6e", smoker: "#5a5047",
  blast_furnace: "#4f4e50", barrel: "#86643a", chest: "#9c6e2b", trapped_chest: "#9c6e2b", ender_chest: "#1c2a2c",
  lectern: "#a8844e", loom: "#8f7458", anvil: "#444444", cauldron: "#4a4a4c", hopper: "#3f3f3f", cobweb: "#e4e9ea",
  lantern: "#ae7f4f", soul_lantern: "#4ea2a4", torch: "#f5d37a", wall_torch: "#f5d37a", soul_torch: "#7ad2f5",
  soul_wall_torch: "#7ad2f5", redstone_torch: "#d1352a", redstone_wall_torch: "#d1352a", campfire: "#e0812c",
  bamboo_block: "#7f8f2d", stripped_bamboo_block: "#c2af52", cactus: "#5a8a2e", sugar_cane: "#94c065", kelp: "#5a8a2e",
  vine: "#3f7d1c", lily_pad: "#2d6b1f", short_grass: "#6aa53c", tall_grass: "#6aa53c", fern: "#5d9534", large_fern: "#5d9534",
  dead_bush: "#7b5a2c", poppy: "#c32a22", dandelion: "#f6e04a", blue_orchid: "#2aa8e0", allium: "#b67fd6",
  azure_bluet: "#d9dee6", red_tulip: "#c33a22", orange_tulip: "#e07c2a", white_tulip: "#e7e7e7", pink_tulip: "#e7a8c6",
  oxeye_daisy: "#ebeae0", cornflower: "#4f6fcf", lily_of_the_valley: "#efefef", wither_rose: "#2a2a1e",
  sunflower: "#f6c432", lilac: "#c89ac3", rose_bush: "#c32a22", peony: "#e5b7d9", torchflower: "#e07c2a",
  pink_petals: "#f1a7c8", sea_lantern_block: "#cfe0da", white_wool: DYES.white, light: "#ffffff", barrier: "#ff0000",
};
const PLANTS = /(_sapling|^short_grass|^tall_grass|^fern|^large_fern|^dead_bush|^poppy|^dandelion|_orchid|^allium|_bluet|_tulip|_daisy|^cornflower|lily_of_the_valley|wither_rose|^sunflower|^lilac|rose_bush|^peony|_mushroom$|^sugar_cane|^kelp|^seagrass|_roots$|_fungus$|^sweet_berry_bush|torch|^torchflower|^pitcher|^bamboo$|_coral$|_coral_fan$|^cobweb|^tripwire|^lever|_button$|^redstone_wire|^rail|_rail$|^flower_pot|^potted_|^ladder|^vine|^glow_lichen|_sign$|_banner$|_head$|_skull$|^candle|_candle$|^lantern|^soul_lantern|^chain$|^end_rod|^lightning_rod|^pointed_dripstone|^frogspawn|^hanging_roots|^spore_blossom|_petals$|^pink_petals|^campfire|^soul_campfire|^brewing_stand|^bell$|^scaffolding)/;
const TRANSLUCENT = /(glass|^ice$|^water$|^slime_block|^honey_block|_leaves$|^cobweb|^iron_bars|^barrier|^light$|^tinted_glass|^frosted_ice)/;

function hex(c) {
  const v = parseInt(c.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

function hashColor(name) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  const g = 110 + ((h >>> 0) % 60);
  return [g + 10, g, g - 10];
}

const dyeOf = (id) => Object.keys(DYES).sort((a, b) => b.length - a.length).find((d) => id.startsWith(d + "_"));
const woodOf = (id) => Object.keys(PLANKS).sort((a, b) => b.length - a.length).find((w) => id.startsWith(w + "_") || id.startsWith("stripped_" + w + "_"));

function baseColor(id) {
  if (NAMED[id]) return hex(NAMED[id]);
  const dye = dyeOf(id);
  if (dye) {
    if (id.endsWith("_terracotta") && !id.endsWith("glazed_terracotta")) return hex(TERRACOTTA[dye]);
    if (id.includes("concrete")) return hex(CONCRETE[dye]);
    return hex(DYES[dye]);
  }
  const wood = woodOf(id);
  if (wood) {
    if (id.endsWith("_leaves")) return hex(LEAVES[wood] ?? LEAVES.oak);
    if (/(_log|_wood|_stem|_hyphae)$/.test(id) && !id.startsWith("stripped_")) return hex(BARK[wood]);
    return hex(PLANKS[wood]);
  }
  if (id.endsWith("_leaves")) return hex(LEAVES[id.replace(/_leaves$/, "")] ?? LEAVES.oak);
  // stairs, slabs and walls take their block's colour: "stone_brick_stairs" → stone_bricks
  const base = id.replace(/_(stairs|slab|wall|fence_gate|fence|pressure_plate|button|door|trapdoor|pane|carpet)$/, "");
  if (base !== id) {
    for (const guess of [base, base + "s", base + "_block", base.replace(/_brick$/, "_bricks"), base.replace(/_tile$/, "_tiles")]) {
      if (NAMED[guess]) return hex(NAMED[guess]);
    }
  }
  if (id.includes("copper")) return hex(NAMED.copper_block);
  if (id.includes("quartz")) return hex(NAMED.quartz_block);
  if (id.includes("prismarine")) return hex(NAMED.prismarine);
  if (id.includes("blackstone")) return hex(NAMED.blackstone);
  if (id.includes("deepslate")) return hex(NAMED.deepslate);
  if (id.includes("sandstone")) return hex(id.startsWith("red_") ? NAMED.red_sandstone : NAMED.sandstone);
  if (id.includes("brick")) return hex(NAMED.bricks);
  if (id.includes("stone")) return hex(NAMED.stone);
  if (id.includes("coral")) return hex("#c85a7a");
  return hashColor(id);
}

/** "minecraft:oak_stairs[facing=east,half=bottom]" → { id: "oak_stairs", props: { facing: "east", half: "bottom" } } */
export function parseState(name) {
  const m = /^(?:[a-z0-9_.-]+:)?([a-z0-9_./-]+)(?:\[(.*)\])?$/.exec(name) ?? [null, name, ""];
  const props = {};
  for (const kv of (m[2] ?? "").split(",")) {
    const i = kv.indexOf("=");
    if (i > 0) props[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return { id: m[1], props };
}

/**
 * How one palette entry is drawn: its colour, whether it's see-through, whether it's a full cube (which hides
 * the faces next to it), and the boxes it's made of, in sixteenths of a block.
 */
export function blockLook(name) {
  const { id, props } = parseState(name);
  if (name === AIR || id === "air" || id === "cave_air" || id === "void_air" || id === "structure_void") return null;
  const rgb = baseColor(id);
  const translucent = TRANSLUCENT.test(id);
  const alpha = id === "water" ? 0.6 : /glass|ice/.test(id) ? 0.45 : translucent ? 0.8 : 1;
  const full = [[0, 0, 0, 16, 16, 16]];
  let boxes = full;
  if (id.endsWith("_slab")) {
    boxes = props.type === "double" ? full : props.type === "top" ? [[0, 8, 0, 16, 16, 16]] : [[0, 0, 0, 16, 8, 16]];
  } else if (id.endsWith("_stairs")) {
    const top = props.half === "top";
    const step = { north: [0, 0, 16, 8], south: [0, 8, 16, 16], east: [8, 0, 16, 16], west: [0, 0, 8, 16] }[props.facing] ?? [0, 0, 16, 8];
    boxes = [top ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16],
      top ? [step[0], 0, step[1], step[2], 8, step[3]] : [step[0], 8, step[1], step[2], 16, step[3]]];
  } else if (id.endsWith("_carpet") || id === "moss_carpet" || id.endsWith("pressure_plate") || id === "lily_pad" || id === "pink_petals") {
    boxes = [[0, 0, 0, 16, 1, 16]];
  } else if (id === "snow") {
    boxes = [[0, 0, 0, 16, Math.min(16, 2 * Number(props.layers ?? 1)), 16]];
  } else if (id.endsWith("_trapdoor")) {
    boxes = props.open === "true" ? edgePlate(props.facing, 3) : props.half === "top" ? [[0, 13, 0, 16, 16, 16]] : [[0, 0, 0, 16, 3, 16]];
  } else if (id.endsWith("_door")) {
    boxes = edgePlate(props.facing, 3);
  } else if (id.endsWith("_pane") || id === "iron_bars") {
    boxes = [[7, 0, 0, 9, 16, 16], [0, 0, 7, 16, 16, 9]];
  } else if (id.endsWith("_fence") || id.endsWith("_wall") || id.endsWith("_fence_gate")) {
    boxes = [[5, 0, 5, 11, 16, 11]];
  } else if (id === "farmland" || id === "dirt_path") {
    boxes = [[0, 0, 0, 16, 15, 16]];
  } else if (id === "water" || id === "lava") {
    boxes = [[0, 0, 0, 16, 14, 16]];
  } else if (id.endsWith("_bed")) {
    boxes = [[0, 0, 0, 16, 9, 16]];
  } else if (PLANTS.test(id)) {
    boxes = [[5, 0, 5, 11, 11, 11]];
  }
  const cube = boxes === full && !translucent;
  return { id, rgb, alpha, translucent, cube, boxes };
}

/** Plates for doors and open trapdoors, on the side the facing points away from. */
function edgePlate(facing, t) {
  if (facing === "north") return [[0, 0, 16 - t, 16, 16, 16]];
  if (facing === "south") return [[0, 0, 0, 16, 16, t]];
  if (facing === "west") return [[16 - t, 0, 0, 16, 16, 16]];
  return [[0, 0, 0, t, 16, 16]];
}

function looks(replay) {
  return replay.palette.map(blockLook);
}

/** A small per-block shade so big flat walls still read as blocks. */
function jitter(x, y, z) {
  let h = Math.imul(x * 73856093 ^ y * 19349663 ^ z * 83492791, 2654435761) >>> 0;
  return 0.94 + (h % 1000) / 1000 * 0.1;
}

// ---- mesh

const FACES = [
  // dir, shade, 4 corners (unit cube) in counter-clockwise order seen from outside
  { d: [0, 1, 0], s: 1.0, c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { d: [0, -1, 0], s: 0.5, c: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { d: [1, 0, 0], s: 0.8, c: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { d: [-1, 0, 0], s: 0.7, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { d: [0, 0, 1], s: 0.88, c: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { d: [0, 0, -1], s: 0.62, c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

/** Vertex and index arrays for the build up to (and including) layer maxY, opaque and see-through apart. */
export function buildMesh(replay, maxY = replay.sizeY - 1) {
  const { sizeX: sx, sizeY: sy, sizeZ: sz, cells } = replay;
  const look = looks(replay);
  const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= sx || y > maxY || z >= sz ? null : look[cells[(y * sz + z) * sx + x]]);
  const out = { solid: { pos: [], col: [], idx: [] }, glass: { pos: [], col: [], idx: [] } };
  for (let y = 0; y <= Math.min(maxY, sy - 1); y++) {
    for (let z = 0; z < sz; z++) {
      for (let x = 0; x < sx; x++) {
        const b = look[cells[(y * sz + z) * sx + x]];
        if (!b) continue;
        const target = b.translucent ? out.glass : out.solid;
        const j = jitter(x, y, z);
        for (const box of b.boxes) {
          const [x0, y0, z0, x1, y1, z1] = box.map((v) => v / 16);
          for (const f of FACES) {
            const touches = (f.d[0] === 1 && x1 === 1) || (f.d[0] === -1 && x0 === 0) || (f.d[1] === 1 && y1 === 1)
              || (f.d[1] === -1 && y0 === 0) || (f.d[2] === 1 && z1 === 1) || (f.d[2] === -1 && z0 === 0);
            if (touches) {
              const n = at(x + f.d[0], y + f.d[1], z + f.d[2]);
              if (n && (n.cube || (b.translucent && n.id === b.id))) continue;
            }
            const base = target.pos.length / 3;
            for (const c of f.c) {
              target.pos.push(x + (c[0] ? x1 : x0), y + (c[1] ? y1 : y0), z + (c[2] ? z1 : z0));
              const k = f.s * j / 255;
              target.col.push(b.rgb[0] * k, b.rgb[1] * k, b.rgb[2] * k, b.alpha);
            }
            target.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          }
        }
      }
    }
  }
  return out;
}

// ---- 3D view (WebGL, no libraries)

const VS = `attribute vec3 p; attribute vec4 c; uniform mat4 m; varying vec4 v;
void main() { v = c; gl_Position = m * vec4(p, 1.0); }`;
const FS = `precision mediump float; varying vec4 v; void main() { gl_FragColor = v; }`;

function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}

function lookAt(eye, at) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const zA = norm(sub(eye, at)), xA = norm(cross([0, 1, 0], zA)), yA = cross(zA, xA);
  return [xA[0], yA[0], zA[0], 0, xA[1], yA[1], zA[1], 0, xA[2], yA[2], zA[2], 0, -dot(xA, eye), -dot(yA, eye), -dot(zA, eye), 1];
}

function multiply(a, b) {
  const o = new Array(16).fill(0);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k];
  return o;
}

/**
 * An orbitable view of a build in a canvas. Drag to turn, scroll or pinch to zoom. Returns controls
 * ({ setLayer, reset, destroy }), or null when the browser has no WebGL.
 */
export function mountViewer(canvas, replay) {
  const gl = canvas.getContext("webgl", { antialias: true, preserveDrawingBuffer: true });
  if (!gl || !gl.getExtension("OES_element_index_uint")) return null;
  const compile = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  const aP = gl.getAttribLocation(prog, "p"), aC = gl.getAttribLocation(prog, "c"), uM = gl.getUniformLocation(prog, "m");

  const parts = { solid: makePart(), glass: makePart() };
  function makePart() { return { pos: gl.createBuffer(), col: gl.createBuffer(), idx: gl.createBuffer(), count: 0 }; }
  function upload(maxY) {
    const mesh = buildMesh(replay, maxY);
    for (const key of ["solid", "glass"]) {
      const p = parts[key], m = mesh[key];
      gl.bindBuffer(gl.ARRAY_BUFFER, p.pos); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.pos), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, p.col); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.col), gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.idx), gl.STATIC_DRAW);
      p.count = m.idx.length;
    }
  }
  upload(replay.sizeY - 1);

  const center = [replay.sizeX / 2, Math.min(replay.sizeY, 20) / 2.5, replay.sizeZ / 2];
  const span = Math.max(replay.sizeX, replay.sizeZ, replay.sizeY);
  const home = { yaw: Math.PI / 4 + 0.35, pitch: 0.55, dist: span * 1.55 };
  let { yaw, pitch, dist } = home;
  let spinning = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = 0, alive = true, last = performance.now();

  function draw(now) {
    if (!alive) return;
    if (!canvas.isConnected) { alive = false; return; }   // the page changed: stop drawing
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (spinning) yaw += dt * 0.25;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    gl.clearColor(0.09, 0.09, 0.1, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    const eye = [center[0] + dist * Math.cos(pitch) * Math.cos(yaw), center[1] + dist * Math.sin(pitch),
      center[2] + dist * Math.cos(pitch) * Math.sin(yaw)];
    const mvp = multiply(perspective(0.8, w / Math.max(1, h), 0.5, span * 8), lookAt(eye, center));
    gl.useProgram(prog);
    gl.uniformMatrix4fv(uM, false, new Float32Array(mvp));
    for (const key of ["solid", "glass"]) {
      const p = parts[key];
      if (!p.count) continue;
      if (key === "glass") { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.disable(gl.CULL_FACE); }
      gl.bindBuffer(gl.ARRAY_BUFFER, p.pos); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, p.col); gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.idx);
      gl.drawElements(gl.TRIANGLES, p.count, gl.UNSIGNED_INT, 0);
      if (key === "glass") { gl.disable(gl.BLEND); gl.depthMask(true); }
    }
    frame = requestAnimationFrame(draw);
  }
  frame = requestAnimationFrame(draw);

  // drag to turn, wheel or pinch to zoom
  const pointers = new Map();
  let pinch = 0;
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", (e) => { spinning = false; pointers.set(e.pointerId, [e.clientX, e.clientY]); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener("pointerup", (e) => { pointers.delete(e.pointerId); pinch = 0; });
  canvas.addEventListener("pointercancel", (e) => { pointers.delete(e.pointerId); pinch = 0; });
  canvas.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    pointers.set(e.pointerId, [e.clientX, e.clientY]);
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) dist = clampDist(dist * pinch / d);
      pinch = d;
      return;
    }
    yaw += (e.clientX - prev[0]) * 0.01;
    pitch = Math.max(-0.2, Math.min(1.5, pitch + (e.clientY - prev[1]) * 0.01));
  });
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); spinning = false; dist = clampDist(dist * Math.exp(e.deltaY * 0.001)); }, { passive: false });
  canvas.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key];
    if (step) { e.preventDefault(); spinning = false; yaw += step[0]; pitch = Math.max(-0.2, Math.min(1.5, pitch + step[1])); }
    if (e.key === "+" || e.key === "=") dist = clampDist(dist * 0.9);
    if (e.key === "-") dist = clampDist(dist * 1.1);
  });
  function clampDist(d) { return Math.max(span * 0.4, Math.min(span * 4, d)); }

  return {
    setLayer(maxY) { upload(maxY); },
    reset() { ({ yaw, pitch, dist } = home); },
    spin(on) { spinning = on; },
    snapshot() { return canvas.toDataURL("image/png"); },
    destroy() { alive = false; cancelAnimationFrame(frame); },
  };
}

// ---- flat thumbnails (canvas 2D, isometric), for lists of many builds

/** Draws an isometric picture of the build that fills the canvas. Works without WebGL. */
export function drawThumbnail(canvas, replay) {
  const ctx = canvas.getContext("2d");
  const { sizeX: sx, sizeY: sy, sizeZ: sz, cells } = replay;
  const look = looks(replay);
  const at = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= sx || y >= sy || z >= sz ? null : look[cells[(y * sz + z) * sx + x]]);
  // the picture's size in tiles: width (sx + sz), height (sx + sz) / 2 + sy
  const W = canvas.width, H = canvas.height;
  const a = Math.min(W / (sx + sz), H / ((sx + sz) / 2 + sy)) * 0.98;
  const ox = W / 2 + (sz - sx) * a / 2, oy = (H - ((sx + sz) / 2 + sy) * a) / 2 + sy * a;
  ctx.fillStyle = "#17171a";
  ctx.fillRect(0, 0, W, H);
  const P = (x, y, z) => [ox + (x - z) * a, oy + (x + z) * a / 2 - y * a];
  const shade = (rgb, k, alpha) => `rgba(${rgb.map((v) => Math.round(v * k)).join(",")},${alpha})`;
  const quad = (pts, fill) => {
    ctx.beginPath();
    ctx.moveTo(...pts[0]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // seen from +x +z above, so draw from the far corner outwards
  for (let s = 0; s <= sx + sy + sz; s++) {
    for (let y = 0; y < sy; y++) {
      for (let x = Math.max(0, s - y - (sz - 1)); x <= Math.min(sx - 1, s - y); x++) {
        const z = s - y - x;
        if (z < 0 || z >= sz) continue;
        const b = at(x, y, z);
        if (!b) continue;
        const h = Math.max(...b.boxes.map((box) => box[4])) / 16;
        const j = jitter(x, y, z);
        const over = at(x, y + 1, z), right = at(x + 1, y, z), front = at(x, y, z + 1);
        if (!(over && over.cube) || h < 1) {
          quad([P(x, y + h, z), P(x + 1, y + h, z), P(x + 1, y + h, z + 1), P(x, y + h, z + 1)], shade(b.rgb, j, b.alpha));
        }
        if (!(right && right.cube)) {
          quad([P(x + 1, y, z), P(x + 1, y + h, z), P(x + 1, y + h, z + 1), P(x + 1, y, z + 1)], shade(b.rgb, 0.8 * j, b.alpha));
        }
        if (!(front && front.cube)) {
          quad([P(x, y, z + 1), P(x + 1, y, z + 1), P(x + 1, y + h, z + 1), P(x, y + h, z + 1)], shade(b.rgb, 0.64 * j, b.alpha));
        }
      }
    }
  }
}
