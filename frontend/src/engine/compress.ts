import * as Comlink from "comlink";
import { canonical, extOf } from "./formats";
import { pools } from "./index";
import { tabFolder } from "./opfs";
import type { Engine } from "./routes";
import { convertOnServer } from "./server";
import type { CompressResult, CompressSettings, ProgressFn } from "./types";
import { Cancelled, LocalUnsupported } from "./types";

export type CompressKind = "image" | "video" | "audio" | "pdf" | "package";

const KIND: Record<string, CompressKind> = {};
const assign = (kind: CompressKind, exts: string[]) => exts.forEach((e) => (KIND[e] = kind));
assign("image", ["jpg", "png", "webp", "avif", "gif", "heic", "tiff", "bmp"]);
assign("video", ["mp4", "m4v", "mov", "mkv", "webm"]);
assign("audio", ["mp3", "wav", "m4a", "aac", "flac", "ogg", "oga", "opus", "aiff", "weba"]);
assign("pdf", ["pdf"]);
assign("package", ["docx", "pptx", "xlsx", "odt", "odp", "ods", "epub"]);

export const compressKind = (ext: string): CompressKind | null => KIND[canonical(ext)] ?? null;
export const COMPRESSIBLE = Object.keys(KIND);

/** Formats the page can show as-is in the before and after view. */
export const DISPLAYABLE = new Set(["jpg", "png", "webp", "avif", "gif", "bmp"]);

export interface CompressOutcome extends CompressResult {
  engine: Engine;
}

export interface CompressRequest {
  file: File;
  settings: CompressSettings;
  allowServer: boolean;
  progress: ProgressFn;
  signal: AbortSignal;
  onEngine?: (engine: Engine) => void;
}

const SERVER_LEVEL = { high: "light", balanced: "balanced", small: "strong" } as const;

export async function compress(req: CompressRequest): Promise<CompressOutcome> {
  const { file, settings, progress, signal } = req;
  const src = canonical(extOf(file.name));
  const kind = compressKind(src);
  if (!kind) throw new Error(`.${src} files can't be compressed here yet.`);
  const cb = Comlink.proxy(progress);
  try {
    switch (kind) {
      case "image":
        req.onEngine?.("image");
        return { ...(await pools.image.run((api) => api.compress(file, src, file.size, settings, cb), signal)), engine: "image" };
      case "package":
        req.onEngine?.("image");
        return { ...(await pools.image.run((api) => api.compressPackage(file, src, settings, cb), signal)), engine: "image" };
      case "video":
      case "audio":
        req.onEngine?.("media");
        return { ...(await pools.media.run((api) => api.compress(file, src, settings, cb, tabFolder()), signal)), engine: "media" };
      case "pdf":
        req.onEngine?.("pdf");
        return { ...(await pools.pdftools.run((api) => api.compress(file, settings, cb), signal)), engine: "pdf" };
    }
  } catch (e) {
    if (e instanceof Cancelled || signal.aborted) throw new Cancelled();
    // only pdfs have a server path that can do better than a failed local attempt
    if (kind !== "pdf" || !req.allowServer || !(e instanceof LocalUnsupported || (e as Error).name === "LocalUnsupported")) throw e;
  }
  req.onEngine?.("server");
  progress(0, "uploading");
  const level = settings.mode === "size" ? "strong" : SERVER_LEVEL[settings.level];
  const r = await convertOnServer(file, file.name, "pdf", "compress", { level }, progress, signal);
  return { ...r, ext: "pdf", kept: r.blob.size >= file.size, engine: "server" };
}
