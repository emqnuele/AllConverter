// recipes: a saved chain of image steps run on a whole batch, and shared as a link whose recipe lives after the #,
// the part of an address a browser never sends to a server
import { deflateSync, inflateSync, strFromU8, strToU8 } from "fflate";
import { DEFAULT_EDIT, FILTERS, type Anchor, type FilterId, type ImageEdit } from "./imageEdit";
import type { StudioFormat } from "./workers/imagestudio.worker";

export type RecipeStep =
  | { kind: "resize"; mode: "fit" | "cover" | "percent"; width: number; height: number; percent: number }
  | { kind: "rotate"; angle: 90 | 180 | 270 }
  | { kind: "flip"; axis: "horizontal" | "vertical" }
  | { kind: "adjust"; brightness: number; contrast: number; saturation: number }
  | { kind: "filter"; id: FilterId }
  | { kind: "watermark"; text: string; anchor: Anchor; opacity: number }
  | { kind: "border"; padding: number; color: string; radius: number }
  | { kind: "strip" }
  | { kind: "format"; format: "same" | StudioFormat; quality: number };

export type StepKind = RecipeStep["kind"];

export interface Recipe {
  id: string;
  name: string;
  steps: RecipeStep[];
}

export const STEP_LABEL: Record<StepKind, string> = {
  resize: "Resize",
  rotate: "Rotate",
  flip: "Flip",
  adjust: "Adjust colour",
  filter: "Filter",
  watermark: "Watermark",
  border: "Border",
  strip: "Remove metadata",
  format: "Convert",
};

export function newStep(kind: StepKind): RecipeStep {
  switch (kind) {
    case "resize":
      return { kind, mode: "fit", width: 1920, height: 1920, percent: 50 };
    case "rotate":
      return { kind, angle: 90 };
    case "flip":
      return { kind, axis: "horizontal" };
    case "adjust":
      return { kind, brightness: 0, contrast: 10, saturation: 10 };
    case "filter":
      return { kind, id: "vivid" };
    case "watermark":
      return { kind, text: "© Your name", anchor: "br", opacity: 70 };
    case "border":
      return { kind, padding: 4, color: "#ffffff", radius: 0 };
    case "strip":
      return { kind };
    case "format":
      return { kind, format: "webp", quality: 80 };
  }
}

export const TEMPLATES: Omit<Recipe, "id">[] = [
  { name: "Web ready", steps: [{ kind: "resize", mode: "fit", width: 1920, height: 1920, percent: 50 }, { kind: "strip" }, { kind: "format", format: "webp", quality: 80 }] },
  { name: "Square post", steps: [{ kind: "resize", mode: "cover", width: 1080, height: 1080, percent: 50 }, { kind: "format", format: "jpg", quality: 90 }] },
  { name: "Thumbnails", steps: [{ kind: "resize", mode: "fit", width: 400, height: 400, percent: 50 }, { kind: "strip" }, { kind: "format", format: "jpg", quality: 78 }] },
];

/** What one step does, in a few words, for the list and the shared link's preview. */
export function describe(s: RecipeStep): string {
  switch (s.kind) {
    case "resize":
      return s.mode === "percent" ? `to ${s.percent}%` : s.mode === "cover" ? `crop to ${s.width} x ${s.height}` : `fit in ${s.width} x ${s.height}`;
    case "rotate":
      return `${s.angle}°`;
    case "flip":
      return s.axis;
    case "adjust":
      return [s.brightness && `brightness ${s.brightness > 0 ? "+" : ""}${s.brightness}`, s.contrast && `contrast ${s.contrast > 0 ? "+" : ""}${s.contrast}`, s.saturation && `saturation ${s.saturation > 0 ? "+" : ""}${s.saturation}`].filter(Boolean).join(", ") || "no change";
    case "filter":
      return FILTERS[s.id]?.label ?? s.id;
    case "watermark":
      return `"${s.text}"`;
    case "border":
      return `${s.padding}% ${s.color}`;
    case "strip":
      return "location, camera and dates";
    case "format":
      return s.format === "same" ? `same format, quality ${s.quality}` : `${s.format.toUpperCase()}${s.format === "png" ? "" : ` at ${s.quality}%`}`;
  }
}

/** The output format for a file: the recipe's, or one close to the file's own that the encoder can write. */
export function formatFor(steps: RecipeStep[], src: string): StudioFormat {
  const f = [...steps].reverse().find((s) => s.kind === "format");
  const chosen = f?.kind === "format" ? f.format : "same";
  if (chosen !== "same") return chosen;
  if (src === "jpg" || src === "jpeg" || src === "heic" || src === "heif") return "jpg";
  if (src === "webp" || src === "avif") return src;
  return "png";
}

export function qualityOf(steps: RecipeStep[]): number {
  const f = [...steps].reverse().find((s) => s.kind === "format");
  return f?.kind === "format" ? f.quality : 85;
}

/**
 * The steps as one image edit. The editor applies its parts in a fixed order (turn, colour, size, watermark, border),
 * the order that gives the expected result whatever order the steps were added in; a later step of a kind wins.
 */
