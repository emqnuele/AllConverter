// pictures and clips dropped into the studio live here, outside the store, so undo only ever copies their ids
import { rgbHex, toHsl } from "./color";
import type { MediaInfo } from "./types";

export interface Media extends MediaInfo {
  el: HTMLImageElement | HTMLVideoElement;
  url: string;
  file: File;
  /** the picture's main colours, most present first, for backgrounds that match it */
  palette: string[];
}

const store = new Map<string, Media>();
const subs = new Set<() => void>();
let seq = 0;

export const getMedia = (id: string | null | undefined) => (id ? store.get(id) : undefined);
export const allMedia = () => [...store.values()];
export function onMedia(f: () => void) {
  subs.add(f);
  return () => void subs.delete(f);
}

const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|webm|m4v|mkv)$/i.test(f.name);
export const acceptsMedia = (f: File) => isVideo(f) || f.type.startsWith("image/") || /\.(png|jpe?g|webp|avif|gif|svg|bmp|heic|heif)$/i.test(f.name);

/** `id` is given only when a saved project comes back, so its slides find their pictures again */
export async function addMedia(file: File, id = `m${Date.now().toString(36)}${(seq++).toString(36)}`): Promise<Media> {
  let src: Blob = file;
  if (/\.(heic|heif)$/i.test(file.name) || /heic|heif/.test(file.type)) {
    // libheif lives in the image worker; importing it here too would ship a second copy
    const { pools } = await import("../index");
    src = await pools.image.run((api) => api.preview(file, "heic"));
  }
  const url = URL.createObjectURL(src);
  let m: Media;
  if (isVideo(file)) {
    const v = document.createElement("video");
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = "auto";
    v.crossOrigin = "anonymous";
    v.src = url;
    await new Promise<void>((ok, bad) => {
      v.onloadeddata = () => ok();
      v.onerror = () => bad(new Error(`${file.name} could not be opened.`));
    });
    m = { id, kind: "video", name: file.name, w: v.videoWidth, h: v.videoHeight, duration: v.duration, el: v, url, file, palette: [] };
  } else {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    try {
      await img.decode();
    } catch {
      URL.revokeObjectURL(url);
      throw new Error(`${file.name} could not be opened.`);
    }
    m = { id, kind: "image", name: file.name, w: img.naturalWidth || 1200, h: img.naturalHeight || 800, el: img, url, file, palette: [] };
  }
  m.palette = paletteOf(m.el, m.w, m.h);
  store.set(id, m);
  subs.forEach((f) => f());
  return m;
}

export function dropMedia(id: string) {
  const m = store.get(id);
  if (!m) return;
  if (m.el instanceof HTMLVideoElement) m.el.pause();
  URL.revokeObjectURL(m.url);
  store.delete(id);
  subs.forEach((f) => f());
}

/** Picks the colours that cover most of the picture, ignoring near-greys unless the picture has nothing else. */
export function paletteOf(src: CanvasImageSource, w: number, h: number, n = 5): string[] {
  const s = 48;
  const c = document.createElement("canvas");
  c.width = s;
  c.height = Math.max(1, Math.round((s * h) / Math.max(1, w)));
  const x = c.getContext("2d", { willReadFrequently: true })!;
  try {
    x.drawImage(src, 0, 0, c.width, c.height);
  } catch {
    return ["#8a8fa3", "#2b2f3a", "#d9dbe3"];
  }
  const d = x.getImageData(0, 0, c.width, c.height).data;
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 128) continue;
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
    const e = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    e.n++;
    e.r += r;
    e.g += g;
    e.b += b;
    bins.set(key, e);
  }
  const all = [...bins.values()].sort((a, b) => b.n - a.n).map((e) => rgbHex([e.r / e.n, e.g / e.n, e.b / e.n]));
  const vivid = all.filter((col) => toHsl(col)[1] > 0.18);
  const out: string[] = [];
  for (const col of [...vivid, ...all]) {
    if (out.length >= n) break;
    const [h1, s1, l1] = toHsl(col);
    // two shades of the same hue read as one colour, so only one is kept
    if (out.every((o) => {
      const [h2, s2, l2] = toHsl(o);
      return Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2)) * Math.min(s1, s2) > 18 || Math.abs(l1 - l2) > 0.28;
    }))
      out.push(col);
  }
  while (out.length < 3) out.push(out[out.length - 1] ?? "#888888");
  return out;
}
