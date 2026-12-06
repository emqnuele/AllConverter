import * as Comlink from "comlink";
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Download, Eye, FileImage, Images, MapPin, Plus, Redo2, Undo2, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { pools } from "@/engine";
import { IMAGE_ICON } from "../toolIcons";
import { NO_ADJUST, finalSize, isIdentity, orientedSize, renderEdit, type ImageEdit } from "@/engine/imageEdit";
import type { StudioFormat } from "@/engine/workers/imagestudio.worker";
import { bytes, download, sizeDelta } from "@/lib/format";
import { zipBlobs } from "@/lib/zip";
import { IMAGE_TOOLS, type ImageToolId } from "@/seo/image";
import { editFor, useImageStudio, type ExportFormat, type StudioImage } from "@/state/imageStudio";
import Select from "../ui/Select";
import { Slider } from "../pdf/panels/ui";
import StudioDropZone from "../StudioDropZone";
import CropOverlay from "./CropOverlay";
import { AdjustPanel, BlurPanel, CropPanel, MetadataPanel, ResizePanel, RotatePanel, WatermarkPanel, useActive } from "./ImagePanels";
import { PREVIEW_SIDE, previewOf, type Preview } from "./preview";
import RegionOverlay from "./RegionOverlay";
import { useDraft } from "./useDraft";

const HINT: Record<ImageToolId, string> = {
  resize: "Pixels, percent or ready sizes",
  crop: "Free or to a ratio",
  rotate: "Turn, mirror, straighten",
  adjust: "Light, colour and filters",
  watermark: "Text or logo",
  blur: "Hide faces and text",
  metadata: "Strip location and camera",
};

const spring = { type: "spring", bounce: 0, duration: 0.4 } as const;

/** Formats kept as they are; the rest are saved as something every app opens. */
const SAME: Record<string, StudioFormat> = { jpg: "jpg", png: "png", webp: "webp", avif: "avif", heic: "jpg", gif: "png", bmp: "png", tiff: "png" };
const formatFor = (img: StudioImage, f: ExportFormat): StudioFormat => (f === "same" ? (SAME[img.ext] ?? "png") : f);

