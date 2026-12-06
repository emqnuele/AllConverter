// one frame of the edited video, drawn the same way by the live preview and by the encoder so what plays is what saves
import { applyLayers, applyTexts, type Layer, type Rect, type TextLayer } from "./imageEdit";
import { defaultLook, paintShader, shaderDef, type ShaderLook } from "./shaderBackdrops";
import { BACKDROPS, isPlainStyle, trackAt, zoomView, type Backdrop, type FrameStyle, type Highlight, type Track, type Zoom } from "./videoSmart";

export type AnimKind = "none" | "fade" | "left" | "right" | "up" | "down" | "pop" | "spin" | "drop";

/** how an overlay arrives, leaves and travels while it is on screen */
export interface Anim {
  in?: AnimKind;
  out?: AnimKind;
  /** seconds each of the entrance and exit takes */
  len?: number;
  /** where the overlay ends up when it leaves: a second keyframe it glides to over its whole time */
  end?: { x: number; y: number; scale: number; rotate: number } | null;
}

/** a text layer that shows between two moments of the source */
export interface VideoText extends TextLayer {
  from: number;
  to: number;
  anim?: Anim;
}

/** a picture, shape or gradient that shows between two moments of the source */
export interface VideoLayer extends Layer {
  from: number;
  to: number;
  anim?: Anim;
}

export const ANIMS: { id: AnimKind; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fade", label: "Fade" },
  { id: "left", label: "Slide in from left" },
  { id: "right", label: "Slide in from right" },
  { id: "up", label: "Rise" },
  { id: "down", label: "Fall in" },
  { id: "pop", label: "Pop" },
  { id: "spin", label: "Spin" },
  { id: "drop", label: "Drop and bounce" },
];

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t: number) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2);
const easeOutBounce = (t: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};

/** An overlay with its own entrance or exit has no default fade. */
const hasAnim = (a: Anim | undefined) => Boolean(a && ((a.in && a.in !== "none") || (a.out && a.out !== "none")));

/** The pose of an overlay at a moment: offsets in fractions of the frame, a size factor, a turn and its own visibility. */
export function poseAt(a: Anim | undefined, from: number, to: number, at: number, x: number, y: number, rotate: number) {
  const pose = { x, y, scale: 1, rotate, alpha: null as number | null };
  if (!a) return pose;
  const len = Math.max(0.05, Math.min(a.len ?? 0.6, (to - from) / 2));
  // travel between the two keyframes, smooth at both ends
  if (a.end) {
    const k = Math.max(0, Math.min(1, (at - from) / Math.max(0.01, to - from)));
    const e = k * k * (3 - 2 * k);
    pose.x = x + (a.end.x - x) * e;
    pose.y = y + (a.end.y - y) * e;
    pose.scale *= 1 + (a.end.scale - 1) * e;
    pose.rotate = rotate + (a.end.rotate - rotate) * e;
  }
  const apply = (kind: AnimKind | undefined, p: number, leaving: boolean) => {
    if (!kind || kind === "none" || p >= 1) return;
    const sign = leaving ? 1 : -1;
    // arriving eases out from the offset; leaving mirrors it, speeding up as it goes
    const e = leaving ? Math.pow(1 - p, 3) : 1 - easeOut(p);
    const soft = Math.min(1, p * 2);
    const prev = pose.alpha ?? 1;
    switch (kind) {
      case "fade":
        pose.alpha = prev * p;
        break;
      case "left":
        pose.x += sign * 0.35 * e;
        pose.alpha = prev * soft;
        break;
      case "right":
        pose.x -= sign * 0.35 * e;
        pose.alpha = prev * soft;
        break;
      case "up":
        pose.y -= sign * 0.25 * e;
        pose.alpha = prev * soft;
        break;
      case "down":
        pose.y += sign * 0.25 * e;
        pose.alpha = prev * soft;
        break;
      case "pop":
        pose.scale *= leaving ? Math.max(0, 1 - e) : Math.max(0, easeOutBack(p));
        pose.alpha = prev * Math.min(1, p * 3);
        break;
      case "spin":
        pose.rotate += sign * -180 * e;
        pose.scale *= Math.max(0, leaving ? 1 - e : easeOut(p));
        pose.alpha = prev * soft;
        break;
      case "drop":
        pose.y += leaving ? e * 0.5 : -0.5 * (1 - easeOutBounce(p));
        pose.alpha = prev * Math.min(1, p * 4);
        break;
    }
  };
  apply(a.in, (at - from) / len, false);
  apply(a.out, (to - at) / len, true);
  return pose;
}

/** what shows around the picture: a blur of it, a colour, a gradient by id (`g:`) or a picture by asset key (`i:`) */
export type CanvasFill = "blur" | "black" | "white" | `#${string}` | `g:${string}` | `i:${string}` | `s:${string}`;

/** a slow push or pull over the whole video, like the Ken Burns effect */
export interface Motion {
  /** 1 is the whole frame, 2 shows the middle quarter */
  zoomFrom: number;
  zoomTo: number;
  /** where the zoomed window sits, -1 to 1 either side of the centre */
  panFromX: number;
  panFromY: number;
  panToX: number;
  panToY: number;
}

export const NO_MOTION: Motion = { zoomFrom: 1, zoomTo: 1, panFromX: 0, panFromY: 0, panToX: 0, panToY: 0 };
export const isNoMotion = (m: Motion) => m.zoomFrom === 1 && m.zoomTo === 1 && !m.panFromX && !m.panFromY && !m.panToX && !m.panToY;

/** green screen: pixels near a colour become see-through */
export interface ChromaKey {
  enabled: boolean;
  color: string;
  /** 0 to 100, how far from the key colour still counts as background */
  tolerance: number;
  /** 0 to 100, the soft edge between kept and removed */
  softness: number;
  /** what shows behind the subject */
  backdrop: string;
}

export const NO_KEY: ChromaKey = { enabled: false, color: "#00b140", tolerance: 38, softness: 22, backdrop: "#000000" };

