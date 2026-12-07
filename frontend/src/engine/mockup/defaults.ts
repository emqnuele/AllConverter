// starting values, canvas sizes and arrangements; every new thing in the studio is made here
import { STUDIO_SHADERS } from "./bgStudio";
import { modelDef } from "./device3d";
import { frameDef } from "./frames";
import type { Background, Item, Shape, ShapeKind, Slide, TextItem } from "./types";
import { CAMERA_REST } from "./types";

let seq = 0;
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

export interface Ratio {
  id: string;
  label: string;
  group: "Basic" | "Social" | "App stores" | "Web";
  w: number;
  h: number;
}

export const RATIOS: Ratio[] = [
  { id: "16:9", label: "Wide 16:9", group: "Basic", w: 1920, h: 1080 },
  { id: "4:3", label: "Classic 4:3", group: "Basic", w: 1600, h: 1200 },
  { id: "3:2", label: "Photo 3:2", group: "Basic", w: 1800, h: 1200 },
  { id: "1:1", label: "Square 1:1", group: "Basic", w: 1440, h: 1440 },
  { id: "4:5", label: "Portrait 4:5", group: "Basic", w: 1080, h: 1350 },
  { id: "3:4", label: "Portrait 3:4", group: "Basic", w: 1200, h: 1600 },
  { id: "2:3", label: "Tall 2:3", group: "Basic", w: 1200, h: 1800 },
  { id: "9:16", label: "Story 9:16", group: "Basic", w: 1080, h: 1920 },
  { id: "21:9", label: "Cinema 21:9", group: "Basic", w: 2520, h: 1080 },
  { id: "ig-post", label: "Instagram post", group: "Social", w: 1080, h: 1080 },
  { id: "ig-portrait", label: "Instagram portrait", group: "Social", w: 1080, h: 1350 },
  { id: "ig-story", label: "Instagram story / Reel", group: "Social", w: 1080, h: 1920 },
  { id: "x-post", label: "X post", group: "Social", w: 1600, h: 900 },
  { id: "x-header", label: "X header", group: "Social", w: 1500, h: 500 },
  { id: "li-post", label: "LinkedIn post", group: "Social", w: 1200, h: 627 },
  { id: "li-banner", label: "LinkedIn banner", group: "Social", w: 1584, h: 396 },
  { id: "fb-cover", label: "Facebook cover", group: "Social", w: 1640, h: 624 },
  { id: "yt-thumb", label: "YouTube thumbnail", group: "Social", w: 1280, h: 720 },
  { id: "yt-banner", label: "YouTube banner", group: "Social", w: 2560, h: 1440 },
  { id: "pinterest", label: "Pinterest pin", group: "Social", w: 1000, h: 1500 },
  { id: "tiktok", label: "TikTok", group: "Social", w: 1080, h: 1920 },
  { id: "dribbble", label: "Dribbble shot", group: "Web", w: 1600, h: 1200 },
  { id: "og", label: "Link preview (Open Graph)", group: "Web", w: 1200, h: 630 },
  { id: "producthunt", label: "Product Hunt gallery", group: "Web", w: 1270, h: 760 },
  { id: "hero", label: "Website hero", group: "Web", w: 2400, h: 1260 },
  { id: "as-iphone-69", label: "App Store iPhone 6.9\"", group: "App stores", w: 1320, h: 2868 },
  { id: "as-iphone-65", label: "App Store iPhone 6.5\"", group: "App stores", w: 1284, h: 2778 },
  { id: "as-ipad-13", label: "App Store iPad 13\"", group: "App stores", w: 2064, h: 2752 },
  { id: "as-mac", label: "Mac App Store", group: "App stores", w: 2880, h: 1800 },
  { id: "gp-phone", label: "Google Play phone", group: "App stores", w: 1080, h: 1920 },
  { id: "gp-feature", label: "Google Play feature graphic", group: "App stores", w: 1024, h: 500 },
];

export const ratioOf = (id: string) => RATIOS.find((r) => r.id === id);

