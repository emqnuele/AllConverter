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
  StreamTarget,
  WavOutputFormat,
  WebMOutputFormat,
  canEncodeAudio,
  type AudioCodec,
  type OutputFormat,
  type Target,
  type VideoCodec,
} from "mediabunny";
import type { MediaOptions, ProgressFn, WorkerResult } from "../types";
import { LocalUnsupported } from "../types";
import { opfsSink } from "../opfs";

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

const api = {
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
