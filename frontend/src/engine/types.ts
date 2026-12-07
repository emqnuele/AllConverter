import type { MattingQuality } from "./aiModels";

export type ProgressFn = (pct: number, stage: string) => void;

export interface WorkerResult {
  blob: Blob;
  /** overrides the output extension, e.g. when several pages become a zip */
  ext?: string;
  width?: number;
  height?: number;
}

/** Thrown when the browser lacks a codec or feature; callers retry on the server. */
export class LocalUnsupported extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalUnsupported";
  }
}

export class Cancelled extends Error {
  constructor() {
    super("cancelled");
    this.name = "Cancelled";
  }
}

export interface ImageOptions {
  quality?: number;
  max_side?: number;
  rotate?: 0 | 90 | 180 | 270;
  flip?: "horizontal" | "vertical";
  grayscale?: boolean;
}

export interface MediaOptions {
  tier?: "high" | "balanced" | "small";
  height?: number;
  fps?: number;
  mute?: boolean;
  trim_start?: number;
  trim_end?: number;
  channels?: 1 | 2;
  sample_rate?: number;
}

export interface DocumentOptions {
  pages?: string;
  dpi?: number;
  paper_size?: "a4" | "letter" | "a3" | "a5" | "legal";
  landscape?: boolean;
  margin_mm?: number;
  font_size?: number;
  password?: string;
  new_password?: string;
  allow_print?: boolean;
  allow_copy?: boolean;
  allow_modify?: boolean;
  level?: "light" | "balanced" | "strong";
  sheet?: number;
  delimiter?: "," | ";" | "\t" | "|";
  /** tesseract languages joined with +, for ocr */
  lang?: string;
}

export interface VectorOptions {
  /** full colour shapes, black and white line art, or square pixels for pixel art */
  vector_mode?: "color" | "bw" | "pixel";
  vector_detail?: "low" | "medium" | "high";
}

export type JobOptions = ImageOptions & MediaOptions & DocumentOptions & VectorOptions;

export type CompressLevel = "small" | "balanced" | "high";

export interface CompressSettings {
  /** quality presets, or an exact size each file must fit under */
  mode: "level" | "size";
  level: CompressLevel;
  /** bytes, used when mode is "size" */
  target: number;
  /** "same" keeps each image in its own format where the browser can write it */
  imageFormat: "same" | "webp" | "avif" | "jpg";
  max_side?: number;
  /** video height cap in pixels */
  height?: number;
}

export interface CompressResult extends WorkerResult {
  ext: string;
  /** no smaller version was found, so the original bytes came back */
  kept?: boolean;
  /** the size goal could not be met without wrecking the file */
  missed?: boolean;
}

export type CutoutBackground = "transparent" | "color" | "blur";

export interface CutoutSettings {
  /** the small model, or the heavy one that is sharper on hair and glass */
  quality: MattingQuality;
  background: CutoutBackground;
  /** hex colour, used when background is "color" */
  color: string;
  /** png and webp keep transparency; jpg needs a filled background */
  format: "png" | "webp" | "jpg";
  /** trims the empty margin around the subject */
  crop: boolean;
}

export type DenoiseStrength = "light" | "balanced" | "strong";

export interface DenoiseSettings {
  strength: DenoiseStrength;
}

export interface UpscaleSettings {
  /** 2 or 4 times the width and height; the model always makes 4x, a 2x result is scaled down from it for sharpness */
  scale: 2 | 4;
  format: "png" | "jpg" | "webp";
}

export type BlurStyle = "blur" | "pixelate" | "solid";

export interface BlurSettings {
  faces: boolean;
  plates: boolean;
  style: BlurStyle;
}

export type WhisperSize = "tiny" | "base";

export interface TranscribeSettings {
  size: WhisperSize;
  /** a language code, or "auto" */
  language: string;
  format: "srt" | "vtt" | "txt";
  /** whisper can write english words for speech in any language */
  translate: boolean;
}

export interface AiResult extends WorkerResult {
  ext: string;
  /** what the tool found or made, said in a few words under the file: "3 faces hidden", "English, 42 lines" */
  note?: string;
  /** the timed lines a transcription heard, for the editor and for other caption formats */
  cues?: { start: number; end: number; text: string }[];
}

export interface AiPreset {
  /** the tool a page opens with, for files it can take */
  tool?: "cutout" | "upscale" | "blur" | "denoise" | "transcribe";
  cutout?: Partial<CutoutSettings>;
  denoise?: Partial<DenoiseSettings>;
  upscale?: Partial<UpscaleSettings>;
  blur?: Partial<BlurSettings>;
  transcribe?: Partial<TranscribeSettings>;
}
