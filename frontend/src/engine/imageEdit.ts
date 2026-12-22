import { developIsNeutral, developPixels, NO_DEVELOP, type Develop } from "./develop";
import { defaultLook, paintShader, shaderDef, type ShaderLook } from "./shaderBackdrops";
import { fontFor, type FontId } from "./fonts";

// one pipeline for the live preview on the page and the full size export in a worker, so what you see is what you save

/** a rectangle in fractions of the straightened image, so it holds at any preview size */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type RegionMode = "blur" | "pixelate" | "fill";

export interface Region extends Rect {
  id: string;
  mode: RegionMode;
}

export interface Adjust {
  exposure: number;
  brightness: number;
  contrast: number;
  highlights: number;
  shadows: number;
  saturation: number;
  vibrance: number;
  warmth: number;
  tint: number;
  sharpen: number;
  vignette: number;
  blur: number;
  /** local contrast in the mid-tones, like a big, soft unsharp mask */
  clarity: number;
  /** cuts atmospheric haze, or adds it when negative */
  dehaze: number;
  /** film grain */
  grain: number;
}

export const NO_ADJUST: Adjust = {
  exposure: 0,
  brightness: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  saturation: 0,
  vibrance: 0,
  warmth: 0,
  tint: 0,
  sharpen: 0,
  vignette: 0,
  blur: 0,
  clarity: 0,
  dehaze: 0,
  grain: 0,
};

export type FilterId = "none" | "vivid" | "warm" | "cool" | "matte" | "fade" | "mono" | "noir" | "sepia" | "vintage" | "chrome" | "dramatic";

interface FilterDef {
  label: string;
  adjust: Partial<Adjust>;
  /** colour conversion applied before the sliders */
  tone?: "gray" | "sepia";
  /** blacks lifted to this level, for washed-out looks */
  lift?: number;
}

export const FILTERS: Record<FilterId, FilterDef> = {
  none: { label: "Original", adjust: {} },
  vivid: { label: "Vivid", adjust: { contrast: 14, saturation: 28, vibrance: 20 } },
  warm: { label: "Warm", adjust: { warmth: 30, saturation: 6, highlights: -6 } },
  cool: { label: "Cool", adjust: { warmth: -28, tint: -4, contrast: 6 } },
  matte: { label: "Matte", adjust: { contrast: -14, saturation: -12, shadows: 14 }, lift: 28 },
  fade: { label: "Fade", adjust: { contrast: -22, saturation: -30, brightness: 6 }, lift: 40 },
  chrome: { label: "Chrome", adjust: { contrast: 22, saturation: 12, highlights: -14, shadows: 10 } },
  dramatic: { label: "Dramatic", adjust: { contrast: 34, highlights: -24, shadows: -10, saturation: -8, vignette: 35 } },
  mono: { label: "Mono", adjust: { contrast: 4 }, tone: "gray" },
  noir: { label: "Noir", adjust: { contrast: 38, shadows: -12, highlights: 8, vignette: 20 }, tone: "gray" },
  sepia: { label: "Sepia", adjust: { contrast: 6 }, tone: "sepia" },
  vintage: { label: "Vintage", adjust: { contrast: -8, warmth: 18, vignette: 40, saturation: -18 }, tone: "sepia", lift: 22 },
};

export type ResizeMode = "none" | "percent" | "fit" | "cover" | "pad" | "stretch";

export interface Resize {
  mode: ResizeMode;
  width: number;
  height: number;
  percent: number;
  /** a hex colour, or "blur" for an enlarged, blurred copy of the picture */
  pad: string;
  /** fit never enlarges unless this is on */
  upscale: boolean;
}

export type Anchor = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";

export interface Watermark {
  enabled: boolean;
  kind: "text" | "image";
  text: string;
  color: string;
  font: "sans" | "serif" | "mono" | "bold";
  /** 1 to 100, relative to the picture, so a batch of mixed sizes gets the same look */
  scale: number;
  opacity: number;
  angle: number;
  anchor: Anchor;
  tile: boolean;
  shadow: boolean;
}

/** A line of text placed on the picture; position and size are fractions of the cropped frame. */
export interface TextLayer {
  id: string;
  text: string;
  /** the centre of the block */
  x: number;
  y: number;
  /** line height as a fraction of the frame's height */
  size: number;
  font: FontId;
  weight: 400 | 700;
  italic: boolean;
  color: string;
  align: "left" | "center" | "right";
  rotate: number;
  opacity: number;
  /** a filled box behind the text, or none */
  box: string | null;
  shadow: boolean;
  outline: string | null;
}

export type StrokeKind = "pen" | "marker" | "line" | "arrow" | "rect" | "ellipse";

/** A mark drawn on the picture, in fractions of the cropped frame. */
export interface Stroke {
  id: string;
  kind: StrokeKind;
  points: [number, number][];
  color: string;
  /** line width as a fraction of the frame's shorter side */
  width: number;
  fill: boolean;
}

export type BlendMode =
  | "normal"
  | "multiply"
  | "screen"
  | "overlay"
  | "soft-light"
  | "hard-light"
  | "darken"
  | "lighten"
  | "color-dodge"
  | "color-burn"
  | "difference"
  | "exclusion"
  | "hue"
  | "saturation"
  | "color"
  | "luminosity";

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: "normal", label: "Normal" },
  { id: "multiply", label: "Multiply" },
  { id: "screen", label: "Screen" },
  { id: "overlay", label: "Overlay" },
  { id: "soft-light", label: "Soft light" },
  { id: "hard-light", label: "Hard light" },
  { id: "darken", label: "Darken" },
  { id: "lighten", label: "Lighten" },
  { id: "color-dodge", label: "Colour dodge" },
  { id: "color-burn", label: "Colour burn" },
  { id: "difference", label: "Difference" },
  { id: "exclusion", label: "Exclusion" },
  { id: "hue", label: "Hue" },
  { id: "saturation", label: "Saturation" },
  { id: "color", label: "Colour" },
  { id: "luminosity", label: "Luminosity" },
];

/** One brush stroke on a layer mask; points are fractions of the layer's own box. */
export interface MaskStroke {
  mode: "hide" | "reveal";
  points: [number, number][];
  /** diameter as a fraction of the layer's shorter side */
  size: number;
  hardness: number;
}

/**
 * A mask on a layer: where it is hidden and where it shows, without touching the layer's own pixels.
 * Painted strokes, a gradient fade and an invert switch combine, so the layer can be blended into the photo.
 */
export interface LayerMask {
  on: boolean;
  /** hidden everywhere until you reveal parts of it, or visible until you hide parts */
  base: "show" | "hide";
  strokes: MaskStroke[];
  /** a fade across the layer: opacity runs from one percentage to another along an angle */
  fade: { angle: number; from: number; to: number } | null;
  invert: boolean;
}

export const NO_MASK: LayerMask = { on: true, base: "show", strokes: [], fade: null, invert: false };

export type ShapeKind = "rect" | "ellipse" | "triangle" | "star" | "heart";

/**
 * A piece of the composition above the photo: another picture, a shape or a gradient.
 * Position and size are fractions of the cropped frame, so a layer lands in the same place at any size.
 */
export interface Layer {
  id: string;
  name: string;
  kind: "image" | "shape" | "gradient";
  visible: boolean;
  /** the picture of an image layer, by the key it has in the studio's asset list */
  asset: string | null;
  /** the centre */
  x: number;
  y: number;
  /** width as a fraction of the frame's width */
  w: number;
  /** height over width, in pixels */
  ratio: number;
  rotate: number;
  flipH: boolean;
  opacity: number;
  blend: BlendMode;
  shape: ShapeKind;
  color: string;
  /** the second colour of a gradient */
  color2: string;
  /** degrees, for the gradient */
  angle: number;
  /** corner rounding of a rectangle, 0 to 50 percent of its shorter side */
  radius: number;
  /** soft edges, 0 to 100 */
  feather: number;
  shadow: boolean;
  /** shadow look; the defaults are the quiet shadow a plain switch gives */
  shadowBlur?: number;
  shadowDistance?: number;
  shadowAngle?: number;
  shadowOpacity?: number;
  mask?: LayerMask;
  /** a soft light around the layer, or none */
  glow?: string | null;
  glowSize?: number;
  /** the layer's visible shape painted in one flat colour, or none */
  tint?: string | null;
  /** an outline, or none */
  stroke: string | null;
  strokeWidth: number;
}

export type RetouchKind = "erase" | "heal" | "clone" | "blur" | "dodge" | "burn" | "smudge" | "sharpen" | "saturate" | "desaturate" | "push" | "bloat" | "pucker";

/** A brush stroke that repairs or touches up the photo itself, in fractions of the straightened picture. */
export interface Retouch {
  id: string;
  kind: RetouchKind;
  points: [number, number][];
  /** brush diameter as a fraction of the picture's shorter side */
  size: number;
  /** 0 soft edge to 100 hard edge */
  hardness: number;
  strength: number;
  /** where clone takes its pixels from, relative to the brush, as fractions of the picture */
  dx: number;
  dy: number;
  /** for the AI eraser: the filled-in pixels, an asset key, and where they go as x, y, w, h fractions of the picture */
  patch?: string;
  box?: [number, number, number, number];
}

export type SelectAction = "delete" | "fill" | "blur" | "mono" | "lighten" | "darken" | "saturate";

/**
 * A magic wand pick: the area of similar colour around a point, with an edit applied to just that area.
 * It stores the pick, not the pixels, so it stays tiny and is found again at any size.
 */
export interface Selection {
  id: string;
  /** where the picture was clicked, in fractions of the straightened picture */
  seed: [number, number];
  /** 1 to 100, how far from the clicked colour still counts */
  tolerance: number;
  /** only the connected area, or every pixel of that colour */
  contiguous: boolean;
  /** pixels the area is grown (positive) or shrunk (negative), as a percentage of 1 percent of the shorter side */
  grow: number;
  feather: number;
  invert: boolean;
  action: SelectAction;
  color: string;
  amount: number;
}

export interface Frame {
  /** border width as a percentage of the picture's shorter side */
  padding: number;
  /** a hex colour, "transparent", "blur" for a soft copy of the picture, or "s:<id>" for a generated pattern */
  color: string;
  /** corner rounding as a percentage of half the shorter side */
  radius: number;
  shadow: boolean;
  /** colours and size of the pattern, when the fill is one */
  shader?: ShaderLook;
  /** the moment of the pattern's motion that is kept, in seconds, which picks one of its shapes */
  moment?: number;
}

export interface Background {
  mode: "keep" | "transparent" | "color" | "blur";
  color: string;
}

export interface ImageEdit {
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** -45 to 45 degrees, on top of the quarter turns */
  straighten: number;
  crop: Rect | null;
  regions: Region[];
  retouch: Retouch[];
  selects: Selection[];
  /** 1 to 100, for every blurred and pixelated region */
  regionStrength: number;
  resize: Resize;
  adjust: Adjust;
  develop: Develop;
  filter: FilterId;
  /** 0 to 100, how much of the filter's look is applied */
  filterStrength: number;
  watermark: Watermark;
  texts: TextLayer[];
  strokes: Stroke[];
  layers: Layer[];
  frame: Frame;
  background: Background;
}

