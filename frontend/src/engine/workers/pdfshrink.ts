/// <reference lib="webworker" />
import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, type PDFObject } from "pdf-lib";
import type { CompressLevel, CompressResult, CompressSettings, ProgressFn } from "../types";
import { LocalUnsupported } from "../types";
import { encodeJpeg } from "./codecs";

type Step = CompressLevel | "tiny";

// a4 at 150 dpi is about 1750 px tall, so "balanced" keeps scans readable at full zoom
const LEVEL: Record<Step, { side: number; q: number }> = {
  high: { side: 2480, q: 82 },
  balanced: { side: 1750, q: 70 },
  small: { side: 1240, q: 56 },
  tiny: { side: 900, q: 44 },
};

export const name = (o: PDFObject | undefined) => (o instanceof PDFName ? o.asString() : null);
export const num = (o: PDFObject | undefined) => (o instanceof PDFNumber ? o.asNumber() : null);

export function filters(dict: PDFDict, doc: PDFDocument): string[] {
  const f = doc.context.lookup(dict.get(PDFName.of("Filter")));
  if (f instanceof PDFName) return [f.asString()];
  if (f instanceof PDFArray) return f.asArray().map((x) => name(doc.context.lookup(x)) ?? "?");
  return [];
}

/** Channel count for colour spaces a jpeg can carry; cmyk, indexed and lab images are left alone. */
export function channels(dict: PDFDict, doc: PDFDocument): 1 | 3 | null {
  const cs = doc.context.lookup(dict.get(PDFName.of("ColorSpace")));
  const n = name(cs);
  if (n === "/DeviceRGB" || n === "/CalRGB") return 3;
  if (n === "/DeviceGray" || n === "/CalGray") return 1;
  if (cs instanceof PDFArray && name(cs.get(0)) === "/ICCBased") {
    const profile = doc.context.lookup(cs.get(1));
    const comps = profile instanceof PDFRawStream ? num(profile.dict.get(PDFName.of("N"))) : null;
    return comps === 1 ? 1 : comps === 3 ? 3 : null;
  }
  return null;
}

function paeth(a: number, b: number, c: number) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** Undoes png row filters, which pdf writers use as the flate predictor for images. */
function unpredict(data: Uint8Array, w: number, h: number, bpp: number): Uint8Array {
  const stride = w * bpp;
  const out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const type = data[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) {
      const raw = data[src + x]!;
      const a = x >= bpp ? out[row + x - bpp]! : 0;
      const b = y ? out[row - stride + x]! : 0;
      const c = x >= bpp && y ? out[row - stride + x - bpp]! : 0;
      out[row + x] = (raw + (type === 1 ? a : type === 2 ? b : type === 3 ? (a + b) >> 1 : type === 4 ? paeth(a, b, c) : 0)) & 0xff;
    }
  }
  return out;
}

export async function bitmapOf(stream: PDFRawStream, kind: string, w: number, h: number, comps: 1 | 3, doc: PDFDocument): Promise<ImageBitmap | null> {
  const bytes = stream.contents;
  if (kind === "/DCTDecode") return createImageBitmap(new Blob([bytes as BlobPart], { type: "image/jpeg" }));
  const { unzlibSync } = await import("fflate");
  let data: Uint8Array = kind === "raw" ? bytes : unzlibSync(bytes);
  const parms = doc.context.lookup(stream.dict.get(PDFName.of("DecodeParms")));
  const predictor = parms instanceof PDFDict ? num(parms.get(PDFName.of("Predictor"))) ?? 1 : 1;
  if (predictor >= 10) data = unpredict(data, w, h, comps);
  else if (predictor !== 1) return null;
  if (data.length < w * h * comps) return null;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, o = 0; i < w * h; i++, o += 4) {
    const s = i * comps;
    rgba[o] = data[s]!;
    rgba[o + 1] = data[comps === 3 ? s + 1 : s]!;
    rgba[o + 2] = data[comps === 3 ? s + 2 : s]!;
    rgba[o + 3] = 255;
  }
  return createImageBitmap(new ImageData(rgba, w, h));
}

