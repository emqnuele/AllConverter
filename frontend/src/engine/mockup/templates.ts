// whole projects from a template and a few screenshots: every slide shares one backdrop and one type style
import { darken, luma, mix } from "./color";
import { newItem, newSlide, newText, ratioOf } from "./defaults";
import type { Media } from "./media";
import { templateInfo, type TemplateId } from "./templateList";
import type { Background, Item, Slide, TextItem } from "./types";

const HEADLINES = ["Everything in one place", "Made for speed", "Works the way you do", "Private by design", "Share it in a tap", "Beautiful in the dark", "Stay on top of it", "Your day, sorted", "Less noise, more done", "Ready when you are"];
const SUBLINE = "Say what this screen does for people";

/** a deep gradient in the first screenshot's main colour, dark enough for white words */
function backdrop(base: Background, media: Media[]): Background {
  const c = media.find((m) => m.palette.length)?.palette[0] ?? "#4f46e5";
  // a near-white or near-black colour gives a flat grey gradient, so it is pushed towards the middle first
  const mid = luma(c) > 0.8 ? darken(c, 0.35) : luma(c) < 0.08 ? mix(c, "#5b5f6e", 0.5) : c;
  return { ...base, kind: "gradient", gradient: { type: "linear", angle: 180, stops: [[darken(mid, 0.1), 0], [darken(mid, 0.62), 1]] } };
}

/** a device size as a share of the canvas height, in the studio's measure of the shorter side */
const tall = (share: number, w: number, h: number) => (share * h) / Math.min(w, h);

function canvas(ratio: string, bg: Background): Slide {
  const r = ratioOf(ratio)!;
  const s = newSlide([]);
  return { ...s, ratio: r.id, w: r.w, h: r.h, bg: structuredClone(bg) };
}

function phoneFor(ratio: string): string {
  if (ratio === "as-ipad-13") return "ipad-mini";
  // a play store listing with an iphone on it reads as a mistake, so android sizes get a plain frame
  if (ratio.startsWith("gp-")) return "screenshot";
  return "iphone-17-pro-max";
}

function heading(text: string, at: Partial<TextItem>): TextItem {
  return newText(text, { weight: 800, tracking: -0.025, leading: 1.08, shadow: 0.15, color: "#ffffff", ...at });
}

function subline(text: string, at: Partial<TextItem>): TextItem {
  return newText(text, { weight: 500, tracking: 0, leading: 1.25, shadow: 0.1, color: "#ffffff", opacity: 0.82, ...at });
}

function storeSlide(ratio: string, bg: Background, m: Media, i: number, share: number, sizes: { head: number; sub: number }): Slide {
  const s = canvas(ratio, bg);
  const device = phoneFor(ratio);
  const frame = device === "screenshot" ? { variant: "bezel", radius: 0.06 } : {};
  const item: Item = newItem(device, m.id, { x: 0.5, y: 0.62, size: tall(share, s.w, s.h), shadow: "spread", ...frame });
  return {
    ...s,
    items: [item],
    texts: [heading(HEADLINES[i % HEADLINES.length]!, { y: 0.085, size: sizes.head, width: 0.86 }), subline(SUBLINE, { y: 0.158, size: sizes.sub, width: 0.8 })],
  };
}

function productHunt(ratio: string, bg: Background, m: Media, i: number): Slide {
  const s = canvas(ratio, bg);
  const wide = m.w >= m.h;
  const left = i % 2 === 0;
  const item = wide
    ? newItem("macbook-pro-14", m.id, { x: left ? 0.66 : 0.34, y: 0.54, size: 1.02, rx: -10, ry: left ? -16 : 16 })
    : newItem("iphone-17-pro-max", m.id, { x: left ? 0.7 : 0.3, y: 0.55, size: 0.9, rx: -6, ry: left ? -22 : 22 });
  const x = left ? 0.07 : 0.57;
  return {
    ...s,
    items: [item],
    texts: [
      heading(HEADLINES[i % HEADLINES.length]!, { x: x + 0.18, y: 0.43, size: 0.05, width: 0.36, align: "left" }),
      subline(SUBLINE, { x: x + 0.18, y: 0.57, size: 0.022, width: 0.36, align: "left" }),
    ],
  };
}

function hero(ratio: string, bg: Background, media: Media[]): Slide {
  const s = canvas(ratio, bg);
  const [a, b] = media;
  const items: Item[] = [newItem("macbook-pro-16", a?.id ?? null, { x: b ? 0.45 : 0.5, y: 0.64, size: 0.95, rx: -8 })];
  if (b) items.push(newItem("iphone-17-pro-max", b.id, { x: 0.74, y: 0.7, size: 0.6, rx: -6, ry: -14 }));
  return { ...s, items, texts: [heading("The headline of your product", { y: 0.12, size: 0.048, width: 0.7 }), subline("One sentence on why it matters", { y: 0.215, size: 0.022, width: 0.6 })] };
}

function launchPost(ratio: string, bg: Background, media: Media[]): Slide {
  const s = canvas(ratio, bg);
  const spots = media.length === 1 ? [[0.5, 0.62, 0.78]] : media.length === 2 ? [[0.38, 0.62, 0.74], [0.62, 0.62, 0.74]] : [[0.27, 0.66, 0.68], [0.5, 0.6, 0.78], [0.73, 0.66, 0.68]];
  const items = media.slice(0, 3).map((m, i) => newItem("iphone-17-pro-max", m.id, { x: spots[i]![0], y: spots[i]![1], size: tall(spots[i]![2]!, s.w, s.h), ry: media.length > 1 ? (i - (media.length - 1) / 2) * -12 : 0 }));
  return { ...s, items, texts: [heading("Now available", { y: 0.11, size: 0.05, width: 0.8 })] };
}

/** The slides of a template, built around the given pictures; empty screens stay for files that could not be read. */
export function buildTemplate(id: TemplateId, ratio: string, media: Media[], base: Background): Slide[] {
  const info = templateInfo(id)!;
  const use = media.slice(0, info.max);
  const bg = backdrop(base, use);
  const list = use.length ? use : [null];
  switch (id) {
    case "app-store": {
      const ipad = ratio === "as-ipad-13";
      return list.map((m, i) => (m ? storeSlide(ratio, bg, m, i, ipad ? 0.7 : 0.74, ipad ? { head: 0.034, sub: 0.016 } : { head: 0.026, sub: 0.0125 }) : canvas(ratio, bg)));
    }
    case "carousel":
      return list.map((m, i) => (m ? storeSlide(ratio, bg, m, i, ratio === "ig-post" ? 0.7 : 0.72, { head: 0.036, sub: 0.017 }) : canvas(ratio, bg)));
    case "product-hunt":
      return list.map((m, i) => (m ? productHunt(ratio, bg, m, i) : canvas(ratio, bg)));
    case "hero":
      return [hero(ratio, bg, use)];
    case "launch-post":
      return [launchPost(ratio, bg, use)];
  }
}