export const DEFAULT_EDIT: ImageEdit = {
  rotate: 0,
  flipH: false,
  flipV: false,
  straighten: 0,
  crop: null,
  regions: [],
  retouch: [],
  selects: [],
  regionStrength: 60,
  resize: { mode: "none", width: 1080, height: 1080, percent: 50, pad: "blur", upscale: false },
  adjust: NO_ADJUST,
  develop: NO_DEVELOP,
  filter: "none",
  filterStrength: 100,
  texts: [],
  strokes: [],
  layers: [],
  frame: { padding: 0, color: "#ffffff", radius: 0, shadow: false },
  background: { mode: "keep", color: "#ffffff" },
  watermark: {
    enabled: false,
    kind: "text",
    text: "© Your name",
    color: "#ffffff",
    font: "sans",
    scale: 22,
    opacity: 70,
    angle: 0,
    anchor: "br",
    tile: false,
    shadow: true,
  },
};

type Canvas = OffscreenCanvas;
type Ctx = OffscreenCanvasRenderingContext2D;

function canvas(w: number, h: number): Canvas {
  return new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}

function ctx2d(c: Canvas): Ctx {
  const x = c.getContext("2d", { willReadFrequently: false }) as Ctx;
  x.imageSmoothingEnabled = true;
  x.imageSmoothingQuality = "high";
  return x;
}

const rad = (d: number) => (d * Math.PI) / 180;

/** The size of the picture after quarter turns, before any crop. */
export function orientedSize(w: number, h: number, e: Pick<ImageEdit, "rotate">): [number, number] {
  return e.rotate === 90 || e.rotate === 270 ? [h, w] : [w, h];
}

/** How much a straightened picture is enlarged so no empty corners show. */
function straightenScale(w: number, h: number, deg: number): number {
  const t = Math.abs(rad(deg));
  const c = Math.cos(t);
  const s = Math.sin(t);
  return Math.max((w * c + h * s) / w, (w * s + h * c) / h);
}

/** Quarter turns, flips and straightening, in one draw. */
export function orient(src: CanvasImageSource, sw: number, sh: number, e: ImageEdit): Canvas {
  const [w, h] = orientedSize(sw, sh, e);
  const out = canvas(w, h);
  const x = ctx2d(out);
  x.translate(w / 2, h / 2);
  if (e.straighten) {
    x.rotate(rad(e.straighten));
    const k = straightenScale(w, h, e.straighten);
    x.scale(k, k);
  }
  // called before the turn, so the flip happens on screen: horizontal stays horizontal whatever the rotation
  x.scale(e.flipH ? -1 : 1, e.flipV ? -1 : 1);
  x.rotate(rad(e.rotate));
  x.drawImage(src, -sw / 2, -sh / 2, sw, sh);
  // later steps draw on this same canvas and expect plain pixel coordinates
  x.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

/** Three box blurs approximate a gaussian; done on a small copy, it costs almost nothing. */
function boxBlur(data: Uint8ClampedArray, w: number, h: number, r: number) {
  if (r < 1) return;
  const tmp = new Uint8ClampedArray(data.length);
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      for (let c = 0; c < 4; c++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) acc += data[(y * w + Math.min(w - 1, Math.max(0, i))) * 4 + c]!;
        for (let xx = 0; xx < w; xx++) {
          tmp[(y * w + xx) * 4 + c] = acc / (2 * r + 1);
          const add = Math.min(w - 1, xx + r + 1);
          const sub = Math.max(0, xx - r);
          acc += data[(y * w + add) * 4 + c]! - data[(y * w + sub) * 4 + c]!;
        }
      }
    }
    for (let xx = 0; xx < w; xx++) {
      for (let c = 0; c < 4; c++) {
        let acc = 0;
        for (let i = -r; i <= r; i++) acc += tmp[(Math.min(h - 1, Math.max(0, i)) * w + xx) * 4 + c]!;
        for (let y = 0; y < h; y++) {
          data[(y * w + xx) * 4 + c] = acc / (2 * r + 1);
          const add = Math.min(h - 1, y + r + 1);
          const sub = Math.max(0, y - r);
          acc += tmp[(add * w + xx) * 4 + c]! - tmp[(sub * w + xx) * 4 + c]!;
        }
      }
    }
  }
}

/** A blurred copy of an area: shrunk until the blur radius is a few pixels, blurred there, then scaled back up. */
function blurredCopy(src: Canvas, sx: number, sy: number, sw: number, sh: number, radius: number): Canvas {
  const k = Math.max(1, radius / 3);
  const small = canvas(Math.max(2, sw / k), Math.max(2, sh / k));
  const sx2 = ctx2d(small);
  sx2.drawImage(src, sx, sy, sw, sh, 0, 0, small.width, small.height);
  const img = sx2.getImageData(0, 0, small.width, small.height);
  boxBlur(img.data, small.width, small.height, 3);
  sx2.putImageData(img, 0, 0);
  const out = canvas(sw, sh);
  ctx2d(out).drawImage(small, 0, 0, out.width, out.height);
  return out;
}

/** Replaces the pixels under each region, so the saved file holds nothing of what was there. */
export function applyRegions(c: Canvas, regions: Region[], strength: number) {
  if (!regions.length) return;
  const x = ctx2d(c);
  const side = Math.min(c.width, c.height);
  for (const r of regions) {
    const rx = Math.round(r.x * c.width);
    const ry = Math.round(r.y * c.height);
    const rw = Math.max(1, Math.round(r.w * c.width));
    const rh = Math.max(1, Math.round(r.h * c.height));
    if (r.mode === "fill") {
      x.fillStyle = "#000";
      x.fillRect(rx, ry, rw, rh);
    } else if (r.mode === "pixelate") {
      const block = Math.max(3, Math.round(side * (0.008 + (strength / 100) * 0.045)));
      const small = canvas(Math.ceil(rw / block), Math.ceil(rh / block));
      ctx2d(small).drawImage(c, rx, ry, rw, rh, 0, 0, small.width, small.height);
      x.save();
      x.imageSmoothingEnabled = false;
      x.drawImage(small, 0, 0, small.width, small.height, rx, ry, small.width * block, small.height * block);
      x.restore();
    } else {
      const radius = Math.max(4, side * (0.012 + (strength / 100) * 0.05));
      // blurred twice from a copy, so nothing of the sharp original can leak back in at the edges
      const once = blurredCopy(c, rx, ry, rw, rh, radius);
      const twice = blurredCopy(once, 0, 0, rw, rh, radius);
      x.drawImage(twice, rx, ry);
    }
  }
}

export function cropTo(c: Canvas, r: Rect | null): Canvas {
  if (!r) return c;
  const sx = Math.round(r.x * c.width);
  const sy = Math.round(r.y * c.height);
  const sw = Math.max(1, Math.round(r.w * c.width));
  const sh = Math.max(1, Math.round(r.h * c.height));
  if (sx === 0 && sy === 0 && sw === c.width && sh === c.height) return c;
  const out = canvas(sw, sh);
  ctx2d(out).drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
  return out;
}

/** Size after crop and resize, in pixels of the full image. */
export function outputSize(cw: number, ch: number, rs: Resize): [number, number] {
  const ratio = cw / ch;
  const W = Math.max(1, Math.round(rs.width || 0));
  const H = Math.max(1, Math.round(rs.height || 0));
  switch (rs.mode) {
    case "percent": {
      const k = Math.max(1, rs.percent) / 100;
      return [Math.max(1, Math.round(cw * k)), Math.max(1, Math.round(ch * k))];
    }
    case "fit": {
      const bw = rs.width ? W : Infinity;
      const bh = rs.height ? H : Infinity;
      let k = Math.min(bw / cw, bh / ch);
      if (!Number.isFinite(k)) return [cw, ch];
      if (!rs.upscale) k = Math.min(1, k);
      return [Math.max(1, Math.round(cw * k)), Math.max(1, Math.round(cw * k / ratio))];
    }
    case "cover":
    case "pad":
    case "stretch":
      return [W, H];
    default:
      return [cw, ch];
  }
}

/** Halving steps before the last draw keep downscales sharp without moiré. */
function scaleTo(src: Canvas, w: number, h: number): Canvas {
  let cur = src;
  while (cur.width / 2 >= w && cur.height / 2 >= h) {
    const half = canvas(cur.width / 2, cur.height / 2);
    ctx2d(half).drawImage(cur, 0, 0, half.width, half.height);
    cur = half;
  }
  if (cur.width === Math.round(w) && cur.height === Math.round(h)) return cur;
  const out = canvas(w, h);
  ctx2d(out).drawImage(cur, 0, 0, out.width, out.height);
  return out;
}

/** Resize as the export would, with every target size multiplied by scale for a smaller preview. */
export function resizeTo(c: Canvas, rs: Resize, fullW: number, fullH: number, scale: number): Canvas {
  if (rs.mode === "none") return c;
  const [tw, th] = outputSize(fullW, fullH, rs).map((v) => Math.max(1, v * scale)) as [number, number];
  if (rs.mode === "percent" || rs.mode === "fit" || rs.mode === "stretch") return scaleTo(c, tw, th);
  if (rs.mode === "cover") {
    const k = Math.max(tw / c.width, th / c.height);
    const sw = tw / k;
    const sh = th / k;
    const cut = canvas(sw, sh);
    ctx2d(cut).drawImage(c, (c.width - sw) / 2, (c.height - sh) / 2, sw, sh, 0, 0, cut.width, cut.height);
    return scaleTo(cut, tw, th);
  }
  // pad: the picture fits inside, the rest is a colour or a soft, enlarged copy of itself
  const k = Math.min(tw / c.width, th / c.height);
  const iw = c.width * k;
  const ih = c.height * k;
  const out = canvas(tw, th);
  const x = ctx2d(out);
  if (rs.pad === "blur") {
    const kc = Math.max(tw / c.width, th / c.height);
    const bw = tw / kc;
    const bh = th / kc;
    const bg = blurredCopy(c, (c.width - bw) / 2, (c.height - bh) / 2, bw, bh, Math.max(bw, bh) / 14);
    x.drawImage(bg, 0, 0, tw, th);
    x.fillStyle = "rgb(0 0 0 / 0.12)";
    x.fillRect(0, 0, tw, th);
  } else {
    x.fillStyle = rs.pad;
    x.fillRect(0, 0, tw, th);
  }
  const fit = scaleTo(c, iw, ih);
  x.drawImage(fit, Math.round((tw - fit.width) / 2), Math.round((th - fit.height) / 2));
  return out;
}

export function isNeutral(a: Adjust, f: FilterId): boolean {
  return f === "none" && (Object.keys(a) as (keyof Adjust)[]).every((k) => !a[k]);
}

/** Sliders plus the filter's own offsets at the chosen strength, clamped to the slider range. */
function combined(a: Adjust, f: FilterId, k: number): Adjust {
  const base = FILTERS[f].adjust;
  const out = { ...a };
  for (const key of Object.keys(base) as (keyof Adjust)[]) out[key] = Math.max(-100, Math.min(100, a[key] + (base[key] ?? 0) * k));
  return out;
}

