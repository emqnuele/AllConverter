import { BookmarkPlus, CopyCheck, Plus, RotateCcw, X } from "lucide-react";
import { LAYOUTS, applyLayout, type Layout } from "@/engine/mockup/defaults";
import { modelDef } from "@/engine/mockup/device3d";
import { frameDef } from "@/engine/mockup/frames";
import type { Item } from "@/engine/mockup/types";
import { useMockup } from "@/state/mockupStudio";
import { Adjust, Grid, Group, Knob, Pad, Tile, degs, pct } from "./kit";
import { useSelected, useSlide } from "./LeftPanels";
import { aimOf, tweenItems } from "./motion";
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
            <Tile key={p.id} aspect="1/1" on={samePose(aimOf(item), p)} onClick={() => turnTo(p)} label={p.label}>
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
                <Tile aspect="1/1" on={samePose(aimOf(item), p)} onClick={() => turnTo(p)} label={p.label} className="w-full">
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

