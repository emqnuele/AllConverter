// faces and licence plates found on the device, for the privacy blur:
// yunet (mit) for faces and lpd-yunet (apache-2.0) for plates, from the opencv model zoo, run by onnxruntime

import { YUNET_FACE, YUNET_PLATE } from "../aiModels";
import type { BlurStyle, ProgressFn } from "../types";
import { ModelSlot, openSession, type Loaded } from "./ort";

/** An area to hide, in pixels of the picture it was found in. */
export interface Region {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: "face" | "plate";
  score: number;
}

export interface DetectOptions {
  faces: boolean;
  plates: boolean;
  /** a still photo is searched in overlapping tiles too, which finds the small faces in a crowd; video frames are not */
  thorough?: boolean;
}

const FACE_SIZE = 640;
const PLATE_W = 320;
const PLATE_H = 240;
const FACE_MIN = 0.6;
const PLATE_MIN = 0.7;

// the detectors are tiny, so the cpu answers faster than the round trip to a gpu would
const faceSlot = new ModelSlot();
const plateSlot = new ModelSlot();

const openFace = (progress: ProgressFn) => faceSlot.get("face", (b) => openSession(YUNET_FACE, b, progress, [0, 0.1]), "wasm");
const openPlate = (progress: ProgressFn) => plateSlot.get("plate", (b) => openSession(YUNET_PLATE, b, progress, [0, 0.1]), "wasm");

/** Loads the models the options need, so the first frame of a video does not wait on a download. */
export async function warmUp(opts: DetectOptions, progress: ProgressFn) {
  await Promise.all([opts.faces ? openFace(progress) : null, opts.plates ? openPlate(progress) : null]);
}

let scratch: OffscreenCanvas | null = null;

/** The source area, letterboxed into a w x h input as blue, green, red planes from 0 to 255, as opencv's blobFromImage makes it. */
function blob(src: CanvasImageSource, sx: number, sy: number, sw: number, sh: number, w: number, h: number, keepAspect: boolean) {
  scratch ??= new OffscreenCanvas(w, h);
  if (scratch.width !== w || scratch.height !== h) {
    scratch.width = w;
    scratch.height = h;
  }
  const ctx = scratch.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, w, h);
  const scale = keepAspect ? Math.min(w / sw, h / sh) : 1;
  const dw = keepAspect ? sw * scale : w;
  const dh = keepAspect ? sh * scale : h;
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
  const px = ctx.getImageData(0, 0, w, h).data;
  const plane = w * h;
  const out = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    out[i] = px[i * 4 + 2]!;
    out[plane + i] = px[i * 4 + 1]!;
    out[2 * plane + i] = px[i * 4]!;
  }
  return { data: out, sx: keepAspect ? sw / dw : sw / w, sy: keepAspect ? sh / dh : sh / h };
}

async function facesIn(l: Loaded, src: CanvasImageSource, x0: number, y0: number, sw: number, sh: number): Promise<Region[]> {
  const { data, sx, sy } = blob(src, x0, y0, sw, sh, FACE_SIZE, FACE_SIZE, true);
  const input = new l.ort.Tensor("float32", data, [1, 3, FACE_SIZE, FACE_SIZE]);
  const out = await l.session.run({ input });
  input.dispose();
  const found: Region[] = [];
  for (const stride of [8, 16, 32]) {
    const cls = (await out[`cls_${stride}`]!.getData()) as Float32Array;
    const obj = (await out[`obj_${stride}`]!.getData()) as Float32Array;
    const box = (await out[`bbox_${stride}`]!.getData()) as Float32Array;
    const cols = FACE_SIZE / stride;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i]!)) * Math.min(1, Math.max(0, obj[i]!)));
      if (score < FACE_MIN) continue;
      const r = Math.floor(i / cols);
      const c = i % cols;
      const cx = (c + box[i * 4]!) * stride;
      const cy = (r + box[i * 4 + 1]!) * stride;
      const w = Math.exp(box[i * 4 + 2]!) * stride;
      const h = Math.exp(box[i * 4 + 3]!) * stride;
      found.push({ x: x0 + (cx - w / 2) * sx, y: y0 + (cy - h / 2) * sy, w: w * sx, h: h * sy, kind: "face", score });
    }
  }
  for (const t of Object.values(out)) t.dispose();
  return found;
}

let priors: Float32Array | null = null;

// the anchor boxes lpd-yunet was trained with, four numbers each: centre and size, as fractions of the input
function platePriors(): Float32Array {
  if (priors) return priors;
  const sizes = [[10, 16, 24], [32, 48], [64, 96], [128, 192, 256]];
  const steps = [8, 16, 32, 64];
  const list: number[] = [];
  let fw = PLATE_W;
  let fh = PLATE_H;
  steps.forEach((step, k) => {
    // each feature map is half the last, rounded down, from a first one an eighth of the input
    if (k === 0) {
      fw = Math.floor(PLATE_W / 8);
      fh = Math.floor(PLATE_H / 8);
    } else {
      fw = Math.floor(fw / 2);
      fh = Math.floor(fh / 2);
    }
    for (let i = 0; i < fh; i++) {
      for (let j = 0; j < fw; j++) {
        for (const m of sizes[k]!) list.push(((j + 0.5) * step) / PLATE_W, ((i + 0.5) * step) / PLATE_H, m / PLATE_W, m / PLATE_H);
      }
    }
  });
  return (priors = Float32Array.from(list));
}