/** Colour and tone in one pass over the pixels; sharpening and blur are separate passes. */
export function adjustPixels(img: ImageData, user: Adjust, f: FilterId, strength = 100) {
  const k = Math.max(0, Math.min(1, strength / 100));
  const a = combined(user, f, k);
  const def = FILTERS[f];
  const d = img.data;
  const { width: w, height: h } = img;

  // tone curve shared by the three channels: exposure, brightness, contrast, lifted blacks
  const lut = new Uint8ClampedArray(256);
  const expo = Math.pow(2, (a.exposure / 100) * 1.6);
  const cc = (a.contrast / 100) * 1.1;
  const contrast = cc >= 0 ? 1 + cc * 1.6 : 1 + cc * 0.85;
  const lift = (def.lift ?? 0) * k;
  for (let v = 0; v < 256; v++) {
    let x = v / 255;
    x = x * expo;
    x = x + (a.brightness / 100) * 0.35 * (1 - Math.abs(2 * x - 1) * 0.3);
    // highlights and shadows pull only their own end of the range
    const hl = Math.max(0, x - 0.5) * 2;
    const sh = Math.max(0, 0.5 - x) * 2;
    x += (a.highlights / 100) * 0.28 * hl * hl;
    x += (a.shadows / 100) * 0.28 * sh * sh;
    x = (x - 0.5) * contrast + 0.5;
    x = lift / 255 + x * (1 - lift / 255);
    lut[v] = Math.round(Math.max(0, Math.min(1, x)) * 255);
  }

  const sat = 1 + a.saturation / 100;
  const vib = a.vibrance / 100;
  const warm = (a.warmth / 100) * 28;
  const tint = (a.tint / 100) * 22;
  const vig = a.vignette / 100;
  const cx = w / 2;
  const cy = h / 2;
  const maxR = Math.hypot(cx, cy);
  const tone = def.tone;

  for (let y = 0; y < h; y++) {
    for (let xx = 0; xx < w; xx++) {
      const i = (y * w + xx) * 4;
      let r = d[i]!;
      let g = d[i + 1]!;
      let b = d[i + 2]!;
      if (tone === "gray") {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r += (l - r) * k;
        g += (l - g) * k;
        b += (l - b) * k;
      } else if (tone === "sepia") {
        const nr = 0.393 * r + 0.769 * g + 0.189 * b;
        const ng = 0.349 * r + 0.686 * g + 0.168 * b;
        const nb = 0.272 * r + 0.534 * g + 0.131 * b;
        r += (nr - r) * k;
        g += (ng - g) * k;
        b += (nb - b) * k;
      }
      r = lut[Math.min(255, Math.max(0, r | 0))]!;
      g = lut[Math.min(255, Math.max(0, g | 0))]!;
      b = lut[Math.min(255, Math.max(0, b | 0))]!;
      if (sat !== 1 || vib) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const curSat = mx ? (mx - mn) / mx : 0;
        // vibrance favours dull colours, so skin and already vivid colours stay natural
        const k = sat + vib * (1 - curSat) * 1.2;
        r = l + (r - l) * k;
        g = l + (g - l) * k;
        b = l + (b - l) * k;
      }
      if (warm) {
        r += warm;
        b -= warm;
      }
      if (tint) g -= tint;
      if (vig) {
        const dist = Math.hypot(xx - cx, y - cy) / maxR;
        const fall = 1 - vig * Math.pow(Math.max(0, dist - 0.35) / 0.65, 2) * 0.85;
        r *= fall;
        g *= fall;
        b *= fall;
      }
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  }
}

/** An unsharp mask with a 3x3 kernel; strong enough for web sizes, gentle on noise. */
function sharpenPixels(img: ImageData, amount: number) {
  const k = (amount / 100) * 1.2;
  if (k <= 0) return;
  const { width: w, height: h, data } = img;
  const src = new Uint8ClampedArray(data);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const v = src[i + c]!;
        const blur = (src[i - 4 + c]! + src[i + 4 + c]! + src[i - w * 4 + c]! + src[i + w * 4 + c]!) / 4;
        data[i + c] = v + (v - blur) * k;
      }
    }
  }
}

/** Local contrast: each pixel is pushed away from a very soft copy of itself, most in the mid-tones. */
function clarityPixels(img: ImageData, soft: ImageData, amount: number) {
  const k = amount / 100;
  const d = img.data;
  const b = soft.data;
  for (let i = 0; i < d.length; i += 4) {
    const l = (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
    // shadows and highlights are left alone, so the effect doesn't crush or blow them
    const wt = 1 - Math.pow(Math.abs(2 * l - 1), 2);
    const f = k * wt * 1.4;
    d[i] = d[i]! + (d[i]! - b[i]!) * f;
    d[i + 1] = d[i + 1]! + (d[i + 1]! - b[i + 1]!) * f;
    d[i + 2] = d[i + 2]! + (d[i + 2]! - b[i + 2]!) * f;
  }
}

/** Removes the milky veil of haze by treating the darkest channel as a measure of how much light was scattered in. */
function dehazePixels(img: ImageData, amount: number) {
  const k = amount / 100;
  const air = 235;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    if (k > 0) {
      const dark = Math.min(r, g, b) / air;
      const t = Math.max(0.35, 1 - k * 0.75 * Math.min(1, dark));
      d[i] = (r - air * (1 - t)) / t;
      d[i + 1] = (g - air * (1 - t)) / t;
      d[i + 2] = (b - air * (1 - t)) / t;
    } else {
      const a = -k * 0.45;
      d[i] = r + (air - r) * a;
      d[i + 1] = g + (air - g) * a;
      d[i + 2] = b + (air - b) * a;
    }
  }
}

/** Film grain: noise that is the same for the same spot, strongest in the mid-tones. */
function grainPixels(img: ImageData, amount: number) {
  const { width: w, height: h, data: d } = img;
  const cell = Math.max(1, Math.round(Math.min(w, h) / 900));
  const k = (amount / 100) * 46;
  for (let y = 0; y < h; y++) {
    const cy = Math.floor(y / cell);
    for (let x = 0; x < w; x++) {
      const cx = Math.floor(x / cell);
      let n = (Math.imul(cx, 374761393) + Math.imul(cy, 668265263)) | 0;
      n = Math.imul(n ^ (n >>> 13), 1274126177);
      n = n ^ (n >>> 16);
      const noise = ((n & 0xffff) / 0xffff) * 2 - 1;
      const i = (y * w + x) * 4;
      const l = (0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) / 255;
      const v = noise * k * (0.35 + 0.65 * (1 - Math.abs(2 * l - 1)));
      d[i] = d[i]! + v;
      d[i + 1] = d[i + 1]! + v;
      d[i + 2] = d[i + 2]! + v;
    }
  }
}

export function applyAdjust(c: Canvas, a: Adjust, f: FilterId, strength = 100, dev: Develop = NO_DEVELOP): Canvas {
  if (a.blur > 0) {
    const r = Math.min(c.width, c.height) * (a.blur / 100) * 0.03;
    if (r >= 1) ctx2d(c).drawImage(blurredCopy(c, 0, 0, c.width, c.height, r), 0, 0);
  }
  const basic = { ...a, blur: 0, sharpen: 0, clarity: 0, dehaze: 0, grain: 0 };
  const touched = !isNeutral(basic, strength > 0 ? f : "none");
  const developed = !developIsNeutral(dev);
  if (!touched && !developed && !a.sharpen && !a.clarity && !a.dehaze && !a.grain) return c;
  const x = ctx2d(c);
  const img = x.getImageData(0, 0, c.width, c.height);
  if (touched) adjustPixels(img, a, f, strength);
  if (developed) developPixels(img, dev);
  if (a.dehaze) dehazePixels(img, a.dehaze);
  if (a.clarity) {
    const r = Math.max(2, Math.min(c.width, c.height) * 0.014);
    // the soft copy must come from the colours so far, not the untouched pixels
    x.putImageData(img, 0, 0);
    const base = ctx2d(blurredCopy(c, 0, 0, c.width, c.height, r)).getImageData(0, 0, c.width, c.height);
    clarityPixels(img, base, a.clarity);
  }
  if (a.sharpen) sharpenPixels(img, a.sharpen);
  if (a.grain) grainPixels(img, a.grain);
  x.putImageData(img, 0, 0);
  return c;
}

const FONT: Record<Watermark["font"], string> = {
  // system faces only: the export runs in a worker, which can't see the page's web fonts
  sans: `500 {px}px system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`,
  bold: `800 {px}px system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`,
  serif: `500 {px}px Georgia, "Times New Roman", Times, serif`,
  mono: `500 {px}px ui-monospace, Menlo, Consolas, "Courier New", monospace`,
};

function starPath(p: Path2D, cx: number, cy: number, rx: number, ry: number) {
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const k = i % 2 ? 0.42 : 1;
    const px = cx + Math.cos(a) * rx * k;
    const py = cy + Math.sin(a) * ry * k;
    if (i) p.lineTo(px, py);
    else p.moveTo(px, py);
  }
  p.closePath();
}

