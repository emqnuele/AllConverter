import * as Comlink from "comlink";
import { canonical, extOf } from "./formats";
import { pools } from "./index";
import { tabFolder } from "./opfs";
import { WorkerPool } from "./pool";
import type { Engine } from "./routes";
import { convertOnServer } from "./server";
import { formatCaptions, type Cue } from "./captions";
import type { AiResult, BlurSettings, CutoutSettings, DenoiseSettings, ProgressFn, TranscribeSettings, UpscaleSettings } from "./types";
import { Cancelled, LocalUnsupported } from "./types";
import type { MattingWorkerApi } from "./workers/matting.worker";
import type { VisionWorkerApi } from "./workers/vision.worker";
import type { WhisperWorkerApi } from "./workers/whisper.worker";

export type AiTool = "cutout" | "upscale" | "blur" | "denoise" | "transcribe";

const PHOTOS = ["jpg", "png", "webp", "avif", "heic", "bmp", "tiff", "gif"];
const BROWSER_VIDEO = ["mp4", "m4v", "mov", "mkv", "webm"];
const BROWSER_AUDIO = ["mp3", "wav", "m4a", "aac", "flac", "ogg", "oga", "opus", "weba"];

export const AI_INPUTS: Record<AiTool, string[]> = {
  cutout: PHOTOS,
  upscale: PHOTOS,
  blur: [...PHOTOS, ...BROWSER_VIDEO],
  denoise: [...BROWSER_AUDIO, ...BROWSER_VIDEO, "wma", "aiff", "amr", "avi"],
  transcribe: [...BROWSER_AUDIO, ...BROWSER_VIDEO],
};

/** In the order a file offers them; the first one a file accepts is what it gets unless a page or a click says otherwise. */
// the order is the default for a file no page asked a tool for: the original two tools keep their files
export const AI_TOOLS: AiTool[] = ["cutout", "denoise", "upscale", "blur", "transcribe"];

export const AI_LABEL: Record<AiTool, string> = {
  cutout: "Remove background",
  upscale: "Upscale",
  blur: "Blur faces and plates",
  denoise: "Remove noise",
  transcribe: "Transcribe",
};

/** Formats only the server can read; the browser has no demuxer for them. */
const SERVER_ONLY = new Set(["wma", "aiff", "amr", "avi"]);
const DENOISE_SERVER_OUT: Record<string, string> = { wma: "mp3", amr: "mp3", aiff: "wav", avi: "mp4", weba: "ogg", oga: "ogg", m4v: "mp4", aac: "m4a" };

export const accepts = (tool: AiTool, ext: string) => AI_INPUTS[tool].includes(canonical(ext));

/** The model holds a few hundred megabytes of memory while it runs, so images go through one at a time. */
export const mattingPool = new WorkerPool<MattingWorkerApi>(() => new Worker(new URL("./workers/matting.worker.ts", import.meta.url), { type: "module" }), 1);
export const visionPool = new WorkerPool<VisionWorkerApi>(() => new Worker(new URL("./workers/vision.worker.ts", import.meta.url), { type: "module" }), 1);
export const whisperPool = new WorkerPool<WhisperWorkerApi>(() => new Worker(new URL("./workers/whisper.worker.ts", import.meta.url), { type: "module" }), 1);

/** Speech to timed lines, for the AI studio, the subtitle tool and the video editor's captions. */
export async function transcribe(file: Blob, src: string, s: Pick<TranscribeSettings, "size" | "language" | "translate">, progress: ProgressFn, signal?: AbortSignal, onCue?: (cue: Cue) => void) {
  return whisperPool.run(
    (api) => api.transcribe(file, src, { size: s.size, language: s.language, task: s.translate ? "translate" : "transcribe" }, Comlink.proxy(progress), onCue ? Comlink.proxy(onCue) : undefined),
    signal,
  );
}

export interface AiOutcome extends AiResult {
  engine: Engine;
}

export interface AiRequest {
  tool: AiTool;
  file: File;
  cutout: CutoutSettings;
  denoise: DenoiseSettings;
  upscale: UpscaleSettings;
  blur: BlurSettings;
  transcribe: TranscribeSettings;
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
  if (req.tool === "upscale") {
    req.onEngine?.("image");
    return { ...(await visionPool.run((api) => api.upscale(file, src, req.upscale, cb), signal)), engine: "image" };
  }
  if (req.tool === "blur") {
    if (PHOTOS.includes(src)) {
      req.onEngine?.("image");
      return { ...(await visionPool.run((api) => api.blurImage(file, src, req.blur, cb), signal)), engine: "image" };
    }
    req.onEngine?.("media");
    return { ...(await pools.media.run((api) => api.blurVideo(file, src, req.blur, cb, tabFolder()), signal)), engine: "media" };
  }
  if (req.tool === "transcribe") {
    req.onEngine?.("media");
    const r = await transcribe(file, src, req.transcribe, progress, signal);
    if (!r.cues.length) throw new Error("No speech was heard in this recording.");
    const fmt = req.transcribe.format;
    const text = formatCaptions(r.cues, fmt);
    const mime = fmt === "vtt" ? "text/vtt" : fmt === "srt" ? "application/x-subrip" : "text/plain";
    const name = languageName(r.language);
    return { blob: new Blob([text], { type: `${mime};charset=utf-8` }), ext: fmt, engine: "media", cues: r.cues, note: `${name}, ${r.cues.length} line${r.cues.length === 1 ? "" : "s"}` };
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


function languageName(code: string): string {
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
  } catch {
    return code;
  }
}
