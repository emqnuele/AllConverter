/// <reference lib="webworker" />
import type { ImageOptions } from "../types";
import { LocalUnsupported } from "../types";
import { decodePsd, isPsd } from "./psd";
import { decodeRaw, isRaw } from "./rawPhoto";

export async function decode(input: Blob | ImageBitmap, ext: string): Promise<ImageBitmap> {
  if (input instanceof ImageBitmap) return input;
  if (ext === "heic" || ext === "heif") {
    try {
      return await createImageBitmap(input);
    } catch {
      // only safari decodes heic natively; elsewhere libheif runs as wasm
      const { heicTo } = await import("heic-to/csp");
      return heicTo({ blob: input, type: "bitmap" });
    }
  }
  if (isPsd(ext)) {
    return createImageBitmap(decodePsd(await input.arrayBuffer()));
  }
  if (isRaw(ext)) {
    return decodeRaw(input);
  }
  if (ext === "tiff" || ext === "tif") {
    const UTIF = (await import("utif2")).default;
    const buf = await input.arrayBuffer();
    const ifds = UTIF.decode(buf);
    const first = ifds[0];
    if (!first) throw new LocalUnsupported("empty tiff");
    UTIF.decodeImage(buf, first);
    const rgba = UTIF.toRGBA8(first);
    return createImageBitmap(new ImageData(new Uint8ClampedArray(rgba), first.width, first.height));
  }
  try {
    return await createImageBitmap(input, { imageOrientation: "from-image", premultiplyAlpha: "none" });
  } catch {
    throw new LocalUnsupported(`this browser cannot decode .${ext}`);
  }
}

export function fitSize(w: number, h: number, maxSide?: number): [number, number] {
  if (!maxSide || Math.max(w, h) <= maxSide) return [w, h];
  const k = maxSide / Math.max(w, h);
  return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

export async function render(bitmap: ImageBitmap, opts: ImageOptions, opaque: boolean): Promise<OffscreenCanvas> {
  let source: ImageBitmap = bitmap;
  const [tw, th] = fitSize(bitmap.width, bitmap.height, opts.max_side);
  if (tw !== bitmap.width) {
    // the browser's native high-quality resampler beats a single drawImage downscale
    source = await createImageBitmap(bitmap, { resizeWidth: tw, resizeHeight: th, resizeQuality: "high" });
  }
  const rotate = opts.rotate ?? 0;
  const swap = rotate === 90 || rotate === 270;
  const canvas = new OffscreenCanvas(swap ? th : tw, swap ? tw : th);
  const ctx = canvas.getContext("2d", { alpha: !opaque })!;
  if (opaque) {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.scale(opts.flip === "horizontal" ? -1 : 1, opts.flip === "vertical" ? -1 : 1);
  ctx.drawImage(source, -tw / 2, -th / 2, tw, th);
  if (source !== bitmap) source.close();
  if (opts.grayscale) {
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      d[i] = d[i + 1] = d[i + 2] = y;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.putImageData(img, 0, 0);
  }
  return canvas;
}

export function pixels(canvas: OffscreenCanvas): ImageData {
  return canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
}