export type DipKind = "none" | "black" | "white" | "flash" | "wipe" | "defocus" | "hitchcock";

/** how the picture passes through a cut between two clips */
export interface Dip {
  kind: DipKind;
  /** seconds, centred on the cut */
  length: number;
  /** 0 to 100: how bright a flash gets or how far a defocus blurs */
  strength?: number;
  /** where a hitchcock transition starts: the highlights burn to white, or the shadows swallow the frame */
  from?: "lights" | "shadows";
}

export type FxKind = "quantize" | "mono" | "sepia" | "invert" | "pixelate" | "blur";

/** a look applied to one stretch of the source only, without touching the footage */
export interface RangeEffect {
  id: string;
  kind: FxKind;
  from: number;
  to: number;
  /** 0 to 100: how strong it is, or for pixelate and blur how big */
  amount: number;
  /** a palette id, for quantize */
  palette?: string;
  /** ordered dithering between the palette's colours, for quantize */
  dither?: boolean;
}

export const FX_KINDS: { id: FxKind; label: string; amount: number }[] = [
  { id: "quantize", label: "Palette", amount: 100 },
  { id: "mono", label: "Black and white", amount: 100 },
  { id: "sepia", label: "Sepia", amount: 85 },
  { id: "invert", label: "Invert", amount: 100 },
  { id: "pixelate", label: "Pixelate", amount: 30 },
  { id: "blur", label: "Blur", amount: 40 },
];

export const PALETTES: { id: string; label: string; colors: string[] }[] = [
  { id: "pocket", label: "Pocket green", colors: ["#0f380f", "#306230", "#8bac0f", "#9bbc0f"] },
  { id: "neon", label: "Neon four", colors: ["#000000", "#55ffff", "#ff55ff", "#ffffff"] },
  { id: "news", label: "Newsprint", colors: ["#1a1a1a", "#f4efe3"] },
  { id: "sunset", label: "Sunset", colors: ["#1b0f2e", "#5b2a6e", "#c2416b", "#f28c45", "#ffd56b"] },
  { id: "ocean", label: "Deep sea", colors: ["#03122b", "#0b3d6b", "#1f7a8c", "#7fc8c8", "#e6f4f1"] },
  { id: "retro", label: "Retro sixteen", colors: ["#0b0b12", "#2b2d42", "#5c6784", "#a7b0c8", "#f2f4f8", "#7a1f2b", "#d1495b", "#f08a4b", "#edae49", "#f9e07f", "#2e6f40", "#66a182", "#00798c", "#30a9de", "#6d3b8e", "#c38ed6"] },
];

export const fxLabel = (e: Pick<RangeEffect, "kind" | "palette">) =>
  e.kind === "quantize" ? (PALETTES.find((p) => p.id === e.palette)?.label ?? "Palette") : (FX_KINDS.find((k) => k.id === e.kind)?.label ?? e.kind);

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16 - 0.5);
const luts = new Map<string, Uint8Array>();

/** Nearest palette entry for every colour at five bits a channel, worked out once per palette. */
function paletteLut(id: string, rgb: [number, number, number][]): Uint8Array {
  let lut = luts.get(id);
  if (lut) return lut;
  lut = new Uint8Array(32768);
  for (let i = 0; i < 32768; i++) {
    const r = ((i >> 10) & 31) * 8.226;
    const g = ((i >> 5) & 31) * 8.226;
    const b = (i & 31) * 8.226;
    let best = 0;
    let dist = Infinity;
    rgb.forEach(([pr, pg, pb], j) => {
      // weighted like the eye, so greens and lightness count most
      const d = 0.3 * (r - pr) ** 2 + 0.59 * (g - pg) ** 2 + 0.11 * (b - pb) ** 2;
      if (d < dist) {
        dist = d;
        best = j;
      }
    });
    lut[i] = best;
  }
  luts.set(id, lut);
  return lut;
}

/** Recolours pixels in place for the effects that work pixel by pixel. */
export function fxPixels(img: ImageData, fx: RangeEffect) {
  const d = img.data;
  const k = Math.max(0, Math.min(1, fx.amount / 100));
  if (fx.kind === "quantize") {
    const pal = PALETTES.find((p) => p.id === fx.palette) ?? PALETTES[0]!;
    const rgb = pal.colors.map(hexToRgb);
    const lut = paletteLut(pal.id, rgb);
    const spread = fx.dither === false ? 0 : 255 / Math.max(2, pal.colors.length - 1);
    const w = img.width;
    for (let i = 0, p = 0; i < d.length; i += 4, p++) {
      const o = spread ? BAYER[((Math.floor(p / w) & 3) << 2) | (p % w & 3)]! * spread : 0;
      const r = Math.max(0, Math.min(255, d[i]! + o));
      const g = Math.max(0, Math.min(255, d[i + 1]! + o));
      const b = Math.max(0, Math.min(255, d[i + 2]! + o));
      const c = rgb[lut[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)]!]!;
      d[i] = d[i]! + (c[0] - d[i]!) * k;
      d[i + 1] = d[i + 1]! + (c[1] - d[i + 1]!) * k;
      d[i + 2] = d[i + 2]! + (c[2] - d[i + 2]!) * k;
    }
    return;
  }
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    let nr = r;
    let ng = g;
    let nb = b;
    if (fx.kind === "mono") nr = ng = nb = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    else if (fx.kind === "sepia") {
      nr = Math.min(255, 0.393 * r + 0.769 * g + 0.189 * b);
      ng = Math.min(255, 0.349 * r + 0.686 * g + 0.168 * b);
      nb = Math.min(255, 0.272 * r + 0.534 * g + 0.131 * b);
    } else if (fx.kind === "invert") {
      nr = 255 - r;
      ng = 255 - g;
      nb = 255 - b;
    }
    d[i] = r + (nr - r) * k;
    d[i + 1] = g + (ng - g) * k;
    d[i + 2] = b + (nb - b) * k;
  }
}