const radiant = STUDIO_SHADERS[0]!;

export const DEFAULT_BG: Background = {
  kind: "shader",
  color: "#eef0f4",
  gradient: { type: "linear", angle: 135, stops: [["#a18cd1", 0], ["#fbc2eb", 1]] },
  image: null,
  imageFit: "cover",
  shader: { id: radiant.id, colors: [...radiant.colors], params: radiant.params.map((p) => p.value), speed: 1, scale: 1, time: 2 },
  blur: 0,
  noise: 0,
  tone: 0,
};

/** a sensible size for each kind of device on a 16:9 canvas */
function defaultSize(device: string): number {
  const m = modelDef(device);
  if (m?.group === "Mac" || m?.group === "Display") return 0.95;
  if (m?.group === "iPad") return 0.78;
  if (m?.group === "Watch") return 0.5;
  if (m) return 0.78;
  return frameDef(device) ? 0.72 : 0.7;
}

export function newItem(device: string, media: string | null = null, at?: Partial<Item>): Item {
  const m = modelDef(device);
  const f = frameDef(device);
  return {
    id: uid("i"),
    device,
    variant: m?.variants[0]?.id ?? f?.variants[0]?.id ?? "default",
    media,
    fit: "cover",
    pan: 0,
    landscape: false,
    x: 0.5,
    y: 0.5,
    size: defaultSize(device),
    rotate: 0,
    rx: 0,
    ry: 0,
    depth: 0.5,
    shadow: "spread",
    shadowOpacity: 1,
    radius: 0.03,
    glare: 0.35,
    reflection: 0,
    opacity: 1,
    hidden: false,
    browser: { url: "allconverter.emqnuele.dev", title: "allconverter" },
    ...at,
  };
}

export function newText(text = "Your headline", at?: Partial<TextItem>): TextItem {
  return {
    id: uid("t"),
    text,
    font: "outfit",
    weight: 700,
    italic: false,
    size: 0.055,
    color: "#ffffff",
    color2: null,
    align: "center",
    x: 0.5,
    y: 0.14,
    width: 0.8,
    rotate: 0,
    tracking: -0.02,
    leading: 1.1,
    shadow: 0.2,
    pill: null,
    opacity: 1,
    upper: false,
    ...at,
  };
}

export function newShape(kind: ShapeKind, colors: [string, string]): Shape {
  return { id: uid("s"), kind, x: 0.2 + Math.random() * 0.6, y: 0.2 + Math.random() * 0.6, size: 0.18, rotate: 0, colors, front: false, blur: 0 };
}

export function newSlide(items: Item[] = [newItem("iphone-17-pro-max")]): Slide {
  const r = RATIOS[0]!;
  return {
    id: uid("sl"),
    ratio: r.id,
    w: r.w,
    h: r.h,
    bg: structuredClone(DEFAULT_BG),
    items,
    texts: [],
    fx: { overlay: "none", overlayOpacity: 0.35, overlayBlend: "multiply", overlayAngle: -20, overlayScale: 1, shapes: [] },
    light: { kind: "none", x: 0.3, y: 0.2, size: 0.7, rotate: 0, intensity: 0.7, noise: 0, shape: 0 },
    watermark: { on: false, text: "allconverter.emqnuele.dev", style: "glass", theme: "light", pos: "br", size: 0.022, inset: 0.03 },
    camera: { ...CAMERA_REST },
    anim: { duration: 6, fps: 30, move: "none", keys: [], scroll: false, enter: {}, focus: [], act: {}, transition: "fade" },
  };
}

// ---------- layouts ----------

// a layout is composition only: where devices sit and how big, never their angle
type Spot = Pick<Item, "x" | "y" | "size">;

export interface Layout {
  id: string;
  label: string;
  /** places for one, two, three or more devices; the first matching count is used */
  spots: Spot[][];
  /** arrangements that only mean something with several devices */
  min?: number;
}

const S = (x: number, y: number, size: number): Spot => ({ x, y, size });

