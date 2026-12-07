// the clip laid out in time: the camera, every device and every headline get a lane, and everything on it can be dragged
import { m } from "motion/react";
import { Clapperboard, Film, Pause, Play, Smartphone, Type, Video, X } from "lucide-react";
import { useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { FOCUS_EASE } from "@/engine/mockup/anim";
import { modelDef } from "@/engine/mockup/device3d";
import { frameDef } from "@/engine/mockup/frames";
import { showPlan } from "@/engine/mockup/show";
import type { Anim, Entrance, Focus, Slide } from "@/engine/mockup/types";
import { activeSlide, useMockup } from "@/state/mockupStudio";
import { SPRING } from "./motion";
import { Thumb } from "./Thumb";

const MOVE_LABEL: Record<string, string> = { intro: "Intro", outro: "Outro", kenburns: "Ken Burns", orbit: "Orbit", float: "Float", push: "Push in", pan: "Pan", spin: "Spin", swing: "Swing", rise: "Rise" };
const ACT_LABEL: Record<string, string> = { turntable: "Turntable", sway: "Sway", hover: "Hover", wobble: "Wobble", breathe: "Breathe", reveal: "Turn to face" };
const ENTER_LABEL: Record<string, string> = { fade: "Fade", rise: "Rise", drop: "Drop", scale: "Pop", slideLeft: "From right", slideRight: "From left", flip: "Flip", spin: "Spin", blur: "Focus", typewriter: "Type" };

export const deviceName = (s: Slide, id: string) => {
  const n = s.items.findIndex((i) => i.id === id);
  const it = s.items[n];
  if (!it) return "Device";
  const name = modelDef(it.device)?.label ?? frameDef(it.device)?.label ?? "Device";
  return s.items.length > 1 ? `${name} ${n + 1}` : name;
};

const pct = (t: number, d: number) => `${(Math.max(0, Math.min(d, t)) / d) * 100}%`;

export function Timeline() {
  const slides = useMockup((s) => s.slides);
  const slide = useMockup((s) => activeSlide(s));
  const time = useMockup((s) => s.time);
  const setTime = useMockup((s) => s.setTime);
  const playing = useMockup((s) => s.playing);
  const setPlaying = useMockup((s) => s.setPlaying);
  const show = useMockup((s) => s.show && s.slides.length > 1);
  const setShow = useMockup((s) => s.setShow);
  const plan = show ? showPlan(slides) : null;
  const D = plan ? plan.duration : Math.max(0.1, slide.anim.duration);
  const track = useRef<HTMLDivElement>(null);

  const secAt = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return Math.max(0, Math.min(D, ((clientX - r.left) / r.width) * D));
  };
  const scrub = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setPlaying(false);
    setTime(secAt(e.clientX));
    follow(e, (ev) => setTime(secAt(ev.clientX)));
  };

  const step = D <= 8 ? 1 : D <= 20 ? 2 : D <= 60 ? 5 : 10;
  const ticks = Array.from({ length: Math.floor(D / step) + 1 }, (_, i) => i * step);

  return (
    <div className="border-t border-line px-3 pt-2 pb-2.5 select-none">
      <div className="flex items-center gap-2 pb-1.5">
        <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"} className="press flex h-7 w-7 items-center justify-center rounded-full bg-ink text-canvas">
          {playing ? <Pause className="h-3.5 w-3.5" fill="currentColor" /> : <Play className="ml-px h-3.5 w-3.5" fill="currentColor" />}
        </button>
        <span className="tabular text-[0.74rem] font-medium text-ink-2">
          {Math.min(time, D).toFixed(1)} <span className="text-faint">/ {D.toFixed(1)} s</span>
        </span>
        {slides.length > 1 && (
          <div role="radiogroup" aria-label="What plays" className="ml-auto flex rounded-[10px] bg-sunken p-0.5 text-[0.7rem] font-medium">
            {[
              { on: !show, label: "This slide", icon: Video },
              { on: show, label: `All ${slides.length} slides`, icon: Film },
            ].map((o, i) => (
              <button key={o.label} type="button" role="radio" aria-checked={o.on} onClick={() => setShow(i === 1)} className={`press relative flex h-6 items-center gap-1 rounded-[8px] px-2 transition-colors ${o.on ? "text-ink" : "text-mute hover:text-ink"}`}>
                {o.on && <m.span layoutId="mockup-show" transition={SPRING} className="absolute inset-0 rounded-[8px] bg-surface shadow-sm" />}
                <o.icon className="relative h-3 w-3" />
                <span className="relative">{o.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="relative">
        <div className="pl-[5.5rem]">
          <div ref={track} className="relative h-5 cursor-pointer touch-none" onPointerDown={scrub}>
            {ticks.map((t) => (
              <span key={t} className="absolute bottom-0 h-1.5 w-px bg-line" style={{ left: pct(t, D) }}>
                <span className="tabular absolute bottom-2 left-1 text-[0.62rem] whitespace-nowrap text-faint">{t}s</span>
              </span>
            ))}
          </div>
        </div>
        {/* the labels sit inside the scroller, so it scrolls them with their lanes instead of clipping them */}
        <div className="scrollbar-none max-h-[9.5rem] overflow-y-auto overscroll-contain py-0.5">
          <div className="space-y-1 pl-[5.5rem]">{plan ? <ShowLane plan={plan} D={D} onSeek={(t) => (setPlaying(false), setTime(t))} /> : <SlideLanes slide={slide} D={D} secAt={secAt} scrub={scrub} />}</div>
        </div>
        <div className="pointer-events-none absolute top-0 bottom-0 z-20 w-px bg-accent" style={{ left: `calc(5.5rem + (100% - 5.5rem) * ${Math.max(0, Math.min(1, time / D))})` }}>
          <span className="absolute -top-px -left-[5px] h-[11px] w-[11px] rounded-full border-2 border-surface bg-accent" />
        </div>
      </div>
    </div>
  );
}

function Lane({ icon, label, children, onPointerDown, onDoubleClick, title }: { icon: ReactNode; label: string; children?: ReactNode; onPointerDown?(e: ReactPointerEvent): void; onDoubleClick?(e: React.MouseEvent): void; title?: string }) {
  return (
    <div className="relative h-7">
      <span className="absolute top-1/2 right-full mr-2 flex w-[5rem] -translate-y-1/2 items-center gap-1.5 text-[0.68rem] font-medium text-mute" title={label}>
        <span className="shrink-0 text-faint">{icon}</span>
        <span className="truncate">{label}</span>
      </span>
      <div className="absolute inset-0 cursor-pointer touch-none rounded-md bg-sunken" onPointerDown={onPointerDown} onDoubleClick={onDoubleClick} title={title} />
      {children}
    </div>
  );
}

function SlideLanes({ slide, D, secAt, scrub }: { slide: Slide; D: number; secAt(x: number): number; scrub(e: ReactPointerEvent): void }) {
  const setSlide = useMockup((s) => s.setSlide);
  const selected = useMockup((s) => s.selected);
  const cue = useMockup((s) => s.cue);
  const setCue = useMockup((s) => s.setCue);
  const setTool = useMockup((s) => s.setTool);
  const setTime = useMockup((s) => s.setTime);
  const setPlaying = useMockup((s) => s.setPlaying);
  const a = slide.anim;
  const setAnim = (f: (a: Anim) => Partial<Anim>, key?: string) => setSlide((s) => ({ anim: { ...s.anim, ...f(s.anim) } }), key);

  const addFocus = (t: number) => {
    const it = slide.items.find((i) => i.id === selected) ?? slide.items.find((i) => !i.hidden);
    const f: Focus = { id: `f${Date.now().toString(36)}`, t: Math.max(0, Math.min(t, D - FOCUS_EASE * 2 - 0.4)), hold: 1.2, x: it?.x ?? 0.5, y: it?.y ?? 0.5, zoom: it ? Math.max(1.4, Math.min(2.6, 0.6 / it.size)) : 1.8 };
    setAnim((an) => ({ focus: [...an.focus, f] }));
    setCue(f.id);
    setTool("motion");
  };

  const moveFocus = (e: ReactPointerEvent, f: Focus, edge: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    setCue(f.id);
    setPlaying(false);
    const s0 = secAt(e.clientX);
    const key = `focus-${f.id}-${Date.now()}`;
    follow(e, (ev) => {
      const d = secAt(ev.clientX) - s0;
      setAnim((an) => ({
        focus: an.focus.map((x) => {
          if (x.id !== f.id) return x;
          if (edge) return { ...x, hold: Math.max(0, Math.min(D - x.t - FOCUS_EASE * 2, f.hold + d)) };
          return { ...x, t: Math.max(0, Math.min(D - FOCUS_EASE * 2 - x.hold, f.t + d)) };
        }),
      }), key);
    });
  };

  const moveKey = (e: ReactPointerEvent, i: number) => {
    e.preventDefault();
    e.stopPropagation();
    const key = `key-${i}-${Date.now()}`;
    follow(e, (ev) => setAnim((an) => ({ keys: an.keys.map((k, j) => (j === i ? { ...k, t: secAt(ev.clientX) } : k)) }), key));
  };

  const moveEntrance = (e: ReactPointerEvent, id: string, en: Entrance, edge: boolean) => {
    e.preventDefault();
    e.stopPropagation();
    setPlaying(false);
    const s0 = secAt(e.clientX);
    const key = `enter-${id}-${Date.now()}`;
    follow(e, (ev) => {
      const d = secAt(ev.clientX) - s0;
      const next = edge ? { ...en, duration: Math.max(0.1, Math.min(D - en.delay, en.duration + d)) } : { ...en, delay: Math.max(0, Math.min(D - en.duration, en.delay + d)) };
      setAnim((an) => ({ enter: { ...an.enter, [id]: next } }), key);
      setTime(edge ? next.delay + next.duration : next.delay + next.duration * 0.5);
    });
  };

  const moving = a.move !== "none" && a.keys.length < 2;
  const things = [...slide.items.filter((i) => !i.hidden).map((i) => ({ id: i.id, label: deviceName(slide, i.id), text: false })), ...slide.texts.map((t) => ({ id: t.id, label: t.text.split("\n")[0]!.slice(0, 18) || "Text", text: true }))];

  return (
    <>
      <Lane icon={<Clapperboard className="h-3.5 w-3.5" />} label="Camera" onPointerDown={scrub} onDoubleClick={(e) => addFocus(secAt(e.clientX))} title="Double-click to zoom in here">
        {moving && <span className="pointer-events-none absolute inset-y-1 left-1 right-1 flex items-center rounded-[5px] bg-[repeating-linear-gradient(90deg,var(--color-line)_0_1px,transparent_1px_10px)] px-2 text-[0.66rem] font-medium text-mute">{MOVE_LABEL[a.move]}</span>}
        {!moving && !a.focus.length && a.keys.length < 2 && <span className="pointer-events-none absolute inset-0 flex items-center px-2 text-[0.66rem] text-faint">Double-click to zoom in at a moment</span>}
        {a.keys.length >= 2 &&
          a.keys.map((k, i) => (
            <span key={i} role="slider" aria-label={`Camera key at ${k.t.toFixed(1)} s`} aria-valuenow={k.t} onPointerDown={(e) => moveKey(e, i)} onDoubleClick={() => setAnim((an) => ({ keys: an.keys.filter((_, j) => j !== i) }))} className="absolute top-1/2 z-10 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 cursor-ew-resize rounded-[2px] bg-ink ring-2 ring-surface" style={{ left: pct(k.t, D) }} title="Drag to retime, double-click to remove" />
          ))}
        {a.focus.map((f) => {
          const on = cue === f.id;
          const len = f.hold + FOCUS_EASE * 2;
          const ramp = `${(FOCUS_EASE / len) * 100}%`;
          return (
            <div
              key={f.id}
              onPointerDown={(e) => moveFocus(e, f, false)}
              onClick={() => (setTool("motion"), setTime(f.t + FOCUS_EASE + f.hold / 2))}
              className={`group absolute inset-y-0.5 z-10 flex cursor-grab items-center justify-center overflow-hidden rounded-[6px] text-[0.66rem] font-semibold whitespace-nowrap active:cursor-grabbing ${on ? "text-accent-ink" : "text-accent ring-1 ring-accent/30 ring-inset"}`}
              style={{
                left: pct(f.t, D),
                width: `calc(${pct(f.t + len, D)} - ${pct(f.t, D)})`,
                // the ramps fade so the block reads as lean in, hold, ease back
                background: on ? `linear-gradient(90deg, color-mix(in srgb, var(--color-accent) 45%, transparent), var(--color-accent) ${ramp}, var(--color-accent) calc(100% - ${ramp}), color-mix(in srgb, var(--color-accent) 45%, transparent))` : `linear-gradient(90deg, transparent, color-mix(in srgb, var(--color-accent) 22%, transparent) ${ramp}, color-mix(in srgb, var(--color-accent) 22%, transparent) calc(100% - ${ramp}), transparent)`,
              }}
              title="Drag to move, drag the right edge to hold longer"
            >
              <span className="pointer-events-none truncate px-1">{f.zoom.toFixed(1)}×</span>
              <button type="button" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => (e.stopPropagation(), setAnim((an) => ({ focus: an.focus.filter((x) => x.id !== f.id) })))} aria-label="Remove this zoom" className="absolute top-1/2 left-1 hidden h-4 w-4 -translate-y-1/2 items-center justify-center rounded-full bg-ink/70 text-canvas group-hover:flex">
                <X className="h-2.5 w-2.5" />
              </button>
              <span onPointerDown={(e) => moveFocus(e, f, true)} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
            </div>
          );
        })}
      </Lane>

      {things.map((th) => {
        const en = a.enter[th.id];
        const act = th.text ? undefined : a.act[th.id];
        const live = en && en.kind !== "none";
        return (
          <Lane key={th.id} icon={th.text ? <Type className="h-3.5 w-3.5" /> : <Smartphone className="h-3.5 w-3.5" />} label={th.label} onPointerDown={scrub}>
            {act && act !== "none" && (
              <span className="pointer-events-none absolute inset-y-1 right-1 left-1 flex items-center justify-end overflow-hidden rounded-[5px] px-2 text-[0.64rem] font-medium text-mute">
                <svg className="absolute inset-0 h-full w-full text-faint/60" preserveAspectRatio="none" viewBox="0 0 100 10" aria-hidden>
                  <path d={wave(act === "turntable" ? 1 : 2)} fill="none" stroke="currentColor" strokeWidth="0.6" vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="relative rounded bg-sunken/90 px-1">{ACT_LABEL[act]}</span>
              </span>
            )}
            {live && (
              <>
                <div onPointerDown={(e) => moveEntrance(e, th.id, en, false)} className="absolute inset-y-0.5 z-10 flex cursor-grab items-center overflow-hidden rounded-[6px] bg-accent/20 px-1.5 text-[0.64rem] font-semibold whitespace-nowrap text-accent ring-1 ring-accent/30 ring-inset hover:bg-accent/30 active:cursor-grabbing" style={{ left: pct(en.delay, D), width: `calc(${pct(en.delay + en.duration, D)} - ${pct(en.delay, D)})`, minWidth: 10 }} title="Drag to move, drag the right edge to change how long it takes">
                  <span className="pointer-events-none truncate">{ENTER_LABEL[en.kind]}</span>
                  <span onPointerDown={(e) => moveEntrance(e, th.id, en, true)} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" />
                </div>
                {en.out && <div className="pointer-events-none absolute inset-y-0.5 z-10 rounded-[6px] border border-dashed border-accent/60" style={{ left: pct(D - en.delay - en.duration, D), width: `calc(${pct(D - en.delay, D)} - ${pct(D - en.delay - en.duration, D)})`, minWidth: 10 }} title="Leaves the way it came" />}
              </>
            )}
          </Lane>
        );
      })}
    </>
  );
}

function ShowLane({ plan, D, onSeek }: { plan: ReturnType<typeof showPlan>; D: number; onSeek(t: number): void }) {
  return (
    <div className="relative h-9">
      <span className="absolute top-1/2 right-full mr-2 flex w-[5rem] -translate-y-1/2 items-center gap-1.5 text-[0.68rem] font-medium text-mute">
        <Film className="h-3.5 w-3.5 shrink-0 text-faint" />
        Slides
      </span>
      {plan.spans.map((sp, i) => {
        const prev = plan.spans[i - 1];
        const a = sp.start + (prev ? prev.overlap / 2 : 0);
        const b = sp.end - sp.overlap / 2;
        return (
          <button key={sp.slide.id} type="button" onClick={() => onSeek(a + 0.01)} className="press absolute inset-y-0 flex items-center gap-1.5 overflow-hidden rounded-md bg-sunken px-1 text-left ring-1 ring-line ring-inset hover:ring-faint" style={{ left: `calc(${pct(a, D)} + 1px)`, width: `calc(${pct(b, D)} - ${pct(a, D)} - 2px)` }}>
            <span className="block h-7 shrink-0 overflow-hidden rounded-[4px]" style={{ width: Math.round((28 * sp.slide.w) / sp.slide.h) }}>
              <Thumb slide={sp.slide} height={28} />
            </span>
            <span className="tabular truncate text-[0.66rem] font-medium text-ink-2">
              {i + 1} <span className="text-faint">{sp.slide.anim.duration} s</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** a sine across the lane, `n` cycles long, for loops that run the whole clip */
function wave(n: number) {
  let d = "M0 5";
  for (let x = 0; x <= 100; x += 2) d += ` L${x} ${5 - 3.2 * Math.sin((x / 100) * n * Math.PI * 2)}`;
  return d;
}

/** keeps calling `move` while the pointer that started on `e` is down */
function follow(e: ReactPointerEvent, move: (ev: PointerEvent) => void) {
  const el = e.currentTarget as HTMLElement;
  el.setPointerCapture(e.pointerId);
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}
