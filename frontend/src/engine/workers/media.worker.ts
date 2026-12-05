/// <reference lib="webworker" />
import * as Comlink from "comlink";
import {
  ALL_FORMATS,
  AdtsOutputFormat,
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
  type OutputFormat,
  type Target,
  type VideoCodec,
} from "mediabunny";
import type { AiResult, CompressLevel, CompressResult, CompressSettings, DenoiseSettings, MediaOptions, ProgressFn, WorkerResult } from "../types";
import { LocalUnsupported } from "../types";
import { opfsSink } from "../opfs";
import { DENOISE_RATE, createDenoiser } from "./denoise";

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
  video?: Quality;
  audio: Quality;
}

/** Splits a byte budget between the tracks and picks the tallest picture that still gets enough bits per pixel. */
function budget(target: number, duration: number, width: number, height: number, fps: number, hasAudio: boolean, audioOnly: boolean): Plan {
  // containers and keyframes take a few percent of the file
  const bits = target * 8 * 0.94;
  const total = bits / Math.max(0.1, duration);
  if (audioOnly) return { audio: new Quality({ bitrate: Math.round(Math.min(320_000, Math.max(24_000, total))), bitrateMode: "constant" }) };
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
            quality: plan.video,
            forceTranscode: true,
          }),
      audio: opts.mute ? { discard: true } : { codec: AUDIO_CODEC[ext], quality: plan.audio, sampleRate: ext === "webm" || ext === "ogg" ? 48000 : undefined, forceTranscode: opts.force },
    });
    if (!conversion.isValid) throw new LocalUnsupported(`browser codecs cannot handle this file (${conversion.discardedTracks.map((t) => t.reason).join(", ")})`);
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
  const fps = 30;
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
    if (!(await input.getPrimaryAudioTrack())) throw new Error("This file has no sound to clean up.");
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
        codec: AUDIO_CODEC[ext],
        sampleRate: DENOISE_RATE,
        quality: QUALITY_HIGH,
        forceTranscode: true,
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

const api = {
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
          : {
              codec: AUDIO_CODEC[target],
              numberOfChannels: opts.channels,
              sampleRate: target === "opus" || target === "webm" || target === "ogg" ? 48000 : opts.sample_rate,
              quality,
            },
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

  async probe(file: Blob): Promise<{ duration: number; width?: number; height?: number; hasAudio: boolean; hasVideo: boolean }> {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    try {
      const video = await input.getPrimaryVideoTrack();
      const audio = await input.getPrimaryAudioTrack();
      return {
        duration: await input.computeDuration(),
        width: video?.displayWidth,
        height: video?.displayHeight,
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
