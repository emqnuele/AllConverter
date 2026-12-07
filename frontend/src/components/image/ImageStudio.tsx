import * as Comlink from "comlink";
import {
  Check,
  ClipboardCopy,
  Crop,
  Download,
  Eye,
  FileImage,
  Frame,
  Images,
  Layers as LayersIcon,
  Aperture,
  Bandage,
  Wand2,
  MapPin,
  Minus,
  Palette,
  PenLine,
  Plus,
  Redo2,
  Scaling,
  Scissors,
  ShieldCheck,
  SlidersHorizontal,
  Stamp,
  Type,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { pools } from "@/engine";
import { mattingPool, visionPool } from "@/engine/ai";
import { DEFAULT_EDIT, finalSize, isIdentity, orientedSize, type ImageEdit, type RenderStage, type Retouch } from "@/engine/imageEdit";
import type { StudioFormat } from "@/engine/workers/imagestudio.worker";
import { bytes, download, sizeDelta } from "@/lib/format";
import { zipBlobs } from "@/lib/zip";
import { editFor, useImageStudio, type ExportFormat, type StudioImage, type StudioTool } from "@/state/imageStudio";
import Select from "../ui/Select";
import { Slider } from "../pdf/panels/ui";
import StudioDropZone from "../StudioDropZone";
import { CloseButton, EditedDot, QuickStart } from "../StudioBits";
import CropOverlay from "./CropOverlay";
import DrawOverlay from "./DrawOverlay";
import { DevelopPanel } from "./DevelopPanel";
import LayerOverlay from "./LayerOverlay";
import MaskOverlay from "./MaskOverlay";
import RetouchOverlay from "./RetouchOverlay";
import WandOverlay from "./WandOverlay";
import { LayersPanel } from "./LayersPanel";
import {
  AdjustPanel,
  BackgroundPanel,
  CropPanel,
  DrawPanel,
  FiltersPanel,
  FramePanel,
  PrivacyPanel,
  ResizePanel,
  RetouchPanel,
  WandPanel,
  TextPanel,
  WatermarkPanel,
  newText,
  useActive,
  type DrawTool,
} from "./ImagePanels";
import { PREVIEW_SIDE, previewOf, type Preview } from "./preview";
import { previewRenderer } from "./previewRenderer";
import RegionOverlay from "./RegionOverlay";
import TextOverlay from "./TextOverlay";
import { useDraft } from "./useDraft";
import NextSteps from "../NextSteps";

interface RailItem {
  id: StudioTool;
  label: string;
  hint: string;
  icon: LucideIcon;
  key: string;
}

/** grouped the way the work goes: shape the picture, set its look, put things on it, then clean it up */
const RAIL: RailItem[][] = [
  [
    { id: "crop", label: "Crop", hint: "Crop, rotate, flip and straighten", icon: Crop, key: "c" },
    { id: "resize", label: "Resize", hint: "Pixels, percent or ready sizes", icon: Scaling, key: "r" },
  ],
  [
    { id: "adjust", label: "Adjust", hint: "Light, colour and detail", icon: SlidersHorizontal, key: "a" },
    { id: "develop", label: "Curves", hint: "Curves, levels, colour mixer and grading", icon: Aperture, key: "e" },
    { id: "filters", label: "Filters", hint: "One-click looks", icon: Palette, key: "f" },
  ],
  [
    { id: "retouch", label: "Retouch", hint: "Heal, clone, smudge, liquify, dodge and burn with a brush", icon: Bandage, key: "j" },
    { id: "wand", label: "Select", hint: "Magic wand: pick a colour area, then erase, fill or edit it", icon: Wand2, key: "m" },
    { id: "layers", label: "Layers", hint: "Images, shapes and gradients with blend modes", icon: LayersIcon, key: "l" },
    { id: "text", label: "Text", hint: "Titles, captions and labels", icon: Type, key: "t" },
    { id: "draw", label: "Draw", hint: "Arrows, shapes and highlights", icon: PenLine, key: "d" },
    { id: "watermark", label: "Stamp", hint: "Watermark with text or a logo", icon: Stamp, key: "w" },
    { id: "frame", label: "Frame", hint: "Borders, rounded corners, shadow", icon: Frame, key: "b" },
  ],
  [
    { id: "background", label: "Cut out", hint: "Remove or replace the background", icon: Scissors, key: "g" },
    { id: "privacy", label: "Privacy", hint: "Hide areas and strip metadata", icon: ShieldCheck, key: "p" },
  ],
];
const RAIL_FLAT = RAIL.flat();
/** the tools people open the editor for most, offered before there is a picture */
const QUICK: StudioTool[] = ["crop", "resize", "adjust", "background", "text", "retouch"];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The tools that hold a change to this picture, so the rail can mark them. */
function editedTools(e: ImageEdit): Set<StudioTool> {
  const d = DEFAULT_EDIT;
  const on = new Set<StudioTool>();
  if (e.rotate || e.flipH || e.flipV || e.straighten || e.crop) on.add("crop");
  if (e.resize.mode !== "none") on.add("resize");
  if (!same(e.adjust, d.adjust)) on.add("adjust");
  if (!same(e.develop, d.develop)) on.add("develop");
  if (e.filter !== "none") on.add("filters");
  if (e.retouch.length) on.add("retouch");
  if (e.selects.length) on.add("wand");
  if (e.layers.length) on.add("layers");
  if (e.texts.length) on.add("text");
  if (e.strokes.length) on.add("draw");
  if (e.watermark.enabled) on.add("watermark");
  if (e.frame.padding || e.frame.radius || e.frame.shadow) on.add("frame");
  if (e.background.mode !== "keep") on.add("background");
  if (e.regions.length) on.add("privacy");
  return on;
}

/** a small made-up landscape, so the editor can be tried without a photo at hand */
async function sampleImage(): Promise<File> {
  const w = 1600, h = 1067;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d")!;
  const sky = x.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, "#2b5d8c");
  sky.addColorStop(0.55, "#f1a467");
  sky.addColorStop(1, "#f7d29a");
  x.fillStyle = sky;
  x.fillRect(0, 0, w, h);
  x.fillStyle = "#fff3d6";
  x.beginPath();
  x.arc(w * 0.68, h * 0.5, 70, 0, Math.PI * 2);
  x.fill();
  const hills: [string, number, number][] = [["#6b4e71", 0.52, 90], ["#3f3b5c", 0.62, 70], ["#232a3f", 0.74, 55]];
  for (const [color, base, amp] of hills) {
    x.fillStyle = color;
    x.beginPath();
    x.moveTo(0, h);
    for (let i = 0; i <= w; i += 20) x.lineTo(i, h * base - Math.sin(i / 180 + base * 9) * amp - Math.sin(i / 67) * amp * 0.25);
    x.lineTo(w, h);
    x.fill();
  }
  const sea = x.createLinearGradient(0, h * 0.82, 0, h);
  sea.addColorStop(0, "#2d4a6b");
  sea.addColorStop(1, "#14223a");
  x.fillStyle = sea;
  x.fillRect(0, h * 0.82, w, h * 0.18);
  x.fillStyle = "rgb(255 233 190 / 0.5)";
  for (let i = 0; i < 14; i++) x.fillRect(w * 0.68 - 60 + Math.sin(i * 2.3) * 30, h * 0.83 + i * 12, 120 - i * 6, 3);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.92));
  return new File([blob], "sample-sunset.jpg", { type: "image/jpeg" });
}
const TITLE: Record<StudioTool, string> = {
  crop: "Crop and rotate",
  resize: "Resize",
  adjust: "Adjust",
  filters: "Filters",
  develop: "Curves and colour",
  layers: "Layers",
  retouch: "Retouch",
  wand: "Magic wand",
  text: "Text",
  draw: "Draw and annotate",
  watermark: "Watermark",
  frame: "Frame",
  background: "Background",
  privacy: "Privacy",
};

