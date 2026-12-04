import { categoryOf } from "@/engine/formats";

const SIDE = 96;

async function bitmapThumb(source: ImageBitmapSource): Promise<string | null> {
  const bmp = await createImageBitmap(source, { resizeWidth: SIDE * 2, resizeQuality: "medium" });
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  canvas.getContext("2d")!.drawImage(bmp, 0, 0);
  bmp.close();
  return URL.createObjectURL(await canvas.convertToBlob({ type: "image/webp", quality: 0.75 }));
}

async function videoThumb(file: File): Promise<string | null> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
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
    URL.revokeObjectURL(url);
  }
}

/** Small preview images, produced lazily and never blocking the file list. */
export async function makeThumbnail(file: File, ext: string): Promise<string | null> {
  if (typeof OffscreenCanvas === "undefined") return null;
  try {
    const cat = categoryOf(ext);
    if (cat === "image" && ext !== "heic" && ext !== "tiff" && ext !== "svg" && file.size < 60e6) return await bitmapThumb(file);
    if (ext === "svg") return URL.createObjectURL(file);
    if (cat === "video") return await videoThumb(file);
    if (ext === "pdf") {
      const { pdfThumbnail } = await import("@/engine/pdf");
      const blob = await pdfThumbnail(file, 1, SIDE * 2);
      return blob ? URL.createObjectURL(blob) : null;
    }
  } catch {
    // a missing preview is never an error worth surfacing
  }
  return null;
}
