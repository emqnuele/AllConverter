// the small slides the panels draw their pictures from; each one is the user's own work with one thing changed
import { useSyncExternalStore } from "react";
import { modelDef } from "@/engine/mockup/device3d";
import type { Item, Slide } from "@/engine/mockup/types";
import { CAMERA_REST } from "@/engine/mockup/types";

export interface Pose {
  id: string;
  label: string;
  rx: number;
  ry: number;
  rotate: number;
}

/** a flat frame is a picture in perspective, so it cannot turn far enough to show its back */
export const FLAT_LIMIT = 75;

export const POSES: Pose[] = [
  { id: "front", label: "Front", rx: 0, ry: 0, rotate: 0 },
  { id: "tilt-l", label: "Turn left", rx: -6, ry: 28, rotate: 0 },
  { id: "tilt-r", label: "Turn right", rx: -6, ry: -28, rotate: 0 },
  { id: "hero-l", label: "Hero left", rx: -30, ry: 22, rotate: 8 },
  { id: "hero-r", label: "Hero right", rx: -30, ry: -22, rotate: -8 },
  { id: "float", label: "Floating", rx: -16, ry: -12, rotate: 4 },
  { id: "above", label: "From above", rx: -28, ry: 0, rotate: 0 },
  { id: "below", label: "From below", rx: 26, ry: 0, rotate: 0 },
  { id: "dutch", label: "Leaning", rx: 0, ry: 0, rotate: -14 },
  { id: "flat", label: "Lying flat", rx: -58, ry: 0, rotate: -22 },
  { id: "table", label: "On a table", rx: -72, ry: 0, rotate: 0 },
  { id: "iso-l", label: "Isometric", rx: -55, ry: 0, rotate: -45 },
  { id: "iso-r", label: "Isometric right", rx: -55, ry: 0, rotate: 45 },
  { id: "steep-l", label: "Steep left", rx: -4, ry: 62, rotate: 0 },
  { id: "steep-r", label: "Steep right", rx: -4, ry: -62, rotate: 0 },
  { id: "side", label: "Side", rx: 0, ry: -86, rotate: 0 },
  { id: "back-34", label: "Back three quarter", rx: -10, ry: 150, rotate: 0 },
  { id: "back", label: "Back", rx: 0, ry: 180, rotate: 0 },
];

export const canTurnFully = (device: string) => Boolean(modelDef(device));

export function posesFor(device: string): Pose[] {
  return canTurnFully(device) ? POSES : POSES.filter((p) => Math.abs(p.ry) <= FLAT_LIMIT);
}

export function angleRange(device: string) {
  return canTurnFully(device) ? { ry: 180, rx: 90 } : { ry: FLAT_LIMIT, rx: FLAT_LIMIT };
}

export const samePose = (a: Pick<Item, "rx" | "ry" | "rotate">, b: Pick<Pose, "rx" | "ry" | "rotate">) =>
  Math.abs(a.rx - b.rx) < 0.5 && Math.abs(wrap(a.ry) - wrap(b.ry)) < 0.5 && Math.abs(a.rotate - b.rotate) < 0.5;

export const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;

// ---------- saved angles ----------

const KEY = "ac-mockup-angles";

function loadAngles(): Pose[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(v) ? (v as Pose[]).filter((p) => typeof p?.rx === "number" && typeof p?.ry === "number") : [];
  } catch {
    return [];
  }
}

const NONE: Pose[] = [];
let angles: Pose[] | null = null;
const angleSubs = new Set<() => void>();

function storeAngles(list: Pose[]) {
  angles = list.slice(0, 24);
  angleSubs.forEach((f) => f());
  try {
    localStorage.setItem(KEY, JSON.stringify(angles));
  } catch {
    // a private window keeps them for this visit only
  }
}

/** the angles this browser has kept, shared by every place that shows them */
export function useSavedAngles() {
  const list = useSyncExternalStore(
    (f) => (angleSubs.add(f), () => void angleSubs.delete(f)),
    () => (angles ??= loadAngles()),
    () => NONE,
  );
  return {
    list,
    save(p: Omit<Pose, "id" | "label">) {
      const label = `${Math.round(p.ry)}°, ${Math.round(p.rx)}°`;
      storeAngles([{ ...p, id: `a${Date.now().toString(36)}`, label }, ...list.filter((q) => !samePose(p, q))]);
    },
    forget(id: string) {
      storeAngles(list.filter((q) => q.id !== id));
    },
  };
}

// ---------- preview slides ----------

const BLANK_FX: Slide["fx"] = { overlay: "none", overlayOpacity: 0, overlayBlend: "multiply", overlayAngle: 0, overlayScale: 1, shapes: [] };
const NO_LIGHT: Slide["light"] = { kind: "none", x: 0.5, y: 0.5, size: 1, rotate: 0, intensity: 0, noise: 0, shape: 0 };

/** one device alone on a quiet card, turned and styled as asked */
export function deviceSlide(base: Slide, item: Item, patch: Partial<Item> = {}, opts: { ratio?: number; bg?: "transparent" | "keep"; size?: number } = {}): Slide {
  const w = 400;
  const h = Math.round(w / (opts.ratio ?? 4 / 3));
  return {
    ...base,
    ratio: "custom",
    w,
    h,
    bg: opts.bg === "keep" ? base.bg : { ...base.bg, kind: "transparent" },
    items: [{ ...item, x: 0.5, y: 0.5, size: opts.size ?? 0.8, reflection: 0, opacity: 1, hidden: false, ...patch }],
    texts: [],
    fx: BLANK_FX,
    light: NO_LIGHT,
    watermark: { ...base.watermark, on: false },
    camera: { ...CAMERA_REST },
  };
}

/** the whole slide, smaller, with one change laid over it */
export function slideWith(base: Slide, patch: Partial<Slide>): Slide {
  return { ...base, ...patch };
}
