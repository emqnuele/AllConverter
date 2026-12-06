import { ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { colourFilter, useVideoStudio } from "@/state/videoStudio";
import { clock, type Clock } from "./time";

type Grab = "start" | "end" | "seek";

const MAX_ZOOM = 32;
/** tick spacings, in seconds, from fine to coarse */
const STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The cut, edited the way video editors do it: a filmstrip with an in and an out handle,
 * a playhead to scrub, a ruler, and zoom for frame-exact cuts on long recordings.
 */
export default function Timeline({ duration, frames, peaks, playhead, onSeek }: { duration: number; frames: string[]; peaks: number[] | null; playhead: Clock; onSeek(t: number): void }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const scroller = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef<{ kind: Grab; offset: number } | null>(null);
  const [active, setActive] = useState<Grab | null>(null);
  const [zoom, setZoom] = useState(1);
  const [width, setWidth] = useState(0);
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const pct = (t: number) => `${(t / duration) * 100}%`;
  const minGap = Math.min(0.1, duration / 100);
  const filter = colourFilter(s) ?? undefined;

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

  /** Zooms keeping the moment under the pointer (or the playhead) where it is on screen. */
  const zoomTo = (next: number, anchorX?: number) => {
    const el = scroller.current;
    const z = clamp(next, 1, MAX_ZOOM);
    if (!el || z === zoom) return;
    const bb = el.getBoundingClientRect();
    const x = anchorX ?? clamp(((now / duration) * el.scrollWidth - el.scrollLeft), 0, bb.width);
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

  const down = (kind: Grab) => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    track.current!.setPointerCapture(e.pointerId);
    const t = timeAt(e.clientX);
    // a handle keeps its distance from the pointer, so grabbing it never makes it jump
    grab.current = { kind, offset: kind === "seek" ? 0 : s[kind] - t };
    setActive(kind);
    if (kind === "seek") onSeek(t);
  };

  const move = (e: PointerEvent) => {
    const g = grab.current;
    if (!g) return;
    let t = clamp(timeAt(e.clientX) + g.offset, 0, duration);
    if (g.kind === "seek") return onSeek(t);
    // handles snap to the playhead, the way editors snap to the current frame
    const px = (Math.abs(t - now) / duration) * track.current!.clientWidth;
    if (px < 6) t = now;
    if (g.kind === "start") t = Math.min(t, s.end - minGap);
    else t = Math.max(t, s.start + minGap);
    set({ [g.kind]: t });
    onSeek(t);
  };

  const up = () => {
    grab.current = null;
    setActive(null);
  };

  const nudge = (k: "start" | "end", d: number) => {
    const v = k === "start" ? clamp(s.start + d, 0, s.end - minGap) : clamp(s.end + d, s.start + minGap, duration);
    set({ [k]: v });
    onSeek(v);
  };

  const inner = Math.max(1, width * zoom);
  const step = STEPS.find((st) => (st / duration) * inner >= 72) ?? STEPS[STEPS.length - 1]!;
  const ticks: number[] = [];
  for (let t = 0; t <= duration + 1e-6 && ticks.length < 400; t += step) ticks.push(t);

  return (
    <div className="select-none">
      <div ref={scroller} className="scrollbar-none overflow-x-auto overflow-y-hidden px-4">
        <div ref={track} className="relative touch-none" style={{ width: `${zoom * 100}%` }} onPointerDown={down("seek")} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          {/* ruler */}
          <div className="relative h-6 cursor-pointer">
            {ticks.map((t) => (
              <span key={t} className="absolute bottom-0 h-1.5 w-px bg-line" style={{ left: pct(t) }}>
                <span className="tabular absolute bottom-2 left-1 text-[0.66rem] whitespace-nowrap text-faint">{clock(t, step < 1)}</span>
              </span>
            ))}
          </div>

          {/* strip */}
          <div className="relative h-[4.5rem] cursor-pointer overflow-hidden rounded-lg bg-[#0b0d12]">
            {frames.length > 0 ? (
              <div className="absolute inset-0 flex" style={{ filter }}>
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
              <div className="absolute inset-0 animate-pulse bg-white/5" />
            )}
            {/* what will be cut away */}
            <div className="pointer-events-none absolute inset-y-0 left-0 bg-black/65" style={{ width: pct(s.start) }} />
            <div className="pointer-events-none absolute inset-y-0 right-0 bg-black/65" style={{ left: pct(s.end) }} />
          </div>

          {/* the kept part: a frame with a handle at each end */}
          <div className="pointer-events-none absolute bottom-0 h-[4.5rem] border-y-[3px] border-accent" style={{ left: pct(s.start), width: `calc(${pct(s.end)} - ${pct(s.start)})` }} />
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
                const d = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
                if (!d) return;
                e.preventDefault();
                nudge(k, d * (e.shiftKey ? 1 : 1 / 30));
              }}
              className={`group absolute bottom-0 z-20 flex h-[4.5rem] w-4 cursor-ew-resize items-center justify-center bg-accent outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2 focus-visible:ring-offset-surface ${k === "start" ? "-translate-x-full rounded-l-lg" : "rounded-r-lg"}`}
              style={{ left: pct(s[k]) }}
            >
              <span className="h-6 w-[3px] rounded-full bg-accent-ink/75" />
              <span
                className={`tabular pointer-events-none absolute -top-6 rounded-md bg-ink px-1.5 py-0.5 text-[0.7rem] font-medium whitespace-nowrap text-canvas transition-opacity ${k === "start" ? "right-0" : "left-0"} ${active === k ? "opacity-100" : "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"}`}
              >
                {clock(s[k])}
              </span>
            </span>
          ))}

          {/* playhead */}
          <div className="pointer-events-none absolute inset-y-0 z-30 w-0.5 -translate-x-1/2 bg-ink shadow-[0_0_0_1px_var(--color-surface)]" style={{ left: pct(now) }}>
            <span className="absolute top-1 left-1/2 h-3 w-3 -translate-x-1/2 rounded-[3px] bg-ink" />
          </div>
        </div>
      </div>

      <div className="tabular mt-2 flex items-center gap-3 px-4 text-[0.74rem] text-faint">
        <span>{clock(s.start)}</span>
        <span className="flex-1 text-center font-medium text-ink-2">
          Keeping {clock(s.end - s.start)} of {clock(duration, false)}
        </span>
        <span>{clock(s.end)}</span>
        <span className="ml-1 flex items-center gap-0.5 border-l border-line pl-2">
          <button type="button" onClick={() => zoomTo(zoom / 2)} disabled={zoom <= 1} aria-label="Zoom out" title="Zoom out (Ctrl and scroll)" className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-30">
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={() => zoomTo(zoom * 2)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in (Ctrl and scroll)" className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:bg-sunken disabled:opacity-30">
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
    </div>
  );
}
