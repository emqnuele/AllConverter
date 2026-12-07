// one function draws a slide at any size and any moment; the preview, thumbnails and every export call it
import { actAt, cameraAt, poseAt, REST, stack, type Pose } from "./anim";
import { STUDIO_SHADERS } from "./bgStudio";
import { MOTION_SHADERS } from "./bgMotion";
import { darken, hexRgb, lighten, rgba, rng } from "./color";
import { FOV, MARGIN, getStudio3D, modelDef } from "./device3d";
import { drawFrame, drawMedia, edgeColor, frameDef, geometry, squircle, type ScreenSource } from "./frames";
import { getGpu, type Corner, type ShaderDef, type WarpLayer } from "./gl";
import { getMedia } from "./media";
import { fontFor } from "../fonts";
import type { Background, Camera, Item, Light, SceneFx, Shape, Slide, TextItem, Watermark } from "./types";

export const SHADERS: ShaderDef[] = [...STUDIO_SHADERS, ...MOTION_SHADERS];
export const shaderDef = (id: string) => SHADERS.find((s) => s.id === id);

type Ctx = CanvasRenderingContext2D;

export interface RenderOpts {
  /** seconds into the slide's clip */
  t: number;
  /** the shaders keep moving, as in the live preview and a video */
  live?: boolean;
  /** an exported video hands over the decoded frame of each clip */
  frameOf?: (mediaId: string) => ScreenSource | null;
  /** cheaper passes while something is being dragged */
  quick?: boolean;
}

/** where each item ended up, in output pixels, for hit testing and handles */
export interface Placed {
  id: string;
  kind: "item" | "text" | "shape";
  /** a shape in front of the devices, so it is picked before them */
  front?: boolean;
  /** picked inside a circle, not its box; `hole` is the empty middle as a share of the radius */
  round?: boolean;
  hole?: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
}

export function sourceOf(id: string | null | undefined, o: RenderOpts): ScreenSource | null {
  if (!id) return null;
  const fromExport = o.frameOf?.(id);
  if (fromExport) return fromExport;
  const m = getMedia(id);
  if (!m) return null;
  if (m.el instanceof HTMLVideoElement && m.el.readyState < 2) return null;
  return { image: m.el, w: m.w, h: m.h };
}

export interface Rendered {
  /** in output pixels, after the camera */
  placed: Placed[];
  /** output pixels back to the slide's own space, for dragging under a zoomed camera */
  inverse: DOMMatrix;
}

export function renderSlide(c: Ctx, s: Slide, W: number, H: number, o: RenderOpts): Rendered {
  const placed: Placed[] = [];
  c.save();
  c.clearRect(0, 0, W, H);
  drawBackground(c, s.bg, W, H, o);
  const cam = cameraAt(s, o.t);
  c.save();
  applyCamera(c, cam, W, H);
  const m = c.getTransform();
  const enter = s.anim.enter;
  const shape = (sh: Shape) => {
    const p = drawShape(c, sh, W, H, o.t, s.anim.duration, o.quick);
    const at = m.transformPoint(new DOMPoint(p.cx, p.cy));
    placed.push({ ...p, cx: at.x, cy: at.y, w: p.w * cam.zoom, h: p.h * cam.zoom, rot: p.rot + cam.rz });
  };
  for (const sh of s.fx.shapes) if (!sh.front) shape(sh);
  for (const it of s.items) {
    if (it.hidden) continue;
    const pose = stack(poseAt(enter[it.id], o.t, s.anim.duration), actAt(s.anim.act?.[it.id], o.t, s.anim.duration, Boolean(modelDef(it.device))));
    const p = drawItem(c, it, s, W, H, cam, pose, o);
    if (p) {
      const at = m.transformPoint(new DOMPoint(p.cx, p.cy));
      placed.push({ ...p, cx: at.x, cy: at.y, w: p.w * cam.zoom, h: p.h * cam.zoom, rot: p.rot + cam.rz });
    }
  }
  for (const sh of s.fx.shapes) if (sh.front) shape(sh);
  c.restore();
  drawOverlay(c, s.fx, W, H);
  drawLight(c, s.light, W, H);
  for (const t of s.texts) {
    const pose = poseAt(enter[t.id], o.t, s.anim.duration);
    const p = drawText(c, t, W, H, pose);
    if (p) placed.push(p);
  }
  drawWatermark(c, s.watermark, W, H);
  c.restore();
  return { placed, inverse: m.inverse() };
}

function applyCamera(c: Ctx, cam: Camera, W: number, H: number) {
  c.translate(W / 2, H / 2);
  c.scale(cam.zoom, cam.zoom);
  c.rotate((cam.rz * Math.PI) / 180);
  c.translate(-cam.x * W, -cam.y * H);
}

// ---------- background ----------

