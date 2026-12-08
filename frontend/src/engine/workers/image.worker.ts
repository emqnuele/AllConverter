/// <reference lib="webworker" />
import * as Comlink from "comlink";
import type { CompressResult, CompressSettings, ImageOptions, ProgressFn, WorkerResult } from "../types";
import { LocalUnsupported } from "../types";
import { decode, pixels, render } from "./raster";
import { encodePsd } from "./psd";
import { compressGif, compressImage, compressPackage } from "./shrink";

function encodeBmp(img: ImageData): ArrayBuffer {
  const { width: w, height: h, data } = img;
  const row = Math.ceil((w * 3) / 4) * 4;
  const size = 54 + row * h;
  const buf = new ArrayBuffer(size);
  const v = new DataView(buf);
  v.setUint16(0, 0x424d);
  v.setUint32(2, size, true);
  v.setUint32(10, 54, true);
  v.setUint32(14, 40, true);
  v.setInt32(18, w, true);
  v.setInt32(22, h, true);
  v.setUint16(26, 1, true);
  v.setUint16(28, 24, true);
  v.setUint32(34, row * h, true);
  const out = new Uint8Array(buf);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * row;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      out[o++] = data[i + 2]!;
      out[o++] = data[i + 1]!;
      out[o++] = data[i]!;
    }
  }
  return buf;
}

async function encodeIco(bitmap: ImageBitmap): Promise<ArrayBuffer> {
  const sizes = [16, 32, 48, 64, 128, 256].filter((s) => s <= Math.max(bitmap.width, bitmap.height));
  if (!sizes.length) sizes.push(16);
  const images: Uint8Array[] = [];
  for (const s of sizes) {
    const c = new OffscreenCanvas(s, s);
    const ctx = c.getContext("2d")!;
    const k = Math.min(s / bitmap.width, s / bitmap.height);
    const w = bitmap.width * k;
    const h = bitmap.height * k;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, (s - w) / 2, (s - h) / 2, w, h);
    images.push(new Uint8Array(await (await c.convertToBlob({ type: "image/png" })).arrayBuffer()));
  }
  // ico with embedded png payloads is supported by every os since vista
  const header = 6 + 16 * images.length;
  const total = header + images.reduce((n, i) => n + i.length, 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint16(2, 1, true);
  v.setUint16(4, images.length, true);
  let offset = header;
  images.forEach((img, i) => {
    const s = sizes[i]!;
    const e = 6 + i * 16;
    out[e] = s >= 256 ? 0 : s;
    out[e + 1] = s >= 256 ? 0 : s;
    v.setUint16(e + 4, 1, true);
    v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, img.length, true);
    v.setUint32(e + 12, offset, true);
    out.set(img, offset);
    offset += img.length;
  });
  return out.buffer;
}

async function encodeGif(img: ImageData): Promise<ArrayBuffer> {
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const palette = quantize(img.data, 256, { format: "rgba4444" });
  const index = applyPalette(img.data, palette, "rgba4444");
  const gif = GIFEncoder();
  gif.writeFrame(index, img.width, img.height, { palette, transparent: true });
  gif.finish();
  return gif.bytes().buffer as ArrayBuffer;
}

async function encodePdf(canvas: OffscreenCanvas, quality: number): Promise<ArrayBuffer> {
  const { PDFDocument } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const jpg = await (await canvas.convertToBlob({ type: "image/jpeg", quality: quality / 100 })).arrayBuffer();
  const image = await doc.embedJpg(jpg);
  // 72dpi page units: the image keeps its pixel size at 150dpi
  const scale = 72 / 150;
  const page = doc.addPage([image.width * scale, image.height * scale]);
  page.drawImage(image, { x: 0, y: 0, width: page.getWidth(), height: page.getHeight() });
  return (await doc.save({ useObjectStreams: true })).buffer as ArrayBuffer;
}

const api = {
  async convert(
    input: Blob | ImageBitmap,
    srcExt: string,
    target: string,
    opts: ImageOptions,
    progress: ProgressFn,
  ): Promise<WorkerResult> {
    progress(0.05, "decoding");
    const bitmap = await decode(input, srcExt);
    const quality = opts.quality ?? 82;
    const opaque = ["jpg", "bmp", "pdf"].includes(target);
    progress(0.3, "processing");
    const canvas = await render(bitmap, opts, opaque);
    progress(0.5, "encoding");
    let data: ArrayBuffer | Blob;
    switch (target) {
      case "jpg": {
        const { default: encode } = await import("@jsquash/jpeg/encode");
        data = await encode(pixels(canvas), { quality, progressive: true, optimize_coding: true, chroma_subsample: quality >= 90 ? 1 : 2 });
        break;
      }
      case "webp": {
        const { default: encode } = await import("@jsquash/webp/encode");
        data = await encode(pixels(canvas), { quality, method: 4, lossless: quality >= 100 ? 1 : 0, exact: 0 });
        break;
      }
      case "avif": {
        const { default: encode } = await import("@jsquash/avif/encode");
        data = await encode(pixels(canvas), { quality: Math.round(quality * 0.75), speed: 7 });
        break;
      }
      case "png": {
        const png = await canvas.convertToBlob({ type: "image/png" });
        const megapixels = (canvas.width * canvas.height) / 1e6;
        if (quality < 100 && megapixels <= 12) {
          progress(0.7, "optimising");
          const { optimise } = await import("@jsquash/oxipng");
          data = await optimise(await png.arrayBuffer(), { level: 2, interlace: false, optimiseAlpha: true });
        } else {
          data = png;
        }
        break;
      }
      case "gif":
        data = await encodeGif(pixels(canvas));
        break;
      case "bmp":
        data = encodeBmp(pixels(canvas));
        break;
      case "tiff": {
        const UTIF = (await import("utif2")).default;
        const img = pixels(canvas);
        data = UTIF.encodeImage(new Uint8Array(img.data.buffer), img.width, img.height);
        break;
      }
      case "ico":
        data = await encodeIco(await createImageBitmap(canvas));
        break;
      case "psd": {
        const img = pixels(canvas);
        // one real layer rather than a locked background, so transparency survives and it can be moved at once
        data = encodePsd({ width: img.width, height: img.height, layers: [{ name: "Layer 1", image: img, left: 0, top: 0 }], composite: img }).buffer as ArrayBuffer;
        break;
      }
      case "pdf":
        data = await encodePdf(canvas, quality);
        break;
      default:
        throw new LocalUnsupported(`no local encoder for .${target}`);
    }
    bitmap.close();
    progress(1, "done");
    const blob = data instanceof Blob ? data : new Blob([data]);
    return { blob, width: canvas.width, height: canvas.height };
  },

  async compress(input: Blob | ImageBitmap, src: string, original: number, settings: CompressSettings, progress: ProgressFn): Promise<CompressResult> {
    if (src === "gif" && input instanceof Blob) {
      const animated = await compressGif(input, settings, progress);
      if (animated) return animated;
    }
    return compressImage(input, src, original, settings, progress);
  },

  compressPackage,

  /** Whether the picture decodes here; throws what decoding throws, LocalUnsupported included. */
  async probe(input: Blob, src: string): Promise<{ width: number; height: number }> {
    const bitmap = await decode(input, src);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  },

  /** A full-size, losslessly encoded copy of a format the page cannot display, for the before and after view. */
  async preview(input: Blob, src: string): Promise<Blob> {
    const bitmap = await decode(input, src);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return canvas.convertToBlob({ type: "image/png" });
  },
};

export type ImageWorkerApi = typeof api;
Comlink.expose(api);
