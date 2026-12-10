/// <reference lib="webworker" />
import * as Comlink from "comlink";
import {
  ALL_FORMATS,
  AdtsOutputFormat,
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  CanvasSource,
  BlobSource,
  BufferTarget,
  CanvasSink,
  Conversion,
  FlacOutputFormat,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp3OutputFormat,
  Mp4OutputFormat,
  OggOutputFormat,
  Output,
  QUALITY_HIGH,
  QUALITY_LOW,
  QUALITY_MEDIUM,
  Quality,
  StreamTarget,
  WavOutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  type AudioCodec,
  type ConversionAudioOptions,
  type InputAudioTrack,
  type OutputFormat,
  type Target,
  type VideoCodec,
  VideoSample,
} from "mediabunny";
import type { AiResult, BlurSettings, CompressLevel, CompressResult, CompressSettings, DenoiseSettings, DenoiseStrength, MediaOptions, ProgressFn, WorkerResult } from "../types";
import { LocalUnsupported } from "../types";
import { opfsSink } from "../opfs";
import { DENOISE_RATE, createDenoiser } from "./denoise";
import { ensureFonts } from "../fonts";
import { EqFilter, isFlatEq, type Eq } from "../audioFx";
import { ActionFinder, type Levels, type Track } from "../videoSmart";
import { byTape, fileTime, reelAt, tapeTime, type Reel } from "../videoReels";
import { Composer, NO_LOOK, filterSupported, isNeutralLook, layoutFor, timeMap, type ComposeSpec } from "../videoCompose";

const registered = new Set<string>();

/** No browser ships an mp3 encoder and flac support is patchy; wasm encoders fill the gap. */
async function ensureEncoder(target: string) {
  if (registered.has(target)) return;
  registered.add(target);
  if (target === "mp3" && !(await canEncodeAudio("mp3"))) {
    const { registerMp3Encoder } = await import("@mediabunny/mp3-encoder");
    registerMp3Encoder();
  } else if (target === "flac" && !(await canEncodeAudio("flac"))) {
    const { registerFlacEncoder } = await import("@mediabunny/flac-encoder");
    registerFlacEncoder();
  }
}

const AUDIO_ONLY = new Set(["mp3", "m4a", "aac", "opus", "ogg", "flac", "wav"]);

function outputFormat(target: string, streaming: boolean): OutputFormat {
  // in-memory fast start buffers every sample until the end, which defeats streaming to disk
  const fastStart = streaming ? "reserve" : "in-memory";
  switch (target) {
    case "mp4":
    case "m4a":
      return new Mp4OutputFormat({ fastStart });
    case "mov":
      return new MovOutputFormat({ fastStart });
    case "mkv":
      return new MkvOutputFormat();
    case "webm":
      return new WebMOutputFormat();
    case "mp3":
      return new Mp3OutputFormat();
    case "wav":
      return new WavOutputFormat();
    case "ogg":
    case "opus":
      return new OggOutputFormat();
    case "aac":
      return new AdtsOutputFormat();
    case "flac":
      return new FlacOutputFormat();
    default:
      throw new LocalUnsupported(`no local muxer for .${target}`);
  }
}

const VIDEO_CODEC: Record<string, VideoCodec> = { mp4: "avc", mov: "avc", mkv: "avc", webm: "vp9" };
const AUDIO_CODEC: Record<string, AudioCodec> = {
  mp4: "aac", mov: "aac", mkv: "aac", m4a: "aac", aac: "aac",
  webm: "opus", ogg: "opus", opus: "opus", mp3: "mp3", flac: "flac", wav: "pcm-s16",
};
const QUALITY = { high: QUALITY_HIGH, balanced: QUALITY_MEDIUM, small: QUALITY_LOW };

// Windows' AAC encoder (Media Foundation) only takes these bitrates, 44.1 or 48 kHz, and mono, stereo or 5.1
const AAC_RATES = [96_000, 128_000, 160_000, 192_000];

interface SoundWish {
  codec?: AudioCodec;
  quality?: Quality;
  /** the bitrate behind `quality`, when it has one, so a refused rate can be swapped for the nearest accepted one */
  bitrate?: number;
  sampleRate?: number;
  numberOfChannels?: number;
  force?: boolean;
  /** false when the sound must be re-encoded (effects, retiming), so copying the source packets is no way out */
  copyable?: boolean;
}

/**
 * Mediabunny drops a sound track it cannot re-encode without a word, and the video comes out silent: Firefox and
 * Chromium on Linux have no AAC encoder, and Windows refuses AAC at most bitrates. This picks options that keep
 * the sound: the asked codec as asked, then at settings the platform encoder accepts, then the source packets
 * copied as they are, then any codec the container takes.
 */
async function keepSound(track: InputAudioTrack, format: OutputFormat, w: SoundWish): Promise<ConversionAudioOptions> {
  const base = { forceTranscode: w.force || undefined };
  const source = await track.getCodec().catch(() => null);
  const canCopy = w.copyable !== false && source !== null && format.getSupportedAudioCodecs().includes(source);
  const asked = { ...base, codec: w.codec, quality: w.quality, sampleRate: w.sampleRate, numberOfChannels: w.numberOfChannels };
  if (!(await track.canDecode().catch(() => false))) return canCopy ? base : asked;
  if (!w.codec) return asked;

  const channels = w.numberOfChannels ?? track.numberOfChannels;
  const rate = w.sampleRate ?? track.sampleRate;
  const qualities: (Quality | undefined)[] = [w.quality];
  if (w.codec === "aac") {
    const want = w.bitrate ?? 128_000;
    const near = [...AAC_RATES].sort((a, b) => Math.abs(a - want) - Math.abs(b - want) || a - b);
    qualities.push(...near.map((b) => new Quality({ bitrate: b })));
  }
  const layouts: [number, number][] = [[channels, rate]];
  if (channels > 2 || ![44_100, 48_000].includes(rate)) layouts.push([Math.min(channels, 2), 48_000]);
  for (const [numberOfChannels, sampleRate] of layouts) {
    for (const quality of qualities) {
      if (await canEncodeAudio(w.codec, { numberOfChannels, sampleRate, quality })) {
        return {
          ...base,
          codec: w.codec,
          quality,
          numberOfChannels: numberOfChannels !== track.numberOfChannels ? numberOfChannels : undefined,
          sampleRate: sampleRate !== track.sampleRate ? sampleRate : undefined,
        };
      }
    }
  }
  // with no codec named, mediabunny copies the packets when it can and otherwise takes whichever codec the container
  // accepts and the browser can write
  if (canCopy) return {};
  return { ...base, quality: w.quality, sampleRate: w.sampleRate, numberOfChannels: w.numberOfChannels };
}

/** Throws when the source had sound we meant to keep and the output would come out without it. */
async function assertSound(input: Input, conversion: Conversion, keep: boolean, error: (reason: string) => Error) {
  if (!keep || conversion.utilizedTracks.some((t) => t.type === "audio")) return;
  if (!(await input.getPrimaryAudioTrack())) return;
  const why = conversion.discardedTracks.filter((t) => t.track.type === "audio").map((t) => t.reason).join(", ") || "unknown";
  throw error(why);
}

const UNCOMPRESSED = new Set(["wav", "flac"]);

