// a phone photo of a page into a flat scan: find the sheet, undo the perspective, clean up the paper

export type Pt = { x: number; y: number };
/** top-left, top-right, bottom-right, bottom-left, in 0..1 of the photo */
export type Quad = [Pt, Pt, Pt, Pt];
export type ScanFilter = "original" | "enhance" | "gray" | "bw";

export const FULL_QUAD: Quad = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function otsu(gray: Uint8Array): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of gray) hist[v]!++;
  const total = gray.length;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i]!;
  let sumB = 0;
  let wB = 0;
  let best = 0;
  let at = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]!;
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t]!;
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) (best = between), (at = t);
  }
  return at;
}

/**
 * Paper is usually the largest bright area in the photo: the photo is thresholded, the biggest
 * bright blob is kept, and its four extreme points are the corners.
 */
export function detectQuad(img: CanvasImageSource, w: number, h: number): Quad {
  const k = Math.min(1, 360 / Math.max(w, h));
  const sw = Math.max(8, Math.round(w * k));
  const sh = Math.max(8, Math.round(h * k));
  const c = canvas(sw, sh);
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.filter = "blur(2px)";
  ctx.drawImage(img, 0, 0, sw, sh);
  const px = ctx.getImageData(0, 0, sw, sh).data;
  const gray = new Uint8Array(sw * sh);
  for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4]! * 0.3 + px[i * 4 + 1]! * 0.59 + px[i * 4 + 2]! * 0.11) | 0;
  const t = otsu(gray);
  const label = new Int32Array(sw * sh);
  const stack = new Int32Array(sw * sh);
  let bestLabel = 0;
  let bestSize = 0;
  let next = 1;
  for (let i = 0; i < gray.length; i++) {
    if (label[i] || gray[i]! <= t) continue;
    let size = 0;
    let top = 0;
    stack[top++] = i;
    label[i] = next;
    while (top) {
      const p = stack[--top]!;
      size++;
      const x = p % sw;
      const y = (p / sw) | 0;
      const near = [x > 0 ? p - 1 : -1, x < sw - 1 ? p + 1 : -1, y > 0 ? p - sw : -1, y < sh - 1 ? p + sw : -1];
      for (const q of near) if (q >= 0 && !label[q] && gray[q]! > t) (label[q] = next), (stack[top++] = q);
    }
    if (size > bestSize) (bestSize = size), (bestLabel = next);
    next++;
  }
  // a blob too small or covering everything means there is no clear sheet: keep the whole photo
  if (bestSize < gray.length * 0.12 || bestSize > gray.length * 0.97) return inset(0.03);
  let tl = { s: Infinity, x: 0, y: 0 };
  let br = { s: -Infinity, x: 0, y: 0 };
  let tr = { s: -Infinity, x: 0, y: 0 };
  let bl = { s: Infinity, x: 0, y: 0 };
  for (let i = 0; i < label.length; i++) {
    if (label[i] !== bestLabel) continue;
    const x = i % sw;
    const y = (i / sw) | 0;
    if (x + y < tl.s) tl = { s: x + y, x, y };
    if (x + y > br.s) br = { s: x + y, x, y };
    if (x - y > tr.s) tr = { s: x - y, x, y };
    if (x - y < bl.s) bl = { s: x - y, x, y };
  }
  const n = (p: { x: number; y: number }): Pt => ({ x: (p.x + 0.5) / sw, y: (p.y + 0.5) / sh });
  return [n(tl), n(tr), n(br), n(bl)];
}

const inset = (m: number): Quad => [
  { x: m, y: m },
  { x: 1 - m, y: m },
  { x: 1 - m, y: 1 - m },
  { x: m, y: 1 - m },
];

