// everything that moves: framing, whole recipes, camera moves, zoom moments, device loops, entrances and the hand-off to the video editor
import {
  ArrowRightLeft,
  ArrowUpFromLine,
  Blend,
  Droplet,
  Film,
  Hand,
  LogIn,
  LogOut,
  MoveHorizontal,
  Orbit,
  Pause,
  Plus,
  Repeat,
  RotateCcw,
  RotateCw,
  Route,
  Scissors,
  Sparkles,
  Trash2,
  Waves,
  X,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import { FOCUS_EASE } from "@/engine/mockup/anim";
import { modelDef } from "@/engine/mockup/device3d";
import { RECIPES, recipe, tourOf, type RecipeId } from "@/engine/mockup/recipes";
import type { ActKind, Anim, CameraMove, EntranceKind, Focus, Slide, TransitionKind } from "@/engine/mockup/types";
import { CAMERA_REST } from "@/engine/mockup/types";
import { useMockup } from "@/state/mockupStudio";
import Select from "../ui/Select";
import Toggle from "../ui/Toggle";
import { Adjust, Grid, Group, Knob, Tile, degs } from "./kit";
import { useSlide } from "./LeftPanels";
import { SPRING } from "./motion";
import { deviceSlide } from "./previews";
import { LiveThumb, Thumb } from "./Thumb";
import { deviceName } from "./Timeline";

const MOVES: { id: CameraMove; label: string; icon: LucideIcon }[] = [
  { id: "none", label: "Still", icon: Pause },
  { id: "intro", label: "Intro", icon: LogIn },
  { id: "rise", label: "Rise", icon: ArrowUpFromLine },
  { id: "orbit", label: "Orbit", icon: Orbit },
  { id: "swing", label: "Swing", icon: Repeat },
  { id: "float", label: "Float", icon: Waves },
  { id: "push", label: "Push in", icon: ZoomIn },
  { id: "kenburns", label: "Ken Burns", icon: Sparkles },
  { id: "pan", label: "Pan", icon: MoveHorizontal },
  { id: "spin", label: "Spin", icon: RotateCw },
  { id: "outro", label: "Outro", icon: LogOut },
];

const ACTS: { id: ActKind; label: string }[] = [
  { id: "none", label: "Still" },
  { id: "reveal", label: "Turn to face" },
  { id: "sway", label: "Sway" },
  { id: "turntable", label: "Turntable" },
  { id: "hover", label: "Hover" },
  { id: "wobble", label: "Wobble" },
  { id: "breathe", label: "Breathe" },
];

const ENTRANCES: { id: EntranceKind; label: string }[] = [
  { id: "none", label: "None" },
  { id: "fade", label: "Fade" },
  { id: "rise", label: "Rise" },
  { id: "drop", label: "Drop" },
  { id: "scale", label: "Pop" },
  { id: "slideLeft", label: "From right" },
  { id: "slideRight", label: "From left" },
  { id: "flip", label: "Flip" },
  { id: "spin", label: "Spin" },
  { id: "blur", label: "Focus" },
  { id: "typewriter", label: "Type" },
];

const TRANSITIONS: { id: TransitionKind; label: string; icon: LucideIcon }[] = [
  { id: "cut", label: "Cut", icon: Scissors },
  { id: "fade", label: "Fade", icon: Blend },
  { id: "push", label: "Push", icon: ArrowRightLeft },
  { id: "zoom", label: "Zoom", icon: ZoomIn },
  { id: "rise", label: "Rise", icon: ArrowUpFromLine },
  { id: "blur", label: "Blur", icon: Droplet },
];

function useAnim() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const set = (p: Partial<Anim> | ((a: Anim) => Partial<Anim>), key?: string) => setSlide((s) => ({ anim: { ...s.anim, ...(typeof p === "function" ? p(s.anim) : p) } }), key);
  return { slide, anim: slide.anim, set };
}

/** a tile keeps the slide's own shape inside a box that never gets too tall or too wide */
function Fitted({ slide, children }: { slide: Slide; children: ReactNode }) {
  const a = slide.w / slide.h;
  const box = Math.max(0.8, Math.min(1.78, a));
  const size = a < box ? { height: "100%", width: `${(a / box) * 100}%` } : { width: "100%", height: `${(box / a) * 100}%` };
  return (
    <span className="absolute inset-0 flex items-center justify-center">
      <span className="block" style={size}>
        {children}
      </span>
    </span>
  );
}
const boxAspect = (s: Slide) => `${Math.max(0.8, Math.min(1.78, s.w / s.h))}`;

