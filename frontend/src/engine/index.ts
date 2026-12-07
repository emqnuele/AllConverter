import * as Comlink from "comlink";
import { canonical, extOf } from "./formats";
import { tabFolder } from "./opfs";
import { WorkerPool } from "./pool";
import { planFor, type Capabilities, type Engine } from "./routes";
import { convertOnServer } from "./server";
import type { JobOptions, ProgressFn, WorkerResult } from "./types";
import { Cancelled } from "./types";
import type { ImageWorkerApi } from "./workers/image.worker";
import type { MediaWorkerApi } from "./workers/media.worker";
import type { OfficeWorkerApi } from "./workers/office.worker";
import type { PdfToolsApi } from "./workers/pdftools.worker";
import type { ImageStudioApi } from "./workers/imagestudio.worker";
import type { ArchiveTarget, ArchiveWorkerApi } from "./workers/archive.worker";
import type { FontTarget, FontWorkerApi } from "./workers/font.worker";
import type { VectorWorkerApi } from "./workers/vector.worker";
import type { CaptionFormat } from "./captions";

const cores = Math.max(2, navigator.hardwareConcurrency || 4);

export const pools = {
  // image codecs are single threaded wasm, so parallelism comes from more workers
  image: new WorkerPool<ImageWorkerApi>(() => new Worker(new URL("./workers/image.worker.ts", import.meta.url), { type: "module" }), Math.min(cores - 1, 6)),
  // hardware encoders allow only a few concurrent sessions
  media: new WorkerPool<MediaWorkerApi>(() => new Worker(new URL("./workers/media.worker.ts", import.meta.url), { type: "module" }), 2),
  office: new WorkerPool<OfficeWorkerApi>(() => new Worker(new URL("./workers/office.worker.ts", import.meta.url), { type: "module" }), 2),
  pdftools: new WorkerPool<PdfToolsApi>(() => new Worker(new URL("./workers/pdftools.worker.ts", import.meta.url), { type: "module" }), 2),
  // full size edits hold a few decoded photos at once, so the batch runs two at a time
  imagestudio: new WorkerPool<ImageStudioApi>(() => new Worker(new URL("./workers/imagestudio.worker.ts", import.meta.url), { type: "module" }), 2),
  font: new WorkerPool<FontWorkerApi>(() => new Worker(new URL("./workers/font.worker.ts", import.meta.url), { type: "module" }), 2),
  // an archive and its unpacked files sit in the wasm heap together, so one at a time
  archive: new WorkerPool<ArchiveWorkerApi>(() => new Worker(new URL("./workers/archive.worker.ts", import.meta.url), { type: "module" }), 1),
  vector: new WorkerPool<VectorWorkerApi>(() => new Worker(new URL("./workers/vector.worker.ts", import.meta.url), { type: "module" }), 2),
};

let pdfLimiter = Promise.resolve();
/** pdf.js renders on the main thread; one document at a time keeps the ui responsive. */
function serialPdf<T>(fn: () => Promise<T>): Promise<T> {
  const run = pdfLimiter.then(fn, fn);
  pdfLimiter = run.then(() => undefined, () => undefined);
  return run;
}

