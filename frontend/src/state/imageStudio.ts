import { create } from "zustand";
import { canonical, categoryOf, extOf, stemOf } from "@/engine/formats";
import { DEFAULT_EDIT, type RetouchKind, type ImageEdit, type Layer, type Rect, type Region, type Retouch, type SelectAction, type Selection, type Stroke, type StrokeKind, type TextLayer } from "@/engine/imageEdit";
import type { MetaReport } from "@/engine/metadata";
import type { ImagePreset, ImageToolId } from "@/seo/image";
import { makeThumbnail } from "@/lib/thumbs";
import { autosave, highestId, loadProject } from "@/engine/projects";

export interface StudioImage {
  id: string;
  file: File;
  name: string;
  stem: string;
  ext: string;
  thumb?: string;
  width?: number;
  height?: number;
  meta?: MetaReport;
  alpha?: boolean;
  error?: string;
  /** the photo with its background cut away, once the background tool has run on it */
  matte?: Blob;
}

/** The tools in the editor's rail; several public pages open the same one. */
export type StudioTool = "crop" | "resize" | "adjust" | "filters" | "text" | "draw" | "watermark" | "frame" | "background" | "privacy" | "develop" | "layers" | "retouch" | "wand";

/** what differs between images in a batch: where to crop, what to hide, and what is written or drawn on each */
export interface PerImage {
  crop: Rect | null;
  regions: Region[];
  texts: TextLayer[];
  strokes: Stroke[];
  layers: Layer[];
  retouch: Retouch[];
  selects: Selection[];
}

/** everything else is one setting for the whole batch */
export type SharedEdit = Omit<ImageEdit, keyof PerImage>;

interface Snapshot {
  shared: SharedEdit;
  per: Record<string, PerImage>;
}

export type ExportFormat = "same" | "jpg" | "png" | "webp" | "avif" | "psd";

export interface Pen {
  kind: StrokeKind;
  color: string;
  /** fraction of the frame's shorter side */
  width: number;
  fill: boolean;
}

export interface Brush {
  kind: RetouchKind;
  size: number;
  hardness: number;
  strength: number;
}

/** the wand's settings; each click applies them as one pick */
export interface Wand {
  tolerance: number;
  contiguous: boolean;
  grow: number;
  feather: number;
  invert: boolean;
  action: SelectAction;
  color: string;
  amount: number;
}

interface State {
  images: StudioImage[];
  activeId: string | null;
  tool: StudioTool;
  now: Snapshot;
  past: Snapshot[];
  future: Snapshot[];
  logo: Blob | null;
  /** pictures that image layers show, by key; kept out of the undo history because they only ever get added */
  assets: Record<string, Blob>;
  addAsset(b: Blob): string;
  format: ExportFormat;
  quality: number;
  /** a draw mode for new blur boxes */
  regionMode: Region["mode"];
  /** the text layer or mark the inspector is editing */
  selected: string | null;
  pen: Pen;
  brush: Brush;
  /** where the clone brush copies from, set with Alt-click */
  cloneFrom: [number, number] | null;
  /** painting on the selected layer's mask instead of moving the layer */
  maskPaint: boolean;
  maskBrush: { mode: "hide" | "reveal"; size: number; hardness: number };
  setMaskPaint(on: boolean): void;
  setMaskBrush(b: Partial<{ mode: "hide" | "reveal"; size: number; hardness: number }>): void;
  wand: Wand;
  setWand(w: Partial<Wand>): void;
  setBrush(b: Partial<Brush>): void;
  setCloneFrom(p: [number, number] | null): void;
  add(files: File[]): void;
  remove(id: string): void;
  clear(): void;
  setActive(id: string): void;
  setTool(t: StudioTool): void;
  /** consecutive changes with the same key, such as one slider drag, are one undo step */
  setShared(patch: Partial<SharedEdit> | ((s: SharedEdit) => Partial<SharedEdit>), key?: string): void;
  setPer(id: string, patch: Partial<PerImage> | ((p: PerImage) => Partial<PerImage>), key?: string): void;
  setAllPer(fn: (img: StudioImage, cur: PerImage) => Partial<PerImage>): void;
  undo(): void;
  redo(): void;
  setLogo(b: Blob | null): void;
  setFormat(f: ExportFormat): void;
  setQuality(q: number): void;
  setRegionMode(m: Region["mode"]): void;
  select(id: string | null): void;
  setPen(p: Partial<Pen>): void;
  applyPreset(tool: ImageToolId | null, p: ImagePreset | undefined): void;
  setInfo(id: string, info: Partial<StudioImage>): void;
}

const { crop: _c, regions: _r, texts: _t, strokes: _s, layers: _l, retouch: _rt, selects: _sl, ...SHARED_DEFAULT } = DEFAULT_EDIT;
export const EMPTY_PER: PerImage = { crop: null, regions: [], texts: [], strokes: [], layers: [], retouch: [], selects: [] };

const HISTORY = 100;
let lastKey: string | null = null;
let lastAt = 0;
/** psd files already checked to open, so adding them again doesn't check twice */
const probed = new WeakSet<File>();