/** Solves the 3x3 projective map that sends the unit square onto four points. */
function squareToQuad(q: Pt[]): number[] {
  const [p0, p1, p2, p3] = q as [Pt, Pt, Pt, Pt];
  const dx1 = p1.x - p2.x;
  const dx2 = p3.x - p2.x;
  const dy1 = p1.y - p2.y;
  const dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x;
  const sy = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (sx * dy2 - dx2 * sy) / den;
  const h = (dx1 * sy - sx * dy1) / den;
  return [p1.x - p0.x + g * p1.x, p3.x - p0.x + h * p3.x, p0.x, p1.y - p0.y + g * p1.y, p3.y - p0.y + h * p3.y, p0.y, g, h, 1];
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** The size the flattened page should have: the average of opposite edges, in photo pixels. */
export function quadSize(q: Quad, w: number, h: number): { w: number; h: number } {
  const P = q.map((p) => ({ x: p.x * w, y: p.y * h }));
  return { w: (dist(P[0]!, P[1]!) + dist(P[3]!, P[2]!)) / 2, h: (dist(P[0]!, P[3]!) + dist(P[1]!, P[2]!)) / 2 };
}

/** Every output pixel looks up where it came from in the photo and blends the four pixels around it. */
export function warp(img: CanvasImageSource, w: number, h: number, q: Quad, maxSide = 2400): HTMLCanvasElement {
  // the photo is read at most at a size a little above the output, to keep memory in check
  const size = quadSize(q, w, h);
  const k = Math.min(1, maxSide / Math.max(size.w, size.h));
  const ow = Math.max(16, Math.round(size.w * k));
  const oh = Math.max(16, Math.round(size.h * k));
  const rk = Math.min(1, (maxSide * 1.25) / Math.max(w, h));
  const rw = Math.round(w * rk);
  const rh = Math.round(h * rk);
  const src = canvas(rw, rh);
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  sctx.drawImage(img, 0, 0, rw, rh);
  const sp = sctx.getImageData(0, 0, rw, rh).data;
  const out = canvas(ow, oh);
  const octx = out.getContext("2d")!;
  const od = octx.createImageData(ow, oh);
  const dp = od.data;
  const m = squareToQuad(q.map((p) => ({ x: p.x * rw, y: p.y * rh })));
  for (let y = 0; y < oh; y++) {
    const v = (y + 0.5) / oh;
    for (let x = 0; x < ow; x++) {
      const u = (x + 0.5) / ow;
      const z = m[6]! * u + m[7]! * v + 1;
      let sx = (m[0]! * u + m[1]! * v + m[2]!) / z - 0.5;
      let sy = (m[3]! * u + m[4]! * v + m[5]!) / z - 0.5;
      sx = Math.max(0, Math.min(rw - 1.001, sx));
      sy = Math.max(0, Math.min(rh - 1.001, sy));
      const x0 = sx | 0;
      const y0 = sy | 0;
      const fx = sx - x0;
      const fy = sy - y0;
      const i00 = (y0 * rw + x0) * 4;
      const i10 = i00 + 4;
      const i01 = i00 + rw * 4;
      const i11 = i01 + 4;
      const o = (y * ow + x) * 4;
      for (let c = 0; c < 3; c++) {
        const top = sp[i00 + c]! + (sp[i10 + c]! - sp[i00 + c]!) * fx;
        const bot = sp[i01 + c]! + (sp[i11 + c]! - sp[i01 + c]!) * fx;
        dp[o + c] = top + (bot - top) * fy;
      }
      dp[o + 3] = 255;
    }
  }
  octx.putImageData(od, 0, 0);
  return out;
}

/** A heavily blurred copy is the paper without the ink, with its shadows and uneven light. */
function background(c: HTMLCanvasElement): Uint8ClampedArray {
  const small = canvas(Math.max(8, c.width / 8), Math.max(8, c.height / 8));
  const s = small.getContext("2d")!;
  s.filter = `blur(${Math.max(4, Math.round(Math.max(small.width, small.height) / 40))}px)`;
  s.drawImage(c, 0, 0, small.width, small.height);
  const big = canvas(c.width, c.height);
  const b = big.getContext("2d", { willReadFrequently: true })!;
  b.imageSmoothingQuality = "high";
  b.drawImage(small, 0, 0, c.width, c.height);
  return b.getImageData(0, 0, c.width, c.height).data;
}

export function applyFilter(c: HTMLCanvasElement, f: ScanFilter): HTMLCanvasElement {
  if (f === "original") return c;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  if (f === "gray") {
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11;
  } else {
    const bg = background(c);
    for (let i = 0; i < d.length; i += 4) {
      // dividing by the paper's own brightness makes it white everywhere, shadows included
      const r = Math.min(1, d[i]! / Math.max(1, bg[i]!));
      const g = Math.min(1, d[i + 1]! / Math.max(1, bg[i + 1]!));
      const b = Math.min(1, d[i + 2]! / Math.max(1, bg[i + 2]!));
      if (f === "bw") {
        const l = r * 0.3 + g * 0.59 + b * 0.11;
        d[i] = d[i + 1] = d[i + 2] = l < 0.78 ? 0 : 255;
      } else {
        // a contrast curve that pushes paper to white and keeps colour in the ink
        const curve = (v: number) => 255 * Math.min(1, Math.max(0, (v - 0.12) / 0.8) ** 1.6);
        d[i] = curve(r);
        d[i + 1] = curve(g);
        d[i + 2] = curve(b);
      }
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function loadPhoto(file: Blob): Promise<ImageBitmap> {
  return createImageBitmap(file, { imageOrientation: "from-image" });
}

export async function scanPage(bitmap: ImageBitmap, q: Quad, f: ScanFilter, rotate = 0): Promise<Blob> {
  let c = applyFilter(warp(bitmap, bitmap.width, bitmap.height, q), f);
  if (rotate % 360) {
    const r = ((rotate % 360) + 360) % 360;
    const turned = canvas(r === 180 ? c.width : c.height, r === 180 ? c.height : c.width);
    const t = turned.getContext("2d")!;
    t.translate(turned.width / 2, turned.height / 2);
    t.rotate((r * Math.PI) / 180);
    t.drawImage(c, -c.width / 2, -c.height / 2);
    c = turned;
  }
  const type = f === "bw" ? "image/png" : "image/jpeg";
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("The page could not be saved."))), type, 0.88));
}
