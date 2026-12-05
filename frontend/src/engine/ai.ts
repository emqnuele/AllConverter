import * as Comlink from "comlink";
import { canonical, extOf } from "./formats";
import { pools } from "./index";
import { tabFolder } from "./opfs";
import { WorkerPool } from "./pool";
import type { Engine } from "./routes";
import { convertOnServer } from "./server";
import type { AiResult, CutoutSettings, DenoiseSettings, ProgressFn } from "./types";
import { Cancelled, LocalUnsupported } from "./types";
import type { MattingWorkerApi } from "./workers/matting.worker";

export type AiTool = "cutout" | "denoise";

export const AI_INPUTS: Record<AiTool, string[]> = {
  cutout: ["jpg", "png", "webp", "avif", "heic", "bmp", "tiff", "gif"],
  denoise: ["mp3", "wav", "m4a", "aac", "flac", "ogg", "oga", "opus", "weba", "mp4", "m4v", "mov", "mkv", "webm", "wma", "aiff", "amr", "avi"],
};

/** Formats only the server can read; the browser has no demuxer for them. */
const SERVER_ONLY = new Set(["wma", "aiff", "amr", "avi"]);
const DENOISE_SERVER_OUT: Record<string, string> = { wma: "mp3", amr: "mp3", aiff: "wav", avi: "mp4", weba: "ogg", oga: "ogg", m4v: "mp4", aac: "m4a" };

export const accepts = (tool: AiTool, ext: string) => AI_INPUTS[tool].includes(canonical(ext));

/** The model holds a few hundred megabytes of memory while it runs, so images go through one at a time. */
export const mattingPool = new WorkerPool<MattingWorkerApi>(() => new Worker(new URL("./workers/matting.worker.ts", import.meta.url), { type: "module" }), 1);

export interface AiOutcome extends AiResult {
  engine: Engine;
}

export interface AiRequest {
  tool: AiTool;
  file: File;
  cutout: CutoutSettings;
  denoise: DenoiseSettings;
  allowServer: boolean;
  progress: ProgressFn;
  signal: AbortSignal;
  onEngine?: (engine: Engine) => void;
}

const SERVER_STRENGTH = { light: "light", balanced: "balanced", strong: "strong" } as const;

async function denoiseOnServer(req: AiRequest, src: string): Promise<AiOutcome> {
  if (!req.allowServer) throw new Error("This browser can't open this file, and uploads are turned off.");
  req.onEngine?.("server");
  req.progress(0, "uploading");
  const target = DENOISE_SERVER_OUT[src] ?? src;
  const r = await convertOnServer(req.file, req.file.name, target, "denoise", { level: SERVER_STRENGTH[req.denoise.strength] }, req.progress, req.signal);
  return { blob: r.blob, ext: target, engine: "server" };
}

export async function runAi(req: AiRequest): Promise<AiOutcome> {
  const { file, progress, signal } = req;
  const src = canonical(extOf(file.name));
  if (!accepts(req.tool, src)) throw new Error(`.${src} files can't be used with this tool.`);
  const cb = Comlink.proxy(progress);
  if (req.tool === "cutout") {
    req.onEngine?.("image");
    const r = await mattingPool.run((api) => api.removeBackground(file, src, req.cutout, cb), signal);
    return { ...r, engine: "image" };
  }
  if (SERVER_ONLY.has(src)) return denoiseOnServer(req, src);
  req.onEngine?.("media");
  try {
    const r = await pools.media.run((api) => api.denoise(file, src, req.denoise, cb, tabFolder()), signal);
    return { ...r, engine: "media" };
  } catch (e) {
    if (e instanceof Cancelled || signal.aborted) throw new Cancelled();
    // a codec the browser lacks is not the end: ffmpeg on the server has a denoiser too
    if (!(e instanceof LocalUnsupported || (e as Error).name === "LocalUnsupported") || !req.allowServer) throw e;
    console.info("[allconverter] local denoise failed, retrying on server:", e);
    return denoiseOnServer(req, src);
  }
}

