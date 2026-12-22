// the flat frames (screenshot, browser, window) are interface chrome, drawn as vectors so they stay sharp at any size
import { darken, lighten, luma } from "./color";
import type { BrowserBar, Fit } from "./types";

export type FrameKind = "browser" | "screenshot" | "window";

export interface Variant {
  id: string;
  label: string;
  color: string;
  accent?: string;
}

export interface FrameDef {
  id: string;
  label: string;
  kind: FrameKind;
  screen: [number, number];
  variants: Variant[];
}

export const FRAMES: FrameDef[] = [
  {
    id: "screenshot",
    label: "Screenshot",
    kind: "screenshot",
    screen: [1600, 1000],
    variants: [
      { id: "default", label: "Default", color: "#ffffff" },
      { id: "glass-light", label: "Glass Light", color: "#ffffff" },
      { id: "glass-dark", label: "Glass Dark", color: "#101114" },
      { id: "liquid", label: "Liquid Glass", color: "#ffffff" },
      { id: "inset-light", label: "Inset Light", color: "#f4f5f7" },
      { id: "inset-dark", label: "Inset Dark", color: "#17181c" },
      { id: "metal", label: "Metal", color: "#c9ccd1" },
      { id: "bezel", label: "Bezel", color: "#0b0b0d" },
      { id: "stack", label: "Stacked", color: "#ffffff" },
      { id: "outline", label: "Outline", color: "#ffffff" },
      { id: "polaroid", label: "Polaroid", color: "#fbfaf7" },
    ],
  },
  {
    id: "browser",
    label: "Browser",
    kind: "browser",
    screen: [1600, 1000],
    variants: [
      { id: "safari-light", label: "Safari Light", color: "#f6f6f7" },
      { id: "safari-dark", label: "Safari Dark", color: "#2a2a2d" },
      { id: "chrome-light", label: "Chrome Light", color: "#dee3ea" },
      { id: "chrome-dark", label: "Chrome Dark", color: "#1f2023" },
      { id: "arc-light", label: "Arc Light", color: "#c9d6f2", accent: "#e9c9f0" },
      { id: "arc-dark", label: "Arc Dark", color: "#2a2340", accent: "#1c2b3f" },
      { id: "minimal-light", label: "Minimal Light", color: "#ffffff" },
      { id: "minimal-dark", label: "Minimal Dark", color: "#18191c" },
    ],
  },
  {
    id: "window",
    label: "Desktop Window",
    kind: "window",
    screen: [1600, 1000],
    variants: [
      { id: "light", label: "Light", color: "#ececee" },
      { id: "dark", label: "Dark", color: "#2b2b2e" },
      { id: "glass", label: "Glass", color: "#ffffff" },
    ],
  },
];

export const frameDef = (id: string): FrameDef | undefined => FRAMES.find((d) => d.id === id);
export const variantOf = (d: { variants: Variant[] }, id: string): Variant => d.variants.find((v) => v.id === id) ?? d.variants[0]!;

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Geometry {
  w: number;
  h: number;
  screen: Rect;
  screenRadius: number;
}

const clampAspect = (a: number) => Math.min(4, Math.max(0.2, a));

/** Measures a frame; it follows the media's shape. */
export function geometry(d: FrameDef, variantId: string, mediaAspect: number | null, radius: number): Geometry {
  const [sw0, sh0] = d.screen;
  switch (d.kind) {
    case "browser":
    case "window": {
      const sw = 1000;
      const a = clampAspect(mediaAspect ?? sw0 / sh0);
      const sh = sw / a;
      const variant = variantId;
      const arc = variant.startsWith("arc");
      const minimal = variant.startsWith("minimal");
      const chrome = d.kind === "window" ? 34 : arc ? 30 : minimal ? 30 : variant.startsWith("chrome") ? 78 : 50;
      const pad = arc ? 9 : 0;
      return { w: sw + pad * 2, h: sh + chrome + pad, screen: { x: pad, y: chrome, w: sw, h: sh }, screenRadius: arc ? 9 : 0 };
    }
    case "screenshot": {
      const sw = 1000;
      const a = clampAspect(mediaAspect ?? sw0 / sh0);
      const sh = sw / a;
      const p = SCREENSHOT_PAD[variantId] ?? 0;
      const pad = p * Math.min(sw, sh);
      const bottom = variantId === "polaroid" ? Math.min(sw, sh) * 0.2 : pad;
      const r = radius * Math.min(sw, sh);
      return { w: sw + pad * 2, h: sh + pad + bottom, screen: { x: pad, y: pad, w: sw, h: sh }, screenRadius: r };
    }
  }
}

