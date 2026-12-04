/**
 * Download options: adds betterbattle-download.json to a copy of the official mod jar, so the mod starts
 * with the player's choices (Config.applyDownloadDefaults). Every other byte of the jar is kept as it is:
 * the new file is appended as an uncompressed entry and the zip's central directory is rewritten after it.
 * No npm packages. Plain zips only (no zip64), which every mod jar is at this size.
 */
import crypto from "node:crypto";

export const DOWNLOAD_DEFAULTS_ENTRY = "betterbattle-download.json";

export interface DownloadOptions {
  online: boolean;
}

/** Reads ?online=0 from the download link. Returns null for a normal download. */
export function downloadOptions(query: Record<string, unknown>): DownloadOptions | null {
  const online = query.online;
  if (online === undefined) return null;
  if (online === "0") return { online: false };
  if (online === "1") return null;
  return null;
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function findEndOfCentralDirectory(zip: Buffer): number {
  // The record is 22 bytes plus a comment of up to 65535 bytes.
  const stop = Math.max(0, zip.length - 22 - 0xffff);
  for (let i = zip.length - 22; i >= stop; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new Error("not a zip file");
}

/** DOS date and time for "now", as zip headers store them. */
function dosTime(date = new Date()): { time: number; day: number } {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((Math.max(1980, date.getFullYear()) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

export function addEntry(zip: Buffer, name: string, content: Buffer): Buffer {
  const eocd = findEndOfCentralDirectory(zip);
  const entries = zip.readUInt16LE(eocd + 10);
  const cdSize = zip.readUInt32LE(eocd + 12);
  const cdOffset = zip.readUInt32LE(eocd + 16);
  const commentLength = zip.readUInt16LE(eocd + 20);
  if (entries === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff) throw new Error("zip64 is not supported");
  if (zip.readUInt16LE(eocd + 4) !== 0 || zip.readUInt16LE(eocd + 8) !== entries) throw new Error("split zips are not supported");
  if (cdOffset + cdSize > eocd) throw new Error("broken zip");

  const fileName = Buffer.from(name, "utf8");
  const crc = crc32(content);
  const { time, day } = dosTime();

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);          // version needed
  local.writeUInt16LE(0x0800, 6);      // UTF-8 names
  local.writeUInt16LE(0, 8);           // stored
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(day, 12);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(content.length, 18);
  local.writeUInt32LE(content.length, 22);
  local.writeUInt16LE(fileName.length, 26);
  local.writeUInt16LE(0, 28);

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(20, 4);        // made by
  central.writeUInt16LE(20, 6);        // needed
  central.writeUInt16LE(0x0800, 8);
  central.writeUInt16LE(0, 10);
  central.writeUInt16LE(time, 12);
  central.writeUInt16LE(day, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(content.length, 20);
  central.writeUInt32LE(content.length, 24);
  central.writeUInt16LE(fileName.length, 28);
  central.writeUInt16LE(0, 30);        // extra
  central.writeUInt16LE(0, 32);        // comment
  central.writeUInt16LE(0, 34);        // disk
  central.writeUInt16LE(0, 36);        // internal attributes
  central.writeUInt32LE(0, 38);        // external attributes
  central.writeUInt32LE(cdOffset, 42); // the new entry goes where the old central directory started

  const newEntry = Buffer.concat([local, fileName, content]);
  const newCdOffset = cdOffset + newEntry.length;
  const newCdSize = cdSize + central.length + fileName.length;
  if (entries + 1 > 0xfffe || newCdOffset + newCdSize > 0xfffffffe) throw new Error("zip too large");

  const end = Buffer.from(zip.subarray(eocd, eocd + 22 + commentLength));
  end.writeUInt16LE(entries + 1, 8);
  end.writeUInt16LE(entries + 1, 10);
  end.writeUInt32LE(newCdSize, 12);
  end.writeUInt32LE(newCdOffset, 16);

  return Buffer.concat([
    zip.subarray(0, cdOffset),
    newEntry,
    zip.subarray(cdOffset, cdOffset + cdSize),
    central, fileName,
    end,
  ]);
}

/** A copy of the jar with the player's options inside, its file name and checksum. */
export function customisedJar(jar: { body: Buffer; file: string }, options: DownloadOptions) {
  const json = Buffer.from(JSON.stringify({ online: options.online }) + "\n", "utf8");
  const body = addEntry(jar.body, DOWNLOAD_DEFAULTS_ENTRY, json);
  const file = options.online ? jar.file : jar.file.replace(/\.jar$/i, "") + "-offline.jar";
  return { body, file, sha256: crypto.createHash("sha256").update(body).digest("hex") };
}
