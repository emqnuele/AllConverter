/// <reference lib="webworker" />
// archives in and out with libarchive compiled to wasm: ZIP, RAR 4 and 5, 7z, TAR with any compression, ISO, CAB and more

import * as Comlink from "comlink";
import type { ProgressFn, WorkerResult } from "../types";
import { ArchiveReader } from "libarchive.js/src/webworker/archive-reader.js";
import { getWasmModule } from "libarchive.js/src/webworker/wasm-module.js";

export interface ArchiveEntry {
  path: string;
  size: number;
  /** milliseconds since 1970, when the archive keeps it */
  modified: number | null;
  dir: boolean;
}

export type ArchiveTarget = "zip" | "tar" | "tgz";

export const ARCHIVE_MIME: Record<ArchiveTarget, string> = {
  zip: "application/zip",
  tar: "application/x-tar",
  tgz: "application/gzip",
};

// a file of a few gigabytes does not fit in a 32 bit wasm heap alongside its copy
const MAX_BYTES = 1_800_000_000;

type Module = Parameters<Parameters<typeof getWasmModule>[0]>[0];
let module: Promise<Module> | null = null;
const wasm = () => (module ??= new Promise<Module>((resolve) => getWasmModule(resolve)));

class WrongPassword extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WrongPassword";
  }
}

/** libarchive's messages are technical; these are the ones people meet. */
function explain(e: unknown): Error {
  const msg = String((e as Error)?.message ?? e);
  if (/passphrase|decrypt|encrypt/i.test(msg)) return new WrongPassword("This archive is protected with a password. Enter it and try again.");
  if (/unrecognized archive format/i.test(msg)) return new Error("This file isn't an archive libarchive can read.");
  if (/truncated|premature|damaged|corrupt/i.test(msg)) return new Error("This archive is damaged or incomplete.");
  return new Error(msg || "The archive couldn't be read.");
}

/** Every entry's name and size, skipping the data. */
async function walk(file: Blob, password: string | null, onEntry: (entry: ArchiveEntry) => void) {
  if (file.size > MAX_BYTES) throw new Error("This archive is too large to open in the browser.");
  const reader = new ArchiveReader(await wasm());
  await reader.open(file);
  if (password) reader.setPassphrase(password);
  try {
    for (const e of reader.entries(true, null)) {
      if (e.type !== "FILE" && e.type !== "DIR") continue;
      onEntry({ path: e.path, size: e.size, modified: null, dir: e.type === "DIR" });
    }
  } catch (e) {
    throw explain(e);
  } finally {
    try {
      reader.close();
    } catch {
      // closing a reader that failed to open throws; there is nothing left to free
    }
  }
}

async function readWanted(file: Blob, password: string | null, wanted: Set<string> | null, progress: ProgressFn, total: number) {
  const files: { path: string; data: Uint8Array; modified: number | null }[] = [];
  let got = 0;
  // libarchive skips entries cheaply only when asked to skip all of them, so extraction reads each in turn
  const reader = new ArchiveReader(await wasm());
  await reader.open(file);
  if (password) reader.setPassphrase(password);
  try {
    for (const e of reader.entries(false, null)) {
      if (e.type !== "FILE") continue;
      got += e.size;
      if (wanted && !wanted.has(e.path)) continue;
      files.push({ path: e.path, data: e.fileData!, modified: null });
      progress(Math.min(0.9, 0.05 + (got / Math.max(1, total)) * 0.85), "extracting");
    }
  } catch (e) {
    throw explain(e);
  } finally {
    try {
      reader.close();
    } catch {
      // see walk
    }
  }
  return files;
}

const enc = new TextEncoder();