export const LAYOUTS: Layout[] = [
  { id: "center", label: "Centred", spots: [[S(0.5, 0.5, 0.8)], [S(0.34, 0.5, 0.74), S(0.66, 0.5, 0.74)], [S(0.22, 0.5, 0.64), S(0.5, 0.5, 0.74), S(0.78, 0.5, 0.64)]] },
  { id: "small", label: "Breathing room", spots: [[S(0.5, 0.5, 0.5)], [S(0.39, 0.5, 0.46), S(0.61, 0.5, 0.46)], [S(0.3, 0.5, 0.4), S(0.5, 0.5, 0.44), S(0.7, 0.5, 0.4)]] },
  { id: "text-left", label: "Text on the left", spots: [[S(0.7, 0.52, 0.86)], [S(0.6, 0.52, 0.78), S(0.82, 0.55, 0.7)], [S(0.55, 0.54, 0.6), S(0.72, 0.5, 0.66), S(0.88, 0.54, 0.6)]] },
  { id: "text-right", label: "Text on the right", spots: [[S(0.3, 0.52, 0.86)], [S(0.4, 0.52, 0.78), S(0.18, 0.55, 0.7)], [S(0.45, 0.54, 0.6), S(0.28, 0.5, 0.66), S(0.12, 0.54, 0.6)]] },
  { id: "text-above", label: "Text above", spots: [[S(0.5, 0.66, 0.66)], [S(0.38, 0.67, 0.6), S(0.62, 0.67, 0.6)], [S(0.28, 0.69, 0.5), S(0.5, 0.67, 0.56), S(0.72, 0.69, 0.5)]] },
  { id: "text-below", label: "Text below", spots: [[S(0.5, 0.34, 0.66)], [S(0.38, 0.33, 0.6), S(0.62, 0.33, 0.6)], [S(0.28, 0.31, 0.5), S(0.5, 0.33, 0.56), S(0.72, 0.31, 0.5)]] },
  { id: "bleed", label: "Rising from below", spots: [[S(0.5, 0.84, 1.3)], [S(0.34, 0.86, 1.1), S(0.66, 0.86, 1.1)], [S(0.24, 0.88, 0.9), S(0.5, 0.82, 1.05), S(0.76, 0.88, 0.9)]] },
  { id: "bleed-top", label: "Hanging from above", spots: [[S(0.5, 0.16, 1.3)], [S(0.34, 0.14, 1.1), S(0.66, 0.14, 1.1)], [S(0.24, 0.12, 0.9), S(0.5, 0.18, 1.05), S(0.76, 0.12, 0.9)]] },
  { id: "overlap", label: "Overlap", min: 2, spots: [[S(0.43, 0.47, 0.8), S(0.58, 0.55, 0.8)], [S(0.36, 0.44, 0.72), S(0.5, 0.5, 0.76), S(0.64, 0.56, 0.72)]] },
  { id: "arc", label: "Arc", min: 3, spots: [[S(0.24, 0.6, 0.62), S(0.5, 0.44, 0.76), S(0.76, 0.6, 0.62)]] },
  { id: "cascade", label: "Cascade", min: 2, spots: [[S(0.36, 0.42, 0.74), S(0.64, 0.6, 0.74)], [S(0.26, 0.36, 0.62), S(0.5, 0.5, 0.62), S(0.74, 0.64, 0.62)]] },
];

export function applyLayout(items: Item[], layout: Layout): Item[] {
  const visible = items.filter((i) => !i.hidden);
  const set = layout.spots.find((s) => s.length === visible.length) ?? layout.spots[layout.spots.length - 1]!;
  let n = 0;
  return items.map((it) => {
    if (it.hidden) return it;
    const spot = set[n % set.length]!;
    n++;
    // a laptop or watch keeps its own proportion of the frame
    const k = defaultSize(it.device) / 0.78;
    return { ...it, ...spot, size: spot.size * Math.min(1.25, k) };
  });
}