async function makeTarget(size: number, target: string, tab: string): Promise<{ target: Target; streaming: boolean; finish: () => Promise<Blob> }> {
  // uncompressed audio can come out ten times larger than its source
  const expected = UNCOMPRESSED.has(target) ? size * 10 : size;
  if (expected > 128 * 1024 * 1024) {
    const sink = await opfsSink(tab);
    if (sink) {
      return { target: new StreamTarget(sink.stream, { chunked: true }), streaming: true, finish: sink.finish };
    }
  }
  const buffer = new BufferTarget();
  return { target: buffer, streaming: false, finish: async () => new Blob([buffer.buffer!]) };
}

async function toGif(input: Input, opts: MediaOptions, progress: ProgressFn): Promise<Blob> {
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("This file has no video track.");
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const fps = Math.min(opts.fps ?? 12, 30);
  const height = Math.min(opts.height ?? 360, track.displayHeight);
  const width = Math.round((track.displayWidth / track.displayHeight) * height / 2) * 2;
  const start = opts.trim_start ?? (await track.getFirstTimestamp());
  const end = Math.min(opts.trim_end ?? Infinity, start + 60, await track.computeDuration());
  const sink = new CanvasSink(track, { width, height, fit: "contain", poolSize: 2 });
  const gif = GIFEncoder();
  const step = 1 / fps;
  const timestamps: number[] = [];
  for (let t = start; t < end; t += step) timestamps.push(t);
  let i = 0;
  for await (const frame of sink.canvasesAtTimestamps(timestamps)) {
    if (!frame) continue;
    const ctx = (frame.canvas as OffscreenCanvas).getContext("2d")!;
    const { data } = ctx.getImageData(0, 0, width, height);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), width, height, { palette, delay: Math.round(1000 / fps) });
    progress(++i / timestamps.length, "rendering gif");
  }
  gif.finish();
  return new Blob([gif.bytes()]);
}

/** A GIF of the edited timeline: every frame goes through the same composer as the video. */
async function editGif(input: Input, plan: EditPlan, map: Map, progress: ProgressFn, composed: ComposeSpec | null): Promise<Blob> {
  const track = await input.getPrimaryVideoTrack();
  if (!track) throw new Error("This file has no video track.");
  const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
  const fps = Math.min(plan.fps ?? 12, 30);
  const sw = track.displayWidth;
  const sh = track.displayHeight;
  const spec: ComposeSpec = composed ?? { rotate: 0, flipH: false, flipV: false, crop: null, aspect: null, fill: "black", look: NO_LOOK, texts: [] };
  const layout = layoutFor(sw, sh, spec, Math.min(plan.height ?? 360, 720));
  const composer = new Composer(layout, spec, sw, sh);
  const length = Math.min(map.duration, 60);
  const times: number[] = [];
  for (let t = 0; t < length; t += 1 / fps) times.push(map.toSrc(t));
  const sink = new CanvasSink(track, { poolSize: 2 });
  const gif = GIFEncoder();
  const { outW: w, outH: h } = layout;
  let i = 0;
  for await (const frame of sink.canvasesAtTimestamps(times)) {
    if (!frame) continue;
    const c = composer.render((ctx, dw, dh) => ctx.drawImage(frame.canvas, 0, 0, dw, dh), times[i] ?? 0, i / fps);
    const { data } = c.getContext("2d")!.getImageData(0, 0, w, h);
    const palette = quantize(data, 256);
    gif.writeFrame(applyPalette(data, palette), w, h, { palette, delay: Math.round(1000 / fps) });
    progress(++i / times.length, "rendering gif");
  }
  gif.finish();
  return new Blob([gif.bytes()]);
}

const VIDEO_OUT: Record<string, string> = { mp4: "mp4", m4v: "mp4", mov: "mov", mkv: "mkv", webm: "webm" };
const AUDIO_OUT: Record<string, string> = { mp3: "mp3", m4a: "m4a", aac: "m4a", ogg: "ogg", oga: "ogg", opus: "ogg", weba: "ogg" };
// qualitative levels map to a crf-like quantizer when the encoder offers one, so detail is spent where it shows
const VIDEO_LEVEL: Record<CompressLevel, { quality: number; height: number }> = {
  high: { quality: 0.55, height: Infinity },
  balanced: { quality: 0.38, height: 1080 },
  small: { quality: 0.22, height: 720 },
};
const AUDIO_KBPS: Record<CompressLevel, number> = { high: 192, balanced: 128, small: 80 };
const HEIGHTS = [2160, 1440, 1080, 720, 540, 480, 360, 240];

interface Plan {
  height?: number;
  /** frame rate cap; a 60 fps screen recording at 30 halves the frames to encode and doubles the bits each one gets */
  fps?: number;
  video?: Quality;
  audio: Quality;
  audioBps?: number;
}

/** Splits a byte budget between the tracks and picks the tallest picture that still gets enough bits per pixel. */
function budget(target: number, duration: number, width: number, height: number, fps: number, hasAudio: boolean, audioOnly: boolean): Plan {
  // containers and keyframes take a few percent of the file
  const bits = target * 8 * 0.94;
  const total = bits / Math.max(0.1, duration);
  if (audioOnly) {
    const bps = Math.round(Math.min(320_000, Math.max(24_000, total)));
    return { audio: new Quality({ bitrate: bps, bitrateMode: "constant" }), audioBps: bps };
  }
  const audioBps = hasAudio ? Math.min(128_000, Math.max(32_000, total * 0.1)) : 0;
  const videoBps = total - audioBps;
  if (videoBps < 60_000) throw new Error("This video is too long to fit in that size. Pick a larger size.");
  let pick = height;
  // around 0.06 bits per pixel is where h.264 still looks clean at web viewing sizes
  for (const h of HEIGHTS) {
    if (h > height) continue;
    pick = h;
    const w = (width / height) * h;
    if (videoBps / (w * h * Math.min(fps, 30)) >= 0.06) break;
  }
  return {
    height: pick < height ? pick : undefined,
    video: new Quality({ bitrate: Math.round(videoBps), bitrateMode: "constant" }),
    audio: new Quality({ bitrate: Math.round(audioBps || 64_000), bitrateMode: "constant" }),
    audioBps: Math.round(audioBps || 64_000),
    fps: fps > 32 ? 30 : undefined,
  };
}

async function encodeOnce(file: Blob, srcExt: string, ext: string, plan: Plan, opts: { mute: boolean; force: boolean }, progress: ProgressFn, tab: string, span: [number, number]): Promise<Blob> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    try {
      await input.getFormat();
    } catch {
      throw new LocalUnsupported(`the browser cannot demux .${srcExt}`);
    }
    await ensureEncoder(ext);
    const { target: out, streaming, finish } = await makeTarget(file.size, ext, tab);
    const output = new Output({ format: outputFormat(ext, streaming), target: out });
    const audioOnly = AUDIO_ONLY.has(ext);
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      showWarnings: false,
      video: audioOnly
        ? { discard: true }
        : (track) => ({
            codec: VIDEO_CODEC[ext],
            height: plan.height && plan.height < track.displayHeight ? plan.height : undefined,
            frameRate: plan.fps,
            quality: plan.video,
            forceTranscode: true,
          }),
      audio: opts.mute
        ? { discard: true }
        : (track) =>
            keepSound(track, output.format, {
              codec: AUDIO_CODEC[ext],
              quality: plan.audio,
              bitrate: plan.audioBps,
              sampleRate: ext === "webm" || ext === "ogg" ? 48000 : undefined,
              force: opts.force,
            }),
    });
    if (!conversion.isValid) throw new LocalUnsupported(`browser codecs cannot handle this file (${conversion.discardedTracks.map((t) => t.reason).join(", ")})`);
    await assertSound(input, conversion, !opts.mute, () => new Error("This browser can't read or re-encode this file's sound, so the result would be silent. Try another browser, or convert it to MP4 first."));
    conversion.onProgress = (p) => progress(span[0] + (span[1] - span[0]) * Math.min(0.99, p), "compressing");
    await conversion.execute();
    return await finish();
  } finally {
    input.dispose();
  }
}

