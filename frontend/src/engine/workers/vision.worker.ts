/// <reference lib="webworker" />
// pictures improved by small networks on the device: 4x upscaling with real-esrgan, the privacy blur of faces and
// licence plates, and mi-gan inpainting for the object eraser. Nothing leaves the browser.

import * as Comlink from "comlink";
import { ESRGAN, MIGAN } from "../aiModels";
import type { AiResult, BlurSettings, ProgressFn, UpscaleSettings } from "../types";
import { encodeJpeg, encodeWebp, hasAlpha } from "./codecs";
import { detect, hide, warmUp } from "./detect";
import { ModelSlot, openSession, type Loaded } from "./ort";
import { decode } from "./raster";

// the result of an upscale has to fit in memory as a canvas and its pixels at once
const MAX_OUT_PIXELS = 40_000_000;
// tiles with a margin the model sees but whose result is thrown away, so seams between tiles don't show
const TILE_GPU = 256;
const TILE_CPU = 128;
const MARGIN = 12;

const esrgan = new ModelSlot();
const migan = new ModelSlot();

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

async function encode(canvas: OffscreenCanvas, format: "png" | "jpg" | "webp"): Promise<Blob> {
  if (format === "png") return canvas.convertToBlob({ type: "image/png" });
  const img = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
  if (format === "jpg") return new Blob([await encodeJpeg(img, 90)], { type: "image/jpeg" });
  return new Blob([await encodeWebp(img, 90)], { type: "image/webp" });
}

/** The same family of format as the source where it can hold the result; otherwise PNG, which holds anything. */
function sameFormat(src: string): "png" | "jpg" | "webp" {
  if (src === "jpg" || src === "jpeg" || src === "heic" || src === "avif" || src === "dng" || src === "cr2" || src === "nef" || src === "arw") return "jpg";
  if (src === "webp") return "webp";
  return "png";
}

async function upscaleTile(l: Loaded, px: Uint8ClampedArray, w: number, h: number): Promise<Float32Array> {
  const plane = w * h;
  const data = new Float32Array(plane * 3);
  for (let i = 0; i < plane; i++) {
    data[i] = px[i * 4]! / 255;
    data[plane + i] = px[i * 4 + 1]! / 255;
    data[2 * plane + i] = px[i * 4 + 2]! / 255;
  }
  const input = new l.ort.Tensor("float32", data, [1, 3, h, w]);
  const out = await l.session.run({ input });
  input.dispose();
  const t = out.output!;
  const res = (await t.getData()) as Float32Array;
  t.dispose();
  return res;
}

