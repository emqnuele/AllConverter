import { create } from "zustand";
import { canonical, categoryOf, extOf, stemOf } from "@/engine/formats";
import type { Rect } from "@/engine/imageEdit";
import { FLAT_EQ, type Eq } from "@/engine/audioFx";
import { SHADERS, defaultLook, type ShaderLook } from "@/engine/shaderBackdrops";
import { NO_DIP, NO_KEY, NO_LOOK, NO_MOTION, timeMap, type CanvasFill, type ChromaKey, type Dip, type Look, type Motion, type RangeEffect, type Segment, type VideoLayer, type VideoText } from "@/engine/videoCompose";
import { NO_HIGHLIGHT, NO_STYLE, type FrameStyle, type Highlight, type Levels, type Track, type Zoom } from "@/engine/videoSmart";
import type { VideoPreset, VideoToolId } from "@/seo/video";
import type { DenoiseStrength } from "@/engine/types";
import { autosave, highestId, loadProject } from "@/engine/projects";

export interface MediaInfo {
  duration: number;
  width?: number;
  height?: number;
  hasAudio: boolean;
  hasVideo: boolean;
}

/** The panels in the editor's rail; several public pages open the same one. */
export type VideoTool = "cut" | "zoom" | "style" | "frame" | "resize" | "colour" | "fx" | "text" | "layers" | "motion" | "speed" | "audio";

export interface VideoSettings {
  /** the parts of the source that are kept, in source seconds */
  segments: Segment[];
  speed: number;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** fractions of the turned frame */
  crop: Rect | null;
  aspect: number | null;
  fill: CanvasFill;
  shader: ShaderLook;
  height: number | null;
  /** frames per second of the result, or the source's own */
  fps: number | null;
  look: Look;
  texts: VideoText[];
  layers: VideoLayer[];
  motion: Motion;
  key: ChromaKey;
  dip: Dip;
  /** looks applied to stretches of the source, kept apart from the footage so they can be removed */
  effects: RangeEffect[];
  zooms: Zoom[];
  /** seconds a zoom takes to arrive and leave */
  zoomEase: number;
  zoomBlur: boolean;
  highlight: Highlight;
  style: FrameStyle;
  /** seconds the picture fades up from and down to black */
  vfadeIn: number;
  vfadeOut: number;
  eq: Eq;
  mute: boolean;
  /** decibels */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  denoise: boolean;
  /** how hard the noise model works, the same choice the AI noise tools give */
  denoiseStrength: DenoiseStrength;
  format: string;
  tier: "high" | "balanced" | "small";
  fast: boolean;
}

export const VIDEO_FORMATS = ["mp4", "webm", "mov", "mkv", "gif"];
export const AUDIO_FORMATS = ["mp3", "m4a", "aac", "wav", "flac", "opus", "ogg"];

const DEFAULTS: VideoSettings = {
  segments: [],
  speed: 1,
  rotate: 0,
  flipH: false,
  flipV: false,
  crop: null,
  aspect: null,
  fill: "blur",
  shader: defaultLook(SHADERS[0]!),
  height: null,
  fps: null,
  look: NO_LOOK,
  texts: [],
  layers: [],
  motion: NO_MOTION,
  key: NO_KEY,
  dip: NO_DIP,
  effects: [],
  zooms: [],
  zoomEase: 0.7,
  zoomBlur: true,
  highlight: NO_HIGHLIGHT,
  style: NO_STYLE,
  vfadeIn: 0,
  vfadeOut: 0,
  eq: FLAT_EQ,
  mute: false,
  volume: 0,
  fadeIn: 0,
  fadeOut: 0,
  denoise: false,
  denoiseStrength: "balanced",
  format: "",
  tier: "high",
  fast: false,
};

const HISTORY = 100;
let lastKey: string | null = null;
let lastAt = 0;
let seq = 0;
export const segId = () => `g${++seq}`;

/** a timed item that can be copied and pasted at another moment */
export type Clip =
  | { kind: "texts"; item: VideoText }
  | { kind: "layers"; item: VideoLayer }
  | { kind: "zooms"; item: Zoom }
  | { kind: "effects"; item: RangeEffect };

const SNAP_KEY = "ac-video-snap";
const readSnap = () => {
  try {
    return localStorage.getItem(SNAP_KEY) !== "0";
  } catch {
    return true;
  }
};

