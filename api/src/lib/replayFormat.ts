// The "BBR1" build replay format the mod writes (mod/core/.../replay/BuildReplay.java). The server checks
// every upload by reading it in full: the bytes are later handed to browsers, so they must be what they claim.
//
//   "BBR1" | gzip( varint version=1, varint sizeX, sizeY, sizeZ, varint paletteCount,
//                  paletteCount x (varint len, utf-8 block state), runs of (varint paletteIndex, varint length) )
// Cells are x fastest, then z, then y. Palette entry 0 is air.
import zlib from "node:zlib";

export const MAX_SIDE = 64;
export const MAX_PALETTE = 4096;
export const MAX_COMPRESSED = 512 * 1024;
const MAX_UNZIPPED = 4 * 1024 * 1024;
const AIR = "minecraft:air";
const STATE = /^[a-z0-9_.-]+:[a-z0-9_./-]+(\[[a-z0-9_]+=[a-z0-9_]+(,[a-z0-9_]+=[a-z0-9_]+)*\])?$/;

export interface Replay {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
  palette: string[];
  cells: Uint16Array;
  /** Cells that aren't air. */
  blockCount: number;
}

export class ReplayFormatError extends Error {}

export function decodeReplay(data: Buffer): Replay {
  if (data.length < 5 || data.subarray(0, 4).toString("latin1") !== "BBR1") throw new ReplayFormatError("not_a_replay");
  if (data.length > MAX_COMPRESSED) throw new ReplayFormatError("too_large");
  let raw: Buffer;
  try {
    raw = zlib.gunzipSync(data.subarray(4), { maxOutputLength: MAX_UNZIPPED });
  } catch {
    throw new ReplayFormatError("bad_gzip");
  }
  let pos = 0;
  const varint = () => {
    let value = 0, shift = 0;
    for (;;) {
      if (pos >= raw.length) throw new ReplayFormatError("truncated");
      const b = raw[pos++];
      value |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return value >>> 0;
      shift += 7;
      if (shift > 28) throw new ReplayFormatError("bad_varint");
    }
  };
  if (varint() !== 1) throw new ReplayFormatError("bad_version");
  const sizeX = varint(), sizeY = varint(), sizeZ = varint();
  for (const s of [sizeX, sizeY, sizeZ]) if (s < 1 || s > MAX_SIDE) throw new ReplayFormatError("bad_size");
  const n = varint();
  if (n < 1 || n > MAX_PALETTE) throw new ReplayFormatError("bad_palette");
  const palette: string[] = [];
  for (let i = 0; i < n; i++) {
    const len = varint();
    if (len > 256 || pos + len > raw.length) throw new ReplayFormatError("bad_palette");
    const name = raw.subarray(pos, pos + len).toString("utf8");
    pos += len;
    if (!STATE.test(name)) throw new ReplayFormatError("bad_block_name");
    palette.push(name);
  }
  if (palette[0] !== AIR) throw new ReplayFormatError("bad_palette");
  const total = sizeX * sizeY * sizeZ;
  const cells = new Uint16Array(total);
  let i = 0, blockCount = 0;
  while (i < total) {
    const id = varint(), run = varint();
    if (id >= n || run < 1 || i + run > total) throw new ReplayFormatError("bad_run");
    cells.fill(id, i, i + run);
    if (id !== 0) blockCount += run;
    i += run;
  }
  if (pos !== raw.length) throw new ReplayFormatError("trailing_bytes");
  return { sizeX, sizeY, sizeZ, palette, cells, blockCount };
}

/** Writes BBR1. The mod has its own writer; this one is for tests and tools. */
export function encodeReplay(sizeX: number, sizeY: number, sizeZ: number, cells: string[]): Buffer {
  const palette = [AIR];
  const index = new Map([[AIR, 0]]);
  const ids = cells.map((c) => {
    let id = index.get(c);
    if (id === undefined) { id = palette.length; palette.push(c); index.set(c, id); }
    return id;
  });
  const out: number[] = [];
  const varint = (v: number) => { while (v > 0x7f) { out.push((v & 0x7f) | 0x80); v >>>= 7; } out.push(v); };
  varint(1); varint(sizeX); varint(sizeY); varint(sizeZ); varint(palette.length);
  for (const p of palette) { const b = Buffer.from(p, "utf8"); varint(b.length); out.push(...b); }
  for (let i = 0; i < ids.length;) {
    let run = 1;
    while (i + run < ids.length && ids[i + run] === ids[i]) run++;
    varint(ids[i]); varint(run);
    i += run;
  }
  return Buffer.concat([Buffer.from("BBR1", "latin1"), zlib.gzipSync(Buffer.from(out))]);
}

/** A theme as one key: "  Pirate Ship " and "pirate ship" are the same theme. Same as the theme_key column. */
export function themeKey(theme: string) {
  return theme.trim().toLowerCase();
}
