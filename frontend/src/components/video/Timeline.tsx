import { reelAt } from "@/engine/videoReels";
import { MEDIA_DRAG, PICTURE_DRAG } from "./MediaPanel";
import { claimedDrops } from "@/lib/useDropTarget";
import { filesFromDataTransfer } from "@/lib/intake";
import { AudioLines, Film, Focus, Layers, Magnet, Sparkles, Type, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { cssFilter, fxLabel } from "@/engine/videoCompose";
import { useVideoStudio } from "@/state/videoStudio";
import { addZoom } from "./smart";
import { clock, type Clock } from "./time";

type Grab = "seek" | "seg-start" | "seg-end" | "seg-move" | "text-move" | "text-start" | "text-end";

const MAX_ZOOM = 48;
/** the closest view always shows at least this many seconds */
const MIN_VIEW = 5;
const DB_RANGE = 20;
/** tick spacings, in seconds, from fine to coarse */
const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const SNAP_PX = 7;
const QUIET_HATCH = "repeating-linear-gradient(135deg, rgb(255 149 0 / 0.6) 0 5px, rgb(255 149 0 / 0.28) 5px 10px)";

/** A still and the time under the pointer, above the timeline; it re-renders on its own as the pointer moves. */
function HoverCard({ bind, frames, duration }: { bind: { current: (h: { t: number; x: number } | null) => void }; frames: string[]; duration: number }) {
  const [h, setH] = useState<{ t: number; x: number } | null>(null);
  bind.current = setH;
  if (!h) return null;
  const f = frames.length ? frames[Math.min(frames.length - 1, Math.floor((h.t / duration) * frames.length))] : undefined;
  return (
    <div className="pointer-events-none absolute bottom-full z-40 mb-1 -translate-x-1/2" style={{ left: h.x }}>
      <div className="overflow-hidden rounded-lg bg-ink shadow-lg ring-1 ring-black/20">
        {f && <img src={f} alt="" className="block h-16 w-auto max-w-40 object-cover" />}
        <p className="tabular px-1.5 py-0.5 text-center text-[0.68rem] font-medium text-canvas">{clock(h.t)}</p>
      </div>
    </div>
  );
}

let rememberedDb = 6;

/**
 * The level of the sound as a line over its waveform: drag it up or down, double-click to flip
 * between unity and the last level you set, so a good setting is one gesture away.
 */
function VolumeLine() {
  const volume = useVideoStudio((st) => st.s.volume);
  const mute = useVideoStudio((st) => st.s.mute);
  const set = useVideoStudio((st) => st.set);
  const [drag, setDrag] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const y = (1 - (clamp(volume, -DB_RANGE, DB_RANGE) + DB_RANGE) / (DB_RANGE * 2)) * 100;
  const fromY = (clientY: number) => {
    const bb = box.current!.getBoundingClientRect();
    const k = clamp((clientY - bb.top) / bb.height, 0, 1);
    // half decibel steps, with a pull to unity
    const db = Math.round((DB_RANGE - k * DB_RANGE * 2) * 2) / 2;
    return Math.abs(db) < 0.75 ? 0 : db;
  };
  if (mute) return null;
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-20">
      <div
        role="slider"
        tabIndex={0}
        aria-label="Volume"
        aria-valuemin={-DB_RANGE}
        aria-valuemax={DB_RANGE}
        aria-valuenow={volume}
        aria-valuetext={`${volume > 0 ? "+" : ""}${volume} dB`}
        title="Drag to set the volume; double-click to flip between 0 dB and your last level"
        className="group pointer-events-auto absolute inset-x-0 h-3 -translate-y-1/2 cursor-ns-resize outline-none"
        style={{ top: `${y}%` }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.preventDefault();
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          setDrag(true);
        }}
        onPointerMove={(e) => {
          if (!drag) return;
          e.stopPropagation();
          const v = fromY(e.clientY);
          if (v !== 0) rememberedDb = v;
          set({ volume: v }, "volume");
        }}
        onPointerUp={() => setDrag(false)}
        onPointerCancel={() => setDrag(false)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (volume !== 0) rememberedDb = volume;
          set({ volume: volume !== 0 ? 0 : rememberedDb });
        }}
        onKeyDown={(e) => {
          const d = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
          if (!d) return;
          e.preventDefault();
          e.stopPropagation();
          const v = clamp(volume + d * (e.shiftKey ? 3 : 0.5), -DB_RANGE, DB_RANGE);
          if (v !== 0) rememberedDb = v;
          set({ volume: v }, "volume");
        }}
      >
        <span className={`absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 rounded-full ${volume === 0 ? "bg-white/45" : "bg-amber-400"} group-hover:h-[3px] group-focus-visible:h-[3px]`} />
        <span
          className={`tabular pointer-events-none absolute -top-5 right-1 rounded-md bg-ink px-1.5 py-0.5 text-[0.68rem] font-medium whitespace-nowrap text-canvas transition-opacity ${drag ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
        >
          {volume > 0 ? "+" : ""}
          {volume.toFixed(1)} dB
        </span>
      </div>
    </div>
  );
}

function Lane({ icon, tag, label, className = "", children }: { icon: ReactNode; tag: string; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`relative ${className}`} aria-label={label}>
      <span className="pointer-events-none absolute top-1/2 -left-10 flex w-8 -translate-y-1/2 flex-col items-center leading-none text-faint" title={label}>
        <span className="tabular text-[0.66rem] font-semibold text-ink-2">{tag}</span>
        <span className="mt-0.5 [&>svg]:h-3 [&>svg]:w-3">{icon}</span>
      </span>
      {children}
    </div>
  );
}

/**
 * The edit, laid out the way video editors do it: clips on a filmstrip that can be split, trimmed and deleted,
 * a lane of text bars that set when each title shows, the sound's waveform, and a playhead to scrub.
 */
export default function Timeline({
  duration,
  frames,
  peaks,
  playhead,
  onSeek,
  isVideo,
  onFiles,
  onPicture,
}: {
  duration: number;
  frames: string[];
  peaks: number[] | null;
  playhead: Clock;
  onSeek(t: number): void;
  isVideo: boolean;
  onFiles(files: File[], at: number, t: number): void;
  onPicture(asset: string, t: number): void;
}) {
  const placeMedia = useVideoStudio((st) => st.placeMedia);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const setTool = useVideoStudio((st) => st.setTool);
  const marks = useVideoStudio((st) => st.marks);
  const snapOn = useVideoStudio((st) => st.snap);
  const setSnap = useVideoStudio((st) => st.setSnap);
  const [scrollX, setScrollX] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const lastLanePress = useRef(0);
  const hover = useRef<(h: { t: number; x: number } | null) => void>(() => {});
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef<{ kind: Grab; id: string; offset: number; at: number; from: number; to: number } | null>(null);
  const [active, setActive] = useState<Grab | null>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const pct = (t: number) => `${(t / duration) * 100}%`;
  const minLen = Math.min(0.1, duration / 100);
  const segs = [...s.segments].sort((a, b) => a.start - b.start);
  const filter = cssFilter(s.look);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const timeAt = (clientX: number) => {
    const bb = track.current!.getBoundingClientRect();
    return clamp(((clientX - bb.left) / bb.width) * duration, 0, duration);
  };
  const pxPerSec = () => (track.current?.clientWidth ?? 1) / duration;

  /** Zooms keeping the moment under the pointer (or the playhead) where it is on screen. */
  const maxZoom = Math.max(MAX_ZOOM, duration / MIN_VIEW);
  const zoomTo = (next: number, anchorX?: number) => {
    const el = scroller.current;
    const z = clamp(next, 1, maxZoom);
    if (!el || z === zoom) return;
    const bb = el.getBoundingClientRect();
    const x = anchorX ?? clamp((now / duration) * el.scrollWidth - el.scrollLeft, 0, bb.width);
    const t = ((el.scrollLeft + x) / el.scrollWidth) * duration;
    setZoom(z);
    requestAnimationFrame(() => (el.scrollLeft = (t / duration) * el.scrollWidth - x));
  };

  // pinch on a trackpad arrives as ctrl plus wheel; the listener must not be passive to keep the page from zooming
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zoom * Math.exp(-e.deltaY * 0.01), e.clientX - el.getBoundingClientRect().left);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  // the editor's + and - keys arrive as an event, since the zoom lives here
  useEffect(() => {
    const onZoom = (e: Event) => zoomTo(zoom * (e as CustomEvent<number>).detail);
    window.addEventListener("ac-timeline-zoom", onZoom);
    return () => window.removeEventListener("ac-timeline-zoom", onZoom);
  });

  // while playing zoomed in, the view pages along with the playhead
  useEffect(() => {
    const el = scroller.current;
    if (!el || active || zoom === 1) return;
    const x = (now / duration) * el.scrollWidth;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = x - el.clientWidth * 0.15;
  }, [now, zoom, active, duration]);

  /** Edges pull towards the playhead and the other clips' edges, the way editors snap. */
  const snap = (t: number, except: string) => {
    if (!snapOn) return t;
    const timed = [...s.texts, ...s.layers, ...s.zooms, ...s.effects].filter((x) => x.id !== except);
    const points = [now, 0, duration, ...segs.filter((g) => g.id !== except).flatMap((g) => [g.start, g.end]), ...timed.flatMap((x) => [x.from, x.to])];
    const k = pxPerSec();
    let best = t;
    let dist = SNAP_PX;
    for (const p of points) {
      const d = Math.abs(p - t) * k;
      if (d < dist) {
        dist = d;
        best = p;
      }
    }
    return best;
  };

  const down = (kind: Grab, id = "", from = 0, to = 0) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    track.current!.setPointerCapture(e.pointerId);
    const t = timeAt(e.clientX);
    const ref = kind === "seg-start" || kind === "text-start" ? from : kind === "seg-end" || kind === "text-end" ? to : t;
    grab.current = { kind, id, offset: ref - t, at: t, from, to };
    setActive(kind);
    if (kind === "seek") {
      select(null);
      // pointer capture keeps dblclick from reaching the lane, so a quick second press is counted here
      if ((e.target as HTMLElement).dataset.lane === "zoom") {
        const t0 = performance.now();
        if (t0 - lastLanePress.current < 350) addZoom(t, duration);
        lastLanePress.current = t0;
      }
    } else select(id);
    // a click on a clip selects it and moves the playhead there, like clicking the empty ruler
    if (kind === "seek" || kind === "seg-move") onSeek(t);
  };

  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) {
      const bb = root.current?.getBoundingClientRect();
      if (bb && e.pointerType === "mouse") hover.current({ t: timeAt(e.clientX), x: e.clientX - bb.left });
      return;
    }
    hover.current(null);
    const raw = clamp(timeAt(e.clientX) + g.offset, 0, duration);
    if (g.kind === "seek" || g.kind === "seg-move") return onSeek(timeAt(e.clientX));
    const key = `${g.kind}-${g.id}`;
    if (g.kind === "seg-start" || g.kind === "seg-end") {
      const i = segs.findIndex((x) => x.id === g.id);
      const prev = segs[i - 1];
      const next = segs[i + 1];
      let t = snap(raw, g.id);
      const reel = reelAt(s.reels, g.from);
      // a clip cannot reach past the footage of the file it comes from
      if (g.kind === "seg-start") t = clamp(t, Math.max(prev?.end ?? 0, reel?.at ?? 0), g.to - minLen);
      else t = clamp(t, g.from + minLen, Math.min(next?.start ?? duration, reel ? reel.at + reel.dur : duration));
      set((st) => ({ segments: st.segments.map((x) => (x.id === g.id ? { ...x, [g.kind === "seg-start" ? "start" : "end"]: t } : x)) }), key);
      onSeek(t);
    } else if (g.kind === "text-move") {
      const len = g.to - g.from;
      const d = timeAt(e.clientX) - g.at;
      // either end of the bar may be the one that snaps
      const lead = snap(g.from + d, g.id);
      const tail = snap(g.to + d, g.id) - len;
      const from = clamp(lead !== g.from + d ? lead : tail, 0, duration - len);
      const shift = <T extends { id: string; from: number; to: number }>(x: T) => (x.id === g.id ? { ...x, from, to: from + len } : x);
      set((st) => ({ texts: st.texts.map(shift), layers: st.layers.map(shift), zooms: st.zooms.map(shift), effects: st.effects.map(shift) }), key);
    } else {
      const t = snap(raw, g.id);
      const edge = <T extends { id: string; from: number; to: number }>(x: T) => (x.id === g.id ? (g.kind === "text-start" ? { ...x, from: Math.min(t, x.to - minLen) } : { ...x, to: Math.max(t, x.from + minLen) }) : x);
      set((st) => ({ texts: st.texts.map(edge), layers: st.layers.map(edge), zooms: st.zooms.map(edge), effects: st.effects.map(edge) }), key);
      onSeek(t);
    }
  };

  const up = () => {
    grab.current = null;
    setActive(null);
  };

  const inner = Math.max(1, width * zoom);
  const step = STEPS.find((st) => (st / duration) * inner >= 72) ?? STEPS[STEPS.length - 1]!;
  // only the ticks in view, so a long video zoomed far in stays light
  const viewFrom = (scrollX / inner) * duration;
  const viewTo = ((scrollX + width) / inner) * duration;
  const ticks: number[] = [];
  for (let t = Math.max(0, Math.floor(viewFrom / step) - 1) * step; t <= Math.min(duration, viewTo + step) + 1e-6 && ticks.length < 400; t += step) ticks.push(t);
  const view = width > 0 ? duration / zoom : duration;
  const scales: { label: string; title: string; z: number }[] = [
    { label: "Fit", title: "Show the whole project", z: 1 },
    ...[60, 10].filter((sec) => duration / sec > 1.5).map((sec) => ({ label: sec >= 60 ? "1 min" : `${sec} s`, title: `Show ${sec >= 60 ? "one minute" : `${sec} seconds`} across`, z: duration / sec })),
  ];

  // the parts between kept clips, which the edit leaves out
  const gaps: [number, number][] = [];
  let cursor = 0;
  for (const g of segs) {
    if (g.start > cursor + 1e-3) gaps.push([cursor, g.start]);
    cursor = g.end;
  }
  if (cursor < duration - 1e-3) gaps.push([cursor, duration]);
  const hatch = "repeating-linear-gradient(135deg, rgb(0 0 0 / 0.72) 0 6px, rgb(0 0 0 / 0.55) 6px 12px)";

  const waveform = useMemo(() => peaks && (
    <svg className="absolute inset-0 h-full w-full text-accent/70" viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" aria-hidden>
      {peaks.map((p, i) => (
        <rect key={i} x={i + 0.15} width={0.7} y={50 - Math.max(1, p * 46)} height={Math.max(2, p * 92)} rx={0.3} fill="currentColor" />
      ))}
    </svg>
  ), [peaks]);
  const quiet = (key: string) =>
    marks.map(([a, b]) => <div key={`${key}${a}`} className="pointer-events-none absolute inset-y-0" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})`, background: QUIET_HATCH }} />);

  return (
    <div
      ref={root}
      className="relative select-none"
      onDragOver={(e) => {
        const types = e.dataTransfer.types;
        if (!types.includes(MEDIA_DRAG) && !types.includes(PICTURE_DRAG) && !types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        const t = timeAt(e.clientX);
        const k = segs.filter((g) => (g.start + g.end) / 2 < t).length;
        setDropAt(k < segs.length ? segs[k]!.start : (segs[segs.length - 1]?.end ?? 0));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt(null);
      }}
      onDrop={async (e) => {
        setDropAt(null);
        const t = timeAt(e.clientX);
        const k = segs.filter((g) => (g.start + g.end) / 2 < t).length;
        const pic = e.dataTransfer.getData(PICTURE_DRAG);
        if (pic) {
          e.preventDefault();
          onPicture(pic, t);
          return;
        }
        const id = e.dataTransfer.getData(MEDIA_DRAG);
        if (id) {
          e.preventDefault();
          placeMedia(id, k);
          return;
        }
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        claimedDrops.add(e.nativeEvent);
        const files = await filesFromDataTransfer(e.dataTransfer);
        if (files.length) onFiles(files, k, t);
      }}
    >
      {dropAt !== null && <div className="pointer-events-none absolute top-6 bottom-0 z-20 w-0.5 -translate-x-1/2 rounded-full bg-accent shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-accent)_25%,transparent)]" style={{ left: `calc(3rem + (100% - 4rem) * ${dropAt / duration} * ${zoom} - ${scrollX}px)` }} />}
      <HoverCard bind={hover} frames={isVideo ? frames : []} duration={duration} />
      <div ref={scroller} onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)} className="scrollbar-none overflow-x-auto overflow-y-hidden pr-4 pl-12">
        <div ref={track} className="relative touch-none" style={{ width: `${zoom * 100}%` }} onPointerDown={down("seek")} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => hover.current(null)}>
          {/* ruler */}
          <div className="relative h-6 cursor-pointer">
            {ticks.map((t) => (
              <span key={t} className="absolute bottom-0 h-1.5 w-px bg-line" style={{ left: pct(t) }}>
                <span className="tabular absolute bottom-2 left-1 text-[0.66rem] whitespace-nowrap text-faint">{clock(t, step < 1)}</span>
              </span>
            ))}
          </div>

          <div className="space-y-1.5">
            {/* zooms */}
            {isVideo && s.zooms.length > 0 && (
              <Lane icon={<Focus className="h-3.5 w-3.5" />} tag="ZM" label="Zoom" className="h-7">
                <div data-lane="zoom" className="absolute inset-0 rounded-md bg-sunken" title="Double-click to add a zoom here" />
                                {s.zooms.map((z) => {
                  const on = selected === z.id;
                  return (
                    <div
                      key={z.id}
                      onPointerDown={(e) => (setTool("zoom"), down("text-move", z.id, z.from, z.to)(e))}
                      className={`absolute inset-y-0.5 z-10 flex cursor-grab items-center gap-1 overflow-hidden rounded-md px-2.5 text-[0.7rem] font-semibold whitespace-nowrap ${on ? "bg-accent text-accent-ink" : "bg-accent/20 text-accent ring-1 ring-accent/30 ring-inset hover:bg-accent/30"}`}
                      style={{ left: pct(z.from), width: `calc(${pct(z.to)} - ${pct(z.from)})` }}
                      title={`Zoom ${z.scale}×${z.follow ? ", following the action" : ""}: ${clock(z.from)} to ${clock(z.to)}`}
                    >
                      <span className="truncate">
                        {z.scale}×{z.follow ? " follow" : ""}
                      </span>
                      <span onPointerDown={(e) => (setTool("zoom"), down("text-start", z.id, z.from, z.to)(e))} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" />
                      <span onPointerDown={(e) => (setTool("zoom"), down("text-end", z.id, z.from, z.to)(e))} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
                    </div>
                  );
                })}
              </Lane>
            )}

            {/* range effects */}
            {isVideo && s.effects.length > 0 && (
              <Lane icon={<Sparkles className="h-3.5 w-3.5" />} tag="FX" label="Effects" className="h-7">
                <div className="absolute inset-0 rounded-md bg-sunken" />
                                {s.effects.map((fx) => {
                  const on = selected === fx.id;
                  return (
                    <div
                      key={fx.id}
                      onPointerDown={(e) => (setTool("colour"), down("text-move", fx.id, fx.from, fx.to)(e))}
                      className={`absolute inset-y-0.5 z-10 flex cursor-grab items-center overflow-hidden rounded-md px-2.5 text-[0.7rem] font-semibold whitespace-nowrap ${on ? "bg-violet-500 text-white" : "bg-violet-500/20 text-violet-600 ring-1 ring-violet-500/35 ring-inset hover:bg-violet-500/30 dark:text-violet-300"}`}
                      style={{ left: pct(fx.from), width: `calc(${pct(fx.to)} - ${pct(fx.from)})` }}
                      title={`${fxLabel(fx)}: ${clock(fx.from)} to ${clock(fx.to)}`}
                    >
                      <span className="truncate">{fxLabel(fx)}</span>
                      <span onPointerDown={(e) => (setTool("colour"), down("text-start", fx.id, fx.from, fx.to)(e))} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" />
                      <span onPointerDown={(e) => (setTool("colour"), down("text-end", fx.id, fx.from, fx.to)(e))} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
                    </div>
                  );
                })}
              </Lane>
            )}

            {/* titles */}
            {isVideo && s.texts.length > 0 && (
              <Lane icon={<Type className="h-3.5 w-3.5" />} tag="T1" label="Text" className="h-7">
                <div className="absolute inset-0 rounded-md bg-sunken" />
                                {s.texts.map((t) => {
                  const on = selected === t.id;
                  return (
                    <div
                      key={t.id}
                      onPointerDown={(e) => (setTool("text"), down("text-move", t.id, t.from, t.to)(e))}
                      className={`absolute inset-y-0.5 z-10 flex cursor-grab items-center overflow-hidden rounded-md px-2.5 text-[0.7rem] font-medium whitespace-nowrap ${on ? "bg-accent text-accent-ink" : "bg-ink/80 text-canvas hover:bg-ink"}`}
                      style={{ left: pct(t.from), width: `calc(${pct(t.to)} - ${pct(t.from)})` }}
                      title={`${t.text}: ${clock(t.from)} to ${clock(t.to)}`}
                    >
                      <span className="truncate">{t.text || "Text"}</span>
                      <span onPointerDown={(e) => (setTool("text"), down("text-start", t.id, t.from, t.to)(e))} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" />
                      <span onPointerDown={(e) => (setTool("text"), down("text-end", t.id, t.from, t.to)(e))} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
                    </div>
                  );
                })}
              </Lane>
            )}

            {/* overlays */}
            {isVideo && (
              <Lane icon={<Layers className="h-3.5 w-3.5" />} tag="V2" label="Graphics" className="h-7">
                <div data-lane="graphics" className="absolute inset-0 rounded-md bg-sunken" />
                {s.layers.length === 0 && <span className="pointer-events-none absolute inset-0 flex items-center px-2 text-[0.7rem] text-faint">Drag a picture here from Media</span>}
                {s.layers.map((t) => {
                  const on = selected === t.id;
                  return (
                    <div
                      key={t.id}
                      onPointerDown={(e) => (setTool("layers"), down("text-move", t.id, t.from, t.to)(e))}
                      className={`absolute inset-y-0.5 z-10 flex cursor-grab items-center overflow-hidden rounded-md px-2.5 text-[0.7rem] font-medium whitespace-nowrap ${on ? "bg-accent text-accent-ink" : "bg-ink/60 text-canvas hover:bg-ink/80"}`}
                      style={{ left: pct(t.from), width: `calc(${pct(t.to)} - ${pct(t.from)})` }}
                      title={`${t.name}: ${clock(t.from)} to ${clock(t.to)}`}
                    >
                      <span className="truncate">{t.name}</span>
                      <span onPointerDown={(e) => (setTool("layers"), down("text-start", t.id, t.from, t.to)(e))} className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" />
                      <span onPointerDown={(e) => (setTool("layers"), down("text-end", t.id, t.from, t.to)(e))} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
                    </div>
                  );
                })}
              </Lane>
            )}

            {/* clips */}
            <Lane icon={isVideo ? <Film className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" />} tag={isVideo ? "V1" : "A1"} label={isVideo ? "Video" : "Audio"} className="h-16">
              <div className="absolute inset-0 cursor-pointer overflow-hidden rounded-lg bg-[#0b0d12]">
                {isVideo && frames.length > 0 ? (
                  <div className="absolute inset-0 flex" style={{ filter: filter === "none" ? undefined : filter }}>
                    {frames.map((f, i) => (
                      f ? <img key={i} src={f} alt="" className="h-full min-w-0 flex-1 object-cover" draggable={false} /> : <span key={i} className="h-full min-w-0 flex-1" />
                    ))}
                  </div>
                ) : !isVideo && waveform ? (
                  waveform
                ) : (
                  <div className="absolute inset-0 animate-pulse bg-white/5" />
                )}
                {gaps.map(([a, b]) => (
                  <div key={a} className="pointer-events-none absolute inset-y-0" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})`, background: hatch }} />
                ))}
                {quiet("v")}
              </div>
              {!isVideo && peaks && <VolumeLine />}
              {segs.map((g, i) => {
                const on = selected === g.id;
                return (
                  <div
                    key={g.id}
                    onPointerDown={down("seg-move", g.id, g.start, g.end)}
                    className={`absolute inset-y-0 z-10 rounded-lg border-2 ${on ? "border-accent shadow-[0_0_0_3px_var(--color-accent-soft)]" : "border-white/70 hover:border-white"}`}
                    style={{ left: pct(g.start), width: `calc(${pct(g.end)} - ${pct(g.start)})` }}
                    title={`Clip ${i + 1}: ${clock(g.start)} to ${clock(g.end)}${g.speed ? `, ${g.speed}×` : ""}`}
                  >
                    {g.speed && g.speed !== 1 && <span className="pointer-events-none absolute right-4 bottom-1 rounded bg-ink/80 px-1 text-[0.66rem] font-semibold text-canvas">{g.speed}×</span>}
                    {(["seg-start", "seg-end"] as const).map((k) => (
                      <span
                        key={k}
                        role="slider"
                        tabIndex={0}
                        aria-label={`${k === "seg-start" ? "Start" : "End"} of clip ${i + 1}`}
                        aria-valuemin={0}
                        aria-valuemax={duration}
                        aria-valuenow={k === "seg-start" ? g.start : g.end}
                        aria-valuetext={clock(k === "seg-start" ? g.start : g.end)}
                        onPointerDown={down(k, g.id, g.start, g.end)}
                        onKeyDown={(e) => {
                          const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
                          if (!d) return;
                          e.preventDefault();
                          e.stopPropagation();
                          const step = d * (e.shiftKey ? 1 : 1 / 30);
                          const reel = reelAt(s.reels, g.start);
                          const prev = { end: Math.max(segs[i - 1]?.end ?? 0, reel?.at ?? 0) };
                          const next = { start: Math.min(segs[i + 1]?.start ?? duration, reel ? reel.at + reel.dur : duration) };
                          const v = k === "seg-start" ? clamp(g.start + step, prev?.end ?? 0, g.end - minLen) : clamp(g.end + step, g.start + minLen, next?.start ?? duration);
                          set((st) => ({ segments: st.segments.map((x) => (x.id === g.id ? { ...x, [k === "seg-start" ? "start" : "end"]: v } : x)) }), `${k}-${g.id}`);
                          onSeek(v);
                        }}
                        className={`group absolute inset-y-0 flex w-3 cursor-ew-resize items-center justify-center outline-none focus-visible:bg-accent ${on ? "bg-accent" : "bg-white/80"} ${k === "seg-start" ? "left-0 rounded-l-md" : "right-0 rounded-r-md"}`}
                      >
                        <span className={`h-5 w-[2px] rounded-full ${on ? "bg-accent-ink/70" : "bg-black/40"}`} />
                        <span
                          className={`tabular pointer-events-none absolute -top-6 rounded-md bg-ink px-1.5 py-0.5 text-[0.7rem] font-medium whitespace-nowrap text-canvas transition-opacity ${k === "seg-start" ? "left-0" : "right-0"} ${active === k && on ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
                        >
                          {clock(k === "seg-start" ? g.start : g.end)}
                        </span>
                      </span>
                    ))}
                  </div>
                );
              })}
            </Lane>

            {/* sound */}
            {isVideo && (
              <Lane icon={<AudioLines className="h-3.5 w-3.5" />} tag="A1" label="Sound" className="h-9">
                <div className={`absolute inset-0 overflow-hidden rounded-md bg-sunken ${s.mute ? "opacity-30" : ""}`}>
                  {waveform && <div className="absolute inset-0 origin-center" style={{ transform: `scaleY(${Math.min(2, Math.pow(10, s.volume / 20)).toFixed(3)})` }}>{waveform}</div>}
                  {!waveform && <span className="absolute inset-0 flex items-center px-2 text-[0.7rem] text-faint">{peaks === null ? "No sound" : ""}</span>}
                  {gaps.map(([a, b]) => (
                    <div key={a} className="pointer-events-none absolute inset-y-0 bg-surface/75" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
                  ))}
                  {quiet("a")}
                </div>
                {peaks && <VolumeLine />}
              </Lane>
            )}
          </div>

          {/* playhead */}
          <div className="pointer-events-none absolute inset-y-0 z-30 w-0.5 -translate-x-1/2 bg-ink shadow-[0_0_0_1px_var(--color-surface)]" style={{ left: pct(now) }}>
            <span className="absolute top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-[3px] bg-ink" />
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex items-center gap-0.5 px-4">
        <button
          type="button"
          onClick={() => setSnap(!snapOn)}
          aria-pressed={snapOn}
          title={snapOn ? "Snapping is on: edges pull to the playhead and to each other (N)" : "Snapping is off (N)"}
          className={`press flex h-7 items-center gap-1 rounded-md px-2 text-[0.72rem] font-medium ${snapOn ? "bg-accent-soft text-accent" : "text-mute hover:bg-sunken hover:text-ink"}`}
        >
          <Magnet className="h-3.5 w-3.5" /> Snap
        </button>
        <span className="tabular ml-2 hidden text-[0.7rem] text-faint sm:inline">{clock(view, view < 10)} in view</span>
        <div className="ml-auto flex items-center gap-0.5">
          {scales.map((sc) => {
            const on = Math.abs(Math.log(clamp(sc.z, 1, maxZoom) / zoom)) < 0.05;
            return (
              <button key={sc.label} type="button" onClick={() => zoomTo(sc.z)} title={sc.title} aria-pressed={on} className={`press h-7 rounded-md px-2 text-[0.72rem] font-medium ${on ? "bg-sunken text-ink" : "text-mute hover:bg-sunken hover:text-ink"}`}>
                {sc.label}
              </button>
            );
          })}
          <span className="mx-1 h-4 w-px bg-line" />
          <button type="button" onClick={() => zoomTo(zoom / 2)} disabled={zoom <= 1} aria-label="Zoom the timeline out" title="Zoom the timeline out (Ctrl and scroll, or -)" className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-30">
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <input
            type="range"
            min={0}
            max={Math.log2(maxZoom)}
            step={0.01}
            value={Math.log2(zoom)}
            onChange={(e) => zoomTo(2 ** Number(e.target.value))}
            aria-label="Timeline zoom"
            className="w-24 accent-[var(--color-accent)]"
          />
          <button type="button" onClick={() => zoomTo(zoom * 2)} disabled={zoom >= maxZoom} aria-label="Zoom the timeline in" title="Zoom the timeline in (Ctrl and scroll, or +)" className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-30">
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
