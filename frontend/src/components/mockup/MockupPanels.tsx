import { AppWindow, ArrowDown, ArrowUp, Copy, Globe, Image as ImageIcon, Laptop, Plus, RotateCcw, Shuffle, Smartphone, Sparkles, Tablet, Trash2, Upload, Watch, type LucideIcon } from "lucide-react";
import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { STUDIO_SHADERS } from "@/engine/mockup/bgStudio";
import { MOTION_SHADERS } from "@/engine/mockup/bgMotion";
import { hsl, rng, toHsl } from "@/engine/mockup/color";
import { LAYOUTS, RATIOS, newShape } from "@/engine/mockup/defaults";
import { MODELS, MODEL_GROUPS, getStudio3D, modelDef } from "@/engine/mockup/device3d";
import { FRAMES, frameDef } from "@/engine/mockup/frames";
import { getMedia, onMedia } from "@/engine/mockup/media";
import { shaderDef } from "@/engine/mockup/render";
import type { Background, CameraMove, EntranceKind, Item, LightKind, OverlayId, ShaderFill, ShadowKind, ShapeKind, TextItem } from "@/engine/mockup/types";
import { CAMERA_REST } from "@/engine/mockup/types";
import { FONTS, type FontId } from "@/engine/fonts";
import { activeSlide, useMockup } from "@/state/mockupStudio";
import { ColorField, Note, Row, Slider, Stack, Switch, inputClass } from "../pdf/panels/ui";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import Toggle from "../ui/Toggle";
import { Swatch } from "./Swatch";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const degs = (v: number) => `${Math.round(v)}°`;

export function useSlide() {
  return useMockup((s) => activeSlide(s));
}

function useSelected() {
  const slide = useSlide();
  const id = useMockup((s) => s.selected);
  return { slide, item: slide.items.find((i) => i.id === id) ?? null, text: slide.texts.find((t) => t.id === id) ?? null };
}

function useMediaVersion() {
  return useSyncExternalStore(onMedia, () => mediaVersion, () => 0);
}
let mediaVersion = 0;
onMedia(() => mediaVersion++);

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-t border-line pt-3 pb-1 first:border-t-0 first:pt-1">
      <div className="mb-1 flex items-center gap-2">
        <h3 className="text-[0.8rem] font-semibold text-ink">{title}</h3>
        <div className="ml-auto">{aside}</div>
      </div>
      {children}
    </section>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="py-1">
      <p className="text-[0.76rem] font-medium text-ink-2">{label}</p>
      {children}
    </div>
  );
}

const chip = (on: boolean) =>
  `press rounded-lg px-2.5 py-1.5 text-[0.76rem] font-medium transition-colors ${on ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`;
const iconBtn = "press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink disabled:opacity-30";

// ---------- device ----------

const MODEL_ICON: Record<string, LucideIcon> = { iPhone: Smartphone, iPad: Tablet, Mac: Laptop, Watch };
const FRAME_ICON: Record<string, LucideIcon> = { screenshot: ImageIcon, browser: Globe, window: AppWindow };

function useModelStatus() {
  const studio = getStudio3D();
  return useSyncExternalStore(
    (f) => studio.onReady(f),
    () => MODELS.map((m) => studio.peek(m.id)).join(","),
    () => "",
  );
}