export const isStudioImage = (name: string) => {
  const ext = canonical(extOf(name));
  return categoryOf(ext) === "image" && ext !== "svg" && ext !== "ico";
};

export function editFor(s: Pick<State, "now">, id: string | null): ImageEdit {
  const per = (id && s.now.per[id]) || EMPTY_PER;
  return { ...s.now.shared, ...per };
}

/** The rail tool a public page opens. */
export function toolForPage(tool: ImageToolId | null, p: ImagePreset | undefined): StudioTool {
  if (p?.filter) return "filters";
  switch (tool) {
    case "rotate":
    case "crop":
      return "crop";
    case "blur":
    case "metadata":
      return "privacy";
    case "curves":
      return "develop";
    case "resize":
    case "watermark":
    case "adjust":
    case "filters":
    case "text":
    case "draw":
    case "frame":
    case "layers":
    case "retouch":
    case "wand":
      return tool;
    default:
      return "adjust";
  }
}

let seq = 0;

export const useImageStudio = create<State>((set, get) => {
  /** records a step unless it continues the last one */
  const commit = (next: Snapshot, key?: string) => {
    const t = performance.now();
    const merge = key && key === lastKey && t - lastAt < 1200;
    lastKey = key ?? null;
    lastAt = t;
    set((s) => (merge ? { now: next, future: [] } : { now: next, past: [...s.past.slice(-HISTORY), s.now], future: [] }));
  };

  return {
    images: [],
    activeId: null,
    tool: "adjust",
    now: { shared: SHARED_DEFAULT, per: {} },
    past: [],
    future: [],
    logo: null,
    assets: {},
    addAsset(b) {
      const key = `a${++seq}`;
      set((s) => ({ assets: { ...s.assets, [key]: b } }));
      return key;
    },
    format: "same",
    quality: 85,
    regionMode: "blur",
    selected: null,
    brush: { kind: "heal", size: 0.05, hardness: 40, strength: 100 },
    cloneFrom: null,
    maskPaint: false,
    maskBrush: { mode: "hide", size: 0.2, hardness: 30 },
    setMaskPaint: (maskPaint) => set({ maskPaint }),
    setMaskBrush: (b) => set((s) => ({ maskBrush: { ...s.maskBrush, ...b } })),
    wand: { tolerance: 28, contiguous: true, grow: 0, feather: 4, invert: false, action: "delete", color: "#ffffff", amount: 60 },
    setWand: (w) => set((s) => ({ wand: { ...s.wand, ...w } })),
    setBrush: (b) => set((s) => ({ brush: { ...s.brush, ...b } })),
    setCloneFrom: (cloneFrom) => set({ cloneFrom }),
    pen: { kind: "arrow", color: "#ef4444", width: 0.008, fill: false },

    add(files) {
      const usable = files.filter((f) => isStudioImage(f.name));
      // a psd joins once it is known to open: some only do after the server flattens them
      const psds = usable.filter((f) => canonical(extOf(f.name)) === "psd" && !probed.has(f));
      if (psds.length) {
        void Promise.all([import("@/engine/psdOpen"), import("./store")]).then(([{ openablePsd }, { useStore }]) =>
          Promise.all(
            psds.map((f) =>
              openablePsd(f, useStore.getState().allowServer).then(
                (file) => {
                  probed.add(file);
                  get().add([file]);
                },
                (e: unknown) => {
                  const id = `img${++seq}`;
                  set((s) => ({
                    images: [...s.images, { id, file: f, name: f.name, stem: stemOf(f.name), ext: "psd", error: (e as Error).message || "This image could not be opened." }],
                    activeId: s.activeId ?? id,
                  }));
                },
              ),
            ),
          ),
        );
      }
      const fresh: StudioImage[] = usable
        .filter((f) => !psds.includes(f))
        .map((file) => ({ id: `img${++seq}`, file, name: file.name, stem: stemOf(file.name), ext: canonical(extOf(file.name)) }));
      if (!fresh.length) return;
      set((s) => ({ images: [...s.images, ...fresh], activeId: s.activeId ?? fresh[0]!.id }));
      for (const img of fresh) {
        void makeThumbnail(img.file, img.ext).then((thumb) => thumb && get().setInfo(img.id, { thumb }));
      }
    },
    remove(id) {
      const img = get().images.find((i) => i.id === id);
      if (img?.thumb) URL.revokeObjectURL(img.thumb);
      set((s) => {
        const images = s.images.filter((i) => i.id !== id);
        const per = { ...s.now.per };
        delete per[id];
        return { images, activeId: s.activeId === id ? (images[0]?.id ?? null) : s.activeId, now: { ...s.now, per } };
      });
    },
    clear() {
      get().images.forEach((i) => i.thumb && URL.revokeObjectURL(i.thumb));
      set({ images: [], activeId: null, selected: null, now: { shared: get().now.shared, per: {} }, past: [], future: [] });
    },
    setActive: (activeId) => set({ activeId, selected: null }),
    setTool: (tool) => set({ tool, selected: null }),
    setShared(patch, key) {
      const s = get();
      const p = typeof patch === "function" ? patch(s.now.shared) : patch;
      commit({ ...s.now, shared: { ...s.now.shared, ...p } }, key);
    },
    setPer(id, patch, key) {
      const s = get();
      const cur = s.now.per[id] ?? EMPTY_PER;
      const p = typeof patch === "function" ? patch(cur) : patch;
      commit({ ...s.now, per: { ...s.now.per, [id]: { ...cur, ...p } } }, key);
    },
    setAllPer(fn) {
      const s = get();
      const per: Record<string, PerImage> = {};
      for (const img of s.images) per[img.id] = { ...(s.now.per[img.id] ?? EMPTY_PER), ...fn(img, s.now.per[img.id] ?? EMPTY_PER) };
      commit({ ...s.now, per });
    },
    undo() {
      const { past, now, future } = get();
      if (!past.length) return;
      lastKey = null;
      set({ now: past[past.length - 1]!, past: past.slice(0, -1), future: [now, ...future] });
    },
    redo() {
      const { past, now, future } = get();
      if (!future.length) return;
      lastKey = null;
      set({ now: future[0]!, past: [...past, now], future: future.slice(1) });
    },
    setLogo: (logo) => set({ logo }),
    setFormat: (format) => set({ format }),
    setQuality: (quality) => set({ quality }),
    setRegionMode: (regionMode) => set({ regionMode }),
    select: (selected) => set({ selected }),
    setPen: (p) => set((s) => ({ pen: { ...s.pen, ...p } })),
    applyPreset(tool, p) {
      const shared: SharedEdit = { ...SHARED_DEFAULT };
      if (p?.filter) shared.filter = p.filter as SharedEdit["filter"];
      if (p?.resizeMode === "pad") shared.resize = { ...shared.resize, mode: "pad", width: 1080, height: 1080, pad: "blur" };
      if (p?.flip) shared.flipH = true;
      if (p?.radius) shared.frame = { ...shared.frame, radius: p.radius };
      lastKey = null;
      set((s) => ({
        tool: toolForPage(tool, p),
        selected: null,
        regionMode: p?.blurMode ?? "blur",
        brush: p?.brush ? { ...s.brush, kind: p.brush } : s.brush,
        wand: p?.wandAction ? { ...s.wand, action: p.wandAction } : s.wand,
        // a page change starts from that page's settings, but keeps the photos and what was drawn on them
        now: { shared, per: s.now.per },
        past: s.images.length ? [...s.past, s.now] : [],
        future: [],
      }));
    },
    setInfo: (id, info) => set((s) => ({ images: s.images.map((i) => (i.id === id ? { ...i, ...info } : i)) })),
  };
});