function shapePath(kind: ShapeKind, w: number, h: number, radius: number): Path2D {
  const p = new Path2D();
  switch (kind) {
    case "ellipse":
      p.ellipse(w / 2, h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
      break;
    case "triangle":
      p.moveTo(w / 2, 0);
      p.lineTo(w, h);
      p.lineTo(0, h);
      p.closePath();
      break;
    case "star":
      starPath(p, w / 2, h / 2, w / 2, h / 2);
      break;
    case "heart": {
      p.moveTo(w / 2, h);
      p.bezierCurveTo(-w * 0.15, h * 0.6, w * 0.1, -h * 0.1, w / 2, h * 0.3);
      p.bezierCurveTo(w * 0.9, -h * 0.1, w * 1.15, h * 0.6, w / 2, h);
      p.closePath();
      break;
    }
    default: {
      const r = (Math.min(w, h) * radius) / 100;
      p.roundRect(0, 0, w, h, r);
    }
  }
  return p;
}

/** Draws the layer's own pixels, unrotated, on a canvas of its size. */
function layerBitmap(l: Layer, w: number, h: number, assets: Record<string, CanvasImageSource>): Canvas | null {
  const c = canvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const x = ctx2d(c);
  if (l.kind === "image") {
    const a = l.asset ? assets[l.asset] : null;
    if (!a) return null;
    x.save();
    if (l.flipH) {
      x.translate(c.width, 0);
      x.scale(-1, 1);
    }
    x.drawImage(a, 0, 0, c.width, c.height);
    x.restore();
    return c;
  }
  if (l.kind === "gradient") {
    const a = rad(l.angle);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const half = (Math.abs(dx) * c.width + Math.abs(dy) * c.height) / 2;
    const g = x.createLinearGradient(c.width / 2 - dx * half, c.height / 2 - dy * half, c.width / 2 + dx * half, c.height / 2 + dy * half);
    g.addColorStop(0, l.color);
    g.addColorStop(1, l.color2);
    x.fillStyle = g;
    x.fill(shapePath(l.shape === "ellipse" ? "ellipse" : "rect", c.width, c.height, l.radius));
    return c;
  }
  const path = shapePath(l.shape, c.width, c.height, l.radius);
  x.fillStyle = l.color;
  if (l.color !== "transparent") x.fill(path);
  if (l.stroke) {
    x.lineWidth = Math.max(1, (l.strokeWidth / 100) * Math.min(c.width, c.height));
    x.strokeStyle = l.stroke;
    x.lineJoin = "round";
    x.stroke(path);
  }
  return c;
}

/** The layer's pixels with its mask cut into them; the mask is laid out on the layer's box, which sits pad pixels in. */
function maskedBitmap(bm: Canvas, m: LayerMask, pad: number, w: number, h: number): Canvas {
  const mk = canvas(bm.width, bm.height);
  const x = ctx2d(mk);
  x.fillStyle = "#000";
  if (m.base === "show") x.fillRect(0, 0, mk.width, mk.height);
  if (m.fade && m.base === "show") {
    const a = rad(m.fade.angle);
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const half = (Math.abs(dx) * w + Math.abs(dy) * h) / 2;
    const cx = pad + w / 2;
    const cy = pad + h / 2;
    const g = x.createLinearGradient(cx - dx * half, cy - dy * half, cx + dx * half, cy + dy * half);
    g.addColorStop(0, `rgb(0 0 0 / ${m.fade.from / 100})`);
    g.addColorStop(1, `rgb(0 0 0 / ${m.fade.to / 100})`);
    x.globalCompositeOperation = "destination-in";
    x.fillStyle = g;
    x.fillRect(0, 0, mk.width, mk.height);
    x.globalCompositeOperation = "source-over";
  }
  const side = Math.min(w, h);
  for (const st of m.strokes) {
    if (!st.points.length) continue;
    const r = Math.max(0.5, (st.size * side) / 2);
    const inner = Math.min(0.98, st.hardness / 100);
    x.globalCompositeOperation = st.mode === "reveal" ? "source-over" : "destination-out";
    const dab = (u: number, v: number) => {
      const px = pad + u * w;
      const py = pad + v * h;
      const g = x.createRadialGradient(px, py, r * inner, px, py, r);
      g.addColorStop(0, "rgb(0 0 0 / 1)");
      g.addColorStop(1, "rgb(0 0 0 / 0)");
      x.fillStyle = g;
      x.fillRect(px - r, py - r, r * 2, r * 2);
    };
    const step = Math.max(1, r * 0.25);
    let prev = st.points[0]!;
    dab(prev[0], prev[1]);
    for (let i = 1; i < st.points.length; i++) {
      const cur = st.points[i]!;
      const n = Math.max(1, Math.min(200, Math.ceil(Math.hypot((cur[0] - prev[0]) * w, (cur[1] - prev[1]) * h) / step)));
      for (let k = 1; k <= n; k++) dab(prev[0] + ((cur[0] - prev[0]) * k) / n, prev[1] + ((cur[1] - prev[1]) * k) / n);
      prev = cur;
    }
  }
  x.globalCompositeOperation = "source-over";
  if (m.invert) {
    const flip = canvas(mk.width, mk.height);
    const fx = ctx2d(flip);
    fx.fillStyle = "#000";
    fx.fillRect(0, 0, flip.width, flip.height);
    fx.globalCompositeOperation = "destination-out";
    fx.drawImage(mk, 0, 0);
    mk.getContext("2d")!.clearRect(0, 0, mk.width, mk.height);
    x.drawImage(flip, 0, 0);
  }
  const out = canvas(bm.width, bm.height);
  const ox = ctx2d(out);
  ox.drawImage(bm, 0, 0);
  ox.globalCompositeOperation = "destination-in";
  ox.drawImage(mk, 0, 0);
  return out;
}

/** Composites the layers over the picture, bottom of the list first, each with its own blend mode and opacity. */
export function applyLayers(c: Canvas, layers: Layer[], assets: Record<string, CanvasImageSource>) {
  if (!layers.length) return;
  const x = ctx2d(c);
  const W = c.width;
  const H = c.height;
  for (const l of layers) {
    if (!l.visible || l.opacity <= 0) continue;
    const w = l.w * W;
    const h = w * l.ratio;
    if (w < 1 || h < 1) continue;
    // a stroke or a feather needs room outside the box, so those draw on a slightly larger canvas
    const pad = l.kind === "shape" && l.stroke ? Math.ceil((l.strokeWidth / 100) * Math.min(w, h)) : 0;
    const raw = layerBitmap(l, w + pad * 2, h + pad * 2, assets);
    if (!raw) continue;
    const bm = l.mask?.on ? maskedBitmap(raw, l.mask, pad, w, h) : raw;
    let src: Canvas = bm;
    if (l.feather > 0) {
      const r = Math.min(w, h) * (l.feather / 100) * 0.25;
      if (r >= 1) {
        // the soft edge needs margin too, or the blur would be clipped at the box
        const m = Math.ceil(r * 2);
        const big = canvas(bm.width + m * 2, bm.height + m * 2);
        ctx2d(big).drawImage(bm, m, m);
        src = blurredCopy(big, 0, 0, big.width, big.height, r);
      }
    }
    x.save();
    x.globalCompositeOperation = l.blend === "normal" ? "source-over" : l.blend;
    x.globalAlpha = Math.max(0, Math.min(1, l.opacity / 100));
    x.translate(l.x * W, l.y * H);
    x.rotate(rad(l.rotate));
    if (l.tint) {
      const t = canvas(src.width, src.height);
      const tx = ctx2d(t);
      tx.drawImage(src, 0, 0);
      tx.globalCompositeOperation = "source-in";
      tx.fillStyle = l.tint;
      tx.fillRect(0, 0, t.width, t.height);
      src = t;
    }
    const short = Math.min(W, H);
    if (l.glow) {
      // a glow is a shadow with no offset, laid down a few times so it reads as light and not as a haze
      x.shadowColor = l.glow;
      x.shadowBlur = short * 0.06 * ((l.glowSize ?? 50) / 50);
      for (let i = 0; i < 3; i++) x.drawImage(src, -src.width / 2, -src.height / 2, src.width, src.height);
    }
    if (l.shadow) {
      const dist = short * 0.012 * ((l.shadowDistance ?? 50) / 50);
      const ang = rad(l.shadowAngle ?? 90);
      x.shadowColor = `rgb(0 0 0 / ${(l.shadowOpacity ?? 50) / 100})`;
      x.shadowBlur = short * 0.02 * ((l.shadowBlur ?? 50) / 50);
      // the offset is drawn in the frame's axes, not the layer's, so a rotated layer keeps its light direction
      x.shadowOffsetX = Math.cos(ang) * dist * Math.cos(rad(l.rotate)) + Math.sin(ang) * dist * Math.sin(rad(l.rotate));
      x.shadowOffsetY = Math.sin(ang) * dist * Math.cos(rad(l.rotate)) - Math.cos(ang) * dist * Math.sin(rad(l.rotate));
    } else if (l.glow) {
      x.shadowColor = "transparent";
    }
    x.drawImage(src, -src.width / 2, -src.height / 2, src.width, src.height);
    x.restore();
  }
}

/** The brush as a soft-edged mask, drawn along the stroke with overlapping dabs. */
export function brushMask(r: Retouch, W: number, H: number): { mask: Canvas; box: { x: number; y: number; w: number; h: number } } | null {
  const rad2 = (r.size * Math.min(W, H)) / 2;
  if (rad2 < 0.5 || !r.points.length) return null;
  const xs = r.points.map((p) => p[0] * W);
  const ys = r.points.map((p) => p[1] * H);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - rad2 - 1));
  const y0 = Math.max(0, Math.floor(Math.min(...ys) - rad2 - 1));
  const x1 = Math.min(W, Math.ceil(Math.max(...xs) + rad2 + 1));
  const y1 = Math.min(H, Math.ceil(Math.max(...ys) + rad2 + 1));
  if (x1 <= x0 || y1 <= y0) return null;
  const mask = canvas(x1 - x0, y1 - y0);
  const m = ctx2d(mask);
  const inner = Math.min(0.98, r.hardness / 100);
  const dab = (px: number, py: number) => {
    const g = m.createRadialGradient(px - x0, py - y0, rad2 * inner, px - x0, py - y0, rad2);
    g.addColorStop(0, "rgb(0 0 0 / 1)");
    g.addColorStop(1, "rgb(0 0 0 / 0)");
    m.fillStyle = g;
    m.fillRect(px - x0 - rad2, py - y0 - rad2, rad2 * 2, rad2 * 2);
  };
  // a dab every quarter of the radius keeps a stroke even; the first point alone is a single click
  const step = Math.max(1, rad2 * 0.25);
  dab(xs[0]!, ys[0]!);
  for (let i = 1; i < xs.length; i++) {
    const dx = xs[i]! - xs[i - 1]!;
    const dy = ys[i]! - ys[i - 1]!;
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
    for (let k = 1; k <= n; k++) dab(xs[i - 1]! + (dx * k) / n, ys[i - 1]! + (dy * k) / n);
  }
  return { mask, box: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } };
}

/** For a spot heal: the neighbouring patch whose colour best matches the ring around the blemish. */
function healOffset(c: Canvas, box: { x: number; y: number; w: number; h: number }, reach: number): [number, number] {
  const x = ctx2d(c);
  const mean = (sx: number, sy: number, sw: number, sh: number): [number, number, number] | null => {
    if (sx < 0 || sy < 0 || sx + sw > c.width || sy + sh > c.height) return null;
    const d = x.getImageData(Math.round(sx), Math.round(sy), Math.max(1, Math.round(sw)), Math.max(1, Math.round(sh))).data;
    let r = 0;
    let g = 0;
    let b = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      r += d[i]!;
      g += d[i + 1]!;
      b += d[i + 2]!;
    }
    return [r / n, g / n, b / n];
  };
  const pad = reach * 0.4;
  const ring = mean(box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2);
  let best: [number, number] = [-box.w - reach, 0];
  let bd = Infinity;
  if (!ring) return best;
  for (let a = 0; a < 8; a++) {
    const ang = (a * Math.PI) / 4;
    const ox = Math.cos(ang) * (box.w + reach);
    const oy = Math.sin(ang) * (box.h + reach);
    const m = mean(box.x + ox, box.y + oy, box.w, box.h);
    if (!m) continue;
    const d = Math.abs(m[0] - ring[0]) + Math.abs(m[1] - ring[1]) + Math.abs(m[2] - ring[2]);
    if (d < bd) {
      bd = d;
      best = [ox, oy];
    }
  }
  return best;
}

/** Bilinear read of one pixel from RGBA data; outside the picture the nearest edge pixel is used. */
function sampleAt(d: Uint8ClampedArray, w: number, h: number, x: number, y: number, out: number[]) {
  const fx = Math.max(0, Math.min(w - 1, x));
  const fy = Math.max(0, Math.min(h - 1, y));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(w - 1, x0 + 1);
  const y1 = Math.min(h - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  for (let c = 0; c < 4; c++) {
    const a = d[(y0 * w + x0) * 4 + c]! * (1 - tx) + d[(y0 * w + x1) * 4 + c]! * tx;
    const b = d[(y1 * w + x0) * 4 + c]! * (1 - tx) + d[(y1 * w + x1) * 4 + c]! * tx;
    out[c] = a * (1 - ty) + b * ty;
  }
}

/** Where along a stroke to stamp: points spaced a fraction of the radius apart, with the movement at each. */
function strokeSteps(r: Retouch, W: number, H: number, rad2: number): { x: number; y: number; mx: number; my: number }[] {
  const step = Math.max(1, rad2 * 0.2);
  const pts = r.points.map((p) => [p[0] * W, p[1] * H] as [number, number]);
  const out: { x: number; y: number; mx: number; my: number }[] = [{ x: pts[0]![0], y: pts[0]![1], mx: 0, my: 0 }];
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i]![0] - pts[i - 1]![0];
    const dy = pts[i]![1] - pts[i - 1]![1];
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / step));
    for (let k = 1; k <= n; k++) out.push({ x: pts[i - 1]![0] + (dx * k) / n, y: pts[i - 1]![1] + (dy * k) / n, mx: dx / n, my: dy / n });
    if (out.length > 1500) break;
  }
  return out;
}