export const NO_DIP: Dip = { kind: "none", length: 0.5 };

export interface Look {
  /** -100 to 100 each */
  brightness: number;
  contrast: number;
  saturation: number;
  /** degrees around the colour wheel */
  hue: number;
  /** -100 cool to 100 warm */
  warmth: number;
  /** 0 to 100, lifts the blacks like faded film */
  fade: number;
  /** 0 to 100, darkens the corners */
  vignette: number;
}

export const NO_LOOK: Look = { brightness: 0, contrast: 0, saturation: 0, hue: 0, warmth: 0, fade: 0, vignette: 0 };

export const LOOKS: { id: string; label: string; look: Look }[] = [
  { id: "none", label: "Original", look: NO_LOOK },
  { id: "vivid", label: "Vivid", look: { ...NO_LOOK, contrast: 14, saturation: 35 } },
  { id: "warm", label: "Golden", look: { ...NO_LOOK, warmth: 45, saturation: 10, brightness: 4 } },
  { id: "cool", label: "Cool", look: { ...NO_LOOK, warmth: -40, contrast: 6 } },
  { id: "film", label: "Film", look: { ...NO_LOOK, fade: 28, contrast: -8, saturation: -15, warmth: 15, vignette: 30 } },
  { id: "teal", label: "Cinematic", look: { ...NO_LOOK, contrast: 22, saturation: -10, warmth: -18, hue: -6, vignette: 40 } },
  { id: "mono", label: "Mono", look: { ...NO_LOOK, saturation: -100, contrast: 12 } },
  { id: "noir", label: "Noir", look: { ...NO_LOOK, saturation: -100, contrast: 45, brightness: -6, vignette: 55 } },
  { id: "dream", label: "Dreamy", look: { ...NO_LOOK, brightness: 10, contrast: -18, fade: 18, saturation: 12 } },
  { id: "punch", label: "Punchy", look: { ...NO_LOOK, contrast: 35, saturation: 25, vignette: 20 } },
];

export interface ComposeSpec {
  layers?: VideoLayer[];
  /** the pictures of image layers, by key */
  assets?: Record<string, CanvasImageSource>;
  motion?: Motion;
  key?: ChromaKey;
  dip?: Dip;
  /** looks that apply to stretches of the source */
  effects?: RangeEffect[];
  /** where the cuts between clips fall on the edited timeline, in seconds */
  cuts?: number[];
  /** length of the edited video, for fades at the end */
  total?: number;
  /** the picture fades from and to black over this many seconds at the start and end */
  fadeIn?: number;
  fadeOut?: number;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** fractions of the turned frame */
  crop: Rect | null;
  /** width over height of the finished frame, when the picture is placed on a canvas of its own shape */
  aspect: number | null;
  fill: CanvasFill;
  /** colours and pace of a moving background, when the fill is one */
  shader?: ShaderLook;
  look: Look;
  texts: VideoText[];
  /** padding, rounded corners and a shadow around the picture */
  style?: FrameStyle;
  zooms?: Zoom[];
  /** seconds each zoom takes to arrive and leave */
  zoomEase?: number;
  /** smears the picture along fast zoom moves, like a real camera */
  zoomBlur?: boolean;
  /** where the action is, for zooms that follow it and the highlight */
  track?: Track | null;
  highlight?: Highlight;
}

export interface Layout {
  turnW: number;
  turnH: number;
  /** the kept part of the turned frame, in its pixels */
  src: { x: number; y: number; w: number; h: number };
  outW: number;
  outH: number;
  /** where the kept part lands on the finished frame */
  dst: { x: number; y: number; w: number; h: number };
}

const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);

/** Sizes for a source of w × h, capped at a height when one is given. */
export function layoutFor(w: number, h: number, spec: Pick<ComposeSpec, "rotate" | "crop" | "aspect" | "style">, height: number | null): Layout {
  const turned = spec.rotate === 90 || spec.rotate === 270;
  const turnW = turned ? h : w;
  const turnH = turned ? w : h;
  const c = spec.crop;
  const src = c ? { x: c.x * turnW, y: c.y * turnH, w: Math.max(2, c.w * turnW), h: Math.max(2, c.h * turnH) } : { x: 0, y: 0, w: turnW, h: turnH };
  let frameW = src.w;
  let frameH = src.h;
  if (spec.aspect) {
    // the new canvas keeps the source's long side, so a 1280 × 720 clip becomes 720 × 1280, never larger
    const long = Math.max(src.w, src.h);
    frameW = spec.aspect >= 1 ? long : long * spec.aspect;
    frameH = spec.aspect >= 1 ? long / spec.aspect : long;
  }
  const outH = even(height && height < frameH ? height : frameH);
  const outW = even((frameW * outH) / frameH);
  const pad = spec.style?.padding ? (Math.min(20, spec.style.padding) / 100) * Math.min(outW, outH) : 0;
  const k = Math.min((outW - pad * 2) / src.w, (outH - pad * 2) / src.h);
  const dw = src.w * k;
  const dh = src.h * k;
  return { turnW, turnH, src, outW, outH, dst: { x: (outW - dw) / 2, y: (outH - dh) / 2, w: dw, h: dh } };
}

export function isNeutralLook(l: Look): boolean {
  return !l.brightness && !l.contrast && !l.saturation && !l.hue && !l.warmth && !l.fade && !l.vignette;
}

/** The parts of a look a canvas filter can do; warmth, fade and vignette are painted on top. */
export function cssFilter(l: Look): string {
  const parts: string[] = [];
  if (l.brightness) parts.push(`brightness(${1 + l.brightness / 200})`);
  if (l.contrast) parts.push(`contrast(${1 + l.contrast / 200})`);
  if (l.saturation) parts.push(`saturate(${1 + l.saturation / 100})`);
  if (l.hue) parts.push(`hue-rotate(${l.hue}deg)`);
  return parts.join(" ") || "none";
}

export const filterSupported = () => {
  const c = new OffscreenCanvas(1, 1).getContext("2d");
  return Boolean(c && "filter" in c);
};

