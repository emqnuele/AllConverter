import { pools } from "@/engine";
import type { StudioImage } from "@/state/imageStudio";

/** large enough to judge sharpness on a big screen, small enough that every slider redraws at once */
export const PREVIEW_SIDE = 2048;
/** the sharper copy used once the view is zoomed past the screen-sized one */
export const DETAIL_SIDE = 4096;

export interface Preview {
  bitmap: ImageBitmap;
  fullW: number;
  fullH: number;
}

const NATIVE = new Set(["jpg", "png", "webp", "avif", "gif", "bmp"]);
const cache = new Map<string, Promise<Preview>>();

async function load(img: StudioImage, side: number): Promise<Preview> {
  let full: ImageBitmap;
  try {
    if (!NATIVE.has(img.ext)) throw new Error("decoded by the worker");
    full = await createImageBitmap(img.file, { imageOrientation: "from-image" });
  } catch {
    // heic, tiff and anything the page can't open are decoded once by the image worker
    const png = await pools.image.run((api) => api.preview(img.file, img.ext));
    full = await createImageBitmap(png);
  }
  const fullW = full.width;
  const fullH = full.height;
  const k = side / Math.max(fullW, fullH);
  if (k >= 1) return { bitmap: full, fullW, fullH };
  const bitmap = await createImageBitmap(full, { resizeWidth: Math.round(fullW * k), resizeHeight: Math.round(fullH * k), resizeQuality: "high" });
  full.close();
  return { bitmap, fullW, fullH };
}

/** A screen-sized copy of an image, kept for the few most recently viewed; only one sharper copy is kept at a time. */
export function previewOf(img: StudioImage, side = PREVIEW_SIDE): Promise<Preview> {
  const key = `${img.id}@${side}`;
  let p = cache.get(key);
  if (!p) {
    if (side > PREVIEW_SIDE) for (const k of [...cache.keys()]) if (!k.endsWith(`@${PREVIEW_SIDE}`)) cache.delete(k);
    p = load(img, side);
    cache.set(key, p);
    p.catch(() => cache.delete(key));
    if (cache.size > 6) cache.delete(cache.keys().next().value!);
  }
  return p;
}

export function forgetPreview(id: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(`${id}@`)) cache.delete(k);
}
