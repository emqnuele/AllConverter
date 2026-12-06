// one frame of the edited video, drawn the same way by the live preview and by the encoder so what plays is what saves
import { applyTexts, type Rect, type TextLayer } from "./imageEdit";

/** a text layer that shows between two moments of the source */
export interface VideoText extends TextLayer {
  from: number;
  to: number;
}

export type CanvasFill = "blur" | "black" | "white";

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

  render(paint: (ctx: OffscreenCanvasRenderingContext2D, w: number, h: number) => void, at: number): OffscreenCanvas {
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
    if (filter !== "none") o.filter = filter;
    o.drawImage(base, src.x, src.y, src.w, src.h, dst.x, dst.y, dst.w, dst.h);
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

    const shown = S.texts.flatMap((t) => {
      const a = textAlpha(t, at);
      return a > 0 ? [{ ...t, opacity: t.opacity * a }] : [];
    });
    applyTexts(this.out, shown);
    return this.out;
  }
}

/** Where a moment of the source lands in the edited video, or null when it is cut away. */
export interface Segment {
  id: string;
  start: number;
  end: number;
}

export function timeMap(segments: Segment[], speed: number) {
  const segs = [...segments].sort((a, b) => a.start - b.start);
  const offsets: number[] = [];
  let acc = 0;
  for (const s of segs) {
    offsets.push(acc);
    acc += s.end - s.start;
  }
  return {
    segments: segs,
    /** length of the edited video, in seconds */
    duration: acc / speed,
    toOut(src: number): number | null {
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i]!;
        if (src >= s.start && src < s.end) return (offsets[i]! + src - s.start) / speed;
      }
      return null;
    },
    toSrc(out: number): number {
      const k = out * speed;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i]!;
        if (k < offsets[i]! + (s.end - s.start)) return s.start + k - offsets[i]!;
      }
      const last = segs[segs.length - 1];
      return last ? last.end : 0;
    },
  };
}