async function platesIn(l: Loaded, src: CanvasImageSource, x0: number, y0: number, sw: number, sh: number): Promise<Region[]> {
  const { data } = blob(src, x0, y0, sw, sh, PLATE_W, PLATE_H, false);
  const input = new l.ort.Tensor("float32", data, [1, 3, PLATE_H, PLATE_W]);
  const out = await l.session.run({ input });
  input.dispose();
  const loc = (await out.loc!.getData()) as Float32Array;
  const conf = (await out.conf!.getData()) as Float32Array;
  const iou = (await out.iou!.getData()) as Float32Array;
  const p = platePriors();
  const n = Math.min(conf.length / 2, p.length / 4);
  const found: Region[] = [];
  for (let k = 0; k < n; k++) {
    const score = Math.sqrt(conf[k * 2 + 1]! * Math.min(1, Math.max(0, iou[k]!)));
    if (score < PLATE_MIN) continue;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    // the four corners of the plate, which may be tilted; the blur covers the box around them
    for (const o of [4, 6, 10, 12]) {
      const x = (p[k * 4]! + loc[k * 14 + o]! * 0.1 * p[k * 4 + 2]!) * sw;
      const y = (p[k * 4 + 1]! + loc[k * 14 + o + 1]! * 0.1 * p[k * 4 + 3]!) * sh;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
    found.push({ x: x0 + minX, y: y0 + minY, w: maxX - minX, h: maxY - minY, kind: "plate", score });
  }
  for (const t of Object.values(out)) t.dispose();
  return found;
}

const iouOf = (a: Region, b: Region) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const inter = ix * iy;
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
};

/** Keeps the likeliest of each group of overlapping boxes, and drops a box mostly inside a likelier one. */
export function suppress(regions: Region[], threshold = 0.3): Region[] {
  const sorted = [...regions].sort((a, b) => b.score - a.score);
  const kept: Region[] = [];
  for (const r of sorted) {
    const inside = (k: Region) => {
      const ix = Math.max(0, Math.min(r.x + r.w, k.x + k.w) - Math.max(r.x, k.x));
      const iy = Math.max(0, Math.min(r.y + r.h, k.y + k.h) - Math.max(r.y, k.y));
      return (ix * iy) / (r.w * r.h || 1) > 0.7;
    };
    if (kept.some((k) => k.kind === r.kind && (iouOf(k, r) > threshold || inside(k)))) continue;
    kept.push(r);
  }
  return kept;
}

/** Tiles of about twice the model's input, overlapping by a fifth, so small faces and plates get enough pixels. */
function tiles(w: number, h: number, size: number): [number, number, number, number][] {
  if (Math.max(w, h) <= size * 1.5) return [];
  const step = size * 0.8;
  const out: [number, number, number, number][] = [];
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const tw = Math.min(size, w - x);
      const th = Math.min(size, h - y);
      if (tw < size / 3 || th < size / 3) continue;
      out.push([x, y, tw, th]);
      if (x + size >= w) break;
    }
    if (y + size >= h) break;
  }
  return out;
}

export async function detect(src: CanvasImageSource, width: number, height: number, opts: DetectOptions, progress: ProgressFn = () => {}): Promise<Region[]> {
  const found: Region[] = [];
  if (opts.faces) {
    const l = await openFace(progress);
    found.push(...(await facesIn(l, src, 0, 0, width, height)));
    if (opts.thorough) for (const [x, y, w, h] of tiles(width, height, FACE_SIZE * 2)) found.push(...(await facesIn(l, src, x, y, w, h)));
  }
  if (opts.plates) {
    const l = await openPlate(progress);
    found.push(...(await platesIn(l, src, 0, 0, width, height)));
    if (opts.thorough) for (const [x, y, w, h] of tiles(width, height, PLATE_W * 2)) found.push(...(await platesIn(l, src, x, y, w, h)));
  }
  return suppress(found.filter((r) => r.w > 2 && r.h > 2));
}


/**
 * Hides each region in place: a strong blur, big square pixels, or a black box. The area grows a little first, so the
 * edge of a face or the frame of a plate is covered too, and a blurred face is an ellipse, not a rectangle.
 */
export function hide(ctx: OffscreenCanvasRenderingContext2D, regions: Region[], style: BlurStyle, width: number, height: number) {
  for (const r of regions) {
    const pad = r.kind === "face" ? 0.18 : 0.12;
    const x = Math.max(0, Math.floor(r.x - r.w * pad));
    const y = Math.max(0, Math.floor(r.y - r.h * pad * (r.kind === "face" ? 1.4 : 1)));
    const w = Math.min(width - x, Math.ceil(r.w * (1 + 2 * pad)));
    const h = Math.min(height - y, Math.ceil(r.h * (1 + 2 * pad * (r.kind === "face" ? 1.2 : 1))));
    if (w < 2 || h < 2) continue;
    ctx.save();
    ctx.beginPath();
    if (r.kind === "face") ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    else ctx.rect(x, y, w, h);
    ctx.clip();
    if (style === "solid") {
      ctx.fillStyle = "#111";
      ctx.fillRect(x, y, w, h);
    } else {
      // shrinking to a few pixels and back destroys the detail for good, which a filter blur alone may not
      const cells = style === "pixelate" ? 10 : 6;
      const k = cells / Math.min(w, h);
      const sw = Math.max(1, Math.round(w * k));
      const sh = Math.max(1, Math.round(h * k));
      const small = new OffscreenCanvas(sw, sh);
      const sctx = small.getContext("2d")!;
      sctx.imageSmoothingQuality = "high";
      sctx.drawImage(ctx.canvas, x, y, w, h, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = style !== "pixelate";
      if (style === "blur") ctx.filter = `blur(${Math.max(2, Math.round(Math.min(w, h) / 12))}px)`;
      ctx.drawImage(small, 0, 0, sw, sh, x, y, w, h);
      ctx.filter = "none";
      ctx.imageSmoothingEnabled = true;
    }
    ctx.restore();
  }
}