let grainTile: HTMLCanvasElement | null = null;
function grain(): HTMLCanvasElement {
  if (grainTile) return grainTile;
  const t = document.createElement("canvas");
  t.width = t.height = 256;
  const x = t.getContext("2d")!;
  const img = x.createImageData(256, 256);
  const r = rng(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.round(r() * 255);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  grainTile = t;
  return t;
}

export function drawBackground(c: Ctx, bg: Background, W: number, H: number, o: RenderOpts) {
  if (bg.kind === "transparent") return;
  c.save();
  if (bg.blur > 0 && !o.quick) {
    // the blur would pull transparent edges in, so the fill overshoots the canvas
    const pad = bg.blur * Math.max(W, H) * 0.06;
    c.filter = `blur(${pad / 2}px)`;
    c.translate(-pad, -pad);
    fillBackground(c, bg, W + pad * 2, H + pad * 2, o);
  } else fillBackground(c, bg, W, H, o);
  c.restore();
  if (bg.tone) {
    c.fillStyle = bg.tone > 0 ? `rgba(255,255,255,${bg.tone * 0.5})` : `rgba(0,0,0,${-bg.tone * 0.6})`;
    c.fillRect(0, 0, W, H);
  }
  if (bg.noise > 0) {
    c.save();
    c.globalAlpha = bg.noise * 0.22;
    c.globalCompositeOperation = "overlay";
    const pat = c.createPattern(grain(), "repeat")!;
    const k = Math.max(1, Math.max(W, H) / 2400);
    pat.setTransform(new DOMMatrix().scale(k, k));
    c.fillStyle = pat;
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}

function fillBackground(c: Ctx, bg: Background, W: number, H: number, o: RenderOpts) {
  switch (bg.kind) {
    case "solid":
      c.fillStyle = bg.color;
      c.fillRect(0, 0, W, H);
      return;
    case "gradient": {
      const g = bg.gradient;
      let grad: CanvasGradient;
      if (g.type === "radial") grad = c.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
      else if (g.type === "conic") grad = c.createConicGradient((g.angle * Math.PI) / 180, W / 2, H / 2);
      else {
        const a = ((g.angle - 90) * Math.PI) / 180;
        const len = (Math.abs(W * Math.cos(a)) + Math.abs(H * Math.sin(a))) / 2;
        grad = c.createLinearGradient(W / 2 - Math.cos(a) * len, H / 2 - Math.sin(a) * len, W / 2 + Math.cos(a) * len, H / 2 + Math.sin(a) * len);
      }
      for (const [col, at] of g.stops) grad.addColorStop(Math.max(0, Math.min(1, at)), col);
      c.fillStyle = grad;
      c.fillRect(0, 0, W, H);
      return;
    }
    case "image": {
      const src = sourceOf(bg.image, o);
      if (!src) {
        c.fillStyle = bg.color;
        c.fillRect(0, 0, W, H);
        return;
      }
      drawMedia(c, src, { x: 0, y: 0, w: W, h: H }, bg.imageFit, 0.5);
      return;
    }
    case "shader": {
      const def = shaderDef(bg.shader.id);
      const gpu = getGpu();
      if (!def || !gpu) {
        c.fillStyle = bg.shader.colors[0] ?? bg.color;
        c.fillRect(0, 0, W, H);
        return;
      }
      // soft shaders are drawn small and scaled up; it looks the same and costs a fraction
      const res = o.quick ? Math.min(def.res, 0.35) : def.res;
      const cap = gpu.maxTex;
      const k = Math.min(res, cap / W, cap / H);
      const time = bg.shader.time + (o.live ? o.t : 0);
      const look = { colors: bg.shader.colors, params: bg.shader.params, speed: bg.shader.speed, scale: bg.shader.scale };
      const out = gpu.shader(def, look, Math.max(2, Math.round(W * k)), Math.max(2, Math.round(H * k)), time);
      if (!out) {
        c.fillStyle = bg.shader.colors[0] ?? bg.color;
        c.fillRect(0, 0, W, H);
        return;
      }
      c.imageSmoothingQuality = "high";
      c.drawImage(out, 0, 0, W, H);
      return;
    }
  }
}

// ---------- devices ----------

interface Shadow {
  blur: number;
  y: number;
  alpha: number;
  color?: string;
}

function shadowFor(it: Item): Shadow | null {
  const k = it.shadowOpacity;
  switch (it.shadow) {
    case "none":
      return null;
    case "hug":
      return { blur: 0.035, y: 0.018, alpha: 0.5 * k };
    case "spread":
      return { blur: 0.12, y: 0.05, alpha: 0.38 * k };
    case "float":
      return { blur: 0.18, y: 0.14, alpha: 0.32 * k };
    case "adaptive": {
      const pal = getMedia(it.media)?.palette;
      return { blur: 0.14, y: 0.07, alpha: 0.6 * k, color: pal?.[0] ? darken(pal[0], 0.25) : "#000000" };
    }
    case "ambient":
      return { blur: 0.32, y: 0.02, alpha: 0.28 * k };
  }
}

function deg(d: number) {
  return (d * Math.PI) / 180;
}

/** rotates a point the way the 3d devices turn: its own tilt first, then the turn in the picture's plane */
function rotate3(x: number, y: number, z: number, rx: number, ry: number, rz: number): [number, number, number] {
  // three's y points up; the canvas's points down
  let Y = -y;
  let Z = z;
  const cx = Math.cos(deg(rx));
  const sx = Math.sin(deg(rx));
  [Y, Z] = [Y * cx - Z * sx, Y * sx + Z * cx];
  const cy = Math.cos(deg(ry));
  const sy = Math.sin(deg(ry));
  let X = x * cy + Z * sy;
  Z = -x * sy + Z * cy;
  const cz = Math.cos(deg(-rz));
  const sz = Math.sin(deg(-rz));
  [X, Y] = [X * cz - Y * sz, X * sz + Y * cz];
  return [X, -Y, Z];
}

const scratch = new Map<string, HTMLCanvasElement>();
function canvasFor(key: string, w: number, h: number) {
  let c = scratch.get(key);
  if (!c) {
    c = document.createElement("canvas");
    scratch.set(key, c);
  }
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  } else c.getContext("2d")!.clearRect(0, 0, w, h);
  return c;
}

function screenPainter(it: Item, s: Slide, o: RenderOpts) {
  const src = sourceOf(it.media, o);
  const pan = s.anim.scroll && src && it.fit === "cover" ? Math.min(1, Math.max(0, (o.t - 0.4) / Math.max(0.5, s.anim.duration - 0.8))) : it.pan;
  return {
    src,
    pan,
    paint: (cc: CanvasRenderingContext2D, w: number, h: number) => drawMedia(cc, src, { x: 0, y: 0, w, h }, it.fit, pan),
  };
}

function drawItem(c: Ctx, it: Item, s: Slide, W: number, H: number, cam: Camera, pose: Pose, o: RenderOpts): Placed | null {
  const px = it.size * Math.min(W, H) * pose.scale;
  if (px < 2) return null;
  const cx = (it.x + pose.dx) * W;
  const cy = (it.y + pose.dy) * H;
  const turnable = Boolean(modelDef(it.device));
  // a flat frame is a picture in perspective, so motion never turns it past edge-on
  const lim = (v: number, m: number) => (turnable ? v : Math.max(-m, Math.min(m, v)));
  const rx = lim(it.rx + cam.rx + pose.rx, 80);
  const ry = lim(it.ry + cam.ry + pose.ry, 80);
  const rz = it.rotate + pose.rot;
  const alpha = it.opacity * pose.alpha;
  if (alpha <= 0.001) return null;

  let img: CanvasImageSource | null = null;
  let dw = 0;
  let dh = 0;
  let box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  let hitW = px;
  let hitH = px;

  const model = modelDef(it.device);
  if (model) {
    const studio = getStudio3D();
    if (studio.status(model.id) !== "ready") {
      // a soft slab where the model will appear, so the layout reads while it loads
      c.save();
      c.globalAlpha = 0.16 * alpha;
      c.fillStyle = "#808080";
      c.beginPath();
      squircle(c, cx - px * 0.24, cy - px / 2, px * 0.48, px, px * 0.07);
      c.fill();
      c.restore();
      return { id: it.id, kind: "item", cx, cy, w: px * 0.48, h: px, rot: rz };
    }
    const sp = screenPainter(it, s, o);
    const media = getMedia(it.media);
    const paintKey = `${it.media ?? "-"}|${it.fit}|${sp.pan.toFixed(4)}|${media?.kind === "video" || o.frameOf ? o.t : 0}`;
    const r = studio.render({ model: model.id, variant: it.variant, paint: sp.paint, paintKey, rx, ry, rz, landscape: it.landscape, px, glare: it.glare * 0.6 });
    if (!r) return null;
    const k = 1 / r.scale;
    dw = r.canvas.width * k;
    dh = r.canvas.height * k;
    img = r.canvas;
    box = { x0: cx - dw / 2 + r.bounds.x0 * k, y0: cy - dh / 2 + r.bounds.y0 * k, x1: cx - dw / 2 + r.bounds.x1 * k, y1: cy - dh / 2 + r.bounds.y1 * k };
    hitW = box.x1 - box.x0;
    hitH = box.y1 - box.y0;
    // the 3d render has already turned the device, so it is drawn straight
    drawWithEffects(c, it, img, cx - dw / 2, cy - dh / 2, dw, dh, box, alpha, pose, cam);
    return { id: it.id, kind: "item", cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, w: hitW, h: hitH, rot: 0 };
  }

  const def = frameDef(it.device);
  if (!def) return null;
  const sp = screenPainter(it, s, o);
  const aspect = sp.src ? sp.src.w / sp.src.h : null;
  const g = geometry(def, it.variant, aspect, it.radius);
  const k = px / Math.max(g.w, g.h);
  const fw = Math.max(1, Math.round(g.w * k));
  const fh = Math.max(1, Math.round(g.h * k));
  const flat = canvasFor(`flat:${it.id}`, fw, fh);
  const fc = flat.getContext("2d")!;
  drawFrame(fc, def, {
    variant: it.variant,
    geom: g,
    k,
    glare: it.glare,
    browser: it.browser,
    screen: (cc, rect) => drawMedia(cc, sp.src, rect, it.fit, sp.pan),
  });
  hitW = fw;
  hitH = fh;

  const tilted = Math.abs(rx) > 0.05 || Math.abs(ry) > 0.05;
  if (!tilted) {
    c.save();
    c.translate(cx, cy);
    c.rotate(deg(rz));
    box = { x0: -fw / 2, y0: -fh / 2, x1: fw / 2, y1: fh / 2 };
    drawWithEffects(c, it, flat, -fw / 2, -fh / 2, fw, fh, box, alpha, pose, cam);
    c.restore();
    return { id: it.id, kind: "item", cx, cy, w: fw, h: fh, rot: rz };
  }

  // a flat frame in perspective: the same lens as the 3d devices, with a slab of thickness behind it
  const f = (px * MARGIN) / 2 / Math.tan(deg(FOV / 2));
  const thick = it.depth * 0.035 * px;
  const project = (x: number, y: number, z: number): Corner => {
    const [X, Y, Z] = rotate3(x, y, z, rx, ry, rz);
    const q = (f - Z) / f;
    return [X / q, Y / q, q];
  };
  const quad = (z: number) =>
    [project(-fw / 2, -fh / 2, z), project(fw / 2, -fh / 2, z), project(fw / 2, fh / 2, z), project(-fw / 2, fh / 2, z)] as [Corner, Corner, Corner, Corner];
  const front = quad(0);
  const steps = thick > 0.5 ? Math.min(40, Math.ceil(thick)) : 0;
  const layers: { corners: [Corner, Corner, Corner, Corner]; tint?: [number, number, number, number] }[] = [];
  const [er, eg, eb] = hexRgb(edgeColor(def, it.variant)).map((v) => v / 255) as [number, number, number];
  for (let i = steps; i >= 1; i--) {
    const shade = 0.75 + 0.25 * (1 - i / steps);
    layers.push({ corners: quad(-thick * (i / steps)), tint: [er * shade, eg * shade, eb * shade, 1] });
  }
  layers.push({ corners: front });
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of layers)
    for (const [x, y] of l.corners) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  const gpu = getGpu();
  const ow = Math.ceil(x1 - x0) + 4;
  const oh = Math.ceil(y1 - y0) + 4;
  if (!gpu || ow > gpu.maxTex || oh > gpu.maxTex) return null;
  const shifted: WarpLayer[] = layers.map((l) => ({ ...l, corners: l.corners.map(([x, y, q]) => [x - x0 + 2, y - y0 + 2, q]) as [Corner, Corner, Corner, Corner] }));
  const warped = gpu.warp(flat, shifted, ow, oh);
  if (!warped) return null;
  // the gpu canvas is shared with the backgrounds, so the result is copied out before anything else draws
  const copy = canvasFor(`warp:${it.id}`, ow, oh);
  copy.getContext("2d")!.drawImage(warped, 0, 0);
  const dx = cx + x0 - 2;
  const dy = cy + y0 - 2;
  box = { x0: cx + x0, y0: cy + y0, x1: cx + x1, y1: cy + y1 };
  drawWithEffects(c, it, copy, dx, dy, ow, oh, box, alpha, pose, cam);
  return { id: it.id, kind: "item", cx: (box.x0 + box.x1) / 2, cy: (box.y0 + box.y1) / 2, w: box.x1 - box.x0, h: box.y1 - box.y0, rot: 0 };
}

