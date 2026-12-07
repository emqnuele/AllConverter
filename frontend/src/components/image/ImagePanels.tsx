import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowUpRight,
  Bold,
  Circle,
  Copy,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  Link2Off,
  MapPin,
  Minus,
  MousePointer2,
  Pencil,
  Plus,
  RotateCcw,
  RotateCw,
  Square,
  Trash2,
  Type,
  Wand2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FONTS, ensureFonts, type FontId } from "@/engine/fonts";
import {
  DEFAULT_EDIT,
  FILTERS,
  NO_ADJUST,
  autoAdjust,
  finalSize,
  histogram,
  orientedSize,
  RenderCache,
  renderEdit,
  type Adjust,
  type Background,
  type FilterId,
  type Frame,
  type ImageEdit,
  type Region,
  type Resize,
  type ResizeMode,
  type RetouchKind,
  type SelectAction,
  type StrokeKind,
  type TextLayer,
  type Watermark,
} from "@/engine/imageEdit";
import { SHADERS, defaultLook, shaderDef } from "@/engine/shaderBackdrops";
import { EMPTY_PER, useImageStudio } from "@/state/imageStudio";
import { AnimatedBackgrounds, STILL_AT } from "../ShaderBackgrounds";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import Toggle from "../ui/Toggle";
import { ColorField, NumberField, Note, PositionPicker, Row, Slider, Stack, Switch, inputClass } from "../pdf/panels/ui";
import { centred } from "./CropOverlay";
import { MODE_ICON } from "./RegionOverlay";
import type { Preview } from "./preview";

export const chip = (on: boolean) =>
  `press rounded-lg px-2.5 py-1.5 text-[0.76rem] font-medium transition-colors ${on ? "bg-accent-soft text-accent ring-1 ring-accent/30" : "bg-sunken text-ink-2 hover:text-ink"}`;

const iconBtn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";
const linkBtn = "press text-[0.76rem] font-medium text-accent hover:underline";

export function useActive() {
  const id = useImageStudio((s) => s.activeId);
  const img = useImageStudio((s) => s.images.find((i) => i.id === s.activeId) ?? null);
  const shared = useImageStudio((s) => s.now.shared);
  const per = useImageStudio((s) => (s.activeId && s.now.per[s.activeId]) || EMPTY_PER);
  const edit = useMemo<ImageEdit>(() => ({ ...shared, ...per }), [shared, per]);
  return { id, img, edit };
}

function BatchNote({ what = "This setting" }: { what?: string }) {
  const n = useImageStudio((s) => s.images.length);
  if (n < 2) return null;
  return <Note>{what} applies to all {n} images.</Note>;
}

/** A titled block of controls inside a panel. */
export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="border-t border-line py-3 first:border-t-0 first:pt-1">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <h3 className="text-[0.8rem] font-semibold text-ink">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A slider with its name on the left; double-click puts it back. */
export function Dial({ label, value, min, max, step = 1, onChange, reset = 0, unit = "", signed = false }: { label: string; value: number; min: number; max: number; step?: number; onChange(v: number): void; reset?: number; unit?: string; signed?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-[3px]" onDoubleClick={() => onChange(reset)} title="Double-click to reset">
      <span className={`w-[5.2rem] shrink-0 text-[0.78rem] ${value !== reset ? "font-medium text-ink" : "text-ink-2"}`}>{label}</span>
      <div className="min-w-0 flex-1">
        <Slider label={label} min={min} max={max} step={step} value={value} onChange={onChange} format={(v) => `${signed && v > 0 ? "+" : ""}${v}${unit}`} />
      </div>
    </div>
  );
}

export function ToolButtons<T extends string>({ value, onChange, options }: { value: T; onChange(v: T): void; options: { value: T; label: string; icon: LucideIcon }[] }) {
  return (
    <div className="grid grid-flow-col gap-1 rounded-xl bg-sunken p-1" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          aria-label={o.label}
          title={o.label}
          onClick={() => onChange(o.value)}
          className={`press flex h-8 items-center justify-center rounded-lg transition-colors ${value === o.value ? "bg-surface text-ink shadow-[0_1px_2px_rgb(16_24_40/0.1)]" : "text-mute hover:text-ink"}`}
        >
          <o.icon className="h-4 w-4" />
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ crop and rotate */

const RATIOS: { label: string; value: number | "free" | "original" }[] = [
  { label: "Free", value: "free" },
  { label: "Original", value: "original" },
  { label: "Square", value: 1 },
  { label: "4:5", value: 4 / 5 },
  { label: "3:4", value: 3 / 4 },
  { label: "2:3", value: 2 / 3 },
  { label: "9:16", value: 9 / 16 },
  { label: "16:9", value: 16 / 9 },
  { label: "3:2", value: 3 / 2 },
  { label: "4:3", value: 4 / 3 },
  { label: "1.91:1", value: 1.91 },
  { label: "3:1", value: 3 },
];

export function CropPanel({ preview, ratio, setRatio }: { preview: Preview | null; ratio: number | "free" | "original"; setRatio(r: number | "free" | "original"): void }) {
  const { id, edit } = useActive();
  const setPer = useImageStudio((s) => s.setPer);
  const setAllPer = useImageStudio((s) => s.setAllPer);
  const setShared = useImageStudio((s) => s.setShared);
  const count = useImageStudio((s) => s.images.length);
  if (!preview || !id) return <Note>Opening the image…</Note>;
  const [gw, gh] = orientedSize(preview.fullW, preview.fullH, edit);
  const c = edit.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const pw = Math.round(c.w * gw);
  const ph = Math.round(c.h * gh);

  const pick = (r: (typeof RATIOS)[number]["value"]) => {
    setRatio(r);
    const px = r === "free" ? null : r === "original" ? gw / gh : r;
    if (px) setPer(id, { crop: centred(px * (gh / gw)) });
  };

  const typed = (w: number, h: number) => {
    const nw = Math.min(1, w / gw);
    const nh = Math.min(1, h / gh);
    setRatio("free");
    setPer(id, { crop: { x: Math.min(c.x, 1 - nw), y: Math.min(c.y, 1 - nh), w: nw, h: nh } }, "crop-typed");
  };

  // a quarter turn swaps the sides, so a crop drawn for the old shape no longer fits
  const turn = (d: 90 | -90) => {
    setShared((s) => ({ rotate: ((((s.rotate + d) % 360) + 360) % 360) as 0 | 90 | 180 | 270 }));
    setAllPer(() => ({ crop: null }));
    setRatio("free");
  };

  return (
    <>
      <Section title="Aspect ratio">
        <div className="grid grid-cols-4 gap-1.5">
          {RATIOS.map((r) => (
            <button key={r.label} type="button" onClick={() => pick(r.value)} className={chip(ratio === r.value)}>
              {r.label}
            </button>
          ))}
        </div>
        <div className="mt-2 flex items-end gap-2">
          <label className="flex-1">
            <span className="text-[0.72rem] text-faint">Width</span>
            <NumberField label="Crop width" value={pw} min={1} max={gw} suffix="px" onChange={(v) => typed(v, ph)} />
          </label>
          <span className="pb-1.5 text-faint">×</span>
          <label className="flex-1">
            <span className="text-[0.72rem] text-faint">Height</span>
            <NumberField label="Crop height" value={ph} min={1} max={gh} suffix="px" onChange={(v) => typed(pw, v)} />
          </label>
        </div>
      </Section>
      <Section title="Rotate and flip">
        <div className="grid grid-cols-4 gap-1.5">
          <button type="button" onClick={() => turn(-90)} className={iconBtn} title="Rotate left" aria-label="Rotate left">
            <RotateCcw className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => turn(90)} className={iconBtn} title="Rotate right" aria-label="Rotate right">
            <RotateCw className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setShared({ flipH: !edit.flipH })} aria-pressed={edit.flipH} title="Mirror" aria-label="Mirror" className={`${iconBtn} ${edit.flipH ? "bg-accent-soft! text-accent!" : ""}`}>
            <FlipHorizontal2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => setShared({ flipV: !edit.flipV })} aria-pressed={edit.flipV} title="Upside down" aria-label="Upside down" className={`${iconBtn} ${edit.flipV ? "bg-accent-soft! text-accent!" : ""}`}>
            <FlipVertical2 className="h-4 w-4" />
          </button>
        </div>
        <div className="mt-2">
          <Dial label="Straighten" min={-45} max={45} step={0.5} value={edit.straighten} onChange={(v) => setShared({ straighten: v }, "straighten")} unit="°" signed />
        </div>
      </Section>
      <Note>Drag the frame or its handles on the picture. Arrow keys nudge it, with Shift for bigger steps.</Note>
      <div className="mt-1 flex gap-2">
        <button
          type="button"
          disabled={!edit.crop && !edit.rotate && !edit.flipH && !edit.flipV && !edit.straighten}
          onClick={() => {
            setPer(id, { crop: null });
            setShared({ rotate: 0, flipH: false, flipV: false, straighten: 0 });
            setRatio("free");
          }}
          className={`${iconBtn} disabled:opacity-40`}
        >
          Reset
        </button>
        {count > 1 && (
          <button
            type="button"
            disabled={!edit.crop}
            onClick={() => {
              const cur = edit.crop!;
              const px = (cur.w * gw) / (cur.h * gh);
              // the same framing on photos of another shape keeps the ratio, centred
              setAllPer((img) => {
                if (img.id === id) return {};
                if (!img.width || !img.height) return { crop: centred(px) };
                const [iw, ih] = orientedSize(img.width, img.height, edit);
                return { crop: Math.abs(iw / ih - gw / gh) < 0.01 ? cur : centred(px * (ih / iw)) };
              });
            }}
            className={`${iconBtn} disabled:opacity-40`}
          >
            Crop all {count}
          </button>
        )}
      </div>
    </>
  );
}

