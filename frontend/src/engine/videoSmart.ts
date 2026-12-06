// smart editing for screen recordings: where the action is, zooms that follow it, a styled frame and the quiet parts

/** Where something happens on screen over time, found by comparing frames. */
export interface Track {
  /** source time of the first sample, and seconds between samples */
  t0: number;
  step: number;
  /** focus point per sample in fractions of the upright source frame, lightly smoothed */
  x: number[];
  y: number[];
  /** the same, smoothed heavily, for a camera that follows without shaking */
  cx: number[];
  cy: number[];
  /** 1 a small area changed, 0 nothing did, -1 most of the picture did */
  act: number[];
  /** 0 to 1, whether something is happening around now, for showing and hiding a highlight */
  live: number[];
  /** 0 to 1, how much the picture changes all over rather than in one spot, as in gameplay or camera footage */
  busy: number;
}

/** A stretch of the video seen closer up. */
export interface Zoom {
  id: string;
  /** source seconds */
  from: number;
  to: number;
  /** 2 shows half the width */
  scale: number;
  /** follow the detected action rather than hold a spot */
  follow: boolean;
  /** the spot held, in fractions of the framed picture */
  x: number;
  y: number;
  auto?: boolean;
}

export type HighlightKind = "none" | "halo" | "ring" | "spotlight";

export interface Highlight {
  kind: HighlightKind;
  /** 10 to 100 */
  size: number;
  color: string;
}

export const NO_HIGHLIGHT: Highlight = { kind: "none", size: 45, color: "#ffd60a" };

/** The picture as a card on a background, the way screen recorders present it. */
export interface FrameStyle {
  /** 0 to 20, percent of the shorter side left free on each edge */
  padding: number;
  /** 0 to 100 */
  radius: number;
  /** 0 to 100 */
  shadow: number;
}

export const NO_STYLE: FrameStyle = { padding: 0, radius: 0, shadow: 0 };
export const isPlainStyle = (s: FrameStyle | undefined) => !s || (!s.padding && !s.radius && !s.shadow);

export interface Backdrop {
  id: string;
  label: string;
  stops: string[];
  /** css degrees, 0 points up */
  angle: number;
  /** a soft light in one corner, for depth */
  glow?: string;
}

export const BACKDROPS: Backdrop[] = [
  { id: "dusk", label: "Dusk", stops: ["#ff7e5f", "#feb47b"], angle: 135 },
  { id: "ocean", label: "Ocean", stops: ["#2b5876", "#4e4376"], angle: 135, glow: "#7dd3fc" },
  { id: "mint", label: "Mint", stops: ["#43cea2", "#185a9d"], angle: 135 },
  { id: "candy", label: "Candy", stops: ["#f857a6", "#ff5858"], angle: 120 },
  { id: "sky", label: "Sky", stops: ["#a1c4fd", "#c2e9fb"], angle: 160 },
  { id: "aurora", label: "Aurora", stops: ["#0f2027", "#203a43", "#2c5364"], angle: 150, glow: "#5eead4" },
  { id: "peach", label: "Peach", stops: ["#ffecd2", "#fcb69f"], angle: 135 },
  { id: "violet", label: "Violet", stops: ["#8e2de2", "#4a00e0"], angle: 135, glow: "#f0abfc" },
  { id: "lime", label: "Lime", stops: ["#d4fc79", "#96e6a1"], angle: 120 },
  { id: "night", label: "Night", stops: ["#141e30", "#243b55"], angle: 160, glow: "#818cf8" },
  { id: "lilac", label: "Lilac", stops: ["#e0c3fc", "#8ec5fc"], angle: 135 },
  { id: "ember", label: "Ember", stops: ["#f12711", "#f5af19"], angle: 135 },
];

export const backdropCss = (b: Backdrop) =>
  `${b.glow ? `radial-gradient(circle at 85% 15%, ${b.glow}66, transparent 55%), ` : ""}linear-gradient(${b.angle}deg, ${b.stops.join(", ")})`;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** zero slope at both ends, so moves start and land softly */