/** the flat scene with a box over it that can be dragged to a new spot; the box is what the camera will see */
function SpotBox({ slide, x, y, zoom, rz = 0, height = 140, label, onMove }: { slide: Slide; x: number; y: number; zoom: number; rz?: number; height?: number; label: string; onMove(x: number, y: number): void }) {
  const frame = useRef<HTMLDivElement>(null);
  const flat = { ...slide, camera: { ...CAMERA_REST } };
  const grab = (e: React.PointerEvent) => {
    const el = frame.current;
    if (!el) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const at = (ev: { clientX: number; clientY: number }) => onMove(Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)));
    at(e);
    const move = (ev: PointerEvent) => at(ev);
    const up = () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  return (
    <div ref={frame} onPointerDown={grab} className="relative mx-auto max-w-full cursor-move touch-none overflow-hidden rounded-xl ring-1 ring-line select-none" style={{ aspectRatio: `${slide.w}/${slide.h}`, maxHeight: height * 1.6 }} role="application" aria-label={label}>
      <Thumb slide={flat} height={height} />
      <span
        className="pointer-events-none absolute rounded-md border-2 border-accent shadow-[0_0_0_999px_rgb(0_0_0/0.35)] transition-[width,height] duration-150"
        style={{ width: `${100 / zoom}%`, height: `${100 / zoom}%`, left: `${x * 100}%`, top: `${y * 100}%`, transform: `translate(-50%,-50%) rotate(${-rz}deg)` }}
      />
      <Hand className="pointer-events-none absolute right-2 bottom-2 h-4 w-4 text-white/80" />
    </div>
  );
}

/** pointing at a tile plays it; leaving stops it, so only one preview runs at a time */
function useHot() {
  const [hot, setHot] = useState<string | null>(null);
  const bind = (id: string) => ({
    onPointerEnter: () => setHot(id),
    onPointerLeave: () => setHot((h) => (h === id ? null : h)),
    onFocus: () => setHot(id),
    onBlur: () => setHot((h) => (h === id ? null : h)),
  });
  return { hot, bind };
}

export function MotionTab({ onVideo, sending }: { onVideo(): void; sending: number | null }) {
  const { slide, anim, set } = useAnim();
  const slides = useMockup((s) => s.slides);
  const setPlaying = useMockup((s) => s.setPlaying);
  const show = useMockup((s) => s.show);
  const setShow = useMockup((s) => s.setShow);
  const isLast = slides[slides.length - 1]?.id === slide.id;

  return (
    <div className="pb-3">
      <Recipes />
      <Framing />
      <Moves />
      <ZoomMoments />
      <Actions />
      <Entrances />

      <Group title="Clip">
        <Knob label="Length" min={1} max={30} step={0.5} value={anim.duration} onChange={(v) => set({ duration: v }, "ad")} format={(v) => `${v} s`} reset={6} />
        <div className="flex items-center gap-2 py-1">
          <span className="flex-1 text-[0.76rem] text-ink-2">Smooth 60 fps</span>
          <Toggle label="60 frames per second" checked={anim.fps === 60} onChange={(v) => set({ fps: v ? 60 : 30 })} />
        </div>
        <div className="flex items-center gap-2 py-1">
          <span className="flex-1 text-[0.76rem] text-ink-2">Scroll long screenshots</span>
          <Toggle label="Scroll long screenshots" checked={anim.scroll} onChange={(v) => set({ scroll: v })} />
        </div>
      </Group>

      {slides.length > 1 && (
        <Group title="Into the next slide">
          <div role="radiogroup" aria-label="Transition into the next slide" className={`grid grid-cols-6 gap-1 ${isLast ? "opacity-45" : ""}`}>
            {TRANSITIONS.map((tr) => {
              const on = anim.transition === tr.id;
              return (
                <button key={tr.id} type="button" role="radio" aria-checked={on} disabled={isLast} onClick={() => (set({ transition: tr.id }), setShow(true), setPlaying(true))} className={`press relative flex flex-col items-center gap-1 rounded-[10px] py-2 text-[0.64rem] font-medium transition-colors ${on ? "text-accent" : "bg-sunken text-mute hover:text-ink"}`}>
                  {on && <m.span layoutId="mockup-transition" transition={SPRING} className="absolute inset-0 rounded-[10px] bg-accent-soft ring-1 ring-accent" />}
                  <tr.icon className="relative h-4 w-4" strokeWidth={1.8} />
                  <span className="relative">{tr.label}</span>
                </button>
              );
            })}
          </div>
          <p className="pt-2 text-[0.7rem] leading-snug text-faint">{isLast ? "This is the last slide, so the video ends here." : "Plays when every slide is saved as one video."}</p>
          <div className="flex items-center gap-2 pt-1.5 pb-1">
            <span className="flex-1 text-[0.76rem] text-ink-2">Preview all {slides.length} slides in a row</span>
            <Toggle label="Preview all slides in a row" checked={show} onChange={(v) => (setShow(v), v && setPlaying(true))} />
          </div>
        </Group>
      )}

      <CameraPath />

      <section className="mx-4 mt-4 overflow-hidden rounded-2xl bg-sunken p-3.5">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] bg-surface text-accent ring-1 ring-line">
            <Film className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-[0.8rem] font-semibold text-ink">Finish in the video editor</h3>
            <p className="pt-0.5 text-[0.72rem] leading-snug text-mute">Add music, captions, cuts and more. {show && slides.length > 1 ? `All ${slides.length} slides go over as one video.` : "This slide goes over as a video."}</p>
          </div>
        </div>
        <button type="button" onClick={onVideo} disabled={sending !== null} className="press relative mt-3 flex h-9 w-full items-center justify-center gap-2 overflow-hidden rounded-[11px] bg-ink text-[0.8rem] font-semibold text-canvas transition-opacity hover:opacity-90 disabled:cursor-progress">
          {sending !== null && <m.span className="absolute inset-y-0 left-0 bg-white/20" animate={{ width: `${sending * 100}%` }} transition={SPRING} />}
          <span className="tabular relative">{sending !== null ? `Making the video ${Math.round(sending * 100)}%` : "Open in the video editor"}</span>
        </button>
      </section>
    </div>
  );
}

