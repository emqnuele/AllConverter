// shapes are arranged on the canvas itself; this panel offers whole arrangements, quick additions and the finer settings of the one picked
import { ArrowDown, ArrowUp, Copy, Dices, MousePointerClick, Trash2 } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useMemo, useState } from "react";
import { newShape } from "@/engine/mockup/defaults";
import { SHAPE_PRESETS, presetShapes, shapeColors, type ShapePresetId } from "@/engine/mockup/shapes";
import type { Shape, ShapeFinish, ShapeKind, Slide } from "@/engine/mockup/types";
import { useMockup } from "@/state/mockupStudio";
import Toggle from "../ui/Toggle";
import { Grid, Group, IconSeg, Knob, Tile, degs, pct } from "./kit";
import { useSlide } from "./LeftPanels";
import { SPRING } from "./motion";
import { Thumb } from "./Thumb";

const KINDS: { id: ShapeKind; label: string }[] = [
  { id: "sphere", label: "Sphere" },
  { id: "torus", label: "Torus" },
  { id: "cube", label: "Cube" },
  { id: "pill", label: "Pill" },
  { id: "blob", label: "Blob" },
  { id: "cone", label: "Cone" },
  { id: "star", label: "Star" },
  { id: "ring", label: "Ring" },
  { id: "capsule", label: "Capsule" },
  { id: "wave", label: "Wave" },
];
const FINISHES: { id: ShapeFinish; label: string }[] = [
  { id: "gloss", label: "Gloss" },
  { id: "matte", label: "Clay" },
  { id: "glass", label: "Glass" },
  { id: "chrome", label: "Chrome" },
  { id: "pearl", label: "Pearl" },
];

const nameOf = (k: ShapeKind) => KINDS.find((x) => x.id === k)?.label ?? "Shape";

/** a small picture of one shape on its own */
function ShapeThumb({ slide, shape, height }: { slide: Slide; shape: Shape; height: number }) {
  const s: Slide = { ...slide, w: 120, h: 120, items: [], texts: [], light: { ...slide.light, kind: "none" }, watermark: { ...slide.watermark, on: false }, fx: { ...slide.fx, overlay: "none", shapes: [{ ...shape, id: `pv-${shape.id}`, x: 0.5, y: 0.5, size: 0.62, blur: 0, opacity: 1, float: false }] } };
  return <Thumb slide={s} height={height} />;
}