async function compressMedia(file: Blob, srcExt: string, s: CompressSettings, progress: ProgressFn, tab: string): Promise<CompressResult> {
  const video = VIDEO_OUT[srcExt];
  const ext = video ?? AUDIO_OUT[srcExt] ?? "mp3";
  const audioOnly = !video;
  progress(0.01, "reading");
  const info = await api.probe(file);
  if (!audioOnly && !info.hasVideo) throw new Error("This file has no video track.");
  const fps = info.fps ?? 30;
  let plan: Plan;
  if (s.mode === "size") {
    if (file.size <= s.target) return { blob: file, ext: srcExt, kept: true };
    plan = budget(s.target, info.duration, info.width ?? 1280, info.height ?? 720, fps, info.hasAudio, audioOnly);
  } else {
    const lvl = VIDEO_LEVEL[s.level];
    const cap = Math.min(lvl.height, s.height ?? Infinity);
    plan = {
      height: info.height && cap < info.height ? cap : undefined,
      video: new Quality({ quality: lvl.quality }),
      audio: new Quality({ bitrate: AUDIO_KBPS[s.level] * 1000 }),
      audioBps: AUDIO_KBPS[s.level] * 1000,
      fps: s.level === "small" && fps > 32 ? 30 : undefined,
    };
  }
  if (!audioOnly && s.height && (!plan.height || s.height < plan.height) && info.height && s.height < info.height) plan.height = s.height;

  let blob = await encodeOnce(file, srcExt, ext, plan, { mute: false, force: true }, progress, tab, [0.02, s.mode === "size" ? 0.6 : 1]);
  // hardware encoders treat the bitrate as a hint; one corrective pass lands under the limit
  if (s.mode === "size" && blob.size > s.target) {
    const k = (s.target / blob.size) * 0.93;
    const again = budget(s.target * k, info.duration, info.width ?? 1280, info.height ?? 720, fps, info.hasAudio, audioOnly);
    blob = await encodeOnce(file, srcExt, ext, again, { mute: false, force: true }, progress, tab, [0.6, 1]);
  }
  progress(1, "done");
  if (blob.size >= file.size && ext === srcExt) return { blob: file, ext, kept: true, missed: s.mode === "size" };
  return { blob, ext, missed: s.mode === "size" && blob.size > s.target };
}

// cleaned audio keeps its container where the browser can write it; anything else becomes a plain wav
const DENOISE_OUT: Record<string, string> = {
  ...VIDEO_OUT,
  mp3: "mp3", m4a: "m4a", aac: "m4a", ogg: "ogg", oga: "ogg", opus: "ogg", weba: "ogg", flac: "flac", wav: "wav",
};

/** Follows the source's bitrate, with headroom for the second lossy pass, so a small voice memo stays small. */
async function cleanBitrate(track: InputAudioTrack): Promise<{ quality: Quality; bitrate: number }> {
  const { averageBitrate } = await track.computePacketStats(500);
  const bitrate = Math.round(Math.min(192_000, Math.max(64_000, averageBitrate * 1.5)));
  return { quality: new Quality({ bitrate }), bitrate };
}

async function denoiseMedia(file: Blob, srcExt: string, s: DenoiseSettings, progress: ProgressFn, tab: string): Promise<AiResult> {
  progress(0.01, "reading");
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const denoiser = await createDenoiser(s.strength);
  try {
    try {
      await input.getFormat();
    } catch {
      throw new LocalUnsupported(`the browser cannot demux .${srcExt}`);
    }
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error("This file has no sound to clean up.");
    const ext = DENOISE_OUT[srcExt] ?? "wav";
    await ensureEncoder(ext);
    const { target: out, streaming, finish } = await makeTarget(file.size, ext, tab);
    const output = new Output({ format: outputFormat(ext, streaming), target: out });
    const audioOnly = !VIDEO_OUT[srcExt];
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      showWarnings: false,
      // the picture is copied as it is; only the sound is rebuilt
      video: audioOnly ? { discard: true } : {},
      audio: {
        ...(await keepSound(track, output.format, { codec: AUDIO_CODEC[ext], sampleRate: DENOISE_RATE, ...(await cleanBitrate(track)), force: true, copyable: false })),
        process: (sample) => denoiser.process(sample),
        processedSampleRate: DENOISE_RATE,
      },
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.type === "audio")) {
      throw new LocalUnsupported(`browser codecs cannot handle this file (${conversion.discardedTracks.map((t) => t.reason).join(", ")})`);
    }
    conversion.onProgress = (p) => progress(Math.min(0.99, p), "removing noise");
    await conversion.execute();
    progress(1, "done");
    return { blob: await finish(), ext };
  } finally {
    denoiser.close();
    input.dispose();
  }
}

export interface EditPlan {
  /** kept parts of the source, in seconds */
  segments: { start: number; end: number; speed?: number }[];
  speed: number;
  /** the pictures image layers show, by key */
  assets?: Record<string, Blob>;
  /** how the picture eases in and out of black at the ends, in seconds */
  vfadeIn?: number;
  vfadeOut?: number;
  eq?: Eq;
  /** how each frame is turned, cropped, coloured and titled; null leaves the picture as it is */
  compose: ComposeSpec | null;
  height: number | null;
  fps: number | null;
  mute: boolean;
  /** decibels */
  volume: number;
  fadeIn: number;
  fadeOut: number;
  denoise: boolean;
  denoiseStrength?: DenoiseStrength;
  format: string;
  tier: "high" | "balanced" | "small";
  /** keep packets as they are where possible: instant, but cuts land on key frames */
  fast: boolean;
}

type Map = ReturnType<typeof timeMap>;

/** Gain, fades and a soft limiter on the edited timeline, so a louder file rounds off its peaks instead of clipping. */
function shape(sample: AudioSample, plan: EditPlan, length: number, eq: EqFilter | null): AudioSample {
  const gain = Math.pow(10, plan.volume / 20);
  const n = sample.numberOfFrames;
  const ch = sample.numberOfChannels;
  const rate = sample.sampleRate;
  const data = new Float32Array(n * ch);
  for (let c = 0; c < ch; c++) sample.copyTo(data.subarray(c * n, (c + 1) * n), { planeIndex: c, format: "f32-planar" });
  const t0 = sample.timestamp;
  sample.close();
  eq?.process(data, n, ch, rate);
  for (let i = 0; i < n; i++) {
    const t = t0 + i / rate;
    let g = gain;
    if (plan.fadeIn > 0 && t < plan.fadeIn) g *= Math.pow(Math.max(0, t) / plan.fadeIn, 2);
    if (plan.fadeOut > 0 && t > length - plan.fadeOut) g *= Math.pow(Math.max(0, length - t) / plan.fadeOut, 2);
    for (let c = 0; c < ch; c++) {
      let v = data[c * n + i]! * g;
      const a = Math.abs(v);
      if (a > 0.89) v = Math.sign(v) * (0.89 + 0.11 * Math.tanh((a - 0.89) / 0.11));
      data[c * n + i] = v;
    }
  }
  return new AudioSample({ data, format: "f32-planar", numberOfChannels: ch, sampleRate: rate, timestamp: t0 });
}