/**
 * Liquify: the pixels under the brush are moved rather than painted over.
 * Push drags them along the stroke; bloat swells them away from the brush centre; pucker pulls them in.
 */
function liquify(c: Canvas, r: Retouch) {
  const W = c.width;
  const H = c.height;
  const rad2 = (r.size * Math.min(W, H)) / 2;
  if (rad2 < 1 || !r.points.length) return;
  const steps = strokeSteps(r, W, H, rad2);
  const xs = steps.map((s) => s.x);
  const ys = steps.map((s) => s.y);
  const x0 = Math.max(0, Math.floor(Math.min(...xs) - rad2 - 1));
  const y0 = Math.max(0, Math.floor(Math.min(...ys) - rad2 - 1));
  const x1 = Math.min(W, Math.ceil(Math.max(...xs) + rad2 + 1));
  const y1 = Math.min(H, Math.ceil(Math.max(...ys) + rad2 + 1));
  const bw = x1 - x0;
  const bh = y1 - y0;
  if (bw < 2 || bh < 2) return;
  const x = ctx2d(c);
  const img = x.getImageData(x0, y0, bw, bh);
  const cur = img.data;
  // a stamp reads pixels it is also moving, so it writes to a copy of the area under the brush, not of the whole stroke
  const patch = new Uint8ClampedArray((2 * Math.ceil(rad2) + 2) ** 2 * 4);
  const inner = Math.min(0.95, r.hardness / 100);
  const px = [0, 0, 0, 0];
  const k = r.strength / 100;
  for (const s of steps) {
    if (r.kind === "push" && !s.mx && !s.my) continue;
    const cx = s.x - x0;
    const cy = s.y - y0;
    const ya = Math.max(0, Math.floor(cy - rad2));
    const yb = Math.min(bh - 1, Math.ceil(cy + rad2));
    const xa = Math.max(0, Math.floor(cx - rad2));
    const xb = Math.min(bw - 1, Math.ceil(cx + rad2));
    const pw = (xb - xa + 1) * 4;
    for (let yy = ya; yy <= yb; yy++) {
      const from = (yy * bw + xa) * 4;
      patch.set(cur.subarray(from, from + pw), (yy - ya) * pw);
      for (let xx = xa; xx <= xb; xx++) {
        const dist = Math.hypot(xx - cx, yy - cy) / rad2;
        if (dist >= 1) continue;
        // a smooth falloff, flat in the middle for a hard brush
        const t = dist <= inner ? 1 : 1 - (dist - inner) / (1 - inner);
        const f = t * t * (3 - 2 * t);
        let sx: number;
        let sy: number;
        if (r.kind === "push") {
          sx = xx - s.mx * f * k;
          sy = yy - s.my * f * k;
        } else {
          const amt = 0.12 * k * f;
          const sc = r.kind === "bloat" ? 1 - amt : 1 + amt;
          sx = cx + (xx - cx) * sc;
          sy = cy + (yy - cy) * sc;
        }
        sampleAt(cur, bw, bh, sx, sy, px);
        const o = (yy - ya) * pw + (xx - xa) * 4;
        patch[o] = px[0]!;
        patch[o + 1] = px[1]!;
        patch[o + 2] = px[2]!;
        patch[o + 3] = px[3]!;
      }
    }
    for (let yy = ya; yy <= yb; yy++) cur.set(patch.subarray((yy - ya) * pw, (yy - ya + 1) * pw), (yy * bw + xa) * 4);
  }
  x.putImageData(img, x0, y0);
}

/** Smudge: a patch of the picture is carried along the stroke, like dragging a finger through wet paint. */
function smudge(c: Canvas, r: Retouch) {
  const W = c.width;
  const H = c.height;
  const rad2 = (r.size * Math.min(W, H)) / 2;
  if (rad2 < 1 || r.points.length < 2) return;
  const steps = strokeSteps(r, W, H, rad2);
  const d = Math.max(2, Math.ceil(rad2 * 2));
  const x = ctx2d(c);
  const carry = canvas(d, d);
  const cx = ctx2d(carry);
  const stamp = canvas(d, d);
  const sx = ctx2d(stamp);
  const inner = Math.min(0.95, r.hardness / 100);
  const fade = (k: number) => {
    const g = sx.createRadialGradient(d / 2, d / 2, (d / 2) * inner, d / 2, d / 2, d / 2);
    g.addColorStop(0, `rgb(0 0 0 / ${k})`);
    g.addColorStop(1, "rgb(0 0 0 / 0)");
    return g;
  };
  const s0 = steps[0]!;
  cx.drawImage(c, s0.x - d / 2, s0.y - d / 2, d, d, 0, 0, d, d);
  const strength = Math.max(0.1, r.strength / 100);
  for (let i = 1; i < steps.length; i++) {
    const s = steps[i]!;
    sx.globalCompositeOperation = "source-over";
    sx.clearRect(0, 0, d, d);
    sx.drawImage(carry, 0, 0);
    sx.globalCompositeOperation = "destination-in";
    sx.fillStyle = fade(strength);
    sx.fillRect(0, 0, d, d);
    x.drawImage(stamp, s.x - d / 2, s.y - d / 2);
    // pick up what is under the brush now, mixed with what it already carries, so the smear thins out
    cx.globalAlpha = 0.55;
    cx.drawImage(c, s.x - d / 2, s.y - d / 2, d, d, 0, 0, d, d);
    cx.globalAlpha = 1;
  }
}

/** Per-pixel brushes: the region under the brush is processed whole, then blended in through the brush mask. */
function paintPixels(layer: Canvas, kind: RetouchKind, strength: number) {
  const lx = ctx2d(layer);
  const img = lx.getImageData(0, 0, layer.width, layer.height);
  if (kind === "sharpen") {
    sharpenPixels(img, 180);
    sharpenPixels(img, 120);
  } else {
    const f = kind === "saturate" ? 1 + (strength / 100) * 0.9 : 1 - (strength / 100) * 0.9;
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const g = 0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
      d[i] = g + (d[i]! - g) * f;
      d[i + 1] = g + (d[i + 1]! - g) * f;
      d[i + 2] = g + (d[i + 2]! - g) * f;
    }
  }
  lx.putImageData(img, 0, 0);
}

/**
 * A single-channel plane made soft: averaged down until the radius is a few cells, box blurred three times
 * there, then read back at full size. Working on one channel of plain numbers keeps it far cheaper than canvases.
 */
function softPlane(src: Float32Array, W: number, H: number, radius: number): Float32Array {
  const k = Math.max(1, radius / 3);
  const w = Math.max(2, Math.round(W / k));
  const h = Math.max(2, Math.round(H / k));
  const small = new Float32Array(w * h);
  const count = new Float32Array(w * h);
  const col = new Int32Array(W);
  for (let x = 0; x < W; x++) col[x] = Math.min(w - 1, Math.floor((x * w) / W));
  for (let y = 0; y < H; y++) {
    const row = Math.min(h - 1, Math.floor((y * h) / H)) * w;
    const at = y * W;
    for (let x = 0; x < W; x++) {
      const q = row + col[x]!;
      small[q]! += src[at + x]!;
      count[q]!++;
    }
  }
  for (let q = 0; q < small.length; q++) small[q] = count[q] ? small[q]! / count[q]! : 0;
  const tmp = new Float32Array(w * h);
  const r = 3;
  const span = 2 * r + 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < h; y++) {
      const at = y * w;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += small[at + Math.min(w - 1, Math.max(0, i))]!;
      for (let x = 0; x < w; x++) {
        tmp[at + x] = acc / span;
        acc += small[at + Math.min(w - 1, x + r + 1)]! - small[at + Math.max(0, x - r)]!;
      }
    }
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += tmp[Math.min(h - 1, Math.max(0, i)) * w + x]!;
      for (let y = 0; y < h; y++) {
        small[y * w + x] = acc / span;
        acc += tmp[Math.min(h - 1, y + r + 1) * w + x]! - tmp[Math.max(0, y - r) * w + x]!;
      }
    }
  }
  const out = new Float32Array(W * H);
  const x0 = new Int32Array(W);
  const x1 = new Int32Array(W);
  const tx = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const f = Math.max(0, Math.min(w - 1, ((x + 0.5) * w) / W - 0.5));
    x0[x] = Math.floor(f);
    x1[x] = Math.min(w - 1, x0[x]! + 1);
    tx[x] = f - x0[x]!;
  }
  for (let y = 0; y < H; y++) {
    const f = Math.max(0, Math.min(h - 1, ((y + 0.5) * h) / H - 0.5));
    const ra = Math.floor(f) * w;
    const rb = Math.min(h - 1, Math.floor(f) + 1) * w;
    const ty = f - Math.floor(f);
    const at = y * W;
    for (let x = 0; x < W; x++) {
      const a = small[ra + x0[x]!]!;
      const b = small[ra + x1[x]!]!;
      const c = small[rb + x0[x]!]!;
      const e = small[rb + x1[x]!]!;
      // most of a mask is flat, where the four neighbours agree and there is nothing to blend
      if (a === b && c === e && a === c) {
        out[at + x] = a;
        continue;
      }
      const t = tx[x]!;
      out[at + x] = (a + (b - a) * t) * (1 - ty) + (c + (e - c) * t) * ty;
    }
  }
  return out;
}

/** The area a wand pick selects in these pixels, from 0 outside to 1 inside. */
function selectionPlane(d: Uint8ClampedArray, W: number, H: number, s: Selection): Float32Array {
  const sx = Math.max(0, Math.min(W - 1, Math.round(s.seed[0] * W)));
  const sy = Math.max(0, Math.min(H - 1, Math.round(s.seed[1] * H)));
  // the average of a few pixels, so a speck of noise under the click doesn't decide
  let kr = 0;
  let kg = 0;
  let kb = 0;
  let kn = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = Math.max(0, Math.min(W - 1, sx + dx));
      const y = Math.max(0, Math.min(H - 1, sy + dy));
      const i = (y * W + x) * 4;
      kr += d[i]!;
      kg += d[i + 1]!;
      kb += d[i + 2]!;
      kn++;
    }
  }
  kr /= kn;
  kg /= kn;
  kb /= kn;
  const limit = Math.pow((s.tolerance / 100) * 255 * Math.sqrt(3), 2);
  const near = (p: number) => {
    const i = p * 4;
    if (d[i + 3]! < 8) return false;
    const dr = d[i]! - kr;
    const dg = d[i + 1]! - kg;
    const db = d[i + 2]! - kb;
    return dr * dr + dg * dg + db * db <= limit;
  };
  let m: Float32Array = new Float32Array(W * H);
  if (s.contiguous) {
    const seen = new Uint8Array(W * H);
    const stack = new Int32Array(W * H);
    let top = 0;
    const start = sy * W + sx;
    stack[top++] = start;
    seen[start] = 1;
    while (top) {
      const p = stack[--top]!;
      if (!near(p)) continue;
      m[p] = 1;
      const x = p % W;
      if (x > 0 && !seen[p - 1]) (seen[p - 1] = 1), (stack[top++] = p - 1);
      if (x < W - 1 && !seen[p + 1]) (seen[p + 1] = 1), (stack[top++] = p + 1);
      if (p >= W && !seen[p - W]) (seen[p - W] = 1), (stack[top++] = p - W);
      if (p < W * (H - 1) && !seen[p + W]) (seen[p + W] = 1), (stack[top++] = p + W);
    }
  } else {
    for (let p = 0; p < W * H; p++) if (near(p)) m[p] = 1;
  }
  const short = Math.min(W, H);
  if (s.grow) {
    // soften, then cut at a threshold: a high cut shrinks the area, a low one grows it
    const soft = softPlane(m, W, H, Math.max(1, (Math.abs(s.grow) / 100) * short * 0.05 + 1));
    const cut = (s.grow > 0 ? 24 : 232) / 255;
    for (let p = 0; p < m.length; p++) m[p] = soft[p]! >= cut ? 1 : 0;
  }
  if (s.feather > 0) m = softPlane(m, W, H, Math.max(1, (s.feather / 100) * short * 0.04 + 1));
  if (s.invert) for (let p = 0; p < m.length; p++) m[p] = 1 - m[p]!;
  return m;
}