/** How visible a text is at a moment: it eases in and out over a few frames rather than popping. */
function textAlpha(t: VideoText, at: number): number {
  if (at < t.from || at >= t.to) return 0;
  const ramp = Math.min(0.25, (t.to - t.from) / 4);
  if (ramp <= 0) return 1;
  return Math.min(1, (at - t.from) / ramp, (t.to - at) / ramp);
}

/** 0 to 1: a layer ramps in and out over a few frames of its range, like text does. */
function envelope(from: number, to: number, at: number): number {
  if (at < from || at >= to) return 0;
  const ramp = Math.min(0.2, (to - from) / 4);
  return ramp > 0 ? Math.min(1, (at - from) / ramp, (to - at) / ramp) : 1;
}

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const v = m ? parseInt(m[1]!, 16) : 0x00b140;
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

/** Chroma key in the chroma plane, so brightness changes in the backdrop don't matter, with a little spill removal. */
export function keyPixels(img: ImageData, key: ChromaKey) {
  const [kr, kg, kb] = hexToRgb(key.color);
  const kcb = -0.1687 * kr - 0.3313 * kg + 0.5 * kb;
  const kcr = 0.5 * kr - 0.4187 * kg - 0.0813 * kb;
  const lo = (key.tolerance / 100) * 120;
  const hi = lo + Math.max(1, (key.softness / 100) * 90);
  // the channel the key colour is made of, for taking its tint off the edges
  const dom = kg >= kr && kg >= kb ? 1 : kb >= kr ? 2 : 0;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    const cb = -0.1687 * r - 0.3313 * g + 0.5 * b;
    const cr = 0.5 * r - 0.4187 * g - 0.0813 * b;
    const dist = Math.hypot(cb - kcb, cr - kcr);
    const a = dist <= lo ? 0 : dist >= hi ? 1 : (dist - lo) / (hi - lo);
    if (a < 1) {
      const px = [r, g, b];
      const others = (px[(dom + 1) % 3]! + px[(dom + 2) % 3]!) / 2;
      if (px[dom]! > others) px[dom] = others + (px[dom]! - others) * 0.15;
      d[i] = px[0]!;
      d[i + 1] = px[1]!;
      d[i + 2] = px[2]!;
    }
    d[i + 3] = Math.round(d[i + 3]! * a);
  }
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function roundPath(o: OffscreenCanvasRenderingContext2D, b: Box, r: number) {
  o.beginPath();
  // older safari has no roundRect
  if (typeof o.roundRect === "function") return o.roundRect(b.x, b.y, b.w, b.h, r);
  const rr = Math.min(r, b.w / 2, b.h / 2);
  o.moveTo(b.x + rr, b.y);
  o.arcTo(b.x + b.w, b.y, b.x + b.w, b.y + b.h, rr);
  o.arcTo(b.x + b.w, b.y + b.h, b.x, b.y + b.h, rr);
  o.arcTo(b.x, b.y + b.h, b.x, b.y, rr);
  o.arcTo(b.x, b.y, b.x + b.w, b.y, rr);
  o.closePath();
}