function Recipes() {
  const { slide, set } = useAnim();
  const setPlaying = useMockup((s) => s.setPlaying);
  const setTime = useMockup((s) => s.setTime);
  const { hot, bind } = useHot();
  // the studio redraws this panel while a clip plays; the tour mints new ids, so its preview is built once per slide or it restarts on every redraw
  const previews = useMemo(() => Object.fromEntries(RECIPES.map((r) => [r.id, { ...slide, anim: { ...slide.anim, ...recipe(slide, r.id) } } as Slide])), [slide]);
  const empty = !slide.items.some((i) => !i.hidden) && !slide.texts.length;
  if (empty) return null;
  const apply = (id: RecipeId) => {
    set(recipe(slide, id));
    setTime(0);
    setPlaying(true);
  };
  return (
    <Group title="Recipes">
      <Grid cols={2}>
        {RECIPES.map((r) => {
          const preview = previews[r.id]!;
          return (
            <div key={r.id} {...bind(r.id)} className="min-w-0">
              <Tile aspect={boxAspect(slide)} onClick={() => apply(r.id)} label={r.label} title={r.blurb} className="w-full">
                <Fitted slide={slide}>
                  <LiveThumb slide={preview} height={92} play={hot === r.id} at={r.id === "tour" ? 0.18 : 0.55} />
                </Fitted>
              </Tile>
            </div>
          );
        })}
      </Grid>
      <p className="pt-2 text-[0.7rem] leading-snug text-faint">Point at one to watch it on your slide. Each sets the whole motion, which you can then change below.</p>
    </Group>
  );
}

/** what the camera sees; still images use it as a crop, clips start every move from it */
function Framing() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const cam = slide.camera;
  const set = (p: Partial<typeof cam>, key: string) => setSlide((s) => ({ camera: { ...s.camera, ...p } }), key);
  return (
    <Group title="Framing" aside={<button type="button" onClick={() => setSlide({ camera: { ...CAMERA_REST } })} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-mute hover:bg-sunken hover:text-ink"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>}>
      <SpotBox slide={slide} x={cam.x} y={cam.y} zoom={cam.zoom} rz={cam.rz} label="Drag to move what the camera looks at" onMove={(x, y) => set({ x, y }, "cxy")} />
      <Knob label="Zoom" min={0.4} max={4} value={cam.zoom} onChange={(v) => set({ zoom: v }, "cz")} format={(v) => `${v.toFixed(2)}×`} reset={1} />
      <Knob label="Roll" min={-45} max={45} step={0.5} value={cam.rz} onChange={(v) => set({ rz: v }, "crz")} format={degs} reset={0} />
      <p className="pt-1.5 text-[0.7rem] leading-snug text-faint">Drag the box to choose what the shot shows. Camera moves start from here.</p>
    </Group>
  );
}

