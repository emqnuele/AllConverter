import { FlipHorizontal2, FlipVertical2, ImagePlus, Link2, Link2Off, MapPin, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { FILTERS, NO_ADJUST, finalSize, orientedSize, renderEdit, type Adjust, type FilterId, type ImageEdit, type Region, type Resize, type ResizeMode, type Watermark } from "@/engine/imageEdit";
import { EMPTY_PER, useImageStudio } from "@/state/imageStudio";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import Toggle from "../ui/Toggle";
import { ColorField, NumberField, Note, PositionPicker, Row, Slider, Stack, Switch, inputClass } from "../pdf/panels/ui";
import { centred } from "./CropOverlay";
import { MODE_ICON } from "./RegionOverlay";
import type { Preview } from "./preview";

const chip = (on: boolean) =>
  `press rounded-lg px-2.5 py-1.5 text-[0.76rem] font-medium transition-colors ${on ? "bg-accent-soft text-accent ring-1 ring-accent/30" : "bg-sunken text-ink-2 hover:text-ink"}`;

const iconBtn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";

export function useActive() {
  const id = useImageStudio((s) => s.activeId);
  const img = useImageStudio((s) => s.images.find((i) => i.id === s.activeId) ?? null);
  const shared = useImageStudio((s) => s.now.shared);
  const per = useImageStudio((s) => (s.activeId && s.now.per[s.activeId]) || EMPTY_PER);
  const edit = useMemo<ImageEdit>(() => ({ ...shared, crop: per.crop, regions: per.regions }), [shared, per]);
  return { id, img, edit };
}

function BatchNote({ what = "This setting" }: { what?: string }) {
  const n = useImageStudio((s) => s.images.length);
  if (n < 2) return null;
  return <Note>{what} applies to all {n} images.</Note>;
}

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
  const src = preview ? finalSize(preview.fullW, preview.fullH, { ...edit, resize: { ...rs, mode: "none" } }) : null;
  const ratio = src ? src[0] / src[1] : 1;

  return (
    <>
      <Stack label="Size">
        <Select value={rs.mode} onChange={(e) => set({ mode: e.target.value as ResizeMode, ...(e.target.value === "fit" && src ? { width: src[0], height: 0 } : {}) })} aria-label="How to resize" className="w-full">
          {MODES.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </Select>
        {mode.hint && <p className="text-[0.72rem] leading-snug text-faint">{mode.hint}</p>}
      </Stack>
      {rs.mode === "percent" && (
        <Stack label="Scale">
          <Slider label="Scale" min={5} max={200} step={5} value={rs.percent} onChange={(v) => set({ percent: v }, "percent")} format={(v) => `${v}%`} />
        </Stack>
      )}
      {(rs.mode === "fit" || exact) && (
        <div className="flex items-end gap-2 py-2">
          <label className="min-w-0 flex-1">
            <span className="text-[0.74rem] text-faint">Width</span>
            <NumberField
              label="Width in pixels"
              value={rs.width || NaN}
              min={1}
              max={16000}
              suffix="px"
              onChange={(v) => set({ width: v, ...(lock && rs.mode === "fit" && rs.height ? { height: Math.round(v / ratio) } : {}) }, "w")}
            />
          </label>
          {rs.mode === "fit" && (
            <button type="button" onClick={() => setLock(!lock)} aria-pressed={lock} aria-label="Keep proportions" className="press mb-0.5 flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
              {lock ? <Link2 className="h-4 w-4" /> : <Link2Off className="h-4 w-4" />}
            </button>
          )}
          <label className="min-w-0 flex-1">
            <span className="text-[0.74rem] text-faint">Height</span>
            <NumberField
              label="Height in pixels"
              value={rs.height || NaN}
              min={1}
              max={16000}
              suffix="px"
              onChange={(v) => set({ height: v, ...(lock && rs.mode === "fit" && rs.width ? { width: Math.round(v * ratio) } : {}) }, "h")}
            />
          </label>
        </div>
      )}
      {rs.mode === "fit" && (
        <Switch label="Allow enlarging" hint="Smaller images grow to the size. They can look soft." checked={rs.upscale} onChange={(upscale) => set({ upscale })} />
      )}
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
      <Stack label="Ready sizes">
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
      </Stack>
      <BatchNote what="The size" />
    </>
  );
}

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

  return (
    <>
      <Stack label="Ratio">
        <div className="grid grid-cols-4 gap-1.5">
          {RATIOS.map((r) => (
            <button key={r.label} type="button" onClick={() => pick(r.value)} className={chip(ratio === r.value)}>
              {r.label}
            </button>
          ))}
        </div>
      </Stack>
      <div className="flex items-end gap-2 py-2">
        <label className="flex-1">
          <span className="text-[0.74rem] text-faint">Width</span>
          <NumberField label="Crop width" value={pw} min={1} max={gw} suffix="px" onChange={(v) => typed(v, ph)} />
        </label>
        <span className="pb-1.5 text-faint">×</span>
        <label className="flex-1">
          <span className="text-[0.74rem] text-faint">Height</span>
          <NumberField label="Crop height" value={ph} min={1} max={gh} suffix="px" onChange={(v) => typed(pw, v)} />
        </label>
      </div>
      <Note>Drag the frame or its handles on the picture. Arrow keys nudge it, with Shift for bigger steps.</Note>
      <div className="mt-1 flex gap-2">
        <button type="button" disabled={!edit.crop} onClick={() => (setPer(id, { crop: null }), setRatio("free"))} className={`${iconBtn} disabled:opacity-40`}>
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
                if (img.id === id || !img.width || !img.height) return img.id === id ? {} : { crop: centred(px * (img.height! / img.width!)) };
                const [iw, ih] = orientedSize(img.width, img.height, edit);
                return { crop: Math.abs(iw / ih - gw / gh) < 0.01 ? cur : centred(px * (ih / iw)) };
              });
            }}
            className={`${iconBtn} disabled:opacity-40`}
          >
            Use on all {count}
          </button>
        )}
      </div>
    </>
  );
}

