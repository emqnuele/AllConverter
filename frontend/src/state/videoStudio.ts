import { create } from "zustand";
import { canonical, categoryOf, extOf, stemOf } from "@/engine/formats";
import type { Rect } from "@/engine/imageEdit";
import type { VideoPreset, VideoToolId } from "@/seo/video";

export interface MediaInfo {
  duration: number;
  width?: number;
  height?: number;
  hasAudio: boolean;
  hasVideo: boolean;
}

export interface VideoSettings {
  start: number;
  end: number;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** fractions of the turned frame */
  crop: Rect | null;
  height: number | null;
  /** -100 to 100 each, 0 leaves the picture as it is */
  brightness: number;
  contrast: number;
  saturation: number;
  mute: boolean;
  volume: number;
  fadeIn: number;
  fadeOut: number;
  format: string;
  tier: "high" | "balanced" | "small";
  fast: boolean;
}

export const VIDEO_FORMATS = ["mp4", "webm", "mov", "mkv", "gif"];
export const AUDIO_FORMATS = ["mp3", "m4a", "aac", "wav", "flac", "opus", "ogg"];

const DEFAULTS: VideoSettings = {
  start: 0,
  end: 0,
  rotate: 0,
  flipH: false,
  flipV: false,
  crop: null,
  height: null,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  mute: false,
  volume: 0,
  fadeIn: 0,
  fadeOut: 0,
  format: "",
  tier: "high",
  fast: false,
};

interface State {
  file: File | null;
  ext: string;
  stem: string;
  info: MediaInfo | null;
  error: string | null;
  tool: VideoToolId | null;
  s: VideoSettings;
  preset: VideoPreset | undefined;
  load(file: File): void;
  setInfo(info: MediaInfo): void;
  setError(e: string | null): void;
  clear(): void;
  setTool(t: VideoToolId | null): void;
  set(p: Partial<VideoSettings>): void;
  applyPreset(tool: VideoToolId | null, p: VideoPreset | undefined): void;
}

/** The colour settings as a CSS filter, which the player shows and the encoder's canvas applies the same way. */
export function colourFilter(s: Pick<VideoSettings, "brightness" | "contrast" | "saturation">): string | null {
  if (!s.brightness && !s.contrast && !s.saturation) return null;
  return `brightness(${1 + s.brightness / 200}) contrast(${1 + s.contrast / 200}) saturate(${1 + s.saturation / 100})`;
}

export const isEditableMedia = (name: string) => {
  const c = categoryOf(canonical(extOf(name)));
  return c === "video" || c === "audio";
};

/** a container the browser writes, so a trimmed file comes back in the format it went in */
function defaultFormat(ext: string, info: MediaInfo, preset: VideoPreset | undefined): string {
  if (preset?.format && (info.hasVideo || AUDIO_FORMATS.includes(preset.format))) return preset.format;
  if (!info.hasVideo) return AUDIO_FORMATS.includes(ext) ? ext : ext === "oga" ? "ogg" : "mp3";
  return ["mp4", "webm", "mov", "mkv"].includes(ext) ? ext : "mp4";
}

export const useVideoStudio = create<State>((set, get) => ({
  file: null,
  ext: "",
  stem: "",
  info: null,
  error: null,
  tool: null,
  s: DEFAULTS,
  preset: undefined,
  load(file) {
    set({ file, ext: canonical(extOf(file.name)), stem: stemOf(file.name), info: null, error: null, s: { ...DEFAULTS, mute: get().preset?.mute ?? false } });
  },
  setInfo(info) {
    const { ext, preset, s } = get();
    set({
      info,
      s: {
        ...s,
        start: 0,
        end: info.duration,
        format: defaultFormat(ext, info, preset),
        fadeIn: preset?.fade ? Math.min(2, info.duration / 4) : 0,
        fadeOut: preset?.fade ? Math.min(2, info.duration / 4) : 0,
      },
    });
  },
  setError: (error) => set({ error }),
  clear: () => set({ file: null, info: null, error: null, s: DEFAULTS }),
  setTool: (tool) => set({ tool }),
  set: (p) => set((st) => ({ s: { ...st.s, ...p } })),
  applyPreset(tool, preset) {
    set((st) => ({ tool, preset, s: { ...st.s, mute: preset?.mute ?? st.s.mute, ...(preset?.format && st.info ? { format: defaultFormat(st.ext, st.info, preset) } : {}) } }));
  },
}));