export function toEdit(steps: RecipeStep[]): ImageEdit {
  const e: ImageEdit = structuredClone(DEFAULT_EDIT);
  for (const s of steps) {
    if (s.kind === "resize") e.resize = { ...e.resize, mode: s.mode, width: s.width, height: s.height, percent: s.percent, upscale: false };
    else if (s.kind === "rotate") e.rotate = (((e.rotate + s.angle) % 360) as ImageEdit["rotate"]);
    else if (s.kind === "flip") {
      if (s.axis === "horizontal") e.flipH = !e.flipH;
      else e.flipV = !e.flipV;
    } else if (s.kind === "adjust") e.adjust = { ...e.adjust, brightness: s.brightness, contrast: s.contrast, saturation: s.saturation };
    else if (s.kind === "filter") {
      e.filter = s.id;
      e.filterStrength = 100;
    } else if (s.kind === "watermark") e.watermark = { ...e.watermark, enabled: true, kind: "text", text: s.text, anchor: s.anchor, opacity: s.opacity };
    else if (s.kind === "border") e.frame = { ...e.frame, padding: s.padding, color: s.color, radius: s.radius };
  }
  return e;
}

/* ---------------------------------------------------------------- sharing */

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export const HASH_PREFIX = "#r=";

/** The recipe packed into the part of the link after #, compressed so even a long one stays short. */
export function toHash(r: Pick<Recipe, "name" | "steps">): string {
  return HASH_PREFIX + b64url(deflateSync(strToU8(JSON.stringify({ v: 1, n: r.name, s: r.steps })), { level: 9 }));
}

const KINDS = new Set<StepKind>(["resize", "rotate", "flip", "adjust", "filter", "watermark", "border", "strip", "format"]);

/** A recipe from a link, checked step by step, since a link can be edited by anyone; null when it isn't one. */
export function fromHash(hash: string): Omit<Recipe, "id"> | null {
  if (!hash.startsWith(HASH_PREFIX)) return null;
  try {
    const raw = JSON.parse(strFromU8(inflateSync(fromB64url(hash.slice(HASH_PREFIX.length))))) as { v?: number; n?: unknown; s?: unknown };
    if (raw.v !== 1 || !Array.isArray(raw.s)) return null;
    const steps = raw.s
      .filter((s): s is RecipeStep => !!s && typeof s === "object" && KINDS.has((s as RecipeStep).kind))
      .slice(0, 30)
      // every field is merged over a fresh step of the same kind, so a missing or odd field falls back to a sane value
      .map((s) => sanitize({ ...newStep(s.kind), ...s } as RecipeStep));
    if (!steps.length) return null;
    return { name: typeof raw.n === "string" && raw.n.trim() ? raw.n.slice(0, 60) : "Shared recipe", steps };
  } catch {
    return null;
  }
}

const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);

function sanitize(s: RecipeStep): RecipeStep {
  switch (s.kind) {
    case "resize":
      return { kind: "resize", mode: ["fit", "cover", "percent"].includes(s.mode) ? s.mode : "fit", width: Math.round(clamp(s.width, 1, 16000, 1920)), height: Math.round(clamp(s.height, 1, 16000, 1920)), percent: clamp(s.percent, 1, 400, 50) };
    case "rotate":
      return { kind: "rotate", angle: [90, 180, 270].includes(s.angle) ? s.angle : 90 };
    case "flip":
      return { kind: "flip", axis: s.axis === "vertical" ? "vertical" : "horizontal" };
    case "adjust":
      return { kind: "adjust", brightness: clamp(s.brightness, -100, 100, 0), contrast: clamp(s.contrast, -100, 100, 0), saturation: clamp(s.saturation, -100, 100, 0) };
    case "filter":
      return { kind: "filter", id: s.id in FILTERS ? s.id : "vivid" };
    case "watermark":
      return { kind: "watermark", text: String(s.text ?? "").slice(0, 80), anchor: ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"].includes(s.anchor) ? s.anchor : "br", opacity: clamp(s.opacity, 5, 100, 70) };
    case "border":
      return { kind: "border", padding: clamp(s.padding, 0, 40, 4), color: /^#[0-9a-f]{6}$/i.test(s.color) ? s.color : "#ffffff", radius: clamp(s.radius, 0, 100, 0) };
    case "strip":
      return { kind: "strip" };
    case "format":
      return { kind: "format", format: ["same", "jpg", "png", "webp", "avif"].includes(s.format) ? s.format : "webp", quality: Math.round(clamp(s.quality, 1, 100, 80)) };
  }
}

/* ---------------------------------------------------------------- storage */

const KEY = "ac-recipes";

export function loadRecipes(): Recipe[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as Recipe[];
    return Array.isArray(raw) ? raw.filter((r) => r && typeof r.id === "string" && Array.isArray(r.steps)) : [];
  } catch {
    return [];
  }
}

export function saveRecipes(list: Recipe[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage full or blocked: the recipes last until the tab closes, and links still share them
  }
}
