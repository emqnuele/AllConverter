/// <reference lib="webworker" />
// encoders shared by the image and pdf workers; each codec's wasm loads on first use

export async function encodeJpeg(img: ImageData, quality: number, gray = false): Promise<ArrayBuffer> {
  const { default: encode } = await import("@jsquash/jpeg/encode");
  return encode(img, {
    quality,
    progressive: true,
    optimize_coding: true,
    // 1 is mozjpeg's grayscale colour space, 3 is ycbcr
    color_space: gray ? 1 : 3,
    chroma_subsample: quality >= 90 ? 1 : 2,
  });
}

export async function encodeWebp(img: ImageData, quality: number, effort = 4): Promise<ArrayBuffer> {
  const { default: encode } = await import("@jsquash/webp/encode");
  return encode(img, { quality, method: effort, lossless: quality >= 100 ? 1 : 0, exact: 0, use_sharp_yuv: quality >= 85 ? 1 : 0 });
}

export async function encodeAvif(img: ImageData, quality: number, speed = 7): Promise<ArrayBuffer> {
  const { default: encode } = await import("@jsquash/avif/encode");
  return encode(img, { quality: Math.round(quality * 0.75), speed });
}

export async function optimisePng(png: ArrayBuffer, level = 2): Promise<ArrayBuffer> {
  const { optimise } = await import("@jsquash/oxipng");
  return optimise(png, { level, interlace: false, optimiseAlpha: true });
}

export function hasAlpha(img: ImageData): boolean {
  const d = img.data;
  for (let i = 3; i < d.length; i += 4) if (d[i]! < 255) return true;
  return false;
}

export function isGray(img: ImageData): boolean {
  const d = img.data;
  // a sparse sample is enough to tell a scan from a photo
  const step = Math.max(4, Math.floor(d.length / 4 / 50_000) * 4);
  for (let i = 0; i < d.length; i += step) if (Math.abs(d[i]! - d[i + 1]!) > 3 || Math.abs(d[i + 1]! - d[i + 2]!) > 3) return false;
  return true;
}

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const v = new DataView(out.buffer);
  v.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  let c = 0xffffffff;
  for (let i = 4; i < 8 + data.length; i++) c = CRC[(c ^ out[i]!) & 0xff]! ^ (c >>> 8);
  v.setUint32(8 + data.length, (c ^ 0xffffffff) >>> 0);
  return out;
}

/**
 * Lossy png in the spirit of pngquant: the image is reduced to a palette and written as an indexed png.
 * Screenshots and graphics usually shrink by 60 to 80 percent with no visible change.
 */
export async function encodePalettePng(img: ImageData, colors: number): Promise<ArrayBuffer> {
  const { quantize, applyPalette } = await import("gifenc");
  const { zlibSync } = await import("fflate");
  const alpha = hasAlpha(img);
  const format = alpha ? "rgba4444" : "rgb565";
  const palette: number[][] = quantize(img.data, colors, { format, oneBitAlpha: false });
  const index: Uint8Array = !alpha && looksLikePhoto(img) ? ditherIndex(img, palette) : applyPalette(img.data, palette, format);
  const { width: w, height: h } = img;
  const depth = palette.length <= 2 ? 1 : palette.length <= 4 ? 2 : palette.length <= 16 ? 4 : 8;
  const perByte = 8 / depth;
  const rowBytes = Math.ceil(w / perByte);
  const raw = new Uint8Array((rowBytes + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (rowBytes + 1) + 1;
    const row = y * w;
    if (depth === 8) raw.set(index.subarray(row, row + w), o);
    else
      for (let x = 0; x < w; x++) raw[o + Math.floor(x / perByte)]! |= index[row + x]! << (8 - depth * (1 + (x % perByte)));
  }
  const ihdr = new Uint8Array(13);
  const hv = new DataView(ihdr.buffer);
  hv.setUint32(0, w);
  hv.setUint32(4, h);
  ihdr[8] = depth;
  ihdr[9] = 3;
  const plte = new Uint8Array(palette.length * 3);
  palette.forEach((c, i) => plte.set([c[0]!, c[1]!, c[2]!], i * 3));
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("PLTE", plte)];
  if (alpha) {
    let last = -1;
    palette.forEach((c, i) => (c[3] ?? 255) < 255 && (last = i));
    if (last >= 0) parts.push(chunk("tRNS", new Uint8Array(palette.slice(0, last + 1).map((c) => c[3] ?? 255))));
  }
  parts.push(chunk("IDAT", zlibSync(raw, { level: 9 })), chunk("IEND", new Uint8Array()));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out.buffer;
}

/** Many distinct colours in a sample means a photo, where a bare palette would band. */
export function looksLikePhoto(img: ImageData): boolean {
  const d = img.data;
  const seen = new Set<number>();
  const step = Math.max(1, Math.floor(d.length / 4 / 40_000)) * 4;
  for (let i = 0; i < d.length; i += step) seen.add((d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!);
  return seen.size > 6000;
}

/** Floyd-Steinberg error diffusion against the palette, with a 565 cache so lookups stay cheap. */
function ditherIndex(img: ImageData, palette: number[][]): Uint8Array {
  const { width: w, height: h, data } = img;
  const out = new Uint8Array(w * h);
  const cache = new Int16Array(65536).fill(-1);
  const nearest = (r: number, g: number, b: number) => {
    const key = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3);
    let best = cache[key]!;
    if (best >= 0) return best;
    let dist = Infinity;
    for (let i = 0; i < palette.length; i++) {
      const p = palette[i]!;
      const dr = r - p[0]!;
      const dg = g - p[1]!;
      const db = b - p[2]!;
      // weights follow how sensitive the eye is to each channel
      const dd = 2 * dr * dr + 4 * dg * dg + 3 * db * db;
      if (dd < dist) {
        dist = dd;
        best = i;
      }
    }
    cache[key] = best;
    return best;
  };
  let cur = new Float32Array((w + 2) * 3);
  let next = new Float32Array((w + 2) * 3);
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const e = (x + 1) * 3;
      const r = clamp(data[i]! + cur[e]!);
      const g = clamp(data[i + 1]! + cur[e + 1]!);
      const b = clamp(data[i + 2]! + cur[e + 2]!);
      const idx = nearest(r | 0, g | 0, b | 0);
      out[y * w + x] = idx;
      const p = palette[idx]!;
      const err = [r - p[0]!, g - p[1]!, b - p[2]!];
      for (let c = 0; c < 3; c++) {
        // damping the error a little avoids the speckle full diffusion leaves in flat areas
        const v = err[c]! * 0.85;
        cur[e + 3 + c]! += (v * 7) / 16;
        next[e - 3 + c]! += (v * 3) / 16;
        next[e + c]! += (v * 5) / 16;
        next[e + 3 + c]! += v / 16;
      }
    }
    [cur, next] = [next, cur];
    next.fill(0);
  }
  return out;
}
