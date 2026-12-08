/// <reference lib="webworker" />
import * as Comlink from "comlink";
import { ensureFonts } from "../fonts";
import { renderEdit, renderParts, type ImageEdit } from "../imageEdit";
import { encodePsd, trimmed } from "./psd";
import { readMetadata, stripMetadata, type MetaReport } from "../metadata";
import type { ProgressFn } from "../types";
import { encodeAvif, encodeJpeg, encodeWebp, hasAlpha, optimisePng } from "./codecs";
import { decode } from "./raster";

export type StudioFormat = "jpg" | "png" | "webp" | "avif" | "psd";

export interface StudioOutput {
  blob: Blob;
  width: number;
  height: number;
  ext: StudioFormat | string;
  /** metadata was cut out without re-encoding */
  lossless?: boolean;
}

const api = {
  async render(file: Blob, ext: string, edit: ImageEdit, logo: Blob | null, format: StudioFormat, quality: number, progress: ProgressFn, matte: Blob | null = null, assets: Record<string, Blob> = {}): Promise<StudioOutput> {
    progress(0.05, "decoding");
    const assetEntries = await Promise.all(Object.entries(assets).map(async ([k, b]) => [k, await createImageBitmap(b)] as const));
    const [bitmap, logoBitmap, matteBitmap] = await Promise.all([
      decode(file, ext),
      logo ? createImageBitmap(logo) : null,
      matte && edit.background.mode !== "keep" ? createImageBitmap(matte) : null,
      edit.texts.length ? ensureFonts() : null,
    ]);
    progress(0.25, "editing");
    if (format === "psd") {
      const { composite, parts } = renderParts(bitmap, bitmap.width, bitmap.height, edit, { scale: 1, fullW: bitmap.width, fullH: bitmap.height, logo: logoBitmap, matte: matteBitmap, assets: Object.fromEntries(assetEntries) });
      bitmap.close();
      assetEntries.forEach(([, b]) => b.close());
      logoBitmap?.close();
      matteBitmap?.close();
      progress(0.6, "encoding");
      const W = composite.width;
      const H = composite.height;
      const layers = parts.flatMap((p) => {
        // every part covers the whole picture; a stray pixel of size difference is cut off, not stretched
        const c = new OffscreenCanvas(W, H);
        c.getContext("2d")!.drawImage(p.canvas, 0, 0);
        const cut = trimmed(c.getContext("2d")!.getImageData(0, 0, W, H));
        return cut ? [{ name: p.name, image: cut.image, left: cut.left, top: cut.top, opacity: p.opacity, blend: p.blend, hidden: p.hidden }] : [];
      });
      const psd = encodePsd({ width: W, height: H, layers, composite: composite.getContext("2d")!.getImageData(0, 0, W, H) });
      progress(1, "done");
      return { blob: new Blob([psd as Uint8Array<ArrayBuffer>], { type: "image/vnd.adobe.photoshop" }), width: W, height: H, ext: "psd" };
    }
    let out = renderEdit(bitmap, bitmap.width, bitmap.height, edit, { scale: 1, fullW: bitmap.width, fullH: bitmap.height, logo: logoBitmap, matte: matteBitmap, assets: Object.fromEntries(assetEntries) });
    bitmap.close();
    assetEntries.forEach(([, b]) => b.close());
    logoBitmap?.close();
    matteBitmap?.close();
    progress(0.6, "encoding");
    if (format === "jpg") {
      // jpeg has no transparency; white reads better than the black a raw encoder would give
      const flat = new OffscreenCanvas(out.width, out.height);
      const x = flat.getContext("2d")!;
      x.fillStyle = "#fff";
      x.fillRect(0, 0, flat.width, flat.height);
      x.drawImage(out, 0, 0);
      out = flat;
    }
    const img = out.getContext("2d")!.getImageData(0, 0, out.width, out.height);
    let data: ArrayBuffer | Blob;
    if (format === "jpg") data = await encodeJpeg(img, quality);
    else if (format === "webp") data = await encodeWebp(img, quality);
    else if (format === "avif") data = await encodeAvif(img, quality);
    else {
      const png = await out.convertToBlob({ type: "image/png" });
      data = (out.width * out.height) / 1e6 <= 16 ? await optimisePng(await png.arrayBuffer(), quality >= 95 ? 2 : 3) : png;
    }
    progress(1, "done");
    return { blob: data instanceof Blob ? data : new Blob([data], { type: `image/${format === "jpg" ? "jpeg" : format}` }), width: out.width, height: out.height, ext: format };
  },

  /** What a file gives away, plus its pixel size. */
  async inspect(file: Blob, ext: string): Promise<{ meta: MetaReport; alpha: boolean }> {
    const buf = await file.arrayBuffer();
    const meta = readMetadata(buf, ext);
    let alpha = false;
    if (ext === "png" || ext === "webp" || ext === "avif" || ext === "gif") {
      try {
        const bm = await createImageBitmap(file);
        const c = new OffscreenCanvas(Math.min(256, bm.width), Math.min(256, bm.height));
        c.getContext("2d")!.drawImage(bm, 0, 0, c.width, c.height);
        alpha = hasAlpha(c.getContext("2d")!.getImageData(0, 0, c.width, c.height));
        bm.close();
      } catch {
        alpha = false;
      }
    }
    return { meta, alpha };
  },

  /** Metadata cut out of the file, the picture copied byte for byte; null when the format can't be cleaned that way. */
  async strip(file: Blob, ext: string): Promise<Blob | null> {
    const out = stripMetadata(await file.arrayBuffer(), ext);
    return out ? new Blob([out as Uint8Array<ArrayBuffer>], { type: file.type }) : null;
  },
};

export type ImageStudioApi = typeof api;
Comlink.expose(api);