/** Any css colour as rgba numbers, resolved the way a canvas would draw it. */
function rgbaOf(color: string): [number, number, number, number] {
  const c = canvas(1, 1);
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.fillStyle = color;
  x.fillRect(0, 0, 1, 1);
  const d = x.getImageData(0, 0, 1, 1).data;
  return [d[0]!, d[1]!, d[2]!, d[3]!];
}

/** Applies each wand pick's edit to the area it selects, in one read and one write of the pixels per pick. */
export function applySelections(c: Canvas, list: Selection[]) {
  for (const s of list) {
    const W = c.width;
    const H = c.height;
    const x = ctx2d(c);
    const img = x.getImageData(0, 0, W, H);
    const d = img.data;
    const m = selectionPlane(d, W, H, s);
    const k = s.amount / 100;
    const blurred = s.action === "blur" ? ctx2d(blurredCopy(c, 0, 0, W, H, Math.max(1, k * Math.min(W, H) * 0.04))).getImageData(0, 0, W, H).data : null;
    const fill = s.action === "fill" ? rgbaOf(s.color) : null;
    const sat = 1 + k * 1.2;
    for (let p = 0; p < m.length; p++) {
      const a = m[p]!;
      if (a <= 0) continue;
      const i = p * 4;
      const R = d[i]!;
      const G = d[i + 1]!;
      const B = d[i + 2]!;
      const A = d[i + 3]!;
      if (s.action === "delete") {
        d[i + 3] = A * (1 - a);
        continue;
      }
      let lr: number;
      let lg: number;
      let lb: number;
      let la = A;
      if (fill) [lr, lg, lb, la] = fill;
      else if (blurred) [lr, lg, lb, la] = [blurred[i]!, blurred[i + 1]!, blurred[i + 2]!, blurred[i + 3]!];
      else {
        const g = 0.2126 * R + 0.7152 * G + 0.0722 * B;
        if (s.action === "mono") lr = lg = lb = g;
        else if (s.action === "saturate") [lr, lg, lb] = [g + (R - g) * sat, g + (G - g) * sat, g + (B - g) * sat];
        else if (s.action === "lighten") [lr, lg, lb] = [R + (255 - R) * k * 0.6, G + (255 - G) * k * 0.6, B + (255 - B) * k * 0.6];
        else [lr, lg, lb] = [R * (1 - k * 0.6), G * (1 - k * 0.6), B * (1 - k * 0.6)];
        lr = Math.max(0, Math.min(255, lr));
        lg = Math.max(0, Math.min(255, lg));
        lb = Math.max(0, Math.min(255, lb));
      }
      // the edited pixel laid over the old one through the area, keeping the picture's own transparency where the area is partial
      const top = (la / 255) * a;
      const under = (A / 255) * (1 - top);
      const out = top + under;
      if (out <= 0) {
        d[i + 3] = 0;
        continue;
      }
      d[i] = (lr * top + R * under) / out;
      d[i + 1] = (lg * top + G * under) / out;
      d[i + 2] = (lb * top + B * under) / out;
      d[i + 3] = out * 255;
    }
    x.putImageData(img, 0, 0);
  }
}

/** The straightened photo with its brush strokes, which is what the AI eraser fills in. */
export function retouched(src: CanvasImageSource, sw: number, sh: number, e: ImageEdit, assets: Record<string, CanvasImageSource>): Canvas {
  const c = orient(src, sw, sh, e);
  applyRetouch(c, e.retouch, assets);
  return c;
}

/** Every retouch brush, applied in order to the straightened photo. */
export function applyRetouch(c: Canvas, list: Retouch[], assets: Record<string, CanvasImageSource> = {}) {
  const W = c.width;
  const H = c.height;
  for (const r of list) {
    if (r.kind === "erase") {
      // the network's fill was made once, when the stroke was painted; it is drawn back at whatever size this is
      const a = r.patch ? assets[r.patch] : null;
      if (a && r.box) ctx2d(c).drawImage(a, r.box[0] * W, r.box[1] * H, r.box[2] * W, r.box[3] * H);
      continue;
    }
    if (r.kind === "push" || r.kind === "bloat" || r.kind === "pucker") {
      liquify(c, r);
      continue;
    }
    if (r.kind === "smudge") {
      smudge(c, r);
      continue;
    }
    const built = brushMask(r, W, H);
    if (!built) continue;
    const { mask, box } = built;
    const x = ctx2d(c);
    const layer = canvas(box.w, box.h);
    const lx = ctx2d(layer);
    const rad2 = (r.size * Math.min(W, H)) / 2;
    if (r.kind === "clone") {
      lx.drawImage(c, box.x + r.dx * W, box.y + r.dy * H, box.w, box.h, 0, 0, box.w, box.h);
    } else if (r.kind === "heal") {
      const [ox, oy] = healOffset(c, box, rad2);
      lx.drawImage(c, box.x + ox, box.y + oy, box.w, box.h, 0, 0, box.w, box.h);
      // a touch of blur melts the patch's own grain into the surroundings
      const soft = blurredCopy(layer, 0, 0, box.w, box.h, Math.max(1, rad2 * 0.12));
      lx.clearRect(0, 0, box.w, box.h);
      lx.drawImage(soft, 0, 0);
    } else if (r.kind === "blur") {
      const pad = Math.ceil(rad2);
      const big = canvas(box.w + pad * 2, box.h + pad * 2);
      ctx2d(big).drawImage(c, box.x - pad, box.y - pad, big.width, big.height, 0, 0, big.width, big.height);
      const soft = blurredCopy(big, 0, 0, big.width, big.height, Math.max(1.5, rad2 * 0.18));
      lx.drawImage(soft, pad, pad, box.w, box.h, 0, 0, box.w, box.h);
    } else if (r.kind === "sharpen" || r.kind === "saturate" || r.kind === "desaturate") {
      lx.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      paintPixels(layer, r.kind, r.strength);
    } else {
      lx.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, box.w, box.h);
      lx.globalCompositeOperation = "soft-light";
      lx.globalAlpha = Math.min(1, (r.strength / 100) * 0.9);
      lx.fillStyle = r.kind === "dodge" ? "#ffffff" : "#000000";
      // a few passes build the effect up the way a real brush does
      for (let i = 0; i < 3; i++) lx.fillRect(0, 0, box.w, box.h);
    }
    // keep only the part under the brush, then lay it back over the photo
    lx.globalCompositeOperation = "destination-in";
    lx.globalAlpha = r.kind === "dodge" || r.kind === "burn" || r.kind === "saturate" || r.kind === "desaturate" ? 1 : Math.max(0.05, r.strength / 100);
    lx.drawImage(mask, 0, 0);
    x.drawImage(layer, box.x, box.y);
  }
}

/** Stamps text or a logo, in a corner or repeated across the picture. */
export function applyWatermark(c: Canvas, wm: Watermark, logo: ImageBitmap | null) {
  if (!wm.enabled) return;
  if (wm.kind === "text" && !wm.text.trim()) return;
  if (wm.kind === "image" && !logo) return;
  const x = ctx2d(c);
  const W = c.width;
  const H = c.height;
  const side = Math.min(W, H);
  let mw: number;
  let mh: number;
  let draw: (cx: number, cy: number) => void;
  if (wm.kind === "text") {
    const px = Math.max(6, side * (wm.scale / 100) * 0.32);
    x.font = FONT[wm.font].replace("{px}", String(px));
    const metrics = x.measureText(wm.text);
    mw = metrics.width;
    mh = px;
    draw = (cx, cy) => {
      x.textAlign = "center";
      x.textBaseline = "middle";
      if (wm.shadow) {
        x.shadowColor = "rgb(0 0 0 / 0.45)";
        x.shadowBlur = px * 0.18;
        x.shadowOffsetY = px * 0.04;
      }
      x.fillStyle = wm.color;
      x.fillText(wm.text, cx, cy);
      x.shadowColor = "transparent";
    };
  } else {
    const l = logo!;
    mw = Math.max(4, W * (wm.scale / 100) * 0.7);
    mh = (mw * l.height) / l.width;
    if (mh > H * 0.9) {
      mh = H * 0.9;
      mw = (mh * l.width) / l.height;
    }
    draw = (cx, cy) => x.drawImage(l, cx - mw / 2, cy - mh / 2, mw, mh);
  }
  x.save();
  x.globalAlpha = Math.max(0.02, wm.opacity / 100);
  if (wm.tile) {
    // a diagonal grid, larger than the picture so rotation never leaves bare corners
    const gapX = mw * 1.6 + side * 0.06;
    const gapY = mh * 3.2 + side * 0.06;
    const reach = Math.hypot(W, H);
    x.translate(W / 2, H / 2);
    x.rotate(rad(wm.angle || -30));
    let row = 0;
    for (let yy = -reach / 2; yy <= reach / 2; yy += gapY, row++) {
      for (let xx = -reach / 2 + (row % 2 ? gapX / 2 : 0); xx <= reach / 2; xx += gapX) draw(xx, yy);
    }
  } else {
    const margin = side * 0.035;
    // the corner a rotated stamp needs is its bounding box, so it never pokes out of the picture
    const t = Math.abs(rad(wm.angle));
    const bw = mw * Math.cos(t) + mh * Math.sin(t);
    const bh = mw * Math.sin(t) + mh * Math.cos(t);
    const col = wm.anchor[1];
    const rowA = wm.anchor[0];
    const cx = col === "l" ? margin + bw / 2 : col === "r" ? W - margin - bw / 2 : W / 2;
    const cy = rowA === "t" ? margin + bh / 2 : rowA === "b" ? H - margin - bh / 2 : H / 2;
    x.translate(cx, cy);
    x.rotate(rad(wm.angle));
    draw(0, 0);
  }
  x.restore();
}

function wrapLines(text: string): string[] {
  return text.split(/\r?\n/);
}