function Moves() {
  const { slide, anim, set } = useAnim();
  const setPlaying = useMockup((s) => s.setPlaying);
  const { hot, bind } = useHot();
  const pick = (mv: CameraMove) => {
    set({ move: mv, keys: [] });
    if (mv !== "none") setPlaying(true);
  };
  return (
    <Group title="Camera move">
      <Grid cols={3}>
        {MOVES.map((mv) => {
          const on = anim.move === mv.id && anim.keys.length < 2;
          const preview: Slide = { ...slide, anim: { ...anim, move: mv.id, keys: [], focus: [], enter: {} } };
          return (
            <div key={mv.id} {...bind(mv.id)} className="min-w-0">
              <Tile aspect={boxAspect(slide)} on={on} onClick={() => pick(mv.id)} label={mv.label} className="w-full">
                <Fitted slide={slide}>
                  <LiveThumb slide={preview} height={64} play={hot === mv.id && mv.id !== "none"} at={0.3} />
                </Fitted>
                <mv.icon className="absolute top-1.5 left-1.5 h-3.5 w-3.5 text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.6)]" strokeWidth={2} />
              </Tile>
            </div>
          );
        })}
      </Grid>
    </Group>
  );
}

function ZoomMoments() {
  const { slide, anim, set } = useAnim();
  const time = useMockup((s) => s.time);
  const setTime = useMockup((s) => s.setTime);
  const setPlaying = useMockup((s) => s.setPlaying);
  const selected = useMockup((s) => s.selected);
  const cue = useMockup((s) => s.cue);
  const setCue = useMockup((s) => s.setCue);
  const D = anim.duration;
  const room = D - FOCUS_EASE * 2 - 0.2;

  const add = () => {
    const it = slide.items.find((i) => i.id === selected) ?? slide.items.find((i) => !i.hidden);
    const f: Focus = { id: `f${Date.now().toString(36)}`, t: Math.max(0, Math.min(time, room - 1)), hold: 1.2, x: it?.x ?? 0.5, y: it?.y ?? 0.5, zoom: it ? Math.max(1.4, Math.min(2.6, 0.6 / it.size)) : 1.8 };
    set({ focus: [...anim.focus, f] });
    setCue(f.id);
    setTime(f.t + FOCUS_EASE + f.hold / 2);
  };
  const tour = () => {
    const t = tourOf(slide);
    set({ ...t, move: "none", keys: [] });
    setCue(null);
    setTime(0);
    setPlaying(true);
  };
  const edit = (id: string, p: Partial<Focus>, key?: string) => set((a) => ({ focus: a.focus.map((f) => (f.id === id ? { ...f, ...p } : f)) }), key && `${key}-${id}`);
  const list = [...anim.focus].sort((a, b) => a.t - b.t);

  return (
    <Group
      title="Zoom moments"
      aside={
        <button type="button" onClick={tour} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-accent hover:bg-accent-soft" title="One zoom on each device and headline, in turn">
          <Route className="h-3.5 w-3.5" /> Tour
        </button>
      }
    >
      <div className="flex flex-col gap-1.5">
        <AnimatePresence initial={false}>
          {list.map((f, n) => {
            const open = cue === f.id;
            return (
              <m.div key={f.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} transition={SPRING} className={`overflow-hidden rounded-xl ${open ? "bg-sunken ring-1 ring-line" : "bg-sunken/60"}`}>
                <div className="flex items-center gap-2 p-1.5 pl-2.5">
                  <button type="button" onClick={() => (setCue(open ? null : f.id), setPlaying(false), setTime(f.t + FOCUS_EASE + f.hold / 2))} aria-expanded={open} className="press flex min-w-0 flex-1 items-center gap-2 text-left">
                    <span className="tabular flex h-5 min-w-5 items-center justify-center rounded-md bg-accent px-1 text-[0.64rem] font-bold text-accent-ink">{n + 1}</span>
                    <span className="tabular truncate text-[0.76rem] font-medium text-ink-2">
                      {f.zoom.toFixed(1)}× at {f.t.toFixed(1)} s<span className="text-faint">, holds {f.hold.toFixed(1)} s</span>
                    </span>
                  </button>
                  <button type="button" onClick={() => set((a) => ({ focus: a.focus.filter((x) => x.id !== f.id) }))} aria-label={`Remove zoom ${n + 1}`} className="press flex h-7 w-7 items-center justify-center rounded-lg text-faint hover:bg-surface hover:text-bad">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <AnimatePresence initial={false}>
                  {open && (
                    <m.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="overflow-hidden px-2.5 pb-2">
                      <SpotBox slide={slide} x={f.x} y={f.y} zoom={f.zoom} height={120} label="Drag to choose where this zoom looks" onMove={(x, y) => edit(f.id, { x, y }, "fxy")} />
                      <Knob label="Zoom" min={1.1} max={5} value={f.zoom} onChange={(v) => edit(f.id, { zoom: v }, "fz")} format={(v) => `${v.toFixed(1)}×`} reset={2} />
                      <Knob label="Starts at" min={0} max={Math.max(0.1, room)} step={0.05} value={f.t} onChange={(v) => (edit(f.id, { t: v }, "ft"), setTime(v + FOCUS_EASE))} format={(v) => `${v.toFixed(1)} s`} />
                      <Knob label="Holds" min={0} max={Math.max(0.1, D - f.t - FOCUS_EASE * 2)} step={0.05} value={f.hold} onChange={(v) => edit(f.id, { hold: v }, "fh")} format={(v) => `${v.toFixed(1)} s`} reset={1.2} />
                    </m.div>
                  )}
                </AnimatePresence>
              </m.div>
            );
          })}
        </AnimatePresence>
        <button type="button" onClick={add} disabled={room < 1} className="press flex h-9 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[0.76rem] font-medium text-ink-2 hover:border-faint hover:text-ink disabled:opacity-40">
          <Plus className="h-3.5 w-3.5" /> Zoom in at {Math.min(time, Math.max(0, room - 1)).toFixed(1)} s
        </button>
      </div>
      <p className="pt-2 text-[0.7rem] leading-snug text-faint">The camera leans in, holds, and eases back. Double-click the camera lane of the timeline to add one there.</p>
    </Group>
  );
}

