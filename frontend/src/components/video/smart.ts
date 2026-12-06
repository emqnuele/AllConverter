import * as Comlink from "comlink";
import { create } from "zustand";
import { pools } from "@/engine";
import type { Levels, Track, Zoom } from "@/engine/videoSmart";
import { segId, useVideoStudio } from "@/state/videoStudio";

/** progress of the analyses running now, so a panel opened midway still shows it */
export const useAnalysis = create<{ activity: number | null; levels: boolean }>(() => ({ activity: null, levels: false }));

const tracks = new WeakMap<File, Promise<Track | null>>();
const levels = new WeakMap<File, Promise<Levels | null>>();

/** Where the action is in the open video, worked out once per file. */
export function analyseActivity(): Promise<Track | null> {
  const { file, track } = useVideoStudio.getState();
  if (!file) return Promise.resolve(null);
  if (track) return Promise.resolve(track);
  let p = tracks.get(file);
  if (!p) {
    useAnalysis.setState({ activity: 0 });
    p = pools.media
      .run((api) => api.activity(file, Comlink.proxy((v: number) => useAnalysis.setState({ activity: v }))))
      .catch(() => null)
      .then((t) => {
        if (useVideoStudio.getState().file === file) useVideoStudio.getState().setAnalysis({ track: t });
        else tracks.delete(file);
        useAnalysis.setState({ activity: null });
        return t;
      });
    tracks.set(file, p);
  }
  return p;
}

/** How loud the open file is over time, worked out once per file. */
export function analyseLevels(): Promise<Levels | null> {
  const { file, levels: known } = useVideoStudio.getState();
  if (!file) return Promise.resolve(null);
  if (known) return Promise.resolve(known);
  let p = levels.get(file);
  if (!p) {
    useAnalysis.setState({ levels: true });
    p = pools.media
      .run((api) => api.levels(file))
      .catch(() => null)
      .then((l) => {
        if (useVideoStudio.getState().file === file) useVideoStudio.getState().setAnalysis({ levels: l });
        else levels.delete(file);
        useAnalysis.setState({ levels: false });
        return l;
      });
    levels.set(file, p);
  }
  return p;
}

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
