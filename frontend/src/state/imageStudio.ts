import { create } from "zustand";
import { canonical, categoryOf, extOf, stemOf } from "@/engine/formats";
import { DEFAULT_EDIT, type ImageEdit, type Rect, type Region } from "@/engine/imageEdit";
import type { MetaReport } from "@/engine/metadata";
import type { ImagePreset, ImageToolId } from "@/seo/image";
import { makeThumbnail } from "@/lib/thumbs";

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
}

/** what differs between images in a batch: where to crop and what to hide */
export interface PerImage {
  crop: Rect | null;
  regions: Region[];
}

/** everything else is one setting for the whole batch */
export type SharedEdit = Omit<ImageEdit, "crop" | "regions">;

interface Snapshot {
  shared: SharedEdit;
  per: Record<string, PerImage>;
}

export type ExportFormat = "same" | "jpg" | "png" | "webp" | "avif";

interface State {
  images: StudioImage[];
  activeId: string | null;
  tool: ImageToolId | null;
  now: Snapshot;
  past: Snapshot[];
  future: Snapshot[];
  logo: Blob | null;
  format: ExportFormat;
  quality: number;
  /** a draw mode for new blur boxes */
  regionMode: Region["mode"];
  add(files: File[]): void;
  remove(id: string): void;
  clear(): void;
  setActive(id: string): void;
  setTool(t: ImageToolId | null): void;
  /** consecutive changes with the same key, such as one slider drag, are one undo step */
  setShared(patch: Partial<SharedEdit> | ((s: SharedEdit) => Partial<SharedEdit>), key?: string): void;
  setPer(id: string, patch: Partial<PerImage>, key?: string): void;
  setAllPer(fn: (img: StudioImage, cur: PerImage) => Partial<PerImage>): void;
  undo(): void;
  redo(): void;
  setLogo(b: Blob | null): void;
  setFormat(f: ExportFormat): void;
  setQuality(q: number): void;
  setRegionMode(m: Region["mode"]): void;
  applyPreset(tool: ImageToolId | null, p: ImagePreset | undefined): void;
  setInfo(id: string, info: Partial<StudioImage>): void;
}

const { crop: _c, regions: _r, ...SHARED_DEFAULT } = DEFAULT_EDIT;
export const EMPTY_PER: PerImage = { crop: null, regions: [] };

const HISTORY = 80;
let lastKey: string | null = null;
let lastAt = 0;

export const isStudioImage = (name: string) => {
  const ext = canonical(extOf(name));
  return categoryOf(ext) === "image" && ext !== "svg" && ext !== "ico" && ext !== "psd";
};

export function editFor(s: Pick<State, "now">, id: string | null): ImageEdit {
  const per = (id && s.now.per[id]) || EMPTY_PER;
  return { ...s.now.shared, crop: per.crop, regions: per.regions };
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
    tool: null,
    now: { shared: SHARED_DEFAULT, per: {} },
    past: [],
    future: [],
    logo: null,
    format: "same",
    quality: 85,
    regionMode: "blur",

    add(files) {
      const fresh: StudioImage[] = files
        .filter((f) => isStudioImage(f.name))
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
      set({ images: [], activeId: null, now: { shared: get().now.shared, per: {} }, past: [], future: [] });
    },
    setActive: (activeId) => set({ activeId }),
    setTool: (tool) => set({ tool }),
    setShared(patch, key) {
      const s = get();
      const p = typeof patch === "function" ? patch(s.now.shared) : patch;
      commit({ ...s.now, shared: { ...s.now.shared, ...p } }, key);
    },
    setPer(id, patch, key) {
      const s = get();
      const cur = s.now.per[id] ?? EMPTY_PER;
      commit({ ...s.now, per: { ...s.now.per, [id]: { ...cur, ...patch } } }, key);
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
    applyPreset(tool, p) {
      const shared: SharedEdit = { ...SHARED_DEFAULT };
      if (p?.filter) shared.filter = p.filter as SharedEdit["filter"];
      if (p?.resizeMode === "pad") shared.resize = { ...shared.resize, mode: "pad", width: 1080, height: 1080, pad: "blur" };
      if (p?.flip) shared.flipH = true;
      lastKey = null;
      set((s) => ({
        tool,
        regionMode: p?.blurMode ?? "blur",
        // a page change starts from that page's settings, but keeps the photos and what was drawn on them
        now: { shared, per: s.now.per },
        past: s.images.length ? [...s.past, s.now] : [],
        future: [],
      }));
    },
    setInfo: (id, info) => set((s) => ({ images: s.images.map((i) => (i.id === id ? { ...i, ...info } : i)) })),
  };
});
