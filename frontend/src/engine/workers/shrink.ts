/// <reference lib="webworker" />
import type { CompressLevel, CompressResult, CompressSettings, ProgressFn } from "../types";
import { LocalUnsupported } from "../types";
import { encodeAvif, encodeJpeg, encodePalettePng, encodeWebp, hasAlpha, isGray, looksLikePhoto, optimisePng } from "./codecs";
import { decode, pixels, render } from "./raster";

type Fmt = "jpg" | "png" | "webp" | "avif" | "gif";

// tuned so "balanced" is visually indistinguishable on a laptop screen and "small" only shows when zoomed in
const QUALITY: Record<Exclude<Fmt, "png" | "gif">, Record<CompressLevel, number>> = {
  jpg: { small: 60, balanced: 74, high: 85 },
  webp: { small: 58, balanced: 72, high: 84 },
  avif: { small: 56, balanced: 70, high: 84 },
};
const COLORS: Record<CompressLevel, number> = { small: 128, balanced: 256, high: 0 };
const MAX_PNG_MP = 16;

function outputFormat(src: string, s: CompressSettings, alpha: boolean): Fmt {
  if (s.imageFormat !== "same") return s.imageFormat;
  if (src === "jpg" || src === "png" || src === "webp" || src === "avif" || src === "gif") return src;
  // heic, tiff and bmp have no encoder worth shipping; pick the universal format that keeps what matters
  return alpha ? "png" : "jpg";
}

async function encodeLossy(img: ImageData, fmt: "jpg" | "webp" | "avif", q: number, gray: boolean): Promise<ArrayBuffer> {
  if (fmt === "jpg") return encodeJpeg(img, q, gray);
  if (fmt === "webp") return encodeWebp(img, q, 6);
  return encodeAvif(img, q, 6);
}

async function encodePng(canvas: OffscreenCanvas, img: ImageData, colors: number, optimise = true): Promise<ArrayBuffer> {
  const mp = (img.width * img.height) / 1e6;
  const raw = colors ? await encodePalettePng(img, colors) : await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
  return optimise && mp <= MAX_PNG_MP ? optimisePng(raw, colors ? 2 : 3) : raw;
}

async function encodeStaticGif(img: ImageData, colors: number): Promise<ArrayBuffer> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const format = hasAlpha(img) ? "rgba4444" : "rgb565";
  const palette = quantize(img.data, colors || 256, { format, oneBitAlpha: true });
  const gif = GIFEncoder();
  gif.writeFrame(applyPalette(img.data, palette, format), img.width, img.height, { palette, transparent: format === "rgba4444" });
  gif.finish();
  return gif.bytes().buffer as ArrayBuffer;
}

interface Attempt {
  buf: ArrayBuffer;
  ok: boolean;
}

/** Highest quality that fits: sizes grow with quality, so a bisection needs about six encodes. */
async function fitLossy(img: ImageData, fmt: "jpg" | "webp" | "avif", target: number, gray: boolean, progress: (p: number) => void): Promise<Attempt> {
  const top = await encodeLossy(img, fmt, 90, gray);
  if (top.byteLength <= target) return { buf: top, ok: true };
  // below this the artifacts are obvious, so shrinking the pixels is the better trade
  let lo = 30;
  const floor = await encodeLossy(img, fmt, lo, gray);
  if (floor.byteLength > target) return { buf: floor, ok: false };
  let best = floor;
  let hi = 90;
  let step = 0;
  while (hi - lo > 2) {
    const mid = (lo + hi) >> 1;
    const b = await encodeLossy(img, fmt, mid, gray);
    if (b.byteLength <= target) {
      best = b;
      lo = mid;
    } else hi = mid;
    progress(++step / 6);
  }
  return { buf: best, ok: true };
}

async function fitLadder(encode: (colors: number) => Promise<ArrayBuffer>, target: number, ladder: number[], finish?: (b: ArrayBuffer) => Promise<ArrayBuffer>): Promise<Attempt> {
  let smallest: ArrayBuffer | null = null;
  for (const colors of ladder) {
    let b = await encode(colors);
    // the slow optimiser only runs on candidates close enough for it to matter
    if (finish && b.byteLength <= target * 1.3) b = await finish(b);
    if (b.byteLength <= target) return { buf: b, ok: true };
    if (!smallest || b.byteLength < smallest.byteLength) smallest = b;
  }
  return { buf: smallest!, ok: false };
}