/** The parts of a block of sound that fall inside kept clips, moved to their place on the edited timeline and sped up or slowed down. */
function retime(sample: AudioSample, map: Map, offset: number): AudioSample[] {
  const n = sample.numberOfFrames;
  const ch = sample.numberOfChannels;
  const rate = sample.sampleRate;
  const t0 = sample.timestamp + offset;
  const t1 = t0 + n / rate;
  const touched = map.segments.filter((g) => g.end > t0 && g.start < t1);
  if (!touched.length) {
    sample.close();
    return [];
  }
  const data = new Float32Array(n * ch);
  for (let c = 0; c < ch; c++) sample.copyTo(data.subarray(c * n, (c + 1) * n), { planeIndex: c, format: "f32-planar" });
  sample.close();
  const out: AudioSample[] = [];
  for (const g of touched) {
    const i0 = Math.max(0, Math.ceil((g.start - t0) * rate));
    const i1 = Math.min(n, Math.floor((g.end - t0) * rate));
    if (i1 <= i0) continue;
    const at = map.toOut(t0 + i0 / rate);
    if (at === null) continue;
    const len = i1 - i0;
    const speed = map.speedOf(g.id);
    // linear resampling keeps it simple and in sync; pitch follows the speed like a tape would
    const m = speed === 1 ? len : Math.max(1, Math.round(len / speed));
    const piece = new Float32Array(m * ch);
    for (let c = 0; c < ch; c++) {
      const src = data.subarray(c * n + i0, c * n + i1);
      const dst = piece.subarray(c * m, (c + 1) * m);
      if (m === len) dst.set(src);
      else
        for (let j = 0; j < m; j++) {
          const x = (j * (len - 1)) / Math.max(1, m - 1);
          const k = Math.floor(x);
          const f = x - k;
          dst[j] = src[k]! * (1 - f) + (src[Math.min(len - 1, k + 1)] ?? 0) * f;
        }
    }
    out.push(new AudioSample({ data: piece, format: "f32-planar", numberOfChannels: ch, sampleRate: rate, timestamp: at }));
  }
  return out;
}


/** Linear resample of planar float audio to a new rate and channel count. */
function resample(sample: AudioSample, rate: number, channels: number): Float32Array & { frames?: number } {
  const n = sample.numberOfFrames;
  const ch = sample.numberOfChannels;
  const src = new Float32Array(n * ch);
  for (let c = 0; c < ch; c++) sample.copyTo(src.subarray(c * n, (c + 1) * n), { planeIndex: c, format: "f32-planar" });
  const m = Math.max(1, Math.round((n * rate) / sample.sampleRate));
  const out = new Float32Array(m * channels);
  for (let c = 0; c < channels; c++) {
    // a mono source feeds both sides; extra channels are dropped
    const from = src.subarray(Math.min(c, ch - 1) * n, Math.min(c, ch - 1) * n + n);
    for (let j = 0; j < m; j++) {
      const x = (j * (n - 1)) / Math.max(1, m - 1);
      const k = Math.floor(x);
      const f = x - k;
      out[c * m + j] = from[k]! * (1 - f) + (from[Math.min(n - 1, k + 1)] ?? 0) * f;
    }
  }
  return Object.assign(out, { frames: m });
}

/**
 * Hides faces and number plates in every frame. The detectors look at each frame on its own; a box found in one frame is
 * kept for the next two as well, so a face the detector misses for a moment, turned or blurred by motion, stays hidden.
 */
async function blurVideo(file: Blob, srcExt: string, s: BlurSettings, progress: ProgressFn, tab: string): Promise<AiResult> {
  if (!s.faces && !s.plates) throw new Error("Choose faces, number plates or both.");
  progress(0.01, "reading");
  const { detect, hide, warmUp } = await import("./detect");
  await warmUp(s, (p, stage) => progress(0.01 + p * 0.1, stage));
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    try {
      await input.getFormat();
    } catch {
      throw new LocalUnsupported(`the browser cannot read .${srcExt}`);
    }
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error("This file has no picture to blur.");
    const ext = VIDEO_OUT[srcExt] ?? "mp4";
    await ensureEncoder(ext);
    const { target: out, streaming, finish } = await makeTarget(file.size, ext, tab);
    const output = new Output({ format: outputFormat(ext, streaming), target: out });
    // blurred areas cost almost nothing to encode, so the source's own bitrate, with a little headroom, keeps the quality
    const { averageBitrate } = await track.computePacketStats(300);
    const quality = averageBitrate > 0 ? new Quality({ bitrate: Math.round(Math.min(12_000_000, Math.max(300_000, averageBitrate * 1.3))) }) : QUALITY_HIGH;
    let canvas: OffscreenCanvas | null = null;
    let recent: Awaited<ReturnType<typeof detect>>[] = [];
    let found = 0;
    const conversion = await Conversion.init({
      input,
      output,
      tracks: "primary",
      showWarnings: false,
      video: {
        codec: VIDEO_CODEC[ext],
        quality,
        forceTranscode: true,
        allowTransformationMetadata: false,
        process: async (sample) => {
          const w = sample.displayWidth;
          const h = sample.displayHeight;
          if (!canvas || canvas.width !== w || canvas.height !== h) canvas = new OffscreenCanvas(w, h);
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          sample.draw(ctx, 0, 0, w, h);
          const regions = await detect(canvas, w, h, s);
          found = Math.max(found, regions.length);
          recent = [regions, ...recent].slice(0, 3);
          hide(ctx, recent.flat(), s.style, w, h);
          return new VideoSample(canvas, { timestamp: sample.timestamp, duration: sample.duration });
        },
      },
      audio: {},
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.type === "video")) {
      throw new LocalUnsupported(`browser codecs cannot handle this file (${conversion.discardedTracks.map((t) => t.reason).join(", ")})`);
    }
    conversion.onProgress = (p) => progress(0.12 + Math.min(0.87, p * 0.87), "blurring");
    await conversion.execute();
    progress(1, "done");
    return { blob: await finish(), ext, note: found ? "Faces and plates hidden" : "Nothing found to hide" };
  } finally {
    input.dispose();
  }
}

export interface TapePlan extends EditPlan {
  /** how the pool's files lie on the tape the segments are timed in */
  reels: Reel[];
  /** the project's frame, the first video's size; null for sound only */
  frame: { w: number; h: number } | null;
}

const TAPE_RATE = 48000;

/** A file of another shape sits inside the frame, as large as it fits, on black. */
function drawFit(ctx: OffscreenCanvasRenderingContext2D, src: CanvasImageSource & { width: number; height: number }, w: number, h: number) {
  const k = Math.min(w / src.width, h / src.height);
  const dw = src.width * k;
  const dh = src.height * k;
  if (Math.abs(dw - w) > 1 || Math.abs(dh - h) > 1) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(src, (w - dw) / 2, (h - dh) / 2, dw, dh);
}

