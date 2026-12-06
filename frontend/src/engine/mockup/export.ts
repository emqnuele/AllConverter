// stills, clips and gifs are all frames of renderSlide, drawn at the export size on this thread, where the 3d models live
import { ensureFonts } from "../fonts";
import { getStudio3D, modelDef } from "./device3d";
import { getMedia } from "./media";
import { renderSlide, type RenderOpts } from "./render";
import type { ScreenSource } from "./frames";
import type { Slide } from "./types";

export type StillFormat = "png" | "jpeg" | "webp";
export type ClipFormat = "mp4" | "webm" | "gif";

// browsers refuse canvases past these; chrome and safari agree on the side, safari is strictest on area
const MAX_SIDE = 16384;
const MAX_AREA = 16384 * 16384 * 0.25;

export function exportSize(s: Slide, scale: number): [number, number] {
  let w = s.w * scale;
  let h = s.h * scale;
  const k = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(MAX_AREA / (w * h)));
  w = Math.round(w * k);
  h = Math.round(h * k);
  // video encoders want even sides
  return [w - (w % 2), h - (h % 2)];
}

/** Everything a slide draws from is ready: fonts and 3d models. */
export async function prepare(slides: Slide[]) {
  await ensureFonts();
  const studio = getStudio3D();
  const ids = new Set(slides.flatMap((s) => s.items.filter((i) => !i.hidden && modelDef(i.device)).map((i) => i.device)));
  await Promise.all([...ids].map((id) => studio.load(id).catch(() => null)));
}

export async function renderStill(s: Slide, scale: number, t = 0): Promise<HTMLCanvasElement> {
  await prepare([s]);
  const [w, h] = exportSize(s, scale);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  renderSlide(c.getContext("2d")!, s, w, h, { t });
  return c;
}

export function toBlob(c: HTMLCanvasElement, f: StillFormat, quality = 0.92): Promise<Blob> {
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("The browser could not encode this image."))), `image/${f}`, quality));
}

export async function exportStill(s: Slide, f: StillFormat, scale: number, quality = 0.92): Promise<Blob> {
  const c = await renderStill(s, scale);
  if (f === "jpeg") {
    // jpeg has no transparency; a see-through background turns white rather than black
    const flat = document.createElement("canvas");
    flat.width = c.width;
    flat.height = c.height;
    const x = flat.getContext("2d")!;
    x.fillStyle = "#ffffff";
    x.fillRect(0, 0, c.width, c.height);
    x.drawImage(c, 0, 0);
    return toBlob(flat, f, quality);
  }
  return toBlob(c, f, quality);
}

/** decoded frames of every clip a slide shows, fetched by time */
async function clipFrames(s: Slide) {
  const ids = new Set<string>();
  for (const i of s.items) if (i.media && getMedia(i.media)?.kind === "video") ids.add(i.media);
  if (s.bg.kind === "image" && s.bg.image && getMedia(s.bg.image)?.kind === "video") ids.add(s.bg.image);
  if (!ids.size) return null;
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import("mediabunny");
  const sinks = new Map<string, { sink: InstanceType<typeof CanvasSink>; dur: number; w: number; h: number }>();
  for (const id of ids) {
    const m = getMedia(id)!;
    const input = new Input({ source: new BlobSource(m.file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track) continue;
    const scale = Math.min(1, 2160 / Math.max(m.w, m.h));
    sinks.set(id, { sink: new CanvasSink(track, { width: Math.round(m.w * scale), height: Math.round(m.h * scale), poolSize: 2 }), dur: (await track.computeDuration()) || m.duration || 1, w: m.w, h: m.h });
  }
  const current = new Map<string, ScreenSource>();
  return {
    async seek(t: number) {
      for (const [id, s0] of sinks) {
        // a clip shorter than the export loops, as it does in the preview
        const f = await s0.sink.getCanvas(t % s0.dur);
        if (f) current.set(id, { image: f.canvas as CanvasImageSource, w: s0.w, h: s0.h });
      }
    },
    frameOf: (id: string) => current.get(id) ?? null,
  };
}

// timers in a background tab fire once a second at most, so an export left running there would crawl
function yieldToPage(): Promise<void> {
  const sch = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (sch?.yield) return sch.yield();
  return new Promise((r) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = () => r();
    ch.port2.postMessage(null);
  });
}

export interface ClipOpts {
  format: ClipFormat;
  scale: number;
  fps: number;
  onProgress(p: number): void;
  signal?: AbortSignal;
}

export async function exportClip(s: Slide, o: ClipOpts): Promise<Blob> {
  await prepare([s]);
  let [w, h] = exportSize(s, o.scale);
  if (o.format === "gif") {
    // a gif's palette and size limits make anything larger pointless and huge
    const k = Math.min(1, 960 / Math.max(w, h));
    w = Math.round(w * k);
    h = Math.round(h * k);
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: o.format === "gif" })!;
  const clips = await clipFrames(s);
  const n = Math.max(1, Math.round(s.anim.duration * o.fps));
  const frame = async (i: number) => {
    const t = i / o.fps;
    await clips?.seek(t);
    const opts: RenderOpts = { t, live: true, frameOf: clips?.frameOf };
    renderSlide(ctx, s, w, h, opts);
  };

  if (o.format === "gif") {
    const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
    const gif = GIFEncoder();
    const fps = Math.min(o.fps, 25);
    const frames = Math.max(1, Math.round(s.anim.duration * fps));
    for (let i = 0; i < frames; i++) {
      if (o.signal?.aborted) throw new DOMException("Stopped", "AbortError");
      const t = i / fps;
      await clips?.seek(t);
      renderSlide(ctx, s, w, h, { t, live: true, frameOf: clips?.frameOf });
      const { data } = ctx.getImageData(0, 0, w, h);
      const palette = quantize(data, 256, { format: "rgba4444", oneBitAlpha: true });
      gif.writeFrame(applyPalette(data, palette, "rgba4444"), w, h, { palette, delay: Math.round(1000 / fps), transparent: s.bg.kind === "transparent" });
      o.onProgress((i + 1) / frames);
      await yieldToPage();
    }
    gif.finish();
    return new Blob([gif.bytes()], { type: "image/gif" });
  }

  const { Output, BufferTarget, Mp4OutputFormat, WebMOutputFormat, CanvasSource, QUALITY_VERY_HIGH, canEncodeVideo } = await import("mediabunny");
  const codec = o.format === "mp4" ? "avc" : "vp9";
  if (!(await canEncodeVideo(codec, { width: w, height: h }))) throw new Error(`This browser cannot make ${o.format.toUpperCase()} video at ${w} × ${h}. Try a smaller size or the other format.`);
  const output = new Output({ format: o.format === "mp4" ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(), target: new BufferTarget() });
  const src = new CanvasSource(c, { codec, bitrate: QUALITY_VERY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(src, { frameRate: o.fps });
  await output.start();
  for (let i = 0; i < n; i++) {
    if (o.signal?.aborted) {
      await output.cancel();
      throw new DOMException("Stopped", "AbortError");
    }
    await frame(i);
    if (o.format === "mp4" && s.bg.kind === "transparent") {
      // h.264 has no alpha, so a see-through background is filled black in the video
      ctx.save();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
    await src.add(i / o.fps, 1 / o.fps);
    o.onProgress((i + 1) / n);
  }
  await output.finalize();
  const buf = (output.target as InstanceType<typeof BufferTarget>).buffer!;
  return new Blob([buf], { type: o.format === "mp4" ? "video/mp4" : "video/webm" });
}
