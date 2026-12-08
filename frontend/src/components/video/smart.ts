import * as Comlink from "comlink";
import { create } from "zustand";
import { pools } from "@/engine";
import type { Levels, Track, Zoom } from "@/engine/videoSmart";
import { segId, useVideoStudio } from "@/state/videoStudio";
import { isPlainTape, stitch, tapeLength } from "@/engine/videoReels";

/** progress of the analyses running now, so a panel opened midway still shows it */
export const useAnalysis = create<{ activity: number | null; levels: boolean }>(() => ({ activity: null, levels: false }));

const tracks = new WeakMap<File, Promise<Track | null>>();
const levels = new WeakMap<File, Promise<Levels | null>>();

/** each file of the project the tape reads, with how long it lasts there */
const tapeFiles = () => {
  const { pool, s } = useVideoStudio.getState();
  const used = new Set(s.reels.map((r) => r.media));
  return pool.filter((m) => used.has(m.id) && !m.error);
};

function trackOf(file: File, share: (v: number) => void): Promise<Track | null> {
  let p = tracks.get(file);
  if (!p) {
    p = pools.media.run((api) => api.activity(file, Comlink.proxy(share))).catch(() => null);
    tracks.set(file, p);
  }
  return p;
}

function levelsOf(file: File): Promise<Levels | null> {
  let p = levels.get(file);
  if (!p) {
    p = pools.media.run((api) => api.levels(file)).catch(() => null);
    levels.set(file, p);
  }
  return p;
}

/** Lays per-file tracks end to end in tape time, so the edit reads them as one. */
function tapeTrack(per: Map<string, Track>): Track | null {
  const { s } = useVideoStudio.getState();
  const first = per.get(s.reels[0]?.media ?? "");
  if (s.reels.length === 1 && isPlainTape(s.reels)) return first ?? null;
  const any = [...per.values()][0];
  if (!any) return null;
  const step = any.step;
  const lane = (k: "x" | "y" | "cx" | "cy" | "act" | "live", fill: number) => stitch(s.reels, (m) => { const t = per.get(m); return t ? { t0: t.t0, step: t.step, values: t[k] } : null; }, step, fill);
  const len = tapeLength(s.reels) || 1;
  const busy = s.reels.reduce((n, r) => n + (per.get(r.media)?.busy ?? 0) * r.dur, 0) / len;
  return { t0: 0, step, x: lane("x", 0.5), y: lane("y", 0.5), cx: lane("cx", 0.5), cy: lane("cy", 0.5), act: lane("act", 0), live: lane("live", 0), busy };
}

function tapeLevels(per: Map<string, Levels>): Levels | null {
  const { s } = useVideoStudio.getState();
  if (s.reels.length === 1 && isPlainTape(s.reels)) return per.get(s.reels[0]!.media) ?? null;
  const any = [...per.values()][0];
  if (!any) return null;
  return { t0: 0, step: any.step, db: stitch(s.reels, (m) => { const l = per.get(m); return l ? { t0: l.t0, step: l.step, values: l.db } : null; }, any.step, -90) };
}

let activityRun: Promise<Track | null> | null = null;
let levelsRun: Promise<Levels | null> | null = null;

/** Where the action is in the edit, worked out once per file and laid on the tape. */
export function analyseActivity(): Promise<Track | null> {
  const { track } = useVideoStudio.getState();
  if (track) return Promise.resolve(track);
  if (activityRun) return activityRun;
  const files = tapeFiles();
  if (!files.length) return Promise.resolve(null);
  const project = useVideoStudio.getState().file;
  useAnalysis.setState({ activity: 0 });
  activityRun = (async () => {
    const per = new Map<string, Track>();
    for (const [i, m] of files.entries()) {
      const t = await trackOf(m.file, (v) => useAnalysis.setState({ activity: (i + v) / files.length }));
      if (t) per.set(m.id, t);
    }
    const out = useVideoStudio.getState().file === project ? tapeTrack(per) : null;
    if (out) useVideoStudio.getState().setAnalysis({ track: out });
    return out;
  })().finally(() => {
    activityRun = null;
    useAnalysis.setState({ activity: null });
  });
  return activityRun;
}

/** How loud the edit is over time, worked out once per file and laid on the tape. */
export function analyseLevels(): Promise<Levels | null> {
  const { levels: known } = useVideoStudio.getState();
  if (known) return Promise.resolve(known);
  if (levelsRun) return levelsRun;
  const files = tapeFiles();
  if (!files.length) return Promise.resolve(null);
  const project = useVideoStudio.getState().file;
  useAnalysis.setState({ levels: true });
  levelsRun = (async () => {
    const per = new Map<string, Levels>();
    for (const m of files) {
      const l = await levelsOf(m.file);
      if (l) per.set(m.id, l);
    }
    const out = useVideoStudio.getState().file === project ? tapeLevels(per) : null;
    if (out) useVideoStudio.getState().setAnalysis({ levels: out });
    return out;
  })().finally(() => {
    levelsRun = null;
    useAnalysis.setState({ levels: false });
  });
  return levelsRun;
}

// moving or adding clips moves the tape under the analysis, so lay it out again from the per-file results
useVideoStudio.subscribe((st, prev) => {
  if (st.s.reels === prev.s.reels || st.file !== prev.file) return;
  const had = { track: Boolean(st.track), levels: Boolean(st.levels) };
  if (!had.track && !had.levels) return;
  st.setAnalysis({ track: null, levels: null });
  if (had.track) void analyseActivity();
  if (had.levels) void analyseLevels();
});

let lastScale = 2;
export const rememberScale = (v: number) => void (lastScale = v);

/** A zoom starting at a moment, or the one already there; it follows the action when that is known. */
export function addZoom(at: number, duration: number): string | null {
  const st = useVideoStudio.getState();
  const inside = st.s.zooms.find((z) => at >= z.from && at < z.to);
  if (inside) {
    st.select(inside.id);
    st.setTool("zoom");
    return inside.id;
  }
  const next = st.s.zooms.filter((z) => z.from > at).sort((a, b) => a.from - b.from)[0];
  const to = Math.min(duration, at + 3, next?.from ?? Infinity);
  if (to - at < 0.4) return null;
  const z: Zoom = { id: segId(), from: at, to, scale: lastScale, follow: Boolean(st.track), x: 0.5, y: 0.5 };
  st.set((s) => ({ zooms: [...s.zooms, z] }));
  st.select(z.id);
  st.setTool("zoom");
  return z.id;
}