/** Text layers, each a block of lines with an optional box, outline and shadow. */
export function applyTexts(c: Canvas, texts: TextLayer[]) {
  if (!texts.length) return;
  const x = ctx2d(c);
  const W = c.width;
  const H = c.height;
  for (const t of texts) {
    if (!t.text.trim()) continue;
    const px = Math.max(4, t.size * H);
    x.save();
    x.globalAlpha = Math.max(0.05, t.opacity / 100);
    x.translate(t.x * W, t.y * H);
    x.rotate(rad(t.rotate));
    x.font = fontFor(t.font, t.weight, px, t.italic);
    x.textBaseline = "middle";
    x.textAlign = t.align;
    const lines = wrapLines(t.text);
    const lh = px * 1.2;
    const widths = lines.map((l) => x.measureText(l).width);
    const bw = Math.max(...widths);
    const bh = lh * lines.length;
    // the layer's point is the centre of its block, whatever the alignment inside it
    const left = -bw / 2;
    if (t.box) {
      const pad = px * 0.35;
      x.fillStyle = t.box;
      x.beginPath();
      x.roundRect(left - pad, -bh / 2 - pad * 0.6, bw + pad * 2, bh + pad * 1.2, px * 0.25);
      x.fill();
    }
    const ax = t.align === "left" ? -bw / 2 : t.align === "right" ? bw / 2 : 0;
    lines.forEach((line, i) => {
      const ly = -bh / 2 + lh * (i + 0.5);
      if (t.shadow) {
        x.shadowColor = "rgb(0 0 0 / 0.5)";
        x.shadowBlur = px * 0.2;
        x.shadowOffsetY = px * 0.05;
      }
      if (t.outline) {
        x.lineJoin = "round";
        x.lineWidth = px * 0.12;
        x.strokeStyle = t.outline;
        x.strokeText(line, ax, ly);
      }
      x.fillStyle = t.color;
      x.fillText(line, ax, ly);
      x.shadowColor = "transparent";
    });
    x.restore();
  }
}

/** The box a text layer covers, in fractions of the frame, for hit testing and selection outlines. */
export function textBounds(t: TextLayer, W: number, H: number, measure: (font: string, line: string) => number): { w: number; h: number } {
  const px = Math.max(4, t.size * H);
  const font = fontFor(t.font, t.weight, px, t.italic);
  const lines = wrapLines(t.text || " ");
  const bw = Math.max(...lines.map((l) => measure(font, l)));
  const pad = t.box ? px * 0.35 : px * 0.1;
  return { w: (bw + pad * 2) / W, h: (px * 1.2 * lines.length + pad * 1.2) / H };
}

/** Pen, marker, arrows and shapes, drawn with round ends so they look hand-made but clean. */
export function applyStrokes(c: Canvas, strokes: Stroke[]) {
  if (!strokes.length) return;
  const x = ctx2d(c);
  const W = c.width;
  const H = c.height;
  const side = Math.min(W, H);
  for (const s of strokes) {
    if (!s.points.length) continue;
    const pts = s.points.map(([px, py]) => [px * W, py * H] as const);
    const lw = Math.max(1, s.width * side);
    x.save();
    x.lineCap = "round";
    x.lineJoin = "round";
    x.lineWidth = lw;
    x.strokeStyle = s.color;
    x.fillStyle = s.color;
    if (s.kind === "marker") {
      // a highlighter darkens what is under it instead of covering it
      x.globalAlpha = 0.4;
      x.globalCompositeOperation = "multiply";
      x.lineCap = "square";
      x.lineWidth = lw * 2.5;
    }
    const [a, b] = [pts[0]!, pts[pts.length - 1]!];
    x.beginPath();
    if (s.kind === "pen" || s.kind === "marker") {
      x.moveTo(a[0], a[1]);
      // midpoints as curve ends smooth the pointer's corners away
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i]!;
        const q = pts[i + 1]!;
        x.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      }
      x.lineTo(b[0], b[1]);
      if (pts.length === 1) x.lineTo(a[0] + 0.01, a[1]);
      x.stroke();
    } else if (s.kind === "line" || s.kind === "arrow") {
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const head = lw * 4.2;
      const end = s.kind === "arrow" ? [b[0] - Math.cos(ang) * head * 0.6, b[1] - Math.sin(ang) * head * 0.6] : b;
      x.moveTo(a[0], a[1]);
      x.lineTo(end[0]!, end[1]!);
      x.stroke();
      if (s.kind === "arrow") {
        x.beginPath();
        x.moveTo(b[0], b[1]);
        x.lineTo(b[0] - Math.cos(ang - 0.45) * head, b[1] - Math.sin(ang - 0.45) * head);
        x.lineTo(b[0] - Math.cos(ang + 0.45) * head, b[1] - Math.sin(ang + 0.45) * head);
        x.closePath();
        x.fill();
      }
    } else {
      const rx = Math.min(a[0], b[0]);
      const ry = Math.min(a[1], b[1]);
      const rw = Math.abs(b[0] - a[0]);
      const rh = Math.abs(b[1] - a[1]);
      if (s.kind === "rect") x.roundRect(rx, ry, rw, rh, lw * 0.6);
      else x.ellipse(rx + rw / 2, ry + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
      if (s.fill) x.fill();
      else x.stroke();
    }
    x.restore();
  }
}

export function framePadding(w: number, h: number, f: Frame): number {
  return Math.round((Math.min(w, h) * Math.max(0, f.padding)) / 100);
}

/** Borders, rounded corners and a soft shadow around the finished picture. */
export function applyFrame(c: Canvas, f: Frame): Canvas {
  if (!f.padding && !f.radius) return c;
  const pad = framePadding(c.width, c.height, f);
  const out = canvas(c.width + pad * 2, c.height + pad * 2);
  const x = ctx2d(out);
  if (f.color === "blur") {
    const k = Math.max(out.width / c.width, out.height / c.height);
    const bw = out.width / k;
    const bh = out.height / k;
    const bg = blurredCopy(c, (c.width - bw) / 2, (c.height - bh) / 2, bw, bh, Math.max(bw, bh) / 12);
    x.drawImage(bg, 0, 0, out.width, out.height);
  } else if (f.color.startsWith("s:")) {
    const def = shaderDef(f.color.slice(2));
    if (def) paintShader(x, def.id, { ...(f.shader ?? defaultLook(def)), speed: 1 }, out.width, out.height, f.moment ?? 4);
  } else if (f.color !== "transparent") {
    x.fillStyle = f.color;
    x.fillRect(0, 0, out.width, out.height);
  }
  const r = (Math.min(c.width, c.height) / 2) * (Math.max(0, Math.min(100, f.radius)) / 100);
  if (f.shadow && pad > 0) {
    x.save();
    x.shadowColor = "rgb(0 0 0 / 0.35)";
    x.shadowBlur = Math.max(4, pad * 0.6);
    x.shadowOffsetY = Math.max(2, pad * 0.18);
    x.fillStyle = "#000";
    x.beginPath();
    x.roundRect(pad, pad, c.width, c.height, r);
    x.fill();
    x.restore();
  }
  x.save();
  x.beginPath();
  x.roundRect(pad, pad, c.width, c.height, r);
  x.clip();
  x.clearRect(pad, pad, c.width, c.height);
  x.drawImage(c, pad, pad);
  x.restore();
  return out;
}

/** The subject from the cut-out over a colour, a blurred copy of the photo, or nothing. */
export function composeBackground(src: CanvasImageSource, w: number, h: number, matte: CanvasImageSource, bg: Background): Canvas {
  const out = canvas(w, h);
  const x = ctx2d(out);
  if (bg.mode === "color") {
    x.fillStyle = bg.color;
    x.fillRect(0, 0, w, h);
  } else if (bg.mode === "blur") {
    const full = canvas(w, h);
    ctx2d(full).drawImage(src, 0, 0, w, h);
    x.drawImage(blurredCopy(full, 0, 0, w, h, Math.max(w, h) / 40), 0, 0);
  }
  x.drawImage(matte, 0, 0, w, h);
  return out;
}

export type RenderStage = "full" | "uncropped" | "annotate";

export interface RenderOptions {
  /** preview pixels per full image pixel */
  scale: number;
  /** full image size, for resize targets in pixels */
  fullW: number;
  fullH: number;
  /** uncropped stops before the crop, for the crop and blur tools; annotate stops before resizing, for text and drawing */
  stage?: RenderStage;
  logo: ImageBitmap | null;
  /** the pictures of image layers, by asset key */
  assets?: Record<string, CanvasImageSource>;
  /** the photo with its background cut away, when the background tool has run */
  matte?: CanvasImageSource | null;
  /** kept between preview frames; the result is then shared with the cache and must not be drawn on */
  cache?: RenderCache;
}

/** Geometry, private areas and crop; then colour, text and marks on the frame; size, stamps and borders last. */
export function renderEdit(src: CanvasImageSource, sw: number, sh: number, e: ImageEdit, o: RenderOptions): Canvas {
  if (o.cache) return renderCached(src, sw, sh, e, o, o.cache);
  const stage = o.stage ?? "full";
  const base = o.matte && e.background.mode !== "keep" ? composeBackground(src, sw, sh, o.matte, e.background) : src;
  let c = orient(base, sw, sh, e);
  applyRetouch(c, e.retouch, o.assets);
  applySelections(c, e.selects);
  applyRegions(c, e.regions, e.regionStrength);
  if (stage === "uncropped") return applyAdjust(c, e.adjust, e.filter, e.filterStrength, e.develop);
  c = cropTo(c, e.crop);
  c = applyAdjust(c, e.adjust, e.filter, e.filterStrength, e.develop);
  applyLayers(c, e.layers, o.assets ?? {});
  applyStrokes(c, e.strokes);
  applyTexts(c, e.texts);
  if (stage === "annotate") return c;
  return finish(c, e, o);
}

/** size, stamp and border; the canvas passed in is drawn on only when copy is false */
function finish(c: Canvas, e: ImageEdit, o: RenderOptions, copy = false): Canvas {
  const [fw, fh] = orientedSize(o.fullW, o.fullH, e);
  const cw = e.crop ? Math.round(e.crop.w * fw) : fw;
  const ch = e.crop ? Math.round(e.crop.h * fh) : fh;
  const sized = resizeTo(c, e.resize, cw, ch, o.scale);
  if (e.watermark.enabled) {
    c = copy && sized === c ? copyOf(c) : sized;
    applyWatermark(c, e.watermark, o.logo);
  } else c = sized;
  return applyFrame(c, e.frame);
}

/**
 * What the last preview frames left at each stage of the pipeline, so the next frame redoes only the stages
 * whose inputs changed: moving a text redraws the text, not the colour work under it.
 * Inputs are compared by reference, which holds because edits are immutable.
 */
export class RenderCache {
  slots = new Map<string, { deps: readonly unknown[]; c: Canvas }>();
  marks = new Map<string, { from: Canvas; list: readonly unknown[]; c: Canvas }[]>();
  clear() {
    this.slots.clear();
    this.marks.clear();
  }
}

const sameDeps = (a: readonly unknown[], b: readonly unknown[]) => a.length === b.length && a.every((v, i) => v === b[i]);

function copyOf(c: Canvas): Canvas {
  const out = canvas(c.width, c.height);
  out.getContext("2d")!.drawImage(c, 0, 0);
  return out;
}

