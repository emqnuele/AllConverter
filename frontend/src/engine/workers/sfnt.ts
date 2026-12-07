// TrueType and OpenType files are a directory of tagged tables; WOFF is the same tables, each zlib compressed

import { unzlibSync, zlibSync } from "fflate";

export interface Sfnt {
  /** 0x00010000 for TrueType outlines, "OTTO" for CFF */
  flavor: number;
  tables: Map<string, Uint8Array>;
}

export const OTTO = 0x4f54544f;
const WOFF = 0x774f4646;
const WOFF2 = 0x774f4632;
const TRUE = 0x74727565;

export type FontKind = "ttf" | "otf" | "woff" | "woff2" | "collection" | null;

export function sniffFont(bytes: Uint8Array): FontKind {
  if (bytes.length < 12) return null;
  const sig = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0);
  if (sig === WOFF) return "woff";
  if (sig === WOFF2) return "woff2";
  if (sig === OTTO) return "otf";
  if (sig === 0x00010000 || sig === TRUE) return "ttf";
  if (sig === 0x74746366) return "collection";
  return null;
}

const tagOf = (v: DataView, at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

export function readSfnt(bytes: Uint8Array): Sfnt {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const flavor = v.getUint32(0);
  const n = v.getUint16(4);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < n; i++) {
    const at = 12 + i * 16;
    const offset = v.getUint32(at + 8);
    const length = v.getUint32(at + 12);
    if (offset + length > bytes.byteLength) throw new Error("This font file is damaged.");
    tables.set(tagOf(v, at), bytes.subarray(offset, offset + length));
  }
  return { flavor, tables };
}

const pad4 = (n: number) => (n + 3) & ~3;

function checksum(data: Uint8Array): number {
  let sum = 0;
  const full = data.byteLength & ~3;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i < full; i += 4) sum = (sum + v.getUint32(i)) >>> 0;
  if (full < data.byteLength) {
    let last = 0;
    for (let i = full; i < full + 4; i++) last = (last << 8) | (i < data.byteLength ? data[i]! : 0);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum;
}

/** Writes the tables back as a font file, sorted by tag, with checksums and head's checkSumAdjustment fixed. */
export function writeSfnt(font: Sfnt): Uint8Array {
  const tags = [...font.tables.keys()].sort();
  const n = tags.length;
  let size = 12 + 16 * n;
  for (const t of tags) size += pad4(font.tables.get(t)!.byteLength);
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  let pow = 1;
  let log = 0;
  while (pow * 2 <= n) {
    pow *= 2;
    log++;
  }
  v.setUint32(0, font.flavor);
  v.setUint16(4, n);
  v.setUint16(6, pow * 16);
  v.setUint16(8, log);
  v.setUint16(10, n * 16 - pow * 16);
  let offset = 12 + 16 * n;
  let headAt = -1;
  tags.forEach((tag, i) => {
    let data = font.tables.get(tag)!;
    if (tag === "head" && data.byteLength >= 12) {
      // the adjustment is computed over the whole file with this field at zero
      data = data.slice();
      new DataView(data.buffer).setUint32(8, 0);
      headAt = offset;
    }
    const rec = 12 + i * 16;
    for (let k = 0; k < 4; k++) v.setUint8(rec + k, tag.charCodeAt(k));
    v.setUint32(rec + 4, checksum(data));
    v.setUint32(rec + 8, offset);
    v.setUint32(rec + 12, data.byteLength);
    out.set(data, offset);
    offset += pad4(data.byteLength);
  });
  if (headAt >= 0) v.setUint32(headAt + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

/** WOFF 1.0: each table compressed on its own, kept raw where zlib would not make it smaller. */
export function encodeWoff(sfnt: Uint8Array): Uint8Array {
  const font = readSfnt(sfnt);
  const tags = [...font.tables.keys()].sort();
  const parts = tags.map((tag) => {
    const orig = font.tables.get(tag)!;
    const packed = zlibSync(orig, { level: 9 });
    return { tag, orig, data: packed.byteLength < orig.byteLength ? packed : orig };
  });
  const headerSize = 44 + 20 * parts.length;
  const total = headerSize + parts.reduce((n, p) => n + pad4(p.data.byteLength), 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, WOFF);
  v.setUint32(4, font.flavor);
  v.setUint32(8, total);
  v.setUint16(12, parts.length);
  v.setUint32(16, 12 + 16 * parts.length + parts.reduce((n, p) => n + pad4(p.orig.byteLength), 0));
  v.setUint16(20, 1);
  let offset = headerSize;
  parts.forEach((p, i) => {
    const rec = 44 + i * 20;
    for (let k = 0; k < 4; k++) v.setUint8(rec + k, p.tag.charCodeAt(k));
    v.setUint32(rec + 4, offset);
    v.setUint32(rec + 8, p.data.byteLength);
    v.setUint32(rec + 12, p.orig.byteLength);
    v.setUint32(rec + 16, checksum(p.orig));
    out.set(p.data, offset);
    offset += pad4(p.data.byteLength);
  });
  return out;
}

export function decodeWoff(woff: Uint8Array): Uint8Array {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  const flavor = v.getUint32(4);
  const n = v.getUint16(12);
  const tables = new Map<string, Uint8Array>();
  for (let i = 0; i < n; i++) {
    const rec = 44 + i * 20;
    const offset = v.getUint32(rec + 4);
    const comp = v.getUint32(rec + 8);
    const orig = v.getUint32(rec + 12);
    const data = woff.subarray(offset, offset + comp);
    tables.set(tagOf(v, rec), comp < orig ? unzlibSync(data) : data);
  }
  return writeSfnt({ flavor, tables });
}