function createMeter() {
  let value = 0;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(v: number) {
      value = v;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
type Meter = ReturnType<typeof createMeter>;

let logoSeq = 0;

function BusyBar({ label, meter }: { label: string; meter: Meter }) {
  const pct = useSyncExternalStore(meter.subscribe, meter.get, meter.get);
  return (
    <div className="relative mt-3 h-11 overflow-hidden rounded-xl bg-sunken" role="status">
      <m.div className="absolute inset-y-0 left-0 bg-accent/15" animate={{ width: `${pct * 100}%` }} transition={spring} />
      <p className="tabular relative flex h-full items-center justify-center text-[0.84rem] font-medium text-ink-2">
        {label} {Math.round(pct * 100)}%
      </p>
    </div>
  );
}

interface Result {
  blob: Blob;
  name: string;
  note: string;
  before: number;
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export default function ImageStudio({ dragging }: { dragging: boolean }) {
  const images = useImageStudio((s) => s.images);
  const tool = useImageStudio((s) => s.tool);
  const setTool = useImageStudio((s) => s.setTool);
  const add = useImageStudio((s) => s.add);
  const remove = useImageStudio((s) => s.remove);
  const clear = useImageStudio((s) => s.clear);
  const setActive = useImageStudio((s) => s.setActive);
  const undo = useImageStudio((s) => s.undo);
  const redo = useImageStudio((s) => s.redo);
  const canUndo = useImageStudio((s) => s.past.length > 0);
  const canRedo = useImageStudio((s) => s.future.length > 0);
  const format = useImageStudio((s) => s.format);
  const setFormat = useImageStudio((s) => s.setFormat);
  const quality = useImageStudio((s) => s.quality);
  const setQuality = useImageStudio((s) => s.setQuality);
  const logo = useImageStudio((s) => s.logo);
  const regionMode = useImageStudio((s) => s.regionMode);
  const setPer = useImageStudio((s) => s.setPer);
  const setInfo = useImageStudio((s) => s.setInfo);
  const { id, img, edit } = useActive();

  const [preview, setPreview] = useState<Preview | null>(null);
  const [comparing, setComparing] = useState(false);
  const [ratio, setRatio] = useState<number | "free" | "original">("free");
  const [busy, setBusy] = useState<string | null>(null);
  const meter = useMemo(createMeter, []);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logoBitmap, setLogoBitmap] = useState<ImageBitmap | null>(null);
  const [asSaved, setAsSaved] = useState(false);
  const [savedBitmap, setSavedBitmap] = useState<ImageBitmap | null>(null);
  const [small, setSmall] = useState<ImageBitmap | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastChange = useRef(0);

  const index = images.findIndex((i) => i.id === id);
  const uncropped = tool === "crop" || tool === "blur";

  // the active image's screen copy; its full size goes to the store for the size readouts
  useEffect(() => {
    if (!img) return setPreview(null);
    let live = true;
    previewOf(img).then(
      (p) => {
        if (!live) return;
        setPreview(p);
        if (!img.width) setInfo(img.id, { width: p.fullW, height: p.fullH });
      },
      () => live && setInfo(img.id, { error: "This image could not be opened." }),
    );
    return () => void (live = false);
  }, [img?.id]);

  // what each photo gives away is read once, in the background, for the badges and the metadata tool
  useEffect(() => {
    const todo = images.filter((i) => !i.meta && !i.error);
    if (!todo.length) return;
    let live = true;
    void (async () => {
      for (const i of todo) {
        if (!live) return;
        try {
          const { meta, alpha } = await pools.imagestudio.run((api) => api.inspect(i.file, i.ext));
          setInfo(i.id, { meta, alpha });
        } catch {
          setInfo(i.id, { meta: { fields: [], gps: null, orientation: 1, blocks: [], lossless: false } });
        }
      }
    })();
    return () => void (live = false);
  }, [images.length]);

  // a quarter of the pixels, drawn while a slider is moving so the picture keeps up with the hand
  useEffect(() => {
    if (!preview) return setSmall(null);
    let live = true;
    const k = 700 / Math.max(preview.bitmap.width, preview.bitmap.height);
    if (k >= 1) return setSmall(null);
    void createImageBitmap(preview.bitmap, { resizeWidth: Math.round(preview.bitmap.width * k), resizeHeight: Math.round(preview.bitmap.height * k), resizeQuality: "medium" }).then((b) =>
      live ? setSmall(b) : b.close(),
    );
    return () => void (live = false);
  }, [preview]);
  useEffect(() => () => small?.close(), [small]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [images.length > 0]);

  useEffect(() => {
    if (!logo) return setLogoBitmap(null);
    let live = true;
    void createImageBitmap(logo).then((b) => (live ? setLogoBitmap(b) : b.close()), () => setError("That logo could not be opened."));
    return () => void (live = false);
  }, [logo]);

  // the active image saved in the background, for its real size, a look at the compression and an instant save
  const logoId = useMemo(() => (logo ? ++logoSeq : 0), [logo]);
  // past this many pixels a fresh save on every change would keep the processor busy for seconds
  const draftable = img && !img.error && tool !== "metadata" && (img.width ?? 0) * (img.height ?? 0) <= 24e6;
  const draftKey = draftable ? JSON.stringify([img.id, edit, formatFor(img, format), quality, logoId]) : null;
  const { draft, pending } = useDraft(draftKey, () => cleanOne(img!, edit, format, () => {}));
  const showSaved = asSaved && !uncropped;
  const [savedFull, setSavedFull] = useState<[number, number]>([1, 1]);

  useEffect(() => {
    if (!showSaved || !draft) return;
    let live = true;
    void createImageBitmap(draft.blob).then(async (full) => {
      const k = PREVIEW_SIDE / Math.max(full.width, full.height);
      const dims: [number, number] = [full.width, full.height];
      const b = k < 1 ? await createImageBitmap(full, { resizeWidth: Math.round(full.width * k), resizeHeight: Math.round(full.height * k), resizeQuality: "high" }) : full;
      if (b !== full) full.close();
      if (!live) return b.close();
      setSavedFull(dims);
      setSavedBitmap((old) => (old?.close(), b));
    }, () => {});
    return () => void (live = false);
  }, [showSaved, draft]);
  useEffect(() => {
    setSavedBitmap((old) => (old?.close(), null));
  }, [showSaved, img?.id]);

  // one frame per change at most; changes in quick succession draw the small copy, then the sharp one once they stop
  useEffect(() => {
    const c = view.current;
    if (!c || !preview || !box) return;
    const t = performance.now();
    const quick = t - lastChange.current < 250 && Boolean(small);
    lastChange.current = t;
    const draw = (src: ImageBitmap) => {
      const { fullW, fullH } = preview;
      const k = src.width / fullW;
      const out: CanvasImageSource & { width: number; height: number } = comparing
        ? src
        : showSaved && savedBitmap
          ? savedBitmap
          : renderEdit(src, src.width, src.height, edit, { scale: k, fullW, fullH, uncropped, logo: logoBitmap });
      if (c.width !== out.width || c.height !== out.height) {
        c.width = out.width;
        c.height = out.height;
      }
      const x = c.getContext("2d")!;
      x.clearRect(0, 0, c.width, c.height);
      x.drawImage(out, 0, 0);
      // the shown size follows the output's shape, never past its real pixel size
      const realW = out === savedBitmap ? savedFull[0] : out.width / k;
      const fit = Math.min(box.w / out.width, box.h / out.height, realW / out.width);
      c.style.width = `${Math.max(1, Math.round(out.width * fit))}px`;
      c.style.height = `${Math.max(1, Math.round(out.height * fit))}px`;
    };
    let frame = requestAnimationFrame(() => draw(quick ? small! : preview.bitmap));
    const settle = quick ? setTimeout(() => (frame = requestAnimationFrame(() => draw(preview.bitmap))), 160) : 0;
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [preview, small, box, edit, uncropped, comparing, logoBitmap, showSaved, savedBitmap]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const k = e.key.toLowerCase();
      if ((e.metaKey || e.ctrlKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && k === "y") {
        e.preventDefault();
        redo();
      } else if (e.key === "\\" && !e.repeat) setComparing(true);
      else if (!uncropped && (e.key === "ArrowRight" || e.key === "ArrowLeft") && images.length > 1) {
        const next = images[(index + (e.key === "ArrowRight" ? 1 : images.length - 1)) % images.length];
        if (next) setActive(next.id);
      }
    };
    const onUp = (e: KeyboardEvent) => e.key === "\\" && setComparing(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
    };
  }, [undo, redo, images, index, uncropped, setActive]);

  // a change makes a shown result stale
  useEffect(() => setResult(null), [edit, format, quality]);

  const run = async (label: string, fn: (progress: (p: number) => void) => Promise<Result>) => {
    setError(null);
    setResult(null);
    setBusy(label);
    meter.set(0);
    try {
      setResult(await fn((p) => meter.set(Math.max(meter.get(), Math.min(1, p)))));
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  /** Lossless where the format allows, a fresh copy otherwise; either way no metadata survives. */
  const cleanOne = async (i: StudioImage, e: ImageEdit, f: ExportFormat, onProgress: (p: number) => void) => {
    const fmt = formatFor(i, f);
    if (isIdentity(e) && fmt === i.ext) {
      const stripped = await pools.imagestudio.run((api) => api.strip(i.file, i.ext));
      if (stripped) return { blob: stripped, ext: i.ext, lossless: true };
    }
    const out = await pools.imagestudio.run((api) => api.render(i.file, i.ext, e, logo, fmt, quality, Comlink.proxy(onProgress)));
    return { blob: out.blob, ext: fmt, lossless: false };
  };

  const saveAll = (stripOnly: boolean) =>
    run(stripOnly ? "Removing metadata" : images.length > 1 ? "Saving images" : "Saving", async (progress) => {
      const state = useImageStudio.getState();
      const usable = images.filter((i) => !i.error);
      const before = usable.reduce((n, i) => n + i.file.size, 0);
      const files: { name: string; blob: Blob }[] = new Array(usable.length);
      let lossless = 0;
      // two at a time, as many as the pool has workers
      let next = 0;
      let done = 0;
      const worker = async () => {
        while (next < usable.length) {
          const at = next++;
          const i = usable[at]!;
          const e = stripOnly ? { ...editFor(state, null), ...IDENTITY, watermark: { ...state.now.shared.watermark, enabled: false } } : editFor(state, i.id);
          const r = await cleanOne(i, e, stripOnly ? "same" : format, (p) => progress((done + p) / usable.length));
          if (r.lossless) lossless++;
          files[at] = { name: `${i.stem}${stripOnly ? "" : "-edited"}.${r.ext}`, blob: r.blob };
          progress(++done / usable.length);
        }
      };
      await Promise.all([worker(), worker()]);
      const note = stripOnly ? (lossless === files.length ? "Metadata removed, pixels untouched" : "Metadata removed") : files.length > 1 ? `${files.length} images saved` : "Image saved";
      const r = files.length === 1 ? { ...files[0]!, note, before } : { blob: await zipBlobs(dedupe(files)), name: stripOnly ? "images-clean.zip" : "images-edited.zip", note: `${note}, in a ZIP`, before };
      download(r.blob, r.name);
      return r;
    });

  /** A single image whose file is already made downloads at once. */
  const save = () => {
    const usable = images.filter((i) => !i.error);
    if (usable.length === 1 && draft && img && usable[0]!.id === img.id) {
      const r = { blob: draft.blob, name: `${img.stem}-edited.${draft.ext}`, note: "Image saved", before: img.file.size };
      download(r.blob, r.name);
      setError(null);
      setResult(r);
      return;
    }
    void saveAll(false);
  };

  if (!images.length)
    return (
      <>
        <input ref={fileInput} type="file" multiple accept="image/*,.heic,.heif,.tif,.tiff,.avif" hidden onChange={(e) => (e.target.files && add([...e.target.files]), (e.target.value = ""))} />
        <StudioDropZone icon={tool ? IMAGE_ICON[tool] : Images} title="Drop images here" dragging={dragging} onPick={() => fileInput.current?.click()} />
      </>
    );

  const wide = "min(76rem, calc(100vw - 2rem))";
  const Icon = tool ? IMAGE_ICON[tool] : null;
  const verb = tool ? IMAGE_TOOLS.find((t) => t.id === tool)!.verb : "";
  const size = preview ? finalSize(preview.fullW, preview.fullH, edit) : null;
  const [gw, gh] = preview ? orientedSize(preview.fullW, preview.fullH, edit) : [1, 1];
  const ratioNorm = ratio === "free" ? null : ratio === "original" ? 1 : ratio * (gh / gw);
  const fmt = img ? formatFor(img, format) : "jpg";

  return (
    <section
      className={`surface overflow-clip rounded-[1.6rem] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
      style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}
    >
      <input ref={fileInput} type="file" multiple accept="image/*,.heic,.heif,.tif,.tiff,.avif" hidden onChange={(e) => (e.target.files && add([...e.target.files]), (e.target.value = ""))} />
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
        <p className="min-w-0 flex-1 truncate text-[0.84rem] font-medium text-ink-2">
          {images.length > 1 ? `${index + 1} of ${images.length} · ` : ""}
          <span className="text-ink">{img?.name}</span>
          {img?.width && (
            <span className="tabular ml-2 text-faint">
              {img.width} × {img.height}
              {size && (size[0] !== img.width || size[1] !== img.height) && <span className="text-ink-2"> to {size[0]} × {size[1]}</span>}
            </span>
          )}
        </p>
        <div className="flex items-center gap-0.5">
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className="press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken disabled:opacity-30">
            <Undo2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className="press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken disabled:opacity-30">
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onPointerDown={() => setComparing(true)}
            onPointerUp={() => setComparing(false)}
            onPointerLeave={() => setComparing(false)}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && setComparing(true)}
            onKeyUp={() => setComparing(false)}
            title="Hold to see the original (or hold \)"
            className={`press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium hover:bg-sunken ${comparing ? "bg-sunken text-ink" : "text-ink-2"}`}
          >
            <Eye className="h-3.5 w-3.5" /> Compare
          </button>
          <button
            type="button"
            onClick={() => setAsSaved((v) => !v)}
            aria-pressed={asSaved}
            disabled={uncropped || tool === "metadata"}
            title="Show the picture exactly as the saved file will look, compression included"
            className={`press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium hover:bg-sunken disabled:opacity-30 ${asSaved ? "bg-accent-soft text-accent hover:bg-accent-soft" : "text-ink-2"}`}
          >
            <FileImage className="h-3.5 w-3.5" /> As saved
          </button>
        </div>
        <button type="button" onClick={() => fileInput.current?.click()} className="press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken">
          <Plus className="h-3.5 w-3.5" /> Add
        </button>
        <button type="button" onClick={() => (clear(), setResult(null), setError(null))} className="press h-8 rounded-lg px-2.5 text-[0.8rem] font-medium text-mute hover:bg-sunken hover:text-ink">
          Clear
        </button>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0">
          <div ref={stage} className="relative flex h-[min(64vh,38rem)] min-h-[18rem] items-center justify-center bg-sunken/50 p-4 sm:p-6">
            {images.length > 1 && !uncropped && (
              <>
                <button type="button" aria-label="Previous image" onClick={() => setActive(images[(index + images.length - 1) % images.length]!.id)} className="press absolute top-1/2 left-2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-ink-2 shadow ring-1 ring-line hover:text-ink">
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button type="button" aria-label="Next image" onClick={() => setActive(images[(index + 1) % images.length]!.id)} className="press absolute top-1/2 right-2 z-10 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-surface/90 text-ink-2 shadow ring-1 ring-line hover:text-ink">
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
            {img?.error ? (
              <p className="text-[0.88rem] text-bad">{img.error}</p>
            ) : !preview ? (
              <p className="animate-pulse text-[0.88rem] text-mute">Opening…</p>
            ) : (
              <m.div key={img?.id} initial={{ opacity: 0, scale: 0.985 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className="checker relative inline-block max-h-full max-w-full shadow-[0_8px_30px_-12px_rgb(0_0_0/0.35)]">
                <canvas ref={view} className="block" aria-label={`Preview of ${img?.name}`} role="img" />
                {tool === "crop" && !comparing && id && (
                  <CropOverlay rect={edit.crop} ratio={ratioNorm} onChange={(r, key) => setPer(id, { crop: r }, key)} />
                )}
                {tool === "blur" && !comparing && id && <RegionOverlay regions={edit.regions} mode={regionMode} onChange={(regions, key) => setPer(id, { regions }, key)} />}
                <AnimatePresence>
                  {(comparing || showSaved) && (
                    <m.span key={comparing ? "o" : "s"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="absolute top-2 left-2 rounded-md bg-black/60 px-2 py-0.5 text-[0.72rem] font-medium text-white">
                      {comparing ? "Original" : draft ? "As saved" : "Updating…"}
                    </m.span>
                  )}
                </AnimatePresence>
              </m.div>
            )}
          </div>

          {images.length > 1 && (
            <ul className="scrollbar-none scroll-fade flex gap-2 overflow-x-auto border-t border-line px-4 py-3 sm:px-5" aria-label="Images">
              {images.map((i) => (
                <m.li key={i.id} layout initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className="group relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setActive(i.id)}
                    aria-current={i.id === id}
                    aria-label={i.name}
                    title={i.name}
                    className={`press block h-14 w-14 overflow-hidden rounded-xl bg-sunken ring-offset-2 ring-offset-surface ${i.id === id ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-faint"}`}
                  >
                    {i.thumb && <img src={i.thumb} alt="" className="h-full w-full object-cover" />}
                  </button>
                  {i.meta?.gps && (
                    <span className="pointer-events-none absolute -bottom-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-bad text-white ring-2 ring-surface" title="Has its location">
                      <MapPin className="h-2.5 w-2.5" />
                    </span>
                  )}
                  <button type="button" onClick={() => remove(i.id)} aria-label={`Remove ${i.name}`} className="press absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100">
                    <X className="h-3 w-3" strokeWidth={2.5} />
                  </button>
                </m.li>
              ))}
            </ul>
          )}
        </div>

        <aside className="border-t border-line bg-canvas/40 px-4 py-4 lg:border-t-0 lg:border-l sm:px-5" aria-label="Tools">
          <div className="lg:sticky lg:top-4">
            <AnimatePresence mode="wait" initial={false}>
              {tool && Icon ? (
                <m.div key={tool} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }} transition={{ duration: 0.16 }}>
                  <button type="button" onClick={() => setTool(null)} className="press -ml-1.5 flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.76rem] font-medium text-mute hover:bg-sunken hover:text-ink">
                    <ArrowLeft className="h-3.5 w-3.5" /> All tools
                  </button>
                  <div className="mt-2 flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Icon className="h-[18px] w-[18px]" />
                    </span>
                    <h2 className="text-[1rem] font-semibold tracking-[-0.01em] text-ink">{verb}</h2>
                  </div>
                  <div className="mt-2 max-h-[calc(100vh-18rem)] overflow-y-auto pr-1 lg:max-h-none lg:overflow-visible">
                    {tool === "resize" && <ResizePanel preview={preview} />}
                    {tool === "crop" && <CropPanel preview={preview} ratio={ratio} setRatio={setRatio} />}
                    {tool === "rotate" && <RotatePanel />}
                    {tool === "adjust" && <AdjustPanel preview={preview} />}
                    {tool === "watermark" && <WatermarkPanel />}
                    {tool === "blur" && <BlurPanel />}
                    {tool === "metadata" && <MetadataPanel onStrip={() => void saveAll(true)} />}
                  </div>
                </m.div>
              ) : (
                <m.nav key="picker" aria-label="Image tools" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 8 }} transition={{ duration: 0.16 }} className="grid grid-cols-1 gap-1">
                  {IMAGE_TOOLS.map((t) => {
                    const TIcon = IMAGE_ICON[t.id];
                    return (
                      <button key={t.id} type="button" onClick={() => setTool(t.id)} className="press flex items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-sunken">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2">
                          <TIcon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-[0.86rem] font-medium text-ink">{t.verb}</span>
                          <span className="block truncate text-[0.74rem] text-faint">{HINT[t.id]}</span>
                        </span>
                      </button>
                    );
                  })}
                </m.nav>
              )}
            </AnimatePresence>

            {tool !== "metadata" && (
              <div className="mt-4 border-t border-line pt-4">
                <div className="flex items-center gap-2">
                  <span className="text-[0.82rem] font-medium text-ink-2">Save as</span>
                  <Select value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)} aria-label="Format" className="ml-auto w-36">
                    <option value="same">Same format</option>
                    <option value="jpg">JPG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                    <option value="avif">AVIF</option>
                  </Select>
                </div>
                {fmt !== "png" && (
                  <div className="mt-2">
                    <Slider label="Quality" min={40} max={100} value={quality} onChange={setQuality} format={(v) => `${v}%`} />
                  </div>
                )}
                {size && img && (
                  <p className="tabular mt-2 text-[0.74rem] text-faint" aria-live="polite">
                    {fmt.toUpperCase()}, {size[0]} × {size[1]} px,{" "}
                    {draft ? (
                      <>
                        <span className="text-ink-2">{bytes(draft.blob.size)}</span>
                        {sizeDelta(img.file.size, draft.blob.size) && <span className={draft.blob.size < img.file.size ? "text-ok" : ""}> ({sizeDelta(img.file.size, draft.blob.size)})</span>}
                      </>
                    ) : pending ? (
                      <span className="animate-pulse">measuring</span>
                    ) : null}
                    {images.length > 1 ? " for this image" : ""}. No metadata is kept.
                  </p>
                )}
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={save}
                  className="press mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <Download className="h-4 w-4" />
                  {images.length > 1 ? `Save ${images.length} images` : "Save image"}
                </button>
              </div>
            )}

            <AnimatePresence initial={false}>
              {busy && (
                <m.div key="busy" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring} className="overflow-hidden">
                  <BusyBar label={busy} meter={meter} />
                </m.div>
              )}
            </AnimatePresence>
            {error && (
              <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-[0.8rem] text-bad" role="alert">
                {error}
              </p>
            )}
            <AnimatePresence initial={false}>
              {result && !busy && (
                <m.div key={result.name + result.blob.size} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="mt-3 rounded-xl border border-line bg-surface p-3">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok text-white">
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[0.84rem] font-medium text-ink">{result.note}</p>
                      <p className="tabular truncate text-[0.74rem] text-mute">
                        {bytes(result.before)} to {bytes(result.blob.size)}
                        {sizeDelta(result.before, result.blob.size) && <span className="ml-1.5 font-semibold text-ok">{sizeDelta(result.before, result.blob.size)}</span>}
                      </p>
                    </div>
                  </div>
                  <button type="button" onClick={() => download(result.blob, result.name)} className="press mt-2 ml-7 text-[0.76rem] font-medium text-accent hover:underline">
                    Download again
                  </button>
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </aside>
      </div>
    </section>
  );
}

const IDENTITY: Partial<ImageEdit> = {
  rotate: 0,
  flipH: false,
  flipV: false,
  straighten: 0,
  crop: null,
  regions: [],
  resize: { mode: "none", width: 0, height: 0, percent: 100, pad: "", upscale: false },
  filter: "none",
  adjust: NO_ADJUST,
};

/** Photos from different folders can share a name; a zip needs each once. */
function dedupe(files: { name: string; blob: Blob }[]) {
  const seen = new Map<string, number>();
  return files.map((f) => {
    const n = seen.get(f.name) ?? 0;
    seen.set(f.name, n + 1);
    return n ? { ...f, name: f.name.replace(/(\.[^.]+)$/, ` (${n + 1})$1`) } : f;
  });
}