export async function compressImage(input: Blob | ImageBitmap, src: string, original: number, s: CompressSettings, progress: ProgressFn): Promise<CompressResult> {
  progress(0.05, "decoding");
  const bitmap = await decode(input, src);
  const first = await render(bitmap, { max_side: s.max_side }, false);
  const firstImg = pixels(first);
  const alpha = hasAlpha(firstImg);
  const fmt = outputFormat(src, s, alpha);
  const opaque = fmt === "jpg";
  const gray = fmt === "jpg" && isGray(firstImg);
  let canvas = opaque && alpha ? await render(bitmap, { max_side: s.max_side }, true) : first;
  let img = canvas === first ? firstImg : pixels(canvas);
  let result: Attempt;
  progress(0.2, "compressing");

  if (s.mode === "level") {
    const buf =
      fmt === "png" ? await encodePng(canvas, img, COLORS[s.level])
      : fmt === "gif" ? await encodeStaticGif(img, COLORS[s.level])
      : await encodeLossy(img, fmt, QUALITY[fmt][s.level], gray);
    result = { buf, ok: true };
  } else {
    const ladder = [0, 256, 128, 64, 32];
    result = { buf: new ArrayBuffer(0), ok: false };
    let side = Math.max(canvas.width, canvas.height);
    // each round shrinks the pixels by the area the last attempt overshot, four rounds at most
    for (let round = 0; round < 4; round++) {
      const at = (p: number) => progress(0.2 + 0.75 * ((round + p) / 4), "finding the size");
      result =
        fmt === "png" ? await fitLadder((c) => encodePng(canvas, img, c, false), s.target, round ? ladder.slice(1) : ladder, (b) => (img.width * img.height <= MAX_PNG_MP * 1e6 ? optimisePng(b, 2) : Promise.resolve(b)))
        : fmt === "gif" ? await fitLadder((c) => encodeStaticGif(img, c || 256), s.target, ladder.slice(1))
        : await fitLossy(img, fmt, s.target, gray, at);
      if (result.ok || side <= 64) break;
      side = Math.max(64, Math.floor(side * Math.sqrt(s.target / result.buf.byteLength) * 0.9));
      canvas = await render(bitmap, { max_side: side }, opaque);
      img = pixels(canvas);
    }
  }
  bitmap.close();
  progress(1, "done");
  const sameFormat = fmt === src;
  // a re-encode that grew the file is worse than no change at all
  if (sameFormat && result.buf.byteLength >= original && !s.max_side) {
    return { blob: input instanceof Blob ? input : new Blob([result.buf]), ext: fmt, kept: true, width: canvas.width, height: canvas.height, missed: s.mode === "size" && original > s.target };
  }
  return { blob: new Blob([result.buf]), ext: fmt, width: canvas.width, height: canvas.height, missed: !result.ok };
}

declare const ImageDecoder: {
  new (init: { data: ReadableStream | BufferSource; type: string }): {
    tracks: { ready: Promise<void>; selectedTrack: { frameCount: number; repetitionCount: number } | null };
    completed: Promise<void>;
    decode(opts: { frameIndex: number }): Promise<{ image: VideoFrame }>;
    close(): void;
  };
};

const GIF_LEVEL: Record<CompressLevel, { colors: number; fuzz: number; skip: boolean }> = {
  high: { colors: 256, fuzz: 48, skip: false },
  balanced: { colors: 128, fuzz: 360, skip: false },
  small: { colors: 64, fuzz: 900, skip: true },
};

/**
 * Animated gif in the manner of gifsicle's lossy mode: one shared palette, and every pixel that barely
 * changed since the previous frame is written as transparent, which lzw then compresses to almost nothing.
 */