export function RotatePanel() {
  const s = useImageStudio((st) => st.now.shared);
  const setShared = useImageStudio((st) => st.setShared);
  const turn = (d: 90 | -90) => setShared({ rotate: (((s.rotate + d) % 360) + 360) % 360 as 0 | 90 | 180 | 270 });
  return (
    <>
      <div className="grid grid-cols-2 gap-2 py-2">
        <button type="button" onClick={() => turn(-90)} className={iconBtn}>
          <RotateCcw className="h-4 w-4" /> Left
        </button>
        <button type="button" onClick={() => turn(90)} className={iconBtn}>
          <RotateCw className="h-4 w-4" /> Right
        </button>
        <button type="button" onClick={() => setShared({ flipH: !s.flipH })} aria-pressed={s.flipH} className={`${iconBtn} ${s.flipH ? "bg-accent-soft! text-accent!" : ""}`}>
          <FlipHorizontal2 className="h-4 w-4" /> Mirror
        </button>
        <button type="button" onClick={() => setShared({ flipV: !s.flipV })} aria-pressed={s.flipV} className={`${iconBtn} ${s.flipV ? "bg-accent-soft! text-accent!" : ""}`}>
          <FlipVertical2 className="h-4 w-4" /> Upside down
        </button>
      </div>
      <Stack label="Straighten" hint="Levels a tilted horizon. The picture is enlarged just enough to hide the corners.">
        <Slider label="Straighten" min={-45} max={45} step={0.5} value={s.straighten} onChange={(v) => setShared({ straighten: v }, "straighten")} format={(v) => `${v > 0 ? "+" : ""}${v}°`} />
      </Stack>
      {s.rotate || s.flipH || s.flipV || s.straighten ? (
        <button type="button" onClick={() => setShared({ rotate: 0, flipH: false, flipV: false, straighten: 0 })} className="press mt-1 text-[0.76rem] font-medium text-accent hover:underline">
          Reset rotation
        </button>
      ) : null}
      <BatchNote what="Rotation" />
    </>
  );
}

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
      { key: "sharpen", label: "Sharpen", min: 0 },
      { key: "blur", label: "Soften", min: 0 },
      { key: "vignette", label: "Vignette", min: 0 },
    ],
  },
];