const smooth = (k: number) => {
  const t = clamp(k, 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
};

function sample(arr: number[], tr: Track, at: number): number {
  const f = (at - tr.t0) / tr.step;
  const i = Math.floor(f);
  if (i <= 0) return arr[0] ?? 0;
  if (i >= arr.length - 1) return arr[arr.length - 1] ?? 0;
  const k = f - i;
  return arr[i]! * (1 - k) + arr[i + 1]! * k;
}

export function trackAt(tr: Track, at: number) {
  return { x: sample(tr.x, tr, at), y: sample(tr.y, tr, at), cx: sample(tr.cx, tr, at), cy: sample(tr.cy, tr, at), live: sample(tr.live, tr, at) };
}

export interface ZoomView {
  scale: number;
  /** centre of the visible window, in fractions of the picture */
  x: number;
  y: number;
}

const NO_VIEW: ZoomView = { scale: 1, x: 0.5, y: 0.5 };
/** zooms closer than this play as one move that pans between them */
const JOIN = 0.6;

function mix(a: ZoomView, b: ZoomView, w: number): ZoomView {
  // scale is blended on a log scale, so zooming in and out feel equally fast
  return { scale: Math.exp(Math.log(a.scale) * (1 - w) + Math.log(b.scale) * w), x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w };
}

const fitted = (v: ZoomView): ZoomView => {
  const half = 0.5 / v.scale;
  return { scale: v.scale, x: clamp(v.x, half, 1 - half), y: clamp(v.y, half, 1 - half) };
};

/**
 * The visible window at a moment: each zoom eases in and out over `ease` seconds,
 * and zooms that nearly touch glide from one spot to the next instead of pulling out between them.
 */
export function zoomView(zooms: Zoom[], ease: number, spot: (z: Zoom, at: number) => [number, number], at: number): ZoomView {
  const list = zooms.filter((z) => z.to > z.from).sort((a, b) => a.from - b.from);
  const target = (z: Zoom): ZoomView => {
    const [x, y] = spot(z, at);
    return fitted({ scale: Math.max(1, z.scale), x, y });
  };
  for (let i = 0; i < list.length; i++) {
    const z = list[i]!;
    const prev = list[i - 1];
    const next = list[i + 1];
    const joinPrev = Boolean(prev && z.from - prev.to < JOIN);
    const joinNext = Boolean(next && next.from - z.to < JOIN);
    const end = joinNext ? next!.from : z.to;
    if (at < z.from || at >= end) continue;
    const len = Math.max(0.05, Math.min(ease, (z.to - z.from) / 2));
    let e = 1;
    if (!joinPrev) e = Math.min(e, smooth((at - z.from) / len));
    if (!joinNext) e = Math.min(e, smooth((z.to - at) / len));
    let v = mix(NO_VIEW, target(z), e);
    if (joinNext && at > end - len / 2) v = mix(v, target(next!), smooth((at - (end - len / 2)) / len));
    if (joinPrev && at < z.from + len / 2) v = mix(target(prev!), v, smooth((at - (z.from - len / 2)) / len));
    return fitted(v);
  }
  return NO_VIEW;
}

/**
 * Zooms on the moments where the action stays in one area for a while, the way a person would edit
 * a screen recording: in as it starts, out once it moves elsewhere or stops.
 * `view` turns a point of the upright source into one of the framed picture.
 */
export function autoZooms(tr: Track, amount: number, duration: number, view: (x: number, y: number) => [number, number]): Omit<Zoom, "id">[] {
  if (tr.busy > 0.4) return [];
  const n = tr.act.length;
  const t = (i: number) => tr.t0 + i * tr.step;
  const radius = 0.2;
  const quiet = 1.2;
  interface Run {
    from: number;
    to: number;
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    sx: number;
    sy: number;
    count: number;
  }
  const runs: Run[] = [];
  let i = 0;
  while (i < n) {
    if (tr.act[i] !== 1) {
      i++;
      continue;
    }
    const r: Run = { from: t(i), to: t(i), minX: 1, maxX: 0, minY: 1, maxY: 0, sx: 0, sy: 0, count: 0 };
    let last = i;
    let j = i;
    for (; j < n; j++) {
      const a = tr.act[j];
      if (a === -1) break;
      if (a === 1) {
        const x = tr.x[j]!;
        const y = tr.y[j]!;
        if (r.count && Math.hypot(x - r.sx / r.count, y - r.sy / r.count) > radius) break;
        r.sx += x;
        r.sy += y;
        r.count++;
        r.minX = Math.min(r.minX, x);
        r.maxX = Math.max(r.maxX, x);
        r.minY = Math.min(r.minY, y);
        r.maxY = Math.max(r.maxY, y);
        last = j;
      } else if ((j - last) * tr.step > quiet) break;
    }
    r.to = t(last);
    if (r.to - r.from >= 0.8 && r.count * tr.step >= 0.4) runs.push(r);
    i = last + 1;
  }

  // close neighbours in the same area become one zoom
  const merged: Run[] = [];
  for (const r of runs) {
    const p = merged[merged.length - 1];
    if (p && r.from - p.to < 1.5 && Math.hypot(r.sx / r.count - p.sx / p.count, r.sy / r.count - p.sy / p.count) < radius) {
      p.to = r.to;
      p.minX = Math.min(p.minX, r.minX);
      p.maxX = Math.max(p.maxX, r.maxX);
      p.minY = Math.min(p.minY, r.minY);
      p.maxY = Math.max(p.maxY, r.maxY);
      p.sx += r.sx;
      p.sy += r.sy;
      p.count += r.count;
    } else merged.push({ ...r });
  }

  const out: Omit<Zoom, "id">[] = [];
  for (const r of merged) {
    // in a little before the action, out a little after it settles
    let from = Math.max(0, r.from - 0.5);
    const to = Math.min(duration, r.to + 1);
    const prev = out[out.length - 1];
    if (prev && from < prev.to) {
      const mid = (prev.to + from) / 2;
      prev.to = mid;
      from = mid;
    }
    if (to - from < 1.5) continue;
    const extent = Math.max(r.maxX - r.minX, r.maxY - r.minY) + 0.08;
    const scale = Math.round(clamp(Math.min(amount, 0.7 / extent), 1, amount) * 20) / 20;
    if (scale < 1.25) continue;
    const [x, y] = view((r.minX + r.maxX) / 2, (r.minY + r.maxY) / 2);
    out.push({ from, to, scale, follow: extent > 0.4 / scale, x, y, auto: true });
  }
  return out.filter((z) => z.to - z.from >= 1);
}

/* ---------------------------------------------------------------- pauses */

/** Loudness of the sound in short windows. */
export interface Levels {
  t0: number;
  step: number;
  /** decibels, -90 for silence */
  db: number[];
}

/** A level between the room's noise and the voice, from how loud the recording usually is. */
export function autoThreshold(l: Levels): number {
  const sorted = [...l.db].sort((a, b) => a - b);
  if (!sorted.length) return -40;
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
  const floor = at(0.1);
  const voice = at(0.85);
  return Math.round(clamp(floor + (voice - floor) * 0.35, -60, -18));
}

/** The stretches quieter than `threshold` for at least `min` seconds, keeping `keep` seconds of each edge. */
export function quietParts(l: Levels, threshold: number, min: number, keep: number, duration: number): [number, number][] {
  const out: [number, number][] = [];
  let start = -1;
  const flush = (end: number) => {
    const a = l.t0 + start * l.step;
    const b = Math.min(duration, l.t0 + end * l.step);
    // the very start and end need no breathing room
    const from = start === 0 ? a : a + keep;
    const to = b >= duration - l.step ? b : b - keep;
    if (b - a >= min && to - from > 0.1) out.push([from, to]);
  };
  for (let i = 0; i < l.db.length; i++) {
    if (l.db[i]! < threshold) {
      if (start < 0) start = i;
    } else if (start >= 0) {
      flush(i);
      start = -1;
    }
  }
  if (start >= 0) flush(l.db.length);
  return out;
}

interface Piece {
  id: string;
  start: number;
  end: number;
  speed?: number;
}

/** Clips with the quiet parts cut away, or played `speed` times faster. */
export function withoutQuiet<T extends Piece>(segments: T[], quiet: [number, number][], speed: number | null, id: () => string): T[] {
  const out: T[] = [];
  for (const g of [...segments].sort((a, b) => a.start - b.start)) {
    let cursor = g.start;
    let first = true;
    const push = (start: number, end: number, fast: boolean) => {
      if (end - start < 0.05) return;
      const sp = fast ? (g.speed ?? 1) * speed! : g.speed;
      out.push({ ...g, id: first ? g.id : id(), start, end, speed: sp === 1 ? undefined : sp });
      first = false;
    };
    for (const [a, b] of quiet) {
      if (b <= cursor || a >= g.end) continue;
      const s = Math.max(a, cursor);
      const e = Math.min(b, g.end);
      push(cursor, s, false);
      if (speed) push(s, e, true);
      cursor = e;
    }
    push(cursor, g.end, false);
  }
  return out.length ? out : segments;
}

/* ---------------------------------------------------------------- finding the action */

const CELL = 12;
/** pixels in a cell that must change for the cell to count, above compression noise */
const CELL_MIN = 3;

/**
 * Finds where the action is by comparing small copies of consecutive frames: the group of changed cells
 * that is strongest and nearest to the last one, skipping spots that change nearly all the time, such as a playing video.
 */
export class ActionFinder {
  private readonly gw: number;
  private readonly gh: number;
  private readonly counts: Uint16Array;
  private prev: Uint8Array | null = null;

  constructor(
    private readonly w: number,
    private readonly h: number,
    private readonly n: number,
  ) {
    this.gw = Math.ceil(w / CELL);
    this.gh = Math.ceil(h / CELL);
    this.counts = new Uint16Array(n * this.gw * this.gh);
  }

  /** Frame `i` as RGBA pixels. */
  push(i: number, rgba: Uint8ClampedArray | Uint8Array) {
    const { w, h, gw } = this;
    const g = new Uint8Array(w * h);
    for (let p = 0, q = 0; q < g.length; p += 4, q++) g[q] = (rgba[p]! * 77 + rgba[p + 1]! * 150 + rgba[p + 2]! * 29) >> 8;
    const prev = this.prev;
    this.prev = g;
    if (!prev || i >= this.n) return;
    const base = i * gw * this.gh;
    for (let y = 0; y < h; y++) {
      const row = base + ((y / CELL) | 0) * gw;
      for (let x = 0; x < w; x++) {
        const q = y * w + x;
        // compression noise stays under this, a pointer or a letter does not
        if (Math.abs(g[q]! - prev[q]!) > 24) this.counts[row + ((x / CELL) | 0)]++;
      }
    }
  }

  finish(t0: number, fps: number): Track {
    const { n, gw, gh, counts } = this;
    const cells = gw * gh;
    const freq = new Float32Array(cells);
    for (let f = 0; f < n; f++) for (let c = 0; c < cells; c++) if (counts[f * cells + c]! >= CELL_MIN) freq[c]++;
    const weight = Array.from(freq, (v) => (n > 30 && v / n > 0.6 ? 0.15 : 1));

    const act = new Array<number>(n).fill(0);
    const fx = new Array<number>(n).fill(NaN);
    const fy = new Array<number>(n).fill(NaN);
    let lastX = NaN;
    let lastY = NaN;
    const seen = new Uint8Array(cells);
    for (let f = 1; f < n; f++) {
      const base = f * cells;
      let on = 0;
      for (let c = 0; c < cells; c++) if (counts[base + c]! >= CELL_MIN) on++;
      if (!on) continue;
      if (on > cells * 0.35) {
        act[f] = -1;
        continue;
      }
      seen.fill(0);
      let best = 0;
      let bx = 0;
      let by = 0;
      for (let c = 0; c < cells; c++) {
        if (seen[c] || counts[base + c]! < CELL_MIN) continue;
        const stack = [c];
        seen[c] = 1;
        let score = 0;
        let sx = 0;
        let sy = 0;
        let mass = 0;
        while (stack.length) {
          const k = stack.pop()!;
          const v = counts[base + k]!;
          const cx = k % gw;
          const cy = (k / gw) | 0;
          score += v * weight[k]!;
          sx += (cx + 0.5) * v;
          sy += (cy + 0.5) * v;
          mass += v;
          for (let dy = -1; dy <= 1; dy++)
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
              const m = ny * gw + nx;
              if (!seen[m] && counts[base + m]! >= CELL_MIN) {
                seen[m] = 1;
                stack.push(m);
              }
            }
        }
        // cells at the right and bottom edges may be partly outside the frame
        const x = Math.min(1, ((sx / mass) * CELL) / this.w);
        const y = Math.min(1, ((sy / mass) * CELL) / this.h);
        if (!Number.isNaN(lastX)) score *= 1 + 2 * Math.exp(-((x - lastX) ** 2 + (y - lastY) ** 2) / 0.02);
        if (score > best) {
          best = score;
          bx = x;
          by = y;
        }
      }
      if (best < 4) continue;
      act[f] = 1;
      fx[f] = lastX = bx;
      fy[f] = lastY = by;
    }

    // still moments hold the last spot; the start takes the first one found
    const fill = (a: number[]) => {
      let cur = a.find((v) => !Number.isNaN(v)) ?? 0.5;
      return a.map((v) => (Number.isNaN(v) ? cur : (cur = v)));
    };
    const x = fill(fx);
    const y = fill(fy);
    const blur = (a: number[], sigma: number) => {
      const r = Math.max(1, Math.ceil(sigma * 3));
      const k = Array.from({ length: r * 2 + 1 }, (_, j) => Math.exp(-((j - r) ** 2) / (2 * sigma * sigma)));
      return a.map((_, j) => {
        let s = 0;
        let wsum = 0;
        for (let o = -r; o <= r; o++) {
          const v = a[j + o];
          if (v === undefined) continue;
          s += v * k[o + r]!;
          wsum += k[o + r]!;
        }
        return s / wsum;
      });
    };
    // on as the action starts, held a second after it stops
    const before = Math.round(0.15 * fps);
    const after = Math.round(1 * fps);
    const raw = act.map((_, j) => {
      for (let o = -after; o <= before; o++) if (act[j + o] === 1) return 1;
      return 0;
    });
    // footage with things moving in several places makes the focus leap about; a pointer travels
    let jumps = 0;
    let active = 0;
    for (let f = 1; f < n; f++) {
      if (act[f] !== 1) continue;
      active++;
      const p = fx.findLastIndex((v, j) => j < f && !Number.isNaN(v));
      if (p >= 0 && f - p <= 2 && Math.hypot(fx[f]! - fx[p]!, fy[f]! - fy[p]!) > 0.25) jumps++;
    }
    const scattered = active > fps ? Math.min(1, (jumps / active) * fps * 1.5) : 0;
    const r3 = (a: number[]) => a.map((v) => Math.round(v * 1000) / 1000);
    return {
      t0,
      step: 1 / fps,
      x: r3(blur(x, 0.25 * fps)),
      y: r3(blur(y, 0.25 * fps)),
      cx: r3(blur(x, 0.9 * fps)),
      cy: r3(blur(y, 0.9 * fps)),
      act,
      live: r3(blur(raw, 0.2 * fps)),
      busy: Math.max(act.filter((v) => v === -1).length / n, scattered),
    };
  }
}