/** A ustar header block; names past 100 bytes get a GNU long-name block first, which every tar reads. */
function tarHeader(name: string, size: number, mtime: number, type: "0" | "L" | "5"): Uint8Array {
  const h = new Uint8Array(512);
  const put = (text: string, at: number, len: number) => h.set(enc.encode(text).subarray(0, len), at);
  const oct = (n: number, at: number, len: number) => put(n.toString(8).padStart(len - 1, "0") + "\0", at, len);
  put(name, 0, 100);
  oct(type === "5" ? 0o755 : 0o644, 100, 8);
  oct(0, 108, 8);
  oct(0, 116, 8);
  oct(size, 124, 12);
  oct(Math.floor(mtime / 1000), 136, 12);
  h.fill(32, 148, 156);
  put(type, 156, 1);
  put("ustar\u000000", 257, 8);
  let sum = 0;
  for (const b of h) sum += b;
  put(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}

function tar(files: { path: string; data: Uint8Array; modified: number | null }[]): Uint8Array {
  const parts: Uint8Array[] = [];
  const pad = (n: number) => new Uint8Array((512 - (n % 512)) % 512);
  const now = Date.now();
  for (const f of files) {
    const name = enc.encode(f.path);
    if (name.length > 100) {
      parts.push(tarHeader("././@LongLink", name.length + 1, 0, "L"), name, new Uint8Array(1), pad(name.length + 1));
    }
    parts.push(tarHeader(f.path, f.data.length, f.modified ?? now, "0"), f.data, pad(f.data.length));
  }
  parts.push(new Uint8Array(1024));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Packs files with fflate (zip, gzip) and a small tar writer: libarchive.js's writer sizes its output buffer too small and returns broken zips. */
async function write(files: { path: string; data: Blob | Uint8Array; modified?: number | null }[], target: ArchiveTarget, progress: ProgressFn): Promise<Blob> {
  const total = files.reduce((n, f) => n + (f.data instanceof Blob ? f.data.size : f.data.byteLength), 0);
  if (total > MAX_BYTES / 2) throw new Error("These files are too large to pack in the browser.");
  progress(0.92, "packing");
  const { zipSync, gzipSync } = await import("fflate");
  const loaded = await Promise.all(
    files.map(async (f) => ({ path: f.path.replace(/^\/+/, ""), data: f.data instanceof Blob ? new Uint8Array(await f.data.arrayBuffer()) : f.data, modified: f.modified ?? null })),
  );
  let out: Uint8Array;
  if (target === "zip") {
    const tree: Record<string, [Uint8Array, { level: 0 | 6; mtime?: Date }]> = {};
    for (const f of loaded) {
      // already compressed media gains nothing from deflate, so it is stored and packing stays fast
      const stored = /\.(jpe?g|png|webp|avif|gif|mp4|webm|mov|mkv|mp3|m4a|ogg|opus|zip|7z|rar|gz|xz|bz2|woff2?|pdf)$/i.test(f.path);
      tree[f.path] = [f.data, { level: stored ? 0 : 6, ...(f.modified ? { mtime: new Date(Math.max(f.modified, 315532800000)) } : {}) }];
    }
    out = zipSync(tree);
  } else {
    out = tar(loaded);
    if (target === "tgz") out = gzipSync(out, { level: 6 });
  }
  return new Blob([out as BlobPart], { type: ARCHIVE_MIME[target] });
}

const api = {
  /** What is inside, without decompressing anything. */
  async list(file: Blob, password: string | null): Promise<{ entries: ArchiveEntry[]; encrypted: boolean | null }> {
    const entries: ArchiveEntry[] = [];
    await walk(file, password, (entry) => void entries.push(entry));
    let encrypted: boolean | null = null;
    try {
      const reader = new ArchiveReader(await wasm());
      await reader.open(file);
      encrypted = reader.hasEncryptedData();
      reader.close();
    } catch {
      // some formats can't say; the extraction will ask for a password if it needs one
    }
    return { entries, encrypted };
  },

  /** The files at these paths, or every file, uncompressed. */
  async extract(file: Blob, password: string | null, paths: string[] | null, progress: ProgressFn): Promise<{ path: string; blob: Blob; modified: number | null }[]> {
    const total = await api.list(file, password).then((l) => l.entries.reduce((n, e) => n + e.size, 0));
    const files = await readWanted(file, password, paths ? new Set(paths) : null, progress, total);
    progress(1, "done");
    return files.map((f) => ({ path: f.path, blob: new Blob([f.data as BlobPart]), modified: f.modified }));
  },

  /** Packs files into a new archive. */
  async create(files: { path: string; data: Blob }[], target: ArchiveTarget, progress: ProgressFn): Promise<Blob> {
    const blob = await write(files, target, progress);
    progress(1, "done");
    return blob;
  },

  /** One archive format to another, keeping folders and file names. */
  async convert(file: Blob, _srcExt: string, target: ArchiveTarget, password: string | null, progress: ProgressFn): Promise<WorkerResult> {
    progress(0.02, "reading");
    const files = await readWanted(file, password, null, progress, file.size * 2);
    if (!files.length) throw new Error("This archive holds no files.");
    const blob = await write(files, target, progress);
    progress(1, "done");
    return { blob };
  },
};

export type ArchiveWorkerApi = typeof api;
Comlink.expose(api);