function Actions() {
  const { slide, anim, set } = useAnim();
  const selected = useMockup((s) => s.selected);
  const select = useMockup((s) => s.select);
  const setPlaying = useMockup((s) => s.setPlaying);
  const { hot, bind } = useHot();
  const devices = slide.items.filter((i) => !i.hidden);
  const item = devices.find((i) => i.id === selected) ?? devices[0];
  if (!item) return null;
  const current = anim.act[item.id] ?? "none";
  const card = deviceSlide(slide, item, { shadow: "none" }, { ratio: 1 });
  const cardId = card.items[0]?.id ?? item.id;
  const pick = (kind: ActKind) => {
    set((a) => ({ act: { ...a.act, [item.id]: kind } }));
    if (kind !== "none") setPlaying(true);
  };
  const others = devices.filter((d) => d.id !== item.id);
  const shared = others.every((d) => (anim.act[d.id] ?? "none") === current);
  return (
    <Group title="Device loop">
      {devices.length > 1 && (
        <div className="scrollbar-none -mx-1 mb-2 flex gap-1 overflow-x-auto px-1">
          {devices.map((d) => (
            <button key={d.id} type="button" onClick={() => select(d.id)} aria-pressed={d.id === item.id} className={`press relative h-7 shrink-0 rounded-lg px-2.5 text-[0.72rem] font-medium transition-colors ${d.id === item.id ? "text-accent" : "bg-sunken text-mute hover:text-ink"}`}>
              {d.id === item.id && <m.span layoutId="mockup-act-device" transition={SPRING} className="absolute inset-0 rounded-lg bg-accent-soft ring-1 ring-accent" />}
              <span className="relative">{deviceName(slide, d.id)}</span>
            </button>
          ))}
        </div>
      )}
      <Grid cols={4}>
        {ACTS.map((a) => {
          const preview: Slide = { ...card, anim: { ...card.anim, duration: a.id === "reveal" ? 3 : 4, move: "none", keys: [], focus: [], enter: {}, act: { [cardId]: a.id } } };
          return (
            <div key={a.id} {...bind(a.id)} className="min-w-0">
              <Tile aspect="1/1" on={current === a.id} onClick={() => pick(a.id)} label={a.label} className="w-full">
                <LiveThumb slide={preview} height={60} play={hot === a.id && a.id !== "none"} at={a.id === "reveal" ? 0.08 : 0.2} />
              </Tile>
            </div>
          );
        })}
      </Grid>
      {!modelDef(item.device) && current === "turntable" && <p className="pt-2 text-[0.7rem] leading-snug text-faint">A flat frame cannot spin round, so it sways instead. Pick a 3D device to spin it.</p>}
      {others.length > 0 && (
        <button type="button" disabled={shared} onClick={() => set((a) => ({ act: { ...a.act, ...Object.fromEntries(others.map((d) => [d.id, current])) } }))} className="press mt-2 flex h-8 w-full items-center justify-center rounded-lg bg-sunken text-[0.72rem] font-medium text-ink-2 hover:text-ink disabled:text-faint">
          {shared ? `All ${devices.length} devices do this` : `Use on all ${devices.length} devices`}
        </button>
      )}
    </Group>
  );
}