/** The stretches of each kept clip, in play order, with the reel each lies on. */
function pieces(map: Map, reels: Reel[]) {
  const list = byTape(reels);
  const out: { reel: Reel; from: number; to: number }[] = [];
  for (const g of map.segments)
    for (const r of list) {
      const from = Math.max(g.start, r.at);
      const to = Math.min(g.end, r.at + r.dur);
      if (to - from > 1e-4) out.push({ reel: r, from, to });
    }
  return out;
}

/** Sound from a file, as 48 kHz stereo placed on the tape and cut to a stretch of it. */
function onTape(smp: AudioSample, r: Reel, from: number, to: number): AudioSample | null {
  const data = resample(smp, TAPE_RATE, 2);
  const n = data.frames ?? data.length / 2;
  const t0 = tapeTime(r, smp.timestamp);
  smp.close();
  const i0 = Math.max(0, Math.ceil((from - t0) * TAPE_RATE));
  const i1 = Math.min(n, Math.floor((to - t0) * TAPE_RATE));
  if (i1 <= i0) return null;
  const m = i1 - i0;
  const piece = new Float32Array(m * 2);
  for (let c = 0; c < 2; c++) piece.set(data.subarray(c * n + i0, c * n + i1), c * m);
  return new AudioSample({ data: piece, format: "f32-planar", numberOfChannels: 2, sampleRate: TAPE_RATE, timestamp: t0 + i0 / TAPE_RATE });
}

/** silence on the tape, for a clip from a file with no sound */
function* quiet(from: number, to: number) {
  const step = 0.1;
  for (let t = from; t < to - 1e-6; t += step) {
    const m = Math.max(1, Math.round(Math.min(step, to - t) * TAPE_RATE));
    yield new AudioSample({ data: new Float32Array(m * 2), format: "f32-planar", numberOfChannels: 2, sampleRate: TAPE_RATE, timestamp: t });
  }
}

/** Cut, retime, reframe and mix clips from several files in one pass, reading each straight from its own file. */
async function editTape(media: Record<string, Blob>, plan: TapePlan, progress: ProgressFn, tab: string): Promise<WorkerResult & { ext: string }> {
  progress(0.01, "reading");
  const map = timeMap(plan.segments.map((g, i) => ({ id: String(i), ...g })), plan.speed);
  if (!map.segments.length) throw new Error("Nothing is left to save. Keep at least one part of the video.");
  const inputs = new Map(Object.entries(media).map(([id, b]) => [id, new Input({ source: new BlobSource(b), formats: ALL_FORMATS })]));
  const loaded = plan.assets ? await Promise.all(Object.entries(plan.assets).map(async ([k, b]) => [k, await createImageBitmap(b)] as const)) : [];
  const denoiser = plan.denoise && !plan.mute ? await createDenoiser(plan.denoiseStrength ?? "balanced") : null;
  try {
    const videoOf = new Map<string, Awaited<ReturnType<Input["getPrimaryVideoTrack"]>>>();
    const audioOf = new Map<string, InputAudioTrack | null>();
    for (const [id, input] of inputs) {
      try {
        await input.getFormat();
      } catch {
        throw new LocalUnsupported("the browser cannot read one of these files");
      }
      videoOf.set(id, await input.getPrimaryVideoTrack());
      audioOf.set(id, await input.getPrimaryAudioTrack());
    }
    const spec: ComposeSpec | null = plan.compose
      ? { ...plan.compose, assets: Object.fromEntries(loaded), cuts: map.offsets.slice(1), total: map.duration, fadeIn: plan.vfadeIn || undefined, fadeOut: plan.vfadeOut || undefined }
      : null;
    if (spec?.texts.length) await ensureFonts();
    if (spec && !isNeutralLook(spec.look) && !filterSupported()) throw new LocalUnsupported("this browser cannot change the colours of a video");
    const parts = pieces(map, plan.reels);
    const target = plan.format;
    const audioOnly = AUDIO_ONLY.has(target);
    const W = plan.frame?.w ?? 0;
    const H = plan.frame?.h ?? 0;
    if (!audioOnly && (!plan.frame || !spec)) throw new Error("There is no picture to save. Pick a sound format instead.");

    if (target === "gif") {
      const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
      const fps = Math.min(plan.fps ?? 12, 30);
      const layout = layoutFor(W, H, spec!, Math.min(plan.height ?? 360, 720));
      const composer = new Composer(layout, spec!, W, H);
      const gif = GIFEncoder();
      const length = Math.min(map.duration, 60);
      const times: number[] = [];
      for (let t = 0; t < length; t += 1 / fps) times.push(map.toSrc(t));
      const sinks = new Map<string, InstanceType<typeof CanvasSink>>();
      // runs of moments on the same file are read together, so each file is walked once per run
      let i = 0;
      while (i < times.length) {
        const r = reelAt(plan.reels, times[i]!);
        let j = i;
        while (j < times.length && reelAt(plan.reels, times[j]!) === r) j++;
        const track = r ? videoOf.get(r.media) : null;
        const run = times.slice(i, j);
        const frames: (OffscreenCanvas | HTMLCanvasElement | null)[] = [];
        if (r && track) {
          let sink = sinks.get(r.media);
          if (!sink) sinks.set(r.media, (sink = new CanvasSink(track, { poolSize: 2 })));
          for await (const f of sink.canvasesAtTimestamps(run.map((t) => fileTime(r, t)))) frames.push(f ? (f.canvas as OffscreenCanvas) : null);
        }
        run.forEach((t, k) => {
          const f = frames[k];
          const c = composer.render((ctx, w, h) => (f ? drawFit(ctx as OffscreenCanvasRenderingContext2D, f, w, h) : ((ctx.fillStyle = "#000"), ctx.fillRect(0, 0, w, h))), t, (i + k) / fps);
          const { data } = c.getContext("2d")!.getImageData(0, 0, layout.outW, layout.outH);
          const palette = quantize(data, 256);
          gif.writeFrame(applyPalette(data, palette), layout.outW, layout.outH, { palette, delay: Math.round(1000 / fps) });
        });
        i = j;
        progress(i / times.length, "rendering gif");
      }
      gif.finish();
      return { blob: new Blob([gif.bytes()]), ext: "gif" };
    }

    await ensureEncoder(target);
    const size = Object.values(media).reduce((n, b) => n + b.size, 0);
    const { target: out, streaming, finish } = await makeTarget(size, target, tab);
    const output = new Output({ format: outputFormat(target, streaming), target: out });
    const quality = QUALITY[plan.tier];
    const layout = !audioOnly ? layoutFor(W, H, spec!, plan.height) : null;
    const canvas = layout ? new OffscreenCanvas(layout.outW, layout.outH) : null;
    const vsrc = canvas ? new CanvasSource(canvas, { codec: VIDEO_CODEC[target]!, bitrate: quality }) : null;
    if (vsrc) output.addVideoTrack(vsrc, plan.fps ? { frameRate: plan.fps } : undefined);
    const heard = [...audioOf.values()].some(Boolean) && (!plan.mute || audioOnly);
    if (audioOnly && !heard) throw new Error("These clips have no sound to keep.");
    const asrc = heard ? new AudioSampleSource({ codec: AUDIO_CODEC[target]!, bitrate: quality }) : null;
    if (asrc) output.addAudioTrack(asrc);
    await output.start();

    const length = map.duration;
    const fastest = Math.max(...map.segments.map((g) => map.speedOf(g.id)));
    const minGap = 1 / (plan.fps ?? (fastest > 1 ? 60 : 1000));
    let vDone = vsrc ? 0 : 1;
    let aDone = asrc ? 0 : 1;
    const report = () => progress(Math.min(0.99, 0.02 + 0.97 * Math.min(vDone, aDone)), "encoding");

    const doVideo = async () => {
      if (!vsrc || !canvas || !layout) return;
      const ctx = canvas.getContext("2d")!;
      const composer = new Composer(layout, spec!, W, H);
      const sinks = new Map<string, InstanceType<typeof CanvasSink>>();
      let lastOut = -Infinity;
      const put = async (frame: OffscreenCanvas, at: number, duration: number) => {
        ctx.drawImage(frame, 0, 0);
        await vsrc.add(at, duration);
        vDone = Math.min(1, at / Math.max(0.01, length));
        report();
      };
      for (const p of parts) {
        const track = videoOf.get(p.reel.media);
        if (!track) {
          // a file with only sound shows black, with everything drawn over it
          const fps = plan.fps ?? 30;
          for (let t = p.from; t < p.to - 1e-6; t += map.speedAt(t) / fps) {
            const at = map.toOut(t + 1e-6);
            if (at === null || at - lastOut < minGap - 1e-4) continue;
            lastOut = at;
            await put(composer.render((c, w, h) => ((c.fillStyle = "#000"), c.fillRect(0, 0, w, h)), t, at), at, 1 / fps);
          }
          continue;
        }
        let sink = sinks.get(p.reel.media);
        if (!sink) sinks.set(p.reel.media, (sink = new CanvasSink(track, { poolSize: 2 })));
        for await (const f of sink.canvases(fileTime(p.reel, p.from), fileTime(p.reel, p.to))) {
          const t = tapeTime(p.reel, f.timestamp);
          if (t < p.from - 1e-3 && t + f.duration <= p.from) continue;
          const at = map.toOut(Math.max(p.from, t) + 1e-6);
          if (at === null || at - lastOut < minGap - 1e-4) continue;
          lastOut = at;
          const frame = composer.render((c, w, h) => drawFit(c as OffscreenCanvasRenderingContext2D, f.canvas as OffscreenCanvas, w, h), Math.max(p.from, t), at);
          await put(frame, at, f.duration / map.speedAt(Math.max(p.from, t) + 1e-6));
        }
      }
      vDone = 1;
    };

    const doAudio = async () => {
      if (!asrc) return;
      const eqFilter = plan.eq && !isFlatEq(plan.eq) ? new EqFilter(plan.eq) : null;
      const send = async (smp: AudioSample) => {
        for (const part of retime(smp, map, 0)) {
          const clean = denoiser ? denoiser.process(part) : part;
          if (!clean) continue;
          const shaped = shape(clean, plan, length, eqFilter);
          await asrc.add(shaped);
          shaped.close();
        }
      };
      for (const p of parts) {
        const track = audioOf.get(p.reel.media);
        if (!track) {
          for (const q of quiet(p.from, p.to)) await send(q);
        } else {
          for await (const smp of new AudioSampleSink(track).samples(fileTime(p.reel, p.from), fileTime(p.reel, p.to))) {
            const piece = onTape(smp, p.reel, p.from, p.to);
            if (piece) await send(piece);
          }
        }
        aDone = Math.min(1, (map.toOut(p.to - 1e-6) ?? length) / Math.max(0.01, length));
        report();
      }
      aDone = 1;
    };

    await Promise.all([doVideo(), doAudio()]);
    await output.finalize();
    progress(1, "done");
    return { blob: await finish(), ext: target };
  } finally {
    denoiser?.close();
    loaded.forEach(([, b]) => b.close());
    inputs.forEach((i) => i.dispose());
  }
}

