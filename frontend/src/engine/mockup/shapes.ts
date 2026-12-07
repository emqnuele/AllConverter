// ready made arrangements of shapes, laid around the edges so the devices in the middle stay clear
import { darken, hsl, lighten, rng, toHsl } from "./color";
import { uid } from "./defaults";
import type { Shape, ShapeFinish, ShapeKind, Slide } from "./types";

export type ShapePresetId = "orbit" | "corners" | "halo" | "bokeh" | "geo" | "confetti" | "waves" | "pop";

export interface ShapePreset {
  id: ShapePresetId;
  label: string;
}

export const SHAPE_PRESETS: ShapePreset[] = [
  { id: "orbit", label: "Orbit" },
  { id: "geo", label: "Geometry" },
  { id: "bokeh", label: "Bokeh" },
  { id: "corners", label: "Corners" },
  { id: "halo", label: "Halo" },
  { id: "confetti", label: "Confetti" },
  { id: "waves", label: "Waves" },
  { id: "pop", label: "Pop" },
];

// kind, across, down, size, turn, in front, blur, finish
type Spec = [ShapeKind, number, number, number, number, boolean?, number?, ShapeFinish?];

// each arrangement has its own material, so they differ in feel as well as layout
const FINISH: Record<ShapePresetId, ShapeFinish[]> = {
  orbit: ["gloss", "pearl", "glass"],
  geo: ["matte"],
  bokeh: ["glass"],
  corners: ["chrome", "gloss"],
  halo: ["chrome", "pearl", "pearl"],
  confetti: ["gloss", "pearl"],
  waves: ["chrome", "chrome", "gloss"],
  pop: ["gloss", "pearl", "matte"],
};

const SPECS: Record<Exclude<ShapePresetId, "confetti">, Spec[]> = {
  orbit: [
    ["sphere", 0.2, 0.28, 0.22, 0],
    ["sphere", 0.82, 0.72, 0.13, 0],
    ["sphere", 0.74, 0.2, 0.07, 0, true, 0.25],
  ],
  geo: [
    ["cube", 0.17, 0.27, 0.18, -14],
    ["cone", 0.83, 0.3, 0.17, 10],
    ["torus", 0.8, 0.78, 0.21, 24],
    ["pill", 0.2, 0.78, 0.15, -32, true, 0.2],
  ],
  bokeh: [
    ["sphere", 0.14, 0.76, 0.42, 0, false, 0.7],
    ["sphere", 0.86, 0.2, 0.36, 0, false, 0.6],
    ["sphere", 0.72, 0.86, 0.17, 0, true, 0.45],
  ],
  corners: [
    ["torus", 0.1, 0.13, 0.32, -20],
    ["cube", 0.9, 0.86, 0.27, 12],
  ],
  halo: [
    ["ring", 0.5, 0.5, 0.86, 0],
    ["sphere", 0.82, 0.24, 0.08, 0, true],
    ["sphere", 0.2, 0.8, 0.05, 0, true, 0.2],
  ],
  waves: [
    ["wave", 0.2, 0.2, 0.36, -10],
    ["wave", 0.8, 0.82, 0.42, 8],
    ["sphere", 0.86, 0.2, 0.1, 0],
  ],
  pop: [
    ["blob", 0.18, 0.74, 0.42, 0],
    ["star", 0.82, 0.22, 0.2, 12],
    ["capsule", 0.85, 0.76, 0.18, -25, true],
  ],
};

const CONFETTI: ShapeKind[] = ["star", "pill", "ring", "sphere", "capsule", "torus"];

/** two colour pairs that belong with the slide: its backdrop's own colours when it has them */
export function shapeColors(s: Slide): [string, string][] {
  const bg = s.bg;
  const base =
    bg.kind === "shader" ? bg.shader.colors : bg.kind === "gradient" ? bg.gradient.stops.map(([c]) => c) : bg.kind === "solid" ? [lighten(bg.color, 0.35), darken(bg.color, 0.25), lighten(bg.color, 0.6)] : ["#8fb8ff", "#c3a6ff", "#ffb4c8"];
  // a backdrop's pale tones would vanish into it, so the shapes take its most colourful ones and a deeper shade of each
  const vivid = [...new Set(base)]
    .map((c) => ({ c, hsl: toHsl(c) }))
    .sort((a, b) => b.hsl[1] * (1 - Math.abs(b.hsl[2] - 0.55)) - a.hsl[1] * (1 - Math.abs(a.hsl[2] - 0.55)));
  const pick = (i: number) => {
    const v = vivid[i % vivid.length]!.hsl;
    // keep it out of the near white and near black ends
    return hsl(v[0], Math.max(v[1], 0.45), Math.min(0.68, Math.max(0.42, v[2])));
  };
  const a = pick(0);
  const b = vivid.length > 1 ? pick(1) : hsl((toHsl(a)[0] + 40) % 360, 0.6, 0.55);
  return [
    [lighten(a, 0.1), darken(b, 0.15)],
    [lighten(b, 0.1), darken(a, 0.2)],
  ];
}

/**
 * The shapes of a preset for this slide. `seed` shuffles them a little, so pressing again gives a fresh take on the same idea.
 */
export function presetShapes(s: Slide, id: ShapePresetId, seed = 0): Shape[] {
  const pairs = shapeColors(s);
  const rand = rng(seed * 7919 + id.length * 31 + 1);
  const jitter = (v: number, by: number) => (seed ? v + (rand() - 0.5) * 2 * by : v);
  const fin = FINISH[id];
  const make = ([kind, x, y, size, rotate, front = false, blur = 0, finish]: Spec, i: number): Shape => ({
    id: uid("s"),
    kind,
    x: jitter(x, 0.05),
    y: jitter(y, 0.05),
    size: jitter(size, size * 0.15),
    rotate: jitter(rotate, 25),
    colors: pairs[(i + seed) % pairs.length]!,
    front,
    blur,
    opacity: 1,
    float: true,
    finish: finish ?? fin[i % fin.length]!,
  });
  if (id !== "confetti") return SPECS[id].map(make);
  // scattered pieces that keep out of the middle band, where the devices usually stand
  const out: Spec[] = [];
  const r = rng(seed * 104729 + 17);
  while (out.length < 14) {
    const x = r();
    const y = r();
    if (Math.abs(x - 0.5) < 0.2 && Math.abs(y - 0.5) < 0.34) continue;
    out.push([CONFETTI[out.length % CONFETTI.length]!, x, y, 0.035 + r() * 0.05, r() * 360, r() < 0.3, 0]);
  }
  return out.map((sp, i) => ({ ...make(sp, i), x: sp[1], y: sp[2] }));
}
