/// <reference lib="webworker" />
import * as Comlink from "comlink";
import type { AiResult, CutoutSettings, ProgressFn } from "../types";
import { encodeJpeg, encodeWebp } from "./codecs";
import { MATTING_MODEL, loadModel } from "./models";
import { decode } from "./raster";

type Ort = typeof import("onnxruntime-web/wasm");
type Session = import("onnxruntime-web/wasm").InferenceSession;

const SIZE = 1024;
// the decoded image and three canvases of its size must fit in memory at once
const MAX_PIXELS = 40_000_000;

let ortModule: Promise<Ort> | null = null;
let session: Promise<Session> | null = null;

function ort(): Promise<Ort> {
  ortModule ??= import("onnxruntime-web/wasm").then((mod) => {
    // threads need a cross-origin isolated page; otherwise wasm runs on this worker alone
    mod.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1;
    return mod;
  });
  return ortModule;
}

function getSession(progress: ProgressFn): Promise<Session> {
  session ??= (async () => {
    const mod = await ort();
    const bytes = await loadModel(MATTING_MODEL, progress, 0.45);
    progress(0.46, "starting the model");
    return mod.InferenceSession.create(new Uint8Array(bytes), { executionProviders: ["wasm"], graphOptimizationLevel: "all" });
  })();
  // a failed download must not poison every later attempt
  session.catch(() => (session = null));
  return session;
}

/** ISNet sees the picture squashed to 1024 x 1024, with pixels centred on zero. */
function tensorInput(bitmap: ImageBitmap): Float32Array {
  const canvas = new OffscreenCanvas(SIZE, SIZE);
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, SIZE, SIZE);
  const { data } = ctx.getImageData(0, 0, SIZE, SIZE);
  const plane = SIZE * SIZE;
  const out = new Float32Array(3 * plane);
  for (let i = 0, p = 0; p < plane; i += 4, p++) {
    out[p] = data[i]! / 255 - 0.5;
    out[plane + p] = data[i + 1]! / 255 - 0.5;
    out[2 * plane + p] = data[i + 2]! / 255 - 0.5;
  }
  return out;
}

/** The raw prediction stretched to 0..1, as a grayscale canvas the browser can scale smoothly. */
function maskCanvas(pred: Float32Array): OffscreenCanvas {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of pred) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const k = hi - lo > 1e-6 ? 255 / (hi - lo) : 0;
  const img = new ImageData(SIZE, SIZE);
  const d = img.data;
  for (let p = 0, i = 0; p < pred.length; p++, i += 4) {
    const a = (pred[p]! - lo) * k;
    d[i] = d[i + 1] = d[i + 2] = a;
    d[i + 3] = 255;
  }
  const c = new OffscreenCanvas(SIZE, SIZE);
  c.getContext("2d")!.putImageData(img, 0, 0);
  return c;
}