/** a stage's result; make must hand back a canvas nothing else will draw on */
function slot(k: RenderCache, name: string, deps: readonly unknown[], make: () => Canvas): Canvas {
  const hit = k.slots.get(name);
  if (hit && sameDeps(hit.deps, deps)) return hit.c;
  const c = make();
  k.slots.set(name, { deps, c });
  return c;
}

/**
 * A list of brushes or picks applied in order, continued from the last result when the list only grew,
 * and from the step before its newest item when only that item changed, as it does on every move of a stroke.
 */
function stepped<T>(k: RenderCache, name: string, from: Canvas, list: readonly T[], apply: (c: Canvas, items: T[]) => void): Canvas {
  if (!list.length) return from;
  let best: { list: readonly unknown[]; c: Canvas } | null = null;
  for (const m of k.marks.get(name) ?? []) {
    if (m.from !== from || m.list.length > list.length || (best && m.list.length <= best.list.length)) continue;
    if (m.list.every((v, i) => v === list[i])) best = m;
  }
  const at = best?.list.length ?? 0;
  if (best && at === list.length) return best.c;
  const keep: { from: Canvas; list: readonly unknown[]; c: Canvas }[] = [];
  let c = copyOf(best?.c ?? from);
  if (at < list.length - 1) {
    apply(c, list.slice(at, -1));
    keep.push({ from, list: list.slice(0, -1), c });
    c = copyOf(c);
  } else if (best) keep.push({ from, list: best.list, c: best.c });
  apply(c, [list[list.length - 1]!]);
  keep.push({ from, list: list.slice(), c });
  k.marks.set(name, keep);
  return c;
}

function toneIsNeutral(e: ImageEdit): boolean {
  const a = e.adjust;
  return !(a.blur > 0) && !a.sharpen && !a.clarity && !a.dehaze && !a.grain && isNeutral({ ...a, blur: 0 }, e.filterStrength > 0 ? e.filter : "none") && developIsNeutral(e.develop);
}

function renderCached(src: CanvasImageSource, sw: number, sh: number, e: ImageEdit, o: RenderOptions, k: RenderCache): Canvas {
  const stage = o.stage ?? "full";
  const cut = Boolean(o.matte && e.background.mode !== "keep");
  const shaped = slot(k, "shape", [src, sw, sh, cut && o.matte, cut && e.background, e.rotate, e.flipH, e.flipV, e.straighten], () =>
    orient(cut ? composeBackground(src, sw, sh, o.matte!, e.background) : src, sw, sh, e),
  );
  // an erase whose pixels haven't reached this renderer yet gets a fresh identity each time, so it is never cached without them
  const strokes = e.retouch.map((r) => (r.kind === "erase" && r.patch && !o.assets?.[r.patch] ? { ...r } : r));
  const touched = stepped(k, "retouch", shaped, strokes, (c, list) => applyRetouch(c, list, o.assets));
  const picked = stepped(k, "select", touched, e.selects, applySelections);
  const hidden = slot(k, "regions", [picked, e.regions, e.regionStrength], () => {
    if (!e.regions.length) return picked;
    const c = copyOf(picked);
    applyRegions(c, e.regions, e.regionStrength);
    return c;
  });
  const tone = [e.adjust, e.filter, e.filterStrength, e.develop] as const;
  const toned = slot(k, stage === "uncropped" ? "tone-whole" : "tone", [hidden, stage === "uncropped" ? null : e.crop, ...tone], () => {
    const c = stage === "uncropped" ? hidden : cropTo(hidden, e.crop);
    if (toneIsNeutral(e)) return c;
    return applyAdjust(c === hidden ? copyOf(c) : c, e.adjust, e.filter, e.filterStrength, e.develop);
  });
  if (stage === "uncropped") return toned;
  const marked = slot(k, "marks", [toned, e.layers, e.strokes, e.texts, o.assets], () => {
    if (!e.layers.length && !e.strokes.length && !e.texts.length) return toned;
    const c = copyOf(toned);
    applyLayers(c, e.layers, o.assets ?? {});
    applyStrokes(c, e.strokes);
    applyTexts(c, e.texts);
    return c;
  });
  if (stage === "annotate") return marked;
  return slot(k, "finish", [marked, e.crop, e.resize, e.watermark, e.frame, o.logo, o.scale, o.fullW, o.fullH], () => finish(marked, e, o, true));
}

/** The pixel size the export will have. */
export function finalSize(fullW: number, fullH: number, e: ImageEdit): [number, number] {
  const [fw, fh] = orientedSize(fullW, fullH, e);
  const cw = e.crop ? Math.max(1, Math.round(e.crop.w * fw)) : fw;
  const ch = e.crop ? Math.max(1, Math.round(e.crop.h * fh)) : fh;
  const [w, h] = outputSize(cw, ch, e.resize);
  if (!e.frame.padding) return [w, h];
  const pad = framePadding(w, h, e.frame);
  return [w + pad * 2, h + pad * 2];
}

/** Brightness spread of a picture in 64 bins per channel and for luminance, for the histogram. */
export function histogram(img: ImageData): { r: Uint32Array; g: Uint32Array; b: Uint32Array; l: Uint32Array } {
  const r = new Uint32Array(64);
  const g = new Uint32Array(64);
  const b = new Uint32Array(64);
  const l = new Uint32Array(64);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 8) continue;
    r[d[i]! >> 2]!++;
    g[d[i + 1]! >> 2]!++;
    b[d[i + 2]! >> 2]!++;
    l[(0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!) >> 2]!++;
  }
  return { r, g, b, l };
}

/** Slider values that stretch the tones to the full range and lift dull colour, like a photo app's auto button. */
export function autoAdjust(img: ImageData): Adjust {
  const { l } = histogram(img);
  let total = 0;
  for (const v of l) total += v;
  const at = (q: number) => {
    let acc = 0;
    for (let i = 0; i < 64; i++) {
      acc += l[i]!;
      if (acc >= total * q) return (i + 0.5) / 64;
    }
    return 1;
  };
  const lo = at(0.01);
  const hi = at(0.99);
  const mid = at(0.5);
  const d = img.data;
  let sat = 0;
  let n = 0;
  for (let i = 0; i < d.length; i += 16) {
    const mx = Math.max(d[i]!, d[i + 1]!, d[i + 2]!);
    const mn = Math.min(d[i]!, d[i + 1]!, d[i + 2]!);
    sat += mx ? (mx - mn) / mx : 0;
    n++;
  }
  sat = n ? sat / n : 0;
  const round = (v: number) => Math.round(Math.max(-60, Math.min(60, v)));
  return {
    ...NO_ADJUST,
    exposure: round((0.5 - mid) * 90),
    contrast: round((1 - (hi - lo)) * 70),
    shadows: round(lo > 0.08 ? 0 : 12),
    highlights: round(hi > 0.96 ? -14 : 0),
    vibrance: round((0.32 - sat) * 80),
    sharpen: 12,
  };
}

/** True when saving would only copy the picture, so metadata can be cut losslessly instead. */
export function isIdentity(e: ImageEdit): boolean {
  return (
    !e.rotate &&
    !e.flipH &&
    !e.flipV &&
    !e.straighten &&
    !e.crop &&
    !e.regions.length &&
    !e.retouch.length &&
    !e.selects.length &&
    e.resize.mode === "none" &&
    isNeutral(e.adjust, e.filterStrength > 0 ? e.filter : "none") &&
    developIsNeutral(e.develop) &&
    !e.watermark.enabled &&
    !e.texts.length &&
    !e.strokes.length &&
    !e.layers.length &&
    !e.frame.padding &&
    !e.frame.radius &&
    e.background.mode === "keep"
  );
}

export interface LayeredPart {
  name: string;
  canvas: Canvas;
  opacity: number;
  blend: BlendMode;
  hidden: boolean;
}

/**
 * The edit split back into the pieces it was built from, each at its place in the finished picture:
 * the photo with its colour work and border at the bottom, then every layer, the drawings, each text and the
 * watermark, so a layered file can be edited further where the picture left off.
 */
export function renderParts(src: CanvasImageSource, sw: number, sh: number, e: ImageEdit, o: RenderOptions): { composite: Canvas; parts: LayeredPart[] } {
  const composite = renderEdit(src, sw, sh, e, o);
  const bare: ImageEdit = { ...e, layers: [], strokes: [], texts: [], watermark: { ...e.watermark, enabled: false } };
  const photo = renderEdit(src, sw, sh, bare, o);
  // the frame the marks are drawn on, before resizing: the photo cropped and toned
  const toned = renderEdit(src, sw, sh, bare, { ...o, stage: "annotate" });
  const [fw, fh] = orientedSize(o.fullW, o.fullH, e);
  const cw = e.crop ? Math.round(e.crop.w * fw) : fw;
  const ch = e.crop ? Math.round(e.crop.h * fh) : fh;
  const blank = () => canvas(toned.width, toned.height);
  // a mark is sized like the photo, then moved in by the border, with nothing painted around it
  const sized = (c: Canvas): Canvas => {
    if (e.resize.mode !== "pad") return resizeTo(c, e.resize, cw, ch, o.scale);
    const [tw, th] = outputSize(cw, ch, e.resize).map((v) => Math.max(1, v * o.scale)) as [number, number];
    const k = Math.min(tw / c.width, th / c.height);
    const out = canvas(tw, th);
    const fit = scaleTo(c, c.width * k, c.height * k);
    ctx2d(out).drawImage(fit, Math.round((tw - fit.width) / 2), Math.round((th - fit.height) / 2));
    return out;
  };
  const framed = (c: Canvas): Canvas => {
    if (!e.frame.padding && !e.frame.radius) return c;
    const pad = framePadding(c.width, c.height, e.frame);
    const out = canvas(c.width + pad * 2, c.height + pad * 2);
    const x = ctx2d(out);
    const r = (Math.min(c.width, c.height) / 2) * (Math.max(0, Math.min(100, e.frame.radius)) / 100);
    x.beginPath();
    x.roundRect(pad, pad, c.width, c.height, r);
    x.clip();
    x.drawImage(c, pad, pad);
    return out;
  };
  const parts: LayeredPart[] = [{ name: "Photo", canvas: photo, opacity: 100, blend: "normal", hidden: false }];
  for (const l of e.layers) {
    const c = blank();
    applyLayers(c, [{ ...l, visible: true, opacity: 100, blend: "normal" }], o.assets ?? {});
    parts.push({ name: l.name || (l.kind === "image" ? "Picture" : l.kind === "gradient" ? "Gradient" : "Shape"), canvas: framed(sized(c)), opacity: l.opacity, blend: l.blend, hidden: !l.visible });
  }
  if (e.strokes.length) {
    const c = blank();
    applyStrokes(c, e.strokes);
    parts.push({ name: "Drawing", canvas: framed(sized(c)), opacity: 100, blend: "normal", hidden: false });
  }
  for (const t of e.texts) {
    if (!t.text.trim()) continue;
    const c = blank();
    applyTexts(c, [t]);
    parts.push({ name: t.text.trim().split("\n")[0]!.slice(0, 60), canvas: framed(sized(c)), opacity: 100, blend: "normal", hidden: false });
  }
  if (e.watermark.enabled) {
    const c = sized(blank());
    applyWatermark(c, e.watermark, o.logo);
    parts.push({ name: "Watermark", canvas: framed(c), opacity: 100, blend: "normal", hidden: false });
  }
  return { composite, parts };
}