async function decodeSvg(file: Blob): Promise<ImageBitmap> {
  // workers have no svg rasteriser, so the main thread draws it once
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth || 1024;
    const h = img.naturalHeight || 1024;
    const k = Math.max(1, 2048 / Math.max(w, h));
    return await createImageBitmap(img, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k), resizeQuality: "high" });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function runLocal(engine: Exclude<Engine, "server">, file: File, target: string, opts: JobOptions, progress: ProgressFn, signal: AbortSignal): Promise<WorkerResult> {
  const src = canonical(extOf(file.name));
  const cb = Comlink.proxy(progress);
  switch (engine) {
    case "image": {
      const input = src === "svg" ? await decodeSvg(file) : file;
      return pools.image.run((api) => api.convert(input instanceof ImageBitmap ? Comlink.transfer(input, [input]) : input, src, target, opts, cb), signal);
    }
    case "media":
      return pools.media.run((api) => api.convert(file, src, target, opts, cb, tabFolder()), signal);
    case "office":
      return pools.office.run((api) => api.convert(file, src, target, opts, cb), signal);
    case "pdf": {
      const { convertPdf } = await import("./pdf");
      return serialPdf(() => convertPdf(file, file.name, target, opts, progress));
    }
    case "subtitle": {
      const { convertCaptions } = await import("./captions");
      progress(0.5, "converting");
      return { blob: await convertCaptions(file, src, target as CaptionFormat) };
    }
    case "font":
      return pools.font.run((api) => api.convert(file, src, target as FontTarget, cb), signal);
    case "archive":
      return pools.archive.run((api) => api.convert(file, src, target as ArchiveTarget, opts.password ?? null, cb), signal);
    case "vector":
      return pools.vector.run((api) => api.convert(file, src, opts, cb), signal);
    case "ocr": {
      const { defaultOcrLangs, prepareForOcr, recognize } = await import("./ocr");
      progress(0.02, "opening");
      const input = src === "png" || src === "jpg" || src === "webp" || src === "bmp" || src === "gif" || src === "avif" ? file : (await runLocal("image", file, "png", {}, () => {}, signal)).blob;
      const bitmap = await prepareForOcr(input);
      const langs = opts.lang ? opts.lang.split("+") : defaultOcrLangs();
      const r = await recognize(bitmap, langs, (p, stage) => progress(0.05 + 0.9 * (stage === "reading" ? 0.3 + 0.7 * p : 0.3 * p), stage));
      bitmap.close();
      if (!r.text) throw new Error("No text was found in this picture.");
      return { blob: new Blob([r.text + "\n"], { type: "text/plain;charset=utf-8" }) };
    }
    case "dom": {
      const dom = await import("./dom");
      if (src === "html") return { blob: await dom.htmlToText(file, target as "md" | "txt", progress) };
      const { tree, records } = await dom.xmlToJson(file);
      if (target === "json") return { blob: tree };
      return pools.office.run((api) => api.convert(records, "json", target, opts, cb), signal);
    }
  }
}

export interface ConvertOutcome extends WorkerResult {
  engine: Engine;
  outName?: string | null;
}

export interface ConvertRequest {
  file: File;
  target: string;
  operation?: string;
  options: JobOptions;
  caps: Capabilities | null;
  allowServer: boolean;
  progress: ProgressFn;
  signal: AbortSignal;
  onEngine?: (engine: Engine) => void;
}

export async function convert(req: ConvertRequest): Promise<ConvertOutcome> {
  const { file, target, options, caps, progress, signal } = req;
  const operation = req.operation ?? "convert";
  if (operation !== "convert") {
    if (!req.allowServer) throw new Error("This tool needs the server, and uploads are turned off.");
    req.onEngine?.("server");
    const r = await convertOnServer(file, file.name, "pdf", operation, options, progress, signal);
    return { ...r, engine: "server" };
  }
  const plan = planFor(extOf(file.name), target, caps);
  if (!plan) throw new Error(`Converting .${extOf(file.name)} to .${target} is not supported.`);
  if (plan.engine !== "server") {
    req.onEngine?.(plan.engine);
    try {
      return { ...(await runLocal(plan.engine, file, target, options, progress, signal)), engine: plan.engine };
    } catch (e) {
      if (e instanceof Cancelled || signal.aborted) throw new Cancelled();
      // any local failure (missing codec, odd container) gets a second chance on the server
      if (!plan.fallback || !req.allowServer) throw e;
      console.info(`[allconverter] local ${plan.engine} failed, retrying on server:`, e);
    }
  }
  if (!req.allowServer) throw new Error("This conversion needs the server, and uploads are turned off.");
  req.onEngine?.("server");
  progress(0, "uploading");
  const r = await convertOnServer(file, file.name, target, "convert", options, progress, signal);
  return { ...r, engine: "server" };
}