/** A gradient backdrop drawn the way its css preview looks. */
export function paintBackdrop(o: OffscreenCanvasRenderingContext2D, b: Backdrop, w: number, h: number) {
  const a = (b.angle * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = -Math.cos(a);
  const len = Math.abs(w * dx) + Math.abs(h * dy);
  const g = o.createLinearGradient(w / 2 - (dx * len) / 2, h / 2 - (dy * len) / 2, w / 2 + (dx * len) / 2, h / 2 + (dy * len) / 2);
  b.stops.forEach((c, i) => g.addColorStop(i / Math.max(1, b.stops.length - 1), c));
  o.fillStyle = g;
  o.fillRect(0, 0, w, h);
  if (b.glow) {
    const r = Math.hypot(w * 0.85, h * 0.85) * 0.55;
    const glow = o.createRadialGradient(w * 0.85, h * 0.15, 0, w * 0.85, h * 0.15, r);
    glow.addColorStop(0, `${b.glow}66`);
    glow.addColorStop(1, `${b.glow}00`);
    o.fillStyle = glow;
    o.fillRect(0, 0, w, h);
  }
}

/** A point of the upright source, in fractions, as pixels of the turned frame. */
export function turnPoint(spec: Pick<ComposeSpec, "rotate" | "flipH" | "flipV">, w: number, h: number, layout: Pick<Layout, "turnW" | "turnH">, fx: number, fy: number): [number, number] {
  const px = fx * w - w / 2;
  const py = fy * h - h / 2;
  const a = (spec.rotate * Math.PI) / 180;
  const c = Math.round(Math.cos(a));
  const s = Math.round(Math.sin(a));
  let rx = px * c - py * s;
  let ry = px * s + py * c;
  if (spec.flipH) rx = -rx;
  if (spec.flipV) ry = -ry;
  return [rx + layout.turnW / 2, ry + layout.turnH / 2];
}

/** A point of the upright source as fractions of the kept, framed picture. */
export function framedPoint(spec: Pick<ComposeSpec, "rotate" | "flipH" | "flipV" | "crop" | "aspect">, w: number, h: number, fx: number, fy: number): [number, number] {
  const L = layoutFor(w, h, spec, null);
  const [qx, qy] = turnPoint(spec, w, h, L, fx, fy);
  return [Math.min(1, Math.max(0, (qx - L.src.x) / L.src.w)), Math.min(1, Math.max(0, (qy - L.src.y) / L.src.h))];
}

/**
 * Draws frames for one layout, reusing its canvases between frames.
 * `paint` draws the source, already upright as the player shows it, filling w × h.
 */
export class Composer {
  private turned: OffscreenCanvas | null = null;
  private tiny: OffscreenCanvas | null = null;
  private readonly canFilter = filterSupported();
  readonly out: OffscreenCanvas;

  constructor(
    private readonly layout: Layout,
    private readonly spec: ComposeSpec,
    private readonly srcW: number,
    private readonly srcH: number,
  ) {
    this.out = new OffscreenCanvas(layout.outW, layout.outH);
  }

  render(paint: (ctx: OffscreenCanvasRenderingContext2D, w: number, h: number) => void, at: number, outAt = at): OffscreenCanvas {
    const { layout: L, spec: S } = this;
    const moved = S.rotate !== 0 || S.flipH || S.flipV;
    // the source is copied once into a canvas of the turned shape, since a frame can only be cropped from a drawable
    this.turned ??= new OffscreenCanvas(L.turnW, L.turnH);
    const base = this.turned;
    const tx = base.getContext("2d")!;
    tx.setTransform(1, 0, 0, 1, 0, 0);
    if (moved) {
      tx.clearRect(0, 0, L.turnW, L.turnH);
      tx.translate(L.turnW / 2, L.turnH / 2);
      tx.scale(S.flipH ? -1 : 1, S.flipV ? -1 : 1);
      tx.rotate((S.rotate * Math.PI) / 180);
      tx.translate(-this.srcW / 2, -this.srcH / 2);
    }
    paint(tx, this.srcW, this.srcH);
    tx.setTransform(1, 0, 0, 1, 0, 0);

    const o = this.out.getContext("2d")!;
    o.imageSmoothingQuality = "high";
    const { src, dst, outW, outH } = L;
    const filter = cssFilter(S.look);
    const padded = dst.w < outW - 1 || dst.h < outH - 1;
    if (padded) this.backdrop(o, base, filter, outAt);
    // a slow push or pull: the part of the frame that is drawn shrinks or slides over time
    let win: Box = { x: src.x, y: src.y, w: src.w, h: src.h };
    const mo = S.motion;
    if (mo && !isNoMotion(mo) && S.total && S.total > 0) {
      const k = Math.max(0, Math.min(1, outAt / S.total));
      // eased, so it starts and ends gently
      const e = k * k * (3 - 2 * k);
      const zoom = Math.max(1, mo.zoomFrom + (mo.zoomTo - mo.zoomFrom) * e);
      const px = mo.panFromX + (mo.panToX - mo.panFromX) * e;
      const py = mo.panFromY + (mo.panToY - mo.panFromY) * e;
      const w = src.w / zoom;
      const h = src.h / zoom;
      win = { x: src.x + (src.w - w) / 2 + (px * (src.w - w)) / 2, y: src.y + (src.h - h) / 2 + (py * (src.h - h)) / 2, w, h };
    }
    const view = this.zoomed(win, at);
    const card = padded && !isPlainStyle(S.style);
    const radius = card ? (Math.min(100, S.style!.radius) / 100) * 0.12 * Math.min(dst.w, dst.h) : 0;
    if (card && S.style!.shadow > 0) this.shadow(o, radius);
    o.save();
    if (radius > 0.5) {
      roundPath(o, dst, radius);
      o.clip();
    }
    if (filter !== "none") o.filter = filter;
    if (S.key?.enabled) this.drawKeyed(o, base, [view.x, view.y, view.w, view.h], dst, S.key);
    else {
      o.drawImage(base, view.x, view.y, view.w, view.h, dst.x, dst.y, dst.w, dst.h);
      const soft = S.dip?.kind === "defocus" && this.canFilter ? this.dipAt(outAt) : null;
      if (soft && soft.a > 0.01) {
        // a blurred copy over the sharp one, so the blur never shows a dark rim at the edges
        const px = soft.a * ((S.dip!.strength ?? 60) / 100) * 0.05 * Math.min(dst.w, dst.h);
        o.filter = `${filter === "none" ? "" : filter} blur(${px.toFixed(1)}px)`;
        o.drawImage(base, view.x, view.y, view.w, view.h, dst.x, dst.y, dst.w, dst.h);
        o.filter = filter;
      }
      // earlier windows of a fast zoom laid over the frame at equal weight, which smears it along the move
      if (S.zoomBlur && S.zooms?.length) {
        const trail = [1, 2, 3].map((j) => this.zoomed(win, at - j / 120)).filter((w) => Math.abs(w.w - view.w) / view.w > 0.004 || Math.hypot(w.x - view.x, w.y - view.y) / view.w > 0.004);
        trail.forEach((w, j) => {
          o.globalAlpha = 1 / (j + 2);
          o.drawImage(base, w.x, w.y, w.w, w.h, dst.x, dst.y, dst.w, dst.h);
        });
        o.globalAlpha = 1;
      }
    }
    o.filter = "none";

    const l = S.look;
    if (l.warmth) {
      // soft light tints the mid-tones and leaves highlights and shadows mostly alone
      o.save();
      o.globalCompositeOperation = "soft-light";
      o.globalAlpha = (Math.abs(l.warmth) / 100) * 0.55;
      o.fillStyle = l.warmth > 0 ? "#ff8a2a" : "#2a8cff";
      o.fillRect(dst.x, dst.y, dst.w, dst.h);
      o.restore();
    }
    if (l.fade) {
      o.save();
      o.globalCompositeOperation = "lighten";
      const g = Math.round((l.fade / 100) * 70);
      o.fillStyle = `rgb(${g} ${g} ${g + 4})`;
      o.fillRect(dst.x, dst.y, dst.w, dst.h);
      o.restore();
    }
    if (l.vignette) {
      const cx = dst.x + dst.w / 2;
      const cy = dst.y + dst.h / 2;
      const r = Math.hypot(dst.w, dst.h) / 2;
      const grad = o.createRadialGradient(cx, cy, r * 0.45, cx, cy, r);
      grad.addColorStop(0, "rgb(0 0 0 / 0)");
      grad.addColorStop(1, `rgb(0 0 0 / ${(l.vignette / 100) * 0.75})`);
      o.fillStyle = grad;
      o.fillRect(dst.x, dst.y, dst.w, dst.h);
    }
    this.highlight(o, view, at);
    this.effects(o, at);
    o.restore();

    if (S.layers?.length) {
      const live = S.layers.flatMap((l) => {
        if (at < l.from || at >= l.to) return [];
        const p = poseAt(l.anim, l.from, l.to, at, l.x, l.y, l.rotate);
        const a = hasAnim(l.anim) ? (p.alpha ?? 1) : envelope(l.from, l.to, at);
        return a > 0 ? [{ ...l, x: p.x, y: p.y, w: l.w * p.scale, rotate: p.rotate, opacity: l.opacity * a }] : [];
      });
      applyLayers(this.out, live, S.assets ?? {});
    }

    const shown = S.texts.flatMap((t) => {
      if (at < t.from || at >= t.to) return [];
      const p = poseAt(t.anim, t.from, t.to, at, t.x, t.y, t.rotate);
      const a = hasAnim(t.anim) ? (p.alpha ?? 1) : textAlpha(t, at);
      return a > 0 ? [{ ...t, x: p.x, y: p.y, size: t.size * p.scale, rotate: p.rotate, opacity: t.opacity * a }] : [];
    });
    applyTexts(this.out, shown);
    this.washes(o, outAt);
    return this.out;
  }

  /** Fades from and to black and the dip at cuts, painted last so they cover text and layers too. */
  private washes(o: OffscreenCanvasRenderingContext2D, outAt: number) {
    const S = this.spec;
    const { outW, outH } = this.layout;
    let black = 0;
    if (S.fadeIn && outAt < S.fadeIn) black = Math.max(black, 1 - Math.max(0, outAt) / S.fadeIn);
    if (S.fadeOut && S.total && outAt > S.total - S.fadeOut) black = Math.max(black, 1 - Math.max(0, S.total - outAt) / S.fadeOut);
    if (black > 0.001) {
      o.fillStyle = `rgb(0 0 0 / ${Math.min(1, black)})`;
      o.fillRect(0, 0, outW, outH);
    }
    const d = S.dip;
    const dip = d && d.kind !== "defocus" ? this.dipAt(outAt) : null;
    if (!d || !dip || dip.a <= 0.001) return;
    const a = dip.a;
    if (d.kind === "black" || d.kind === "white") {
      o.fillStyle = d.kind === "black" ? `rgb(0 0 0 / ${a})` : `rgb(255 255 255 / ${a})`;
      o.fillRect(0, 0, outW, outH);
    } else if (d.kind === "flash") {
      // a flash blooms on the cut, its brightness set by strength
      o.save();
      o.globalCompositeOperation = "lighter";
      o.fillStyle = `rgb(255 255 255 / ${a * ((d.strength ?? 90) / 100)})`;
      o.fillRect(0, 0, outW, outH);
      o.restore();
    } else if (d.kind === "wipe") {
      // a bar sweeps across to cover the outgoing clip and carries on to uncover the incoming one
      const u = dip.u;
      const x0 = u < 0 ? 0 : u * outW;
      const x1 = u < 0 ? (1 + u) * outW : outW;
      const edge = outW * 0.04;
      o.fillStyle = "#000000";
      o.fillRect(x0, 0, Math.max(0, x1 - x0), outH);
      const side = u < 0 ? x1 : x0;
      const g = o.createLinearGradient(side - (u < 0 ? 0 : edge), 0, side + (u < 0 ? edge : 0), 0);
      g.addColorStop(u < 0 ? 0 : 1, "rgb(0 0 0 / 1)");
      g.addColorStop(u < 0 ? 1 : 0, "rgb(0 0 0 / 0)");
      o.fillStyle = g;
      o.fillRect(u < 0 ? side : side - edge, 0, edge, outH);
    } else if (d.kind === "hitchcock") this.hitchcock(o, a, d.from ?? "shadows");
  }

  /** How far into the nearest cut's transition a moment is: `a` peaks at 1 on the cut, `u` runs -1 to 1 across it. */
  private dipAt(outAt: number): { a: number; u: number } | null {
    const S = this.spec;
    const d = S.dip;
    if (!d || d.kind === "none" || !S.cuts?.length) return null;
    const half = Math.max(0.02, (d.kind === "flash" ? Math.min(1, d.length) : d.length) / 2);
    let best: { a: number; u: number } | null = null;
    for (const c of S.cuts) {
      const u = (outAt - c) / half;
      if (Math.abs(u) >= 1) continue;
      const a = 1 - Math.abs(u);
      if (!best || a > best.a) best = { a, u };
    }
    return best;
  }

  /** Tones give way in order of lightness, so the frame burns out from its highlights or sinks in from its shadows. */
  private hitchcock(o: OffscreenCanvasRenderingContext2D, a: number, from: "lights" | "shadows") {
    const { outW, outH } = this.layout;
    const img = o.getImageData(0, 0, outW, outH);
    const px = img.data;
    const soft = 0.15;
    const reach = a * (1 + soft);
    for (let i = 0; i < px.length; i += 4) {
      const l = (0.2126 * px[i]! + 0.7152 * px[i + 1]! + 0.0722 * px[i + 2]!) / 255;
      const v = from === "shadows" ? (l - (reach - soft)) / soft : (1 - reach + soft - l) / soft;
      const k = v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
      if (k >= 1) continue;
      if (from === "shadows") {
        px[i] = px[i]! * k;
        px[i + 1] = px[i + 1]! * k;
        px[i + 2] = px[i + 2]! * k;
      } else {
        px[i] = 255 + (px[i]! - 255) * k;
        px[i + 1] = 255 + (px[i + 1]! - 255) * k;
        px[i + 2] = 255 + (px[i + 2]! - 255) * k;
      }
    }
    o.putImageData(img, 0, 0);
  }

  /** Range effects over the picture, under titles and overlays so those stay clean. */
  private effects(o: OffscreenCanvasRenderingContext2D, at: number) {
    const list = this.spec.effects;
    if (!list?.length) return;
    const { dst } = this.layout;
    const x = Math.max(0, Math.floor(dst.x));
    const y = Math.max(0, Math.floor(dst.y));
    const w = Math.max(1, Math.min(this.out.width - x, Math.ceil(dst.w)));
    const h = Math.max(1, Math.min(this.out.height - y, Math.ceil(dst.h)));
    for (const fx of list) {
      const env = envelope(fx.from, fx.to, at);
      if (env <= 0) continue;
      if (this.fx?.width !== w || this.fx.height !== h) this.fx = new OffscreenCanvas(w, h);
      const f = this.fx.getContext("2d", { willReadFrequently: true })!;
      f.clearRect(0, 0, w, h);
      f.drawImage(this.out, x, y, w, h, 0, 0, w, h);
      if (fx.kind === "pixelate") {
        const block = Math.max(2, (Math.max(1, fx.amount) / 100) * 0.08 * Math.min(w, h));
        const tw = Math.max(1, Math.round(w / block));
        const th = Math.max(1, Math.round(h / block));
        if (this.tinyFx?.width !== tw || this.tinyFx.height !== th) this.tinyFx = new OffscreenCanvas(tw, th);
        const t = this.tinyFx.getContext("2d")!;
        t.drawImage(this.fx, 0, 0, tw, th);
        f.imageSmoothingEnabled = false;
        f.drawImage(this.tinyFx, 0, 0, w, h);
        f.imageSmoothingEnabled = true;
      } else if (fx.kind === "blur") {
        if (!this.canFilter) continue;
        const px = (Math.max(1, fx.amount) / 100) * 0.04 * Math.min(w, h);
        if (this.tinyFx?.width !== w || this.tinyFx.height !== h) this.tinyFx = new OffscreenCanvas(w, h);
        const t = this.tinyFx.getContext("2d")!;
        t.clearRect(0, 0, w, h);
        t.drawImage(this.fx, 0, 0);
        f.filter = `blur(${px.toFixed(1)}px)`;
        f.drawImage(this.tinyFx, 0, 0);
        f.filter = "none";
      } else {
        const img = f.getImageData(0, 0, w, h);
        fxPixels(img, fx);
        f.putImageData(img, 0, 0);
      }
      o.globalAlpha = env;
      o.drawImage(this.fx, x, y);
      o.globalAlpha = 1;
    }
  }

  /** The window after any zoom at a moment, inside `win`. */
  private zoomed(win: Box, at: number): Box {
    const S = this.spec;
    if (!S.zooms?.length) return win;
    const v = zoomView(S.zooms, S.zoomEase ?? 0.7, (z, t) => this.spot(z, t, win), at);
    if (v.scale <= 1.0005) return win;
    const w = win.w / v.scale;
    const h = win.h / v.scale;
    return { x: win.x + v.x * win.w - w / 2, y: win.y + v.y * win.h - h / 2, w, h };
  }

  /** Where a zoom looks: its own spot, or the smoothed action when it follows. */
  private spot(z: Zoom, at: number, win: Box): [number, number] {
    const tr = this.spec.track;
    if (!z.follow || !tr) return [z.x, z.y];
    const p = trackAt(tr, at);
    const [qx, qy] = turnPoint(this.spec, this.srcW, this.srcH, this.layout, p.cx, p.cy);
    return [(qx - win.x) / win.w, (qy - win.y) / win.h];
  }

  /** `at` is the moment in the finished video, so a moving background flows on across cuts and speed changes */
  private backdrop(o: OffscreenCanvasRenderingContext2D, base: OffscreenCanvas, filter: string, at: number) {
    const S = this.spec;
    const { src, outW, outH } = this.layout;
    const fill = S.fill;
    if (fill === "blur") {
      const k = Math.max(outW / src.w, outH / src.h);
      const cw = outW / k;
      const ch = outH / k;
      const sx = src.x + (src.w - cw) / 2;
      const sy = src.y + (src.h - ch) / 2;
      if (this.canFilter) {
        // a blur this wide looks the same made at a quarter of the size, for a sixteenth of the work
        const q = 4;
        const w = Math.max(2, Math.round(outW / q));
        const h = Math.max(2, Math.round(outH / q));
        if (this.soft?.width !== w || this.soft.height !== h) this.soft = new OffscreenCanvas(w, h);
        const s = this.soft.getContext("2d")!;
        s.filter = `${filter === "none" ? "" : filter} blur(${Math.max(1, Math.round(Math.max(w, h) / 40))}px) brightness(0.75)`;
        // drawn a little past the edges so the blur has no light rim
        const m = Math.max(w, h) / 20;
        s.drawImage(base, sx, sy, cw, ch, -m, -m, w + m * 2, h + m * 2);
        s.filter = "none";
        o.drawImage(this.soft, 0, 0, outW, outH);
      } else {
        // shrinking to a few pixels and back is a blur that works in every browser
        this.tiny ??= new OffscreenCanvas(16, Math.max(2, Math.round((16 * outH) / outW)));
        this.tiny.getContext("2d")!.drawImage(base, sx, sy, cw, ch, 0, 0, this.tiny.width, this.tiny.height);
        o.drawImage(this.tiny, 0, 0, outW, outH);
        o.fillStyle = "rgb(0 0 0 / 0.3)";
        o.fillRect(0, 0, outW, outH);
      }
      return;
    }
    if (fill.startsWith("g:")) {
      const b = BACKDROPS.find((x) => x.id === fill.slice(2));
      if (b) return paintBackdrop(o, b, outW, outH);
    }
    if (fill.startsWith("s:")) {
      const def = shaderDef(fill.slice(2));
      if (def) return paintShader(o, def.id, S.shader ?? defaultLook(def), outW, outH, at);
    }
    if (fill.startsWith("i:")) {
      const img = S.assets?.[fill.slice(2)] as (CanvasImageSource & { width: number; height: number }) | undefined;
      if (img?.width) {
        const k = Math.max(outW / img.width, outH / img.height);
        o.drawImage(img, (outW - img.width * k) / 2, (outH - img.height * k) / 2, img.width * k, img.height * k);
        return;
      }
    }
    o.fillStyle = fill === "white" ? "#ffffff" : fill.startsWith("#") ? fill : "#000000";
    o.fillRect(0, 0, outW, outH);
  }

  private shadow(o: OffscreenCanvasRenderingContext2D, radius: number) {
    const { dst, outW, outH } = this.layout;
    const k = Math.min(100, this.spec.style!.shadow) / 100;
    o.save();
    o.shadowColor = `rgb(0 0 0 / ${0.22 + 0.38 * k})`;
    o.shadowBlur = k * 0.07 * Math.min(outW, outH);
    o.shadowOffsetY = o.shadowBlur * 0.35;
    o.fillStyle = "#000000";
    roundPath(o, dst, radius);
    o.fill();
    o.restore();
  }

  /** A halo, ring or spotlight where the action is, fading out when nothing moves. */
  private highlight(o: OffscreenCanvasRenderingContext2D, view: Box, at: number) {
    const { highlight: h, track: tr } = this.spec;
    if (!h || h.kind === "none" || !tr) return;
    const p = trackAt(tr, at);
    if (p.live < 0.02) return;
    const { dst, src } = this.layout;
    const [qx, qy] = turnPoint(this.spec, this.srcW, this.srcH, this.layout, p.x, p.y);
    const X = dst.x + ((qx - view.x) / view.w) * dst.w;
    const Y = dst.y + ((qy - view.y) / view.h) * dst.h;
    // grows with the zoom, like the pointer it surrounds
    const r = (Math.max(10, h.size) / 100) * 0.07 * Math.min(dst.w, dst.h) * (src.w / view.w);
    const [cr, cg, cb] = hexToRgb(h.color);
    const tint = (a: number) => `rgb(${cr} ${cg} ${cb} / ${a * p.live})`;
    o.save();
    if (h.kind === "spotlight") {
      const g = o.createRadialGradient(X, Y, r * 0.9, X, Y, r * 2.4);
      g.addColorStop(0, "rgb(0 0 0 / 0)");
      g.addColorStop(1, `rgb(0 0 0 / ${0.6 * p.live})`);
      o.fillStyle = g;
      o.fillRect(dst.x, dst.y, dst.w, dst.h);
    } else if (h.kind === "halo") {
      const g = o.createRadialGradient(X, Y, 0, X, Y, r);
      g.addColorStop(0, tint(0.5));
      g.addColorStop(0.6, tint(0.28));
      g.addColorStop(1, tint(0));
      o.fillStyle = g;
      o.beginPath();
      o.arc(X, Y, r, 0, Math.PI * 2);
      o.fill();
    } else {
      o.fillStyle = tint(0.14);
      o.strokeStyle = tint(0.9);
      o.lineWidth = Math.max(1.5, r * 0.1);
      o.beginPath();
      o.arc(X, Y, r * 0.7, 0, Math.PI * 2);
      o.fill();
      o.stroke();
    }
    o.restore();
  }

  private fg: OffscreenCanvas | null = null;
  private soft: OffscreenCanvas | null = null;
  private fx: OffscreenCanvas | null = null;
  private tinyFx: OffscreenCanvas | null = null;

  /** The picture with the key colour removed, over the chosen backdrop. */
  private drawKeyed(o: OffscreenCanvasRenderingContext2D, base: OffscreenCanvas, from: [number, number, number, number], dst: { x: number; y: number; w: number; h: number }, key: ChromaKey) {
    const w = Math.max(1, Math.round(dst.w));
    const h = Math.max(1, Math.round(dst.h));
    if (!this.fg || this.fg.width !== w || this.fg.height !== h) this.fg = new OffscreenCanvas(w, h);
    const f = this.fg.getContext("2d", { willReadFrequently: true })!;
    f.clearRect(0, 0, w, h);
    f.drawImage(base, from[0], from[1], from[2], from[3], 0, 0, w, h);
    const img = f.getImageData(0, 0, w, h);
    keyPixels(img, key);
    f.putImageData(img, 0, 0);
    o.save();
    if (key.backdrop !== "transparent" && key.backdrop !== "source") {
      o.fillStyle = key.backdrop;
      o.fillRect(dst.x, dst.y, dst.w, dst.h);
    }
    o.drawImage(this.fg, dst.x, dst.y, dst.w, dst.h);
    o.restore();
  }
}

/** Where a moment of the source lands in the edited video, or null when it is cut away. */
export interface Segment {
  id: string;
  start: number;
  end: number;
  /** this clip's own speed, on top of the whole video's */
  speed?: number;
}

export function timeMap(segments: Segment[], speed: number) {
  const segs = [...segments].sort((a, b) => a.start - b.start);
  const eff = segs.map((g) => Math.max(0.05, (g.speed ?? 1) * speed));
  const offsets: number[] = [];
  let acc = 0;
  segs.forEach((g, i) => {
    offsets.push(acc);
    acc += (g.end - g.start) / eff[i]!;
  });
  return {
    segments: segs,
    /** where each clip starts on the edited timeline, in seconds */
    offsets,
    /** length of the edited video, in seconds */
    duration: acc,
    /** the speed a clip really plays at */
    speedOf(id: string): number {
      const i = segs.findIndex((g) => g.id === id);
      return i < 0 ? speed : eff[i]!;
    },
    speedAt(src: number): number {
      const i = segs.findIndex((g) => src >= g.start && src < g.end);
      return i < 0 ? speed : eff[i]!;
    },
    toOut(src: number): number | null {
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i]!;
        if (src >= s.start && src < s.end) return offsets[i]! + (src - s.start) / eff[i]!;
      }
      return null;
    },
    toSrc(out: number): number {
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i]!;
        const len = (s.end - s.start) / eff[i]!;
        if (out < offsets[i]! + len) return s.start + (out - offsets[i]!) * eff[i]!;
      }
      const last = segs[segs.length - 1];
      return last ? last.end : 0;
    },
  };
}
