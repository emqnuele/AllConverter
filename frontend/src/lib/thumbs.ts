import { categoryOf } from "@/engine/formats";

const SIDE = 96;
// decoding hundreds of full-size photos at once exhausts memory, so previews take turns
const CONCURRENCY = 3;
const TIMEOUT_MS = 8000;

let active = 0;
const waiting: (() => void)[] = [];

async function limited<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= CONCURRENCY) await new Promise<void>((r) => waiting.push(r));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("preview timed out")), TIMEOUT_MS))]);
}

async function bitmapThumb(source: ImageBitmapSource): Promise<string | null> {
  const bmp = await createImageBitmap(source, { resizeWidth: SIDE * 2, resizeQuality: "medium" });
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  return URL.createObjectURL(await canvas.convertToBlob({ type: "image/webp", quality: 0.75 }));
}

async function videoThumb(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  const video = document.createElement("video");
  try {
    video.muted = true;
    video.preload = "metadata";
    video.src = url;
    await new Promise<void>((res, rej) => {
      video.onloadeddata = () => res();
      video.onerror = () => rej(new Error("no preview"));
    });
    video.currentTime = Math.min(1, (video.duration || 2) / 3);
    await new Promise<void>((res) => (video.onseeked = () => res()));
    return await bitmapThumb(video);
  } finally {
    // browsers cap live media players; an element that keeps its source holds a decoder until gc
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

async function render(file: File, ext: string): Promise<string | null> {
  const cat = categoryOf(ext);
  if (cat === "image" && ext !== "heic" && ext !== "tiff" && file.size < 60e6) return bitmapThumb(file);
  if (cat === "video") return videoThumb(file);
  if (ext === "pdf") {
    const { pdfThumbnail } = await import("@/engine/pdf");
    const blob = await pdfThumbnail(file, 1, SIDE * 2);
    return blob ? URL.createObjectURL(blob) : null;
  }
  return null;
}

/** Small preview images, produced lazily and never blocking the file list. */
export async function makeThumbnail(file: File, ext: string): Promise<string | null> {
  if (typeof OffscreenCanvas === "undefined") return null;
  if (ext === "svg") return URL.createObjectURL(file);
  const cat = categoryOf(ext);
  if (cat !== "image" && cat !== "video" && ext !== "pdf") return null;
  try {
    return await limited(() => withTimeout(render(file, ext)));
  } catch {
    // a missing preview is never an error worth surfacing
    return null;
  }
}