const STAGE: Partial<Record<StudioTool, RenderStage>> = { crop: "uncropped", privacy: "uncropped", retouch: "uncropped", wand: "uncropped", text: "annotate", draw: "annotate", layers: "annotate" };

/** Formats kept as they are; the rest are saved as something every app opens. */
const SAME: Record<string, StudioFormat> = { jpg: "jpg", png: "png", webp: "webp", avif: "avif", heic: "jpg", gif: "png", bmp: "png", tiff: "png", psd: "psd" };
const wantsAlpha = (e: ImageEdit) => e.background.mode === "transparent" || (e.frame.color === "transparent" && (e.frame.padding > 0 || e.frame.radius > 0));
function formatFor(img: StudioImage, f: ExportFormat, e: ImageEdit): StudioFormat {
  if (f !== "same") return f;
  const same = SAME[img.ext] ?? "png";
  // a "same format" jpg would flatten a cut-out onto black, so it turns into a png
  return same === "jpg" && wantsAlpha(e) ? "png" : same;
}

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

function BusyBar({ label, meter }: { label: string; meter: Meter }) {
  const pct = useSyncExternalStore(meter.subscribe, meter.get, meter.get);
  return (
    <div className="relative mt-2 h-10 overflow-hidden rounded-xl bg-sunken" role="status">
      <div className="absolute inset-y-0 left-0 bg-accent/15 transition-[width] duration-200" style={{ width: `${pct * 100}%` }} />
      <p className="tabular relative flex h-full items-center justify-center text-[0.82rem] font-medium text-ink-2">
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

let logoSeq = 0;

/** only the pictures this edit's layers show are sent to the worker */
function usedAssets(e: ImageEdit, all: Record<string, Blob>): Record<string, Blob> {
  const out: Record<string, Blob> = {};
  for (const l of e.layers) if (l.asset && l.visible && all[l.asset]) out[l.asset] = all[l.asset]!;
  for (const r of e.retouch) if (r.patch && all[r.patch]) out[r.patch] = all[r.patch]!;
  return out;
}
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const barBtn = "press flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30";
const MAX_PCT = 8;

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
  const assets = useImageStudio((s) => s.assets);
  const regionMode = useImageStudio((s) => s.regionMode);
  const setPer = useImageStudio((s) => s.setPer);
  const setShared = useImageStudio((s) => s.setShared);
  const setInfo = useImageStudio((s) => s.setInfo);
  const selected = useImageStudio((s) => s.selected);
  const select = useImageStudio((s) => s.select);
  const pen = useImageStudio((s) => s.pen);
  const brush = useImageStudio((s) => s.brush);
  const cloneFrom = useImageStudio((s) => s.cloneFrom);
  const wand = useImageStudio((s) => s.wand);
  const maskPaint = useImageStudio((s) => s.maskPaint);
  const maskBrush = useImageStudio((s) => s.maskBrush);
  const setCloneFrom = useImageStudio((s) => s.setCloneFrom);
  const { id, img, edit } = useActive();

  const [preview, setPreview] = useState<Preview | null>(null);
  const [comparing, setComparing] = useState(false);
  const [ratio, setRatio] = useState<number | "free" | "original">("free");
  const [drawMode, setDrawMode] = useState<DrawTool>(pen.kind);
  const [busy, setBusy] = useState<string | null>(null);
  const meter = useMemo(createMeter, []);
  const [cutting, setCutting] = useState<number | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // bumped when the worker gets a new logo, cut-out or layer picture, so the picture is drawn again
  const [inputs, setInputs] = useState(0);
  const renderer = previewRenderer();
  // the AI eraser: the stroke is filled in by mi-gan in a worker and kept as a small patch the brush list draws back
  const [erasing, setErasing] = useState<number | null>(null);
  const [eraseNote, setEraseNote] = useState<string | null>(null);
  const eraseStroke = async (stroke: Retouch) => {
    const st = useImageStudio.getState();
    const target = st.activeId;
    if (!preview || !target || erasing !== null) return;
    setErasing(0);
    setEraseNote(null);
    try {
      const e = editFor(st, target);
      const used = usedAssets({ ...e, layers: [] }, st.assets);
      const picture = await createImageBitmap(preview.bitmap);
      const { patch, box } = await visionPool.run((api) =>
        api.erase(Comlink.transfer(picture, [picture]), e, used, stroke, Comlink.proxy((p: number) => setErasing(Math.min(0.99, p)))),
      );
      const key = useImageStudio.getState().addAsset(patch);
      useImageStudio.getState().setPer(target, (p) => ({ retouch: [...p.retouch, { ...stroke, patch: key, box }] }), `retouch-${stroke.id}`);
    } catch (err) {
      console.warn("[allconverter] ai erase failed:", err);
      setEraseNote((err as Error).message || "The eraser couldn't fill this in.");
      setTimeout(() => setEraseNote(null), 5000);
    } finally {
      setErasing(null);
    }
  };
  useEffect(() => () => renderer.release(), [renderer]);
  const [asSaved, setAsSaved] = useState(false);
  const [savedBitmap, setSavedBitmap] = useState<ImageBitmap | null>(null);
  const [small, setSmall] = useState<ImageBitmap | null>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number; realW: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const lastChange = useRef(0);
  const showing = useRef<"edit" | "other">("edit");
  const anchor = useRef<{ fx: number; fy: number; mx: number; my: number } | null>(null);

  const index = images.findIndex((i) => i.id === id);
  const stage: RenderStage = STAGE[tool] ?? "full";
  const showSaved = asSaved && stage === "full";
  const railItem = RAIL_FLAT.find((r) => r.id === tool)!;

  // the active image's screen copy; its full size goes to the store for the size readouts
  useEffect(() => {
    setZoom(1);
    if (!img) return setPreview(null);
    let live = true;
    previewOf(img).then(
      (p) => {
        if (!live) return;
        void renderer.open(p.bitmap, p.fullW, p.fullH);
        setPreview(p);
        if (!img.width) setInfo(img.id, { width: p.fullW, height: p.fullH });
      },
      () => live && setInfo(img.id, { error: "This image could not be opened." }),
    );
    return () => void (live = false);
  }, [img?.id]);

  // what each photo gives away is read once, in the background, for the badges and the privacy tool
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
    const k = 800 / Math.max(preview.bitmap.width, preview.bitmap.height);
    if (k >= 1) return setSmall(null);
    void createImageBitmap(preview.bitmap, { resizeWidth: Math.round(preview.bitmap.width * k), resizeHeight: Math.round(preview.bitmap.height * k), resizeQuality: "medium" }).then(async (b) => {
      if (!live) return b.close();
      await renderer.setSmall(b);
      if (live) setSmall(b);
      else b.close();
    });
    return () => void (live = false);
  }, [preview]);
  useEffect(() => () => small?.close(), [small]);

  // the cut-out at the preview's size, so swapping backgrounds redraws as fast as any slider
  useEffect(() => {
    let live = true;
    const done = () => live && setInputs((n) => n + 1);
    if (!img?.matte || !preview) {
      void renderer.setMatte(null).then(done);
      return () => void (live = false);
    }
    void createImageBitmap(img.matte, { resizeWidth: preview.bitmap.width, resizeHeight: preview.bitmap.height, resizeQuality: "high" }).then(
      (b) => (live ? renderer.setMatte(b).then(done) : b.close()),
      () => {},
    );
    return () => void (live = false);
  }, [img?.matte, preview]);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [images.length > 0]);

  useEffect(() => {
    let live = true;
    const done = () => live && setInputs((n) => n + 1);
    if (!logo) {
      void renderer.setLogo(null).then(done);
      return () => void (live = false);
    }
    void createImageBitmap(logo).then(
      (b) => (live ? renderer.setLogo(b).then(done) : b.close()),
      () => setError("That logo could not be opened."),
    );
    return () => void (live = false);
  }, [logo]);

  // the pictures of image layers, decoded once each
  useEffect(() => {
    let live = true;
    const keys = Object.keys(assets);
    void Promise.all(keys.map((k) => createImageBitmap(assets[k]!).then((b) => [k, b] as const, () => null))).then((list) => {
      const made = list.filter((x): x is readonly [string, ImageBitmap] => x !== null);
      if (!live) return made.forEach(([, b]) => b.close());
      void renderer.setAssets(Object.fromEntries(made)).then(() => live && setInputs((n) => n + 1));
    });
    return () => void (live = false);
  }, [assets]);

  // the active image saved in the background, for its real size, a look at the compression and an instant save
  const logoId = useMemo(() => (logo ? ++logoSeq : 0), [logo]);
  // past this many pixels a fresh save on every change would keep the processor busy for seconds
  const draftable = img && !img.error && (img.width ?? 0) * (img.height ?? 0) <= 24e6;
  const fmt = img ? formatFor(img, format, edit) : "jpg";
  const draftKey = draftable ? JSON.stringify([img.id, edit, fmt, quality, logoId, img.matte?.size ?? 0, edit.layers.map((l) => l.asset && assets[l.asset]?.size)]) : null;
  const { draft, pending } = useDraft(draftKey, () => cleanOne(img!, edit, format, () => {}));
  const [savedFull, setSavedFull] = useState<[number, number]>([1, 1]);

  useEffect(() => {
    if (!showSaved || !draft) return;
    let live = true;
    void createImageBitmap(draft.blob).then(
      async (full) => {
        const k = PREVIEW_SIDE / Math.max(full.width, full.height);
        const size: [number, number] = [full.width, full.height];
        const b = k < 1 ? await createImageBitmap(full, { resizeWidth: Math.round(full.width * k), resizeHeight: Math.round(full.height * k), resizeQuality: "high" }) : full;
        if (b !== full) full.close();
        if (!live) return b.close();
        setSavedFull(size);
        setSavedBitmap((old) => (old?.close(), b));
      },
      () => {},
    );
    return () => void (live = false);
  }, [showSaved, draft]);
  useEffect(() => {
    setSavedBitmap((old) => (old?.close(), null));
  }, [showSaved, img?.id]);

  // the worker draws one frame at a time; changes in quick succession get the small copy, then the sharp one once they stop
  useEffect(() => {
    const c = view.current;
    if (!c || !preview) return;
    const t = performance.now();
    const quick = t - lastChange.current < 250 && Boolean(small);
    lastChange.current = t;
    const paint = (out: CanvasImageSource & { width: number; height: number }, sharpW: number, sharpH: number, realW: number) => {
      if (c.width !== out.width || c.height !== out.height) {
        c.width = out.width;
        c.height = out.height;
      }
      const x = c.getContext("2d")!;
      x.clearRect(0, 0, c.width, c.height);
      x.drawImage(out, 0, 0);
      setDims((d) => (d && d.w === sharpW && d.h === sharpH && Math.abs(d.realW - realW) < 1 ? d : { w: sharpW, h: sharpH, realW }));
    };
    if (comparing || (showSaved && savedBitmap)) {
      showing.current = "other";
      const out = comparing ? preview.bitmap : savedBitmap!;
      const frame = requestAnimationFrame(() => paint(out, out.width, out.height, comparing ? preview.fullW : savedFull[0]));
      return () => cancelAnimationFrame(frame);
    }
    showing.current = "edit";
    const ask = (q: boolean) =>
      renderer.render({
        edit,
        stage,
        quick: q,
        done: ({ bitmap, scale }) => {
          if (showing.current === "edit") {
            // the small copy has a quarter of the pixels, so sizes are always measured against the sharp one
            const k = (scale * preview.fullW) / preview.bitmap.width;
            paint(bitmap, Math.round(bitmap.width / k), Math.round(bitmap.height / k), bitmap.width / scale);
          }
          bitmap.close();
        },
      });
    ask(quick);
    const settle = quick ? setTimeout(() => ask(false), 160) : 0;
    return () => clearTimeout(settle);
  }, [preview, small, edit, stage, comparing, inputs, showSaved, savedBitmap]);

  // fit is the largest size that shows the whole picture, never past its real pixels; zoom multiplies it
  const fitK = dims && box ? Math.min((box.w - 48) / dims.w, (box.h - 48) / dims.h, dims.realW / dims.w) : 1;
  const cssW = dims ? Math.max(1, dims.w * fitK * zoom) : 0;
  const cssH = dims ? Math.max(1, dims.h * fitK * zoom) : 0;
  const pct = dims ? cssW / dims.realW : 1;
  const fitPct = dims ? (dims.w * fitK) / dims.realW : 1;
  const maxZoom = Math.max(1, MAX_PCT / fitPct);

  const zoomTo = (z: number, at?: { x: number; y: number }) => {
    const el = viewport.current;
    const next = Math.min(maxZoom, Math.max(0.2, z));
    if (el) {
      const bb = el.getBoundingClientRect();
      const mx = at ? at.x - bb.left : bb.width / 2;
      const my = at ? at.y - bb.top : bb.height / 2;
      // remembers which point of the picture was under the pointer, to keep it there after the resize
      anchor.current = { fx: (el.scrollLeft + mx) / el.scrollWidth, fy: (el.scrollTop + my) / el.scrollHeight, mx, my };
    }
    setZoom(next);
  };

  useLayoutEffect(() => {
    const el = viewport.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = a.fx * el.scrollWidth - a.mx;
    el.scrollTop = a.fy * el.scrollHeight - a.my;
  }, [zoom]);

  // pinch on a trackpad and ctrl+wheel zoom around the pointer; a plain wheel scrolls the zoomed picture
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomTo(zoom * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  const startPan = (e: ReactPointerEvent) => {
    if (!(spaceDown || e.button === 1) || zoom <= 1.001) return;
    e.preventDefault();
    e.stopPropagation();
    const el = viewport.current!;
    const sx = e.clientX + el.scrollLeft;
    const sy = e.clientY + el.scrollTop;
    setPanning(true);
    const move = (ev: PointerEvent) => {
      el.scrollLeft = sx - ev.clientX;
      el.scrollTop = sy - ev.clientY;
    };
    const up = () => {
      setPanning(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const removeSelected = () => {
    if (!id || !selected) return;
    setPer(id, (cur) => ({ texts: cur.texts.filter((t) => t.id !== selected), strokes: cur.strokes.filter((s) => s.id !== selected), layers: cur.layers.filter((l) => l.id !== selected) }));
    select(null);
  };

  const nudge = (dx: number, dy: number) => {
    if (!id || !selected) return;
    setPer(
      id,
      (cur) => ({
        texts: cur.texts.map((t) => (t.id === selected ? { ...t, x: t.x + dx, y: t.y + dy } : t)),
        layers: cur.layers.map((l) => (l.id === selected ? { ...l, x: l.x + dx, y: l.y + dy } : l)),
        strokes: cur.strokes.map((s) => (s.id === selected ? { ...s, points: s.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) } : s)),
      }),
      `nudge-${selected}`,
    );
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        redo();
      } else if (mod && (k === "=" || k === "+")) {
        e.preventDefault();
        zoomTo(zoom * 1.25);
      } else if (mod && k === "-") {
        e.preventDefault();
        zoomTo(zoom / 1.25);
      } else if (mod && k === "0") {
        e.preventDefault();
        setZoom(1);
      } else if (mod) {
        return;
      } else if (e.key === " " && !e.repeat) {
        e.preventDefault();
        setSpaceDown(true);
      } else if (e.key === "\\" && !e.repeat) setComparing(true);
      else if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        e.preventDefault();
        removeSelected();
      } else if (e.key === "Escape" && selected) select(null);
      else if (e.key.startsWith("Arrow") && selected) {
        e.preventDefault();
        const step = e.shiftKey ? 0.02 : 0.004;
        nudge(e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0, e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0);
      } else if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && images.length > 1 && stage === "full") {
        const next = images[(index + (e.key === "ArrowRight" ? 1 : images.length - 1)) % images.length];
        if (next) setActive(next.id);
      } else if (!e.repeat && !e.altKey) {
        const r = RAIL_FLAT.find((x) => x.key === k);
        if (r) setTool(r.id);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.key === "\\") setComparing(false);
      if (e.key === " ") setSpaceDown(false);
    };
    const onBlur = () => (setSpaceDown(false), setComparing(false));
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  });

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
  const cleanOne = async (i: StudioImage, e: ImageEdit, f: ExportFormat, onProgress: (p: number) => void, forced?: StudioFormat) => {
    const out = forced ?? formatFor(i, f, e);
    if (isIdentity(e) && out === i.ext) {
      const stripped = await pools.imagestudio.run((api) => api.strip(i.file, i.ext));
      if (stripped) return { blob: stripped, ext: i.ext, lossless: true };
    }
    const matte = e.background.mode !== "keep" ? (i.matte ?? null) : null;
    const r = await pools.imagestudio.run((api) => api.render(i.file, i.ext, e, logo, out, quality, Comlink.proxy(onProgress), matte, usedAssets(e, useImageStudio.getState().assets)));
    return { blob: r.blob, ext: out, lossless: false };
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
          const e = stripOnly ? DEFAULT_EDIT : editFor(state, i.id);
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

  /** Clipboards only take png, so anything else is made again as one. */
  const copy = async () => {
    if (!img) return;
    setError(null);
    try {
      const blob = draft?.ext === "png" ? draft.blob : (await cleanOne(img, edit, format, () => {}, "png")).blob;
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Your browser did not allow copying the image. Save it instead.");
    }
  };

  const removeBackground = async (all: boolean, q: "fast" | "best") => {
    const todo = all ? images.filter((i) => !i.matte && !i.error) : img && !img.error ? [img] : [];
    if (!todo.length) return;
    setError(null);
    setCutting(0);
    try {
      for (const [n, i] of todo.entries()) {
        const r = await mattingPool.run((api) =>
          api.removeBackground(
            i.file,
            i.ext,
            { quality: q, background: "transparent", color: "#ffffff", format: "png", crop: false },
            Comlink.proxy((p: number) => setCutting((n + Math.min(1, p)) / todo.length)),
          ),
        );
        setInfo(i.id, { matte: r.blob });
      }
      // a fresh cut-out shows what it did straight away
      if (useImageStudio.getState().now.shared.background.mode === "keep") setShared((s) => ({ background: { ...s.background, mode: "transparent" } }));
    } catch (e) {
      setError((e as Error).message || "The background could not be removed.");
    } finally {
      setCutting(null);
    }
  };

  const addText = (x: number, y: number) => {
    if (!id) return;
    const t = newText(x, y);
    setPer(id, (cur) => ({ texts: [...cur.texts, t] }));
    select(t.id);
    window.dispatchEvent(new Event("ac-edit-text"));
  };

  const pickFiles = <input ref={fileInput} type="file" multiple accept="image/*,.heic,.heif,.tif,.tiff,.avif" hidden onChange={(e) => (e.target.files && add([...e.target.files]), (e.target.value = ""))} />;

  if (!images.length)
    return (
      <>
        {pickFiles}
        <StudioDropZone icon={tool === "adjust" ? Images : railItem.icon} title="Drop images here" dragging={dragging} onPick={() => fileInput.current?.click()}>
          <QuickStart
            items={QUICK.map((q) => {
              const r = RAIL_FLAT.find((x) => x.id === q)!;
              return { id: q, label: r.label, hint: r.hint, icon: r.icon };
            })}
            active={tool}
            onPick={(q) => (setTool(q), fileInput.current?.click())}
            sample="Try a sample photo"
            onSample={() => void sampleImage().then((f) => add([f]))}
          />
        </StudioDropZone>
      </>
    );

  const size = preview ? finalSize(preview.fullW, preview.fullH, edit) : null;
  const [gw, gh] = preview ? orientedSize(preview.fullW, preview.fullH, edit) : [1, 1];
  const ratioNorm = ratio === "free" ? null : ratio === "original" ? 1 : ratio * (gh / gw);
  const wide = "min(100rem, calc(100vw - 2rem))";
  const edited = edit ? editedTools(edit) : new Set<StudioTool>();
  const overlays = !comparing && id && !showSaved;

  return (
    <section
      className={`surface flex flex-col overflow-clip rounded-[1.6rem] lg:h-[max(38rem,calc(100dvh-6.5rem))] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
      style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}
      aria-label="Image editor"
    >
      {pickFiles}
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-3 py-2 sm:px-4">
        <p className="min-w-0 flex-1 truncate text-[0.82rem] font-medium text-ink-2 max-sm:basis-full">
          {images.length > 1 && <span className="tabular mr-1.5 text-faint">{index + 1}/{images.length}</span>}
          <span className="text-ink">{img?.name}</span>
          {img?.width && (
            <span className="tabular ml-2 text-faint">
              {img.width} × {img.height}
              {size && (size[0] !== img.width || size[1] !== img.height) && <span className="text-ink-2"> → {size[0]} × {size[1]}</span>}
            </span>
          )}
        </p>
        <div className="scrollbar-none -mx-1 flex max-w-full items-center overflow-x-auto px-1 max-sm:w-full">
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={`${barBtn} w-8`}>
            <Undo2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className={`${barBtn} w-8`}>
            <Redo2 className="h-4 w-4" />
          </button>
          <span className="mx-1.5 h-5 w-px bg-line" />
          <button type="button" onClick={() => zoomTo(zoom / 1.25)} aria-label="Zoom out" title="Zoom out (Ctrl −)" className={`${barBtn} w-8 max-sm:hidden`}>
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => (Math.abs(zoom - 1) < 0.01 ? zoomTo(1 / fitPct) : setZoom(1))}
            title={Math.abs(zoom - 1) < 0.01 ? "Show at 100%" : "Fit to screen (Ctrl 0)"}
            className={`${barBtn} tabular w-14`}
          >
            {Math.round(pct * 100)}%
          </button>
          <button type="button" onClick={() => zoomTo(zoom * 1.25)} aria-label="Zoom in" title="Zoom in (Ctrl +)" className={`${barBtn} w-8 max-sm:hidden`}>
            <Plus className="h-4 w-4" />
          </button>
          <span className="mx-1.5 h-5 w-px bg-line" />
          <button
            type="button"
            onPointerDown={() => setComparing(true)}
            onPointerUp={() => setComparing(false)}
            onPointerLeave={() => setComparing(false)}
            onKeyDown={(e) => (e.key === " " || e.key === "Enter") && setComparing(true)}
            onKeyUp={() => setComparing(false)}
            title="Hold to see the original (or hold \)"
            className={`${barBtn} px-2.5 ${comparing ? "bg-sunken text-ink" : ""}`}
          >
            <Eye className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Compare</span>
          </button>
          <button
            type="button"
            onClick={() => setAsSaved((v) => !v)}
            aria-pressed={asSaved}
            disabled={stage !== "full"}
            title="Show the picture exactly as the saved file will look, compression included"
            className={`${barBtn} px-2.5 ${asSaved ? "bg-accent-soft text-accent hover:bg-accent-soft hover:text-accent" : ""}`}
          >
            <FileImage className="h-3.5 w-3.5" /> <span className="hidden sm:inline">As saved</span>
          </button>
          <span className="mx-1.5 h-5 w-px bg-line" />
          <button type="button" onClick={() => fileInput.current?.click()} className={`${barBtn} px-2.5`}>
            <Plus className="h-3.5 w-3.5" /> Add
          </button>
          <CloseButton dirty={canUndo} onClose={() => (clear(), setResult(null), setError(null))} className={`${barBtn} ml-auto px-2.5`} />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-[auto_auto_auto] lg:grid-cols-[4.75rem_minmax(0,1fr)_21rem] lg:grid-rows-1">
        <nav aria-label="Tools" className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line p-2 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
          {RAIL.map((group, g) => (
            <div key={g} className={`flex gap-1 lg:flex-col ${g ? "border-l border-line pl-1 lg:mt-1 lg:border-t lg:border-l-0 lg:pt-1.5 lg:pl-0" : ""}`}>
              {group.map((r) => {
                const on = r.id === tool;
                const changed = edited.has(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setTool(r.id)}
                    aria-pressed={on}
                    title={`${r.hint} (${r.key.toUpperCase()})${changed ? ", changed" : ""}`}
                    className={`press relative flex w-[3.75rem] shrink-0 flex-col items-center gap-1 rounded-xl py-2 text-[0.66rem] lg:py-1.5 font-medium transition-colors ${on ? "bg-accent-soft text-accent" : "text-mute hover:bg-sunken hover:text-ink"}`}
                  >
                    <r.icon className="h-[18px] w-[18px]" strokeWidth={on ? 2.1 : 1.8} />
                    {r.label}
                    <EditedDot on={changed} />
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="studio-stage relative h-[min(62vh,34rem)] min-h-0 lg:h-auto lg:flex-1">
          <div
            ref={viewport}
            onPointerDownCapture={startPan}
            className={`absolute inset-0 ${zoom > 1.001 ? "overflow-auto" : "overflow-hidden"} ${panning ? "cursor-grabbing" : spaceDown && zoom > 1.001 ? "cursor-grab" : ""}`}
          >
            <div className="flex min-h-full min-w-full items-center justify-center p-6" style={{ width: cssW + 48 > (box?.w ?? 0) ? cssW + 48 : undefined, height: cssH + 48 > (box?.h ?? 0) ? cssH + 48 : undefined }}>
              {img?.error ? (
                <p className="text-[0.88rem] text-bad">{img.error}</p>
              ) : !preview ? (
                <p className="animate-pulse text-[0.88rem] text-mute">Opening…</p>
              ) : (
                <div
                  className={`checker relative shrink-0 shadow-[0_10px_40px_-12px_rgb(0_0_0/0.45)] ${spaceDown ? "pointer-events-none" : ""}`}
                  style={{ width: cssW || undefined, height: cssH || undefined }}
                >
                  <canvas ref={view} className="block h-full w-full" aria-label={`Preview of ${img?.name}`} role="img" style={{ imageRendering: pct > 1.6 ? "pixelated" : undefined }} />
                  {overlays && tool === "crop" && <CropOverlay rect={edit.crop} ratio={ratioNorm} onChange={(r, key) => setPer(id, { crop: r }, key)} />}
                  {overlays && tool === "privacy" && <RegionOverlay regions={edit.regions} mode={regionMode} onChange={(regions, key) => setPer(id, { regions }, key)} />}
                  {overlays && tool === "retouch" && (
                    <RetouchOverlay
                      retouch={edit.retouch}
                      brush={brush}
                      cloneFrom={cloneFrom}
                      frameW={cssW}
                      frameH={cssH}
                      onSource={setCloneFrom}
                      onChange={(retouch, key) => setPer(id, { retouch }, key)}
                      onErase={(stroke) => void eraseStroke(stroke)}
                      erasing={erasing !== null}
                    />
                  )}
                  {overlays && tool === "retouch" && (erasing !== null || eraseNote) && (
                    <p className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-black/70 px-3 py-1.5 text-[0.78rem] text-white" role="status" data-testid="erase-status">
                      {erasing !== null ? `Filling in… ${Math.round(erasing * 100)}%` : eraseNote}
                    </p>
                  )}
                  {overlays && tool === "wand" && <WandOverlay selects={edit.selects} wand={wand} onChange={(selects, key) => setPer(id, { selects }, key)} />}
                  {overlays && tool === "layers" && maskPaint && edit.layers.find((l) => l.id === selected && l.mask?.on) && (
                    <MaskOverlay
                      layer={edit.layers.find((l) => l.id === selected)!}
                      brush={maskBrush}
                      frameW={cssW}
                      frameH={cssH}
                      onChange={(strokes, key) => setPer(id, (p) => ({ layers: p.layers.map((l) => (l.id === selected && l.mask ? { ...l, mask: { ...l.mask, strokes } } : l)) }), key)}
                    />
                  )}
                  {overlays && tool === "layers" && !(maskPaint && edit.layers.some((l) => l.id === selected && l.mask?.on)) && <LayerOverlay layers={edit.layers} selected={selected} onSelect={select} onChange={(layers, key) => setPer(id, { layers }, key)} />}
                  {overlays && tool === "text" && <TextOverlay texts={edit.texts} selected={selected} onSelect={select} onAdd={addText} onChange={(texts, key) => setPer(id, { texts }, key)} />}
                  {overlays && tool === "draw" && (
                    <DrawOverlay strokes={edit.strokes} mode={drawMode} pen={pen} selected={selected} onSelect={select} onChange={(strokes, key) => setPer(id, { strokes }, key)} />
                  )}
                </div>
              )}
            </div>
          </div>
            <AnimatePresence>
              {(comparing || showSaved) && (
                <m.span
                  key={comparing ? "o" : "s"}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="pointer-events-none absolute top-3 left-3 rounded-md bg-black/65 px-2 py-0.5 text-[0.72rem] font-medium text-white"
                >
                  {comparing ? "Original" : draft ? "As saved" : "Updating…"}
                </m.span>
              )}
            </AnimatePresence>
          </div>

          {images.length > 1 && (
            <ul className="scrollbar-none flex gap-2 overflow-x-auto border-t border-line px-3 py-2.5" aria-label="Images">
              {images.map((i) => (
                <li key={i.id} className="group relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setActive(i.id)}
                    aria-current={i.id === id}
                    aria-label={i.name}
                    title={i.name}
                    className={`press block h-12 w-12 overflow-hidden rounded-lg bg-sunken ring-offset-2 ring-offset-surface ${i.id === id ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-faint"}`}
                  >
                    {i.thumb && <img src={i.thumb} alt="" className="h-full w-full object-cover" />}
                  </button>
                  {i.meta?.gps && (
                    <span className="pointer-events-none absolute -bottom-1 -left-1 flex h-4 w-4 items-center justify-center rounded-full bg-bad text-white ring-2 ring-surface" title="Has its location">
                      <MapPin className="h-2.5 w-2.5" />
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => remove(i.id)}
                    aria-label={`Remove ${i.name}`}
                    className="press absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                  >
                    <X className="h-3 w-3" strokeWidth={2.5} />
                  </button>
                </li>
              ))}
              <li className="shrink-0">
                <button type="button" onClick={() => fileInput.current?.click()} aria-label="Add images" className="press flex h-12 w-12 items-center justify-center rounded-lg border border-dashed border-line text-faint hover:border-faint hover:text-ink">
                  <Plus className="h-4 w-4" />
                </button>
              </li>
            </ul>
          )}
        </div>

        <aside className="flex min-h-0 flex-col border-t border-line bg-canvas/40 lg:border-t-0 lg:border-l" aria-label={railItem.label}>
          <div className="flex items-baseline gap-2 px-4 pt-4 pb-1">
            <h2 className="text-[0.98rem] font-semibold tracking-[-0.01em] text-ink">{TITLE[tool]}</h2>
            <kbd className="ml-auto rounded bg-sunken px-1.5 text-[0.66rem] font-semibold text-faint">{railItem.key.toUpperCase()}</kbd>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {tool === "crop" && <CropPanel preview={preview} ratio={ratio} setRatio={setRatio} />}
            {tool === "resize" && <ResizePanel preview={preview} />}
            {tool === "adjust" && <AdjustPanel preview={preview} />}
            {tool === "develop" && <DevelopPanel preview={preview} />}
            {tool === "layers" && <LayersPanel />}
            {tool === "retouch" && <RetouchPanel />}
            {tool === "wand" && <WandPanel />}
            {tool === "filters" && <FiltersPanel preview={preview} />}
            {tool === "text" && <TextPanel />}
            {tool === "draw" && <DrawPanel mode={drawMode} setMode={setDrawMode} />}
            {tool === "watermark" && <WatermarkPanel />}
            {tool === "frame" && <FramePanel />}
            {tool === "background" && <BackgroundPanel onRemove={(all, q) => void removeBackground(all, q)} busy={cutting !== null} progress={cutting ?? 0} />}
            {tool === "privacy" && <PrivacyPanel onStrip={() => void saveAll(true)} />}
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-[0.8rem] font-medium text-ink-2">Save as</span>
              <Select value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)} aria-label="Format" className="ml-auto w-36">
                <option value="same">{img && format === "same" ? `Same (${fmt.toUpperCase()})` : "Same format"}</option>
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
                <option value="webp">WebP</option>
                <option value="avif">AVIF</option>
                <option value="psd">PSD, layered</option>
              </Select>
            </div>
            {fmt === "psd" && <p className="mt-1 text-[0.74rem] text-faint">Opens in Photoshop, Photopea, GIMP and Affinity with the photo, every layer, text and drawing on its own layer.</p>}
            {fmt !== "png" && fmt !== "psd" && (
              <div className="mt-1.5">
                <Slider label="Quality" min={40} max={100} value={quality} onChange={setQuality} format={(v) => `${v}%`} />
              </div>
            )}
            {fmt === "jpg" && wantsAlpha(edit) && <p className="mt-1 text-[0.74rem] text-bad">JPG has no transparency; the see-through parts turn black. Pick PNG or WebP.</p>}
            {size && img && (
              <p className="tabular mt-1.5 text-[0.74rem] text-faint" aria-live="polite">
                {size[0]} × {size[1]} px,{" "}
                {draft ? (
                  <>
                    <span className="text-ink-2">{bytes(draft.blob.size)}</span>
                    {sizeDelta(img.file.size, draft.blob.size) && <span className={draft.blob.size < img.file.size ? "text-ok" : ""}> ({sizeDelta(img.file.size, draft.blob.size)})</span>}
                  </>
                ) : pending ? (
                  <span className="animate-pulse">measuring</span>
                ) : (
                  "measured on save"
                )}
                {images.length > 1 ? " for this one" : ""}. No metadata kept.
              </p>
            )}
            <div className="mt-2.5 flex gap-2">
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={save}
                className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                {images.length > 1 ? `Save ${images.length} images` : "Save image"}
              </button>
              <button
                type="button"
                onClick={() => void copy()}
                disabled={!img || Boolean(img.error)}
                aria-label="Copy to clipboard"
                title="Copy to clipboard, to paste in a chat or a document"
                className="press flex h-11 w-11 items-center justify-center rounded-xl bg-sunken text-ink-2 hover:text-ink disabled:opacity-40"
              >
                {copied ? <Check className="h-4 w-4 text-ok" /> : <ClipboardCopy className="h-4 w-4" />}
              </button>
            </div>
            {busy && <BusyBar label={busy} meter={meter} />}
            {error && (
              <p className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-[0.78rem] text-bad" role="alert">
                {error}
              </p>
            )}
            {result && !busy && (
              <div className="tabular mt-2 flex items-center gap-1.5 text-[0.76rem] text-ink-2" role="status">
                <Check className="h-3.5 w-3.5 text-ok" strokeWidth={3} />
                <span className="min-w-0 flex-1 truncate">
                  {result.note}, {bytes(result.blob.size)}
                  {sizeDelta(result.before, result.blob.size) && <span className="ml-1 text-ok">{sizeDelta(result.before, result.blob.size)}</span>}
                </span>
                <button type="button" onClick={() => download(result.blob, result.name)} className="press shrink-0 font-medium text-accent hover:underline">
                  Again
                </button>
                <NextSteps blob={result.blob} name={result.name} from="image" />
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

/** Photos from different folders can share a name; a zip needs each once. */
function dedupe(files: { name: string; blob: Blob }[]) {
  const seen = new Map<string, number>();
  return files.map((f) => {
    const n = seen.get(f.name) ?? 0;
    seen.set(f.name, n + 1);
    return n ? { ...f, name: f.name.replace(/(\.[^.]+)$/, ` (${n + 1})$1`) } : f;
  });
}