const SCREENSHOT_PAD: Record<string, number> = {
  default: 0,
  "glass-light": 0.035,
  "glass-dark": 0.035,
  liquid: 0.04,
  "inset-light": 0.05,
  "inset-dark": 0.05,
  metal: 0.03,
  bezel: 0.03,
  stack: 0,
  outline: 0.018,
  polaroid: 0.05,
};

// ---------- shapes ----------

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Apple's continuous corners: the curve eases into the straight edge instead of meeting it at a tangent point. */
export function squircle(c: Ctx | Path2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, Math.min(w, h) / 2 / 1.52866483));
  if (r < 0.01) {
    c.rect(x, y, w, h);
    return;
  }
  const X = x + w;
  const Y = y + h;
  c.moveTo(x + 1.52866483 * r, y);
  c.lineTo(X - 1.52866483 * r, y);
  c.bezierCurveTo(X - 1.08849323 * r, y, X - 0.86840689 * r, y, X - 0.66993427 * r, y + 0.065496 * r);
  c.lineTo(X - 0.63149399 * r, y + 0.074911 * r);
  c.bezierCurveTo(X - 0.37282392 * r, y + 0.16905899 * r, X - 0.16906013 * r, y + 0.37282401 * r, X - 0.07491176 * r, y + 0.63149399 * r);
  c.lineTo(X - 0.06549569 * r, y + 0.66993445 * r);
  c.bezierCurveTo(X, y + 0.86840701 * r, X, y + 1.08849299 * r, X, y + 1.52866483 * r);
  c.lineTo(X, Y - 1.52866483 * r);
  c.bezierCurveTo(X, Y - 1.08849323 * r, X, Y - 0.86840689 * r, X - 0.065496 * r, Y - 0.66993427 * r);
  c.lineTo(X - 0.074911 * r, Y - 0.63149399 * r);
  c.bezierCurveTo(X - 0.16905899 * r, Y - 0.37282392 * r, X - 0.37282401 * r, Y - 0.16906013 * r, X - 0.63149399 * r, Y - 0.07491176 * r);
  c.lineTo(X - 0.66993445 * r, Y - 0.06549569 * r);
  c.bezierCurveTo(X - 0.86840701 * r, Y, X - 1.08849299 * r, Y, X - 1.52866483 * r, Y);
  c.lineTo(x + 1.52866483 * r, Y);
  c.bezierCurveTo(x + 1.08849323 * r, Y, x + 0.86840689 * r, Y, x + 0.66993427 * r, Y - 0.065496 * r);
  c.lineTo(x + 0.63149399 * r, Y - 0.074911 * r);
  c.bezierCurveTo(x + 0.37282392 * r, Y - 0.16905899 * r, x + 0.16906013 * r, Y - 0.37282401 * r, x + 0.07491176 * r, Y - 0.63149399 * r);
  c.lineTo(x + 0.06549569 * r, Y - 0.66993445 * r);
  c.bezierCurveTo(x, Y - 0.86840701 * r, x, Y - 1.08849299 * r, x, Y - 1.52866483 * r);
  c.lineTo(x, y + 1.52866483 * r);
  c.bezierCurveTo(x, y + 1.08849323 * r, x, y + 0.86840689 * r, x + 0.065496 * r, y + 0.66993427 * r);
  c.lineTo(x + 0.074911 * r, y + 0.63149399 * r);
  c.bezierCurveTo(x + 0.16905899 * r, y + 0.37282392 * r, x + 0.37282401 * r, y + 0.16906013 * r, x + 0.63149399 * r, y + 0.07491176 * r);
  c.lineTo(x + 0.66993445 * r, y + 0.06549569 * r);
  c.bezierCurveTo(x + 0.86840701 * r, y, x + 1.08849299 * r, y, x + 1.52866483 * r, y);
  c.closePath();
}

function fillSquircle(c: Ctx, x: number, y: number, w: number, h: number, r: number, style: string | CanvasGradient) {
  c.beginPath();
  squircle(c, x, y, w, h, r);
  c.fillStyle = style;
  c.fill();
}

function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number | number[]) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

