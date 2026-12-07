import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AppWindow,
  ArrowRight,
  Blend,
  CaseUpper,
  Check,
  CircleDot,
  ChevronsUpDown,
  Film,
  Globe,
  Image as ImageIcon,
  ImagePlus,
  Italic,
  Laptop,
  LayoutGrid,
  Maximize,
  Minimize,
  Monitor,
  Moon,
  Palette,
  Plus,
  RectangleHorizontal,
  RectangleVertical,
  RotateCw,
  Shuffle,
  Smartphone,
  Sparkles,
  SquareDashed,
  StretchHorizontal,
  Tablet,
  Sun,
  Trash2,
  Watch,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useRef, useState, useSyncExternalStore } from "react";
import { STUDIO_SHADERS } from "@/engine/mockup/bgStudio";
import { MOTION_SHADERS } from "@/engine/mockup/bgMotion";
import { hsl, rng, toHsl } from "@/engine/mockup/color";
import { newShape } from "@/engine/mockup/defaults";
import { MODELS, getStudio3D, modelDef, type ModelGroup } from "@/engine/mockup/device3d";
import { FRAMES, frameDef } from "@/engine/mockup/frames";
import { getMedia, onMedia } from "@/engine/mockup/media";
import { shaderDef } from "@/engine/mockup/render";
import type { Background, Item, LightKind, OverlayId, ShaderFill, ShadowKind, ShapeKind, Slide, TextItem, Watermark } from "@/engine/mockup/types";
import { FONTS, type FontId } from "@/engine/fonts";
import { activeSlide, useMockup } from "@/state/mockupStudio";
import Toggle from "../ui/Toggle";
import { Adjust, Grid, Group, IconSeg, IconToggle, Knob, Popover, Tile, degs, pct } from "./kit";
import { crossfade } from "./motion";
import { deviceSlide, slideWith } from "./previews";
import { Swatch } from "./Swatch";
import { Thumb } from "./Thumb";

export function useSlide() {
  return useMockup((s) => activeSlide(s));
}

export function useSelected() {
  const slide = useSlide();
  const id = useMockup((s) => s.selected);
  return { slide, item: slide.items.find((i) => i.id === id) ?? null, text: slide.texts.find((t) => t.id === id) ?? null };
}

let mediaVersion = 0;
onMedia(() => mediaVersion++);
function useMediaVersion() {
  return useSyncExternalStore(onMedia, () => mediaVersion, () => 0);
}

const smallBtn = "press flex h-7 items-center gap-1 rounded-lg px-2 text-[0.72rem] font-medium text-mute hover:bg-sunken hover:text-ink disabled:opacity-40";

/** what to show when no device is picked: every device on the slide, to pick one */
function PickDevice() {
  const slide = useSlide();
  const select = useMockup((s) => s.select);
  const addItem = useMockup((s) => s.addItem);
  return (
    <Group title="Devices on this slide">
      {slide.items.length ? (
        <Grid cols={3}>
          {slide.items.map((it, n) => (
            <Tile key={it.id} onClick={() => select(it.id)} label={modelDef(it.device)?.label ?? frameDef(it.device)?.label ?? `Device ${n + 1}`} aspect="1/1">
              <Thumb slide={deviceSlide(slide, it, { rx: 0, ry: 0, rotate: 0, shadow: "none" }, { ratio: 1 })} height={80} />
            </Tile>
          ))}
        </Grid>
      ) : (
        <p className="pb-2 text-[0.78rem] text-mute">This slide has no device yet.</p>
      )}
      <button type="button" onClick={() => addItem("iphone-17-pro-max")} className="press mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink">
        <Plus className="h-4 w-4" /> Add a device
      </button>
    </Group>
  );
}

// ---------- device ----------

type Shelf = "all" | ModelGroup | "screens";
const SHELVES: { id: Shelf; label: string; icon: LucideIcon }[] = [
  { id: "all", label: "All", icon: LayoutGrid },
  { id: "iPhone", label: "Phones", icon: Smartphone },
  { id: "iPad", label: "Tablets", icon: Tablet },
  { id: "Mac", label: "Laptops", icon: Laptop },
  { id: "Watch", label: "Watches", icon: Watch },
  { id: "screens", label: "Screens", icon: Monitor },
];
const FRAME_ICON: Record<string, LucideIcon> = { screenshot: ImageIcon, browser: Globe, window: AppWindow };

interface Choice {
  id: string;
  label: string;
  shelf: Shelf;
  sub: string;
}
const CHOICES: Choice[] = [
  ...FRAMES.map((f) => ({ id: f.id, label: f.label, shelf: "screens" as Shelf, sub: f.kind === "screenshot" ? "Fits your picture" : f.kind === "browser" ? "Safari style" : "macOS window" })),
  ...MODELS.map((m) => ({ id: m.id, label: m.label, shelf: m.group as Shelf, sub: "3D model" })),
];

