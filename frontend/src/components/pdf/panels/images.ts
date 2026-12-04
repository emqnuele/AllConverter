import * as Comlink from "comlink";
import { pools } from "@/engine";
import { canonical, extOf } from "@/engine/formats";

export interface PdfImage {
  data: Blob;
  type: "png" | "jpg";
  width: number;
  height: number;
  url: string;
}

/** Any picture the browser or the image worker can read, as the jpeg or png pdf-lib embeds. */
export async function imageForPdf(file: File): Promise<PdfImage> {
  const ext = canonical(extOf(file.name));
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    const r = await pools.image.run((api) => api.convert(file, ext, "png", {}, Comlink.proxy(() => {})));
    bitmap = await createImageBitmap(r.blob);
  }
  const { width, height } = bitmap;
  let data: Blob = file;
  let type: "png" | "jpg" = ext === "jpg" ? "jpg" : "png";
  if (ext !== "jpg" && ext !== "png") {
    const canvas = new OffscreenCanvas(width, height);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
    data = await canvas.convertToBlob({ type: "image/png" });
    type = "png";
  }
  bitmap.close();
  return { data, type, width, height, url: URL.createObjectURL(data) };
}

export function pickImage(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}