async function shrinkImages(doc: PDFDocument, step: Step, progress: (p: number) => void): Promise<void> {
  const ctx = doc.context;
  const images: [PDFRef, PDFRawStream][] = [];
  const masks = new Set<PDFRef>();
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || name(obj.dict.get(PDFName.of("Subtype"))) !== "/Image") continue;
    images.push([ref, obj]);
    const smask = obj.dict.get(PDFName.of("SMask"));
    if (smask instanceof PDFRef) masks.add(smask);
  }
  const cfg = LEVEL[step];
  for (const [i, [ref, stream]] of images.entries()) {
    progress(i / images.length);
    const d = stream.dict;
    const w = num(d.get(PDFName.of("Width")));
    const h = num(d.get(PDFName.of("Height")));
    const f = filters(d, doc);
    const comps = channels(d, doc);
    // masks, colour keys and decode arrays depend on exact sample values that jpeg cannot keep
    if (masks.has(ref) || !w || !h || w * h < 50_000 || !comps || num(d.get(PDFName.of("BitsPerComponent"))) !== 8) continue;
    if (d.get(PDFName.of("ImageMask")) === PDFBool.True || d.has(PDFName.of("Decode")) || d.get(PDFName.of("Mask")) instanceof PDFArray) continue;
    // unfiltered samples are the biggest win of all: some writers store whole scans raw
    const kind = f.length === 0 ? "raw" : f.length === 1 ? f[0]! : "?";
    if (kind !== "raw" && kind !== "/DCTDecode" && kind !== "/FlateDecode") continue;
    let bitmap: ImageBitmap | null;
    try {
      bitmap = await bitmapOf(stream, kind, w, h, comps, doc);
    } catch {
      continue;
    }
    if (!bitmap) continue;
    const k = Math.min(1, cfg.side / Math.max(w, h));
    const nw = Math.max(1, Math.round(w * k));
    const nh = Math.max(1, Math.round(h * k));
    const canvas = new OffscreenCanvas(nw, nh);
    const c2d = canvas.getContext("2d")!;
    c2d.imageSmoothingQuality = "high";
    c2d.drawImage(bitmap, 0, 0, nw, nh);
    bitmap.close();
    const jpg = new Uint8Array(await encodeJpeg(c2d.getImageData(0, 0, nw, nh), cfg.q, comps === 1));
    if (jpg.length >= stream.contents.length * 0.9) continue;
    const dict: Record<string, PDFObject | string | number> = {
      Type: "XObject",
      Subtype: "Image",
      Width: nw,
      Height: nh,
      ColorSpace: d.get(PDFName.of("ColorSpace"))!,
      BitsPerComponent: 8,
      Filter: "DCTDecode",
    };
    for (const key of ["SMask", "Intent", "Interpolate"]) {
      const v = d.get(PDFName.of(key));
      if (v) dict[key] = v;
    }
    ctx.assign(ref, ctx.stream(jpg, dict as never));
  }
  progress(1);
}

export async function compressPdf(file: Blob, s: CompressSettings, progress: ProgressFn): Promise<CompressResult> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const steps: Step[] = s.mode === "level" ? [s.level] : ["high", "balanced", "small", "tiny"];
  let best: Uint8Array | null = null;
  for (const [n, step] of steps.entries()) {
    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(bytes, { updateMetadata: false });
    } catch {
      // encrypted or damaged files get another chance on the server
      throw new LocalUnsupported("pdf-lib cannot open this pdf");
    }
    await shrinkImages(doc, step, (p) => progress((n + p * 0.9) / steps.length, "compressing images"));
    const out = await doc.save({ useObjectStreams: true, addDefaultPage: false });
    if (!best || out.length < best.length) best = out;
    if (s.mode === "level" || out.length <= s.target) break;
  }
  progress(1, "done");
  if (best!.length >= file.size) return { blob: file, ext: "pdf", kept: true, missed: s.mode === "size" && file.size > s.target };
  return { blob: new Blob([best! as BlobPart], { type: "application/pdf" }), ext: "pdf", missed: s.mode === "size" && best!.length > s.target };
}
