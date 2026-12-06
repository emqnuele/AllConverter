// one frame of the edited video, drawn the same way by the live preview and by the encoder so what plays is what saves
import { applyLayers, applyTexts, type Layer, type Rect, type TextLayer } from "./imageEdit";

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

export type CanvasFill = "blur" | "black" | "white";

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

export type DipKind = "none" | "black" | "white" | "flash";

/** how the picture passes through a cut between two clips */
export interface Dip {
  kind: DipKind;
  /** seconds, centred on the cut */
  length: number;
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
  look: Look;
  texts: VideoText[];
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
export function layoutFor(w: number, h: number, spec: Pick<ComposeSpec, "rotate" | "crop" | "aspect">, height: number | null): Layout {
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
  const k = Math.min(outW / src.w, outH / src.h);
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
    if (padded) {
      if (S.fill === "blur") {
        const k = Math.max(outW / src.w, outH / src.h);
        const cw = outW / k;
        const ch = outH / k;
        const sx = src.x + (src.w - cw) / 2;
        const sy = src.y + (src.h - ch) / 2;
        if (this.canFilter) {
          o.filter = `${filter === "none" ? "" : filter} blur(${Math.round(Math.max(outW, outH) / 40)}px) brightness(0.75)`;
          // drawn a little past the edges so the blur has no light rim
          const m = Math.max(outW, outH) / 20;
          o.drawImage(base, sx, sy, cw, ch, -m, -m, outW + m * 2, outH + m * 2);
          o.filter = "none";
        } else {
          // shrinking to a few pixels and back is a blur that works in every browser
          this.tiny ??= new OffscreenCanvas(16, Math.max(2, Math.round((16 * outH) / outW)));
          this.tiny.getContext("2d")!.drawImage(base, sx, sy, cw, ch, 0, 0, this.tiny.width, this.tiny.height);
          o.drawImage(this.tiny, 0, 0, outW, outH);
          o.fillStyle = "rgb(0 0 0 / 0.3)";
          o.fillRect(0, 0, outW, outH);
        }
      } else {
        o.fillStyle = S.fill === "white" ? "#ffffff" : "#000000";
        o.fillRect(0, 0, outW, outH);
      }
    }
    // a slow push or pull: the part of the frame that is drawn shrinks or slides over time
    let [sx, sy, sw2, sh2] = [src.x, src.y, src.w, src.h];
    const mo = S.motion;
    if (mo && !isNoMotion(mo) && S.total && S.total > 0) {
      const k = Math.max(0, Math.min(1, outAt / S.total));
      // eased, so it starts and ends gently
      const e = k * k * (3 - 2 * k);
      const zoom = Math.max(1, mo.zoomFrom + (mo.zoomTo - mo.zoomFrom) * e);
      const px = mo.panFromX + (mo.panToX - mo.panFromX) * e;
      const py = mo.panFromY + (mo.panToY - mo.panFromY) * e;
      sw2 = src.w / zoom;
      sh2 = src.h / zoom;
      sx = src.x + (src.w - sw2) / 2 + (px * (src.w - sw2)) / 2;
      sy = src.y + (src.h - sh2) / 2 + (py * (src.h - sh2)) / 2;
    }
    if (filter !== "none") o.filter = filter;
    if (S.key?.enabled) this.drawKeyed(o, base, [sx, sy, sw2, sh2], dst, S.key);
    else o.drawImage(base, sx, sy, sw2, sh2, dst.x, dst.y, dst.w, dst.h);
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
    if (d && d.kind !== "none" && S.cuts?.length) {
      const half = d.kind === "flash" ? Math.min(0.2, d.length) / 2 : d.length / 2;
      let a = 0;
      for (const c of S.cuts) a = Math.max(a, 1 - Math.abs(outAt - c) / Math.max(0.02, half));
      if (a > 0.001) {
        // a dip peaks right at the cut; a flash blooms and falls away just after it
        o.fillStyle = d.kind === "black" ? `rgb(0 0 0 / ${a})` : `rgb(255 255 255 / ${d.kind === "flash" ? a * 0.9 : a})`;
        o.fillRect(0, 0, outW, outH);
      }
    }
  }

  private fg: OffscreenCanvas | null = null;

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
