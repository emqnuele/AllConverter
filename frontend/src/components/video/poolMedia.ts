import { useEffect, useMemo, useState } from "react";
import { pools } from "@/engine";
import { byTape, fileTime, stitch, tapeLength, type Reel } from "@/engine/videoReels";
import type { PoolMedia } from "@/state/videoStudio";

export interface MediaLook {
  url: string;
  /** stills spread evenly over the whole file */
  frames: string[];
  peaks: number[] | null;
}

const FRAMES = 24;
const PEAKS = 600;

interface Entry extends MediaLook {
  /** whether stills and waveform were asked for, which needs the file read first */
  asked: boolean;
}
const cache = new Map<File, Entry>();

/** what each pool file looks like on the timeline and in the pool, made once per file and let go when it leaves */
export function usePoolLooks(pool: PoolMedia[]): Record<string, MediaLook> {
  const [version, bump] = useState(0);
  const key = pool.map((m) => `${m.id}:${m.info ? 1 : 0}`).join(",");

  useEffect(() => {
    const files = new Set(pool.map((m) => m.file));
    for (const [f, e] of cache) {
      if (files.has(f)) continue;
      URL.revokeObjectURL(e.url);
      e.frames.forEach((u) => URL.revokeObjectURL(u));
      cache.delete(f);
    }
    for (const m of pool) {
      let e = cache.get(m.file);
      if (!e) cache.set(m.file, (e = { url: URL.createObjectURL(m.file), frames: [], peaks: null, asked: false }));
      const i = m.info;
      if (!i || e.asked) continue;
      e.asked = true;
      const entry = e;
      void Promise.all([
        i.hasVideo ? pools.media.run((api) => api.frames(m.file, FRAMES, 96)).catch(() => [] as Blob[]) : Promise.resolve([] as Blob[]),
        i.hasAudio ? pools.media.run((api) => api.peaks(m.file, PEAKS)).catch(() => null) : Promise.resolve(null),
      ]).then(([blobs, peaks]) => {
        if (cache.get(m.file) !== entry) return;
        entry.frames = blobs.map((b) => URL.createObjectURL(b));
        entry.peaks = peaks;
        bump((n) => n + 1);
      });
    }
    bump((n) => n + 1);
    // the key changes exactly when a file comes, goes or finishes being read
  }, [key]);

  return useMemo(() => {
    const out: Record<string, MediaLook> = {};
    for (const m of pool) {
      const e = cache.get(m.file);
      if (e) out[m.id] = { url: e.url, frames: e.frames, peaks: e.peaks };
    }
    return out;
    // entries are filled in place, so the version is what says they changed
  }, [key, version]);
}

/** The pool's stills and waveforms laid along the tape, the way the timeline draws a single file. */
export function tapeLooks(reels: Reel[], pool: PoolMedia[], looks: Record<string, MediaLook>): { frames: string[]; peaks: number[] | null } {
  const len = tapeLength(reels);
  if (!len) return { frames: [], peaks: null };
  const dur = (id: string) => pool.find((m) => m.id === id)?.info?.duration || 1;
  const list = byTape(reels);
  const slots = Math.min(96, Math.max(32, list.length * 16));
  const frames: string[] = [];
  for (let i = 0; i < slots; i++) {
    const t = ((i + 0.5) / slots) * len;
    const r = list.find((x) => t < x.at + x.dur) ?? list[list.length - 1]!;
    const f = looks[r.media]?.frames ?? [];
    frames.push(f.length ? f[Math.min(f.length - 1, Math.floor((fileTime(r, t) / dur(r.media)) * f.length))]! : "");
  }
  const heard = list.some((r) => looks[r.media]?.peaks);
  const buckets = Math.min(2400, PEAKS * list.length);
  const peaks = heard
    ? stitch(
        reels,
        (id) => {
          const p = looks[id]?.peaks;
          return p ? { t0: 0, step: dur(id) / p.length, values: p } : null;
        },
        len / buckets,
        0,
      )
    : null;
  return { frames, peaks };
}
