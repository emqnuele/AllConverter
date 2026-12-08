import { canonical, categoryOf, type Category } from "./formats";

export type LocalEngine = "image" | "media" | "pdf" | "office" | "dom" | "subtitle" | "font" | "archive" | "vector" | "ocr";
export type Engine = LocalEngine | "server";

export const RAW_IN = ["dng", "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "raf", "orf", "rw2", "pef", "srw", "x3f", "3fr", "iiq", "erf", "mrw", "kdc", "dcr", "rwl"];
const IMAGE_IN = ["jpg", "png", "webp", "avif", "gif", "bmp", "ico", "heic", "tiff", "svg", "psd", ...RAW_IN];
const IMAGE_OUT = ["jpg", "png", "webp", "avif", "gif", "bmp", "tiff", "ico", "pdf", "psd"];
const VIDEO_IN = ["mp4", "m4v", "mov", "webm", "mkv", "ts"];
const AUDIO_IN = ["mp3", "wav", "ogg", "oga", "opus", "aac", "m4a", "flac", "weba", "mka"];
const VIDEO_OUT = ["mp4", "webm", "mov", "mkv", "gif"];
const AUDIO_OUT = ["mp3", "m4a", "aac", "opus", "ogg", "flac", "wav"];
const SHEET_IN = ["xlsx", "xls", "xlsm", "xlsb", "ods", "numbers", "csv", "tsv"];
const SHEET_OUT = ["xlsx", "csv", "tsv", "json", "ods", "html", "md", "txt"];

const LOCAL: Record<string, Partial<Record<string, LocalEngine>>> = {};

function add(srcs: string[], dsts: string[], engine: LocalEngine) {
  for (const s of srcs) {
    LOCAL[s] ??= {};
    for (const d of dsts) if (d !== s) LOCAL[s]![d] = engine;
  }
}

add(IMAGE_IN, IMAGE_OUT, "image");
add(VIDEO_IN, [...VIDEO_OUT, ...AUDIO_OUT], "media");
add(AUDIO_IN, AUDIO_OUT, "media");
add(["pdf"], ["png", "jpg", "webp", "txt", "md", "html", "pptx", "xlsx"], "pdf");
add(["docx"], ["html", "md", "txt"], "office");
add(SHEET_IN, SHEET_OUT, "office");
add(["json"], ["csv", "tsv", "xlsx", "ods", "xml", "md", "html", "yaml"], "office");
add(SHEET_IN, ["yaml"], "office");
add(["yaml"], ["json", "csv", "tsv", "xlsx", "ods", "xml", "md", "html"], "office");
add(["md"], ["html", "txt"], "office");
add(["txt"], ["html", "md"], "office");
add(["html"], ["md", "txt"], "dom");
add(["xml"], ["json", "csv", "xlsx"], "dom");
add(["srt", "vtt", "ass", "ssa", "sbv"], ["srt", "vtt", "ass", "sbv", "txt"], "subtitle");
add(["ttf", "otf", "woff", "woff2"], ["ttf", "otf", "woff", "woff2"], "font");
add(["zip", "rar", "7z", "tar", "tgz", "tbz2", "txz", "gz", "bz2", "xz", "cab", "iso", "cpio", "lzh", "lha", "ar"], ["zip", "tar", "tgz"], "archive");
// raster to vector: every picture the image engine can read, traced into shapes
add(IMAGE_IN.filter((e) => e !== "svg"), ["svg"], "vector");
// the words in a photo, screenshot or scan, read by tesseract on the device
add(["jpg", "png", "webp", "avif", "gif", "bmp", "tiff", "heic"], ["txt"], "ocr");

export interface Capabilities {
  routes: Record<string, string[]>;
  categories: Record<string, string>;
  operations: { pdf: string[] };
  max_file_size: number;
  /** tesseract languages installed on the server, missing on servers older than this field */
  ocr_languages?: string[];
}

export interface Plan {
  engine: Engine;
  /** server engine to retry with when the browser lacks a codec */
  fallback: "server" | null;
}

export function planFor(src: string, dst: string, caps: Capabilities | null): Plan | null {
  const s = canonical(src);
  const local = LOCAL[s]?.[dst];
  const server = Boolean(caps?.routes[src]?.includes(dst) || caps?.routes[s]?.includes(dst));
  if (local) return { engine: local, fallback: server ? "server" : null };
  if (server) return { engine: "server", fallback: null };
  return null;
}

export function targetsFor(src: string, caps: Capabilities | null): { local: string[]; server: string[] } {
  const s = canonical(src);
  const local = Object.keys(LOCAL[s] ?? {});
  const server = [...new Set([...(caps?.routes[src] ?? []), ...(caps?.routes[s] ?? [])])]
    .map(canonical)
    .filter((d) => d !== s && !local.includes(d));
  return { local, server: [...new Set(server)] };
}

/** Targets reachable from every source, ranked by how many run locally. */
export function commonTargets(srcs: string[], caps: Capabilities | null): string[] {
  if (!srcs.length) return [];
  const sets = srcs.map((s) => {
    const t = targetsFor(s, caps);
    return new Set([...t.local, ...t.server]);
  });
  const [first, ...rest] = sets;
  return [...first!].filter((d) => rest.every((set) => set.has(d)));
}

export function defaultTarget(src: string, caps: Capabilities | null): string | null {
  const cat: Category = categoryOf(canonical(src));
  const prefs: Record<Category, string[]> = {
    image: RAW_IN.includes(canonical(src)) ? ["jpg", "tiff", "png"] : ["webp", "jpg", "png"],
    video: ["mp4", "webm"],
    audio: ["mp3", "m4a"],
    document: ["epub", "mobi", "azw3"].includes(canonical(src)) ? ["pdf", "epub", "azw3"] : ["pdf", "docx", "md", "txt"],
    data: ["xlsx", "csv", "json"],
    subtitle: ["srt", "vtt"],
    font: ["woff2", "ttf"],
    archive: ["zip", "tgz"],
    unknown: [],
  };
  const { local, server } = targetsFor(src, caps);
  const all = [...local, ...server];
  return prefs[cat].find((p) => all.includes(p) && p !== canonical(src)) ?? all[0] ?? null;
}

export const PDF_TOOLS = ["merge", "organize", "split", "compress", "protect", "unlock", "watermark", "number"] as const;

/** True when the browser can do this conversion without the server. */
export function runsLocally(src: string, dst: string): boolean {
  return Boolean(LOCAL[canonical(src)]?.[dst]);
}