function drawWithEffects(c: Ctx, it: Item, img: CanvasImageSource, x: number, y: number, w: number, h: number, box: { x0: number; y0: number; x1: number; y1: number }, alpha: number, pose: Pose, cam: Camera) {
  const size = Math.max(box.x1 - box.x0, box.y1 - box.y0);
  if (it.reflection > 0) {
    // the mirror image sits on the floor line under the device and fades away from it
    const rh = Math.min(h, (box.y1 - box.y0) * 0.6);
    const tmp = canvasFor(`refl:${it.id}`, Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(rh)));
    const tc = tmp.getContext("2d")!;
    tc.setTransform(1, 0, 0, -1, 0, box.y1 - y);
    tc.drawImage(img, 0, 0, w, h);
    tc.resetTransform();
    tc.globalCompositeOperation = "destination-in";
    const gr = tc.createLinearGradient(0, 0, 0, rh);
    gr.addColorStop(0, `rgba(0,0,0,${0.55 * it.reflection})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    tc.fillStyle = gr;
    tc.fillRect(0, 0, tmp.width, rh);
    tc.globalCompositeOperation = "source-over";
    c.save();
    c.globalAlpha = alpha;
    c.drawImage(tmp, x, box.y1 + size * 0.004);
    c.restore();
  }
  c.save();
  c.globalAlpha = alpha;
  if (pose.blur > 0) c.filter = `blur(${pose.blur * cam.zoom}px)`;
  const sh = shadowFor(it);
  if (sh && sh.alpha > 0) {
    // canvas shadows ignore the transform, so they are scaled by the camera's zoom by hand
    const m = c.getTransform();
    const z = Math.hypot(m.a, m.b);
    c.shadowColor = rgba(sh.color ?? "#000000", Math.min(1, sh.alpha));
    c.shadowBlur = sh.blur * size * z;
    c.shadowOffsetY = sh.y * size * z;
  }
  c.drawImage(img, x, y, w, h);
  c.restore();
}

// ---------- shapes ----------

export function drawShape(c: Ctx, sh: Shape, W: number, H: number, t = 0, duration = 1, quick = false): Placed {
  const s = sh.size * Math.min(W, H);
  const [a, b] = sh.colors;
  // each shape drifts on its own phase, a whole number of times per clip so loops have no seam
  const phase = seedOf(sh.id);
  const p = sh.float ? ((t / Math.max(0.1, duration)) + phase) * Math.PI * 2 : 0;
  const cx = sh.x * W;
  const cy = sh.y * H + (sh.float ? Math.sin(p) * Math.min(W, H) * 0.014 : 0);
  const rot = sh.rotate + (sh.float ? Math.sin(p + 1.3) * 5 : 0);
  const round = sh.kind === "sphere" || sh.kind === "ring" || sh.kind === "torus" || sh.kind === "blob" || sh.kind === "star";
  const placed: Placed = { id: sh.id, kind: "shape", front: sh.front, cx, cy, w: s, h: s, rot, round, hole: sh.kind === "ring" ? 0.7 : sh.kind === "torus" ? 0.3 : 0 };
  if (s >= 2 && drawShape3D(c, sh, s, cx, cy, rot, sh.float ? Math.sin(p + 0.7) * 14 : 0, phase, quick)) return placed;
  c.save();
  c.globalAlpha = sh.opacity ?? 1;
  c.translate(cx, cy);
  c.rotate(deg(rot));
  if (sh.blur > 0) c.filter = `blur(${sh.blur * s * 0.15}px)`;
  const r = s / 2;
  const ball = (x: number, y: number, rad: number) => {
    const g = c.createRadialGradient(x - rad * 0.35, y - rad * 0.4, rad * 0.05, x, y, rad);
    g.addColorStop(0, lighten(a, 0.55));
    g.addColorStop(0.45, a);
    g.addColorStop(1, darken(b, 0.35));
    return g;
  };
  switch (sh.kind) {
    case "sphere":
      c.fillStyle = ball(0, 0, r);
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.fill();
      break;
    case "torus":
    case "ring": {
      const w = sh.kind === "torus" ? r * 0.42 : r * 0.14;
      const g = c.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, lighten(a, 0.4));
      g.addColorStop(0.5, a);
      g.addColorStop(1, darken(b, 0.3));
      c.strokeStyle = g;
      c.lineWidth = w;
      c.beginPath();
      c.ellipse(0, 0, r - w / 2, (r - w / 2) * (sh.kind === "torus" ? 0.62 : 1), 0, 0, Math.PI * 2);
      c.stroke();
      break;
    }
    case "cube": {
      const face = (pts: [number, number][], col: string) => {
        c.beginPath();
        pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
        c.closePath();
        c.fillStyle = col;
        c.fill();
      };
      const q = r * 0.87;
      face([[0, -r], [q, -r / 2], [0, 0], [-q, -r / 2]], lighten(a, 0.35));
      face([[-q, -r / 2], [0, 0], [0, r], [-q, r / 2]], a);
      face([[q, -r / 2], [0, 0], [0, r], [q, r / 2]], darken(b, 0.25));
      break;
    }
    case "pill":
    case "capsule": {
      const w = sh.kind === "pill" ? r * 2 : r * 0.8;
      const hh = sh.kind === "pill" ? r * 0.8 : r * 2;
      const g = c.createLinearGradient(0, -hh / 2, 0, hh / 2);
      g.addColorStop(0, lighten(a, 0.4));
      g.addColorStop(0.5, a);
      g.addColorStop(1, darken(b, 0.3));
      c.fillStyle = g;
      c.beginPath();
      c.roundRect(-w / 2, -hh / 2, w, hh, Math.min(w, hh) / 2);
      c.fill();
      break;
    }
    case "blob": {
      // seeded by the shape itself, so resizing or turning it never changes its outline
      const rand = rng(Math.round(phase * 1e6));
      const n = 7;
      const pts = Array.from({ length: n }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        const rr = r * (0.75 + rand() * 0.25);
        return [Math.cos(t) * rr, Math.sin(t) * rr] as const;
      });
      c.beginPath();
      for (let i = 0; i < n; i++) {
        const p0 = pts[i]!;
        const p1 = pts[(i + 1) % n]!;
        const mx = (p0[0] + p1[0]) / 2;
        const my = (p0[1] + p1[1]) / 2;
        if (i === 0) c.moveTo((pts[n - 1]![0] + p0[0]) / 2, (pts[n - 1]![1] + p0[1]) / 2);
        c.quadraticCurveTo(p0[0], p0[1], mx, my);
      }
      c.closePath();
      c.fillStyle = ball(0, 0, r);
      c.fill();
      break;
    }
    case "cone": {
      const g = c.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, darken(b, 0.3));
      g.addColorStop(0.35, lighten(a, 0.35));
      g.addColorStop(1, darken(a, 0.2));
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(r * 0.7, r * 0.75);
      c.ellipse(0, r * 0.75, r * 0.7, r * 0.2, 0, 0, Math.PI);
      c.closePath();
      c.fill();
      break;
    }
    case "star": {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const t = (i / 10) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? r * 0.45 : r;
        c.lineTo(Math.cos(t) * rr, Math.sin(t) * rr);
      }
      c.closePath();
      c.fillStyle = ball(0, 0, r);
      c.fill();
      break;
    }
    case "wave": {
      const g = c.createLinearGradient(-r, 0, r, 0);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      c.strokeStyle = g;
      c.lineWidth = r * 0.22;
      c.lineCap = "round";
      c.beginPath();
      for (let i = 0; i <= 60; i++) {
        const x = -r + (i / 60) * r * 2;
        const y = Math.sin((i / 60) * Math.PI * 3) * r * 0.3;
        if (i) c.lineTo(x, y);
        else c.moveTo(x, y);
      }
      c.stroke();
      break;
    }
  }
  c.restore();
  return placed;
}

// rendered shapes by everything that changes their picture, so a still redraw never goes back to the gpu
const shapeCache = new Map<string, HTMLCanvasElement>();

function drawShape3D(c: Ctx, sh: Shape, s: number, cx: number, cy: number, rot: number, bob: number, seed: number, quick: boolean): boolean {
  let studio;
  try {
    studio = getStudio3D();
  } catch {
    return false;
  }
  // while dragging, half the pixels are plenty and keep the canvas responsive
  const px = Math.round(quick ? s * 0.6 : s);
  const finish = sh.finish ?? "gloss";
  const rx = sh.rx ?? 0;
  const ry = (sh.ry ?? 0) + bob;
  const key = `${sh.kind}|${finish}|${sh.colors.join()}|${sh.kind === "blob" ? seed.toFixed(6) : ""}|${rx.toFixed(1)}|${ry.toFixed(1)}|${rot.toFixed(1)}|${px}`;
  let img = shapeCache.get(key);
  if (img) {
    shapeCache.delete(key);
    shapeCache.set(key, img);
  } else {
    const r = studio.renderShape({ kind: sh.kind, finish, colors: sh.colors, seed, rx, ry, rz: rot, px });
    img = document.createElement("canvas");
    img.width = r.size;
    img.height = r.size;
    img.getContext("2d")!.drawImage(r.canvas, 0, 0);
    // a floating shape changes every frame, so it is drawn but not kept
    if (!sh.float && px < 1400) {
      shapeCache.set(key, img);
      if (shapeCache.size > 32) shapeCache.delete(shapeCache.keys().next().value!);
    }
  }
  const size = s * 1.2;
  c.save();
  c.globalAlpha = sh.opacity ?? 1;
  if (sh.blur > 0) c.filter = `blur(${sh.blur * s * 0.15}px)`;
  // a soft shadow underneath grounds it in the scene; a blurred shape is out of focus, so its shadow fades with it
  const shade = finish === "glass" ? 0.12 : 0.26;
  c.shadowColor = `rgba(0,0,0,${shade * Math.max(0, 1 - sh.blur * 2)})`;
  c.shadowBlur = s * 0.12;
  c.shadowOffsetY = s * 0.07;
  c.drawImage(img, cx - size / 2, cy - size / 2, size, size);
  c.restore();
  return true;
}

/** a steady number in 0..1 from an id */
function seedOf(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

// ---------- shadow overlays and light ----------

const overlayCache = new Map<string, HTMLCanvasElement>();

function overlayPattern(fx: SceneFx, W: number, H: number): HTMLCanvasElement {
  // drawn small and blurred: a shadow cast through a window is soft anyway
  const k = Math.min(1, 900 / Math.max(W, H));
  const w = Math.max(2, Math.round(W * k));
  const h = Math.max(2, Math.round(H * k));
  const key = `${fx.overlay}|${fx.overlayAngle}|${fx.overlayScale}|${w}x${h}`;
  const hit = overlayCache.get(key);
  if (hit) return hit;
  if (overlayCache.size > 8) overlayCache.clear();
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const c = cv.getContext("2d")!;
  const S = Math.max(w, h) * fx.overlayScale;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, w, h);
  c.filter = `blur(${Math.max(1, S * 0.012)}px)`;
  c.translate(w / 2, h / 2);
  c.rotate(deg(fx.overlayAngle));
  c.fillStyle = "#000";
  const span = Math.hypot(w, h);
  const r = rng(11);
  switch (fx.overlay) {
    case "blinds":
      for (let y = -span; y < span; y += S * 0.09) c.fillRect(-span, y, span * 2, S * 0.045);
      break;
    case "window": {
      const fw = S * 0.5;
      c.fillRect(-span, -span, span * 2, span * 2);
      c.globalCompositeOperation = "destination-out";
      for (const [x, y] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) c.fillRect(x! * fw * 0.52 + fw * 0.02, y! * fw * 0.52 + fw * 0.02, fw * 0.48, fw * 0.48);
      c.globalCompositeOperation = "source-over";
      break;
    }
    case "arch": {
      c.fillRect(-span, -span, span * 2, span * 2);
      c.globalCompositeOperation = "destination-out";
      const aw = S * 0.32;
      c.beginPath();
      c.moveTo(-aw / 2, S * 0.4);
      c.lineTo(-aw / 2, -S * 0.1);
      c.arc(0, -S * 0.1, aw / 2, Math.PI, 0);
      c.lineTo(aw / 2, S * 0.4);
      c.closePath();
      c.fill();
      c.globalCompositeOperation = "source-over";
      c.fillRect(-aw * 0.02, -S * 0.3, aw * 0.04, S * 0.7);
      c.fillRect(-aw / 2, S * 0.05, aw, aw * 0.04);
      break;
    }
    case "leaves":
      for (let i = 0; i < 70; i++) {
        c.save();
        c.translate((r() - 0.5) * span, (r() - 0.5) * span);
        c.rotate(r() * Math.PI);
        c.beginPath();
        c.ellipse(0, 0, S * (0.03 + r() * 0.05), S * (0.012 + r() * 0.015), 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
      break;
    case "palm":
      for (let i = 0; i < 9; i++) {
        c.save();
        c.translate(-S * 0.5, -S * 0.5);
        c.rotate((i / 9) * Math.PI * 0.6 + 0.1);
        c.lineWidth = S * 0.006;
        c.strokeStyle = "#000";
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(S * 0.4, S * 0.05, S * 0.85, S * 0.2);
        c.stroke();
        for (let j = 1; j < 24; j++) {
          const t = j / 24;
          const x = S * 0.85 * t;
          const y = S * 0.2 * t * t;
          c.save();
          c.translate(x, y);
          c.rotate(0.9);
          c.fillRect(0, 0, S * 0.11 * (1 - t * 0.6), S * 0.008);
          c.rotate(-1.8);
          c.fillRect(0, 0, S * 0.11 * (1 - t * 0.6), S * 0.008);
          c.restore();
        }
        c.restore();
      }
      break;
    case "lattice":
      c.lineWidth = S * 0.018;
      c.strokeStyle = "#000";
      for (let x = -span; x < span; x += S * 0.12) {
        c.beginPath();
        c.moveTo(x, -span);
        c.lineTo(x + span, span);
        c.moveTo(x, -span);
        c.lineTo(x - span, span);
        c.stroke();
      }
      break;
    case "grid":
      c.lineWidth = S * 0.012;
      c.strokeStyle = "#000";
      for (let x = -span; x < span; x += S * 0.1) {
        c.beginPath();
        c.moveTo(x, -span);
        c.lineTo(x, span);
        c.moveTo(-span, x);
        c.lineTo(span, x);
        c.stroke();
      }
      break;
    case "ripples":
      c.lineWidth = S * 0.01;
      c.strokeStyle = "#000";
      for (let i = 0; i < 26; i++) {
        c.beginPath();
        const cx0 = (r() - 0.5) * span * 0.8;
        const cy0 = (r() - 0.5) * span * 0.8;
        for (let rr = S * 0.02; rr < S * 0.25; rr += S * 0.035) {
          c.moveTo(cx0 + rr, cy0);
          c.ellipse(cx0, cy0, rr, rr * 0.55, 0, 0, Math.PI * 2);
        }
        c.stroke();
      }
      break;
    case "none":
      break;
  }
  overlayCache.set(key, cv);
  return cv;
}

function drawOverlay(c: Ctx, fx: SceneFx, W: number, H: number) {
  if (fx.overlay === "none" || fx.overlayOpacity <= 0) return;
  const pat = overlayPattern(fx, W, H);
  c.save();
  c.globalAlpha = fx.overlayOpacity;
  if (fx.overlayBlend === "screen") {
    // light falling through: the pattern's gaps become the bright parts
    c.globalCompositeOperation = "screen";
    c.filter = "invert(1)";
  } else c.globalCompositeOperation = "multiply";
  c.drawImage(pat, 0, 0, W, H);
  c.restore();
}

function drawLight(c: Ctx, l: Light, W: number, H: number) {
  if (l.kind === "none" || l.intensity <= 0) return;
  const S = Math.max(W, H);
  const x = l.x * W;
  const y = l.y * H;
  const R = l.size * S;
  const I = l.intensity;
  c.save();
  c.translate(x, y);
  c.rotate(deg(l.rotate));
  c.scale(1, 1 - l.shape * 0.85);
  c.translate(-x, -y);
  const radial = (stops: [string, number][], op: GlobalCompositeOperation) => {
    const g = c.createRadialGradient(x, y, 0, x, y, R);
    for (const [col, at] of stops) g.addColorStop(at, col);
    c.globalCompositeOperation = op;
    c.fillStyle = g;
    c.fillRect(-S * 2, -S * 2, S * 5, S * 5);
  };
  switch (l.kind) {
    case "portrait":
      radial([[`rgba(255,244,228,${0.55 * I})`, 0], [`rgba(255,236,214,${0.18 * I})`, 0.5], ["rgba(255,236,214,0)", 1]], "soft-light");
      radial([[`rgba(255,250,240,${0.25 * I})`, 0], ["rgba(255,250,240,0)", 0.7]], "screen");
      break;
    case "spotlight":
      radial([[`rgba(255,255,255,${0.5 * I})`, 0], [`rgba(255,255,255,${0.12 * I})`, 0.55], ["rgba(255,255,255,0)", 1]], "screen");
      c.resetTransform();
      c.globalCompositeOperation = "multiply";
      {
        const g = c.createRadialGradient(x, y, R * 0.3, x, y, R * 1.6);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(1, `rgba(0,0,0,${0.75 * I})`);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      }
      break;
    case "prism": {
      c.globalCompositeOperation = "screen";
      const g = c.createLinearGradient(x - R, y, x + R, y);
      ["#ff004c", "#ff9900", "#ffee00", "#33ff66", "#00c8ff", "#6a00ff"].forEach((col, i, all) => g.addColorStop(i / (all.length - 1), rgba(col, 0.32 * I)));
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(x, y, R, R * 0.12, 0, 0, Math.PI * 2);
      c.filter = `blur(${R * 0.06}px)`;
      c.fill();
      break;
    }
    case "cinema":
      c.resetTransform();
      c.globalCompositeOperation = "soft-light";
      {
        const g = c.createLinearGradient(0, 0, W, H);
        g.addColorStop(0, `rgba(0,140,160,${0.6 * I})`);
        g.addColorStop(1, `rgba(255,130,40,${0.6 * I})`);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      }
      break;
    case "stage":
      c.globalCompositeOperation = "screen";
      c.filter = `blur(${S * 0.02}px)`;
      for (let i = -2; i <= 2; i++) {
        const bx = x + i * R * 0.45;
        const g = c.createLinearGradient(bx, y - R, bx, y + R * 1.5);
        g.addColorStop(0, `rgba(255,255,255,${0.35 * I})`);
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        c.beginPath();
        c.moveTo(bx - R * 0.04, y - R);
        c.lineTo(bx + R * 0.04, y - R);
        c.lineTo(bx + R * 0.22 + i * R * 0.1, y + R * 1.5);
        c.lineTo(bx - R * 0.22 + i * R * 0.1, y + R * 1.5);
        c.closePath();
        c.fill();
      }
      break;
    case "sunset":
      radial([[`rgba(255,120,40,${0.55 * I})`, 0], [`rgba(255,70,120,${0.25 * I})`, 0.55], ["rgba(255,70,120,0)", 1]], "soft-light");
      radial([[`rgba(255,190,120,${0.3 * I})`, 0], ["rgba(255,190,120,0)", 0.6]], "screen");
      break;
    case "neon":
      c.resetTransform();
      c.globalCompositeOperation = "screen";
      {
        const g1 = c.createRadialGradient(0, H, 0, 0, H, S * 0.7);
        g1.addColorStop(0, `rgba(255,0,200,${0.45 * I})`);
        g1.addColorStop(1, "rgba(255,0,200,0)");
        c.fillStyle = g1;
        c.fillRect(0, 0, W, H);
        const g2 = c.createRadialGradient(W, 0, 0, W, 0, S * 0.7);
        g2.addColorStop(0, `rgba(0,220,255,${0.45 * I})`);
        g2.addColorStop(1, "rgba(0,220,255,0)");
        c.fillStyle = g2;
        c.fillRect(0, 0, W, H);
      }
      break;
    case "vignette":
      c.resetTransform();
      c.globalCompositeOperation = "multiply";
      {
        const g = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
        g.addColorStop(0, "rgba(255,255,255,1)");
        g.addColorStop(1, `rgba(0,0,0,${0.85 * I})`);
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      }
      break;
  }
  c.restore();
  if (l.noise > 0) {
    c.save();
    c.globalAlpha = l.noise * 0.15;
    c.globalCompositeOperation = "overlay";
    c.fillStyle = c.createPattern(grain(), "repeat")!;
    c.fillRect(0, 0, W, H);
    c.restore();
  }
}

// ---------- text ----------

function wrap(c: Ctx, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/);
    let line = "";
    for (const w of words) {
      const next = line + w;
      if (line.trim() && c.measureText(next).width > max) {
        out.push(line.trimEnd());
        line = w.trimStart();
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

export function drawText(c: Ctx, t: TextItem, W: number, H: number, pose: Pose = REST): Placed | null {
  const raw = t.upper ? t.text.toUpperCase() : t.text;
  const text = pose.typed < 1 ? raw.slice(0, Math.round(raw.length * pose.typed)) : raw;
  // size is the cap height; most faces' caps are about seven tenths of the em
  const px = (t.size * H) / 0.7;
  const maxW = t.width * W;
  c.save();
  c.font = fontFor(t.font, t.weight, px, t.italic);
  (c as Ctx & { letterSpacing?: string }).letterSpacing = `${t.tracking * px}px`;
  const lines = wrap(c, text, maxW);
  const lh = px * t.leading;
  const widths = lines.map((l) => c.measureText(l).width);
  const bw = Math.max(1, ...widths, maxW * 0.05);
  const bh = lh * lines.length;
  const cx = (t.x + pose.dx) * W;
  const cy = (t.y + pose.dy) * H;
  c.globalAlpha = t.opacity * pose.alpha;
  if (pose.blur > 0) c.filter = `blur(${pose.blur}px)`;
  c.translate(cx, cy);
  c.rotate(deg(t.rotate + pose.rot));
  c.scale(pose.scale, pose.scale);
  const left = t.align === "left" ? -maxW / 2 : t.align === "right" ? maxW / 2 - bw : -bw / 2;
  if (t.pill) {
    const padX = px * 0.55;
    const padY = px * 0.28;
    c.fillStyle = t.pill;
    c.beginPath();
    c.roundRect(left - padX, -bh / 2 - padY, bw + padX * 2, bh + padY * 2, Math.min(bh / 2 + padY, px));
    c.fill();
  }
  if (t.color2) {
    const g = c.createLinearGradient(left, -bh / 2, left + bw, bh / 2);
    g.addColorStop(0, t.color);
    g.addColorStop(1, t.color2);
    c.fillStyle = g;
  } else c.fillStyle = t.color;
  if (t.shadow > 0) {
    c.shadowColor = `rgba(0,0,0,${0.45 * t.shadow})`;
    c.shadowBlur = px * 0.35 * t.shadow * Math.hypot(c.getTransform().a, c.getTransform().b);
    c.shadowOffsetY = px * 0.08 * t.shadow;
  }
  c.textBaseline = "middle";
  c.textAlign = "left";
  lines.forEach((l, i) => {
    const w = widths[i]!;
    const x = t.align === "left" ? -maxW / 2 : t.align === "right" ? maxW / 2 - w : -w / 2;
    c.fillText(l, x, -bh / 2 + lh * (i + 0.5));
  });
  c.restore();
  return { id: t.id, kind: "text", cx, cy, w: t.align === "center" ? bw : maxW, h: bh, rot: t.rotate };
}

// ---------- watermark ----------

function drawWatermark(c: Ctx, wm: Watermark, W: number, H: number) {
  if (!wm.on || !wm.text.trim()) return;
  const S = Math.min(W, H);
  const px = wm.size * S;
  c.save();
  c.font = fontFor("sans", 600, px);
  const tw = c.measureText(wm.text).width;
  const padX = wm.style === "badge" || wm.style === "glass" ? px * 0.7 : 0;
  const padY = wm.style === "badge" || wm.style === "glass" ? px * 0.45 : 0;
  const bw = tw + padX * 2;
  const bh = px + padY * 2;
  const inset = wm.inset * S;
  const x = wm.pos.endsWith("l") ? inset : wm.pos.endsWith("r") ? W - inset - bw : (W - bw) / 2;
  const y = wm.pos.startsWith("t") ? inset : H - inset - bh;
  const light = wm.theme === "light";
  if (wm.style === "badge" || wm.style === "glass") {
    c.fillStyle = wm.style === "badge" ? (light ? "#ffffff" : "#111114") : light ? "rgba(255,255,255,0.28)" : "rgba(0,0,0,0.32)";
    c.beginPath();
    c.roundRect(x, y, bw, bh, bh / 2);
    c.fill();
    if (wm.style === "glass") {
      c.strokeStyle = light ? "rgba(255,255,255,0.6)" : "rgba(255,255,255,0.18)";
      c.lineWidth = Math.max(1, px * 0.06);
      c.stroke();
    }
  }
  if (wm.style === "shadow") {
    c.shadowColor = "rgba(0,0,0,0.45)";
    c.shadowBlur = px * 0.5;
  }
  c.fillStyle = wm.style === "badge" ? (light ? "#111114" : "#ffffff") : light ? "rgba(255,255,255,0.92)" : "rgba(0,0,0,0.85)";
  c.textBaseline = "middle";
  c.fillText(wm.text, x + padX, y + bh / 2);
  c.restore();
}