async function encodeAnimated(file: Blob, cfg: (typeof GIF_LEVEL)[CompressLevel], maxSide: number | undefined, progress: (p: number) => void): Promise<{ buf: ArrayBuffer; w: number; h: number } | null> {
  const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: "image/gif" });
  try {
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack?.frameCount ?? 1;
    if (count < 2) return null;
    const repeat = decoder.tracks.selectedTrack!.repetitionCount;
    const probe = (await decoder.decode({ frameIndex: 0 })).image;
    // resampling sharp gif edges invents colours that cost more than the pixels saved, so size only changes on request
    let w = probe.displayWidth;
    let h = probe.displayHeight;
    if (maxSide && Math.max(w, h) > maxSide) {
      const k = maxSide / Math.max(w, h);
      w *= k;
      h *= k;
    }
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    probe.close();
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    const frame = async (i: number) => {
      const { image } = await decoder.decode({ frameIndex: i });
      const duration = (image.duration ?? 100_000) / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(image, 0, 0, w, h);
      image.close();
      return { data: ctx.getImageData(0, 0, w, h).data, duration };
    };

    const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
    const samples = Math.min(count, 8);
    const pool = new Uint8ClampedArray(w * h * 4 * samples);
    let transparentSource = false;
    for (let k = 0; k < samples; k++) {
      const { data } = await frame(Math.floor((k * count) / samples));
      pool.set(data, k * w * h * 4);
      if (!transparentSource) for (let i = 3; i < data.length; i += 4) if (data[i]! < 128) {
        transparentSource = true;
        break;
      }
    }
    const palette: number[][] = quantize(pool, cfg.colors - 1, { format: "rgb565" });
    const colors = palette.slice();
    const clear = palette.length;
    palette.push([0, 0, 0]);
    const shown = new Uint8ClampedArray(w * h * 4);
    const gif = GIFEncoder();
    let carry = 0;
    for (let i = 0; i < count; i++) {
      const { data, duration } = await frame(i);
      // dropping every other frame of a fast animation halves it while the motion still reads
      if (cfg.skip && count > 4 && duration < 60 && i % 2 === 1) {
        carry += duration;
        continue;
      }
      const index: Uint8Array = applyPalette(data, colors, "rgb565");
      for (let p = 0, o = 0; p < index.length; p++, o += 4) {
        if (data[o + 3]! < 128) {
          index[p] = clear;
          continue;
        }
        if (i > 0 && !transparentSource) {
          const dr = data[o]! - shown[o]!;
          const dg = data[o + 1]! - shown[o + 1]!;
          const db = data[o + 2]! - shown[o + 2]!;
          if (dr * dr + dg * dg + db * db <= cfg.fuzz) {
            index[p] = clear;
            continue;
          }
        }
        const c = palette[index[p]!]!;
        shown[o] = c[0]!;
        shown[o + 1] = c[1]!;
        shown[o + 2] = c[2]!;
      }
      // only the rectangle that changed is stored, the way gifsicle and ffmpeg write frames
      let [x0, y0, x1, y1] = [0, 0, w - 1, h - 1];
      if (i > 0 && !transparentSource) {
        [x0, y0, x1, y1] = [w, h, -1, -1];
        for (let y = 0; y < h; y++)
          for (let x = 0, p = y * w; x < w; x++, p++)
            if (index[p] !== clear) {
              if (x < x0) x0 = x;
              if (x > x1) x1 = x;
              if (y < y0) y0 = y;
              y1 = y;
            }
        if (x1 < 0) [x0, y0, x1, y1] = [0, 0, 0, 0];
      }
      const cw = x1 - x0 + 1;
      const ch = y1 - y0 + 1;
      let pixelsOut = index;
      if (cw !== w || ch !== h) {
        pixelsOut = new Uint8Array(cw * ch);
        for (let y = 0; y < ch; y++) pixelsOut.set(index.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + cw), y * cw);
      }
      const at = gif.bytesView().length;
      gif.writeFrame(pixelsOut, cw, ch, {
        palette: i === 0 ? palette : undefined,
        delay: Math.round(duration + carry),
        transparent: true,
        transparentIndex: clear,
        // keeping the previous frame is what lets unchanged pixels be skipped; transparent sources must clear instead
        dispose: transparentSource ? 2 : 1,
        repeat: i === 0 ? (Number.isFinite(repeat) ? Math.max(0, repeat) : 0) : undefined,
      });
      if (i > 0) {
        // gifenc always writes a frame at the origin; its descriptor follows the 8 byte control block
        const view = gif.bytesView();
        view[at + 9] = x0 & 0xff;
        view[at + 10] = x0 >> 8;
        view[at + 11] = y0 & 0xff;
        view[at + 12] = y0 >> 8;
      }
      carry = 0;
      progress((i + 1) / count);
    }
    gif.finish();
    return { buf: gif.bytes().buffer as ArrayBuffer, w, h };
  } finally {
    decoder.close();
  }
}