/* ------------------------------------------------------------------ resize */

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: "Instagram post", w: 1080, h: 1080 },
  { label: "Instagram portrait", w: 1080, h: 1350 },
  { label: "Story / Reel", w: 1080, h: 1920 },
  { label: "YouTube thumbnail", w: 1280, h: 720 },
  { label: "X post", w: 1600, h: 900 },
  { label: "Facebook cover", w: 1640, h: 624 },
  { label: "LinkedIn banner", w: 1584, h: 396 },
  { label: "Full HD", w: 1920, h: 1080 },
  { label: "4K", w: 3840, h: 2160 },
  { label: "Passport 35×45", w: 413, h: 531 },
];

const MODES: { value: ResizeMode; label: string; hint: string }[] = [
  { value: "none", label: "Original size", hint: "" },
  { value: "fit", label: "Fit within", hint: "Shrinks to fit inside the box, keeping proportions. Leave a side empty to follow the other." },
  { value: "percent", label: "Percentage", hint: "Scales both sides by the same amount." },
  { value: "cover", label: "Exact, crop to fill", hint: "Fills the exact size and trims what sticks out, from the centre." },
  { value: "pad", label: "Exact, add borders", hint: "Fits the whole picture and fills the rest, so nothing is cut off." },
  { value: "stretch", label: "Exact, stretch", hint: "Forces the exact size, which distorts the picture if the proportions differ." },
];

export function ResizePanel({ preview }: { preview: Preview | null }) {
  const rs = useImageStudio((s) => s.now.shared.resize);
  const setShared = useImageStudio((s) => s.setShared);
  const { edit } = useActive();
  const [lock, setLock] = useState(true);
  const set = (p: Partial<Resize>, key?: string) => setShared((s) => ({ resize: { ...s.resize, ...p } }), key);
  const mode = MODES.find((m) => m.value === rs.mode)!;
  const exact = rs.mode === "cover" || rs.mode === "pad" || rs.mode === "stretch";

  // the box of the current crop, for keeping proportions when one side is typed
  const src = preview ? finalSize(preview.fullW, preview.fullH, { ...edit, resize: { ...rs, mode: "none" }, frame: DEFAULT_EDIT.frame }) : null;
  const ratio = src ? src[0] / src[1] : 1;

  return (
    <>
      <Section title="How to resize">
        <Select value={rs.mode} onChange={(e) => set({ mode: e.target.value as ResizeMode, ...(e.target.value === "fit" && src ? { width: src[0], height: 0 } : {}) })} aria-label="How to resize" className="w-full">
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
        {mode.hint && <p className="mt-1.5 text-[0.72rem] leading-snug text-faint">{mode.hint}</p>}
        {rs.mode === "percent" && (
          <div className="mt-2">
            <Dial label="Scale" min={5} max={200} step={5} value={rs.percent} onChange={(v) => set({ percent: v }, "percent")} reset={100} unit="%" />
          </div>
        )}
        {(rs.mode === "fit" || exact) && (
          <div className="mt-2 flex items-end gap-2">
            <label className="min-w-0 flex-1">
              <span className="text-[0.72rem] text-faint">Width</span>
              <NumberField label="Width in pixels" value={rs.width || NaN} min={1} max={16000} suffix="px" onChange={(v) => set({ width: v, ...(lock && rs.mode === "fit" && rs.height ? { height: Math.round(v / ratio) } : {}) }, "w")} />
            </label>
            {rs.mode === "fit" && (
              <button type="button" onClick={() => setLock(!lock)} aria-pressed={lock} aria-label="Keep proportions" className="press mb-0.5 flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
                {lock ? <Link2 className="h-4 w-4" /> : <Link2Off className="h-4 w-4" />}
              </button>
            )}
            <label className="min-w-0 flex-1">
              <span className="text-[0.72rem] text-faint">Height</span>
              <NumberField label="Height in pixels" value={rs.height || NaN} min={1} max={16000} suffix="px" onChange={(v) => set({ height: v, ...(lock && rs.mode === "fit" && rs.width ? { width: Math.round(v * ratio) } : {}) }, "h")} />
            </label>
          </div>
        )}
        {rs.mode === "fit" && <Switch label="Allow enlarging" hint="Smaller images grow to the size. They can look soft." checked={rs.upscale} onChange={(upscale) => set({ upscale })} />}
        {rs.mode === "pad" && (
          <Stack label="Borders">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => set({ pad: "blur" })} className={chip(rs.pad === "blur")}>
                Blurred photo
              </button>
              <ColorField label="Border colour" value={rs.pad === "blur" ? "#000000" : rs.pad} onChange={(pad) => set({ pad }, "pad")} />
            </div>
          </Stack>
        )}
      </Section>
      <Section title="Ready sizes">
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => {
            const on = exact && rs.width === p.w && rs.height === p.h;
            return (
              <button key={p.label} type="button" onClick={() => set({ width: p.w, height: p.h, mode: exact ? rs.mode : "cover" })} className={chip(on)} title={`${p.w} × ${p.h}`}>
                {p.label}
              </button>
            );
          })}
        </div>
      </Section>
      <BatchNote what="The size" />
    </>
  );
}