function Entrances() {
  const { slide, anim, set } = useAnim();
  const setPlaying = useMockup((s) => s.setPlaying);
  const things = [...slide.items.map((i) => ({ id: i.id, label: deviceName(slide, i.id), text: false })), ...slide.texts.map((t) => ({ id: t.id, label: t.text.split("\n")[0]!.slice(0, 22) || "Text", text: true }))];
  if (!things.length) return null;
  const all = () => {
    set({ enter: Object.fromEntries(things.map((th, i) => [th.id, { kind: th.text ? "rise" : "scale", delay: 0.15 + i * 0.18, duration: 0.9, out: anim.enter[th.id]?.out }])) });
    setPlaying(true);
  };
  return (
    <Group title="Entrances" aside={<button type="button" onClick={all} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-accent hover:bg-accent-soft"><Sparkles className="h-3.5 w-3.5" /> Animate all</button>}>
      <div className="flex flex-col gap-1.5">
        {things.map((th) => {
          const e = anim.enter[th.id] ?? { kind: "none" as EntranceKind, delay: 0, duration: 0.8 };
          const setE = (p: Partial<typeof e>, key?: string) => set((a) => ({ enter: { ...a.enter, [th.id]: { ...e, ...p } } }), key && `${key}-${th.id}`);
          return (
            <div key={th.id} className="rounded-xl bg-sunken/60 p-2">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[0.76rem] font-medium text-ink-2">{th.label}</span>
                <Select value={e.kind} onChange={(ev) => setE({ kind: ev.target.value as EntranceKind })} aria-label={`${th.label} entrance`} className="w-28">
                  {ENTRANCES.filter((x) => th.text || x.id !== "typewriter").map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </Select>
              </div>
              {e.kind !== "none" && (
                <>
                  <Knob label="Starts at" min={0} max={Math.max(0.5, anim.duration - 0.2)} step={0.05} value={e.delay} onChange={(v) => setE({ delay: v }, "ed")} format={(v) => `${v.toFixed(1)} s`} reset={0} />
                  <Knob label="Lasts" min={0.1} max={4} step={0.05} value={e.duration} onChange={(v) => setE({ duration: v }, "edu")} format={(v) => `${v.toFixed(1)} s`} reset={0.8} />
                  <div className="flex items-center gap-2 px-1 pt-0.5">
                    <span className="flex-1 text-[0.74rem] text-ink-2">Leaves the same way at the end</span>
                    <Toggle label={`${th.label} leaves at the end`} checked={Boolean(e.out)} onChange={(v) => setE({ out: v })} />
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    </Group>
  );
}

function CameraPath() {
  const { slide, anim, set } = useAnim();
  const time = useMockup((s) => s.time);
  const addKey = () => {
    const keys = anim.keys.length ? anim.keys : [{ ...slide.camera, t: 0, ease: "inOut" as const }];
    set({ keys: [...keys.filter((k) => Math.abs(k.t - time) > 0.05), { ...slide.camera, t: time, ease: "inOut" as const }].sort((a, b) => a.t - b.t) });
  };
  return (
    <Adjust label="Your own camera path">
      <p className="pb-2 text-[0.7rem] leading-snug text-faint">Frame the shot above, move the playhead, add a key. Keys replace the camera move.</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" onClick={addKey} className="press flex h-7 items-center gap-1 rounded-lg bg-sunken px-2.5 text-[0.72rem] font-medium text-ink-2 hover:text-ink">
          <Plus className="h-3 w-3" /> Key at {time.toFixed(1)} s
        </button>
        {anim.keys.map((k, i) => (
          <span key={i} className="tabular flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[0.72rem] font-medium text-accent">
            {k.t.toFixed(1)} s
            <button type="button" onClick={() => set({ keys: anim.keys.filter((_, j) => j !== i) })} aria-label={`Remove key at ${k.t.toFixed(1)} s`} className="hover:text-bad">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
    </Adjust>
  );
}
