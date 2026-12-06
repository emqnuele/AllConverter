import * as Comlink from "comlink";
import { ArrowLeft, AudioLines, Check, Download, FlipHorizontal2, FlipVertical2, Film, Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { pools } from "@/engine";
import { VIDEO_ICON } from "../toolIcons";
import { tabFolder } from "@/engine/opfs";
import type { EditPlan } from "@/engine/workers/media.worker";
import { bytes, download } from "@/lib/format";
import { VIDEO_TOOLS, type VideoToolId } from "@/seo/video";
import { AUDIO_FORMATS, VIDEO_FORMATS, colourFilter, isEditableMedia, useVideoStudio } from "@/state/videoStudio";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { Note, Row, Slider, Stack, Switch } from "../pdf/panels/ui";
import CropOverlay, { centred } from "../image/CropOverlay";
import StudioDropZone from "../StudioDropZone";

const HINT: Record<VideoToolId, string> = {
  trim: "Keep only the part you want",
  crop: "Reframe to square or vertical",
  rotate: "Turn or mirror",
  resize: "1080p, 720p, 480p",
  colour: "Brightness, contrast, saturation",
  audio: "Mute, volume, fades",
};

const spring = { type: "spring", bounce: 0, duration: 0.4 } as const;
const chip = (on: boolean) =>
  `press rounded-lg px-2.5 py-1.5 text-[0.76rem] font-medium transition-colors ${on ? "bg-accent-soft text-accent ring-1 ring-accent/30" : "bg-sunken text-ink-2 hover:text-ink"}`;
const iconBtn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";

export function clock(t: number, precise = true): string {
  if (!Number.isFinite(t)) return "0:00";
  const h = Math.floor(t / 3600);
  const mm = Math.floor((t % 3600) / 60);
  const ss = t % 60;
  const sec = precise ? ss.toFixed(1).padStart(4, "0") : String(Math.floor(ss)).padStart(2, "0");
  return h ? `${h}:${String(mm).padStart(2, "0")}:${sec}` : `${mm}:${sec}`;
}

function parseClock(v: string): number | null {
  const parts = v.trim().split(":").map(Number);
  if (!parts.length || parts.some((p) => !Number.isFinite(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

function TimeField({ label, value, onChange, max }: { label: string; value: number; onChange(v: number): void; max: number }) {
  const [text, setText] = useState(clock(value));
  useEffect(() => setText(clock(value)), [value]);
  return (
    <label className="min-w-0 flex-1">
      <span className="text-[0.74rem] text-faint">{label}</span>
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const t = parseClock(text);
          if (t === null) setText(clock(value));
          else onChange(Math.max(0, Math.min(max, t)));
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        inputMode="decimal"
        aria-label={label}
        className="tabular h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.82rem] text-ink hover:border-faint focus:border-accent"
      />
    </label>
  );
}

function createClock() {
  let value = 0;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(v: number) {
      if (v === value) return;
      value = v;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
type Clock = ReturnType<typeof createClock>;

/** The selection on top of stills or a waveform; handles trim, a click elsewhere seeks. */
function Timeline({ duration, frames, peaks, playhead, onSeek, onScrub }: { duration: number; frames: string[]; peaks: number[] | null; playhead: Clock; onSeek(t: number): void; onScrub(t: number): void }) {
  const s = useVideoStudio((st) => st.s);
  const filterCss = colourFilter(s) ?? undefined;
  const set = useVideoStudio((st) => st.set);
  const bar = useRef<HTMLDivElement>(null);
  const drag = useRef<"start" | "end" | "seek" | null>(null);
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const pct = (t: number) => `${(t / duration) * 100}%`;

  const at = (e: PointerEvent) => {
    const bb = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((e.clientX - bb.left) / bb.width) * duration));
  };
  const down = (kind: "start" | "end" | "seek") => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    bar.current!.setPointerCapture(e.pointerId);
    drag.current = kind;
    if (kind === "seek") onSeek(at(e));
  };
  const move = (e: PointerEvent) => {
    const k = drag.current;
    if (!k) return;
    const t = at(e);
    const gap = Math.min(0.1, duration / 100);
    if (k === "start") {
      const v = Math.min(t, s.end - gap);
      set({ start: v });
      onScrub(v);
    } else if (k === "end") {
      const v = Math.max(t, s.start + gap);
      set({ end: v });
      onScrub(v);
    } else onSeek(t);
  };
  const up = () => (drag.current = null);

  return (
    <div className="select-none">
      <div ref={bar} className="relative h-16 touch-none overflow-hidden rounded-xl bg-sunken" onPointerDown={down("seek")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        {frames.length > 0 ? (
          <div className="absolute inset-0 flex" style={{ filter: filterCss }}>
            {frames.map((f, i) => (
              <img key={i} src={f} alt="" className="h-full min-w-0 flex-1 object-cover" draggable={false} />
            ))}
          </div>
        ) : peaks ? (
          <svg className="absolute inset-0 h-full w-full text-accent/70" viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" aria-hidden>
            {peaks.map((p, i) => (
              <rect key={i} x={i + 0.15} width={0.7} y={50 - Math.max(1, p * 46)} height={Math.max(2, p * 92)} rx={0.3} fill="currentColor" />
            ))}
          </svg>
        ) : (
          <div className="absolute inset-0 animate-pulse bg-sunken" />
        )}
        {/* the parts that will be cut away */}
        <div className="pointer-events-none absolute inset-y-0 left-0 bg-canvas/75" style={{ width: pct(s.start) }} />
        <div className="pointer-events-none absolute inset-y-0 right-0 bg-canvas/75" style={{ left: pct(s.end) }} />
        <div className="pointer-events-none absolute inset-y-0 rounded-md ring-2 ring-accent ring-inset" style={{ left: pct(s.start), width: `calc(${pct(s.end)} - ${pct(s.start)})` }} />
        <div className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink shadow-[0_0_0_1px_var(--color-surface)]" style={{ left: pct(now) }} />
        {(["start", "end"] as const).map((k) => (
          <span
            key={k}
            role="slider"
            tabIndex={0}
            aria-label={k === "start" ? "Start of the part to keep" : "End of the part to keep"}
            aria-valuemin={0}
            aria-valuemax={duration}
            aria-valuenow={s[k]}
            aria-valuetext={clock(s[k])}
            onPointerDown={down(k)}
            onKeyDown={(e) => {
              const step = e.shiftKey ? 1 : 0.1;
              const d = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
              if (!d) return;
              e.preventDefault();
              if (k === "start") set({ start: Math.max(0, Math.min(s.end - 0.1, s.start + d)) });
              else set({ end: Math.min(duration, Math.max(s.start + 0.1, s.end + d)) });
            }}
            className="absolute inset-y-0 z-10 flex w-4 -translate-x-1/2 cursor-ew-resize items-center justify-center rounded-md bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ink"
            style={{ left: pct(s[k]) }}
          >
            <span className="h-6 w-0.5 rounded-full bg-accent-ink/80" />
          </span>
        ))}
      </div>
      <div className="tabular mt-1.5 flex justify-between text-[0.72rem] text-faint">
        <span>{clock(s.start)}</span>
        <span className="font-medium text-ink-2">Keeping {clock(s.end - s.start)}</span>
        <span>{clock(s.end)}</span>
      </div>
    </div>
  );
}

const HEIGHTS = [2160, 1440, 1080, 720, 480, 360, 240];
const RATIOS: { label: string; value: number | null }[] = [
  { label: "Free", value: null },
  { label: "Square", value: 1 },
  { label: "9:16", value: 9 / 16 },
  { label: "4:5", value: 4 / 5 },
  { label: "16:9", value: 16 / 9 },
  { label: "4:3", value: 4 / 3 },
];

interface Output {
  blob: Blob;
  url: string;
  name: string;
  ext: string;
}

export default function VideoStudio({ dragging }: { dragging: boolean }) {
  const { file, ext, stem, info, error, tool, s } = useVideoStudio();
  const load = useVideoStudio((st) => st.load);
  const setInfo = useVideoStudio((st) => st.setInfo);
  const setError = useVideoStudio((st) => st.setError);
  const clear = useVideoStudio((st) => st.clear);
  const setTool = useVideoStudio((st) => st.setTool);
  const set = useVideoStudio((st) => st.set);
  const fileInput = useRef<HTMLInputElement>(null);
  const media = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const audioGraph = useRef<{ ctx: AudioContext; gain: GainNode } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [playing, setPlaying] = useState(false);
  const [scale, setScale] = useState<number | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<Output | null>(null);
  const playhead = useMemo(createClock, []);
  const settingsRef = useRef(s);
  settingsRef.current = s;

  // a new file: its address for the player, its facts, and the timeline pictures
  useEffect(() => {
    if (!file) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    setFrames([]);
    setPeaks(null);
    setOut(null);
    playhead.set(0);
    let live = true;
    const made: string[] = [];
    void pools.media
      .run((api) => api.probe(file))
      .then(async (i) => {
        if (!live) return;
        if (!i.hasVideo && !i.hasAudio) throw new Error("no tracks");
        setInfo(i);
        if (i.hasVideo) {
          const blobs = await pools.media.run((api) => api.frames(file, 12, 72));
          const urls = blobs.map((b) => URL.createObjectURL(b));
          made.push(...urls);
          if (live) setFrames(urls);
        } else {
          const p = await pools.media.run((api) => api.peaks(file, 240));
          if (live) setPeaks(p);
        }
      })
      .catch(() => live && setError("This browser can't read this file. Convert it to MP4 or MP3 first, then edit it here."));
    return () => {
      live = false;
      URL.revokeObjectURL(u);
      made.forEach((x) => URL.revokeObjectURL(x));
      audioGraph.current?.ctx.close();
      audioGraph.current = null;
    };
  }, [file]);

  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  // a change makes the saved copy stale
  useEffect(() => setOut(null), [s]);

  // the player fits the stage at the turned shape; away from the crop tool it shows only the cropped part, as it will be saved
  const turned = s.rotate === 90 || s.rotate === 270;
  const vw = info?.width ?? 16;
  const vh = info?.height ?? 9;
  const rw = turned ? vh : vw;
  const rh = turned ? vw : vh;
  const framed = Boolean(info?.hasVideo && s.crop && tool !== "crop");
  const viewW = framed ? s.crop!.w * rw : rw;
  const viewH = framed ? s.crop!.h * rh : rh;
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const fit = () => setScale(Math.max(0.0001, Math.min((el.clientWidth - 32) / viewW, (el.clientHeight - 32) / viewH)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewW, viewH, info?.hasVideo]);

  // the playhead follows the player, and playback stays inside the kept part
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    let raf = 0;
    const tick = () => {
      const st = settingsRef.current;
      playhead.set(el.currentTime);
      if (!el.paused && el.currentTime >= st.end) {
        el.pause();
        el.currentTime = st.start;
      }
      const g = audioGraph.current;
      if (g) {
        const t = el.currentTime - st.start;
        let v = st.mute ? 0 : Math.pow(10, st.volume / 20);
        if (st.fadeIn > 0 && t < st.fadeIn) v *= Math.pow(Math.max(0, t) / st.fadeIn, 2);
        const left = st.end - el.currentTime;
        if (st.fadeOut > 0 && left < st.fadeOut) v *= Math.pow(Math.max(0, left) / st.fadeOut, 2);
        g.gain.gain.value = v;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [url]);

  const play = async () => {
    const el = media.current;
    if (!el) return;
    if (!el.paused) return el.pause();
    // the volume preview needs the sound routed through a gain the page controls
    if (!audioGraph.current) {
      try {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(el);
        const gain = ctx.createGain();
        src.connect(gain).connect(ctx.destination);
        audioGraph.current = { ctx, gain };
      } catch {
        audioGraph.current = null;
      }
    }
    await audioGraph.current?.ctx.resume();
    if (el.currentTime < s.start || el.currentTime >= s.end - 0.05) el.currentTime = s.start;
    await el.play().catch(() => {});
  };

  const seek = (t: number) => {
    const el = media.current;
    if (el) el.currentTime = t;
    playhead.set(t);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [role=slider], button")) return;
      if (e.key === " " && file) {
        e.preventDefault();
        void play();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const save = async () => {
    if (!file || !info) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    setOut(null);
    const W = turned ? vh : vw;
    const H = turned ? vw : vh;
    const plan: EditPlan = {
      start: s.start,
      end: s.end,
      // upside down is a half turn plus a mirror, which is what the encoder offers
      rotate: ((s.rotate + (s.flipV ? 180 : 0)) % 360) as EditPlan["rotate"],
      flip: s.flipH !== s.flipV,
      crop: s.crop ? { left: Math.round(s.crop.x * W), top: Math.round(s.crop.y * H), width: Math.round((s.crop.w * W) / 2) * 2, height: Math.round((s.crop.h * H) / 2) * 2 } : null,
      height: s.height,
      filter: colourFilter(s),
      mute: s.mute,
      volume: s.volume,
      fadeIn: s.fadeIn,
      fadeOut: s.fadeOut,
      format: s.format,
      tier: s.tier,
      fast: s.fast,
    };
    try {
      const r = await pools.media.run((api) => api.edit(file, ext, plan, Comlink.proxy((p: number) => setProgress(p)), tabFolder()));
      const name = `${stem}-edited.${r.ext}`;
      setOut({ blob: r.blob, url: URL.createObjectURL(r.blob), name, ext: r.ext });
      download(r.blob, name);
    } catch (e) {
      const msg = (e as Error).message || "";
      setError(/browser|codec|demux|read/i.test(msg) ? "This browser can't encode this combination. Try MP4 or WebM, or another browser." : msg || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  if (!file)
    return (
      <>
        <input ref={fileInput} type="file" accept="video/*,audio/*,.mkv,.mov,.m4a,.flac,.opus" hidden onChange={(e) => (e.target.files?.[0] && isEditableMedia(e.target.files[0].name) && load(e.target.files[0]), (e.target.value = ""))} />
        <StudioDropZone icon={tool ? VIDEO_ICON[tool] : Film} title="Drop a video or a recording" note="Everything stays on your device. Long videos are fine." dragging={dragging} onPick={() => fileInput.current?.click()} />
      </>
    );

  const isVideo = Boolean(info?.hasVideo);
  const formats = isVideo ? [...VIDEO_FORMATS, ...AUDIO_FORMATS] : AUDIO_FORMATS;
  const audioOut = AUDIO_FORMATS.includes(s.format);
  const tools = VIDEO_TOOLS.filter((t) => isVideo || t.id === "trim" || t.id === "audio");
  const Icon = tool ? VIDEO_ICON[tool] : null;
  const outW = s.crop ? Math.round(s.crop.w * rw) : rw;
  const outH = s.crop ? Math.round(s.crop.h * rh) : rh;
  const finalH = s.height && s.height < outH ? s.height : outH;
  const finalW = Math.round((outW * finalH) / outH / 2) * 2;
  const wide = "min(76rem, calc(100vw - 2rem))";
  const transform = `scale(${s.flipH ? -1 : 1}, ${s.flipV ? -1 : 1}) rotate(${s.rotate}deg)`;
  const filter = colourFilter(s) ?? undefined;
  const k = scale ?? 0;
  const fw = rw * k;
  const fh = rh * k;
  const glide = "0.35s var(--ease-out-soft)";

  return (
    <section className={`surface overflow-clip rounded-[1.6rem] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`} style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}>
      <input ref={fileInput} type="file" accept="video/*,audio/*,.mkv,.mov,.m4a,.flac,.opus" hidden onChange={(e) => (e.target.files?.[0] && isEditableMedia(e.target.files[0].name) && load(e.target.files[0]), (e.target.value = ""))} />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
        <p className="min-w-0 flex-1 truncate text-[0.84rem] font-medium text-ink">
          {file.name}
          {info && (
            <span className="tabular ml-2 font-normal text-faint">
              {clock(info.duration, false)}
              {info.width ? ` · ${info.width} × ${info.height}` : ""} · {bytes(file.size)}
            </span>
          )}
        </p>
        <button type="button" onClick={() => fileInput.current?.click()} className="press h-8 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken">
          Replace
        </button>
        <button type="button" onClick={clear} className="press h-8 rounded-lg px-2.5 text-[0.8rem] font-medium text-mute hover:bg-sunken hover:text-ink">
          Clear
        </button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          <div ref={stage} className={`relative flex items-center justify-center bg-[#0b0d12] ${isVideo || !info ? "h-[min(58vh,34rem)] min-h-[16rem]" : "h-40"}`}>
            {url && (
              <div
                className="relative overflow-hidden"
                style={isVideo && scale ? { width: viewW * k, height: viewH * k, transition: `width ${glide}, height ${glide}` } : { width: "100%", height: "100%" }}
              >
                <div
                  className={isVideo ? "absolute" : "contents"}
                  style={isVideo && scale ? { width: fw, height: fh, left: framed ? -s.crop!.x * fw : 0, top: framed ? -s.crop!.y * fh : 0, transition: `left ${glide}, top ${glide}` } : undefined}
                >
                  <video
                    ref={media}
                    src={url}
                    playsInline
                    preload="auto"
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    className={isVideo ? "absolute top-1/2 left-1/2 max-w-none" : "hidden"}
                    style={isVideo && scale ? { width: turned ? fh : fw, height: turned ? fw : fh, transform: `translate(-50%, -50%) ${transform}`, filter, transition: `transform ${glide}` } : undefined}
                  />
                  {isVideo && tool === "crop" && <CropOverlay rect={s.crop} ratio={ratio ? ratio * (rh / rw) : null} onChange={(crop) => set({ crop })} />}
                </div>
                {!isVideo && info && (
                  <div className="flex h-full items-center justify-center gap-3 text-white/70">
                    <AudioLines className="h-8 w-8" />
                    <span className="text-[0.9rem] font-medium">{clock(s.end - s.start)} selected</span>
                  </div>
                )}
              </div>
            )}
            {error && !info && <p className="absolute inset-x-6 text-center text-[0.88rem] text-white/80">{error}</p>}
          </div>
          {info && (
            <div className="border-t border-line px-4 py-4 sm:px-5">
              <div className="mb-3 flex items-center gap-2">
                <button type="button" onClick={() => void play()} aria-label={playing ? "Pause" : "Play the kept part"} className="press flex h-10 w-10 items-center justify-center rounded-full bg-ink text-canvas hover:opacity-90">
                  {playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="ml-0.5 h-4 w-4" fill="currentColor" />}
                </button>
                <button type="button" onClick={() => set({ start: Math.min(playhead.get(), s.end - 0.1) })} className="press h-8 rounded-lg px-2.5 text-[0.78rem] font-medium text-ink-2 hover:bg-sunken">
                  Start here
                </button>
                <button type="button" onClick={() => set({ end: Math.max(playhead.get(), s.start + 0.1) })} className="press h-8 rounded-lg px-2.5 text-[0.78rem] font-medium text-ink-2 hover:bg-sunken">
                  End here
                </button>
                <span className="ml-auto hidden text-[0.72rem] text-faint sm:inline">Space plays the kept part</span>
              </div>
              <Timeline duration={info.duration} frames={frames} peaks={peaks} playhead={playhead} onSeek={seek} onScrub={seek} />
            </div>
          )}
        </div>

        <aside className="border-t border-line bg-canvas/40 px-4 py-4 lg:border-t-0 lg:border-l sm:px-5" aria-label="Tools">
          <div className="lg:sticky lg:top-4">
            <AnimatePresence mode="wait" initial={false}>
              {tool && Icon && info ? (
                <m.div key={tool} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.16 }}>
                  <button type="button" onClick={() => setTool(null)} className="press -ml-1.5 flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.76rem] font-medium text-mute hover:bg-sunken hover:text-ink">
                    <ArrowLeft className="h-3.5 w-3.5" /> All tools
                  </button>
                  <div className="mt-2 mb-1 flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <h2 className="text-[1rem] font-semibold tracking-[-0.01em] text-ink">{VIDEO_TOOLS.find((t) => t.id === tool)!.verb}</h2>
                  </div>
                  {tool === "trim" && (
                    <>
                      <div className="flex gap-2 py-2">
                        <TimeField label="Start" value={s.start} max={s.end - 0.1} onChange={(start) => set({ start })} />
                        <TimeField label="End" value={s.end} max={info.duration} onChange={(end) => set({ end: Math.max(end, s.start + 0.1) })} />
                      </div>
                      <Note>Drag the handles on the timeline, or play and use Start here and End here. Arrow keys move a focused handle.</Note>
                      {isVideo && <Switch label="Fast cut" hint="No re-encoding, done in seconds, but the cut lands on the nearest key frame." checked={s.fast} onChange={(fast) => set({ fast })} />}
                      {(s.start > 0 || s.end < info.duration) && (
                        <button type="button" onClick={() => set({ start: 0, end: info.duration })} className="press mt-1 text-[0.76rem] font-medium text-accent hover:underline">
                          Keep everything
                        </button>
                      )}
                    </>
                  )}
                  {tool === "crop" && (
                    <>
                      <Stack label="Ratio">
                        <div className="grid grid-cols-3 gap-1.5">
                          {RATIOS.map((r) => (
                            <button key={r.label} type="button" onClick={() => (setRatio(r.value), r.value && set({ crop: centred(r.value * (rh / rw)) }))} className={chip(ratio === r.value)}>
                              {r.label}
                            </button>
                          ))}
                        </div>
                      </Stack>
                      <Note>Drag the frame on the video. It keeps {outW} × {outH} pixels.</Note>
                      {s.crop && (
                        <button type="button" onClick={() => (set({ crop: null }), setRatio(null))} className="press mt-1 text-[0.76rem] font-medium text-accent hover:underline">
                          Reset crop
                        </button>
                      )}
                    </>
                  )}
                  {tool === "rotate" && (
                    <div className="grid grid-cols-2 gap-2 py-2">
                      <button type="button" onClick={() => set({ rotate: ((s.rotate + 270) % 360) as 0 | 90 | 180 | 270, crop: null })} className={iconBtn}>
                        <RotateCcw className="h-4 w-4" /> Left
                      </button>
                      <button type="button" onClick={() => set({ rotate: ((s.rotate + 90) % 360) as 0 | 90 | 180 | 270, crop: null })} className={iconBtn}>
                        <RotateCw className="h-4 w-4" /> Right
                      </button>
                      <button type="button" aria-pressed={s.flipH} onClick={() => set({ flipH: !s.flipH, crop: null })} className={`${iconBtn} ${s.flipH ? "bg-accent-soft! text-accent!" : ""}`}>
                        <FlipHorizontal2 className="h-4 w-4" /> Mirror
                      </button>
                      <button type="button" aria-pressed={s.flipV} onClick={() => set({ flipV: !s.flipV, crop: null })} className={`${iconBtn} ${s.flipV ? "bg-accent-soft! text-accent!" : ""}`}>
                        <FlipVertical2 className="h-4 w-4" /> Upside down
                      </button>
                    </div>
                  )}
                  {tool === "resize" && (
                    <>
                      <div className="grid grid-cols-2 gap-1.5 py-2">
                        <button type="button" onClick={() => set({ height: null })} className={chip(!s.height)}>
                          Original
                        </button>
                        {HEIGHTS.filter((h) => h < outH).map((h) => (
                          <button key={h} type="button" onClick={() => set({ height: h })} className={chip(s.height === h)}>
                            {h >= 2160 ? "4K" : `${h}p`}
                          </button>
                        ))}
                      </div>
                      <Note>
                        The result is {finalW} × {finalH} pixels. Fewer pixels make a much smaller file.
                      </Note>
                    </>
                  )}
                  {tool === "colour" && (
                    <>
                      {(["brightness", "contrast", "saturation"] as const).map((key) => (
                        <div key={key} onDoubleClick={() => set({ [key]: 0 })}>
                          <Stack label={key[0]!.toUpperCase() + key.slice(1)}>
                            <Slider label={key} min={-100} max={100} value={s[key]} onChange={(v) => set({ [key]: v })} format={(v) => (v > 0 ? `+${v}` : String(v))} />
                          </Stack>
                        </div>
                      ))}
                      <Note>{s.format === "gif" ? "GIFs are saved without the colour changes." : "What the player shows is what the saved video gets. Double-click a slider to reset it."}</Note>
                      {colourFilter(s) && (
                        <button type="button" onClick={() => set({ brightness: 0, contrast: 0, saturation: 0 })} className="press mt-1 text-[0.76rem] font-medium text-accent hover:underline">
                          Reset colours
                        </button>
                      )}
                    </>
                  )}
                  {tool === "audio" && (
                    <>
                      {isVideo && !audioOut && <Switch label="Mute" hint="Removes the sound track." checked={s.mute} onChange={(mute) => set({ mute })} />}
                      <div className={s.mute && !audioOut ? "pointer-events-none opacity-40" : ""}>
                        <Stack label="Volume">
                          <Slider label="Volume" min={-20} max={20} step={0.5} value={s.volume} onChange={(volume) => set({ volume })} format={(v) => `${v > 0 ? "+" : ""}${v} dB`} />
                        </Stack>
                        <Stack label="Fade in">
                          <Slider label="Fade in" min={0} max={Math.min(10, (s.end - s.start) / 2)} step={0.1} value={Math.min(s.fadeIn, (s.end - s.start) / 2)} onChange={(fadeIn) => set({ fadeIn })} format={(v) => `${v.toFixed(1)} s`} />
                        </Stack>
                        <Stack label="Fade out">
                          <Slider label="Fade out" min={0} max={Math.min(10, (s.end - s.start) / 2)} step={0.1} value={Math.min(s.fadeOut, (s.end - s.start) / 2)} onChange={(fadeOut) => set({ fadeOut })} format={(v) => `${v.toFixed(1)} s`} />
                        </Stack>
                      </div>
                      <Note>Press play to hear the change. Loud peaks are softly limited, so they don't crackle.</Note>
                    </>
                  )}
                </m.div>
              ) : (
                <m.nav key="picker" aria-label="Video tools" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={{ duration: 0.16 }} className="grid gap-1">
                  {tools.map((t) => {
                    const TIcon = VIDEO_ICON[t.id];
                    return (
                      <button key={t.id} type="button" disabled={!info} onClick={() => setTool(t.id)} className="press flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-sunken disabled:opacity-40">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2">
                          <TIcon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[0.86rem] font-medium text-ink">{t.verb}</span>
                          <span className="block truncate text-[0.74rem] text-faint">{HINT[t.id]}</span>
                        </span>
                      </button>
                    );
                  })}
                </m.nav>
              )}
            </AnimatePresence>

            {info && (
              <div className="mt-4 border-t border-line pt-4">
                <Row label="Save as">
                  <Select value={s.format} onChange={(e) => set({ format: e.target.value })} aria-label="Format" className="w-32">
                    {isVideo && <optgroup label="Video">{VIDEO_FORMATS.map((f) => <option key={f} value={f}>{f.toUpperCase()}</option>)}</optgroup>}
                    <optgroup label={isVideo ? "Sound only" : "Audio"}>
                      {formats.filter((f) => AUDIO_FORMATS.includes(f)).map((f) => (
                        <option key={f} value={f}>
                          {f.toUpperCase()}
                        </option>
                      ))}
                    </optgroup>
                  </Select>
                </Row>
                {s.format !== "wav" && s.format !== "flac" && s.format !== "gif" && (
                  <Row label="Quality">
                    <Segmented value={s.tier} onChange={(v) => set({ tier: v as typeof s.tier })} options={[{ value: "high", label: "High" }, { value: "balanced", label: "Balanced" }, { value: "small", label: "Small" }]} />
                  </Row>
                )}
                {s.format === "gif" && <Note>GIFs keep the trim and size; rotation and crop aren't applied to them. Up to 60 seconds.</Note>}
                <p className="tabular mt-1 text-[0.74rem] text-faint">
                  {clock(s.end - s.start)}
                  {isVideo && !audioOut ? ` · ${finalW} × ${finalH}` : ""} · {s.format.toUpperCase()}
                  {s.mute && !audioOut ? " · no sound" : ""}
                </p>
                <button type="button" disabled={busy || !s.format} onClick={() => void save()} className="press mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40">
                  <Download className="h-4 w-4" /> Save {audioOut ? "audio" : s.format === "gif" ? "GIF" : "video"}
                </button>
              </div>
            )}

            <AnimatePresence initial={false}>
              {busy && (
                <m.div key="busy" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring} className="overflow-hidden">
                  <div className="relative mt-3 h-11 overflow-hidden rounded-xl bg-sunken" role="status">
                    <m.div className="absolute inset-y-0 left-0 bg-accent/15" animate={{ width: `${progress * 100}%` }} transition={spring} />
                    <p className="tabular relative flex h-full items-center justify-center text-[0.84rem] font-medium text-ink-2">Encoding {Math.round(progress * 100)}%</p>
                  </div>
                </m.div>
              )}
            </AnimatePresence>
            {error && info && (
              <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-[0.8rem] text-bad" role="alert">
                {error}
              </p>
            )}
            <AnimatePresence initial={false}>
              {out && !busy && (
                <m.div key={out.url} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="mt-3 rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok text-white">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.84rem] font-medium text-ink">Saved {out.name}</p>
                      <p className="tabular truncate text-[0.74rem] text-mute">
                        {bytes(file.size)} to {bytes(out.blob.size)}
                      </p>
                    </div>
                  </div>
                  {/* the saved file itself, to check before downloading */}
                  {out.ext === "gif" ? (
                    <img src={out.url} alt="Preview of the GIF" className="mt-3 w-full rounded-lg" />
                  ) : AUDIO_FORMATS.includes(out.ext) ? (
                    <audio src={out.url} controls className="mt-3 w-full" />
                  ) : (
                    <video src={out.url} controls playsInline className="mt-3 max-h-56 w-full rounded-lg bg-black" />
                  )}
                  <button type="button" onClick={() => download(out.blob, out.name)} className="press mt-2 text-[0.76rem] font-medium text-accent hover:underline">
                    Download again
                  </button>
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </aside>
      </div>
    </section>
  );
}