/** what a reload brings back: the photos, the edit and the export choices, not the undo history */
interface SavedImages {
  images: Pick<StudioImage, "id" | "file" | "name" | "stem" | "ext" | "width" | "height" | "alpha" | "matte">[];
  activeId: string | null;
  now: Snapshot;
  logo: Blob | null;
  assets: Record<string, Blob>;
  format: ExportFormat;
  quality: number;
}

function snapshot(): SavedImages | null {
  const s = useImageStudio.getState();
  if (!s.images.length) return null;
  return {
    images: s.images.map(({ id, file, name, stem, ext, width, height, alpha, matte }) => ({ id, file, name, stem, ext, width, height, alpha, matte })),
    activeId: s.activeId,
    now: s.now,
    logo: s.logo,
    assets: s.assets,
    format: s.format,
    quality: s.quality,
  };
}

async function restore() {
  const saved = await loadProject<SavedImages>("image");
  // photos added while the saved ones were being read win
  if (!saved || useImageStudio.getState().images.length) return;
  const p = saved.state;
  const images: StudioImage[] = p.images.filter((i) => i.file).map((i) => ({ ...i, matte: i.matte ?? undefined }));
  if (!images.length) return;
  seq = Math.max(seq, highestId(p));
  const assets = Object.fromEntries(Object.entries(p.assets).filter(([, b]) => b));
  useImageStudio.setState({
    images,
    activeId: images.some((i) => i.id === p.activeId) ? p.activeId : images[0]!.id,
    // settings added in a later version start from their defaults
    now: { shared: { ...SHARED_DEFAULT, ...p.now.shared }, per: p.now.per },
    past: [],
    future: [],
    logo: p.logo,
    assets,
    format: p.format,
    quality: p.quality,
  });
  for (const img of images) void makeThumbnail(img.file, img.ext).then((thumb) => thumb && useImageStudio.getState().setInfo(img.id, { thumb }));
}

if (typeof window !== "undefined") {
  void restore().finally(() =>
    autosave(
      "image",
      useImageStudio.subscribe,
      snapshot,
      (s, prev) => s.images !== prev.images || s.now !== prev.now || s.logo !== prev.logo || s.assets !== prev.assets || s.format !== prev.format || s.quality !== prev.quality || s.activeId !== prev.activeId,
    ),
  );
}

// lets the browser console and end-to-end tests read the editor's state during development
if (import.meta.env.DEV && typeof window !== "undefined") (window as unknown as { __imageStudio: typeof useImageStudio }).__imageStudio = useImageStudio;