interface State {
  file: File | null;
  ext: string;
  stem: string;
  info: MediaInfo | null;
  error: string | null;
  tool: VideoTool;
  s: VideoSettings;
  past: VideoSettings[];
  future: VideoSettings[];
  /** the clip or text the timeline and inspector are working on */
  selected: string | null;
  preset: VideoPreset | undefined;
  /** pictures that image layers show, by key; only ever added to */
  assets: Record<string, Blob>;
  addAsset(b: Blob): string;
  /** what the analysis of this file found: where the action is and how loud it is */
  track: Track | null;
  levels: Levels | null;
  /** parts of the source shown hatched on the timeline while a smart cut is being chosen */
  marks: [number, number][];
  setAnalysis(p: Partial<Pick<State, "track" | "levels" | "marks">>): void;
  /** whether edges pull towards each other on the timeline; a preference, not part of the edit */
  snap: boolean;
  setSnap(v: boolean): void;
  clipboard: Clip | null;
  /** copies the selected text, overlay, zoom or effect */
  copy(): boolean;
  /** puts a copy of the clipboard at a moment and selects it */
  paste(at: number, duration: number): boolean;
  load(file: File): void;
  setInfo(info: MediaInfo): void;
  setError(e: string | null): void;
  clear(): void;
  setTool(t: VideoTool): void;
  select(id: string | null): void;
  /** consecutive changes with the same key, such as one drag, are one undo step */
  set(p: Partial<VideoSettings> | ((s: VideoSettings) => Partial<VideoSettings>), key?: string): void;
  undo(): void;
  redo(): void;
  /** cuts the clip under a moment in two */
  split(at: number): void;
  /** removes a clip; what follows closes the gap */
  removeSegment(id: string): void;
  applyPreset(tool: VideoToolId | null, p: VideoPreset | undefined): void;
}

export const isEditableMedia = (name: string) => {
  const c = categoryOf(canonical(extOf(name)));
  return c === "video" || c === "audio";
};

/** a container the browser writes, so an edited file comes back in the format it went in */
function defaultFormat(ext: string, info: MediaInfo, preset: VideoPreset | undefined): string {
  if (preset?.format && (info.hasVideo || AUDIO_FORMATS.includes(preset.format))) return preset.format;
  if (!info.hasVideo) return AUDIO_FORMATS.includes(ext) ? ext : ext === "oga" ? "ogg" : "mp3";
  return ["mp4", "webm", "mov", "mkv"].includes(ext) ? ext : "mp4";
}

export function toolForPage(tool: VideoToolId | null): VideoTool {
  switch (tool) {
    case "crop":
    case "rotate":
      return "frame";
    case "trim":
      return "cut";
    case "resize":
    case "colour":
    case "text":
    case "speed":
    case "audio":
    case "zoom":
    case "style":
    case "layers":
    case "motion":
      return tool;
    default:
      return "cut";
  }
}

/** The kept span, first to last clip, and the length of the edited result. */
let lastSpan: { segments: VideoSettings["segments"]; speed: number; span: ReturnType<typeof makeSpan> } | null = null;

function makeSpan(segments: VideoSettings["segments"], speed: number) {
  const m = timeMap(segments, speed);
  const first = m.segments[0];
  const last = m.segments[m.segments.length - 1];
  return { start: first?.start ?? 0, end: last?.end ?? 0, duration: m.duration, map: m };
}

/** asked for many times a frame by the player loop and the timeline, so the last one is kept */
export function spanOf(s: Pick<VideoSettings, "segments" | "speed">) {
  if (lastSpan?.segments !== s.segments || lastSpan.speed !== s.speed) lastSpan = { segments: s.segments, speed: s.speed, span: makeSpan(s.segments, s.speed) };
  return lastSpan.span;
}

