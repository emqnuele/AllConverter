// Photoshop documents, read and written on the device.
// Reading takes the merged picture every PSD carries for programs that don't understand layers.
// Writing makes a real layered document: each layer keeps its name, position, opacity, blend mode and
// transparency, so the file opens in Photoshop, Photopea, GIMP, Affinity and Krita ready to keep editing.

import { LocalUnsupported } from "../types";

export interface PsdLayer {
  name: string;
  /** the layer's own pixels, already cut to the part that has any */
  image: ImageData;
  left: number;
  top: number;
  /** 0 to 100 */
  opacity?: number;
  /** a canvas blend mode name; unknown ones become normal */
  blend?: string;
  hidden?: boolean;
}

export interface PsdDocument {
  width: number;
  height: number;
  /** bottom of the stack first, as Photoshop stores them */
  layers: PsdLayer[];
  /** the flattened picture, for viewers and thumbnails */
  composite: ImageData;
}

const BLEND_KEY: Record<string, string> = {
  normal: "norm", multiply: "mul ", screen: "scrn", overlay: "over", "soft-light": "sLit", "hard-light": "hLit",
  darken: "dark", lighten: "lite", "color-dodge": "div ", "color-burn": "idiv", difference: "diff", exclusion: "smud",
  hue: "hue ", saturation: "sat ", color: "colr", luminosity: "lum ",
};

/* ---------------------------------------------------------------- writing */

class Writer {
  private buf = new Uint8Array(1 << 16);
  private view = new DataView(this.buf.buffer);
  at = 0;
  private room(n: number) {
    if (this.at + n <= this.buf.length) return;
    let size = this.buf.length * 2;
    while (size < this.at + n) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.buf.subarray(0, this.at));
    this.buf = next;
    this.view = new DataView(next.buffer);
  }
  u8(v: number) {
    this.room(1);
    this.buf[this.at++] = v;
  }
  u16(v: number) {
    this.room(2);
    this.view.setUint16(this.at, v);
    this.at += 2;
  }
  i16(v: number) {
    this.room(2);
    this.view.setInt16(this.at, v);
    this.at += 2;
  }
  u32(v: number) {
    this.room(4);
    this.view.setUint32(this.at, v);
    this.at += 4;
  }
  i32(v: number) {
    this.room(4);
    this.view.setInt32(this.at, v);
    this.at += 4;
  }
  ascii(s: string) {
    for (let i = 0; i < s.length; i++) this.u8(s.charCodeAt(i) & 0xff);
  }
  bytes(b: Uint8Array) {
    this.room(b.length);
    this.buf.set(b, this.at);
    this.at += b.length;
  }
  /** reserves a 32 bit length, returns a function that fills it with the bytes written since */
  length(): () => void {
    const at = this.at;
    this.u32(0);
    return () => this.view.setUint32(at, this.at - at - 4);
  }
  pad(multiple: number, from: number) {
    while ((this.at - from) % multiple) this.u8(0);
  }
  done(): Uint8Array {
    return this.buf.slice(0, this.at);
  }
}

/** The most bytes PackBits can turn n bytes into: one header byte per 128 literals. */
const packBound = (n: number) => n + Math.ceil(n / 128);

/** PackBits, the run length coding PSD uses for every channel row; writes at `at` and returns where it stopped. */
export function packBits(src: Uint8Array, out: Uint8Array, at: number): number {
  const n = src.length;
  let i = 0;
  while (i < n) {
    // a run of at least 3 equal bytes is worth a repeat code
    let run = 1;
    while (i + run < n && run < 128 && src[i + run] === src[i]) run++;
    if (run >= 3) {
      out[at++] = 257 - run;
      out[at++] = src[i]!;
      i += run;
      continue;
    }
    const start = i;
    let lit = 0;
    while (i < n && lit < 128) {
      if (i + 2 < n && src[i] === src[i + 1] && src[i] === src[i + 2]) break;
      i++;
      lit++;
    }
    out[at++] = lit - 1;
    out.set(src.subarray(start, start + lit), at);
    at += lit;
  }
  return at;
}

