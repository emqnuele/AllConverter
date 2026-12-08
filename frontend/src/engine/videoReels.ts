import type { Segment } from "./videoCompose";

/**
 * A stretch of one media file laid on the editor's tape. Everything in the edit (clips, texts, zooms, effects)
 * is timed in tape seconds, so a project made of many files reads exactly like one long file.
 */
export interface Reel {
  id: string;
  /** the pool media it shows */
  media: string;
  /** where it starts on the tape */
  at: number;
  /** where it starts in its file */
  from: number;
  dur: number;
}

interface Timed {
  id: string;
  from: number;
  to: number;
}

export interface Taped {
  segments: Segment[];
  reels: Reel[];
  texts: Timed[];
  layers: Timed[];
  zooms: Timed[];
  effects: Timed[];
}

const TIMED = ["texts", "layers", "zooms", "effects"] as const;
const EPS = 1e-6;

export const byTape = (reels: Reel[]) => [...reels].sort((a, b) => a.at - b.at);
export const tapeLength = (reels: Reel[]) => reels.reduce((n, r) => n + r.dur, 0);

/** The reel under a tape moment; the very end belongs to the last reel. */
export function reelAt(reels: Reel[], t: number): Reel | undefined {
  const list = byTape(reels);
  return list.find((r) => t >= r.at - EPS && t < r.at + r.dur - EPS) ?? (list.length && t >= tapeLength(list) - EPS ? list[list.length - 1] : undefined);
}

export const fileTime = (r: Reel, t: number) => r.from + (t - r.at);
export const tapeTime = (r: Reel, ft: number) => r.at + (ft - r.from);

/** a project of one file in its own order reads its tape as the file itself */
export function isPlainTape(reels: Reel[]): boolean {
  const media = reels[0]?.media;
  return reels.every((r) => r.media === media && Math.abs(r.at - r.from) < EPS);
}

const sortedSegs = (s: Taped) => [...s.segments].sort((a, b) => a.start - b.start);

/** Makes sure the clips at k-1 and k sit on different reels, splitting the reel in the cut between them. */
export function ensureGap<S extends Taped>(s: S, k: number, newId: () => string): S {
  const segs = sortedSegs(s);
  if (k <= 0 || k >= segs.length) return s;
  const a = segs[k - 1]!;
  const b = segs[k]!;
  const ra = reelAt(s.reels, a.start);
  const rb = reelAt(s.reels, b.start);
  if (!ra || !rb || ra.id !== rb.id) return s;
  const cut = a.end;
  const left: Reel = { ...ra, dur: cut - ra.at };
  const right: Reel = { id: newId(), media: ra.media, at: cut, from: fileTime(ra, cut), dur: ra.at + ra.dur - cut };
  return { ...s, reels: s.reels.flatMap((r) => (r.id === ra.id ? [left, right] : [r])) };
}

/** Lays the reels end to end in a new order; clips and everything timed on a reel move with it. */
export function retape<S extends Taped>(s: S, order: string[]): S {
  const old = new Map(s.reels.map((r) => [r.id, r]));
  const delta = new Map<string, number>();
  let at = 0;
  const reels: Reel[] = [];
  for (const id of order) {
    const r = old.get(id);
    if (!r) continue;
    delta.set(id, at - r.at);
    reels.push({ ...r, at });
    at += r.dur;
  }
  const shift = (t: number) => {
    const r = reelAt(s.reels, t);
    return r ? (delta.get(r.id) ?? 0) : 0;
  };
  const next = {
    ...s,
    reels,
    segments: s.segments.map((g) => {
      const d = shift(g.start);
      return d ? { ...g, start: g.start + d, end: g.end + d } : g;
    }),
  };
  for (const k of TIMED) {
    (next as Taped)[k] = s[k].map((x) => {
      const d = shift(x.from);
      return d ? { ...x, from: x.from + d, to: x.to + d } : x;
    });
  }
  return next;
}

/** reels in the order their clips play, reels with nothing kept last */
function reelOrder(s: Taped, segs: Segment[]): string[] {
  const order: string[] = [];
  for (const g of segs) {
    const r = reelAt(s.reels, g.start);
    if (r && !order.includes(r.id)) order.push(r.id);
  }
  for (const r of byTape(s.reels)) if (!order.includes(r.id)) order.push(r.id);
  return order;
}

/** Moves a clip so it plays at position `to` among the clips. */
export function moveClip<S extends Taped>(s: S, id: string, to: number, newId: () => string): S {
  const segs = sortedSegs(s);
  const i = segs.findIndex((g) => g.id === id);
  if (i < 0) return s;
  to = Math.max(0, Math.min(segs.length - 1, to));
  if (i === to) return s;
  let n = ensureGap(ensureGap(s, i, newId), i + 1, newId);
  // the clips that end up either side of it were neighbours before, so they may share a reel
  n = ensureGap(n, to < i ? to : to + 1, newId);
  const order = segs.filter((g) => g.id !== id);
  order.splice(to, 0, segs[i]!);
  return retape(n, reelOrder(n, order));
}

/** Puts a whole media file on the timeline as a new clip at position `k` among the clips. */
export function insertMedia<S extends Taped>(s: S, media: string, dur: number, k: number, newId: () => string): { s: S; clip: string } {
  const segs = sortedSegs(s);
  k = Math.max(0, Math.min(segs.length, k));
  const n = ensureGap(s, k, newId);
  const end = tapeLength(n.reels);
  const reel: Reel = { id: newId(), media, at: end, from: 0, dur };
  const clip: Segment = { id: newId(), start: end, end: end + dur };
  const withIt = { ...n, reels: [...n.reels, reel], segments: [...n.segments, clip] };
  const order = [...segs.slice(0, k), clip, ...segs.slice(k)];
  return { s: retape(withIt, reelOrder(withIt, order)), clip: clip.id };
}

/** Takes a media file off the timeline: its clips and what was timed on them go, the rest closes up. Null when nothing would be left. */
export function dropMedia<S extends Taped>(s: S, media: string): S | null {
  const gone = s.reels.filter((r) => r.media === media);
  if (!gone.length) return s;
  const inGone = (t: number) => gone.some((r) => t >= r.at - EPS && t < r.at + r.dur - EPS);
  const segments = s.segments.filter((g) => !inGone(g.start));
  if (!segments.length) return null;
  const kept = { ...s, segments } as S;
  for (const k of TIMED) (kept as Taped)[k] = s[k].filter((x) => !inGone(x.from));
  const order = reelOrder(kept, sortedSegs(kept)).filter((id) => !gone.some((r) => r.id === id));
  return retape(kept, order);
}

/**
 * Lays per-file samples, evenly spaced from t0, onto the tape: each tape moment reads its file at the matching time.
 * Files without a value read `fill`.
 */
export function stitch(reels: Reel[], per: (media: string) => { t0: number; step: number; values: number[] } | null, step: number, fill: number): number[] {
  const len = tapeLength(reels);
  const n = Math.max(1, Math.ceil(len / step));
  const out = new Array<number>(n);
  const list = byTape(reels);
  let ri = 0;
  for (let i = 0; i < n; i++) {
    const t = i * step;
    while (ri < list.length - 1 && t >= list[ri]!.at + list[ri]!.dur) ri++;
    const r = list[ri];
    const a = r ? per(r.media) : null;
    if (!r || !a || !a.values.length) {
      out[i] = fill;
      continue;
    }
    const j = Math.round((fileTime(r, t) - a.t0) / a.step);
    out[i] = a.values[Math.max(0, Math.min(a.values.length - 1, j))]!;
  }
  return out;
}
