import { AudioLines, Film, Layers, Type, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from "react";
import { cssFilter } from "@/engine/videoCompose";
import { useVideoStudio } from "@/state/videoStudio";
import { clock, type Clock } from "./time";

type Grab = "seek" | "seg-start" | "seg-end" | "seg-move" | "text-move" | "text-start" | "text-end";

const MAX_ZOOM = 48;
/** tick spacings, in seconds, from fine to coarse */
const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const SNAP_PX = 7;

function Lane({ icon, label, className = "", children }: { icon: ReactNode; label: string; className?: string; children: ReactNode }) {
  return (
    <div className={`relative ${className}`} aria-label={label}>
      <span className="pointer-events-none absolute top-1/2 -left-8 flex h-6 w-6 -translate-y-1/2 items-center justify-center text-faint" title={label}>
        {icon}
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
}: {
  duration: number;
  frames: string[];
  peaks: number[] | null;
  playhead: Clock;
  onSeek(t: number): void;
  isVideo: boolean;
}) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const setTool = useVideoStudio((st) => st.setTool);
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
  const zoomTo = (next: number, anchorX?: number) => {
    const el = scroller.current;
    const z = clamp(next, 1, MAX_ZOOM);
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

  // while playing zoomed in, the view pages along with the playhead
  useEffect(() => {
    const el = scroller.current;
    if (!el || active || zoom === 1) return;
    const x = (now / duration) * el.scrollWidth;
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 24) el.scrollLeft = x - el.clientWidth * 0.15;
  }, [now, zoom, active, duration]);

  /** Edges pull towards the playhead and the other clips' edges, the way editors snap. */
  const snap = (t: number, except: string) => {
    const points = [now, 0, duration, ...segs.filter((g) => g.id !== except).flatMap((g) => [g.start, g.end])];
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
    if (kind === "seek") select(null);
    else select(id);
    // a click on a clip selects it and moves the playhead there, like clicking the empty ruler
    if (kind === "seek" || kind === "seg-move") onSeek(t);
  };

  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    const raw = clamp(timeAt(e.clientX) + g.offset, 0, duration);
    if (g.kind === "seek" || g.kind === "seg-move") return onSeek(timeAt(e.clientX));
    const key = `${g.kind}-${g.id}`;
    if (g.kind === "seg-start" || g.kind === "seg-end") {
      const i = segs.findIndex((x) => x.id === g.id);
      const prev = segs[i - 1];
      const next = segs[i + 1];
      let t = snap(raw, g.id);
      if (g.kind === "seg-start") t = clamp(t, prev?.end ?? 0, g.to - minLen);
      else t = clamp(t, g.from + minLen, next?.start ?? duration);
      set((st) => ({ segments: st.segments.map((x) => (x.id === g.id ? { ...x, [g.kind === "seg-start" ? "start" : "end"]: t } : x)) }), key);
      onSeek(t);
    } else if (g.kind === "text-move") {
      const len = g.to - g.from;
      const d = timeAt(e.clientX) - g.at;
      const from = clamp(snap(g.from + d, ""), 0, duration - len);
      set((st) => ({ texts: st.texts.map((x) => (x.id === g.id ? { ...x, from, to: from + len } : x)), layers: st.layers.map((x) => (x.id === g.id ? { ...x, from, to: from + len } : x)) }), key);
    } else {
      const t = snap(raw, "");
      set(
        (st) => ({
          texts: st.texts.map((x) => (x.id === g.id ? (g.kind === "text-start" ? { ...x, from: Math.min(t, x.to - minLen) } : { ...x, to: Math.max(t, x.from + minLen) }) : x)),
          layers: st.layers.map((x) => (x.id === g.id ? (g.kind === "text-start" ? { ...x, from: Math.min(t, x.to - minLen) } : { ...x, to: Math.max(t, x.from + minLen) }) : x)),
        }),
        key,
      );
      onSeek(t);
    }
  };

  const up = () => {
    grab.current = null;
    setActive(null);
  };

  const inner = Math.max(1, width * zoom);
  const step = STEPS.find((st) => (st / duration) * inner >= 72) ?? STEPS[STEPS.length - 1]!;
  const ticks: number[] = [];
  for (let t = 0; t <= duration + 1e-6 && ticks.length < 600; t += step) ticks.push(t);

  // the parts between kept clips, which the edit leaves out
  const gaps: [number, number][] = [];
  let cursor = 0;
  for (const g of segs) {
    if (g.start > cursor + 1e-3) gaps.push([cursor, g.start]);
    cursor = g.end;
  }
  if (cursor < duration - 1e-3) gaps.push([cursor, duration]);
  const hatch = "repeating-linear-gradient(135deg, rgb(0 0 0 / 0.72) 0 6px, rgb(0 0 0 / 0.55) 6px 12px)";

  const waveform = peaks && (
    <svg className="absolute inset-0 h-full w-full text-accent/70" viewBox={`0 0 ${peaks.length} 100`} preserveAspectRatio="none" aria-hidden>
      {peaks.map((p, i) => (
        <rect key={i} x={i + 0.15} width={0.7} y={50 - Math.max(1, p * 46)} height={Math.max(2, p * 92)} rx={0.3} fill="currentColor" />
      ))}
    </svg>
  );

  return (
    <div className="select-none">
      <div ref={scroller} className="scrollbar-none overflow-x-auto overflow-y-hidden pr-4 pl-12">
        <div ref={track} className="relative touch-none" style={{ width: `${zoom * 100}%` }} onPointerDown={down("seek")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {/* ruler */}
          <div className="relative h-6 cursor-pointer">
            {ticks.map((t) => (
              <span key={t} className="absolute bottom-0 h-1.5 w-px bg-line" style={{ left: pct(t) }}>
                <span className="tabular absolute bottom-2 left-1 text-[0.66rem] whitespace-nowrap text-faint">{clock(t, step < 1)}</span>
              </span>
            ))}
          </div>

          <div className="space-y-1.5">
            {/* clips */}
            <Lane icon={isVideo ? <Film className="h-3.5 w-3.5" /> : <AudioLines className="h-3.5 w-3.5" />} label={isVideo ? "Video" : "Audio"} className="h-16">
              <div className="absolute inset-0 cursor-pointer overflow-hidden rounded-lg bg-[#0b0d12]">
                {isVideo && frames.length > 0 ? (
                  <div className="absolute inset-0 flex" style={{ filter: filter === "none" ? undefined : filter }}>
                    {frames.map((f, i) => (
                      <img key={i} src={f} alt="" className="h-full min-w-0 flex-1 object-cover" draggable={false} />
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
              </div>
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
                          const prev = segs[i - 1];
                          const next = segs[i + 1];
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

            {/* titles */}
            {isVideo && (
              <Lane icon={<Type className="h-3.5 w-3.5" />} label="Text" className="h-7">
                <div className="absolute inset-0 rounded-md bg-sunken" />
                {s.texts.length === 0 && (
                  <span className="pointer-events-none absolute inset-0 flex items-center px-2 text-[0.7rem] text-faint">Texts you add show here; drag them to set when they appear</span>
                )}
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
            {isVideo && s.layers.length > 0 && (
              <Lane icon={<Layers className="h-3.5 w-3.5" />} label="Overlay" className="h-7">
                <div className="absolute inset-0 rounded-md bg-sunken" />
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

            {/* sound */}
            {isVideo && (
              <Lane icon={<AudioLines className="h-3.5 w-3.5" />} label="Sound" className="h-9">
                <div className={`absolute inset-0 overflow-hidden rounded-md bg-sunken ${s.mute ? "opacity-30" : ""}`}>
                  {waveform ?? <span className="absolute inset-0 flex items-center px-2 text-[0.7rem] text-faint">{peaks === null ? "No sound" : ""}</span>}
                  {gaps.map(([a, b]) => (
                    <div key={a} className="pointer-events-none absolute inset-y-0 bg-surface/75" style={{ left: pct(a), width: `calc(${pct(b)} - ${pct(a)})` }} />
                  ))}
                </div>
              </Lane>
            )}
          </div>

          {/* playhead */}
          <div className="pointer-events-none absolute inset-y-0 z-30 w-0.5 -translate-x-1/2 bg-ink shadow-[0_0_0_1px_var(--color-surface)]" style={{ left: pct(now) }}>
            <span className="absolute top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-[3px] bg-ink" />
          </div>
        </div>
      </div>

      <div className="mt-1.5 flex items-center justify-end gap-0.5 px-4">
        <button type="button" onClick={() => zoomTo(zoom / 2)} disabled={zoom <= 1} aria-label="Zoom out" title="Zoom out (Ctrl and scroll)" className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-30">
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <input
          type="range"
          min={0}
          max={Math.log2(MAX_ZOOM)}
          step={0.01}
          value={Math.log2(zoom)}
          onChange={(e) => zoomTo(2 ** Number(e.target.value))}
          aria-label="Timeline zoom"
          className="w-24 accent-[var(--color-accent)]"
        />
        <button type="button" onClick={() => zoomTo(zoom * 2)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in (Ctrl and scroll)" className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-30">
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
