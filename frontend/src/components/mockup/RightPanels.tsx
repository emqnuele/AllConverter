import {
  ArrowUpFromLine,
  BookmarkPlus,
  CopyCheck,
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
  Sparkles,
  Waves,
  X,
  ZoomIn,
  type LucideIcon,
} from "lucide-react";
import { useRef } from "react";
import { LAYOUTS, applyLayout, type Layout } from "@/engine/mockup/defaults";
import { modelDef } from "@/engine/mockup/device3d";
import { frameDef } from "@/engine/mockup/frames";
import type { CameraMove, EntranceKind, Item } from "@/engine/mockup/types";
import { CAMERA_REST } from "@/engine/mockup/types";
import { useMockup } from "@/state/mockupStudio";
import Select from "../ui/Select";
import Toggle from "../ui/Toggle";
import { Adjust, Grid, Group, Knob, Pad, Tile, degs, pct } from "./kit";
import { useSelected, useSlide } from "./LeftPanels";
import { tweenItems } from "./motion";
import { angleRange, canTurnFully, deviceSlide, posesFor, samePose, useSavedAngles, wrap } from "./previews";
import { Thumb } from "./Thumb";

// ---------- angle ----------

export function AngleTab() {
  const { slide, item } = useSelected();
  const setItem = useMockup((s) => s.setItem);
  const select = useMockup((s) => s.select);
  const { list: saved, save: keep, forget } = useSavedAngles();

  if (!item)
    return (
      <Group title="Angle">
        <p className="pb-2 text-[0.78rem] text-mute">Pick a device to turn it.</p>
        <Grid cols={3}>
          {slide.items.map((it, n) => (
            <Tile key={it.id} onClick={() => select(it.id)} aspect="1/1" label={modelDef(it.device)?.label ?? frameDef(it.device)?.label ?? `Device ${n + 1}`}>
              <Thumb slide={deviceSlide(slide, it, { shadow: "none" }, { ratio: 1 })} height={80} />
            </Tile>
          ))}
        </Grid>
      </Group>
    );

  const set = (p: Partial<Item>, key?: string) => setItem(item.id, p, key);
  const k = (n: string) => `${n}-${item.id}`;
  const full = canTurnFully(item.device);
  const range = angleRange(item.device);
  const poses = posesFor(item.device);
  const ry = full ? wrap(item.ry) : item.ry;
  const card = (p: Pick<Item, "rx" | "ry" | "rotate">) => deviceSlide(slide, item, { ...p, shadow: item.shadow === "none" ? "none" : "hug", landscape: item.landscape }, { ratio: 1, size: 0.74 });

  const save = () => keep({ rx: item.rx, ry, rotate: item.rotate });
  const turnTo = (p: Pick<Item, "rx" | "ry" | "rotate">) => tweenItems([{ id: item.id, to: { rx: p.rx, ry: full ? p.ry : Math.max(-range.ry, Math.min(range.ry, p.ry)), rotate: p.rotate } }]);
  const pose = { rx: item.rx, ry, rotate: item.rotate };
  const others = slide.items.filter((o) => !o.hidden && o.id !== item.id);
  // a flat frame cannot follow a 3d model past its own limit, so each device is clamped to what it can do
  const fit = (o: Item) => {
    const r = angleRange(o.device);
    const c = (v: number, m: number) => Math.max(-m, Math.min(m, v));
    return { rx: c(pose.rx, r.rx), ry: canTurnFully(o.device) ? pose.ry : c(pose.ry, r.ry), rotate: pose.rotate };
  };
  const shareAngle = () => tweenItems(others.map((o) => ({ id: o.id, to: fit(o) })));
  const shared = others.every((o) => samePose(o, fit(o)));

  return (
    <div className="pb-3">
      <Group title="Turn it" aside={<button type="button" onClick={() => turnTo({ rx: 0, ry: 0, rotate: 0 })} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-mute hover:bg-sunken hover:text-ink" title="Face the camera again"><RotateCcw className="h-3.5 w-3.5" /> Straighten</button>}>
        <Pad
          label="Turn and tilt"
          x={ry / range.ry}
          y={item.rx / range.rx}
          hint={`turn ${Math.round(ry)}°, tilt ${Math.round(item.rx)}°`}
          onChange={(x, y) => set({ ry: Math.round(x * range.ry * 2) / 2, rx: Math.round(y * range.rx * 2) / 2 }, k("pad"))}
          onReset={() => set({ rx: 0, ry: 0 })}
        />
        <p className="pt-1.5 text-[0.7rem] leading-snug text-faint">Put the dot where the camera should stand. Or grab the round handle under the device on the canvas and drag.</p>
        {others.length > 0 && (
          <button type="button" onClick={shareAngle} disabled={shared} className="press mt-2.5 flex h-9 w-full items-center justify-center gap-2 rounded-[10px] bg-sunken text-[0.76rem] font-medium text-ink-2 hover:text-ink disabled:opacity-50">
            <CopyCheck className="h-4 w-4" />
            {shared ? `All ${others.length + 1} devices share this angle` : `Use this angle on all ${others.length + 1} devices`}
          </button>
        )}
        <Knob label="Roll" min={-180} max={180} step={0.5} value={item.rotate} onChange={(v) => set({ rotate: v }, k("rot"))} format={degs} reset={0} />
        <Knob label="Size" min={0.1} max={2.5} step={0.005} value={item.size} onChange={(v) => set({ size: v }, k("size"))} format={pct} />
      </Group>

      <Group title="Angles">
        <Grid cols={3}>
          {poses.map((p) => (
            <Tile key={p.id} aspect="1/1" on={samePose(item, p)} onClick={() => turnTo(p)} label={p.label}>
              <Thumb slide={card(p)} height={84} />
            </Tile>
          ))}
        </Grid>
        {!full && <p className="pt-2 text-[0.7rem] leading-snug text-faint">Flat screens turn up to 75°. Pick a 3D device to see it from the side or the back.</p>}
      </Group>

      <Group
        title="Your angles"
        aside={
          <button type="button" onClick={save} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-accent hover:bg-accent-soft" title="Keep this angle to use again">
            <BookmarkPlus className="h-3.5 w-3.5" /> Save this angle
          </button>
        }
      >
        {saved.length ? (
          <Grid cols={3}>
            {saved.map((p) => (
              <div key={p.id} className="group/s relative">
                <Tile aspect="1/1" on={samePose(item, p)} onClick={() => turnTo(p)} label={p.label}>
                  <Thumb slide={card(p)} height={84} />
                </Tile>
                <button type="button" onClick={() => forget(p.id)} aria-label={`Forget ${p.label}`} className="press absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas opacity-0 shadow transition-opacity group-hover/s:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100">
                  <X className="h-3 w-3" strokeWidth={2.5} />
                </button>
              </div>
            ))}
          </Grid>
        ) : (
          <p className="text-[0.74rem] leading-snug text-faint">Angles you save stay in this browser, ready for your next mockup.</p>
        )}
      </Group>

      <Adjust label="Exact values">
        <Knob label="Tilt" min={-range.rx} max={range.rx} step={0.5} value={item.rx} onChange={(v) => set({ rx: v }, k("rx"))} format={degs} reset={0} />
        <Knob label="Turn" min={-range.ry} max={range.ry} step={0.5} value={ry} onChange={(v) => set({ ry: v }, k("ry"))} format={degs} reset={0} />
        <Knob label="Across" min={-0.2} max={1.2} step={0.002} value={item.x} onChange={(v) => set({ x: v }, k("x"))} format={pct} reset={0.5} />
        <Knob label="Down" min={-0.2} max={1.2} step={0.002} value={item.y} onChange={(v) => set({ y: v }, k("y"))} format={pct} reset={0.5} />
      </Adjust>
    </div>
  );
}

// ---------- layout ----------

export function LayoutTab() {
  const slide = useSlide();
  // every device glides to its new spot rather than jumping there
  const arrange = (l: Layout) => {
    const next = applyLayout(slide.items, l);
    tweenItems(next.map(({ id, x, y, size }) => ({ id, to: { x, y, size } })), 640);
  };
  const addItem = useMockup((s) => s.addItem);
  const select = useMockup((s) => s.select);
  const visible = slide.items.filter((i) => !i.hidden);
  const n = visible.length;
  const quiet = { ...slide, texts: [] };
  const fits = LAYOUTS.filter((l) => n >= (l.min ?? 1));
  const later = LAYOUTS.filter((l) => n < (l.min ?? 1));
  const near = (a: number, b: number) => Math.abs(a - b) < 0.002;
  const isOn = (l: Layout) => {
    const next = applyLayout(slide.items, l);
    return slide.items.every((it, i) => near(it.x, next[i]!.x) && near(it.y, next[i]!.y) && near(it.size, next[i]!.size));
  };
  const addOne = () => {
    const keep = useMockup.getState().selected;
    addItem(visible[visible.length - 1]?.device ?? "screenshot");
    select(keep);
  };
  return (
    <Group title={n > 1 ? `Arrange ${n} devices` : "Arrange"}>
      <Grid cols={2}>
        {fits.map((l) => (
          <Tile key={l.id} aspect={`${slide.w}/${slide.h}`} on={isOn(l)} onClick={() => arrange(l)} label={l.label}>
            <Thumb slide={{ ...quiet, items: applyLayout(slide.items, l) }} height={86} />
          </Tile>
        ))}
      </Grid>
      <p className="pt-2.5 text-[0.7rem] leading-snug text-faint">Layouts only move and size the devices. Each keeps the angle you gave it in Angle.</p>
      {later.length > 0 && (
        <button type="button" onClick={addOne} className="press mt-3 flex w-full items-center gap-3 rounded-[12px] bg-sunken p-3 text-left text-ink-2 hover:text-ink">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-surface text-accent">
            <Plus className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[0.78rem] font-medium">Add a device</span>
            <span className="block text-[0.7rem] text-faint">Unlocks {later.map((l) => l.label).join(", ")}</span>
          </span>
        </button>
      )}
    </Group>
  );
}

// ---------- camera ----------

/** what the camera sees; still images use it as a crop, clips start every move from it */
function Framing() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const cam = slide.camera;
  const set = (p: Partial<typeof cam>, key: string) => setSlide((s) => ({ camera: { ...s.camera, ...p } }), key);
  const frame = useRef<HTMLDivElement>(null);
  const flat = { ...slide, camera: { ...CAMERA_REST } };

  // the box shows what the camera sees; dragging it moves the camera over the scene
  const grab = (e: React.PointerEvent) => {
    const el = frame.current;
    if (!el) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const at = (ev: { clientX: number; clientY: number }) => set({ x: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height)) }, "cxy");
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
    <Group title="Framing" aside={<button type="button" onClick={() => setSlide({ camera: { ...CAMERA_REST } })} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-mute hover:bg-sunken hover:text-ink"><RotateCcw className="h-3.5 w-3.5" /> Reset</button>}>
        <div ref={frame} onPointerDown={grab} className="relative w-full cursor-move touch-none overflow-hidden rounded-xl ring-1 ring-line select-none" style={{ aspectRatio: `${slide.w}/${slide.h}` }} role="application" aria-label="Drag to move what the camera looks at">
          <Thumb slide={flat} height={140} />
          <span
            className="pointer-events-none absolute rounded-md border-2 border-accent shadow-[0_0_0_999px_rgb(0_0_0/0.35)]"
            style={{ width: `${100 / cam.zoom}%`, height: `${100 / cam.zoom}%`, left: `${cam.x * 100}%`, top: `${cam.y * 100}%`, transform: `translate(-50%,-50%) rotate(${-cam.rz}deg)` }}
          />
          <Hand className="pointer-events-none absolute right-2 bottom-2 h-4 w-4 text-white/80" />
        </div>
        <Knob label="Zoom" min={0.4} max={4} value={cam.zoom} onChange={(v) => set({ zoom: v }, "cz")} format={(v) => `${v.toFixed(2)}×`} reset={1} />
        <Knob label="Roll" min={-45} max={45} step={0.5} value={cam.rz} onChange={(v) => set({ rz: v }, "crz")} format={degs} reset={0} />
        <p className="pt-1.5 text-[0.7rem] leading-snug text-faint">Drag the box to choose what the shot shows. Camera moves start from here.</p>
      </Group>
  );
}

