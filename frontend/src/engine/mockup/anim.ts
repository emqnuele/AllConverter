// motion is a pure function of time, so the preview, the scrubber and every exported frame agree
import type { ActKind, Camera, CamKey, Ease, Entrance, Focus, Slide } from "./types";

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function ease(kind: Ease, t: number): number {
  t = clamp01(t);
  switch (kind) {
    case "linear":
      return t;
    case "in":
      return t * t * t;
    case "out":
      return 1 - (1 - t) ** 3;
    case "inOut":
      return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    case "back": {
      const c = 1.70158;
      return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2;
    }
    case "spring":
      // an underdamped spring that settles by the end of the segment
      return 1 - Math.exp(-6 * t) * Math.cos(t * 4.6 * Math.PI);
  }
}

function mixCam(a: Camera, b: Camera, t: number): Camera {
  return { zoom: lerp(a.zoom, b.zoom, t), x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), rx: lerp(a.rx, b.rx, t), ry: lerp(a.ry, b.ry, t), rz: lerp(a.rz, b.rz, t) };
}

function fromKeys(keys: CamKey[], t: number): Camera {
  const ks = [...keys].sort((a, b) => a.t - b.t);
  if (t <= ks[0]!.t) return ks[0]!;
  for (let i = 1; i < ks.length; i++) {
    const b = ks[i]!;
    if (t <= b.t) {
      const a = ks[i - 1]!;
      return mixCam(a, b, ease(b.ease, (t - a.t) / Math.max(1e-6, b.t - a.t)));
    }
  }
  return ks[ks.length - 1]!;
}

/** The camera at `t` seconds: the slide's own framing with the chosen move or keyframes laid over it. */
export function cameraAt(s: Slide, t: number): Camera {
  return withFocus(baseCamera(s, t), s.anim.focus, t);
}

/** seconds a zoom moment takes to lean in, and again to ease back */
export const FOCUS_EASE = 0.75;

/** how far into a zoom moment the camera is at `t`, 0 away to 1 fully close */
export function focusWeight(f: Pick<Focus, "t" | "hold">, t: number): number {
  if (t <= f.t || t >= f.t + f.hold + FOCUS_EASE * 2) return 0;
  if (t < f.t + FOCUS_EASE) return ease("inOut", (t - f.t) / FOCUS_EASE);
  if (t <= f.t + FOCUS_EASE + f.hold) return 1;
  return 1 - ease("inOut", (t - f.t - FOCUS_EASE - f.hold) / FOCUS_EASE);
}

function withFocus(cam: Camera, focus: Focus[] | undefined, t: number): Camera {
  let c = cam;
  for (const f of focus ?? []) {
    const k = focusWeight(f, t);
    if (k <= 0) continue;
    // zoom is blended in log space, so leaning in and easing back feel equally quick
    c = { ...c, zoom: Math.exp(lerp(Math.log(c.zoom), Math.log(Math.max(0.2, f.zoom)), k)), x: lerp(c.x, f.x, k), y: lerp(c.y, f.y, k) };
  }
  return c;
}

function baseCamera(s: Slide, t: number): Camera {
  const base = s.camera;
  const D = Math.max(0.1, s.anim.duration);
  if (s.anim.keys.length >= 2) return fromKeys(s.anim.keys, t);
  const p = clamp01(t / D);
  const d = { zoom: 1, x: 0, y: 0, rx: 0, ry: 0, rz: 0 };
  const wave = Math.sin(p * Math.PI * 2);
  switch (s.anim.move) {
    case "intro": {
      const k = 1 - ease("out", p / 0.7);
      d.zoom = 1 + 0.35 * k;
      d.rx = 22 * k;
      d.y = 0.04 * k;
      break;
    }
    case "outro": {
      const k = ease("in", (p - 0.3) / 0.7);
      d.zoom = 1 + 0.3 * k;
      d.rx = -18 * k;
      break;
    }
    case "kenburns":
      d.zoom = 1 + 0.15 * ease("inOut", p);
      d.x = lerp(-0.02, 0.02, p);
      break;
    case "orbit":
      d.ry = 20 * wave;
      d.rx = 7 * Math.cos(p * Math.PI * 2);
      break;
    case "float":
      d.y = 0.012 * wave;
      d.rz = 1.2 * Math.sin(p * Math.PI * 4);
      d.rx = 4 * Math.cos(p * Math.PI * 2);
      break;
    case "push":
      d.zoom = 1 + 0.28 * ease("inOut", p);
      break;
    case "pan":
      d.zoom = 1.2;
      d.x = lerp(-0.08, 0.08, ease("inOut", p));
      break;
    case "spin":
      d.rz = lerp(-8, 8, ease("inOut", p));
      d.zoom = 1.05;
      break;
    case "swing":
      d.ry = lerp(-24, 24, ease("inOut", p));
      break;
    case "rise": {
      const k = 1 - ease("out", p / 0.8);
      d.y = 0.08 * k;
      d.rx = 26 * k;
      break;
    }
    case "none":
      break;
  }
  return { zoom: base.zoom * d.zoom, x: base.x + d.x, y: base.y + d.y, rx: base.rx + d.rx, ry: base.ry + d.ry, rz: base.rz + d.rz };
}