/** a polished metal edge seen face-on: bright where the curve catches the light, dark where it turns away */
function metal(c: Ctx, x: number, w: number, y: number, h: number, base: string, vertical = false): CanvasGradient {
  const g = vertical ? c.createLinearGradient(0, y, 0, y + h) : c.createLinearGradient(x, 0, x + w, 0);
  const dark = luma(base) < 0.3;
  g.addColorStop(0, darken(base, dark ? 0.25 : 0.42));
  g.addColorStop(0.012, lighten(base, dark ? 0.32 : 0.45));
  g.addColorStop(0.035, base);
  g.addColorStop(0.5, darken(base, 0.08));
  g.addColorStop(0.965, base);
  g.addColorStop(0.988, lighten(base, dark ? 0.32 : 0.45));
  g.addColorStop(1, darken(base, dark ? 0.25 : 0.42));
  return g;
}

/** the soft white sheen that sits over glass */
function sheen(c: Ctx, w: number, h: number, a: number) {
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, `rgba(255,255,255,${a})`);
  g.addColorStop(0.42, `rgba(255,255,255,${a * 0.25})`);
  g.addColorStop(0.43, "rgba(255,255,255,0)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  return g;
}

// ---------- screen content ----------

export interface ScreenSource {
  image: CanvasImageSource;
  w: number;
  h: number;
  /** when in the clip this picture was decoded from */
  at?: number;
}

/** Puts the picture in the screen the way the fit asks; a tall picture slides with `pan`. */
export function drawMedia(c: Ctx, src: ScreenSource | null, r: Rect, fit: Fit, pan: number) {
  if (!src) {
    const g = c.createLinearGradient(r.x, r.y, r.x + r.w, r.y + r.h);
    g.addColorStop(0, "#1b1d24");
    g.addColorStop(1, "#0c0d11");
    c.fillStyle = g;
    c.fillRect(r.x, r.y, r.w, r.h);
    return;
  }
  if (fit === "fill") {
    c.drawImage(src.image, r.x, r.y, r.w, r.h);
    return;
  }
  const k = fit === "cover" ? Math.max(r.w / src.w, r.h / src.h) : Math.min(r.w / src.w, r.h / src.h);
  const dw = src.w * k;
  const dh = src.h * k;
  if (fit === "contain") {
    c.fillStyle = "#0b0c0f";
    c.fillRect(r.x, r.y, r.w, r.h);
  }
  const dx = r.x + (r.w - dw) / 2;
  // tall pictures start at the top, like a page that has just loaded
  const dy = dh > r.h + 0.5 ? r.y - (dh - r.h) * pan : r.y + (r.h - dh) / 2;
  c.drawImage(src.image, dx, dy, dw, dh);
}

export interface DrawOpts {
  variant: string;
  geom: Geometry;
  /** pixels per frame unit */
  k: number;
  glare: number;
  browser: BrowserBar;
  /** draws the picture into a rectangle already in pixels */
  screen(c: Ctx, r: Rect): void;
}

/** Draws the frame into `c` at the origin, `geom.w * k` by `geom.h * k` pixels. */
export function drawFrame(c: Ctx, d: FrameDef, o: DrawOpts) {
  const v = variantOf(d, o.variant);
  if (d.kind === "browser") drawBrowser(c, v, o);
  else if (d.kind === "window") drawWindow(c, v, o);
  else drawScreenshot(c, v, o);
}

function screenPx(o: DrawOpts): Rect {
  const s = o.geom.screen;
  return { x: s.x * o.k, y: s.y * o.k, w: s.w * o.k, h: s.h * o.k };
}

const TRAFFIC = ["#ff5f57", "#febc2e", "#28c840"];

function traffic(c: Ctx, x: number, y: number, s: number, mono = false) {
  TRAFFIC.forEach((col, i) => {
    c.beginPath();
    c.arc(x + i * s * 3.3, y, s, 0, Math.PI * 2);
    c.fillStyle = mono ? "rgba(128,128,128,0.45)" : col;
    c.fill();
    c.strokeStyle = "rgba(0,0,0,0.12)";
    c.lineWidth = s * 0.12;
    c.stroke();
  });
}

const UI_FONT = `system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`;