/* ------------------------------------------------------------------ adjust */

const SLIDERS: { group: string; items: { key: keyof Adjust; label: string; min: number }[] }[] = [
  {
    group: "Light",
    items: [
      { key: "exposure", label: "Exposure", min: -100 },
      { key: "brightness", label: "Brightness", min: -100 },
      { key: "contrast", label: "Contrast", min: -100 },
      { key: "highlights", label: "Highlights", min: -100 },
      { key: "shadows", label: "Shadows", min: -100 },
    ],
  },
  {
    group: "Colour",
    items: [
      { key: "saturation", label: "Saturation", min: -100 },
      { key: "vibrance", label: "Vibrance", min: -100 },
      { key: "warmth", label: "Warmth", min: -100 },
      { key: "tint", label: "Tint", min: -100 },
    ],
  },
  {
    group: "Detail",
    items: [
      { key: "clarity", label: "Clarity", min: -100 },
      { key: "dehaze", label: "Dehaze", min: -100 },
      { key: "sharpen", label: "Sharpen", min: 0 },
      { key: "blur", label: "Soften", min: 0 },
      { key: "grain", label: "Grain", min: 0 },
      { key: "vignette", label: "Vignette", min: 0 },
    ],
  },
];

/** A small copy of the photo as edited, for the histogram and the auto button; cheap enough to redo on every change. */
function useTiny(preview: Preview | null, edit: ImageEdit, side: number, neutral = false) {
  const [img, setImg] = useState<ImageData | null>(null);
  const [small, setSmall] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    if (!preview) return;
    let live = true;
    const k = side / Math.max(preview.bitmap.width, preview.bitmap.height);
    void createImageBitmap(preview.bitmap, { resizeWidth: Math.max(1, Math.round(preview.bitmap.width * k)), resizeHeight: Math.max(1, Math.round(preview.bitmap.height * k)) }).then((b) => (live ? setSmall(b) : b.close()));
    return () => void (live = false);
  }, [preview, side]);
  useEffect(() => () => small?.close(), [small]);
  const cache = useMemo(() => new RenderCache(), [small]);
  useEffect(() => {
    if (!small || !preview) return;
    const t = setTimeout(() => {
      const e: ImageEdit = neutral ? { ...edit, adjust: NO_ADJUST, filter: "none" } : edit;
      const c = renderEdit(small, small.width, small.height, e, { scale: small.width / preview.fullW, fullW: preview.fullW, fullH: preview.fullH, stage: "annotate", logo: null, cache });
      setImg(c.getContext("2d")!.getImageData(0, 0, c.width, c.height));
    }, 60);
    return () => clearTimeout(t);
  }, [small, edit, neutral, preview, cache]);
  return img;
}

function Histogram({ data }: { data: ImageData | null }) {
  const paths = useMemo(() => {
    if (!data) return null;
    const h = histogram(data);
    const peak = Math.max(1, ...h.r, ...h.g, ...h.b);
    // square roots keep a few huge bins from flattening everything else
    const line = (bins: Uint32Array) => `M0,100 ${[...bins].map((v, i) => `L${(i / 63) * 100},${100 - Math.sqrt(v / peak) * 96}`).join(" ")} L100,100 Z`;
    return { r: line(h.r), g: line(h.g), b: line(h.b) };
  }, [data]);
  return (
    <div className="relative h-20 overflow-hidden rounded-lg bg-sunken" aria-label="Histogram" role="img">
      {paths && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full mix-blend-normal dark:mix-blend-screen">
          <path d={paths.r} fill="rgb(239 68 68 / 0.45)" />
          <path d={paths.g} fill="rgb(34 197 94 / 0.45)" />
          <path d={paths.b} fill="rgb(59 130 246 / 0.45)" />
        </svg>
      )}
    </div>
  );
}

export function AdjustPanel({ preview }: { preview: Preview | null }) {
  const { edit } = useActive();
  const a = edit.adjust;
  const setShared = useImageStudio((s) => s.setShared);
  const shown = useTiny(preview, edit, 200);
  const base = useTiny(preview, edit, 256, true);
  const touched = Object.values(a).some(Boolean);
  return (
    <>
      <Section
        title="Histogram"
        action={
          <button type="button" disabled={!base} onClick={() => base && setShared({ adjust: autoAdjust(base) })} className="press flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-[0.74rem] font-semibold text-accent disabled:opacity-40">
            <Wand2 className="h-3.5 w-3.5" /> Auto
          </button>
        }
      >
        <Histogram data={shown} />
      </Section>
      {SLIDERS.map((g) => (
        <Section key={g.group} title={g.group}>
          {g.items.map((it) => (
            <Dial key={it.key} label={it.label} min={it.min} max={100} value={a[it.key]} signed={it.min < 0} onChange={(v) => setShared((s) => ({ adjust: { ...s.adjust, [it.key]: v } }), `adj-${it.key}`)} />
          ))}
        </Section>
      ))}
      <div className="flex items-center justify-between">
        <Note>Double-click a slider to reset it.</Note>
        {touched && (
          <button type="button" onClick={() => setShared({ adjust: NO_ADJUST })} className={linkBtn}>
            Reset all
          </button>
        )}
      </div>
      <BatchNote what="The look" />
    </>
  );
}

/* ------------------------------------------------------------------ filters */

