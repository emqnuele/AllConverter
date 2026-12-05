// ffmpeg is the referee: it builds the noisy inputs and decodes every result for measurement
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export const FIXTURES = join(import.meta.dirname, "fixtures");
export const WORK = join(import.meta.dirname, "..", "test-results", "inputs");

export const RATE = 48000;

export function ffmpeg(...args: string[]) {
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { stdio: ["ignore", "ignore", "inherit"] });
}

/** Mono 48 kHz samples of the first audio track. */
export function pcm(path: string): Float32Array {
  const raw = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", String(RATE), "-f", "f32le", "-"], { maxBuffer: 1 << 28 });
  return new Float32Array(raw.buffer, raw.byteOffset, Math.floor(raw.byteLength / 4));
}

export function streams(path: string): { codec_type: string; codec_name: string; nb_read_packets?: string; width?: number }[] {
  const out = execFileSync("ffprobe", ["-v", "error", "-count_packets", "-show_entries", "stream=codec_type,codec_name,nb_read_packets,width", "-of", "json", path]);
  return JSON.parse(out.toString()).streams;
}

/** RGBA pixels of an image. */
export function rgba(path: string): { w: number; h: number; data: Uint8Array } {
  const probe = execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path]).toString().trim().split(",");
  const [w, h] = probe.map(Number) as [number, number];
  const data = execFileSync("ffmpeg", ["-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "rgba", "-"], { maxBuffer: 1 << 28 });
  return { w, h, data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
}

/** Mean of one channel over a box given in fractions of the image. */
export function mean(img: ReturnType<typeof rgba>, channel: number, x0: number, y0: number, x1: number, y1: number): number {
  let sum = 0;
  let n = 0;
  for (let y = Math.floor(y0 * img.h); y < Math.floor(y1 * img.h); y++)
    for (let x = Math.floor(x0 * img.w); x < Math.floor(x1 * img.w); x++) {
      sum += img.data[(y * img.w + x) * 4 + channel]!;
      n++;
    }
  return sum / n;
}

/** The shift, in samples, at which `out` best matches `ref`. */
export function lag(ref: Float32Array, out: Float32Array, max = 2400): number {
  let best = -Infinity;
  let at = 0;
  const n = Math.min(ref.length, out.length) - max;
  for (let d = -max; d <= max; d += 8) {
    let c = 0;
    for (let i = max; i < n; i += 4) c += ref[i]! * out[i + d]!;
    if (c > best) {
      best = c;
      at = d;
    }
  }
  return at;
}

const db = (v: number) => 10 * Math.log10(v + 1e-12);

/**
 * Splits the timeline into 20 ms windows using the clean voice as the guide: the noise floor is measured where
 * the voice is silent, and the voice level where it speaks.
 */
export function levels(clean: Float32Array, x: Float32Array): { noise: number; voice: number } {
  // some encoders (wma, mp3) shift the sound by their own delay; measure against the voice where it actually is
  const shift = lag(clean, x);
  if (shift > 0) x = x.subarray(shift);
  else if (shift < 0) clean = clean.subarray(-shift);
  const w = RATE / 50;
  let ns = 0;
  let nn = 0;
  let vs = 0;
  let vn = 0;
  for (let o = 0; o + w <= Math.min(clean.length, x.length); o += w) {
    let c = 0;
    let e = 0;
    for (let i = o; i < o + w; i++) {
      c += clean[i]! ** 2;
      e += x[i]! ** 2;
    }
    c /= w;
    e /= w;
    if (c < 1e-6) {
      ns += e;
      nn++;
    } else if (c > 1e-3) {
      vs += e;
      vn++;
    }
  }
  return { noise: db(ns / nn), voice: db(vs / vn) };
}