function drawBrowser(c: Ctx, v: Variant, o: DrawOpts) {
  const { k, geom } = o;
  const W = geom.w * k;
  const H = geom.h * k;
  const r = screenPx(o);
  const dark = luma(v.color) < 0.45;
  const ink = dark ? "#e8e8ea" : "#3a3a3c";
  const faint = dark ? "rgba(255,255,255,0.12)" : "rgba(0,0,0,0.06)";
  const R = 12 * k;
  const url = o.browser.url || "example.com";
  if (o.variant.startsWith("arc")) {
    rr(c, 0, 0, W, H, R * 1.2);
    const g = c.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, v.color);
    g.addColorStop(1, v.accent ?? v.color);
    c.fillStyle = g;
    c.fill();
    c.font = `500 ${12 * k}px ${UI_FONT}`;
    c.fillStyle = dark ? "rgba(255,255,255,0.75)" : "rgba(0,0,0,0.6)";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(url, W / 2, r.y / 2);
    traffic(c, 18 * k, r.y / 2, 5 * k);
    c.save();
    rr(c, r.x, r.y, r.w, r.h, o.geom.screenRadius * k);
    c.clip();
    o.screen(c, r);
    c.restore();
    c.save();
    rr(c, r.x, r.y, r.w, r.h, o.geom.screenRadius * k);
    c.strokeStyle = "rgba(0,0,0,0.12)";
    c.lineWidth = k;
    c.stroke();
    c.restore();
    return;
  }
  rr(c, 0, 0, W, H, R);
  c.fillStyle = v.color;
  c.fill();
  c.save();
  rr(c, 0, 0, W, H, R);
  c.clip();
  if (o.variant.startsWith("chrome")) {
    // a tab strip above the address bar
    const tabH = 36 * k;
    c.fillStyle = v.color;
    c.fillRect(0, 0, W, tabH);
    traffic(c, 20 * k, tabH / 2 + 2 * k, 6 * k);
    const tabX = 84 * k;
    const tabW = Math.min(240 * k, W * 0.35);
    const tb = dark ? "#35363a" : "#ffffff";
    rr(c, tabX, 7 * k, tabW, tabH - 7 * k + 2, [10 * k, 10 * k, 0, 0]);
    c.fillStyle = tb;
    c.fill();
    c.beginPath();
    c.arc(tabX + 16 * k, tabH / 2 + 3.5 * k, 6 * k, 0, Math.PI * 2);
    c.fillStyle = dark ? "#8ab4f8" : "#1a73e8";
    c.fill();
    c.font = `500 ${12 * k}px ${UI_FONT}`;
    c.fillStyle = ink;
    c.textAlign = "left";
    c.textBaseline = "middle";
    c.fillText(ellipsize(c, o.browser.title || "New Tab", tabW - 44 * k), tabX + 30 * k, tabH / 2 + 3.5 * k);
    c.fillStyle = tb;
    c.fillRect(0, tabH, W, r.y - tabH);
    const bx = 100 * k;
    rr(c, bx, tabH + 7 * k, W - bx - 60 * k, r.y - tabH - 14 * k, (r.y - tabH - 14 * k) / 2);
    c.fillStyle = dark ? "#202124" : "#f1f3f4";
    c.fill();
    c.fillStyle = ink;
    c.font = `${13 * k}px ${UI_FONT}`;
    c.fillText(url, bx + 34 * k, tabH + (r.y - tabH) / 2);
    navArrows(c, 22 * k, tabH + (r.y - tabH) / 2, k, ink);
    lock(c, bx + 18 * k, tabH + (r.y - tabH) / 2, k, ink);
  } else {
    const mid = r.y / 2;
    traffic(c, 20 * k, mid, 6 * k, false);
    if (!o.variant.startsWith("minimal")) {
      navArrows(c, 92 * k, mid, k, ink);
      const fw = Math.min(W * 0.46, 520 * k);
      const fx = (W - fw) / 2;
      rr(c, fx, mid - 14 * k, fw, 28 * k, 8 * k);
      c.fillStyle = faint;
      c.fill();
      c.font = `500 ${13 * k}px ${UI_FONT}`;
      c.fillStyle = ink;
      c.textAlign = "center";
      c.textBaseline = "middle";
      const tw = c.measureText(url).width;
      c.fillText(url, W / 2 + 7 * k, mid);
      lock(c, W / 2 - tw / 2 - 6 * k, mid, k, ink);
      // share and new-tab on the right, as quiet shapes
      c.strokeStyle = ink;
      c.globalAlpha = 0.55;
      c.lineWidth = 1.4 * k;
      c.beginPath();
      c.moveTo(W - 52 * k, mid - 6 * k);
      c.lineTo(W - 52 * k, mid + 6 * k);
      c.moveTo(W - 58 * k, mid);
      c.lineTo(W - 46 * k, mid);
      c.stroke();
      c.globalAlpha = 1;
    }
  }
  c.fillStyle = dark ? "rgba(0,0,0,0.35)" : "rgba(0,0,0,0.08)";
  c.fillRect(0, r.y - k, W, k);
  o.screen(c, r);
  c.restore();
  c.save();
  rr(c, 0.5 * k, 0.5 * k, W - k, H - k, R);
  c.strokeStyle = dark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)";
  c.lineWidth = k;
  c.stroke();
  c.restore();
}