/** Every filter drawn on a thumbnail of the photo itself, so the choice is visual. */
export function FiltersPanel({ preview }: { preview: Preview | null }) {
  const filter = useImageStudio((s) => s.now.shared.filter);
  const strength = useImageStudio((s) => s.now.shared.filterStrength);
  const setShared = useImageStudio((s) => s.setShared);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!preview) return;
    let live = true;
    const made: string[] = [];
    void (async () => {
      const k = 180 / Math.max(preview.bitmap.width, preview.bitmap.height);
      const small = await createImageBitmap(preview.bitmap, { resizeWidth: Math.max(1, Math.round(preview.bitmap.width * k)), resizeHeight: Math.max(1, Math.round(preview.bitmap.height * k)), resizeQuality: "medium" });
      const out: Record<string, string> = {};
      for (const f of Object.keys(FILTERS) as FilterId[]) {
        const c = renderEdit(small, small.width, small.height, { ...DEFAULT_EDIT, filter: f }, { scale: 1, fullW: small.width, fullH: small.height, logo: null });
        const url = URL.createObjectURL(await c.convertToBlob({ type: "image/jpeg", quality: 0.82 }));
        made.push(url);
        out[f] = url;
      }
      small.close();
      if (live) setThumbs(out);
    })();
    return () => {
      live = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [preview]);
  return (
    <>
      <div className="grid grid-cols-3 gap-2 pt-1" role="radiogroup" aria-label="Filter">
        {(Object.keys(FILTERS) as FilterId[]).map((f) => (
          <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setShared({ filter: f, filterStrength: 100 })} className="press group text-center">
            <span className={`block aspect-square overflow-hidden rounded-xl bg-sunken ring-offset-2 ring-offset-surface transition-shadow ${filter === f ? "ring-2 ring-accent" : "ring-1 ring-line group-hover:ring-faint"}`}>
              {thumbs[f] && <img src={thumbs[f]} alt="" className="h-full w-full object-cover" />}
            </span>
            <span className={`mt-1 block truncate text-[0.72rem] font-medium ${filter === f ? "text-accent" : "text-mute"}`}>{FILTERS[f].label}</span>
          </button>
        ))}
      </div>
      {filter !== "none" && (
        <Section title="Intensity">
          <Dial label="Amount" min={0} max={100} value={strength} reset={100} onChange={(v) => setShared({ filterStrength: v }, "filter-strength")} unit="%" />
        </Section>
      )}
      <BatchNote what="The filter" />
    </>
  );
}

/* ------------------------------------------------------------------ text */

let textSeq = 0;

const TEXT_STYLES: { label: string; patch: Partial<TextLayer> }[] = [
  { label: "Title", patch: { font: "outfit", weight: 700, color: "#ffffff", shadow: true, box: null, outline: null, size: 0.1 } },
  { label: "Caption", patch: { font: "sans", weight: 400, color: "#ffffff", box: "rgba(0,0,0,0.6)", shadow: false, outline: null, size: 0.05 } },
  { label: "Meme", patch: { font: "sans", weight: 700, color: "#ffffff", outline: "#000000", shadow: false, box: null, size: 0.11 } },
  { label: "Label", patch: { font: "sans", weight: 700, color: "#111827", box: "#facc15", shadow: false, outline: null, size: 0.045 } },
  { label: "Note", patch: { font: "hand", weight: 700, color: "#ef4444", box: null, shadow: false, outline: null, size: 0.08 } },
  { label: "Signature", patch: { font: "elegant", weight: 400, color: "#ffffff", box: null, shadow: true, outline: null, size: 0.09 } },
];

export function newText(x = 0.5, y = 0.5, patch: Partial<TextLayer> = {}): TextLayer {
  return {
    id: `t${++textSeq}`,
    text: "Your text",
    x,
    y,
    size: 0.08,
    font: "outfit",
    weight: 700,
    italic: false,
    color: "#ffffff",
    align: "center",
    rotate: 0,
    opacity: 100,
    box: null,
    shadow: true,
    outline: null,
    ...patch,
  };
}

export function TextPanel() {
  const { id, edit } = useActive();
  const setPer = useImageStudio((s) => s.setPer);
  const selected = useImageStudio((s) => s.selected);
  const select = useImageStudio((s) => s.select);
  if (!id) return null;
  return (
    <TextEditor
      texts={edit.texts}
      selected={selected}
      onSelect={select}
      onChange={(fn, key) => setPer(id, (cur) => ({ texts: fn(cur.texts) }), key)}
      make={(patch) => newText(0.5, 0.5, patch)}
      hint="Click the picture to add text where you click. Drag text to move it, and its corner to resize it."
    />
  );
}