export const useVideoStudio = create<State>((set, get) => {
  const commit = (next: VideoSettings, key?: string) => {
    const t = performance.now();
    const merge = key && key === lastKey && t - lastAt < 1200;
    lastKey = key ?? null;
    lastAt = t;
    set((st) => (merge ? { s: next, future: [] } : { s: next, past: [...st.past.slice(-HISTORY), st.s], future: [] }));
  };

  return {
    file: null,
    ext: "",
    stem: "",
    info: null,
    error: null,
    tool: "cut",
    s: DEFAULTS,
    past: [],
    future: [],
    selected: null,
    preset: undefined,
    assets: {},
    track: null,
    levels: null,
    marks: [],
    setAnalysis: (p) => set(p),
    snap: typeof window === "undefined" ? true : readSnap(),
    setSnap(snap) {
      set({ snap });
      try {
        localStorage.setItem(SNAP_KEY, snap ? "1" : "0");
      } catch {
        // private mode: the choice lasts for this visit
      }
    },
    clipboard: null,
    copy() {
      const { s, selected } = get();
      if (!selected) return false;
      for (const kind of ["texts", "layers", "zooms", "effects"] as const) {
        const item = (s[kind] as { id: string }[]).find((x) => x.id === selected);
        if (item) {
          set({ clipboard: { kind, item: structuredClone(item) } as Clip });
          return true;
        }
      }
      return false;
    },
    paste(at, duration) {
      const { clipboard: c, s } = get();
      if (!c) return false;
      const len = Math.min(c.item.to - c.item.from, duration);
      const from = Math.max(0, Math.min(at, duration - len));
      const item = { ...structuredClone(c.item), id: segId(), from, to: from + len };
      commit({ ...s, [c.kind]: [...(s[c.kind] as unknown[]), item] });
      set({ selected: item.id });
      return true;
    },
    addAsset(b) {
      const key = `v${++seq}`;
      set((st) => ({ assets: { ...st.assets, [key]: b } }));
      return key;
    },
    load(file) {
      lastKey = null;
      set({ assets: {}, track: null, levels: null, marks: [], file, ext: canonical(extOf(file.name)), stem: stemOf(file.name), info: null, error: null, selected: null, past: [], future: [], s: { ...DEFAULTS, mute: get().preset?.mute ?? false } });
    },
    setInfo(info) {
      const { ext, preset, s } = get();
      // a project brought back after a reload already has its cuts; only the facts about the file are new
      if (s.segments.length) return set({ info, s: s.format ? s : { ...s, format: defaultFormat(ext, info, preset) } });
      const fade = preset?.fade ? Math.min(2, info.duration / 4) : 0;
      set({
        info,
        s: { ...s, segments: [{ id: segId(), start: 0, end: info.duration }], format: defaultFormat(ext, info, preset), fadeIn: fade, fadeOut: fade },
      });
    },
    setError: (error) => set({ error }),
    clear: () => set({ track: null, levels: null, marks: [], file: null, info: null, error: null, s: DEFAULTS, past: [], future: [], selected: null }),
    setTool: (tool) => set({ tool }),
    select: (selected) => set({ selected }),
    set(p, key) {
      const s = get().s;
      commit({ ...s, ...(typeof p === "function" ? p(s) : p) }, key);
    },
    undo() {
      const { past, s, future } = get();
      if (!past.length) return;
      lastKey = null;
      set({ s: past[past.length - 1]!, past: past.slice(0, -1), future: [s, ...future] });
    },
    redo() {
      const { past, s, future } = get();
      if (!future.length) return;
      lastKey = null;
      set({ s: future[0]!, past: [...past, s], future: future.slice(1) });
    },
    split(at) {
      const { s } = get();
      const seg = s.segments.find((g) => at > g.start + 0.05 && at < g.end - 0.05);
      if (!seg) return;
      const right = { id: segId(), start: at, end: seg.end };
      commit({ ...s, segments: s.segments.flatMap((g) => (g.id === seg.id ? [{ ...g, end: at }, right] : [g])) });
      set({ selected: right.id });
    },
    removeSegment(id) {
      const { s } = get();
      if (s.segments.length <= 1) return;
      commit({ ...s, segments: s.segments.filter((g) => g.id !== id) });
      set({ selected: null });
    },
    applyPreset(tool, preset) {
      set((st) => ({
        tool: toolForPage(tool),
        preset,
        s: {
          ...st.s,
          mute: preset?.mute ?? st.s.mute,
          speed: preset?.speed ?? st.s.speed,
          aspect: preset?.aspect ?? st.s.aspect,
          eq: preset?.eq ?? st.s.eq,
          ...(preset?.format && st.info ? { format: defaultFormat(st.ext, st.info, preset) } : {}),
        },
      }));
    },
  };
});

/** what a reload brings back: the file and the edit, not the undo history or the analysis */
interface SavedVideo {
  file: File;
  ext: string;
  stem: string;
  s: VideoSettings;
  assets: Record<string, Blob>;
}

function snapshot(): SavedVideo | null {
  const { file, ext, stem, s, assets } = useVideoStudio.getState();
  return file ? { file, ext, stem, s, assets } : null;
}

async function restore() {
  const saved = await loadProject<SavedVideo>("video");
  if (!saved?.state.file || useVideoStudio.getState().file) return;
  const p = saved.state;
  seq = Math.max(seq, highestId(p));
  lastKey = null;
  // settings added in a later version start from their defaults
  useVideoStudio.setState({ file: p.file, ext: p.ext, stem: p.stem, s: { ...DEFAULTS, ...p.s }, assets: Object.fromEntries(Object.entries(p.assets).filter(([, b]) => b)), info: null, error: null, selected: null, past: [], future: [] });
}

if (typeof window !== "undefined") {
  void restore().finally(() => autosave("video", useVideoStudio.subscribe, snapshot, (st, prev) => st.file !== prev.file || st.s !== prev.s || st.assets !== prev.assets));
}

// lets the browser console and end-to-end tests read the editor's state during development
if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __videoStudio: typeof useVideoStudio }).__videoStudio = useVideoStudio;