function ellipsize(c: Ctx, s: string, max: number) {
  if (c.measureText(s).width <= max) return s;
  let t = s;
  while (t.length > 1 && c.measureText(`${t}…`).width > max) t = t.slice(0, -1);
  return `${t}…`;
}

function navArrows(c: Ctx, x: number, y: number, k: number, ink: string) {
  c.save();
  c.strokeStyle = ink;
  c.globalAlpha = 0.6;
  c.lineWidth = 1.6 * k;
  c.lineCap = "round";
  c.lineJoin = "round";
  c.beginPath();
  c.moveTo(x + 4 * k, y - 6 * k);
  c.lineTo(x - 2 * k, y);
  c.lineTo(x + 4 * k, y + 6 * k);
  c.stroke();
  c.globalAlpha = 0.3;
  c.beginPath();
  c.moveTo(x + 20 * k, y - 6 * k);
  c.lineTo(x + 26 * k, y);
  c.lineTo(x + 20 * k, y + 6 * k);
  c.stroke();
  c.restore();
}

function lock(c: Ctx, x: number, y: number, k: number, ink: string) {
  c.save();
  c.fillStyle = ink;
  c.strokeStyle = ink;
  c.globalAlpha = 0.65;
  rr(c, x - 4 * k, y - 1 * k, 8 * k, 6.5 * k, 1.5 * k);
  c.fill();
  c.lineWidth = 1.3 * k;
  c.beginPath();
  c.arc(x, y - 1.5 * k, 2.6 * k, Math.PI, 0);
  c.stroke();
  c.restore();
}

function drawWindow(c: Ctx, v: Variant, o: DrawOpts) {
  const { k, geom } = o;
  const W = geom.w * k;
  const H = geom.h * k;
  const r = screenPx(o);
  const glass = o.variant === "glass";
  const dark = o.variant === "dark";
  const R = 11 * k;
  rr(c, 0, 0, W, H, R);
  c.fillStyle = glass ? "rgba(255,255,255,0.55)" : v.color;
  c.fill();
  c.save();
  rr(c, 0, 0, W, H, R);
  c.clip();
  traffic(c, 18 * k, r.y / 2, 6 * k);
  if (o.browser.title) {
    c.font = `600 ${12.5 * k}px ${UI_FONT}`;
    c.fillStyle = dark ? "#d6d6d8" : "#4a4a4c";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(o.browser.title, W / 2, r.y / 2);
  }
  o.screen(c, r);
  c.restore();
  c.save();
  rr(c, 0.5 * k, 0.5 * k, W - k, H - k, R);
  c.strokeStyle = dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.14)";
  c.lineWidth = k;
  c.stroke();
  c.restore();
}