/** The text controls, shared by the image and the video editor; each keeps its layers in its own store. */
export function TextEditor<T extends TextLayer>({
  texts,
  selected,
  onSelect,
  onChange,
  make,
  hint,
  extra,
}: {
  texts: T[];
  selected: string | null;
  onSelect(id: string | null): void;
  onChange(fn: (texts: T[]) => T[], key?: string): void;
  make(patch: Partial<TextLayer>): T;
  hint: string;
  extra?: (t: T, set: (p: Partial<T>, key?: string) => void) => ReactNode;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const t = texts.find((x) => x.id === selected) ?? null;
  useEffect(() => void ensureFonts(), []);
  // a new or double-clicked layer is ready to type into
  useEffect(() => {
    const focus = () => requestAnimationFrame(() => (area.current?.focus(), area.current?.select()));
    window.addEventListener("ac-edit-text", focus);
    return () => window.removeEventListener("ac-edit-text", focus);
  }, []);
  const set = (p: Partial<T> | Partial<TextLayer>, key?: string) => t && onChange((cur) => cur.map((x) => (x.id === t.id ? ({ ...x, ...p } as T) : x)), key ?? `text-${t.id}-${Object.keys(p).join()}`);
  const add = (patch: Partial<TextLayer> = {}) => {
    const n = make(patch);
    onChange((cur) => [...cur, n]);
    onSelect(n.id);
    window.dispatchEvent(new Event("ac-edit-text"));
  };
  const remove = (id: string) => (onChange((cur) => cur.filter((x) => x.id !== id)), onSelect(null));

  return (
    <>
      <div className="grid grid-cols-3 gap-1.5 pt-1">
        {TEXT_STYLES.map((st) => (
          <button key={st.label} type="button" onClick={() => (t ? set(st.patch, "text-style") : add(st.patch))} className={chip(false)}>
            {st.label}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => add()} className="press mt-2 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.8rem] font-medium text-ink hover:bg-line/60">
        <Plus className="h-4 w-4" /> Add text
      </button>
      <Note>{hint}</Note>

      {t ? (
        <>
          <Section
            title="Text"
            action={
              <span className="flex gap-1">
                <button type="button" aria-label="Duplicate" title="Duplicate" onClick={() => add({ ...t, id: undefined as never, x: Math.min(0.95, t.x + 0.04), y: Math.min(0.95, t.y + 0.04) })} className="press rounded-md p-1 text-mute hover:bg-sunken hover:text-ink">
                  <Copy className="h-3.5 w-3.5" />
                </button>
                <button type="button" aria-label="Delete" title="Delete (Delete key)" onClick={() => remove(t.id)} className="press rounded-md p-1 text-mute hover:bg-sunken hover:text-bad">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            }
          >
            <textarea ref={area} value={t.text} rows={2} onChange={(e) => set({ text: e.target.value }, `text-${t.id}-text`)} className={`${inputClass} h-auto resize-y py-1.5 leading-snug`} aria-label="Text" />
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(Object.keys(FONTS) as FontId[]).map((f) => (
                <button key={f} type="button" onClick={() => set({ font: f })} className={`${chip(t.font === f)} truncate`} style={{ fontFamily: FONTS[f].family }}>
                  {FONTS[f].label}
                </button>
              ))}
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <button type="button" aria-pressed={t.weight === 700} aria-label="Bold" onClick={() => set({ weight: t.weight === 700 ? 400 : 700 })} className={`${chip(t.weight === 700)} px-2!`}>
                <Bold className="h-3.5 w-3.5" />
              </button>
              <button type="button" aria-pressed={t.italic} aria-label="Italic" onClick={() => set({ italic: !t.italic })} className={`${chip(t.italic)} px-2!`}>
                <Italic className="h-3.5 w-3.5" />
              </button>
              <span className="mx-1 h-5 w-px bg-line" />
              {(["left", "center", "right"] as const).map((al) => {
                const I = al === "left" ? AlignLeft : al === "center" ? AlignCenter : AlignRight;
                return (
                  <button key={al} type="button" aria-pressed={t.align === al} aria-label={`Align ${al}`} onClick={() => set({ align: al })} className={`${chip(t.align === al)} px-2!`}>
                    <I className="h-3.5 w-3.5" />
                  </button>
                );
              })}
            </div>
            <div className="mt-2">
              <Dial label="Size" min={1} max={40} step={0.5} value={Math.round(t.size * 1000) / 10} reset={8} onChange={(v) => set({ size: v / 100 })} unit="%" />
              <Dial label="Rotation" min={-180} max={180} value={t.rotate} onChange={(v) => set({ rotate: v })} unit="°" signed />
              <Dial label="Opacity" min={5} max={100} value={t.opacity} reset={100} onChange={(v) => set({ opacity: v })} unit="%" />
            </div>
          </Section>
          <Section title="Colour">
            <ColorField label="Text colour" value={t.color} onChange={(color) => set({ color })} />
            <Row label="Box behind">
              <Toggle checked={Boolean(t.box)} onChange={(on) => set({ box: on ? "rgba(0,0,0,0.6)" : null })} label="Box behind the text" />
            </Row>
            {t.box && <ColorField label="Box colour" value={t.box.startsWith("#") ? t.box : "#000000"} onChange={(box) => set({ box })} />}
            <Row label="Outline">
              <Toggle checked={Boolean(t.outline)} onChange={(on) => set({ outline: on ? "#000000" : null })} label="Outline" />
            </Row>
            {t.outline && <ColorField label="Outline colour" value={t.outline} onChange={(outline) => set({ outline })} />}
            <Switch label="Shadow" checked={t.shadow} onChange={(shadow) => set({ shadow })} />
          </Section>
          {extra?.(t, set)}
        </>
      ) : texts.length ? (
        <Section title="Layers">
          <ul className="space-y-1">
            {texts.map((x) => (
              <li key={x.id}>
                <button type="button" onClick={() => onSelect(x.id)} className="press flex w-full items-center gap-2 rounded-lg bg-sunken px-2 py-1.5 text-left text-[0.78rem] text-ink-2 hover:text-ink">
                  <Type className="h-3.5 w-3.5 shrink-0 text-mute" />
                  <span className="truncate">{x.text || "Empty text"}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ draw */

export type DrawTool = StrokeKind | "select";
const DRAW_TOOLS: { value: DrawTool; label: string; icon: LucideIcon }[] = [
  { value: "select", label: "Select and move", icon: MousePointer2 },
  { value: "pen", label: "Pen", icon: Pencil },
  { value: "marker", label: "Highlighter", icon: Highlighter },
  { value: "line", label: "Line", icon: Minus },
  { value: "arrow", label: "Arrow", icon: ArrowUpRight },
  { value: "rect", label: "Rectangle", icon: Square },
  { value: "ellipse", label: "Ellipse", icon: Circle },
];
const INK = ["#ef4444", "#f59e0b", "#facc15", "#22c55e", "#3b82f6", "#a855f7", "#111827", "#ffffff"];

export function DrawPanel({ mode, setMode }: { mode: DrawTool; setMode(m: DrawTool): void }) {
  const { id, edit } = useActive();
  const pen = useImageStudio((s) => s.pen);
  const setPen = useImageStudio((s) => s.setPen);
  const setPer = useImageStudio((s) => s.setPer);
  const selected = useImageStudio((s) => s.selected);
  const select = useImageStudio((s) => s.select);
  if (!id) return null;
  const sel = edit.strokes.find((s) => s.id === selected);
  // with a mark selected, the colour and width controls edit it instead of the next one
  const color = sel?.color ?? pen.color;
  const width = sel?.width ?? pen.width;
  const setColor = (c: string) => (sel ? setPer(id, (cur) => ({ strokes: cur.strokes.map((s) => (s.id === sel.id ? { ...s, color: c } : s)) })) : setPen({ color: c }));
  const setWidth = (w: number) => (sel ? setPer(id, (cur) => ({ strokes: cur.strokes.map((s) => (s.id === sel.id ? { ...s, width: w } : s)) }), `stroke-w-${sel.id}`) : setPen({ width: w }));
  return (
    <>
      <div className="pt-1">
        <ToolButtons value={mode} onChange={(m) => (setMode(m), m !== "select" && (setPen({ kind: m }), select(null)))} options={DRAW_TOOLS} />
      </div>
      <Section title="Colour">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Ink colour">
          {INK.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={c} onClick={() => setColor(c)} className={`press h-7 w-7 rounded-full ring-1 ring-black/10 ring-inset ${color === c ? "outline-2 outline-offset-2 outline-accent" : ""}`} style={{ background: c }} />
          ))}
          <label className="press relative h-7 w-7 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] ring-1 ring-black/10 ring-inset" title="Other colour">
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Other colour" />
          </label>
        </div>
        <div className="mt-2">
          <Dial label="Thickness" min={1} max={40} value={Math.round(width * 1000)} reset={8} onChange={(v) => setWidth(v / 1000)} />
        </div>
        {(pen.kind === "rect" || pen.kind === "ellipse") && !sel && <Switch label="Filled" checked={pen.fill} onChange={(fill) => setPen({ fill })} />}
      </Section>
      <Note>{mode === "select" ? "Click a mark to select it, drag to move it. Delete removes it." : "Draw on the picture. Hold Shift for straight lines and perfect squares."}</Note>
      {edit.strokes.length > 0 && (
        <div className="mt-1 flex gap-2">
          <button type="button" onClick={() => setPer(id, (cur) => ({ strokes: cur.strokes.slice(0, -1) }))} className={iconBtn}>
            Remove last
          </button>
          <button type="button" onClick={() => (setPer(id, { strokes: [] }), select(null))} className={iconBtn}>
            Clear all
          </button>
        </div>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ watermark */

export function WatermarkPanel() {
  const wm = useImageStudio((s) => s.now.shared.watermark);
  const logo = useImageStudio((s) => s.logo);
  const setLogo = useImageStudio((s) => s.setLogo);
  const setShared = useImageStudio((s) => s.setShared);
  const input = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Watermark>, key?: string) => setShared((s) => ({ watermark: { ...s.watermark, ...p, enabled: true } }), key);
  const logoUrl = useMemo(() => (logo ? URL.createObjectURL(logo) : null), [logo]);
  useEffect(() => () => void (logoUrl && URL.revokeObjectURL(logoUrl)), [logoUrl]);
  return (
    <>
      <Row label="Show watermark">
        <Toggle checked={wm.enabled} onChange={(enabled) => setShared((s) => ({ watermark: { ...s.watermark, enabled } }))} label="Show watermark" />
      </Row>
      <Row label="Kind">
        <Segmented value={wm.kind} onChange={(v) => set({ kind: v as Watermark["kind"] })} options={[{ value: "text", label: "Text" }, { value: "image", label: "Logo" }]} />
      </Row>
      {wm.kind === "text" ? (
        <>
          <Stack label="Text">
            <input value={wm.text} onChange={(e) => set({ text: e.target.value }, "wm-text")} className={inputClass} aria-label="Watermark text" maxLength={120} />
          </Stack>
          <Row label="Font">
            <Select value={wm.font} onChange={(e) => set({ font: e.target.value as Watermark["font"] })} aria-label="Font" className="w-32">
              <option value="sans">Sans</option>
              <option value="bold">Bold</option>
              <option value="serif">Serif</option>
              <option value="mono">Mono</option>
            </Select>
          </Row>
          <Stack label="Colour">
            <ColorField label="Text colour" value={wm.color} onChange={(color) => set({ color }, "wm-color")} />
          </Stack>
          <Switch label="Shadow" hint="Keeps light text readable on light photos." checked={wm.shadow} onChange={(shadow) => set({ shadow })} />
        </>
      ) : (
        <Stack label="Logo" hint="A PNG with a transparent background looks best.">
          <input ref={input} type="file" accept="image/png,image/webp,image/svg+xml,image/jpeg" hidden onChange={(e) => (e.target.files?.[0] && (setLogo(e.target.files[0]), set({ kind: "image" })), (e.target.value = ""))} />
          <button type="button" onClick={() => input.current?.click()} className="press checker flex h-20 w-full items-center justify-center overflow-hidden rounded-xl ring-1 ring-line hover:ring-faint">
            {logoUrl ? (
              <img src={logoUrl} alt="Your logo" className="max-h-16 max-w-[80%] object-contain" />
            ) : (
              <span className="flex items-center gap-1.5 rounded-lg bg-surface/90 px-2.5 py-1 text-[0.78rem] font-medium text-ink-2">
                <ImagePlus className="h-4 w-4" /> Choose a logo
              </span>
            )}
          </button>
        </Stack>
      )}
      <Section title="Placement">
        <Dial label="Size" min={2} max={100} value={wm.scale} reset={22} onChange={(v) => set({ scale: v }, "wm-scale")} />
        <Dial label="Opacity" min={5} max={100} value={wm.opacity} reset={70} onChange={(v) => set({ opacity: v }, "wm-opacity")} unit="%" />
        <Dial label="Angle" min={-90} max={90} value={wm.angle} onChange={(v) => set({ angle: v }, "wm-angle")} unit="°" signed />
        <Switch label="Repeat across the picture" hint="Harder to crop or paint out." checked={wm.tile} onChange={(tile) => set({ tile })} />
        {!wm.tile && (
          <Row label="Position">
            <PositionPicker value={wm.anchor} onChange={(anchor) => set({ anchor })} allowed={["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"]} />
          </Row>
        )}
      </Section>
      <BatchNote what="The watermark" />
    </>
  );
}

/* ------------------------------------------------------------------ frame */

const FRAME_PRESETS: { label: string; frame: Frame }[] = [
  { label: "None", frame: { padding: 0, color: "#ffffff", radius: 0, shadow: false } },
  { label: "Thin white", frame: { padding: 3, color: "#ffffff", radius: 0, shadow: false } },
  { label: "Gallery", frame: { padding: 10, color: "#ffffff", radius: 0, shadow: true } },
  { label: "Rounded", frame: { padding: 0, color: "transparent", radius: 8, shadow: false } },
  { label: "Screenshot", frame: { padding: 8, color: "blur", radius: 4, shadow: true } },
  { label: "Dark", frame: { padding: 6, color: "#111827", radius: 3, shadow: true } },
];

export function FramePanel() {
  const f = useImageStudio((s) => s.now.shared.frame);
  const setShared = useImageStudio((s) => s.setShared);
  const set = (p: Partial<Frame>, key?: string) => setShared((s) => ({ frame: { ...s.frame, ...p } }), key);
  const same = (a: Frame, b: Frame) => a.padding === b.padding && a.color === b.color && a.radius === b.radius && a.shadow === b.shadow;
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5 pt-1">
        {FRAME_PRESETS.map((p) => (
          <button key={p.label} type="button" onClick={() => setShared({ frame: p.frame })} className={chip(same(f, p.frame))}>
            {p.label}
          </button>
        ))}
      </div>
      <Section title="Border">
        <Dial label="Width" min={0} max={30} step={0.5} value={f.padding} onChange={(v) => set({ padding: v }, "frame-pad")} unit="%" />
        <Dial label="Corners" min={0} max={100} value={f.radius} onChange={(v) => set({ radius: v }, "frame-radius")} unit="%" />
        <Switch label="Shadow" hint="A soft shadow under the picture, on the border." checked={f.shadow} onChange={(shadow) => set({ shadow })} />
      </Section>
      <AnimatedBackgrounds
        fill={f.color}
        look={f.shader}
        pick={(id, shader) => set({ color: `s:${id}`, shader, padding: f.padding || 8 })}
        setLook={(patch, key) => setShared((s) => ({ frame: { ...s.frame, shader: { ...(s.frame.shader ?? defaultLook(shaderDef(s.frame.color.slice(2)) ?? SHADERS[0]!)), ...patch } } }), key)}
        moment={{ value: f.moment ?? STILL_AT, set: (moment) => set({ moment }, "frame-moment") }}
      />
      <Section title="Fill">
        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => set({ color: "transparent" })} className={chip(f.color === "transparent")}>
            Transparent
          </button>
          <button type="button" onClick={() => set({ color: "blur" })} className={chip(f.color === "blur")}>
            Blurred photo
          </button>
        </div>
        <div className="mt-2">
          <ColorField label="Border colour" value={f.color.startsWith("#") ? f.color : "#ffffff"} onChange={(color) => set({ color }, "frame-color")} />
        </div>
        {(f.color === "transparent" || f.radius > 0) && <Note>Transparent corners need PNG, WebP or AVIF; JPG fills them with white.</Note>}
      </Section>
      <BatchNote what="The frame" />
    </>
  );
}

/* ------------------------------------------------------------------ background */

export function BackgroundPanel({ onRemove, busy, progress }: { onRemove(all: boolean, quality: "fast" | "best"): void; busy: boolean; progress: number }) {
  const { img } = useActive();
  const images = useImageStudio((s) => s.images);
  const bg = useImageStudio((s) => s.now.shared.background);
  const format = useImageStudio((s) => s.format);
  const setShared = useImageStudio((s) => s.setShared);
  const [quality, setQuality] = useState<"fast" | "best">("fast");
  const set = (p: Partial<Background>, key?: string) => setShared((s) => ({ background: { ...s.background, ...p } }), key);
  const missing = images.filter((i) => !i.matte && !i.error).length;
  return (
    <>
      {!img?.matte ? (
        <>
          <p className="pt-1 text-[0.8rem] leading-relaxed text-ink-2">An AI model finds the subject and cuts the background away, on your device. Then pick what goes behind it.</p>
          <Row label="Model" hint={quality === "fast" ? "Quick, good for most photos" : "Slower, sharper on hair and glass"}>
            <Segmented value={quality} onChange={(v) => setQuality(v as "fast" | "best")} options={[{ value: "fast", label: "Fast" }, { value: "best", label: "Best" }]} />
          </Row>
          <button type="button" disabled={busy} onClick={() => onRemove(false, quality)} className="press relative mt-2 flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink disabled:opacity-60">
            {busy && <span className="absolute inset-y-0 left-0 bg-white/20 transition-[width]" style={{ width: `${progress * 100}%` }} />}
            <Wand2 className="relative h-4 w-4" />
            <span className="relative">{busy ? `Cutting out ${Math.round(progress * 100)}%` : "Remove background"}</span>
          </button>
          {images.length > 1 && missing > 1 && (
            <button type="button" disabled={busy} onClick={() => onRemove(true, quality)} className="press mt-2 w-full text-center text-[0.78rem] font-medium text-accent hover:underline disabled:opacity-40">
              Remove from all {missing} images
            </button>
          )}
          <Note>The model downloads once, about 40 MB for Fast, and then works offline.</Note>
        </>
      ) : (
        <>
          <Section title="Behind the subject">
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["keep", "Original"],
                  ["transparent", "Transparent"],
                  ["color", "Colour"],
                  ["blur", "Blurred"],
                ] as const
              ).map(([mode, label]) => (
                <button key={mode} type="button" onClick={() => set({ mode })} className={chip(bg.mode === mode)}>
                  {label}
                </button>
              ))}
            </div>
            {bg.mode === "color" && (
              <div className="mt-2">
                <ColorField label="Background colour" value={bg.color} onChange={(color) => set({ color }, "bg-color")} />
              </div>
            )}
            {bg.mode === "transparent" && format === "jpg" && <Note tone="bad">JPG can't be transparent. Save as PNG or WebP to keep it.</Note>}
          </Section>
          {missing > 0 && (
            <button type="button" disabled={busy} onClick={() => onRemove(true, quality)} className="press w-full text-center text-[0.78rem] font-medium text-accent hover:underline disabled:opacity-40">
              {busy ? `Cutting out ${Math.round(progress * 100)}%` : `Cut out the other ${missing} image${missing === 1 ? "" : "s"} too`}
            </button>
          )}
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ privacy */

export function PrivacyPanel({ onStrip }: { onStrip(): void }) {
  const { id, edit, img } = useActive();
  const images = useImageStudio((s) => s.images);
  const mode = useImageStudio((s) => s.regionMode);
  const setMode = useImageStudio((s) => s.setRegionMode);
  const setPer = useImageStudio((s) => s.setPer);
  const strength = useImageStudio((s) => s.now.shared.regionStrength);
  const setShared = useImageStudio((s) => s.setShared);
  if (!id) return null;
  const regions = edit.regions;
  const setRegion = (r: Region, p: Partial<Region>) => setPer(id, { regions: regions.map((x) => (x.id === r.id ? { ...x, ...p } : x)) });
  const busy = images.some((i) => !i.meta && !i.error);
  const withGps = images.filter((i) => i.meta?.gps).length;
  const meta = img?.meta;
  return (
    <>
      <Section title="Hide areas">
        <Row label="New areas">
          <Segmented value={mode} onChange={(v) => setMode(v as Region["mode"])} options={[{ value: "blur", label: "Blur" }, { value: "pixelate", label: "Pixelate" }, { value: "fill", label: "Black" }]} />
        </Row>
        {mode !== "fill" && <Dial label="Strength" min={1} max={100} value={strength} reset={60} onChange={(v) => setShared({ regionStrength: v }, "strength")} />}
        <Note>Drag on the picture to cover a face, a plate or some text. For text and numbers, black is the safest.</Note>
        {regions.length > 0 && (
          <ul className="mt-1 space-y-1">
            {regions.map((r, i) => {
              const Icon = MODE_ICON[r.mode];
              return (
                <li key={r.id} className="flex items-center gap-2 rounded-lg bg-sunken px-2 py-1.5">
                  <Icon className="h-3.5 w-3.5 text-mute" />
                  <span className="flex-1 text-[0.78rem] text-ink-2">Area {i + 1}</span>
                  <Select value={r.mode} onChange={(e) => setRegion(r, { mode: e.target.value as Region["mode"] })} aria-label={`Area ${i + 1} effect`} className="h-7! w-28 text-[0.76rem]!">
                    <option value="blur">Blur</option>
                    <option value="pixelate">Pixelate</option>
                    <option value="fill">Black</option>
                  </Select>
                  <button type="button" onClick={() => setPer(id, { regions: regions.filter((x) => x.id !== r.id) })} aria-label={`Remove area ${i + 1}`} className="press rounded p-1 text-faint hover:text-bad">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      <Section title="Hidden data">
        {meta?.gps && (
          <div className="mb-2 flex gap-2.5 rounded-xl bg-bad-soft px-3 py-2.5 text-[0.8rem] text-bad">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
            <p>
              <span className="font-semibold">This photo reveals where it was taken.</span> Anyone you send it to can see the exact spot.
            </p>
          </div>
        )}
        {images.length > 1 && !busy && withGps > 1 && <p className="pb-1.5 text-[0.78rem] text-ink-2">{withGps} of {images.length} images carry their location.</p>}
        {meta &&
          (meta.fields.length ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-xl bg-sunken px-3 py-2.5 text-[0.76rem]">
              {meta.fields.map((f) => (
                <div key={f.label} className="contents">
                  <dt className="text-faint">{f.label}</dt>
                  <dd className={`min-w-0 truncate ${f.sensitive ? "font-medium text-ink" : "text-mute"}`} title={f.value}>
                    {f.value}
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <Note>{meta.blocks.length ? `This image carries ${meta.blocks.join(", ")} data.` : "This image carries no metadata."}</Note>
          ))}
        <Note>Every saved image leaves its metadata behind. To clean photos without changing a single pixel, use the button below.</Note>
        <button type="button" onClick={onStrip} disabled={busy} className="press mt-1 h-10 w-full rounded-xl bg-sunken text-[0.82rem] font-semibold text-ink hover:bg-line/60 disabled:opacity-40">
          Only remove metadata{images.length > 1 ? ` from ${images.length} images` : ""}
        </button>
      </Section>
    </>
  );
}


/* ------------------------------------------------------------------ retouch */

const BRUSHES: { id: RetouchKind; label: string; hint: string; icon: string }[] = [
  { id: "erase", label: "AI erase", hint: "Paint over a person, a sign or a wire and AI fills in what was behind it, on your device. The first use downloads a 28 MB model", icon: "E" },
  { id: "heal", label: "Heal", hint: "Paint over a spot, a wire or a blemish and it blends away", icon: "H" },
  { id: "clone", label: "Clone", hint: "Alt-click a spot to copy from, then paint", icon: "C" },
  { id: "blur", label: "Blur", hint: "Soften skin or a busy corner", icon: "B" },
  { id: "dodge", label: "Dodge", hint: "Lighten where you paint", icon: "D" },
  { id: "burn", label: "Burn", hint: "Darken where you paint", icon: "N" },
  { id: "smudge", label: "Smudge", hint: "Drag the colour along like wet paint", icon: "S" },
  { id: "sharpen", label: "Sharpen", hint: "Bring out detail only where you paint, such as eyes", icon: "P" },
  { id: "saturate", label: "Sponge +", hint: "Make the colour richer where you paint", icon: "+" },
  { id: "desaturate", label: "Sponge -", hint: "Take colour out where you paint", icon: "-" },
  { id: "push", label: "Liquify", hint: "Push the pixels along as you drag, to reshape without a seam", icon: "L" },
  { id: "bloat", label: "Bloat", hint: "Swell the area under the brush; hold and drag slowly", icon: "O" },
  { id: "pucker", label: "Pucker", hint: "Pinch the area under the brush inwards", icon: "I" },
];

export function RetouchPanel() {
  const { id, edit } = useActive();
  const brush = useImageStudio((s) => s.brush);
  const setBrush = useImageStudio((s) => s.setBrush);
  const cloneFrom = useImageStudio((s) => s.cloneFrom);
  const setPer = useImageStudio((s) => s.setPer);
  const n = edit.retouch.length;
  const cur = BRUSHES.find((b) => b.id === brush.kind)!;
  return (
    <>
      <Section title="Brush">
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Retouch brush">
          {BRUSHES.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={brush.kind === b.id} onClick={() => setBrush({ kind: b.id })} className={`press rounded-lg py-2 text-[0.72rem] font-medium ${brush.kind === b.id ? "bg-accent-soft text-accent ring-1 ring-accent/30" : "bg-sunken text-ink-2 hover:text-ink"}`}>
              {b.label}
            </button>
          ))}
        </div>
        <Note>{cur.hint}.{brush.kind === "clone" && !cloneFrom ? " Alt-click the picture first." : ""}</Note>
      </Section>
      <Section title="Size and feel">
        <Dial label="Size" min={1} max={40} value={Math.round(brush.size * 100)} reset={5} unit="%" onChange={(v) => setBrush({ size: v / 100 })} />
        <Dial label="Hardness" min={0} max={100} value={brush.hardness} reset={40} onChange={(v) => setBrush({ hardness: v })} />
        <Dial label="Strength" min={5} max={100} value={brush.strength} reset={100} unit="%" onChange={(v) => setBrush({ strength: v })} />
      </Section>
      <Section title="Strokes">
        <div className="flex items-center justify-between">
          <Note>{n ? `${n} stroke${n > 1 ? "s" : ""} on this photo. Each one can be undone.` : "Nothing painted yet."}</Note>
          {n > 0 && (
            <button type="button" onClick={() => id && setPer(id, { retouch: [] })} className={`${linkBtn} flex items-center gap-1`}>
              <Eraser className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      </Section>
    </>
  );
}


/* ------------------------------------------------------------------ magic wand */

const WAND_ACTIONS: { id: SelectAction; label: string; hint: string }[] = [
  { id: "delete", label: "Erase", hint: "Make the area transparent; save as PNG, WebP or AVIF to keep it" },
  { id: "fill", label: "Fill", hint: "Paint the area in one colour" },
  { id: "blur", label: "Blur", hint: "Soften just that area" },
  { id: "mono", label: "Grey", hint: "Take the colour out of that area" },
  { id: "saturate", label: "Pop", hint: "Make the colour in that area richer" },
  { id: "lighten", label: "Lighten", hint: "Brighten just that area" },
  { id: "darken", label: "Darken", hint: "Darken just that area" },
];

export function WandPanel() {
  const { id, edit } = useActive();
  const wand = useImageStudio((s) => s.wand);
  const setWand = useImageStudio((s) => s.setWand);
  const setPer = useImageStudio((s) => s.setPer);
  const n = edit.selects.length;
  const cur = WAND_ACTIONS.find((a) => a.id === wand.action)!;
  return (
    <>
      <Section title="What a click does">
        <div className="grid grid-cols-4 gap-1" role="radiogroup" aria-label="Wand action">
          {WAND_ACTIONS.map((a) => (
            <button key={a.id} type="button" role="radio" aria-checked={wand.action === a.id} onClick={() => setWand({ action: a.id })} className={`press rounded-lg py-2 text-[0.72rem] font-medium ${wand.action === a.id ? "bg-accent-soft text-accent ring-1 ring-accent/30" : "bg-sunken text-ink-2 hover:text-ink"}`}>
              {a.label}
            </button>
          ))}
        </div>
        <Note>{cur.hint}. Click the picture to pick an area of similar colour.</Note>
        {wand.action === "fill" && (
          <Row label="Colour">
            <ColorField label="Fill colour" value={wand.color} onChange={(c) => setWand({ color: c })} />
          </Row>
        )}
        {wand.action !== "delete" && wand.action !== "fill" && wand.action !== "mono" && <Dial label="Amount" min={5} max={100} value={wand.amount} reset={60} unit="%" onChange={(v) => setWand({ amount: v })} />}
      </Section>
      <Section title="Pick">
        <Dial label="Tolerance" min={1} max={100} value={wand.tolerance} reset={28} onChange={(v) => setWand({ tolerance: v })} />
        <Dial label="Grow / shrink" min={-30} max={30} signed value={wand.grow} reset={0} onChange={(v) => setWand({ grow: v })} />
        <Dial label="Feather" min={0} max={100} value={wand.feather} reset={4} onChange={(v) => setWand({ feather: v })} />
        <Switch label="Only touching colour" checked={wand.contiguous} onChange={(v) => setWand({ contiguous: v })} />
        <Switch label="Everything except the pick" checked={wand.invert} onChange={(v) => setWand({ invert: v })} />
      </Section>
      <Section title="Picks">
        <div className="flex items-center justify-between">
          <Note>{n ? `${n} pick${n > 1 ? "s" : ""} on this photo. Each one can be undone.` : "Nothing picked yet."}</Note>
          {n > 0 && (
            <button type="button" onClick={() => id && setPer(id, { selects: [] })} className={`${linkBtn} flex items-center gap-1`}>
              <Eraser className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>
      </Section>
    </>
  );
}
