// every slide played back to back as one video; each hands over to the next with its own transition
import { ease } from "./anim";
import { renderSlide, type RenderOpts } from "./render";
import type { Slide, TransitionKind } from "./types";

/** seconds two slides share while one hands over to the next */
export const HANDOVER = 0.8;

export interface Span {
  slide: Slide;
  index: number;
  start: number;
  end: number;
  /** seconds this slide shares with the next one */
  overlap: number;
}

export function showPlan(slides: Slide[]): { spans: Span[]; duration: number } {
  const spans: Span[] = [];
  let at = 0;
  slides.forEach((slide, index) => {
    const d = Math.max(0.1, slide.anim.duration);
    const next = slides[index + 1];
    const overlap = next && slide.anim.transition !== "cut" ? Math.min(HANDOVER, d / 2, next.anim.duration / 2) : 0;
    spans.push({ slide, index, start: at, end: at + d, overlap });
    at += d - overlap;
  });
  return { spans, duration: spans.length ? spans[spans.length - 1]!.end : 0 };
}

/** the slides on screen at `t`: one, or two while a handover runs */
export function spansAt(spans: Span[], t: number): Span[] {
  const on = spans.filter((s) => t >= s.start && t < s.end);
  if (on.length) return on.slice(0, 2);
  return spans.length ? [spans[spans.length - 1]!] : [];
}

const scratch = new Map<string, HTMLCanvasElement>();
function canvas(key: string, w: number, h: number) {
  let c = scratch.get(key);
  if (!c) scratch.set(key, (c = document.createElement("canvas")));
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

/** a slide of another shape sits centred in the video's frame, on black */
function drawFitted(c: CanvasRenderingContext2D, s: Slide, W: number, H: number, o: RenderOpts, key: string) {
  if (Math.abs(s.w / s.h - W / H) < 0.01) return renderSlide(c, s, W, H, o);
  const k = Math.min(W / s.w, H / s.h);
  const w = Math.max(2, Math.round(s.w * k));
  const h = Math.max(2, Math.round(s.h * k));
  const off = canvas(`fit-${key}`, w, h);
  renderSlide(off.getContext("2d")!, s, w, h, o);
  c.save();
  c.fillStyle = "#000";
  c.fillRect(0, 0, W, H);
  c.drawImage(off, (W - w) / 2, (H - h) / 2);
  c.restore();
}

/** Draws the whole show at `t` seconds; `o.t` is ignored, each slide gets its own time. */
export function renderShow(c: CanvasRenderingContext2D, spans: Span[], W: number, H: number, t: number, o: Omit<RenderOpts, "t">) {
  const on = spansAt(spans, t);
  const a = on[0];
  if (!a) return;
  const b = on[1];
  if (!b) {
    drawFitted(c, a.slide, W, H, { ...o, t: t - a.start }, "a");
    return;
  }
  const A = canvas("show-a", W, H);
  const B = canvas("show-b", W, H);
  drawFitted(A.getContext("2d")!, a.slide, W, H, { ...o, t: t - a.start }, "a");
  drawFitted(B.getContext("2d")!, b.slide, W, H, { ...o, t: t - b.start }, "b");
  const p = ease("inOut", (t - b.start) / Math.max(0.01, a.overlap));
  c.clearRect(0, 0, W, H);
  handover(c, A, B, a.slide.anim.transition, p, W, H);
}

function handover(c: CanvasRenderingContext2D, A: HTMLCanvasElement, B: HTMLCanvasElement, kind: TransitionKind, p: number, W: number, H: number) {
  c.save();
  switch (kind) {
    case "push":
      c.drawImage(A, -W * p, 0);
      c.drawImage(B, W * (1 - p), 0);
      break;
    case "rise":
      // the next slide comes up over this one, which sinks back a little
      c.globalAlpha = 1 - 0.4 * p;
      zoomed(c, A, 1 - 0.06 * p, W, H);
      c.globalAlpha = 1;
      c.drawImage(B, 0, H * (1 - p));
      break;
    case "zoom":
      c.globalAlpha = 1 - p;
      zoomed(c, A, 1 + 0.35 * p, W, H);
      c.globalAlpha = p;
      zoomed(c, B, 0.85 + 0.15 * p, W, H);
      break;
    case "blur": {
      const r = Math.sin(p * Math.PI) * Math.max(W, H) * 0.012;
      c.filter = `blur(${r}px)`;
      c.drawImage(A, 0, 0);
      c.globalAlpha = p;
      c.drawImage(B, 0, 0);
      break;
    }
    case "cut":
    case "fade":
      c.drawImage(A, 0, 0);
      c.globalAlpha = p;
      c.drawImage(B, 0, 0);
      break;
  }
  c.restore();
}

function zoomed(c: CanvasRenderingContext2D, img: HTMLCanvasElement, k: number, W: number, H: number) {
  c.drawImage(img, (W - W * k) / 2, (H - H * k) / 2, W * k, H * k);
}