/** The mask at the photo's own size; one bilinear upscale keeps hair and fur edges soft. */
function alphaAt(mask: OffscreenCanvas, w: number, h: number): Uint8ClampedArray {
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(mask, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const a = new Uint8ClampedArray(w * h);
  for (let p = 0, i = 0; p < a.length; p++, i += 4) {
    // squeeze the faint halo the network leaves around the subject without hardening real soft edges
    const v = d[i]!;
    a[p] = v < 8 ? 0 : v > 247 ? 255 : v;
  }
  return a;
}

/**
 * A soft copy of the background alone, for a portrait-style result. The subject is made see-through first: canvases
 * scale with premultiplied alpha, so each blurred pixel averages only background, and no halo of the subject leaks out.
 * Built from downscales so every browser can do it.
 */
function blurredBackground(img: ImageData, alpha: Uint8ClampedArray): Uint8ClampedArray {
  const { width: w, height: h } = img;
  const back = new ImageData(new Uint8ClampedArray(img.data), w, h);
  for (let p = 0, i = 3; p < alpha.length; p++, i += 4) back.data[i] = 255 - alpha[p]!;
  const src = new OffscreenCanvas(w, h);
  src.getContext("2d")!.putImageData(back, 0, 0);
  const k = Math.max(w, h) / 48;
  const sw = Math.max(1, Math.round(w / k));
  const sh = Math.max(1, Math.round(h / k));
  // halving step by step keeps every source pixel in the average; one big jump would skip most of them
  let cur: OffscreenCanvas = src;
  while (cur.width / 2 >= sw && cur.height / 2 >= sh) {
    const half = new OffscreenCanvas(Math.max(sw, Math.round(cur.width / 2)), Math.max(sh, Math.round(cur.height / 2)));
    const hctx = half.getContext("2d")!;
    hctx.imageSmoothingQuality = "high";
    hctx.drawImage(cur, 0, 0, half.width, half.height);
    cur = half;
  }
  const mid = new OffscreenCanvas(cur.width * 4, cur.height * 4);
  const mctx = mid.getContext("2d")!;
  mctx.imageSmoothingQuality = "high";
  mctx.drawImage(cur, 0, 0, mid.width, mid.height);
  const big = new OffscreenCanvas(w, h);
  const bctx = big.getContext("2d", { willReadFrequently: true })!;
  bctx.imageSmoothingQuality = "high";
  bctx.drawImage(mid, 0, 0, w, h);
  return bctx.getImageData(0, 0, w, h).data;
}

function parseColor(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Bounding box of everything visibly part of the subject, with a little air around it. */
function subjectBox(alpha: Uint8ClampedArray, w: number, h: number): [number, number, number, number] | null {
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      if (alpha[row + x]! > 24) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
    }
  }
  if (x1 < 0) return null;
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03);
  x0 = Math.max(0, x0 - pad);
  y0 = Math.max(0, y0 - pad);
  x1 = Math.min(w - 1, x1 + pad);
  y1 = Math.min(h - 1, y1 + pad);
  return [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

async function encode(img: ImageData, format: CutoutSettings["format"]): Promise<Blob> {
  if (format === "jpg") return new Blob([await encodeJpeg(img, 90)], { type: "image/jpeg" });
  if (format === "webp") return new Blob([await encodeWebp(img, 90)], { type: "image/webp" });
  const c = new OffscreenCanvas(img.width, img.height);
  c.getContext("2d")!.putImageData(img, 0, 0);
  return c.convertToBlob({ type: "image/png" });
}

const api = {
  async removeBackground(file: Blob, srcExt: string, s: CutoutSettings, progress: ProgressFn): Promise<AiResult> {
    progress(0.005, "reading");
    let bitmap = await decode(file, srcExt);
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      const k = Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height));
      const smaller = await createImageBitmap(bitmap, { resizeWidth: Math.floor(bitmap.width * k), resizeHeight: Math.floor(bitmap.height * k), resizeQuality: "high" });
      bitmap.close();
      bitmap = smaller;
    }
    const { width: w, height: h } = bitmap;
    const sess = await getSession(progress);
    const mod = await ort();

    progress(0.5, "finding the subject");
    const input = new mod.Tensor("float32", tensorInput(bitmap), [1, 3, SIZE, SIZE]);
    const outputs = await sess.run({ [sess.inputNames[0]!]: input });
    input.dispose();
    const pred = outputs[sess.outputNames[0]!]!;
    const mask = maskCanvas(pred.data as Float32Array);
    for (const t of Object.values(outputs)) t.dispose();

    progress(0.85, "cutting out");
    const alpha = alphaAt(mask, w, h);
    const src = new OffscreenCanvas(w, h);
    const sctx = src.getContext("2d", { willReadFrequently: true })!;
    sctx.drawImage(bitmap, 0, 0);
    const img = sctx.getImageData(0, 0, w, h);
    const d = img.data;
    // jpg has no alpha channel, so a transparent request falls back to white
    const background = s.format === "jpg" && s.background === "transparent" ? "color" : s.background;
    if (background === "transparent") {
      for (let p = 0, i = 3; p < alpha.length; p++, i += 4) d[i] = Math.min(d[i]!, alpha[p]!);
    } else {
      const back = background === "blur" ? blurredBackground(img, alpha) : null;
      const [r, g, b] = parseColor(s.background === "color" ? s.color : "#ffffff");
      for (let p = 0, i = 0; p < alpha.length; p++, i += 4) {
        const a = alpha[p]! / 255;
        const ia = 1 - a;
        d[i] = d[i]! * a + (back ? back[i]! : r) * ia;
        d[i + 1] = d[i + 1]! * a + (back ? back[i + 1]! : g) * ia;
        d[i + 2] = d[i + 2]! * a + (back ? back[i + 2]! : b) * ia;
        d[i + 3] = 255;
      }
    }
    bitmap.close();

    let out = img;
    if (s.crop) {
      const box = subjectBox(alpha, w, h);
      if (box) {
        sctx.putImageData(img, 0, 0);
        out = sctx.getImageData(...box);
      }
    }
    progress(0.93, "saving");
    const blob = await encode(out, s.format);
    progress(1, "done");
    return { blob, ext: s.format, width: out.width, height: out.height };
  },
};

export type MattingWorkerApi = typeof api;
Comlink.expose(api);