function drawScreenshot(c: Ctx, v: Variant, o: DrawOpts) {
  const { k, geom } = o;
  const W = geom.w * k;
  const H = geom.h * k;
  const r = screenPx(o);
  const sr = geom.screenRadius * k;
  const pad = r.x;
  const outerR = sr + pad * 0.9;
  switch (v.id) {
    case "glass-light":
    case "glass-dark": {
      const light = v.id === "glass-light";
      fillSquircle(c, 0, 0, W, H, outerR, light ? "rgba(255,255,255,0.34)" : "rgba(10,10,14,0.42)");
      c.save();
      c.beginPath();
      squircle(c, k * 0.75, k * 0.75, W - k * 1.5, H - k * 1.5, outerR);
      c.strokeStyle = light ? "rgba(255,255,255,0.7)" : "rgba(255,255,255,0.16)";
      c.lineWidth = 1.5 * k;
      c.stroke();
      c.restore();
      break;
    }
    case "liquid": {
      // a thick clear rim: bright where light enters, a darker refracted band inside
      fillSquircle(c, 0, 0, W, H, outerR, "rgba(255,255,255,0.16)");
      const g = c.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, "rgba(255,255,255,0.95)");
      g.addColorStop(0.2, "rgba(255,255,255,0.15)");
      g.addColorStop(0.5, "rgba(255,255,255,0.05)");
      g.addColorStop(0.8, "rgba(255,255,255,0.18)");
      g.addColorStop(1, "rgba(255,255,255,0.8)");
      c.save();
      c.beginPath();
      squircle(c, k, k, W - 2 * k, H - 2 * k, outerR);
      c.strokeStyle = g;
      c.lineWidth = 2.5 * k;
      c.stroke();
      c.beginPath();
      squircle(c, pad * 0.45, pad * 0.45, W - pad * 0.9, H - pad * 0.9, outerR - pad * 0.45);
      c.strokeStyle = "rgba(255,255,255,0.28)";
      c.lineWidth = 1.2 * k;
      c.stroke();
      c.restore();
      break;
    }
    case "inset-light":
    case "inset-dark":
      fillSquircle(c, 0, 0, W, H, outerR, v.color);
      c.save();
      c.beginPath();
      squircle(c, 0.5 * k, 0.5 * k, W - k, H - k, outerR);
      c.strokeStyle = v.id === "inset-light" ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)";
      c.lineWidth = k;
      c.stroke();
      c.restore();
      break;
    case "metal":
      fillSquircle(c, 0, 0, W, H, outerR, metal(c, 0, W, 0, H, v.color));
      fillSquircle(c, 0, 0, W, H, outerR, metal(c, 0, W, 0, H, "#888888", true));
      c.globalCompositeOperation = "source-over";
      fillSquircle(c, pad * 0.25, pad * 0.25, W - pad * 0.5, H - pad * 0.5, outerR - pad * 0.25, metal(c, 0, W, 0, H, lighten(v.color, 0.1)));
      break;
    case "bezel":
      fillSquircle(c, 0, 0, W, H, outerR, "#0b0b0d");
      c.save();
      c.beginPath();
      squircle(c, 0.6 * k, 0.6 * k, W - 1.2 * k, H - 1.2 * k, outerR);
      c.strokeStyle = "rgba(255,255,255,0.18)";
      c.lineWidth = 1.2 * k;
      c.stroke();
      c.restore();
      break;
    case "outline":
      fillSquircle(c, 0, 0, W, H, outerR, "rgba(255,255,255,0.12)");
      c.save();
      c.beginPath();
      squircle(c, 0.75 * k, 0.75 * k, W - 1.5 * k, H - 1.5 * k, outerR);
      c.strokeStyle = "rgba(255,255,255,0.6)";
      c.lineWidth = 1.5 * k;
      c.stroke();
      c.restore();
      break;
    case "polaroid":
      rr(c, 0, 0, W, H, Math.min(W, H) * 0.008);
      c.fillStyle = v.color;
      c.fill();
      break;
    case "stack": {
      // two pale cards peek out from behind
      for (const [dy, s, a] of [
        [0.05, 0.86, 0.35],
        [0.025, 0.93, 0.6],
      ] as const) {
        const w2 = r.w * s;
        fillSquircle(c, r.x + (r.w - w2) / 2, r.y - r.h * dy, w2, r.h, sr, `rgba(255,255,255,${a})`);
      }
      break;
    }
  }
  c.save();
  c.beginPath();
  squircle(c, r.x, r.y, r.w, r.h, sr);
  c.clip();
  o.screen(c, r);
  if (o.glare > 0) {
    c.translate(r.x, r.y);
    c.fillStyle = sheen(c, r.w, r.h, 0.2 * o.glare);
    c.fillRect(0, 0, r.w, r.h);
  }
  c.restore();
  if (v.id === "default" || v.id === "stack") {
    c.save();
    c.beginPath();
    squircle(c, r.x + 0.5 * k, r.y + 0.5 * k, r.w - k, r.h - k, sr);
    c.strokeStyle = "rgba(0,0,0,0.1)";
    c.lineWidth = k;
    c.stroke();
    c.restore();
  }
}

/** the main colour of the slab's sides, for the thickness drawn when it tilts */
export function edgeColor(d: FrameDef, variantId: string): string {
  const v = variantOf(d, variantId);
  if (d.kind === "screenshot") {
    if (v.id === "glass-dark" || v.id === "bezel" || v.id === "inset-dark") return "#141418";
    if (v.id === "metal") return darken(v.color, 0.3);
    return "#d9dbe0";
  }
  return darken(v.color, 0.25);
}
