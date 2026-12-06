/// <reference lib="webworker" />
import * as Comlink from "comlink";
import { editUnpacker, type PackedEdit } from "../editWire";
import { ensureFonts } from "../fonts";
import { RenderCache, renderEdit, type RenderStage } from "../imageEdit";

interface Source {
  bitmap: ImageBitmap;
  cache: RenderCache;
}

let full: Source | null = null;
let small: Source | null = null;
let fullW = 1;
let fullH = 1;
let logo: ImageBitmap | null = null;
let matte: ImageBitmap | null = null;
let assets: Record<string, ImageBitmap> = {};
let unpack = editUnpacker();

const drop = (s: Source | null) => {
  s?.bitmap.close();
  s?.cache.clear();
};

export interface PreviewFrame {
  bitmap: ImageBitmap;
  /** source pixels per full image pixel, to tell the small copy from the sharp one */
  scale: number;
}

/** The editor's live picture, drawn off the page so sliders and brushes never wait for it. */
const api = {
  open(bitmap: ImageBitmap, w: number, h: number) {
    drop(full);
    drop(small);
    full = { bitmap, cache: new RenderCache() };
    small = null;
    fullW = w;
    fullH = h;
  },
  setSmall(bitmap: ImageBitmap | null) {
    drop(small);
    small = bitmap ? { bitmap, cache: new RenderCache() } : null;
  },
  setLogo(b: ImageBitmap | null) {
    logo?.close();
    logo = b;
  },
  setMatte(b: ImageBitmap | null) {
    matte?.close();
    matte = b;
  },
  setAssets(next: Record<string, ImageBitmap>) {
    Object.values(assets).forEach((b) => b.close());
    assets = next;
  },
  clear() {
    drop(full);
    drop(small);
    full = small = null;
    api.setLogo(null);
    api.setMatte(null);
    api.setAssets({});
    unpack = editUnpacker();
  },
  /** after a failed frame the two sides may disagree on what was sent, so both start over */
  reset() {
    unpack = editUnpacker();
  },
  async render(packed: PackedEdit, stage: RenderStage, quick: boolean): Promise<PreviewFrame | null> {
    const e = unpack(packed);
    const s = quick && small ? small : full;
    if (!s) return null;
    if (e.texts.length) await ensureFonts();
    const { bitmap } = s;
    const c = renderEdit(bitmap, bitmap.width, bitmap.height, e, { scale: bitmap.width / fullW, fullW, fullH, stage, logo, matte, assets, cache: s.cache });
    // the result may belong to the cache, so the page gets a copy it can own
    const out = await createImageBitmap(c);
    return Comlink.transfer({ bitmap: out, scale: bitmap.width / fullW }, [out]);
  },
};

export type PreviewApi = typeof api;
Comlink.expose(api);