const api = {
  /** Four times the pixels, drawn by a network that has learnt what detail looks like, in tiles so any size fits. */
  async upscale(file: Blob, src: string, s: UpscaleSettings, progress: ProgressFn): Promise<AiResult> {
    progress(0.01, "reading");
    const bitmap = await decode(file, src);
    const { width: W, height: H } = bitmap;
    const scale = s.scale;
    if (W * H * scale * scale > MAX_OUT_PIXELS) {
      bitmap.close();
      const max = Math.floor(Math.sqrt((MAX_OUT_PIXELS / (scale * scale)) * (W / H)));
      throw new Error(`This picture is too large to upscale ${scale}x in the browser. Resize it to about ${max} x ${Math.round((max * H) / W)} pixels first${scale === 4 ? ", or pick 2x" : ""}.`);
    }
    const source = new OffscreenCanvas(W, H);
    const sctx = source.getContext("2d", { willReadFrequently: true })!;
    sctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const alpha = hasAlpha(sctx.getImageData(0, 0, W, H));
    const out = new OffscreenCanvas(W * scale, H * scale);
    const octx = out.getContext("2d")!;
    octx.imageSmoothingQuality = "high";
    const piece = new OffscreenCanvas(1, 1);
    const pctx = piece.getContext("2d")!;

    await esrgan.run(
      "esrgan",
      true,
      (b) => openSession(ESRGAN, b, progress, [0.01, 0.12]),
      async (l) => {
        const tile = l.backend === "webgpu" ? TILE_GPU : TILE_CPU;
        const cols = Math.ceil(W / tile);
        const rows = Math.ceil(H / tile);
        let done = 0;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = c * tile;
            const y = r * tile;
            const w = Math.min(tile, W - x);
            const h = Math.min(tile, H - y);
            // the tile with its margin, clipped to the picture
            const x0 = Math.max(0, x - MARGIN);
            const y0 = Math.max(0, y - MARGIN);
            const x1 = Math.min(W, x + w + MARGIN);
            const y1 = Math.min(H, y + h + MARGIN);
            const tw = x1 - x0;
            const th = y1 - y0;
            const res = await upscaleTile(l, sctx.getImageData(x0, y0, tw, th).data, tw, th);
            const ow = tw * 4;
            const oh = th * 4;
            const img = new ImageData(ow, oh);
            const plane = ow * oh;
            for (let i = 0; i < plane; i++) {
              img.data[i * 4] = res[i]! * 255;
              img.data[i * 4 + 1] = res[plane + i]! * 255;
              img.data[i * 4 + 2] = res[2 * plane + i]! * 255;
              img.data[i * 4 + 3] = 255;
            }
            piece.width = ow;
            piece.height = oh;
            pctx.putImageData(img, 0, 0);
            // only the tile's own area is kept; at 2x it is scaled down from the 4x result as it is drawn
            const k = scale / 4;
            octx.drawImage(piece, (x - x0) * 4, (y - y0) * 4, w * 4, h * 4, x * scale, y * scale, w * 4 * k, h * 4 * k);
            done++;
            progress(0.12 + 0.83 * (done / (cols * rows)), "upscaling");
          }
        }
      },
    );
    if (alpha) {
      // the network sees colour only; transparency is carried over from the original, smoothly enlarged
      octx.globalCompositeOperation = "destination-in";
      octx.drawImage(source, 0, 0, W * scale, H * scale);
      octx.globalCompositeOperation = "source-over";
    }
    progress(0.96, "saving");
    const format = alpha && s.format === "jpg" ? "png" : s.format;
    const blob = await encode(out, format);
    progress(1, "done");
    return { blob, ext: format, width: W * scale, height: H * scale, note: `${W * scale} x ${H * scale}` };
  },

  /** Finds faces and number plates and hides them, in a photo. */
  async blurImage(file: Blob, src: string, s: BlurSettings, progress: ProgressFn): Promise<AiResult> {
    if (!s.faces && !s.plates) throw new Error("Choose faces, number plates or both.");
    progress(0.01, "reading");
    const bitmap = await decode(file, src);
    const { width: W, height: H } = bitmap;
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    await warmUp(s, (p, stage) => progress(0.02 + p * 0.4, stage));
    progress(0.45, "looking for faces and plates");
    const regions = await detect(canvas, W, H, { ...s, thorough: true });
    progress(0.85, "hiding");
    hide(ctx, regions, s.style, W, H);
    const format = sameFormat(src);
    const blob = await encode(canvas, format);
    const faces = regions.filter((r) => r.kind === "face").length;
    const plates = regions.length - faces;
    const parts = [s.faces ? plural(faces, "face") : null, s.plates ? plural(plates, "plate") : null].filter(Boolean);
    progress(1, "done");
    return { blob, ext: format, width: W, height: H, note: regions.length ? `${parts.join(", ")} hidden` : "Nothing found to hide" };
  },

  /** Where the boxes would go, for the page to show before anything is hidden. */
  async findRegions(file: Blob, src: string, s: BlurSettings) {
    const bitmap = await decode(file, src);
    try {
      return { width: bitmap.width, height: bitmap.height, regions: await detect(bitmap, bitmap.width, bitmap.height, { ...s, thorough: true }) };
    } finally {
      bitmap.close();
    }
  },

  /**
   * Paints over the masked area with what the network thinks was behind it. The mask is white where the picture goes,
   * at the picture's size. MI-GAN's pipeline crops around the mask, inpaints at 512 pixels and blends the result back.
   */
  async inpaint(image: ImageData, mask: Uint8Array, progress: ProgressFn): Promise<ImageData> {
    const { width: W, height: H } = image;
    const plane = W * H;
    const rgb = new Uint8Array(plane * 3);
    for (let i = 0; i < plane; i++) {
      rgb[i] = image.data[i * 4]!;
      rgb[plane + i] = image.data[i * 4 + 1]!;
      rgb[2 * plane + i] = image.data[i * 4 + 2]!;
    }
    // the model's mask keeps what is 255 and fills what is 0
    const keep = new Uint8Array(plane);
    for (let i = 0; i < plane; i++) keep[i] = mask[i]! > 127 ? 0 : 255;
    return migan.run(
      "migan",
      false,
      (b) => openSession(MIGAN, b, progress, [0, 0.7]),
      async (l) => {
        progress(0.75, "filling in");
        const a = new l.ort.Tensor("uint8", rgb, [1, 3, H, W]);
        const m = new l.ort.Tensor("uint8", keep, [1, 1, H, W]);
        const out = await l.session.run({ image: a, mask: m });
        a.dispose();
        m.dispose();
        const t = out.result!;
        const res = (await t.getData()) as Uint8Array;
        t.dispose();
        const img = new ImageData(W, H);
        for (let i = 0; i < plane; i++) {
          img.data[i * 4] = res[i]!;
          img.data[i * 4 + 1] = res[plane + i]!;
          img.data[i * 4 + 2] = res[2 * plane + i]!;
          img.data[i * 4 + 3] = image.data[i * 4 + 3]!;
        }
        progress(1, "done");
        return img;
      },
    );
  },
};

export type VisionWorkerApi = typeof api;
Comlink.expose(api);