// ---------- motion ----------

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

export function MotionTab() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const time = useMockup((s) => s.time);
  const setPlaying = useMockup((s) => s.setPlaying);
  const anim = slide.anim;
  const set = (p: Partial<typeof anim>, key?: string) => setSlide((s) => ({ anim: { ...s.anim, ...p } }), key);
  const things = [
    ...slide.items.map((i, n) => ({ id: i.id, label: `${modelDef(i.device)?.label ?? frameDef(i.device)?.label ?? "Device"}${slide.items.length > 1 ? ` ${n + 1}` : ""}`, text: false })),
    ...slide.texts.map((t) => ({ id: t.id, label: t.text.slice(0, 22) || "Text", text: true })),
  ];
  const addKey = () => {
    const keys = anim.keys.length ? anim.keys : [{ ...slide.camera, t: 0, ease: "inOut" as const }];
    set({ keys: [...keys.filter((k) => Math.abs(k.t - time) > 0.05), { ...slide.camera, t: time, ease: "inOut" as const }].sort((a, b) => a.t - b.t) });
  };
  const pick = (m: CameraMove) => {
    set({ move: m, keys: [] });
    if (m !== "none") setPlaying(true);
  };

  return (
    <div className="pb-3">
      <Framing />

      <Group title="Camera move">
        <Grid cols={3}>
          {MOVES.map((mv) => {
            const on = anim.move === mv.id && !anim.keys.length;
            return (
              <button key={mv.id} type="button" onClick={() => pick(mv.id)} aria-pressed={on} className={`press flex flex-col items-center gap-1 rounded-[10px] py-2.5 text-[0.68rem] font-medium transition-colors ${on ? "bg-accent-soft text-accent ring-1 ring-accent" : "bg-sunken text-mute hover:text-ink"}`}>
                <mv.icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
                {mv.label}
              </button>
            );
          })}
        </Grid>
      </Group>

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

      <Group title="Entrances" aside={<button type="button" onClick={() => (set({ enter: Object.fromEntries(things.map((th, i) => [th.id, { kind: th.text ? "rise" : "scale", delay: 0.15 + i * 0.18, duration: 0.9 }])) }), setPlaying(true))} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-accent hover:bg-accent-soft"><Sparkles className="h-3.5 w-3.5" /> Animate all</button>}>
        <div className="flex flex-col gap-1.5">
          {things.map((th) => {
            const e = anim.enter[th.id] ?? { kind: "none" as EntranceKind, delay: 0, duration: 0.8 };
            const setE = (p: Partial<typeof e>, key?: string) => set({ enter: { ...anim.enter, [th.id]: { ...e, ...p } } }, key && `${key}-${th.id}`);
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
                  </>
                )}
              </div>
            );
          })}
        </div>
      </Group>

      <Adjust label="Your own camera path">
        <p className="pb-2 text-[0.7rem] leading-snug text-faint">Frame the shot above, move the playhead, add a key. Keys replace the move above.</p>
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
    </div>
  );
}