function DeviceGallery({ item, slide, onPick }: { item: Item; slide: Slide; onPick(id: string): void }) {
  const [shelf, setShelf] = useState<Shelf>("all");
  const list = CHOICES.filter((c) => shelf === "all" || c.shelf === shelf);
  return (
    <div className="flex max-h-[36rem] min-h-0 flex-col">
      <div className="flex gap-1 border-b border-line p-2" role="radiogroup" aria-label="Kind of device">
        {SHELVES.map((s) => (
          <button
            key={s.id}
            type="button"
            role="radio"
            aria-checked={shelf === s.id}
            title={s.label}
            onClick={() => setShelf(s.id)}
            className={`press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-[0.72rem] font-medium ${shelf === s.id ? "bg-sunken text-ink" : "text-mute hover:text-ink-2"}`}
          >
            <s.icon className="h-4 w-4" />
            {s.id === "all" && "All"}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        <Grid cols={2}>
          {list.map((c) => {
            const m = modelDef(c.id);
            const f = frameDef(c.id);
            const variant = m?.variants[0]?.id ?? f?.variants[0]?.id ?? "default";
            const failed = m && getStudio3D().peek(m.id) === "failed";
            return (
              <button key={c.id} type="button" onClick={() => onPick(c.id)} aria-pressed={item.device === c.id} className="press group flex flex-col overflow-hidden rounded-xl bg-sunken text-left ring-offset-2 ring-offset-surface aria-pressed:ring-2 aria-pressed:ring-accent hover:ring-1 hover:ring-faint">
                <span className="block px-3 pt-2.5">
                  <span className="block truncate text-[0.78rem] font-semibold text-ink">{c.label}</span>
                  <span className="block text-[0.66rem] text-faint">{failed ? "Not installed yet" : c.sub}</span>
                </span>
                <span className="block aspect-[4/3]">
                  <Thumb slide={deviceSlide(slide, item, { device: c.id, variant, landscape: false, rx: 0, ry: 0, rotate: 0, shadow: "hug" }, { size: c.shelf === "Mac" ? 0.95 : 0.82 })} height={110} />
                </span>
              </button>
            );
          })}
        </Grid>
      </div>
    </div>
  );
}

const SHADOWS: { id: ShadowKind; label: string }[] = [
  { id: "none", label: "None" },
  { id: "hug", label: "Hug" },
  { id: "spread", label: "Spread" },
  { id: "float", label: "Float" },
  { id: "adaptive", label: "Colour" },
  { id: "ambient", label: "Ambient" },
];

export function DeviceTab({ onPick }: { onPick(): void }) {
  const { slide, item } = useSelected();
  const setItem = useMockup((s) => s.setItem);
  const addItem = useMockup((s) => s.addItem);
  const [gallery, setGallery] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  useMediaVersion();

  if (!item) return <PickDevice />;

  const set = (p: Partial<Item>, key?: string) => setItem(item.id, p, key);
  const k = (n: string) => `${n}-${item.id}`;
  const model = modelDef(item.device);
  const frame = frameDef(item.device);
  const media = getMedia(item.media);
  const variants = model?.variants ?? frame?.variants ?? [];
  const name = model?.label ?? frame?.label ?? "Device";
  const Icon = model ? (SHELVES.find((s) => s.id === model.group)?.icon ?? Smartphone) : (FRAME_ICON[frame?.kind ?? ""] ?? ImageIcon);

  return (
    <div className="pb-3">
      <Group title="Device" aside={<button type="button" onClick={() => addItem(item.device)} className={smallBtn} title="Put another device on this slide"><Plus className="h-3.5 w-3.5" /> Add</button>}>
        <div className="relative">
          <button
            ref={anchor}
            type="button"
            onClick={() => setGallery(!gallery)}
            aria-expanded={gallery}
            className="press flex w-full items-center gap-2.5 rounded-xl bg-sunken p-1.5 pr-3 text-left ring-1 ring-transparent hover:ring-line"
          >
            <span className="block h-11 w-14 shrink-0 overflow-hidden rounded-lg bg-surface">
              <Thumb slide={deviceSlide(slide, item, { rx: 0, ry: 0, rotate: 0, shadow: "none" }, { ratio: 56 / 44, size: 0.9 })} height={44} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 truncate text-[0.82rem] font-semibold text-ink">
                <Icon className="h-3.5 w-3.5 shrink-0 text-mute" />
                {name}
              </span>
              <span className="block text-[0.7rem] text-faint">Change device</span>
            </span>
            <ChevronsUpDown className="h-4 w-4 shrink-0 text-faint" />
          </button>
          <Popover open={gallery} onClose={() => setGallery(false)} anchor={anchor} place="left" className="w-[min(25rem,calc(100vw-1.5rem))]">
            <DeviceGallery
              item={item}
              slide={slide}
              onPick={(id) => {
                const m = modelDef(id);
                const f = frameDef(id);
                crossfade();
                set({ device: id, variant: m?.variants[0]?.id ?? f?.variants[0]?.id ?? "default", landscape: m?.turns ? item.landscape : false });
                setGallery(false);
              }}
            />
          </Popover>
        </div>

        {model && variants.length > 1 && (
          <div className="flex flex-wrap gap-2 pt-3" role="radiogroup" aria-label="Colour">
            {variants.map((v) => (
              <button
                key={v.id}
                type="button"
                role="radio"
                aria-checked={item.variant === v.id}
                aria-label={v.label}
                title={v.label}
                onClick={() => (crossfade(), set({ variant: v.id }))}
                className={`press relative h-7 w-7 rounded-full ring-1 ring-black/15 ring-inset ${item.variant === v.id ? "outline-2 outline-offset-2 outline-accent" : ""}`}
                style={{ background: v.color || "conic-gradient(#3a3a3c, #8e8e93, #3a3a3c)" }}
              />
            ))}
          </div>
        )}

        {frame && variants.length > 1 && (
          <div className="pt-3">
            <Grid cols={3}>
              {variants.map((v) => (
                <Tile key={v.id} on={item.variant === v.id} onClick={() => (crossfade(), set({ variant: v.id }))} label={v.label}>
                  <Thumb slide={deviceSlide(slide, item, { variant: v.id, rx: 0, ry: 0, rotate: 0, shadow: "none" }, { size: 0.9 })} height={64} />
                </Tile>
              ))}
            </Grid>
          </div>
        )}

        {model?.turns && (
          <div className="pt-3">
            <IconSeg
              label="Orientation"
              value={item.landscape ? "land" : "port"}
              onChange={(v) => set({ landscape: v === "land" })}
              options={[
                { value: "port", label: "Portrait", icon: RectangleVertical },
                { value: "land", label: "Landscape", icon: RectangleHorizontal },
              ]}
            />
          </div>
        )}

        {frame && (frame.kind === "browser" || frame.kind === "window") && (
          <div className="space-y-1.5 pt-3">
            {frame.kind === "browser" && <input className={inputCls} value={item.browser.url} onChange={(e) => set({ browser: { ...item.browser, url: e.target.value } }, k("url"))} placeholder="Address" aria-label="Address" />}
            <input className={inputCls} value={item.browser.title} onChange={(e) => set({ browser: { ...item.browser, title: e.target.value } }, k("title"))} placeholder="Title" aria-label="Title" />
          </div>
        )}
        {frame?.kind === "screenshot" && <Knob label="Corners" min={0} max={0.2} step={0.002} value={item.radius} onChange={(v) => set({ radius: v }, k("radius"))} format={(v) => pct(v * 5)} reset={0.03} />}
      </Group>

      <Group title="Screen" aside={media && <button type="button" onClick={() => set({ media: null })} className={smallBtn} aria-label="Empty the screen"><Trash2 className="h-3.5 w-3.5" /></button>}>
        <div className="flex gap-2.5">
          <button type="button" onClick={onPick} className="press relative flex aspect-square w-[4.5rem] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-sunken ring-1 ring-line hover:ring-faint" aria-label="Choose a picture or video for this screen">
            {media ? media.kind === "image" ? <img src={media.url} alt="" className="h-full w-full object-cover" /> : <video src={media.url} muted className="h-full w-full object-cover" /> : <ImagePlus className="h-5 w-5 text-mute" />}
          </button>
          <div className="flex min-w-0 flex-1 flex-col justify-between">
            <div className="min-w-0">
              <p className="truncate text-[0.8rem] font-medium text-ink">{media ? media.name : "Empty screen"}</p>
              <p className="tabular truncate text-[0.7rem] text-faint">{media ? `${media.w} × ${media.h}${media.kind === "video" ? `, ${media.duration?.toFixed(1)} s` : ""}` : "Drop, paste or click"}</p>
            </div>
            <IconSeg
              compact
              label="Fit"
              value={item.fit}
              onChange={(v) => set({ fit: v })}
              options={[
                { value: "cover", label: "Fill the screen", icon: Maximize },
                { value: "contain", label: "Show it whole", icon: Minimize },
                { value: "fill", label: "Stretch", icon: StretchHorizontal },
              ]}
            />
          </div>
        </div>
        {item.fit === "cover" && media && media.h / media.w > 2.4 && <Knob label="Scroll" min={0} max={1} step={0.005} value={item.pan} onChange={(v) => set({ pan: v }, k("pan"))} format={pct} reset={0} />}
      </Group>

      <Group title="Shadow">
        <Grid cols={3}>
          {SHADOWS.map((s) => (
            <Tile key={s.id} on={item.shadow === s.id} onClick={() => (crossfade(), set({ shadow: s.id }))} label={s.label}>
              <Thumb slide={deviceSlide(slide, item, { shadow: s.id, shadowOpacity: Math.max(0.8, item.shadowOpacity), rx: 0, ry: 0, rotate: 0 }, { bg: "keep", size: 0.62 })} height={64} />
            </Tile>
          ))}
        </Grid>
        {item.shadow !== "none" && <Knob label="Strength" min={0} max={1.5} value={item.shadowOpacity} onChange={(v) => set({ shadowOpacity: v }, k("shadow"))} format={pct} reset={1} />}
      </Group>

      <Group title="Finish">
        <Knob label="Glass shine" min={0} max={1} value={item.glare} onChange={(v) => set({ glare: v }, k("glare"))} format={pct} reset={0.35} />
        <Knob label="Floor reflection" min={0} max={1} value={item.reflection} onChange={(v) => set({ reflection: v }, k("refl"))} format={pct} reset={0} />
        {frame && <Knob label="Thickness" min={0} max={1} value={item.depth} onChange={(v) => set({ depth: v }, k("depth"))} format={pct} reset={0.5} />}
        <Knob label="Opacity" min={0} max={1} value={item.opacity} onChange={(v) => set({ opacity: v }, k("opacity"))} format={pct} reset={1} />
      </Group>

      {model && (
        <p className="px-4 pt-2 text-[0.66rem] leading-snug text-faint">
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
    </div>
  );
}

const inputCls = "h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.8rem] text-ink transition-colors placeholder:text-faint hover:border-faint focus:border-accent";

// ---------- backdrop ----------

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
const shaderBg = (base: Background, id: string): Background => ({ ...base, kind: "shader", shader: fillFrom(id) });

/** colours that sit together, built around a hue, light or dark */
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

type BgTab = "studio" | "motion" | "gradient" | "solid" | "image" | "none";

export function BackdropTab({ onPickImage }: { onPickImage(): void }) {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const selected = useMockup((s) => s.selected);
  const bg = slide.bg;
  const initial: BgTab = bg.kind === "shader" ? (STUDIO_SHADERS.some((d) => d.id === bg.shader.id) ? "studio" : "motion") : bg.kind === "transparent" ? "none" : bg.kind;
  const [tab, setTab] = useState<BgTab>(initial);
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
    if (tab !== "motion") setTab("studio");
    set({ kind: "shader", shader: { ...fillFrom(d.id), colors: harmony(seed), params: d.params.map((p) => (p.label === "Variation" ? r() : p.value)), time: r() * 20 } });
  };
  const magic = () => {
    if (!palette) return;
    if (bg.kind === "shader") set({ shader: { ...bg.shader, colors: harmony(Math.random() * 1e6, palette) } });
    else {
      setTab("gradient");
      set({ kind: "gradient", gradient: { type: "linear", angle: 135, stops: [[palette[0]!, 0], [palette[1] ?? palette[0]!, 1]] } });
    }
  };

  // most families hold one or two looks, so one grid ordered by family reads better than a header each
  const gallery = (defs: typeof STUDIO_SHADERS) => {
    const cats = [...new Set(defs.map((d) => d.cat))];
    return (
      <Group title="Looks">
        <Grid cols={3}>
          {cats.flatMap((c) =>
            defs
              .filter((d) => d.cat === c)
              .map((d) => (
                <Tile key={d.id} on={bg.kind === "shader" && bg.shader.id === d.id} onClick={() => (crossfade(), set(shaderBg(bg, d.id)))} label={d.label} title={`${d.label}, ${c}`}>
                  <Swatch bg={shaderBg(bg, d.id)} />
                </Tile>
              )),
          )}
        </Grid>
      </Group>
    );
  };

  return (
    <div className="pb-3">
      <Group>
        <IconSeg
          label="Kind of backdrop"
          value={tab}
          onChange={(v) => {
            setTab(v);
            if (v === "none") set({ kind: "transparent" });
          }}
          options={[
            { value: "studio", label: "Studio", icon: Sparkles },
            { value: "motion", label: "Motion", icon: Film },
            { value: "gradient", label: "Gradient", icon: Blend },
            { value: "solid", label: "Colour", icon: Palette },
            { value: "image", label: "Photo", icon: ImageIcon },
            { value: "none", label: "None", icon: SquareDashed },
          ]}
        />
        <div className="flex gap-1.5 pt-2">
          <button type="button" onClick={shuffle} className="press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-sunken text-[0.76rem] font-medium text-ink-2 hover:text-ink" title="A random look and palette">
            <Shuffle className="h-3.5 w-3.5" /> Surprise me
          </button>
          <button type="button" onClick={magic} disabled={!palette} className="press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-sunken text-[0.76rem] font-medium text-ink-2 hover:text-ink disabled:opacity-40" title="Colours taken from the picture on the screen">
            <Sparkles className="h-3.5 w-3.5" /> Match screen
          </button>
        </div>
      </Group>

      {tab === "studio" && gallery(STUDIO_SHADERS)}
      {tab === "motion" && gallery(MOTION_SHADERS)}
      {tab === "gradient" && (
        <Group title="Gradients">
          <Grid cols={6} className="gap-y-2">
            {GRADIENTS.map((stops, i) => {
              const on = bg.kind === "gradient" && JSON.stringify(bg.gradient.stops) === JSON.stringify(stops);
              return (
                <Tile key={i} on={on} aspect="1/1" title={`Gradient ${i + 1}`} onClick={() => (crossfade(), set({ kind: "gradient", gradient: { ...bg.gradient, stops } }))}>
                  <Swatch bg={{ ...bg, kind: "gradient", gradient: { ...bg.gradient, stops } }} />
                </Tile>
              );
            })}
          </Grid>
          {bg.kind === "gradient" && (
            <div className="pt-3">
              <div className="flex gap-1.5">
                {bg.gradient.stops.map(([col], i) => (
                  <label key={i} className="press relative h-8 flex-1 cursor-pointer rounded-lg ring-1 ring-black/10 ring-inset" style={{ background: col }} title={`Colour ${i + 1}`}>
                    <input type="color" value={col} onChange={(e) => set({ gradient: { ...bg.gradient, stops: bg.gradient.stops.map((s, j) => (j === i ? [e.target.value, s[1]] : s)) } }, `g-c${i}`)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`Colour ${i + 1}`} />
                  </label>
                ))}
              </div>
              <div className="pt-2">
                <IconSeg
                  compact
                  label="Gradient shape"
                  value={bg.gradient.type}
                  onChange={(v) => set({ gradient: { ...bg.gradient, type: v } })}
                  options={[
                    { value: "linear", label: "Linear", icon: ArrowRight },
                    { value: "radial", label: "Radial", icon: CircleDot },
                    { value: "conic", label: "Conic", icon: RotateCw },
                  ]}
                />
              </div>
              {bg.gradient.type !== "radial" && <Knob label="Angle" min={0} max={360} step={1} value={bg.gradient.angle} onChange={(v) => set({ gradient: { ...bg.gradient, angle: v } }, "g-angle")} format={degs} reset={135} />}
            </div>
          )}
        </Group>
      )}
      {tab === "solid" && (
        <Group title="Colours">
          <Grid cols={8} className="gap-y-2">
            {SOLIDS.map((c) => (
              <button key={c} type="button" onClick={() => (crossfade(), set({ kind: "solid", color: c }))} aria-pressed={bg.kind === "solid" && bg.color === c} className={`press aspect-square rounded-lg ring-inset ${bg.kind === "solid" && bg.color === c ? "ring-2 ring-accent" : "ring-1 ring-black/10"}`} style={{ background: c }} aria-label={c} />
            ))}
            <label className="press relative aspect-square cursor-pointer overflow-hidden rounded-lg bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] ring-1 ring-black/10" title="Any colour">
              <input type="color" value={bg.color} onChange={(e) => set({ kind: "solid", color: e.target.value }, "solid")} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Any colour" />
            </label>
          </Grid>
          {palette && (
            <>
              <p className="pt-3 pb-1.5 text-[0.72rem] font-medium text-faint">From your screen</p>
              <div className="flex gap-1.5">
                {palette.map((c) => (
                  <button key={c} type="button" onClick={() => set({ kind: "solid", color: c })} className="press h-7 w-7 rounded-full ring-1 ring-black/10" style={{ background: c }} aria-label={c} />
                ))}
              </div>
            </>
          )}
        </Group>
      )}
      {tab === "image" && (
        <Group title="Photo or video">
          <button type="button" onClick={onPickImage} className="press flex aspect-video w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-dashed border-line text-[0.78rem] text-mute hover:border-faint hover:text-ink">
            {bg.kind === "image" && getMedia(bg.image) ? (
              <img src={getMedia(bg.image)!.url} alt="" className="h-full w-full object-cover" />
            ) : (
              <>
                <ImagePlus className="h-5 w-5" />
                Choose a photo or video
              </>
            )}
          </button>
          {bg.kind === "image" && (
            <div className="pt-2">
              <IconSeg
                compact
                label="Fit"
                value={bg.imageFit === "contain" ? "contain" : "cover"}
                onChange={(v) => set({ imageFit: v })}
                options={[
                  { value: "cover", label: "Fill", icon: Maximize },
                  { value: "contain", label: "Show it whole", icon: Minimize },
                ]}
              />
            </div>
          )}
        </Group>
      )}
      {tab === "none" && <p className="px-4 pt-2 text-[0.78rem] text-mute">No backdrop: PNG and WebP keep the background see-through.</p>}

      {bg.kind === "shader" && def && (tab === "studio" || tab === "motion") && (
        <>
          <Group title="Colours">
            <div className="flex gap-1.5">
              {bg.shader.colors.map((c, i) => (
                <label key={i} className="press relative h-8 flex-1 cursor-pointer rounded-lg ring-1 ring-black/10 ring-inset" style={{ background: c }} title={`Colour ${i + 1}`}>
                  <input type="color" value={c} onChange={(e) => set({ shader: { ...bg.shader, colors: bg.shader.colors.map((x, j) => (j === i ? e.target.value : x)) } }, `sc${i}`)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`Colour ${i + 1}`} />
                </label>
              ))}
            </div>
          </Group>
          <Adjust label={`Adjust ${def.label}`}>
            {def.params.map((p, i) => (
              <Knob key={p.label} label={p.label} min={0} max={1} step={0.005} value={bg.shader.params[i] ?? p.value} onChange={(v) => set({ shader: { ...bg.shader, params: def.params.map((q, j) => (j === i ? v : (bg.shader.params[j] ?? q.value))) } }, `sp${i}`)} format={pct} reset={p.value} />
            ))}
            <Knob label="Scale" min={0.3} max={3} value={bg.shader.scale} onChange={(v) => set({ shader: { ...bg.shader, scale: v } }, "ss")} format={(v) => `${v.toFixed(2)}×`} reset={1} />
            <Knob label="Moment" min={0} max={60} step={0.05} value={bg.shader.time} onChange={(v) => set({ shader: { ...bg.shader, time: v } }, "st")} format={(v) => `${v.toFixed(1)} s`} reset={2} />
            <Knob label="Speed in videos" min={0} max={3} value={bg.shader.speed} onChange={(v) => set({ shader: { ...bg.shader, speed: v } }, "sv")} format={(v) => `${v.toFixed(2)}×`} reset={1} />
          </Adjust>
        </>
      )}

      {bg.kind !== "transparent" && (
        <Adjust label="Blur, grain and tone">
          <Knob label="Blur" min={0} max={1} value={bg.blur} onChange={(v) => set({ blur: v }, "blur")} format={pct} reset={0} />
          <Knob label="Grain" min={0} max={1} value={bg.noise} onChange={(v) => set({ noise: v }, "noise")} format={pct} reset={0} />
          <Knob label="Darker or lighter" min={-1} max={1} value={bg.tone} onChange={(v) => set({ tone: v }, "tone")} format={(v) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}`} reset={0} />
        </Adjust>
      )}
    </div>
  );
}

// ---------- scene ----------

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
const SHAPES: ShapeKind[] = ["sphere", "torus", "cube", "pill", "blob", "cone", "star", "ring", "capsule", "wave"];
const WM_POS: Watermark["pos"][] = ["tl", "tc", "tr", "bl", "bc", "br"];
const WM_NAME: Record<Watermark["pos"], string> = { tl: "Top left", tc: "Top centre", tr: "Top right", bl: "Bottom left", bc: "Bottom centre", br: "Bottom right" };

export function SceneTab() {
  const slide = useSlide();
  const setSlide = useMockup((s) => s.setSlide);
  const { fx, light, watermark: wm } = slide;
  const setFx = (p: Partial<typeof fx>, key?: string) => setSlide((s) => ({ fx: { ...s.fx, ...p } }), key);
  const setLight = (p: Partial<typeof light>, key?: string) => setSlide((s) => ({ light: { ...s.light, ...p } }), key);
  const setWm = (p: Partial<typeof wm>, key?: string) => setSlide((s) => ({ watermark: { ...s.watermark, ...p } }), key);
  const colors = useMemo<[string, string]>(() => (slide.bg.kind === "shader" ? [slide.bg.shader.colors[1] ?? "#7b6cf6", slide.bg.shader.colors[2] ?? "#c2185b"] : ["#8fb8ff", "#c3a6ff"]), [slide.bg]);
  // the previews leave out texts, so a busy slide still reads at this size
  const quiet = useMemo(() => ({ ...slide, texts: [], watermark: { ...slide.watermark, on: false } }), [slide]);
  const ratio = `${slide.w}/${slide.h}`;

  return (
    <div className="pb-3">
      <Group title="Light">
        <Grid cols={3}>
          {LIGHTS.map((l) => (
            <Tile key={l.id} aspect={ratio} on={light.kind === l.id} onClick={() => (crossfade(), setLight({ kind: l.id }))} label={l.label}>
              <Thumb slide={slideWith(quiet, { light: { ...light, kind: l.id, intensity: Math.max(0.6, light.intensity) } })} height={60} />
            </Tile>
          ))}
        </Grid>
        {light.kind !== "none" && (
          <>
            <Knob label="Intensity" min={0} max={1.5} value={light.intensity} onChange={(v) => setLight({ intensity: v }, "li")} format={pct} reset={0.7} />
            <Adjust label="Place the light">
              <Knob label="Across" min={0} max={1} step={0.005} value={light.x} onChange={(v) => setLight({ x: v }, "lx")} format={pct} reset={0.3} />
              <Knob label="Down" min={0} max={1} step={0.005} value={light.y} onChange={(v) => setLight({ y: v }, "ly")} format={pct} reset={0.2} />
              <Knob label="Size" min={0.1} max={2} value={light.size} onChange={(v) => setLight({ size: v }, "ls")} format={pct} reset={0.7} />
              <Knob label="Beam" min={0} max={1} value={light.shape} onChange={(v) => setLight({ shape: v }, "lb")} format={pct} reset={0} />
              <Knob label="Rotate" min={-180} max={180} step={1} value={light.rotate} onChange={(v) => setLight({ rotate: v }, "lr")} format={degs} reset={0} />
              <Knob label="Grain" min={0} max={1} value={light.noise} onChange={(v) => setLight({ noise: v }, "ln")} format={pct} reset={0} />
            </Adjust>
          </>
        )}
      </Group>

      <Group title="Cast shadows">
        <Grid cols={3}>
          {OVERLAYS.map((o) => (
            <Tile key={o.id} aspect={ratio} on={fx.overlay === o.id} onClick={() => (crossfade(), setFx({ overlay: o.id }))} label={o.label}>
              <Thumb slide={slideWith(quiet, { fx: { ...fx, overlay: o.id, overlayOpacity: Math.max(0.45, fx.overlayOpacity) } })} height={60} />
            </Tile>
          ))}
        </Grid>
        {fx.overlay !== "none" && (
          <>
            <div className="pt-2">
              <IconSeg
                compact
                label="Falls as"
                value={fx.overlayBlend}
                onChange={(v) => setFx({ overlayBlend: v })}
                options={[
                  { value: "multiply", label: "Shadow", icon: Moon },
                  { value: "screen", label: "Light", icon: Sun },
                ]}
              />
            </div>
            <Knob label="Strength" min={0} max={1} value={fx.overlayOpacity} onChange={(v) => setFx({ overlayOpacity: v }, "ovo")} format={pct} reset={0.35} />
            <Knob label="Angle" min={-90} max={90} step={1} value={fx.overlayAngle} onChange={(v) => setFx({ overlayAngle: v }, "ova")} format={degs} reset={-20} />
            <Knob label="Scale" min={0.4} max={3} value={fx.overlayScale} onChange={(v) => setFx({ overlayScale: v }, "ovs")} format={(v) => `${v.toFixed(2)}×`} reset={1} />
          </>
        )}
      </Group>

      <Group title="Shapes">
        <Grid cols={5} className="gap-y-2">
          {SHAPES.map((k) => (
            <Tile key={k} aspect="1/1" title={`Add a ${k}`} onClick={() => setFx({ shapes: [...fx.shapes, newShape(k, colors)] })}>
              <Thumb slide={{ ...quiet, w: 120, h: 120, items: [], light: { ...light, kind: "none" }, fx: { ...fx, overlay: "none", shapes: [{ ...newShape(k, colors), id: `pv-${k}`, x: 0.5, y: 0.5, size: 0.62 }] } }} height={44} />
            </Tile>
          ))}
        </Grid>
        {fx.shapes.map((sh) => {
          const setSh = (p: Partial<typeof sh>, key?: string) => setFx({ shapes: fx.shapes.map((x) => (x.id === sh.id ? { ...x, ...p } : x)) }, key && `${key}-${sh.id}`);
          return (
            <div key={sh.id} className="mt-2 rounded-xl bg-sunken/60 p-2">
              <div className="flex items-center gap-2 pb-1">
                <span className="text-[0.76rem] font-medium text-ink capitalize">{sh.kind}</span>
                {sh.colors.map((c, i) => (
                  <label key={i} className="relative h-5 w-5 cursor-pointer rounded-full ring-1 ring-black/10" style={{ background: c }}>
                    <input type="color" value={c} onChange={(e) => setSh({ colors: (i ? [sh.colors[0], e.target.value] : [e.target.value, sh.colors[1]]) as [string, string] }, `shc${i}`)} className="absolute inset-0 opacity-0" aria-label={`Shape colour ${i + 1}`} />
                  </label>
                ))}
                <button type="button" onClick={() => setSh({ front: !sh.front })} className="press ml-auto rounded-md bg-surface px-2 py-0.5 text-[0.7rem] font-medium text-ink-2">
                  {sh.front ? "In front" : "Behind"}
                </button>
                <button type="button" onClick={() => setFx({ shapes: fx.shapes.filter((x) => x.id !== sh.id) })} className={smallBtn} aria-label="Remove shape">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <Knob label="Size" min={0.02} max={1} step={0.005} value={sh.size} onChange={(v) => setSh({ size: v }, "shs")} format={pct} />
              <Knob label="Across" min={-0.2} max={1.2} step={0.005} value={sh.x} onChange={(v) => setSh({ x: v }, "shx")} format={pct} />
              <Knob label="Down" min={-0.2} max={1.2} step={0.005} value={sh.y} onChange={(v) => setSh({ y: v }, "shy")} format={pct} />
              <Knob label="Blur" min={0} max={1} value={sh.blur} onChange={(v) => setSh({ blur: v }, "shb")} format={pct} reset={0} />
            </div>
          );
        })}
      </Group>

      <Group title="Watermark" aside={<Toggle label="Watermark" checked={wm.on} onChange={(v) => setWm({ on: v })} />}>
        {wm.on && (
          <>
            <input className={inputCls} value={wm.text} onChange={(e) => setWm({ text: e.target.value }, "wmt")} aria-label="Watermark text" />
            <div className="pt-2.5">
              <Grid cols={4}>
                {(["default", "shadow", "glass", "badge"] as const).map((st) => (
                  <Tile key={st} on={wm.style === st} onClick={() => setWm({ style: st })} label={st === "default" ? "Plain" : st[0]!.toUpperCase() + st.slice(1)} aspect="3/2">
                    <Thumb slide={{ ...quiet, w: 300, h: 200, items: [], fx: { ...fx, overlay: "none", shapes: [] }, light: { ...light, kind: "none" }, watermark: { ...wm, on: true, style: st, pos: "bc", size: 0.12, inset: 0.32, text: wm.text.slice(0, 14) } }} height={40} />
                  </Tile>
                ))}
              </Grid>
            </div>
            <div className="flex items-start gap-3 pt-3">
              <div role="radiogroup" aria-label="Where" className="grid aspect-[4/3] w-24 shrink-0 grid-cols-3 grid-rows-2 gap-1 rounded-lg bg-sunken p-1.5 ring-1 ring-line">
                {WM_POS.map((p) => (
                  <button key={p} type="button" role="radio" aria-checked={wm.pos === p} aria-label={WM_NAME[p]} title={WM_NAME[p]} onClick={() => setWm({ pos: p })} className={`press flex rounded-[4px] p-1 hover:bg-surface ${p[0] === "t" ? "items-start" : "items-end"} ${p[1] === "l" ? "justify-start" : p[1] === "c" ? "justify-center" : "justify-end"}`}>
                    <span className={`h-1.5 w-3 rounded-full ${wm.pos === p ? "bg-accent" : "bg-faint/60"}`} />
                  </button>
                ))}
              </div>
              <div className="min-w-0 flex-1 space-y-2">
                <IconSeg
                  compact
                  label="Theme"
                  value={wm.theme}
                  onChange={(v) => setWm({ theme: v })}
                  options={[
                    { value: "light", label: "Light", icon: Sun },
                    { value: "dark", label: "Dark", icon: Moon },
                  ]}
                />
                <Knob label="Size" min={0.01} max={0.06} step={0.001} value={wm.size} onChange={(v) => setWm({ size: v }, "wms")} format={(v) => pct(v / 0.06)} reset={0.022} />
              </div>
            </div>
          </>
        )}
      </Group>
    </div>
  );
}

// ---------- text ----------

const TEXT_PRESETS: { label: string; t: Partial<TextItem>; sample: string; css: React.CSSProperties }[] = [
  { label: "Headline", t: { text: "Your headline", size: 0.06, weight: 700, y: 0.13 }, sample: "Headline", css: { fontSize: 17, fontWeight: 700 } },
  { label: "Subtitle", t: { text: "A short line about what it does", size: 0.024, weight: 500, y: 0.21, shadow: 0 }, sample: "A short line", css: { fontSize: 11, fontWeight: 500 } },
  { label: "Badge", t: { text: "New", size: 0.018, weight: 600, y: 0.07, pill: "#ffffff", color: "#111114", shadow: 0, width: 0.3 }, sample: "New", css: { fontSize: 10, fontWeight: 600, background: "#fff", color: "#111", padding: "2px 9px", borderRadius: 99 } },
  { label: "Caption", t: { text: "Caption", size: 0.02, weight: 500, y: 0.92, shadow: 0, opacity: 0.8 }, sample: "Caption", css: { fontSize: 10, fontWeight: 500, opacity: 0.75 } },
  { label: "Big & bold", t: { text: "Ship faster", size: 0.09, weight: 900, y: 0.14, tracking: -0.04, upper: true }, sample: "BOLD", css: { fontSize: 19, fontWeight: 900, letterSpacing: "-0.04em" } },
  { label: "Handwritten", t: { text: "made with love", font: "hand", size: 0.05, weight: 700, y: 0.14, shadow: 0 }, sample: "hello", css: { fontSize: 18, fontWeight: 700, fontFamily: FONTS.hand.family } },
];

const WEIGHTS: { w: number; label: string }[] = [
  { w: 300, label: "Light" },
  { w: 500, label: "Medium" },
  { w: 700, label: "Bold" },
  { w: 900, label: "Black" },
];

export function TextTab() {
  const { slide, text } = useSelected();
  const addText = useMockup((s) => s.addText);
  const setText = useMockup((s) => s.setText);
  const select = useMockup((s) => s.select);
  const removeSelected = useMockup((s) => s.removeSelected);
  const set = (p: Partial<TextItem>, key?: string) => text && setText(text.id, p, key && `${key}-${text.id}`);
  const dark = slide.bg.kind === "solid" && /^#(f|e|d)/i.test(slide.bg.color);

  return (
    <div className="pb-3">
      <Group title="Add text">
        <Grid cols={3}>
          {TEXT_PRESETS.map((p) => (
            <Tile key={p.label} onClick={() => addText(p.t)} label={p.label} aspect="3/2">
              <span className={`absolute inset-0 flex items-center justify-center ${dark ? "bg-[#eceef2] text-[#111]" : "bg-[#1b1e26] text-white"}`}>
                <span style={{ fontFamily: FONTS.outfit.family, ...p.css }}>{p.sample}</span>
              </span>
            </Tile>
          ))}
        </Grid>
      </Group>

      {slide.texts.length > 0 && (
        <Group title="On this slide">
          <div className="flex flex-col gap-1">
            {slide.texts.map((t) => (
              <button key={t.id} type="button" onClick={() => select(t.id)} aria-pressed={t.id === text?.id} className={`press flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[0.78rem] ${t.id === text?.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}>
                <span className="min-w-0 flex-1 truncate" style={{ fontFamily: FONTS[t.font].family }}>
                  {t.text || "Empty"}
                </span>
                {t.id === text?.id && <Check className="h-3.5 w-3.5 shrink-0" />}
              </button>
            ))}
          </div>
        </Group>
      )}

      {!text ? (
        slide.texts.length > 0 && <p className="px-4 pt-2 text-[0.78rem] text-mute">Pick a text above or click one on the canvas.</p>
      ) : (
        <>
          <Group title="Edit" aside={<button type="button" onClick={removeSelected} className={`${smallBtn} hover:text-bad`} aria-label="Delete text"><Trash2 className="h-3.5 w-3.5" /></button>}>
            <textarea className={`${inputCls} h-auto min-h-16 py-2`} rows={2} value={text.text} onChange={(e) => set({ text: e.target.value }, "txt")} aria-label="Text" />
            <div className="flex gap-1 pt-2">
              <IconToggle on={text.align === "left"} onClick={() => set({ align: "left" })} icon={AlignLeft} label="Align left" />
              <IconToggle on={text.align === "center"} onClick={() => set({ align: "center" })} icon={AlignCenter} label="Centre" />
              <IconToggle on={text.align === "right"} onClick={() => set({ align: "right" })} icon={AlignRight} label="Align right" />
              <span className="w-1.5" />
              <IconToggle on={text.italic} onClick={() => set({ italic: !text.italic })} icon={Italic} label="Italic" />
              <IconToggle on={text.upper} onClick={() => set({ upper: !text.upper })} icon={CaseUpper} label="Capitals" />
              <IconToggle on={text.pill !== null} onClick={() => set({ pill: text.pill ? null : "#ffffff", color: text.pill ? text.color : "#111114" })} icon={RectangleHorizontal} label="Pill behind" />
            </div>
            <Knob label="Size" min={0.008} max={0.2} step={0.001} value={text.size} onChange={(v) => set({ size: v }, "ts")} format={(v) => pct(v * 10)} />
          </Group>

          <Group title="Font">
            <Grid cols={2} className="gap-y-1.5">
              {(Object.keys(FONTS) as FontId[]).map((f) => (
                <button key={f} type="button" onClick={() => set({ font: f })} aria-pressed={text.font === f} className={`press flex h-10 items-center justify-center rounded-lg text-[1rem] ${text.font === f ? "bg-accent-soft text-accent ring-1 ring-accent" : "bg-sunken text-ink-2 hover:text-ink"}`} style={{ fontFamily: FONTS[f].family }}>
                  {FONTS[f].label}
                </button>
              ))}
            </Grid>
            <div className="grid grid-cols-4 gap-1 pt-2" role="radiogroup" aria-label="Weight">
              {WEIGHTS.map((w) => (
                <button key={w.w} type="button" role="radio" aria-checked={text.weight === w.w} onClick={() => set({ weight: w.w })} className={`press h-8 rounded-lg text-[0.74rem] ${text.weight === w.w ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`} style={{ fontWeight: w.w }}>
                  {w.label}
                </button>
              ))}
            </div>
          </Group>

          <Group title="Colour">
            <div className="flex items-center gap-1.5">
              {["#ffffff", "#111114", "#f2c94c", "#8fb8ff", "#ff8fab", "#7bc8a4"].map((c) => (
                <button key={c} type="button" onClick={() => set({ color: c, color2: null })} aria-label={c} aria-pressed={text.color === c && !text.color2} className={`press h-7 w-7 rounded-full ring-1 ring-black/15 ring-inset ${text.color === c && !text.color2 ? "outline-2 outline-offset-2 outline-accent" : ""}`} style={{ background: c }} />
              ))}
              <label className="press relative h-7 w-7 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] ring-1 ring-black/10" title="Any colour">
                <input type="color" value={text.color} onChange={(e) => set({ color: e.target.value }, "tc")} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Any colour" />
              </label>
              <button
                type="button"
                onClick={() => set({ color2: text.color2 ? null : "#8fb8ff" })}
                aria-pressed={text.color2 !== null}
                title="Gradient fill"
                className={`press ml-auto flex h-7 items-center gap-1.5 rounded-lg px-2 text-[0.72rem] font-medium ${text.color2 ? "bg-accent-soft text-accent" : "bg-sunken text-mute hover:text-ink"}`}
              >
                <Blend className="h-3.5 w-3.5" /> Gradient
              </button>
            </div>
            {text.color2 && (
              <div className="flex gap-1.5 pt-2">
                {[text.color, text.color2].map((c, i) => (
                  <label key={i} className="press relative h-8 flex-1 cursor-pointer rounded-lg ring-1 ring-black/10 ring-inset" style={{ background: c }}>
                    <input type="color" value={c} onChange={(e) => set(i ? { color2: e.target.value } : { color: e.target.value }, `tc${i}`)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`Gradient colour ${i + 1}`} />
                  </label>
                ))}
              </div>
            )}
            {text.pill && (
              <div className="flex items-center gap-2 pt-2 text-[0.74rem] text-ink-2">
                <label className="press relative h-7 w-10 cursor-pointer rounded-lg ring-1 ring-black/10 ring-inset" style={{ background: text.pill }}>
                  <input type="color" value={text.pill} onChange={(e) => set({ pill: e.target.value }, "tp")} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pill colour" />
                </label>
                Pill colour
              </div>
            )}
          </Group>

          <Adjust label="Spacing and effects">
            <Knob label="Wrap width" min={0.1} max={1} step={0.005} value={text.width} onChange={(v) => set({ width: v }, "twd")} format={pct} reset={0.8} />
            <Knob label="Letter spacing" min={-0.1} max={0.4} step={0.005} value={text.tracking} onChange={(v) => set({ tracking: v }, "ttr")} format={(v) => v.toFixed(2)} reset={-0.02} />
            <Knob label="Line height" min={0.8} max={2} value={text.leading} onChange={(v) => set({ leading: v }, "tl")} format={(v) => v.toFixed(2)} reset={1.1} />
            <Knob label="Shadow" min={0} max={1} value={text.shadow} onChange={(v) => set({ shadow: v }, "tsh")} format={pct} reset={0.2} />
            <Knob label="Rotate" min={-180} max={180} step={0.5} value={text.rotate} onChange={(v) => set({ rotate: v }, "tr")} format={degs} reset={0} />
            <Knob label="Opacity" min={0} max={1} value={text.opacity} onChange={(v) => set({ opacity: v }, "to")} format={pct} reset={1} />
          </Adjust>
        </>
      )}
    </div>
  );
}