/** One channel of a picture, RLE compressed row by row: the row byte counts, then the rows. */
function channelRle(img: ImageData, channel: number): { counts: Uint16Array; data: Uint8Array } {
  const { width: w, height: h, data } = img;
  const row = new Uint8Array(w);
  const counts = new Uint16Array(h);
  // a typed buffer that doubles when full: a plain array of numbers takes gigabytes on a large photo
  let out = new Uint8Array(Math.max(1024, packBound(w) * Math.min(h, 64)));
  let at = 0;
  for (let y = 0; y < h; y++) {
    const base = y * w * 4 + channel;
    for (let x = 0; x < w; x++) row[x] = data[base + x * 4]!;
    if (at + packBound(w) > out.length) {
      const next = new Uint8Array(Math.max(out.length * 2, at + packBound(w)));
      next.set(out.subarray(0, at));
      out = next;
    }
    const end = packBits(row, out, at);
    counts[y] = end - at;
    at = end;
  }
  return { counts, data: out.slice(0, at) };
}

function pascalName(w: Writer, name: string) {
  const start = w.at;
  const latin = name.replace(/[^\x20-\x7e]/g, "_").slice(0, 255);
  w.u8(latin.length);
  w.ascii(latin);
  w.pad(4, start);
}

function unicodeName(w: Writer, name: string) {
  w.ascii("8BIM");
  w.ascii("luni");
  const end = w.length();
  const start = w.at;
  w.u32(name.length);
  for (let i = 0; i < name.length; i++) w.u16(name.charCodeAt(i));
  w.pad(4, start);
  end();
}

/** A layered PSD: 8 bit RGB, every layer with its own transparency, RLE compressed like Photoshop's own files. */
export function encodePsd(doc: PsdDocument): Uint8Array {
  const { width, height } = doc;
  if (width > 30000 || height > 30000) throw new LocalUnsupported("a PSD can be at most 30000 pixels on a side");
  const w = new Writer();
  w.ascii("8BPS");
  w.u16(1);
  for (let i = 0; i < 6; i++) w.u8(0);
  w.u16(4);
  w.u32(height);
  w.u32(width);
  w.u16(8);
  w.u16(3); // rgb
  w.u32(0); // no colour mode data

  // image resources: 72 dpi, so print sizes match what the browser shows
  const res = w.length();
  w.ascii("8BIM");
  w.u16(0x03ed);
  w.u16(0); // empty pascal name, padded
  w.u32(16);
  w.u32(72 << 16);
  w.u16(1);
  w.u16(1);
  w.u32(72 << 16);
  w.u16(1);
  w.u16(1);
  res();

  // layer and mask information
  const lmi = w.length();
  const info = w.length();
  const infoStart = w.at;
  // negative: the first alpha channel of the merged picture is its transparency
  w.i16(-doc.layers.length);
  const encoded = doc.layers.map((l) => [3, 0, 1, 2].map((c) => channelRle(l.image, c)));
  doc.layers.forEach((l, li) => {
    const { image } = l;
    w.i32(l.top);
    w.i32(l.left);
    w.i32(l.top + image.height);
    w.i32(l.left + image.width);
    w.u16(4);
    [-1, 0, 1, 2].forEach((id, ci) => {
      const ch = encoded[li]![ci]!;
      w.i16(id);
      w.u32(2 + ch.counts.length * 2 + ch.data.length);
    });
    w.ascii("8BIM");
    w.ascii(BLEND_KEY[l.blend ?? "normal"] ?? "norm");
    w.u8(Math.round((Math.max(0, Math.min(100, l.opacity ?? 100)) / 100) * 255));
    w.u8(0);
    // bit 1 hides the layer, bit 3 says bit 4 is meaningful
    w.u8((l.hidden ? 2 : 0) | 8);
    w.u8(0);
    const extra = w.length();
    w.u32(0); // no layer mask
    w.u32(0); // no blending ranges
    pascalName(w, l.name);
    unicodeName(w, l.name);
    extra();
  });
  for (const chans of encoded)
    for (const ch of chans) {
      w.u16(1);
      for (const c of ch.counts) w.u16(c);
      w.bytes(ch.data);
    }
  w.pad(2, infoStart);
  info();
  w.u32(0); // no global layer mask
  lmi();

  // the merged picture, channels one after the other
  w.u16(1);
  const matted = onWhite(doc.composite);
  const merged = [0, 1, 2, 3].map((c) => channelRle(matted, c));
  for (const ch of merged) for (const c of ch.counts) w.u16(c);
  for (const ch of merged) w.bytes(ch.data);
  return w.done();
}