/** Every filter drawn on a thumbnail of the photo itself, so the choice is visual. */
function FilterStrip({ preview }: { preview: Preview | null }) {
  const filter = useImageStudio((s) => s.now.shared.filter);
  const setShared = useImageStudio((s) => s.setShared);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!preview) return;
    let live = true;
    const made: string[] = [];
    void (async () => {
      const k = 120 / Math.max(preview.bitmap.width, preview.bitmap.height);
      const small = await createImageBitmap(preview.bitmap, { resizeWidth: Math.max(1, Math.round(preview.bitmap.width * k)), resizeHeight: Math.max(1, Math.round(preview.bitmap.height * k)), resizeQuality: "medium" });
      const out: Record<string, string> = {};
      for (const f of Object.keys(FILTERS) as FilterId[]) {
        const c = renderEdit(small, small.width, small.height, { rotate: 0, flipH: false, flipV: false, straighten: 0, crop: null, regions: [], regionStrength: 0, resize: { mode: "none", width: 0, height: 0, percent: 100, pad: "", upscale: false }, adjust: NO_ADJUST, filter: f, watermark: { enabled: false } as Watermark }, { scale: 1, fullW: small.width, fullH: small.height, logo: null });
        const url = URL.createObjectURL(await c.convertToBlob({ type: "image/jpeg", quality: 0.8 }));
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
    <div className="scrollbar-none scroll-fade -mx-1 flex gap-2 overflow-x-auto px-1 pb-1" role="radiogroup" aria-label="Filter">
      {(Object.keys(FILTERS) as FilterId[]).map((f) => (
        <button key={f} type="button" role="radio" aria-checked={filter === f} onClick={() => setShared({ filter: f })} className="press group w-[4.25rem] shrink-0 text-center">
          <span className={`block aspect-square overflow-hidden rounded-xl bg-sunken ring-offset-2 ring-offset-surface transition-shadow ${filter === f ? "ring-2 ring-accent" : "ring-1 ring-line group-hover:ring-faint"}`}>
            {thumbs[f] && <img src={thumbs[f]} alt="" className="h-full w-full object-cover" />}
          </span>
          <span className={`mt-1 block truncate text-[0.7rem] font-medium ${filter === f ? "text-accent" : "text-mute"}`}>{FILTERS[f].label}</span>
        </button>
      ))}
    </div>
  );
}

export function AdjustPanel({ preview }: { preview: Preview | null }) {
  const a = useImageStudio((s) => s.now.shared.adjust);
  const filter = useImageStudio((s) => s.now.shared.filter);
  const setShared = useImageStudio((s) => s.setShared);
  const touched = filter !== "none" || Object.values(a).some(Boolean);
  return (
    <>
      <Stack label="Filter">
        <FilterStrip preview={preview} />
      </Stack>
      {SLIDERS.map((g) => (
        <div key={g.group} className="pt-2">
          <p className="pb-0.5 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{g.group}</p>
          {g.items.map((it) => (
            <div key={it.key} className="flex items-center gap-2 py-0.5" onDoubleClick={() => setShared((s) => ({ adjust: { ...s.adjust, [it.key]: 0 } }))}>
              <span className="w-[4.6rem] shrink-0 text-[0.78rem] text-ink-2">{it.label}</span>
              <div className="min-w-0 flex-1">
                <Slider label={it.label} min={it.min} max={100} value={a[it.key]} onChange={(v) => setShared((s) => ({ adjust: { ...s.adjust, [it.key]: v } }), `adj-${it.key}`)} format={(v) => (v > 0 && it.min < 0 ? `+${v}` : String(v))} />
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="mt-2 flex items-center justify-between">
        <Note>Double-click a slider to reset it.</Note>
        {touched && (
          <button type="button" onClick={() => setShared({ adjust: NO_ADJUST, filter: "none" })} className="press text-[0.76rem] font-medium text-accent hover:underline">
            Reset all
          </button>
        )}
      </div>
      <BatchNote what="The look" />
    </>
  );
}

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
            {logoUrl ? <img src={logoUrl} alt="Your logo" className="max-h-16 max-w-[80%] object-contain" /> : <span className="flex items-center gap-1.5 rounded-lg bg-surface/90 px-2.5 py-1 text-[0.78rem] font-medium text-ink-2"><ImagePlus className="h-4 w-4" /> Choose a logo</span>}
          </button>
        </Stack>
      )}
      <Stack label="Size">
        <Slider label="Size" min={2} max={100} value={wm.scale} onChange={(v) => set({ scale: v }, "wm-scale")} format={(v) => `${v}`} />
      </Stack>
      <Stack label="Opacity">
        <Slider label="Opacity" min={5} max={100} value={wm.opacity} onChange={(v) => set({ opacity: v }, "wm-opacity")} format={(v) => `${v}%`} />
      </Stack>
      <Stack label="Angle">
        <Slider label="Angle" min={-90} max={90} value={wm.angle} onChange={(v) => set({ angle: v }, "wm-angle")} format={(v) => `${v}°`} />
      </Stack>
      <Switch label="Repeat across the picture" hint="Harder to crop or paint out." checked={wm.tile} onChange={(tile) => set({ tile })} />
      {!wm.tile && (
        <Row label="Position">
          <PositionPicker value={wm.anchor} onChange={(anchor) => set({ anchor })} allowed={["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"]} />
        </Row>
      )}
      <BatchNote what="The watermark" />
    </>
  );
}

export function BlurPanel() {
  const { id, edit } = useActive();
  const mode = useImageStudio((s) => s.regionMode);
  const setMode = useImageStudio((s) => s.setRegionMode);
  const setPer = useImageStudio((s) => s.setPer);
  const strength = useImageStudio((s) => s.now.shared.regionStrength);
  const setShared = useImageStudio((s) => s.setShared);
  if (!id) return null;
  const regions = edit.regions;
  const setRegion = (r: Region, p: Partial<Region>) => setPer(id, { regions: regions.map((x) => (x.id === r.id ? { ...x, ...p } : x)) });
  return (
    <>
      <Row label="New areas">
        <Segmented value={mode} onChange={(v) => setMode(v as Region["mode"])} options={[{ value: "blur", label: "Blur" }, { value: "pixelate", label: "Pixelate" }, { value: "fill", label: "Black" }]} />
      </Row>
      {mode !== "fill" && (
        <Stack label="Strength">
          <Slider label="Strength" min={1} max={100} value={strength} onChange={(v) => setShared({ regionStrength: v }, "strength")} format={(v) => `${v}`} />
        </Stack>
      )}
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
      <Note>The pixels under each area are replaced in the saved file, not covered, so they can't be recovered.</Note>
    </>
  );
}

export function MetadataPanel({ onStrip }: { onStrip(): void }) {
  const images = useImageStudio((s) => s.images);
  const { img } = useActive();
  const busy = images.some((i) => !i.meta && !i.error);
  const withGps = images.filter((i) => i.meta?.gps).length;
  const withAny = images.filter((i) => i.meta && (i.meta.blocks.length || i.meta.fields.length)).length;
  const lossy = images.filter((i) => i.meta && !i.meta.lossless).length;
  const meta = img?.meta;
  return (
    <>
      {images.length > 1 && (
        <p className="py-1.5 text-[0.8rem] text-ink-2">
          {busy ? "Reading the photos…" : withAny ? `${withAny} of ${images.length} images carry metadata${withGps ? `, ${withGps} with their location` : ""}.` : "None of these images carries metadata."}
        </p>
      )}
      {meta?.gps && (
        <div className="mt-1 flex gap-2.5 rounded-xl bg-bad-soft px-3 py-2.5 text-[0.8rem] text-bad">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <span className="font-semibold">This photo reveals where it was taken.</span> Anyone you send the file to can see the exact spot.
          </p>
        </div>
      )}
      {meta && (meta.fields.length ? (
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 rounded-xl bg-sunken px-3 py-2.5 text-[0.76rem]">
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
      {meta && meta.blocks.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {meta.blocks.map((b) => (
            <span key={b} className="rounded-md bg-sunken px-1.5 py-0.5 text-[0.7rem] font-medium text-mute">
              {b}
            </span>
          ))}
        </div>
      )}
      <button
        type="button"
        onClick={onStrip}
        disabled={busy}
        className="press mt-3 h-11 w-full rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        Remove metadata{images.length > 1 ? ` from ${images.length} images` : ""}
      </button>
      <Note>
        JPG, PNG and WebP are cleaned without re-encoding, so every pixel stays exactly the same and photos still open the right way up.
        {lossy ? ` ${lossy} image${lossy === 1 ? " is" : "s are"} in a format that is cleaned by saving a fresh copy instead.` : ""}
      </Note>
    </>
  );
}
