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
import { pools } from "@/engine";
import { byTape, dropMedia, insertMedia, moveClip, tapeLength, type Reel } from "@/engine/videoReels";

export interface MediaInfo {
  duration: number;
  width?: number;
  height?: number;
  hasAudio: boolean;
  hasVideo: boolean;
}

/** The panels in the editor's rail; several public pages open the same one. */
export type VideoTool = "media" | "cut" | "zoom" | "style" | "frame" | "resize" | "colour" | "fx" | "text" | "layers" | "motion" | "speed" | "audio";

/** A file brought into the editor; the timeline shows stretches of it as reels. */
export interface PoolMedia {
  id: string;
  file: File;
  info: MediaInfo | null;
  error?: string;
}

export interface VideoSettings {
  /** the parts of the tape that are kept, in tape seconds */
  segments: Segment[];
  /** the files laid end to end that make up the tape */
  reels: Reel[];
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
  reels: [],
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
  /** the first file, which names the project and the saved result */
  file: File | null;
  pool: PoolMedia[];
  /** brings files into the pool; with a place they also go on the timeline there, as clips in that order */
  addMedia(files: File[], place?: number | "end"): Promise<string[]>;
  /** puts a pool file on the timeline as a clip at a position among the clips */
  placeMedia(id: string, at: number | "end"): string | null;
  /** moves a clip to a position among the clips */
  moveClip(id: string, to: number): void;
  /** takes a file out of the pool and its clips off the timeline */
  removeMedia(id: string): boolean;
  /** reads every file in the pool again, after a reload, since what a file holds is not saved */
  readPool(): void;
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
    case "resize":
      return "frame";
    case "trim":
    case "speed":
      return "cut";
    case "colour":
    case "text":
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

const mediaId = () => `m${++seq}`;
const UNREADABLE = "This browser can't read this file. Convert it to MP4 or MP3 first, then edit it here.";

/** The facts the editor works from: the tape's length, and the frame of the first video on it. Null while a file on it is still being read. */
function projectInfo(pool: PoolMedia[], reels: Reel[]): MediaInfo | null {
  if (!reels.length) return null;
  const byId = new Map(pool.map((m) => [m.id, m.info]));
  const used = byTape(reels).map((r) => byId.get(r.media));
  if (used.some((i) => !i)) return null;
  const infos = used as MediaInfo[];
  const video = infos.find((i) => i.hasVideo);
  return { duration: tapeLength(reels), width: video?.width, height: video?.height, hasAudio: infos.some((i) => i.hasAudio), hasVideo: Boolean(video) };
}

export const useVideoStudio = create<State>((set, get) => {
  const patchMedia = (id: string, p: Partial<PoolMedia>) => set((st) => ({ pool: st.pool.map((m) => (m.id === id ? { ...m, ...p } : m)) }));
  /** reads a file's facts; the first file of a new project also becomes its first clip */
  const probe = async (m: PoolMedia): Promise<MediaInfo | null> => {
    let info: MediaInfo | null = null;
    try {
      const i = await pools.media.run((api) => api.probe(m.file));
      if (!i.hasVideo && !i.hasAudio) throw new Error("no tracks");
      info = i;
    } catch {
      info = null;
    }
    const st = get();
    if (!st.pool.some((x) => x.id === m.id && x.file === m.file)) return null;
    patchMedia(m.id, info ? { info, error: undefined } : { error: UNREADABLE });
    if (st.pool[0]?.id === m.id && !st.s.reels.length) {
      if (!info) return set({ error: UNREADABLE }), null;
      const reel: Reel = { id: segId(), media: m.id, at: 0, from: 0, dur: info.duration };
      const format = st.s.format || defaultFormat(st.ext, info, st.preset);
      // a project saved before files had reels already has its cuts; it only gains the reel under them
      if (st.s.segments.length) set({ s: { ...st.s, reels: [reel], format } });
      else {
        const fade = st.preset?.fade ? Math.min(2, info.duration / 4) : 0;
        set({ s: { ...st.s, reels: [reel], segments: [{ id: segId(), start: 0, end: info.duration }], format, fadeIn: fade, fadeOut: fade } });
      }
    }
    return info;
  };
  let opening: Promise<unknown> = Promise.resolve();

  const commit = (next: VideoSettings, key?: string) => {
    const t = performance.now();
    const merge = key && key === lastKey && t - lastAt < 1200;
    lastKey = key ?? null;
    lastAt = t;
    set((st) => (merge ? { s: next, future: [] } : { s: next, past: [...st.past.slice(-HISTORY), st.s], future: [] }));
  };

  return {
    file: null,
    pool: [],
    async addMedia(files, place) {
      if (!files.length) return [];
      if (!get().file) {
        get().load(files[0]!);
        files = files.slice(1);
        place = place === undefined ? undefined : "end";
      }
      await opening;
      const items: PoolMedia[] = files.map((file) => ({ id: mediaId(), file, info: null }));
      set((st) => ({ pool: [...st.pool, ...items] }));
      const clips: string[] = [];
      let k = place;
      for (const m of items) {
        const info = await probe(m);
        if (!info || k === undefined) continue;
        const c = get().placeMedia(m.id, k);
        if (!c) continue;
        clips.push(c);
        if (typeof k === "number") k++;
      }
      return clips;
    },
    readPool() {
      const [first, ...rest] = get().pool;
      if (!first) return;
      opening = probe(first);
      void opening.then(() => Promise.all(rest.map(probe)));
    },
    placeMedia(id, at) {
      const { s, pool } = get();
      const m = pool.find((x) => x.id === id);
      if (!m?.info || !s.reels.length) return null;
      const r = insertMedia(s, id, m.info.duration, at === "end" ? s.segments.length : at, segId);
      commit(r.s);
      set({ selected: r.clip });
      return r.clip;
    },
    moveClip(id, to) {
      const { s } = get();
      const next = moveClip(s, id, to, segId);
      if (next !== s) commit(next);
    },
    removeMedia(id) {
      const { s, pool } = get();
      const next = dropMedia(s, id);
      if (!next) return false;
      const rest = pool.filter((m) => m.id !== id);
      const first = rest[0];
      lastKey = null;
      // older steps still show the removed file, so the history starts again from here
      set({ pool: rest, s: next, past: [], future: [], selected: null, track: null, levels: null, ...(first && first.file !== get().file ? { file: first.file, ext: canonical(extOf(first.file.name)) } : {}) });
      return true;
    },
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
      const m: PoolMedia = { id: mediaId(), file, info: null };
      set({ assets: {}, track: null, levels: null, marks: [], file, pool: [m], ext: canonical(extOf(file.name)), stem: stemOf(file.name), info: null, error: null, selected: null, past: [], future: [], s: { ...DEFAULTS, mute: get().preset?.mute ?? false } });
      opening = probe(m);
    },
    setError: (error) => set({ error }),
    clear: () => set({ track: null, levels: null, marks: [], file: null, pool: [], info: null, error: null, s: DEFAULTS, past: [], future: [], selected: null }),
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
  /** absent in projects saved before the editor took several files */
  pool?: { id: string; file: File }[];
  ext: string;
  stem: string;
  s: VideoSettings;
  assets: Record<string, Blob>;
}

function snapshot(): SavedVideo | null {
  const { file, pool, ext, stem, s, assets } = useVideoStudio.getState();
  return file ? { file, pool: pool.map((m) => ({ id: m.id, file: m.file })), ext, stem, s, assets } : null;
}

async function restore() {
  const saved = await loadProject<SavedVideo>("video");
  if (!saved?.state.file || useVideoStudio.getState().file) return;
  const p = saved.state;
  seq = Math.max(seq, highestId(p));
  lastKey = null;
  // settings added in a later version start from their defaults
  const pool: PoolMedia[] = (p.pool?.length ? p.pool : [{ id: mediaId(), file: p.file }]).filter((m) => m.file).map((m) => ({ ...m, info: null }));
  useVideoStudio.setState({ file: p.file, pool, ext: p.ext, stem: p.stem, s: { ...DEFAULTS, ...p.s }, assets: Object.fromEntries(Object.entries(p.assets).filter(([, b]) => b)), info: null, error: null, selected: null, past: [], future: [] });
  useVideoStudio.getState().readPool();
}

if (typeof window !== "undefined") {
  // the project's facts follow its files and reels, so every change to either keeps them right
  useVideoStudio.subscribe((st, prev) => {
    if (st.pool === prev.pool && st.s.reels === prev.s.reels) return;
    const info = projectInfo(st.pool, st.s.reels);
    if (JSON.stringify(info) !== JSON.stringify(st.info)) useVideoStudio.setState({ info });
  });
  void restore().finally(() => autosave("video", useVideoStudio.subscribe, snapshot, (st, prev) => st.file !== prev.file || st.pool !== prev.pool || st.s !== prev.s || st.assets !== prev.assets));
}

// lets the browser console and end-to-end tests read the editor's state during development
if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __videoStudio: typeof useVideoStudio }).__videoStudio = useVideoStudio;