export function DevicePanel({ onPick }: { onPick(): void }) {
  const { slide, item } = useSelected();
  const setItem = useMockup((s) => s.setItem);
  const addItem = useMockup((s) => s.addItem);
  const removeSelected = useMockup((s) => s.removeSelected);
  const duplicateSelected = useMockup((s) => s.duplicateSelected);
  const restack = useMockup((s) => s.restack);
  useMediaVersion();
  useModelStatus();

  if (!item)
    return (
      <div className="space-y-3 pt-1">
        <Note>Click a device on the canvas to change it, or add one.</Note>
        <button type="button" onClick={() => addItem("iphone-17-pro-max")} className="press flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-sunken text-[0.84rem] font-medium text-ink-2 hover:text-ink">
          <Plus className="h-4 w-4" /> Add a device
        </button>
      </div>
    );

  const set = (p: Partial<Item>, key?: string) => setItem(item.id, p, key);
  const model = modelDef(item.device);
  const frame = frameDef(item.device);
  const media = getMedia(item.media);
  const variants = model?.variants ?? frame?.variants ?? [];
  const k = (n: string) => `${n}-${item.id}`;

  return (
    <div>
      <Section title="Screen">
        <div className="flex items-center gap-2.5 py-1">
          <button type="button" onClick={onPick} className="press relative h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-sunken ring-1 ring-line hover:ring-faint" aria-label="Choose a picture or video for this screen">
            {media ? media.kind === "image" ? <img src={media.url} alt="" className="h-full w-full object-cover" /> : <video src={media.url} muted className="h-full w-full object-cover" /> : <Upload className="m-auto h-4 w-4 text-mute" />}
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[0.8rem] font-medium text-ink">{media ? media.name : "Empty screen"}</p>
            <p className="tabular text-[0.72rem] text-faint">{media ? `${media.w} × ${media.h}${media.kind === "video" ? `, ${media.duration?.toFixed(1)} s` : ""}` : "Drop a screenshot, image or video"}</p>
          </div>
          {media && (
            <button type="button" onClick={() => set({ media: null })} className={iconBtn} aria-label="Empty the screen">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <Row label="Fit">
          <Segmented value={item.fit} onChange={(v) => set({ fit: v as Item["fit"] })} options={[{ value: "cover", label: "Fill" }, { value: "contain", label: "Fit" }, { value: "fill", label: "Stretch" }]} />
        </Row>
        {item.fit === "cover" && media && media.h / media.w > 2.4 && (
          <Labeled label="Scroll position">
            <Slider label="Scroll position" min={0} max={1} step={0.005} value={item.pan} onChange={(v) => set({ pan: v }, k("pan"))} format={pct} />
          </Labeled>
        )}
      </Section>

      <Section title="Device">
        <p className="pt-1 text-[0.72rem] font-medium text-faint">Screens</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-3 gap-1.5 py-1.5">
          {FRAMES.map((f) => {
            const Icon = FRAME_ICON[f.kind] ?? ImageIcon;
            const on = item.device === f.id;
            return (
              <button key={f.id} type="button" onClick={() => set({ device: f.id, variant: f.variants[0]!.id })} aria-pressed={on} className={`press flex flex-col items-center gap-1 rounded-xl py-2.5 text-[0.7rem] font-medium ${on ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}>
                <Icon className="h-4 w-4" strokeWidth={1.8} />
                {f.label}
              </button>
            );
          })}
        </div>
        {MODEL_GROUPS.map((g) => (
          <div key={g}>
            <p className="pt-1.5 text-[0.72rem] font-medium text-faint">{g}</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5 py-1.5">
              {MODELS.filter((m) => m.group === g).map((m) => {
                const Icon = MODEL_ICON[g] ?? Smartphone;
                const on = item.device === m.id;
                const st = getStudio3D().peek(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => set({ device: m.id, variant: m.variants[0]!.id, landscape: m.turns ? item.landscape : false })}
                    aria-pressed={on}
                    className={`press flex items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[0.74rem] font-medium ${on ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}
                  >
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                    <span className="min-w-0 flex-1 truncate">{m.label}</span>
                    {st === "failed" && <span className="text-[0.64rem] text-faint">soon</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {model && getStudio3D().peek(model.id) === "failed" && <Note tone="bad">This 3D model is not installed yet.</Note>}
        {variants.length > 1 && (
          <Labeled label={model ? "Colour" : "Style"}>
            <div className="flex flex-wrap gap-1.5 pt-1">
              {variants.map((v) => (
                <button key={v.id} type="button" onClick={() => set({ variant: v.id })} aria-pressed={item.variant === v.id} className={chip(item.variant === v.id)}>
                  {model && v.color && <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full ring-1 ring-black/15" style={{ background: v.color }} />}
                  {v.label}
                </button>
              ))}
            </div>
          </Labeled>
        )}
        {model?.turns && <Switch label="Landscape" checked={item.landscape} onChange={(v) => set({ landscape: v })} />}
        {frame && (frame.kind === "browser" || frame.kind === "window") && (
          <div className="space-y-1.5 py-1.5">
            {frame.kind === "browser" && <input className={inputClass} value={item.browser.url} onChange={(e) => set({ browser: { ...item.browser, url: e.target.value } }, k("url"))} placeholder="Address" aria-label="Address" />}
            <input className={inputClass} value={item.browser.title} onChange={(e) => set({ browser: { ...item.browser, title: e.target.value } }, k("title"))} placeholder="Title" aria-label="Title" />
          </div>
        )}
        {frame?.kind === "screenshot" && (
          <Labeled label="Corners">
            <Slider label="Corners" min={0} max={0.2} step={0.002} value={item.radius} onChange={(v) => set({ radius: v }, k("radius"))} format={(v) => pct(v * 5)} />
          </Labeled>
        )}
        {model && (
          <p className="pt-1.5 text-[0.7rem] leading-snug text-faint">
            3D model{" "}
            <a href={model.credit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink-2">
              {model.credit.title}
            </a>{" "}
            by {model.credit.author},{" "}
            <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink-2">
              CC BY 4.0
            </a>
          </p>
        )}
      </Section>

      <Section title="Look">
        <Labeled label="Shadow">
          <div className="flex flex-wrap gap-1.5 pt-1">
            {(["none", "hug", "spread", "float", "adaptive", "ambient"] as ShadowKind[]).map((s) => (
              <button key={s} type="button" onClick={() => set({ shadow: s })} aria-pressed={item.shadow === s} className={chip(item.shadow === s)}>
                {s === "none" ? "None" : s[0]!.toUpperCase() + s.slice(1)}
              </button>
            ))}
          </div>
        </Labeled>
        {item.shadow !== "none" && <Slider label="Shadow strength" min={0} max={1.5} step={0.01} value={item.shadowOpacity} onChange={(v) => set({ shadowOpacity: v }, k("shadow"))} format={pct} />}
        <Labeled label="Glass reflection">
          <Slider label="Glass reflection" min={0} max={1} step={0.01} value={item.glare} onChange={(v) => set({ glare: v }, k("glare"))} format={pct} />
        </Labeled>
        <Labeled label="Floor reflection">
          <Slider label="Floor reflection" min={0} max={1} step={0.01} value={item.reflection} onChange={(v) => set({ reflection: v }, k("refl"))} format={pct} />
        </Labeled>
        {frame && (
          <Labeled label="Thickness when tilted">
            <Slider label="Thickness" min={0} max={1} step={0.01} value={item.depth} onChange={(v) => set({ depth: v }, k("depth"))} format={pct} />
          </Labeled>
        )}
        <Labeled label="Opacity">
          <Slider label="Opacity" min={0} max={1} step={0.01} value={item.opacity} onChange={(v) => set({ opacity: v }, k("opacity"))} format={pct} />
        </Labeled>
      </Section>

      <Section
        title="Position"
        aside={
          <button type="button" onClick={() => set({ x: 0.5, y: 0.5, rx: 0, ry: 0, rotate: 0 })} className="press text-[0.74rem] font-medium text-accent hover:underline">
            Reset
          </button>
        }
      >
        <Labeled label="Size">
          <Slider label="Size" min={0.1} max={2.5} step={0.005} value={item.size} onChange={(v) => set({ size: v }, k("size"))} format={pct} />
        </Labeled>
        <Labeled label="Tilt forward">
          <Slider label="Tilt forward" min={-75} max={75} step={0.5} value={item.rx} onChange={(v) => set({ rx: v }, k("rx"))} format={degs} />
        </Labeled>
        <Labeled label="Turn sideways">
          <Slider label="Turn sideways" min={-75} max={75} step={0.5} value={item.ry} onChange={(v) => set({ ry: v }, k("ry"))} format={degs} />
        </Labeled>
        <Labeled label="Rotate">
          <Slider label="Rotate" min={-180} max={180} step={0.5} value={item.rotate} onChange={(v) => set({ rotate: v }, k("rot"))} format={degs} />
        </Labeled>
        <div className="flex items-center gap-1 pt-2">
          <button type="button" onClick={duplicateSelected} className={iconBtn} title="Duplicate (Ctrl D)" aria-label="Duplicate">
            <Copy className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => restack(1)} disabled={slide.items[slide.items.length - 1]?.id === item.id} className={iconBtn} title="Bring forward" aria-label="Bring forward">
            <ArrowUp className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => restack(-1)} disabled={slide.items[0]?.id === item.id} className={iconBtn} title="Send backward" aria-label="Send backward">
            <ArrowDown className="h-4 w-4" />
          </button>
          <button type="button" onClick={removeSelected} className={`${iconBtn} ml-auto hover:text-bad`} title="Delete" aria-label="Delete">
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </Section>
      <button type="button" onClick={() => addItem(item.device)} className="press mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink">
        <Plus className="h-4 w-4" /> Add another device
      </button>
    </div>
  );
}

// ---------- background ----------

const GRADIENTS: [string, number][][] = [
  [["#a18cd1", 0], ["#fbc2eb", 1]],
  [["#ff9a9e", 0], ["#fecfef", 1]],
  [["#84fab0", 0], ["#8fd3f4", 1]],
  [["#f6d365", 0], ["#fda085", 1]],
  [["#4facfe", 0], ["#00f2fe", 1]],
  [["#43e97b", 0], ["#38f9d7", 1]],
  [["#fa709a", 0], ["#fee140", 1]],
  [["#30cfd0", 0], ["#330867", 1]],
  [["#0f2027", 0], ["#203a43", 0.5], ["#2c5364", 1]],
  [["#ee9ca7", 0], ["#ffdde1", 1]],
  [["#c471f5", 0], ["#fa71cd", 1]],
  [["#13547a", 0], ["#80d0c7", 1]],
  [["#e0c3fc", 0], ["#8ec5fc", 1]],
  [["#ff0844", 0], ["#ffb199", 1]],
  [["#09203f", 0], ["#537895", 1]],
  [["#fdfcfb", 0], ["#e2d1c3", 1]],
  [["#1e1e24", 0], ["#3a3a44", 1]],
  [["#ff512f", 0], ["#dd2476", 1]],
];
const SOLIDS = ["#ffffff", "#f4f4f6", "#e9e6df", "#d6dae2", "#1c1c1e", "#0a0a0c", "#2f3d55", "#5b2230", "#d9642c", "#f2c94c", "#7bc8a4", "#8fb8ff", "#c3a6ff", "#ff8fab", "#264653", "#e76f51"];

const fillFrom = (id: string): ShaderFill => {
  const d = shaderDef(id)!;
  return { id, colors: [...d.colors], params: d.params.map((p) => p.value), speed: 1, scale: 1, time: 2 };
};

function shaderBg(base: Background, id: string): Background {
  return { ...base, kind: "shader", shader: fillFrom(id) };
}

/** Colours that sit together, built around a hue, light or dark. */
function harmony(seed: number, from?: string[]): string[] {
  const r = rng(seed);
  if (from?.length) {
    const [h, s] = toHsl(from[0]!);
    const dark = r() < 0.35;
    return [dark ? hsl(h, Math.min(0.5, s), 0.08) : hsl(h, s * 0.35, 0.95), from[0]!, from[1] ?? hsl(h + 40, s, 0.55), from[2] ?? hsl(h - 40, s, 0.7)];
  }
  const h = r() * 360;
  const spread = 20 + r() * 80;
  const dark = r() < 0.35;
  return [dark ? hsl(h, 0.4, 0.07) : hsl(h, 0.3, 0.95), hsl(h + spread, 0.75, 0.6), hsl(h - spread, 0.8, 0.55), hsl(h + 180, 0.6, 0.7)];
}

export function BackgroundPanel({ onPickImage }: { onPickImage(): void }) {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const selected = useMockup((s) => s.selected);
  const bg = slide.bg;
  const [tab, setTab] = useState<"studio" | "motion" | "gradient" | "solid" | "image">(bg.kind === "shader" ? (STUDIO_SHADERS.some((d) => d.id === bg.shader.id) ? "studio" : "motion") : bg.kind === "transparent" ? "solid" : (bg.kind as "gradient" | "solid" | "image"));
  const set = (p: Partial<Background>, key?: string) => setSlide((s) => ({ bg: { ...s.bg, ...p } }), key);
  const def = bg.kind === "shader" ? shaderDef(bg.shader.id) : undefined;
  const media = slide.items.find((i) => i.id === selected)?.media ?? slide.items.find((i) => i.media)?.media;
  const palette = getMedia(media)?.palette;
  useMediaVersion();

  const shuffle = () => {
    const pool = tab === "motion" ? MOTION_SHADERS : STUDIO_SHADERS;
    const seed = Math.random() * 1e6;
    const r = rng(seed);
    const d = pool[Math.floor(r() * pool.length)]!;
    set({ kind: "shader", shader: { ...fillFrom(d.id), colors: harmony(seed), params: d.params.map((p) => (p.label === "Variation" ? r() : p.value)), time: r() * 20 } });
  };
  const magic = () => {
    if (!palette) return;
    if (bg.kind === "shader") set({ shader: { ...bg.shader, colors: harmony(Math.random() * 1e6, palette) } });
    else set({ kind: "gradient", gradient: { type: "linear", angle: 135, stops: [[palette[0]!, 0], [palette[1] ?? palette[0]!, 1]] } });
  };

  const gallery = (defs: typeof STUDIO_SHADERS) => {
    const cats = [...new Set(defs.map((d) => d.cat))];
    return cats.map((c) => (
      <div key={c} className="pb-1.5">
        {cats.length > 1 && <p className="pt-1 pb-1 text-[0.72rem] font-medium text-faint">{c}</p>}
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-3 gap-1.5">
          {defs
            .filter((d) => d.cat === c)
            .map((d) => {
              const on = bg.kind === "shader" && bg.shader.id === d.id;
              return (
                <button key={d.id} type="button" onClick={() => set(shaderBg(bg, d.id))} aria-pressed={on} title={d.label} className={`press group relative aspect-[4/3] overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${on ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-faint"}`}>
                  <Swatch bg={shaderBg(bg, d.id)} />
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/55 to-transparent px-1.5 pt-3 pb-0.5 text-left text-[0.62rem] font-medium text-white">{d.label}</span>
                </button>
              );
            })}
        </div>
      </div>
    ));
  };

  return (
    <div>
      <div className="flex items-center gap-1.5 pb-2">
        <button type="button" onClick={shuffle} className="press flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink" title="A random look and palette">
          <Shuffle className="h-3.5 w-3.5" /> Shuffle
        </button>
        <button type="button" onClick={magic} disabled={!palette} className="press flex h-9 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink disabled:opacity-40" title="Colours taken from the picture on the screen">
          <Sparkles className="h-3.5 w-3.5" /> Match picture
        </button>
      </div>
      <Segmented
        full
        value={tab}
        onChange={(v) => setTab(v as typeof tab)}
        options={[
          { value: "studio", label: "Studio" },
          { value: "motion", label: "Motion" },
          { value: "gradient", label: "Gradient" },
          { value: "solid", label: "Colour" },
          { value: "image", label: "Image" },
        ]}
      />
      <div className="pt-2.5">
        {tab === "studio" && gallery(STUDIO_SHADERS)}
        {tab === "motion" && gallery(MOTION_SHADERS)}
        {tab === "gradient" && (
          <>
            <div className="grid grid-cols-6 sm:grid-cols-10 lg:grid-cols-6 gap-1.5">
              {GRADIENTS.map((stops, i) => {
                const g: Background = { ...bg, kind: "gradient", gradient: { ...bg.gradient, stops } };
                return (
                  <button key={i} type="button" onClick={() => set({ kind: "gradient", gradient: { ...bg.gradient, stops } })} className="press aspect-square overflow-hidden rounded-lg ring-1 ring-line hover:ring-faint" aria-label={`Gradient ${i + 1}`}>
                    <Swatch bg={g} />
                  </button>
                );
              })}
            </div>
            {bg.kind === "gradient" && (
              <>
                <Row label="Kind">
                  <Segmented value={bg.gradient.type} onChange={(v) => set({ gradient: { ...bg.gradient, type: v as Background["gradient"]["type"] } })} options={[{ value: "linear", label: "Linear" }, { value: "radial", label: "Radial" }, { value: "conic", label: "Conic" }]} />
                </Row>
                {bg.gradient.type !== "radial" && (
                  <Labeled label="Angle">
                    <Slider label="Angle" min={0} max={360} value={bg.gradient.angle} onChange={(v) => set({ gradient: { ...bg.gradient, angle: v } }, "g-angle")} format={degs} />
                  </Labeled>
                )}
                {bg.gradient.stops.map(([col, at], i) => (
                  <Stack key={i} label={`Colour ${i + 1}`}>
                    <ColorField label={`Colour ${i + 1}`} value={col} onChange={(c) => set({ gradient: { ...bg.gradient, stops: bg.gradient.stops.map((s, j) => (j === i ? [c, s[1]] : s)) } }, `g-c${i}`)} />
                    <Slider label={`Colour ${i + 1} position`} min={0} max={1} step={0.01} value={at} onChange={(v) => set({ gradient: { ...bg.gradient, stops: bg.gradient.stops.map((s, j) => (j === i ? [s[0], v] : s)) } }, `g-p${i}`)} format={pct} />
                  </Stack>
                ))}
              </>
            )}
          </>
        )}
        {tab === "solid" && (
          <>
            <div className="grid grid-cols-8 sm:grid-cols-12 lg:grid-cols-8 gap-1.5">
              <button type="button" onClick={() => set({ kind: "transparent" })} aria-pressed={bg.kind === "transparent"} className={`press checker aspect-square rounded-lg ${bg.kind === "transparent" ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line"}`} aria-label="Transparent" title="Transparent" />
              {SOLIDS.map((c) => (
                <button key={c} type="button" onClick={() => set({ kind: "solid", color: c })} aria-pressed={bg.kind === "solid" && bg.color === c} className={`press aspect-square rounded-lg ${bg.kind === "solid" && bg.color === c ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-black/10"}`} style={{ background: c }} aria-label={c} />
              ))}
            </div>
            <Stack label="Custom">
              <ColorField label="Background colour" value={bg.color} onChange={(c) => set({ kind: "solid", color: c }, "solid")} />
            </Stack>
            {palette && (
              <Stack label="From the picture">
                <div className="flex gap-1.5">
                  {palette.map((c) => (
                    <button key={c} type="button" onClick={() => set({ kind: "solid", color: c })} className="press h-7 w-7 rounded-full ring-1 ring-black/10" style={{ background: c }} aria-label={c} />
                  ))}
                </div>
              </Stack>
            )}
          </>
        )}
        {tab === "image" && (
          <>
            <button type="button" onClick={onPickImage} className="press flex h-24 w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-dashed border-line text-[0.8rem] text-mute hover:border-faint hover:text-ink">
              {bg.kind === "image" && getMedia(bg.image) ? <img src={getMedia(bg.image)!.url} alt="" className="h-full w-full object-cover" /> : (<><Upload className="h-4 w-4" />Choose a photo or video</>)}
            </button>
            {bg.kind === "image" && (
              <Row label="Fit">
                <Segmented value={bg.imageFit} onChange={(v) => set({ imageFit: v as Background["imageFit"] })} options={[{ value: "cover", label: "Fill" }, { value: "contain", label: "Fit" }]} />
              </Row>
            )}
          </>
        )}
      </div>

      {bg.kind === "shader" && def && (
        <Section title={def.label}>
          <div className="flex gap-1.5 py-1.5">
            {bg.shader.colors.map((c, i) => (
              <label key={i} className="press relative h-8 flex-1 cursor-pointer rounded-lg ring-1 ring-black/10" style={{ background: c }} title={`Colour ${i + 1}`}>
                <input type="color" value={c} onChange={(e) => set({ shader: { ...bg.shader, colors: bg.shader.colors.map((x, j) => (j === i ? e.target.value : x)) } }, `sc${i}`)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`Colour ${i + 1}`} />
              </label>
            ))}
          </div>
          {def.params.map((p, i) => (
            <Labeled key={p.label} label={p.label}>
              <Slider label={p.label} min={0} max={1} step={0.005} value={bg.shader.params[i] ?? p.value} onChange={(v) => set({ shader: { ...bg.shader, params: def.params.map((q, j) => (j === i ? v : (bg.shader.params[j] ?? q.value))) } }, `sp${i}`)} format={pct} />
            </Labeled>
          ))}
          <Labeled label="Scale">
            <Slider label="Scale" min={0.3} max={3} step={0.01} value={bg.shader.scale} onChange={(v) => set({ shader: { ...bg.shader, scale: v } }, "ss")} format={(v) => `${v.toFixed(2)}×`} />
          </Labeled>
          <Labeled label="Moment">
            <Slider label="Moment" min={0} max={60} step={0.05} value={bg.shader.time} onChange={(v) => set({ shader: { ...bg.shader, time: v } }, "st")} format={(v) => `${v.toFixed(1)} s`} />
          </Labeled>
          <Labeled label="Speed in videos">
            <Slider label="Speed" min={0} max={3} step={0.01} value={bg.shader.speed} onChange={(v) => set({ shader: { ...bg.shader, speed: v } }, "sv")} format={(v) => `${v.toFixed(2)}×`} />
          </Labeled>
        </Section>
      )}

      {bg.kind !== "transparent" && (
        <Section title="Finish">
          <Labeled label="Blur">
            <Slider label="Blur" min={0} max={1} step={0.01} value={bg.blur} onChange={(v) => set({ blur: v }, "blur")} format={pct} />
          </Labeled>
          <Labeled label="Grain">
            <Slider label="Grain" min={0} max={1} step={0.01} value={bg.noise} onChange={(v) => set({ noise: v }, "noise")} format={pct} />
          </Labeled>
          <Labeled label="Darker or lighter">
            <Slider label="Tone" min={-1} max={1} step={0.01} value={bg.tone} onChange={(v) => set({ tone: v }, "tone")} format={(v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}`} />
          </Labeled>
        </Section>
      )}
    </div>
  );
}

// ---------- layout ----------

export function LayoutPanel() {
  const slide = useSlide();
  const layout = useMockup((s) => s.layout);
  const n = slide.items.filter((i) => !i.hidden).length;
  return (
    <div>
      <Note>Arranges the {n === 1 ? "device" : `${n} devices`} on this slide. Every spot can still be moved by hand afterwards.</Note>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5 pt-1.5">
        {LAYOUTS.map((l) => {
          const spots = l.spots.find((s) => s.length === n) ?? l.spots[l.spots.length - 1]!;
          return (
            <button key={l.id} type="button" onClick={() => layout(l)} className="press flex flex-col overflow-hidden rounded-xl bg-sunken text-left hover:ring-1 hover:ring-faint">
              <span className="relative block aspect-video">
                {spots.map((s, i) => {
                  const h = Math.min(0.95, s.size * 0.7);
                  return (
                    <span
                      key={i}
                      className="absolute rounded-[3px] bg-ink/70 shadow-[0_3px_8px_rgb(0_0_0/0.25)]"
                      style={{ left: `${s.x * 100}%`, top: `${s.y * 100}%`, height: `${h * 100}%`, aspectRatio: "0.48", transform: `translate(-50%,-50%) perspective(160px) rotateX(${s.rx}deg) rotateY(${-s.ry}deg) rotate(${s.rotate}deg)` }}
                    />
                  );
                })}
              </span>
              <span className="px-2.5 py-1.5 text-[0.74rem] font-medium text-ink-2">{l.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- canvas size ----------

export function CanvasPanel() {
  const slide = useSlide();
  const setRatio = useMockup((s) => s.setRatio);
  const groups = [...new Set(RATIOS.map((r) => r.group))];
  return (
    <div>
      <Section title="Custom size">
        <div className="flex items-center gap-2 py-1.5">
          <input type="number" className={inputClass} value={slide.w} min={64} max={8192} onChange={(e) => setRatio("custom", Math.max(64, Math.min(8192, Number(e.target.value) || slide.w)), slide.h)} aria-label="Width" />
          <span className="text-faint">×</span>
          <input type="number" className={inputClass} value={slide.h} min={64} max={8192} onChange={(e) => setRatio("custom", slide.w, Math.max(64, Math.min(8192, Number(e.target.value) || slide.h)))} aria-label="Height" />
          <button type="button" onClick={() => setRatio("custom", slide.h, slide.w)} className="press shrink-0 rounded-lg bg-sunken px-2.5 py-1.5 text-[0.76rem] font-medium text-ink-2 hover:text-ink" title="Swap width and height">
            Swap
          </button>
        </div>
      </Section>
      {groups.map((g) => (
        <Section key={g} title={g}>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5 py-1.5">
            {RATIOS.filter((r) => r.group === g).map((r) => {
              const on = slide.ratio === r.id;
              const a = r.w / r.h;
              return (
                <button key={r.id} type="button" onClick={() => setRatio(r.id)} aria-pressed={on} className={`press flex items-center gap-2 rounded-xl px-2.5 py-2 text-left ${on ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center">
                    <span className="block rounded-[2px] border-[1.5px] border-current" style={{ width: a >= 1 ? 22 : 22 * a, height: a >= 1 ? 22 / a : 22 }} />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[0.74rem] font-medium">{r.label}</span>
                    <span className="tabular block text-[0.66rem] opacity-70">
                      {r.w} × {r.h}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </Section>
      ))}
    </div>
  );
}

// ---------- camera ----------

export function CameraPanel() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const cam = slide.camera;
  const set = (p: Partial<typeof cam>, key: string) => setSlide((s) => ({ camera: { ...s.camera, ...p } }), key);
  return (
    <div>
      <Note>The camera moves over the whole scene. Tilt turns every device at once.</Note>
      <Labeled label="Zoom">
        <Slider label="Zoom" min={0.4} max={4} step={0.01} value={cam.zoom} onChange={(v) => set({ zoom: v }, "cz")} format={(v) => `${v.toFixed(2)}×`} />
      </Labeled>
      <Labeled label="Look left or right">
        <Slider label="Horizontal" min={0} max={1} step={0.005} value={cam.x} onChange={(v) => set({ x: v }, "cx")} format={pct} />
      </Labeled>
      <Labeled label="Look up or down">
        <Slider label="Vertical" min={0} max={1} step={0.005} value={cam.y} onChange={(v) => set({ y: v }, "cy")} format={pct} />
      </Labeled>
      <Labeled label="Tilt forward">
        <Slider label="Tilt forward" min={-60} max={60} step={0.5} value={cam.rx} onChange={(v) => set({ rx: v }, "crx")} format={degs} />
      </Labeled>
      <Labeled label="Turn sideways">
        <Slider label="Turn sideways" min={-60} max={60} step={0.5} value={cam.ry} onChange={(v) => set({ ry: v }, "cry")} format={degs} />
      </Labeled>
      <Labeled label="Roll">
        <Slider label="Roll" min={-45} max={45} step={0.5} value={cam.rz} onChange={(v) => set({ rz: v }, "crz")} format={degs} />
      </Labeled>
      <button type="button" onClick={() => setSlide({ camera: { ...CAMERA_REST } })} className="press mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink">
        <RotateCcw className="h-3.5 w-3.5" /> Reset camera
      </button>
    </div>
  );
}

// ---------- scene ----------

const OVERLAYS: { id: OverlayId; label: string }[] = [
  { id: "none", label: "None" },
  { id: "blinds", label: "Blinds" },
  { id: "window", label: "Window" },
  { id: "arch", label: "Arch" },
  { id: "leaves", label: "Leaves" },
  { id: "palm", label: "Palm" },
  { id: "lattice", label: "Lattice" },
  { id: "grid", label: "Grid" },
  { id: "ripples", label: "Water" },
];
const LIGHTS: { id: LightKind; label: string }[] = [
  { id: "none", label: "None" },
  { id: "portrait", label: "Portrait" },
  { id: "spotlight", label: "Spotlight" },
  { id: "stage", label: "Stage" },
  { id: "prism", label: "Prism" },
  { id: "sunset", label: "Sunset" },
  { id: "cinema", label: "Cinema" },
  { id: "neon", label: "Neon" },
  { id: "vignette", label: "Vignette" },
];
const SHAPES: ShapeKind[] = ["sphere", "torus", "cube", "pill", "blob", "cone", "star", "ring", "capsule", "wave"];

export function ScenePanel() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const fx = slide.fx;
  const light = slide.light;
  const wm = slide.watermark;
  const setFx = (p: Partial<typeof fx>, key?: string) => setSlide((s) => ({ fx: { ...s.fx, ...p } }), key);
  const setLight = (p: Partial<typeof light>, key?: string) => setSlide((s) => ({ light: { ...s.light, ...p } }), key);
  const setWm = (p: Partial<typeof wm>, key?: string) => setSlide((s) => ({ watermark: { ...s.watermark, ...p } }), key);
  const colors = useMemo<[string, string]>(() => (slide.bg.kind === "shader" ? [slide.bg.shader.colors[1] ?? "#7b6cf6", slide.bg.shader.colors[2] ?? "#c2185b"] : ["#8fb8ff", "#c3a6ff"]), [slide.bg]);
  return (
    <div>
      <Section title="Shadows cast over the scene">
        <div className="flex flex-wrap gap-1.5 py-1.5">
          {OVERLAYS.map((o) => (
            <button key={o.id} type="button" onClick={() => setFx({ overlay: o.id })} aria-pressed={fx.overlay === o.id} className={chip(fx.overlay === o.id)}>
              {o.label}
            </button>
          ))}
        </div>
        {fx.overlay !== "none" && (
          <>
            <Row label="Falls as">
              <Segmented value={fx.overlayBlend} onChange={(v) => setFx({ overlayBlend: v as typeof fx.overlayBlend })} options={[{ value: "multiply", label: "Shadow" }, { value: "screen", label: "Light" }]} />
            </Row>
            <Labeled label="Strength">
              <Slider label="Strength" min={0} max={1} step={0.01} value={fx.overlayOpacity} onChange={(v) => setFx({ overlayOpacity: v }, "ovo")} format={pct} />
            </Labeled>
            <Labeled label="Angle">
              <Slider label="Angle" min={-90} max={90} value={fx.overlayAngle} onChange={(v) => setFx({ overlayAngle: v }, "ova")} format={degs} />
            </Labeled>
            <Labeled label="Scale">
              <Slider label="Scale" min={0.4} max={3} step={0.01} value={fx.overlayScale} onChange={(v) => setFx({ overlayScale: v }, "ovs")} format={(v) => `${v.toFixed(2)}×`} />
            </Labeled>
          </>
        )}
      </Section>

      <Section title="Light">
        <div className="flex flex-wrap gap-1.5 py-1.5">
          {LIGHTS.map((l) => (
            <button key={l.id} type="button" onClick={() => setLight({ kind: l.id })} aria-pressed={light.kind === l.id} className={chip(light.kind === l.id)}>
              {l.label}
            </button>
          ))}
        </div>
        {light.kind !== "none" && (
          <>
            <Labeled label="Intensity">
              <Slider label="Intensity" min={0} max={1.5} step={0.01} value={light.intensity} onChange={(v) => setLight({ intensity: v }, "li")} format={pct} />
            </Labeled>
            <Labeled label="Across">
              <Slider label="Across" min={0} max={1} step={0.005} value={light.x} onChange={(v) => setLight({ x: v }, "lx")} format={pct} />
            </Labeled>
            <Labeled label="Down">
              <Slider label="Down" min={0} max={1} step={0.005} value={light.y} onChange={(v) => setLight({ y: v }, "ly")} format={pct} />
            </Labeled>
            <Labeled label="Size">
              <Slider label="Size" min={0.1} max={2} step={0.01} value={light.size} onChange={(v) => setLight({ size: v }, "ls")} format={pct} />
            </Labeled>
            <Labeled label="Beam">
              <Slider label="Beam" min={0} max={1} step={0.01} value={light.shape} onChange={(v) => setLight({ shape: v }, "lb")} format={pct} />
            </Labeled>
            <Labeled label="Rotate">
              <Slider label="Rotate" min={-180} max={180} value={light.rotate} onChange={(v) => setLight({ rotate: v }, "lr")} format={degs} />
            </Labeled>
            <Labeled label="Grain">
              <Slider label="Grain" min={0} max={1} step={0.01} value={light.noise} onChange={(v) => setLight({ noise: v }, "ln")} format={pct} />
            </Labeled>
          </>
        )}
      </Section>

      <Section title="Shapes">
        <div className="grid grid-cols-5 sm:grid-cols-8 lg:grid-cols-5 gap-1.5 py-1.5">
          {SHAPES.map((k) => (
            <button key={k} type="button" onClick={() => setFx({ shapes: [...fx.shapes, newShape(k, colors)] })} className="press rounded-lg bg-sunken py-1.5 text-[0.68rem] font-medium text-ink-2 capitalize hover:text-ink">
              {k}
            </button>
          ))}
        </div>
        {fx.shapes.map((sh) => {
          const setSh = (p: Partial<typeof sh>, key?: string) => setFx({ shapes: fx.shapes.map((x) => (x.id === sh.id ? { ...x, ...p } : x)) }, key && `${key}-${sh.id}`);
          return (
            <div key={sh.id} className="mt-1.5 rounded-xl bg-sunken/60 p-2.5">
              <div className="flex items-center gap-2">
                <span className="text-[0.78rem] font-medium text-ink capitalize">{sh.kind}</span>
                {sh.colors.map((c, i) => (
                  <label key={i} className="relative h-5 w-5 cursor-pointer rounded-full ring-1 ring-black/10" style={{ background: c }}>
                    <input type="color" value={c} onChange={(e) => setSh({ colors: (i ? [sh.colors[0], e.target.value] : [e.target.value, sh.colors[1]]) as [string, string] }, `shc${i}`)} className="absolute inset-0 opacity-0" aria-label={`Shape colour ${i + 1}`} />
                  </label>
                ))}
                <button type="button" onClick={() => setSh({ front: !sh.front })} className={`${chip(sh.front)} ml-auto py-1`}>
                  {sh.front ? "In front" : "Behind"}
                </button>
                <button type="button" onClick={() => setFx({ shapes: fx.shapes.filter((x) => x.id !== sh.id) })} className={iconBtn} aria-label="Remove shape">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Slider label="Size" min={0.02} max={1} step={0.005} value={sh.size} onChange={(v) => setSh({ size: v }, "shs")} format={pct} />
              <Slider label="Across" min={-0.2} max={1.2} step={0.005} value={sh.x} onChange={(v) => setSh({ x: v }, "shx")} format={pct} />
              <Slider label="Down" min={-0.2} max={1.2} step={0.005} value={sh.y} onChange={(v) => setSh({ y: v }, "shy")} format={pct} />
              <Slider label="Rotate" min={-180} max={180} value={sh.rotate} onChange={(v) => setSh({ rotate: v }, "shr")} format={degs} />
              <Slider label="Blur" min={0} max={1} step={0.01} value={sh.blur} onChange={(v) => setSh({ blur: v }, "shb")} format={pct} />
            </div>
          );
        })}
      </Section>

      <Section title="Watermark" aside={<Toggle label="Watermark" checked={wm.on} onChange={(v) => setWm({ on: v })} />}>
        {wm.on && (
          <>
            <input className={inputClass} value={wm.text} onChange={(e) => setWm({ text: e.target.value }, "wmt")} aria-label="Watermark text" />
            <div className="flex flex-wrap gap-1.5 pt-2">
              {(["default", "shadow", "glass", "badge"] as const).map((st) => (
                <button key={st} type="button" onClick={() => setWm({ style: st })} aria-pressed={wm.style === st} className={chip(wm.style === st)}>
                  {st === "default" ? "Plain" : st[0]!.toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>
            <Row label="Theme">
              <Segmented value={wm.theme} onChange={(v) => setWm({ theme: v as typeof wm.theme })} options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
            </Row>
            <Row label="Corner">
              <Select value={wm.pos} onChange={(e) => setWm({ pos: e.target.value as typeof wm.pos })} aria-label="Corner" className="w-36">
                <option value="tl">Top left</option>
                <option value="tc">Top centre</option>
                <option value="tr">Top right</option>
                <option value="bl">Bottom left</option>
                <option value="bc">Bottom centre</option>
                <option value="br">Bottom right</option>
              </Select>
            </Row>
            <Labeled label="Size">
              <Slider label="Size" min={0.01} max={0.06} step={0.001} value={wm.size} onChange={(v) => setWm({ size: v }, "wms")} format={(v) => pct(v / 0.06)} />
            </Labeled>
          </>
        )}
      </Section>
    </div>
  );
}

// ---------- text ----------

const TEXT_PRESETS: { label: string; t: Partial<TextItem> }[] = [
  { label: "Headline", t: { text: "Your headline", size: 0.06, weight: 700, y: 0.13 } },
  { label: "Subtitle", t: { text: "A short line about what it does", size: 0.024, weight: 500, y: 0.21, shadow: 0 } },
  { label: "Badge", t: { text: "New", size: 0.018, weight: 600, y: 0.07, pill: "#ffffff", color: "#111114", shadow: 0, width: 0.3 } },
  { label: "Caption", t: { text: "Caption", size: 0.02, weight: 500, y: 0.92, shadow: 0, opacity: 0.8 } },
];

export function TextPanel() {
  const { slide, text } = useSelected();
  const addText = useMockup((s) => s.addText);
  const setText = useMockup((s) => s.setText);
  const select = useMockup((s) => s.select);
  const removeSelected = useMockup((s) => s.removeSelected);
  const duplicateSelected = useMockup((s) => s.duplicateSelected);
  const set = (p: Partial<TextItem>, key?: string) => text && setText(text.id, p, key && `${key}-${text.id}`);
  return (
    <div>
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-1.5 pb-2">
        {TEXT_PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => addText(p.t)} className="press flex h-9 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink">
            <Plus className="h-3.5 w-3.5" /> {p.label}
          </button>
        ))}
      </div>
      {slide.texts.length > 1 && (
        <div className="flex flex-wrap gap-1.5 pb-2">
          {slide.texts.map((t) => (
            <button key={t.id} type="button" onClick={() => select(t.id)} className={`${chip(t.id === text?.id)} max-w-full truncate`}>
              {t.text.slice(0, 18) || "Empty"}
            </button>
          ))}
        </div>
      )}
      {!text ? (
        <Note>Add a text, or click one on the canvas to change it.</Note>
      ) : (
        <>
          <textarea className={`${inputClass} h-auto min-h-16 py-2`} rows={3} value={text.text} onChange={(e) => set({ text: e.target.value }, "txt")} aria-label="Text" />
          <Row label="Font">
            <Select value={text.font} onChange={(e) => set({ font: e.target.value as FontId })} aria-label="Font" className="w-36">
              {(Object.keys(FONTS) as FontId[]).map((f) => (
                <option key={f} value={f}>
                  {FONTS[f].label}
                </option>
              ))}
            </Select>
          </Row>
          <Row label="Align">
            <Segmented value={text.align} onChange={(v) => set({ align: v as TextItem["align"] })} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }, { value: "right", label: "Right" }]} />
          </Row>
          <Labeled label="Size">
            <Slider label="Size" min={0.008} max={0.2} step={0.001} value={text.size} onChange={(v) => set({ size: v }, "ts")} format={(v) => pct(v * 10)} />
          </Labeled>
          <Labeled label="Weight">
            <Slider label="Weight" min={100} max={900} step={100} value={text.weight} onChange={(v) => set({ weight: v }, "tw")} format={(v) => String(v)} />
          </Labeled>
          <Stack label="Colour">
            <ColorField label="Text colour" value={text.color} onChange={(c) => set({ color: c }, "tc")} />
          </Stack>
          <Switch label="Gradient fill" checked={text.color2 !== null} onChange={(v) => set({ color2: v ? "#8fb8ff" : null })} />
          {text.color2 && <ColorField label="Second colour" value={text.color2} onChange={(c) => set({ color2: c }, "tc2")} />}
          <Switch label="Pill behind" checked={text.pill !== null} onChange={(v) => set({ pill: v ? "#ffffff" : null, color: v ? "#111114" : text.color })} />
          {text.pill && <ColorField label="Pill colour" value={text.pill} onChange={(c) => set({ pill: c }, "tp")} />}
          <Switch label="Italic" checked={text.italic} onChange={(v) => set({ italic: v })} />
          <Switch label="Capitals" checked={text.upper} onChange={(v) => set({ upper: v })} />
          <Labeled label="Wrap width">
            <Slider label="Wrap width" min={0.1} max={1} step={0.005} value={text.width} onChange={(v) => set({ width: v }, "twd")} format={pct} />
          </Labeled>
          <Labeled label="Letter spacing">
            <Slider label="Letter spacing" min={-0.1} max={0.4} step={0.005} value={text.tracking} onChange={(v) => set({ tracking: v }, "ttr")} format={(v) => v.toFixed(2)} />
          </Labeled>
          <Labeled label="Line height">
            <Slider label="Line height" min={0.8} max={2} step={0.01} value={text.leading} onChange={(v) => set({ leading: v }, "tl")} format={(v) => v.toFixed(2)} />
          </Labeled>
          <Labeled label="Shadow">
            <Slider label="Shadow" min={0} max={1} step={0.01} value={text.shadow} onChange={(v) => set({ shadow: v }, "tsh")} format={pct} />
          </Labeled>
          <Labeled label="Rotate">
            <Slider label="Rotate" min={-180} max={180} step={0.5} value={text.rotate} onChange={(v) => set({ rotate: v }, "tr")} format={degs} />
          </Labeled>
          <Labeled label="Opacity">
            <Slider label="Opacity" min={0} max={1} step={0.01} value={text.opacity} onChange={(v) => set({ opacity: v }, "to")} format={pct} />
          </Labeled>
          <div className="flex items-center gap-1 pt-2">
            <button type="button" onClick={duplicateSelected} className={iconBtn} aria-label="Duplicate">
              <Copy className="h-4 w-4" />
            </button>
            <button type="button" onClick={removeSelected} className={`${iconBtn} ml-auto hover:text-bad`} aria-label="Delete">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- animate ----------

const MOVES: { id: CameraMove; label: string }[] = [
  { id: "none", label: "Still" },
  { id: "intro", label: "Intro" },
  { id: "rise", label: "Rise" },
  { id: "orbit", label: "Orbit" },
  { id: "swing", label: "Swing" },
  { id: "float", label: "Float" },
  { id: "push", label: "Push in" },
  { id: "kenburns", label: "Ken Burns" },
  { id: "pan", label: "Pan" },
  { id: "spin", label: "Spin" },
  { id: "outro", label: "Outro" },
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

export function AnimatePanel() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const time = useMockup((s) => s.time);
  const anim = slide.anim;
  const set = (p: Partial<typeof anim>, key?: string) => setSlide((s) => ({ anim: { ...s.anim, ...p } }), key);
  const things: { id: string; label: string; text: boolean }[] = [
    ...slide.items.map((i, n) => ({ id: i.id, label: `${modelDef(i.device)?.label ?? frameDef(i.device)?.label ?? "Device"}${slide.items.length > 1 ? ` ${n + 1}` : ""}`, text: false })),
    ...slide.texts.map((t) => ({ id: t.id, label: t.text.slice(0, 22) || "Text", text: true })),
  ];
  const addKey = () => {
    const keys = anim.keys.length ? anim.keys : [{ ...slide.camera, t: 0, ease: "inOut" as const }];
    set({ keys: [...keys.filter((k) => Math.abs(k.t - time) > 0.05), { ...slide.camera, t: time, ease: "inOut" as const }].sort((a, b) => a.t - b.t) });
  };
  return (
    <div>
      <Section title="Clip">
        <Labeled label="Length">
          <Slider label="Length" min={1} max={30} step={0.5} value={anim.duration} onChange={(v) => set({ duration: v }, "ad")} format={(v) => `${v} s`} />
        </Labeled>
        <Row label="Frame rate">
          <Segmented value={String(anim.fps)} onChange={(v) => set({ fps: Number(v) as 30 | 60 })} options={[{ value: "30", label: "30" }, { value: "60", label: "60" }]} />
        </Row>
        <Switch label="Scroll long screenshots" hint="Tall pages scroll from top to bottom" checked={anim.scroll} onChange={(v) => set({ scroll: v })} />
      </Section>
      <Section title="Camera move">
        <div className="flex flex-wrap gap-1.5 py-1.5">
          {MOVES.map((mv) => (
            <button key={mv.id} type="button" onClick={() => set({ move: mv.id, keys: [] })} aria-pressed={anim.move === mv.id && !anim.keys.length} className={chip(anim.move === mv.id && !anim.keys.length)}>
              {mv.label}
            </button>
          ))}
        </div>
        <Stack label="Keyframes" hint="Set the camera, move the playhead, add another. Keyframes replace the move above.">
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={addKey} className={chip(false)}>
              <Plus className="mr-1 inline h-3 w-3" />
              Key at {time.toFixed(1)} s
            </button>
            {anim.keys.map((k, i) => (
              <span key={i} className="tabular flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[0.72rem] font-medium text-accent">
                {k.t.toFixed(1)} s
                <button type="button" onClick={() => set({ keys: anim.keys.filter((_, j) => j !== i) })} aria-label={`Remove key at ${k.t.toFixed(1)} s`} className="hover:text-bad">
                  ×
                </button>
              </span>
            ))}
          </div>
        </Stack>
      </Section>
      <Section title="Entrances">
        {things.map((th) => {
          const e = anim.enter[th.id] ?? { kind: "none" as EntranceKind, delay: 0, duration: 0.8 };
          const setE = (p: Partial<typeof e>, key?: string) => set({ enter: { ...anim.enter, [th.id]: { ...e, ...p } } }, key && `${key}-${th.id}`);
          return (
            <div key={th.id} className="py-1.5">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-[0.78rem] font-medium text-ink-2">{th.label}</span>
                <Select value={e.kind} onChange={(ev) => setE({ kind: ev.target.value as EntranceKind })} aria-label={`${th.label} entrance`} className="w-32">
                  {ENTRANCES.filter((x) => th.text || x.id !== "typewriter").map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.label}
                    </option>
                  ))}
                </Select>
              </div>
              {e.kind !== "none" && (
                <>
                  <Slider label="Delay" min={0} max={Math.max(0.5, anim.duration - 0.2)} step={0.05} value={e.delay} onChange={(v) => setE({ delay: v }, "ed")} format={(v) => `${v.toFixed(1)} s`} />
                  <Slider label="Duration" min={0.1} max={4} step={0.05} value={e.duration} onChange={(v) => setE({ duration: v }, "edu")} format={(v) => `${v.toFixed(1)} s`} />
                </>
              )}
            </div>
          );
        })}
        <button type="button" onClick={() => set({ enter: Object.fromEntries(things.map((th, i) => [th.id, { kind: th.text ? "rise" : "scale", delay: 0.15 + i * 0.18, duration: 0.9 }])) })} className="press mt-1 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink">
          <Sparkles className="h-3.5 w-3.5" /> Stagger everything in
        </button>
      </Section>
    </div>
  );
}