const api = {
  blurVideo,
  editTape,
  /** Joins clips one after another into a single file, each fitted to the first clip's frame. */
  async join(files: Blob[], target: string, progress: ProgressFn, tab: string): Promise<WorkerResult & { ext: string }> {
    progress(0.01, "reading");
    const inputs = files.map((f) => new Input({ source: new BlobSource(f), formats: ALL_FORMATS }));
    try {
      const videos = await Promise.all(inputs.map((i) => i.getPrimaryVideoTrack()));
      const audios = await Promise.all(inputs.map((i) => i.getPrimaryAudioTrack()));
      const first = videos.find(Boolean);
      if (!first) throw new Error("None of these files has a picture to join.");
      for (const v of videos) if (v && !(await v.canDecode())) throw new LocalUnsupported("the browser cannot read one of these clips");
      const hasAudio = audios.some(Boolean);
      await ensureEncoder(target);
      const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
      const k = Math.min(1, 1920 / Math.max(first.displayWidth, first.displayHeight));
      const W = even(first.displayWidth * k);
      const H = even(first.displayHeight * k);
      const { target: out, streaming, finish } = await makeTarget(files.reduce((n, f) => n + f.size, 0), target, tab);
      const output = new Output({ format: outputFormat(target, streaming), target: out });
      const canvas = new OffscreenCanvas(W, H);
      const ctx = canvas.getContext("2d")!;
      const vsrc = new CanvasSource(canvas, { codec: VIDEO_CODEC[target]!, bitrate: QUALITY_HIGH });
      output.addVideoTrack(vsrc);
      const RATE = 48000;
      const asrc = hasAudio ? new AudioSampleSource({ codec: AUDIO_CODEC[target]!, bitrate: QUALITY_HIGH }) : null;
      if (asrc) output.addAudioTrack(asrc);
      await output.start();
      let offset = 0;
      for (let i = 0; i < inputs.length; i++) {
        const v = videos[i];
        const a = audios[i];
        const t0 = v ? await v.getFirstTimestamp() : a ? await a.getFirstTimestamp() : 0;
        const length = (v ? await v.computeDuration() : a ? await a.computeDuration() : 0) - t0;
        const base = offset;
        const doVideo = async () => {
          if (!v) {
            // a clip with only sound shows black for its length
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, W, H);
            await vsrc.add(base, Math.max(0.04, length));
            return;
          }
          const sink = new CanvasSink(v, { poolSize: 2 });
          for await (const f of sink.canvases()) {
            ctx.fillStyle = "#000";
            ctx.fillRect(0, 0, W, H);
            const fit = Math.min(W / f.canvas.width, H / f.canvas.height);
            const dw = f.canvas.width * fit;
            const dh = f.canvas.height * fit;
            ctx.drawImage(f.canvas as CanvasImageSource, (W - dw) / 2, (H - dh) / 2, dw, dh);
            await vsrc.add(base + f.timestamp - t0, f.duration);
            progress(Math.min(0.98, (i + Math.min(1, (f.timestamp - t0) / Math.max(0.1, length))) / inputs.length), "joining");
          }
        };
        const doAudio = async () => {
          if (!a || !asrc) return;
          const t = await a.getFirstTimestamp();
          for await (const smp of new AudioSampleSink(a).samples()) {
            const data = resample(smp, RATE, 2);
            const ts = base + smp.timestamp - t;
            smp.close();
            const piece = new AudioSample({ data, format: "f32-planar", numberOfChannels: 2, sampleRate: RATE, timestamp: ts });
            await asrc.add(piece);
            piece.close();
          }
        };
        await Promise.all([doVideo(), doAudio()]);
        offset += Math.max(0, length);
      }
      await output.finalize();
      progress(1, "done");
      return { blob: await finish(), ext: target };
    } finally {
      inputs.forEach((i) => i.dispose());
    }
  },

  /** Cut, retime, reframe, colour, title and reshape the sound, all in one pass. */
  async edit(file: Blob, srcExt: string, plan: EditPlan, progress: ProgressFn, tab: string): Promise<WorkerResult & { ext: string }> {
    progress(0.01, "reading");
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const map = timeMap(plan.segments.map((g, i) => ({ id: String(i), ...g })), plan.speed);
    const first = map.segments[0];
    const last = map.segments[map.segments.length - 1];
    if (!first || !last) throw new Error("Nothing is left to save. Keep at least one part of the video.");
    const start = first.start;
    const end = last.end;
    const loaded = plan.assets ? await Promise.all(Object.entries(plan.assets).map(async ([k, b]) => [k, await createImageBitmap(b)] as const)) : [];
    const spec: ComposeSpec | null = plan.compose
      ? { ...plan.compose, assets: Object.fromEntries(loaded), cuts: map.offsets.slice(1), total: map.duration, fadeIn: plan.vfadeIn || undefined, fadeOut: plan.vfadeOut || undefined }
      : null;
    if (spec?.texts.length) await ensureFonts();
    if (spec && !isNeutralLook(spec.look) && !filterSupported()) throw new LocalUnsupported("this browser cannot change the colours of a video");
    const denoiser = plan.denoise && !plan.mute ? await createDenoiser(plan.denoiseStrength ?? "balanced") : null;
    try {
      try {
        await input.getFormat();
      } catch {
        throw new LocalUnsupported(`the browser cannot read .${srcExt}`);
      }
      const target = plan.format;
      if (target === "gif") return { blob: await editGif(input, plan, map, progress, spec), ext: "gif" };
      await ensureEncoder(target);
      const { target: out, streaming, finish } = await makeTarget(file.size, target, tab);
      const output = new Output({ format: outputFormat(target, streaming), target: out });
      const audioOnly = AUDIO_ONLY.has(target);
      const quality = QUALITY[plan.tier];
      const retimed = map.segments.length > 1 || plan.speed !== 1 || map.segments.some((g) => g.speed && g.speed !== 1);
      const eqFilter = plan.eq && !isFlatEq(plan.eq) ? new EqFilter(plan.eq) : null;
      const shaped = plan.volume !== 0 || plan.fadeIn > 0 || plan.fadeOut > 0 || Boolean(eqFilter);
      const reframed = Boolean(spec || plan.height || plan.fps);
      const length = map.duration;
      // fast-forwarded footage would otherwise have hundreds of frames a second; past 60 nobody sees them
      const fastest = Math.max(...map.segments.map((g) => map.speedOf(g.id)));
      const minGap = 1 / (plan.fps ?? (fastest > 1 ? 60 : 1000));
      const conversion = await Conversion.init({
        input,
        output,
        tracks: "primary",
        showWarnings: false,
        trim: { start, end },
        copy: plan.fast && !reframed && !retimed ? { boundaryPolicy: "expand" } : undefined,
        video: audioOnly
          ? { discard: true }
          : (track) => {
              const sw = track.displayWidth;
              const sh = track.displayHeight;
              const layout = spec ? layoutFor(sw, sh, spec, plan.height) : null;
              let composer: Composer | null = null;
              let lastOut = -Infinity;
              const process =
                spec || retimed || plan.fps
                  ? (sample: VideoSample) => {
                      const at = map.toOut(sample.timestamp + start + 1e-6);
                      if (at === null || at - lastOut < minGap - 1e-4) return null;
                      lastOut = at;
                      const duration = sample.duration / map.speedAt(sample.timestamp + start + 1e-6);
                      if (!spec || !layout) {
                        sample.setTimestamp(at);
                        sample.setDuration(duration);
                        return sample;
                      }
                      composer ??= new Composer(layout, spec, sw, sh);
                      const frame = composer.render((ctx, w, h) => sample.draw(ctx, 0, 0, w, h), sample.timestamp + start, at);
                      return new VideoSample(frame, { timestamp: at, duration });
                    }
                  : undefined;
              return {
                codec: VIDEO_CODEC[target],
                height: !spec && plan.height && plan.height < sh ? Math.round(plan.height / 2) * 2 : undefined,
                quality,
                allowTransformationMetadata: false,
                forceTranscode: reframed || retimed || !plan.fast,
                process,
                processedWidth: layout?.outW,
                processedHeight: layout?.outH,
              };
            },
        audio:
          plan.mute && !audioOnly
            ? { discard: true }
            : (track) => keepSound(track, output.format, {
                codec: AUDIO_CODEC[target],
                sampleRate: denoiser ? DENOISE_RATE : target === "opus" || target === "webm" || target === "ogg" ? 48000 : undefined,
                quality,
                force: shaped || retimed || Boolean(denoiser),
                copyable: !(shaped || retimed || denoiser),
              }).then((o) => ({
                ...o,
                processedSampleRate: denoiser ? DENOISE_RATE : undefined,
                process:
                  shaped || retimed || denoiser
                    ? (sample: AudioSample) => {
                        // denoising sees the sound as one unbroken stream, before any of it is cut away
                        const clean = denoiser ? denoiser.process(sample) : sample;
                        if (!clean) return null;
                        const parts = retimed ? retime(clean, map, start) : [clean];
                        return shaped ? parts.map((p) => shape(p, plan, length, eqFilter)) : parts;
                      }
                    : undefined,
              })),
      });
      if (!conversion.isValid) {
        throw new LocalUnsupported(`browser codecs cannot handle this file (${conversion.discardedTracks.map((t) => t.reason).join(", ")})`);
      }
      const essential = audioOnly ? "audio" : "video";
      if (!conversion.utilizedTracks.some((t) => t.type === essential)) throw new Error(audioOnly ? "This file has no sound to keep." : "This file has no picture to keep.");
      await assertSound(input, conversion, !plan.mute, (why) => new LocalUnsupported(`the browser cannot encode this file's sound (${why})`));
      conversion.onProgress = (p) => progress(Math.min(0.99, p), "encoding");
      await conversion.execute();
      progress(1, "done");
      return { blob: await finish(), ext: target };
    } finally {
      denoiser?.close();
      loaded.forEach(([, b]) => b.close());
      input.dispose();
    }
  },

  /** The loudest point of each slice of the sound, for drawing a waveform. */
  async peaks(file: Blob, buckets: number): Promise<number[] | null> {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track || !(await track.canDecode())) return null;
      const start = await track.getFirstTimestamp();
      const duration = (await track.computeDuration()) - start;
      if (!(duration > 0)) return null;
      const out = new Array<number>(buckets).fill(0);
      const sink = new AudioSampleSink(track);
      let plane = new Float32Array(0);
      for await (const sample of sink.samples()) {
        const n = sample.numberOfFrames;
        if (plane.length < n) plane = new Float32Array(n);
        sample.copyTo(plane, { planeIndex: 0, format: "f32-planar" });
        const t0 = sample.timestamp - start;
        const rate = sample.sampleRate;
        sample.close();
        // every 8th frame is plenty for a picture a few hundred pixels wide
        for (let i = 0; i < n; i += 8) {
          const b = Math.min(buckets - 1, Math.floor(((t0 + i / rate) / duration) * buckets));
          const v = Math.abs(plane[i]!);
          if (b >= 0 && v > out[b]!) out[b] = v;
        }
      }
      const max = Math.max(0.05, ...out);
      return out.map((v) => v / max);
    } catch {
      return null;
    } finally {
      input.dispose();
    }
  },

  /** Where the action is in each moment, from small copies of the frames. */
  async activity(file: Blob, progress: ProgressFn): Promise<Track | null> {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) return null;
      const start = await track.getFirstTimestamp();
      const dur = (await track.computeDuration()) - start;
      if (!(dur > 0)) return null;
      const fps = dur > 1200 ? 3 : dur > 300 ? 6 : 10;
      const W = 384;
      const H = Math.max(8, Math.round((W * track.displayHeight) / track.displayWidth));
      const n = Math.max(2, Math.floor(dur * fps));
      const times = Array.from({ length: n }, (_, i) => start + i / fps);
      const sink = new CanvasSink(track, { width: W, height: H, fit: "fill", poolSize: 1 });
      const grey = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true })!;
      const finder = new ActionFinder(W, H, n);
      let i = 0;
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        if (frame) {
          grey.drawImage(frame.canvas, 0, 0, W, H);
          finder.push(i, grey.getImageData(0, 0, W, H).data);
        }
        i++;
        if (i % 8 === 0) progress(Math.min(0.99, i / n), "reading");
      }
      progress(1, "done");
      return finder.finish(start, fps);
    } finally {
      input.dispose();
    }
  },

  /** How loud the sound is in windows of 50 ms, in decibels. */
  async levels(file: Blob): Promise<Levels | null> {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryAudioTrack();
      if (!track || !(await track.canDecode())) return null;
      const start = await track.getFirstTimestamp();
      const duration = (await track.computeDuration()) - start;
      if (!(duration > 0)) return null;
      const step = 0.05;
      const nb = Math.ceil(duration / step);
      const sum = new Float64Array(nb);
      const cnt = new Uint32Array(nb);
      const sink = new AudioSampleSink(track);
      let plane = new Float32Array(0);
      for await (const sample of sink.samples()) {
        const n = sample.numberOfFrames;
        if (plane.length < n) plane = new Float32Array(n);
        const t0 = sample.timestamp - start;
        const rate = sample.sampleRate;
        for (let ch = 0; ch < sample.numberOfChannels; ch++) {
          sample.copyTo(plane, { planeIndex: ch, format: "f32-planar" });
          // every other frame is plenty for a level
          for (let i = 0; i < n; i += 2) {
            const b = Math.floor((t0 + i / rate) / step);
            if (b < 0 || b >= nb) continue;
            sum[b] += plane[i]! * plane[i]!;
            cnt[b]++;
          }
        }
        sample.close();
      }
      const db = Array.from(sum, (v, b) => Math.round(Math.max(-90, 10 * Math.log10(cnt[b] ? v / cnt[b]! : 0) || -90) * 10) / 10);
      return { t0: start, step, db };
    } catch {
      return null;
    } finally {
      input.dispose();
    }
  },

  /** Evenly spaced stills for the timeline. */
  async frames(file: Blob, count: number, height: number): Promise<Blob[]> {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track || !(await track.canDecode())) return [];
      const start = await track.getFirstTimestamp();
      const end = await track.computeDuration();
      const width = Math.max(2, Math.round((track.displayWidth / track.displayHeight) * height));
      const sink = new CanvasSink(track, { width, height, fit: "cover", poolSize: 1 });
      const times = Array.from({ length: count }, (_, i) => start + ((end - start) * (i + 0.5)) / count);
      const out: Blob[] = [];
      for await (const frame of sink.canvasesAtTimestamps(times)) {
        if (!frame) continue;
        const c = frame.canvas as OffscreenCanvas;
        out.push(await c.convertToBlob({ type: "image/jpeg", quality: 0.7 }));
      }
      return out;
    } catch {
      return [];
    } finally {
      input.dispose();
    }
  },

  denoise(file: Blob, srcExt: string, settings: DenoiseSettings, progress: ProgressFn, tab: string): Promise<AiResult> {
    return denoiseMedia(file, srcExt, settings, progress, tab);
  },

  async convert(file: Blob, srcExt: string, target: string, opts: MediaOptions, progress: ProgressFn, tab: string): Promise<WorkerResult> {
    progress(0.01, "reading");
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      try {
        await input.getFormat();
      } catch {
        throw new LocalUnsupported(`the browser cannot demux .${srcExt}`);
      }
      if (target === "gif") return { blob: await toGif(input, opts, progress) };

      await ensureEncoder(target);
      const { target: out, streaming, finish } = await makeTarget(file.size, target, tab);
      const output = new Output({ format: outputFormat(target, streaming), target: out });
      const audioOnly = AUDIO_ONLY.has(target);
      const quality = QUALITY[opts.tier ?? "balanced"];
      const transformVideo = Boolean(opts.height || opts.fps || (opts.tier && opts.tier !== "balanced"));

      const conversion = await Conversion.init({
        input,
        output,
        tracks: "primary",
        showWarnings: false,
        video: audioOnly
          ? { discard: true }
          : (track) => ({
              codec: VIDEO_CODEC[target],
              height: opts.height && opts.height < track.displayHeight ? opts.height : undefined,
              frameRate: opts.fps,
              quality,
              forceTranscode: transformVideo,
            }),
        audio: opts.mute
          ? { discard: true }
          : (track) =>
              keepSound(track, output.format, {
                codec: AUDIO_CODEC[target],
                numberOfChannels: opts.channels,
                sampleRate: target === "opus" || target === "webm" || target === "ogg" ? 48000 : opts.sample_rate,
                quality,
              }),
        trim: opts.trim_start != null || opts.trim_end != null ? { start: opts.trim_start, end: opts.trim_end } : undefined,
      });

      if (!conversion.isValid) {
        const reasons = conversion.discardedTracks.map((t) => t.reason).join(", ");
        throw new LocalUnsupported(`browser codecs cannot handle this file (${reasons})`);
      }
      const essential = audioOnly ? "audio" : "video";
      if (!conversion.utilizedTracks.some((t) => t.type === essential)) {
        throw new LocalUnsupported(`no usable ${essential} track for the browser encoder`);
      }
      // the server can still make it with sound
      await assertSound(input, conversion, !opts.mute, (why) => new LocalUnsupported(`the browser cannot encode this file's sound (${why})`));

      conversion.onProgress = (p) => progress(Math.min(0.99, p), "encoding");
      await conversion.execute();
      progress(1, "done");
      return { blob: await finish() };
    } finally {
      input.dispose();
    }
  },

  compress(file: Blob, srcExt: string, settings: CompressSettings, progress: ProgressFn, tab: string): Promise<CompressResult> {
    return compressMedia(file, srcExt, settings, progress, tab);
  },

  async probe(file: Blob): Promise<{ duration: number; width?: number; height?: number; fps?: number; hasAudio: boolean; hasVideo: boolean }> {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const video = await input.getPrimaryVideoTrack();
      const audio = await input.getPrimaryAudioTrack();
      return {
        duration: await input.computeDuration(),
        width: video?.displayWidth,
        height: video?.displayHeight,
        fps: video ? (await video.computePacketStats(120).catch(() => null))?.averagePacketRate || undefined : undefined,
        hasAudio: Boolean(audio),
        hasVideo: Boolean(video),
      };
    } finally {
      input.dispose();
    }
  },
};

export type MediaWorkerApi = typeof api;
Comlink.expose(api);
