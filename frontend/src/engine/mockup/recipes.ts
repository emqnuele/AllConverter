// whole motion setups in one click; each only writes the slide's motion, never its look
import { FOCUS_EASE } from "./anim";
import { uid } from "./defaults";
import { modelDef } from "./device3d";
import type { ActKind, Anim, CameraMove, Entrance, EntranceKind, Focus, Slide } from "./types";

export type RecipeId = "reveal" | "loop" | "turntable" | "tour" | "walkthrough" | "teaser";

export interface Recipe {
  id: RecipeId;
  label: string;
  blurb: string;
}

export const RECIPES: Recipe[] = [
  { id: "reveal", label: "Reveal", blurb: "The camera settles in, the words follow" },
  { id: "tour", label: "Guided tour", blurb: "Zooms in on each device and headline in turn" },
  { id: "loop", label: "Hero loop", blurb: "A gentle sway that loops without a seam" },
  { id: "turntable", label: "Turntable", blurb: "Devices spin all the way round" },
  { id: "walkthrough", label: "Walkthrough", blurb: "Long screenshots scroll while the camera pushes in" },
  { id: "teaser", label: "Teaser", blurb: "Everything pops in, then leaves at the end" },
];

const HOLD = 1.1;
const GAP = 0.25;

/** One zoom moment per device and headline, in reading order; a lone device gets its top and bottom. */
export function tourOf(s: Slide, from = 0.4): { focus: Focus[]; duration: number } {
  const stops: { x: number; y: number; zoom: number }[] = [];
  const things = [
    ...s.items.filter((i) => !i.hidden).map((i) => ({ x: i.x, y: i.y, zoom: clamp(0.62 / Math.max(0.05, i.size), 1.35, 2.8), size: i.size, text: false })),
    ...s.texts.map((t) => ({ x: t.x, y: t.y, zoom: clamp(0.8 / Math.max(t.width, t.size * 5), 1.3, 2.4), size: 0, text: true })),
  ].sort((a, b) => Math.round(a.y * 3) - Math.round(b.y * 3) || a.x - b.x);
  if (things.length === 1 && !things[0]!.text) {
    const d = things[0]!;
    const k = d.zoom * 1.25;
    stops.push({ x: d.x, y: d.y - d.size * 0.22, zoom: k }, { x: d.x, y: d.y + d.size * 0.22, zoom: k });
  } else stops.push(...things);
  const slot = HOLD + FOCUS_EASE * 2 + GAP;
  const focus = stops.map((p, i) => ({ id: uid("f"), t: from + i * slot, hold: HOLD, x: clamp(p.x, 0, 1), y: clamp(p.y, 0, 1), zoom: p.zoom }));
  return { focus, duration: Math.max(3, Math.round((from + stops.length * slot + 0.3) * 2) / 2) };
}

function enterAll(s: Slide, device: EntranceKind, text: EntranceKind, start: number, out = false): Record<string, Entrance> {
  const r: Record<string, Entrance> = {};
  let n = 0;
  if (device !== "none") for (const i of s.items) r[i.id] = { kind: device, delay: start + n++ * 0.16, duration: 0.8, out };
  for (const t of s.texts) r[t.id] = { kind: text, delay: start + 0.3 + n++ * 0.16, duration: text === "typewriter" ? 1.2 : 0.8, out };
  return r;
}

const actAll = (s: Slide, kind: ActKind | ((device: string) => ActKind)) => Object.fromEntries(s.items.map((i) => [i.id, typeof kind === "function" ? kind(i.device) : kind]));

/** the motion a recipe gives this slide, ready to merge into `anim` */
export function recipe(s: Slide, id: RecipeId): Partial<Anim> {
  const base = { keys: [], focus: [], act: {}, enter: {}, scroll: false } satisfies Partial<Anim>;
  const move = (m: CameraMove) => ({ move: m });
  switch (id) {
    case "reveal":
      return { ...base, ...move("intro"), duration: 6, enter: enterAll(s, "none", "rise", 0.6) };
    case "loop":
      return { ...base, ...move("float"), duration: 6, act: actAll(s, "sway") };
    case "turntable":
      // a flat frame cannot turn round, so it sways instead
      return { ...base, ...move("none"), duration: 8, act: actAll(s, (d) => (modelDef(d) ? "turntable" : "sway")), enter: enterAll(s, "none", "fade", 0.4) };
    case "tour": {
      const t = tourOf(s);
      return { ...base, ...move("none"), ...t, enter: enterAll(s, "none", "fade", 0.1) };
    }
    case "walkthrough":
      return { ...base, ...move("push"), duration: 8, scroll: true, act: actAll(s, "hover") };
    case "teaser":
      return { ...base, ...move("rise"), duration: 5, enter: enterAll(s, "scale", "typewriter", 0.2, true) };
  }
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