export interface Pose {
  alpha: number;
  dx: number;
  dy: number;
  scale: number;
  rot: number;
  blur: number;
  /** extra tilt in degrees, for a flip or a device action */
  rx: number;
  ry: number;
  /** how much of a text is typed, 0..1 */
  typed: number;
}

export const REST: Pose = { alpha: 1, dx: 0, dy: 0, scale: 1, rot: 0, blur: 0, rx: 0, ry: 0, typed: 1 };

/** Where something is while it comes in, or leaves at the end; offsets are fractions of the canvas. */
export function poseAt(e: Entrance | undefined, t: number, duration = Infinity): Pose {
  if (!e || e.kind === "none") return REST;
  // leaving is the entrance played backwards from the end, so it mirrors the way in
  if (e.out) t = Math.min(t, duration - t);
  const raw = clamp01((t - e.delay) / Math.max(0.05, e.duration));
  const k = ease("out", raw);
  const inv = 1 - k;
  const p: Pose = { ...REST, alpha: clamp01(raw * 2.2) };
  switch (e.kind) {
    case "fade":
      p.alpha = k;
      break;
    case "rise":
      p.dy = 0.12 * inv;
      break;
    case "drop":
      p.dy = -0.12 * (1 - ease("back", raw));
      p.alpha = clamp01(raw * 3);
      break;
    case "scale":
      p.scale = 0.6 + 0.4 * ease("back", raw);
      break;
    case "slideLeft":
      p.dx = 0.4 * inv;
      break;
    case "slideRight":
      p.dx = -0.4 * inv;
      break;
    case "flip":
      p.ry = 80 * inv;
      break;
    case "spin":
      p.rot = -90 * inv;
      p.scale = 0.7 + 0.3 * k;
      break;
    case "blur":
      p.blur = 24 * inv;
      p.alpha = k;
      break;
    case "typewriter":
      p.alpha = raw > 0 ? 1 : 0;
      p.typed = raw;
      break;
  }
  return p;
}

/**
 * What a device action adds at `t`. Every loop finishes a whole number of cycles in the clip, so a looping video has no seam.
 * `turnable` is false for flat frames, which cannot spin past their perspective limit.
 */
export function actAt(kind: ActKind | undefined, t: number, duration: number, turnable: boolean): Pose {
  if (!kind || kind === "none") return REST;
  const p = (t / Math.max(0.1, duration)) % 1;
  const turn = p * Math.PI * 2;
  const out = { ...REST };
  switch (kind) {
    case "turntable":
      if (turnable) out.ry = 360 * p;
      else out.ry = 22 * Math.sin(turn);
      break;
    case "sway":
      out.ry = 18 * Math.sin(turn);
      break;
    case "hover":
      out.dy = -0.016 * Math.sin(turn * 2);
      out.rx = 3 * Math.cos(turn * 2);
      break;
    case "wobble":
      out.rx = 9 * Math.sin(turn);
      out.ry = 14 * Math.cos(turn);
      break;
    case "breathe":
      out.scale = 1 + 0.035 * Math.sin(turn * 2);
      break;
    case "reveal": {
      // starts turned away and settles on the pose you set
      const k = 1 - ease("out", t / Math.min(1.8, duration * 0.6));
      out.ry = (turnable ? 80 : 55) * k;
      out.rx = 14 * k;
      out.scale = 1 - 0.08 * k;
      break;
    }
  }
  return out;
}

/** two poses at once, such as an entrance over an action */
export function stack(a: Pose, b: Pose): Pose {
  return { alpha: a.alpha * b.alpha, dx: a.dx + b.dx, dy: a.dy + b.dy, scale: a.scale * b.scale, rot: a.rot + b.rot, blur: a.blur + b.blur, rx: a.rx + b.rx, ry: a.ry + b.ry, typed: Math.min(a.typed, b.typed) };
}