/** The merged picture as photoshop stores it, flattened on white with the transparency kept alongside. */
function onWhite(img: ImageData): ImageData {
  const out = new ImageData(img.width, img.height);
  const s = img.data;
  const d = out.data;
  for (let o = 0; o < s.length; o += 4) {
    const a = s[o + 3]! / 255;
    const white = 255 * (1 - a);
    d[o] = s[o]! * a + white;
    d[o + 1] = s[o + 1]! * a + white;
    d[o + 2] = s[o + 2]! * a + white;
    d[o + 3] = s[o + 3]!;
  }
  return out;
}

/** The part of a layer that has any pixels, so empty margins aren't stored. */
export function trimmed(img: ImageData): { image: ImageData; left: number; top: number } | null {
  const { width: w, height: h, data } = img;
  let x0 = w;
  let y0 = h;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++)
      if (data[row + x * 4 + 3]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        y1 = y;
      }
  }
  if (x1 < 0) return null;
  const cw = x1 - x0 + 1;
  const ch = y1 - y0 + 1;
  if (cw === w && ch === h) return { image: img, left: 0, top: 0 };
  const out = new ImageData(cw, ch);
  for (let y = 0; y < ch; y++) out.data.set(data.subarray(((y + y0) * w + x0) * 4, ((y + y0) * w + x1 + 1) * 4), y * cw * 4);
  return { image: out, left: x0, top: y0 };
}

/* ---------------------------------------------------------------- reading */

function unpackBits(src: Uint8Array, at: number, out: Uint8Array, outAt: number, count: number): number {
  let o = outAt;
  const end = outAt + count;
  while (o < end && at < src.length) {
    const n = src[at++]!;
    if (n < 128) {
      const len = n + 1;
      // a damaged file must not write past the row's place in the plane
      out.set(src.subarray(at, at + Math.min(len, end - o)), o);
      at += len;
      o += len;
    } else if (n > 128) {
      const len = 257 - n;
      out.fill(src[at++]!, o, Math.min(end, o + len));
      o += len;
    }
  }
  return at;
}

/** false when photoshop saved without "maximize compatibility", which leaves the merged picture blank */
function hasMergedPicture(v: DataView, from: number, end: number): boolean {
  let at = from;
  while (at + 12 <= end) {
    at += 4; // signature, 8BIM or another vendor's
    const id = v.getUint16(at);
    at += 2;
    const nameLen = v.getUint8(at);
    at += (nameLen + 2) & ~1; // pascal name padded to an even size, length byte included
    if (at + 4 > end) break;
    const size = v.getUint32(at);
    at += 4;
    if (id === 0x0421 && size >= 5 && at + 5 <= end) return v.getUint8(at + 4) !== 0;
    at += (size + 1) & ~1;
  }
  return true;
}