export function ShapesGroup() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const setShape = useMockup((s) => s.setShape);
  const selected = useMockup((s) => s.selected);
  const select = useMockup((s) => s.select);
  const duplicateSelected = useMockup((s) => s.duplicateSelected);
  const removeSelected = useMockup((s) => s.removeSelected);
  const shapes = slide.fx.shapes;
  const setShapes = (next: Shape[] | ((s: Shape[]) => Shape[])) => setSlide((s) => ({ fx: { ...s.fx, shapes: typeof next === "function" ? next(s.fx.shapes) : next } }));
  // which preset is on the slide and how many times it was shuffled, so pressing again gives a fresh take
  const [preset, setPreset] = useState<{ id: ShapePresetId; seed: number } | null>(null);
  const quiet = useMemo<Slide>(() => ({ ...slide, texts: [], watermark: { ...slide.watermark, on: false }, fx: { ...slide.fx, shapes: [] } }), [slide]);
  const previews = useMemo(() => Object.fromEntries(SHAPE_PRESETS.map((p) => [p.id, { ...quiet, fx: { ...quiet.fx, shapes: presetShapes(quiet, p.id) } }])), [quiet]);
  const colors = shapeColors(slide);
  const [c0, c1] = colors[0]!;
  // fixed ids keep these previews from redrawing every time the panel does
  const samples = useMemo(() => KINDS.map((k) => ({ ...newShape(k.id, [c0, c1]), id: `add-${k.id}` })), [c0, c1]);
  const sel = shapes.find((x) => x.id === selected);

  const apply = (id: ShapePresetId, seed = 0) => {
    setShapes(presetShapes(slide, id, seed));
    setPreset({ id, seed });
    select(null);
  };
  const add = (kind: ShapeKind) => {
    // a new shape lands beside the devices, not on top of them
    const n = shapes.length;
    const sh: Shape = { ...newShape(kind, colors[n % colors.length]!), x: n % 2 ? 0.8 : 0.2, y: 0.25 + ((n * 0.37) % 0.5), float: true, opacity: 1, finish: sel?.finish ?? shapes[shapes.length - 1]?.finish ?? "gloss" };
    setShapes((s) => [...s, sh]);
    select(sh.id);
  };

  return (
    <Group
      title="Shapes"
      aside={
        <>
          {preset && shapes.length > 0 && (
            <button type="button" onClick={() => apply(preset.id, preset.seed + 1)} className="press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-accent hover:bg-accent-soft" title="A fresh take on the same arrangement">
              <Dices className="h-3.5 w-3.5" /> Shuffle
            </button>
          )}
          {shapes.length > 0 && (
            <button type="button" onClick={() => (setShapes([]), setPreset(null), sel && select(null))} className="press flex h-7 items-center rounded-lg px-2 text-[0.72rem] font-medium text-mute hover:bg-sunken hover:text-ink">
              Clear
            </button>
          )}
        </>
      }
    >
      <Grid cols={4}>
        {SHAPE_PRESETS.map((p) => (
          <Tile key={p.id} aspect={`${Math.max(0.8, Math.min(1.78, slide.w / slide.h))}`} on={preset?.id === p.id && shapes.length > 0} onClick={() => apply(p.id)} label={p.label}>
            <Thumb slide={previews[p.id]!} height={52} />
          </Tile>
        ))}
      </Grid>

      <p className="pt-3.5 pb-2 text-[0.72rem] font-medium text-ink-2">Add one</p>
      <Grid cols={5} className="gap-y-2">
        {KINDS.map((k, i) => (
          <Tile key={k.id} aspect="1/1" title={`Add a ${k.label.toLowerCase()}`} onClick={() => add(k.id)}>
            <ShapeThumb slide={quiet} shape={samples[i]!} height={44} />
          </Tile>
        ))}
      </Grid>

      {shapes.length > 0 && (
        <>
          <p className="pt-3.5 pb-2 text-[0.72rem] font-medium text-ink-2">On this slide</p>
          <ul className="scrollbar-none -mx-1 flex gap-1.5 overflow-x-auto px-1 py-1" aria-label="Shapes on this slide">
            {shapes.map((sh) => {
              const on = sh.id === selected;
              return (
                <li key={sh.id} className="relative shrink-0">
                  <button type="button" onClick={() => select(on ? null : sh.id)} aria-pressed={on} title={`${nameOf(sh.kind)}, ${sh.front ? "in front" : "behind"}`} className="press relative block h-10 w-10 overflow-hidden rounded-[10px] bg-sunken ring-1 ring-line">
                    <ShapeThumb slide={quiet} shape={sh} height={40} />
                    {sh.front && <span className="absolute right-0.5 bottom-0.5 h-1.5 w-1.5 rounded-full bg-accent ring-1 ring-surface" />}
                  </button>
                  {on && <m.span layoutId="mockup-shape-pick" transition={SPRING} className="pointer-events-none absolute -inset-[3px] rounded-[13px] ring-2 ring-accent" />}
                </li>
              );
            })}
          </ul>
        </>
      )}

      <AnimatePresence initial={false} mode="popLayout">
        {sel ? (
          <m.div key="sel" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} transition={SPRING} className="mt-2 rounded-xl bg-sunken/60 p-2">
            <div className="flex items-center gap-2 px-1 pb-1">
              <span className="text-[0.76rem] font-semibold text-ink">{nameOf(sel.kind)}</span>
              {sel.colors.map((c, i) => (
                <label key={i} className="relative h-5 w-5 cursor-pointer rounded-full ring-1 ring-black/10" style={{ background: c }} title={i ? "Shade colour" : "Main colour"}>
                  <input type="color" value={c} onChange={(e) => setShape(sel.id, (x) => ({ colors: (i ? [x.colors[0], e.target.value] : [e.target.value, x.colors[1]]) as [string, string] }), `shc${i}-${sel.id}`)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={i ? "Shade colour" : "Main colour"} />
                </label>
              ))}
              <div className="ml-auto flex">
                <button type="button" onClick={duplicateSelected} className="press flex h-7 w-7 items-center justify-center rounded-lg text-mute hover:bg-surface hover:text-ink" aria-label="Duplicate shape" title="Duplicate">
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={removeSelected} className="press flex h-7 w-7 items-center justify-center rounded-lg text-mute hover:bg-surface hover:text-bad" aria-label="Remove shape" title="Remove">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
            <div className="pb-1">
              <IconSeg
                compact
                label="Where it sits"
                value={sel.front ? "front" : "back"}
                onChange={(v) => setShape(sel.id, { front: v === "front" })}
                options={[
                  { value: "back", label: "Behind", icon: ArrowDown },
                  { value: "front", label: "In front", icon: ArrowUp },
                ]}
              />
            </div>
            <div className="pt-1.5 pb-1">
              <div className="flex items-center pb-1.5">
                <span className="flex-1 px-1 text-[0.72rem] font-medium text-ink-2">Finish</span>
                {shapes.length > 1 && (
                  <button type="button" onClick={() => setShapes((s) => s.map((x) => ({ ...x, finish: sel.finish ?? "gloss" })))} disabled={shapes.every((x) => (x.finish ?? "gloss") === (sel.finish ?? "gloss"))} className="press rounded-md px-1.5 py-0.5 text-[0.68rem] font-medium text-accent hover:bg-accent-soft disabled:text-faint disabled:hover:bg-transparent">
                    Use on all
                  </button>
                )}
              </div>
              <Grid cols={5}>
                {FINISHES.map((f) => (
                  <Tile key={f.id} aspect="1/1" on={(sel.finish ?? "gloss") === f.id} onClick={() => setShape(sel.id, { finish: f.id })} label={f.label} className="w-full">
                    <ShapeThumb slide={quiet} shape={{ ...sel, id: `fin-${sel.kind}-${f.id}`, finish: f.id, rx: sel.rx, ry: sel.ry, rotate: 0 }} height={44} />
                  </Tile>
                ))}
              </Grid>
            </div>
            <Knob label="Size" min={0.02} max={1.2} step={0.005} value={sel.size} onChange={(v) => setShape(sel.id, { size: v }, `shs-${sel.id}`)} format={pct} />
            <Knob label="Turn" min={-180} max={180} step={1} value={sel.rotate} onChange={(v) => setShape(sel.id, { rotate: v }, `shr-${sel.id}`)} format={degs} reset={0} />
            <Knob label="Tilt" min={-90} max={90} step={1} value={sel.rx ?? 0} onChange={(v) => setShape(sel.id, { rx: v }, `shtx-${sel.id}`)} format={degs} reset={0} />
            <Knob label="Spin" min={-180} max={180} step={1} value={sel.ry ?? 0} onChange={(v) => setShape(sel.id, { ry: v }, `shty-${sel.id}`)} format={degs} reset={0} />
            <Knob label="Blur" min={0} max={1} value={sel.blur} onChange={(v) => setShape(sel.id, { blur: v }, `shb-${sel.id}`)} format={pct} reset={0} />
            <Knob label="Opacity" min={0.05} max={1} value={sel.opacity ?? 1} onChange={(v) => setShape(sel.id, { opacity: v }, `sho-${sel.id}`)} format={pct} reset={1} />
            <div className="flex items-center gap-2 px-1 pt-0.5">
              <span className="flex-1 text-[0.74rem] text-ink-2">Drifts gently in videos</span>
              <Toggle label="Drifts gently in videos" checked={Boolean(sel.float)} onChange={(v) => setShape(sel.id, { float: v })} />
            </div>
          </m.div>
        ) : (
          <m.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.1 } }} className="flex items-start gap-1.5 pt-2.5 text-[0.7rem] leading-snug text-faint">
            <MousePointerClick className="mt-px h-3.5 w-3.5 shrink-0" />
            {shapes.length ? "Click a shape on the canvas to move it. The corner handles resize and turn it." : "Pick an arrangement, or add shapes one by one and drag them where you like."}
          </m.p>
        )}
      </AnimatePresence>
    </Group>
  );
}