export async function compressGif(file: Blob, s: CompressSettings, progress: ProgressFn): Promise<CompressResult | null> {
  if (typeof ImageDecoder === "undefined") return null;
  const levels: CompressLevel[] = s.mode === "level" ? [s.level] : ["high", "balanced", "small"];
  let best: { buf: ArrayBuffer; w: number; h: number } | null = null;
  for (const [n, level] of levels.entries()) {
    const out = await encodeAnimated(file, GIF_LEVEL[level], s.max_side, (p) => progress((n + p) / levels.length, "compressing frames"));
    if (!out) return null;
    if (!best || out.buf.byteLength < best.buf.byteLength) best = out;
    if (s.mode === "level" || out.buf.byteLength <= s.target) break;
  }
  progress(1, "done");
  if (best!.buf.byteLength >= file.size) return { blob: file, ext: "gif", kept: true, missed: s.mode === "size" && file.size > s.target };
  return { blob: new Blob([best!.buf]), ext: "gif", width: best!.w, height: best!.h, missed: s.mode === "size" && best!.buf.byteLength > s.target };
}

const PACKAGE_LEVEL: Record<CompressLevel, { side: number; jpg: number; colors: number }> = {
  high: { side: 2560, jpg: 85, colors: 0 },
  balanced: { side: 1920, jpg: 75, colors: 256 },
  small: { side: 1280, jpg: 62, colors: 128 },
};

async function shrinkEntry(data: Uint8Array, name: string, cfg: (typeof PACKAGE_LEVEL)[CompressLevel]): Promise<Uint8Array> {
  const png = /\.png$/i.test(name);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(new Blob([data as BlobPart]), { premultiplyAlpha: "none" });
  } catch {
    return data;
  }
  // the document sets each image's display size, so fewer pixels never changes the layout
  const canvas = await render(bitmap, { max_side: cfg.side }, false);
  bitmap.close();
  const img = pixels(canvas);
  let out: ArrayBuffer;
  if (png) {
    // a palette would band photos, which keep their colours and only lose pixels
    const colors = looksLikePhoto(img) && !hasAlpha(img) ? 0 : cfg.colors;
    out = await encodePng(canvas, img, colors);
  } else {
    out = await encodeJpeg(img, cfg.jpg, isGray(img));
  }
  return out.byteLength < data.length * 0.95 ? new Uint8Array(out) : data;
}

/** Word, PowerPoint, Excel, OpenDocument and EPUB files are zips whose weight is almost always images. */
export async function compressPackage(file: Blob, ext: string, s: CompressSettings, progress: ProgressFn): Promise<CompressResult> {
  const { unzipSync, zipSync } = await import("fflate");
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new LocalUnsupported("this file is not a readable office document");
  }
  const media = Object.keys(entries).filter((n) => /\.(jpe?g|png)$/i.test(n) && entries[n]!.length > 24 * 1024);
  const levels: CompressLevel[] = s.mode === "level" ? [s.level] : ["high", "balanced", "small"];
  let best: Uint8Array | null = null;
  for (const [n, level] of levels.entries()) {
    const cfg = PACKAGE_LEVEL[level];
    const out: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {};
    let done = 0;
    for (const [name, data] of Object.entries(entries)) {
      // opendocument and epub readers require the mimetype entry first and stored
      if (name === "mimetype") out[name] = [data, { level: 0 }];
      else if (media.includes(name)) {
        out[name] = await shrinkEntry(data, name, cfg);
        progress((n + ++done / Math.max(1, media.length)) / levels.length, "compressing images");
      } else out[name] = data;
    }
    const zipped = zipSync(out, { level: 9 });
    if (!best || zipped.length < best.length) best = zipped;
    if (s.mode === "level" || zipped.length <= s.target) break;
  }
  progress(1, "done");
  if (best!.length >= file.size) return { blob: file, ext, kept: true, missed: s.mode === "size" && file.size > s.target };
  return { blob: new Blob([best! as BlobPart]), ext, missed: s.mode === "size" && best!.length > s.target };
}
