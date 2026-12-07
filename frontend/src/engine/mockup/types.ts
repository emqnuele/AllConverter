// the whole mockup is plain data, so undo, presets, autosave and the export all share one shape
import type { FontId } from "../fonts";

export type Fit = "cover" | "contain" | "fill";

export interface MediaInfo {
  id: string;
  kind: "image" | "video";
  name: string;
  w: number;
  h: number;
  /** seconds, for videos */
  duration?: number;
}

export type BgKind = "transparent" | "solid" | "gradient" | "image" | "shader";

export interface GradientFill {
  type: "linear" | "radial" | "conic";
  angle: number;
  stops: [string, number][];
}

export interface ShaderFill {
  id: string;
  colors: string[];
  /** the shader's own knobs, 0..1 each, in the order its definition lists them */
  params: number[];
  speed: number;
  scale: number;
  /** the moment a still picture keeps, in seconds */
  time: number;
}

export interface Background {
  kind: BgKind;
  color: string;
  gradient: GradientFill;
  image: string | null;
  imageFit: Fit;
  shader: ShaderFill;
  /** 0..1 of a soft focus over the whole background */
  blur: number;
  /** 0..1 film grain */
  noise: number;
  /** -1 darkens, 1 brightens */
  tone: number;
}

export type ShadowKind = "none" | "hug" | "spread" | "float" | "adaptive" | "ambient";

export interface BrowserBar {
  url: string;
  title: string;
}

export interface Item {
  id: string;
  device: string;
  variant: string;
  media: string | null;
  fit: Fit;
  /** where a tall picture sits in the screen, 0 top to 1 bottom */
  pan: number;
  landscape: boolean;
  /** centre, as a fraction of the canvas */
  x: number;
  y: number;
  /** the device fits a box this fraction of the canvas */
  size: number;
  rotate: number;
  /** tilt in degrees around the horizontal and vertical axes */
  rx: number;
  ry: number;
  /** 0..1 how thick the slab reads when tilted */
  depth: number;
  shadow: ShadowKind;
  shadowOpacity: number;
  /** corner radius of a screenshot, fraction of its shorter side */
  radius: number;
  /** 0..1 glossy streak over the glass */
  glare: number;
  /** 0..1 mirror image on the floor below */
  reflection: number;
  opacity: number;
  hidden: boolean;
  browser: BrowserBar;
}

export type FontKey = FontId;

export interface TextItem {
  id: string;
  text: string;
  font: FontKey;
  weight: number;
  italic: boolean;
  /** cap height, fraction of the canvas height */
  size: number;
  color: string;
  /** a second colour turns the fill into a gradient */
  color2: string | null;
  align: "left" | "center" | "right";
  x: number;
  y: number;
  /** wrap width, fraction of the canvas width */
  width: number;
  rotate: number;
  tracking: number;
  leading: number;
  shadow: number;
  /** a pill behind the words */
  pill: string | null;
  opacity: number;
  upper: boolean;
}

export type ShapeFinish = "gloss" | "matte" | "glass" | "chrome" | "pearl";

export type ShapeKind = "sphere" | "torus" | "cube" | "pill" | "blob" | "cone" | "star" | "ring" | "capsule" | "wave";

export interface Shape {
  id: string;
  kind: ShapeKind;
  x: number;
  y: number;
  size: number;
  rotate: number;
  colors: [string, string];
  /** behind or in front of the devices */
  front: boolean;
  blur: number;
  opacity?: number;
  /** drifts gently in a clip */
  float?: boolean;
  finish?: ShapeFinish;
  /** degrees it leans back and turns round, on top of its own resting angle */
  rx?: number;
  ry?: number;
}

export type OverlayId = "none" | "blinds" | "window" | "leaves" | "palm" | "lattice" | "arch" | "ripples" | "grid";

export interface SceneFx {
  overlay: OverlayId;
  overlayOpacity: number;
  overlayBlend: "multiply" | "screen";
  overlayAngle: number;
  overlayScale: number;
  shapes: Shape[];
}

export type LightKind = "none" | "portrait" | "prism" | "cinema" | "spotlight" | "stage" | "sunset" | "neon" | "vignette";

export interface Light {
  kind: LightKind;
  x: number;
  y: number;
  size: number;
  rotate: number;
  intensity: number;
  noise: number;
  /** squashes the light into a beam */
  shape: number;
}

export interface Watermark {
  on: boolean;
  text: string;
  style: "default" | "shadow" | "glass" | "badge";
  theme: "light" | "dark";
  pos: "tl" | "tc" | "tr" | "bl" | "bc" | "br";
  size: number;
  inset: number;
}

export interface Camera {
  zoom: number;
  /** the point zoomed into, fraction of the canvas */
  x: number;
  y: number;
  rx: number;
  ry: number;
  rz: number;
}

export type Ease = "linear" | "in" | "out" | "inOut" | "spring" | "back";

export interface CamKey extends Camera {
  t: number;
  ease: Ease;
}

export type CameraMove = "none" | "intro" | "outro" | "kenburns" | "orbit" | "float" | "push" | "pan" | "spin" | "swing" | "rise";

export type EntranceKind = "none" | "fade" | "rise" | "drop" | "scale" | "slideLeft" | "slideRight" | "flip" | "spin" | "blur" | "typewriter";

export interface Entrance {
  kind: EntranceKind;
  delay: number;
  duration: number;
  /** leaves the way it came as the clip ends */
  out?: boolean;
}

/** a moment where the camera leans in on one spot, holds, and eases back */
export interface Focus {
  id: string;
  /** when the lean in starts, in seconds */
  t: number;
  /** seconds it stays close */
  hold: number;
  x: number;
  y: number;
  zoom: number;
}

/** a loop a device keeps doing for the whole clip, on top of its pose */
export type ActKind = "none" | "turntable" | "sway" | "hover" | "wobble" | "breathe" | "reveal";

export type TransitionKind = "cut" | "fade" | "push" | "zoom" | "rise" | "blur";

export interface Anim {
  duration: number;
  fps: 30 | 60;
  move: CameraMove;
  keys: CamKey[];
  /** scroll tall screenshots from top to bottom across the clip */
  scroll: boolean;
  enter: Record<string, Entrance>;
  focus: Focus[];
  act: Record<string, ActKind>;
  /** how this slide hands over to the next when slides play as one video */
  transition: TransitionKind;
}

export interface Slide {
  id: string;
  ratio: string;
  /** canvas size in pixels at 1x */
  w: number;
  h: number;
  bg: Background;
  items: Item[];
  texts: TextItem[];
  fx: SceneFx;
  light: Light;
  watermark: Watermark;
  camera: Camera;
  anim: Anim;
}

export const CAMERA_REST: Camera = { zoom: 1, x: 0.5, y: 0.5, rx: 0, ry: 0, rz: 0 };