/** The merged picture of a PSD (or PSB) as RGBA; layered files carry one for exactly this purpose. */
export function decodePsd(buffer: ArrayBuffer): ImageData {
  const b = new Uint8Array(buffer);
  const v = new DataView(buffer);
  if (b.length < 26 || v.getUint32(0) !== 0x38425053) throw new LocalUnsupported("not a Photoshop file");
  const version = v.getUint16(4);
  if (version !== 1 && version !== 2) throw new LocalUnsupported("unknown PSD version");
  const big = version === 2;
  const channels = v.getUint16(12);
  const height = v.getUint32(14);
  const width = v.getUint32(18);
  const depth = v.getUint16(22);
  const mode = v.getUint16(24);
  if (depth !== 8 && depth !== 16) throw new LocalUnsupported(`${depth} bit PSD files are converted on the server`);
  if (![1, 3, 4, 2, 8].includes(mode)) throw new LocalUnsupported("this PSD colour mode is converted on the server");
  let at = 26;
  const colorLen = v.getUint32(at);
  const palette = b.subarray(at + 4, at + 4 + colorLen);
  at += 4 + colorLen;
  const resLen = v.getUint32(at);
  if (!hasMergedPicture(v, at + 4, Math.min(b.length, at + 4 + resLen))) {
    throw new LocalUnsupported("this PSD was saved without its merged picture, so it is flattened on the server");
  }
  at += 4 + resLen;
  // the layer section tells whether the merged picture's first extra channel is its transparency
  const lmiLen = big ? Number(v.getBigUint64(at)) : v.getUint32(at);
  const lmiStart = at + (big ? 8 : 4);
  let mergedAlpha = false;
  if (lmiLen > 0) {
    const layerLen = big ? Number(v.getBigUint64(lmiStart)) : v.getUint32(lmiStart);
    if (layerLen > 0) mergedAlpha = v.getInt16(lmiStart + (big ? 8 : 4)) < 0;
  }
  at = lmiStart + lmiLen;
  const compression = v.getUint16(at);
  at += 2;
  const bpc = depth / 8;
  const rowBytes = width * bpc;
  const plane = rowBytes * height;
  const used = Math.min(channels, mode === 3 ? 4 : mode === 4 ? 5 : 2);
  const planes = new Uint8Array(plane * used);
  if (compression === 0) {
    planes.set(b.subarray(at, at + plane * used));
  } else if (compression === 1) {
    const countSize = big ? 4 : 2;
    const counts = channels * height;
    let data = at + counts * countSize;
    for (let c = 0; c < used; c++)
      for (let y = 0; y < height; y++) {
        const idx = c * height + y;
        const len = big ? v.getUint32(at + idx * 4) : v.getUint16(at + idx * 2);
        unpackBits(b, data, planes, c * plane + y * rowBytes, rowBytes);
        data += len;
      }
  } else throw new LocalUnsupported("zip compressed PSD files are converted on the server");

  const out = new ImageData(width, height);
  const d = out.data;
  const px = (c: number, i: number) => planes[c * plane + i * bpc]!;
  const n = width * height;
  const colorChannels = mode === 3 ? 3 : mode === 4 ? 4 : 1;
  // a flat file written without a layer section keeps its transparency in the first extra channel too
  const alpha = channels > colorChannels && (mergedAlpha || lmiLen === 0);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    if (mode === 3) {
      d[o] = px(0, i);
      d[o + 1] = px(1, i);
      d[o + 2] = px(2, i);
    } else if (mode === 4) {
      // photoshop stores cmyk inverted: 255 is no ink
      const k = px(3, i) / 255;
      d[o] = px(0, i) * k;
      d[o + 1] = px(1, i) * k;
      d[o + 2] = px(2, i) * k;
    } else if (mode === 2) {
      const p = px(0, i);
      d[o] = palette[p] ?? 0;
      d[o + 1] = palette[256 + p] ?? 0;
      d[o + 2] = palette[512 + p] ?? 0;
    } else {
      d[o] = d[o + 1] = d[o + 2] = px(0, i);
    }
    const a = alpha && used > colorChannels ? px(colorChannels, i) : 255;
    d[o + 3] = a;
    // photoshop stores the merged picture flattened on white; the white is taken back out of see-through pixels
    if (a < 255 && a > 0 && mode !== 4) {
      const white = 255 * (1 - a / 255);
      for (let c = 0; c < 3; c++) d[o + c] = ((d[o + c]! - white) * 255) / a;
    }
  }
  return out;
}

export const isPsd = (ext: string) => ext === "psd" || ext === "psb";
