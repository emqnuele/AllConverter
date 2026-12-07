/// <reference lib="webworker" />
// font files: TTF, OTF, WOFF and WOFF2 are the same tables in different wrappings, so most conversions keep every byte of the design

import * as Comlink from "comlink";
import type { ProgressFn, WorkerResult } from "../types";
import { OTTO, decodeWoff, encodeWoff, readSfnt, sniffFont, writeSfnt } from "./sfnt";

export type FontTarget = "ttf" | "otf" | "woff" | "woff2";

const MIME: Record<FontTarget, string> = { ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2" };

// tables tied to the CFF outlines, which the TrueType rebuild replaces
const CFF_ONLY = new Set(["CFF ", "CFF2", "VORG"]);

/**
 * CFF outlines (cubic curves) to TrueType ones (quadratic), by fonteditor-core. It writes only the tables it rebuilds,
 * and glyph ids stay in the same order, so every other table of the original (ligatures, kerning, colour, variations)
 * is carried over untouched.
 */
async function cffToTrueType(sfnt: Uint8Array): Promise<Uint8Array> {
  const [a, b] = await Promise.all([import("fonteditor-core/lib/ttf/otf2ttfobject"), import("fonteditor-core/lib/ttf/ttfwriter")]);
  // these are commonjs files compiled from es modules: the bundler hands over module.exports, whose own default is the export
  const unwrap = <T,>(m: { default: T }): T => ((m.default as { default?: T }).default ?? m.default);
  const otf2ttfobject = unwrap(a);
  const TTFWriter = unwrap(b);
  const buf = sfnt.slice().buffer;
  const ttf = otf2ttfobject(buf, {});
  const rebuilt = readSfnt(new Uint8Array(new TTFWriter({ writeZeroContoursGlyfData: true }).write(ttf)));
  const original = readSfnt(sfnt);
  const tables = new Map(rebuilt.tables);
  for (const [tag, data] of original.tables) if (!tables.has(tag) && !CFF_ONLY.has(tag)) tables.set(tag, data);
  // the original's naming, metrics and features are the designer's; the rebuilt copies are approximations
  for (const tag of ["name", "OS/2", "hhea", "hmtx"]) {
    const keep = original.tables.get(tag);
    if (keep) tables.set(tag, keep);
  }
  return writeSfnt({ flavor: 0x00010000, tables });
}

async function toSfnt(bytes: Uint8Array, progress: ProgressFn): Promise<Uint8Array> {
  const kind = sniffFont(bytes);
  if (kind === "ttf" || kind === "otf") return bytes;
  if (kind === "woff") return decodeWoff(bytes);
  if (kind === "woff2") {
    progress(0.2, "unpacking");
    const { decompress } = await import("woff2-encoder");
    return decompress(bytes);
  }
  if (kind === "collection") throw new Error("This is a font collection (.ttc); pick one font out of it first.");
  throw new Error("This doesn't look like a font file.");
}

const api = {
  async convert(file: Blob, _srcExt: string, target: FontTarget, progress: ProgressFn): Promise<WorkerResult> {
    progress(0.05, "reading");
    let sfnt = await toSfnt(new Uint8Array(await file.arrayBuffer()), progress);
    const cff = new DataView(sfnt.buffer, sfnt.byteOffset).getUint32(0) === OTTO;
    if (target === "ttf" && cff) {
      progress(0.35, "converting outlines");
      sfnt = await cffToTrueType(sfnt);
    }
    progress(0.6, "writing");
    let out: Uint8Array;
    if (target === "woff") out = encodeWoff(sfnt);
    else if (target === "woff2") {
      const { compress } = await import("woff2-encoder");
      out = await compress(sfnt);
    } else out = sfnt;
    progress(1, "done");
    return { blob: new Blob([out as BlobPart], { type: MIME[target] }) };
  },
};

export type FontWorkerApi = typeof api;
Comlink.expose(api);
