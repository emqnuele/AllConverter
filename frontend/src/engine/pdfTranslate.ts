// reads where every piece of text sits on each page, so the translation can be drawn back in the same place
import * as Comlink from "comlink";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import { LETTER, VERBATIM, blockText, blocksOf, linesOf, median, runsOf, type Line } from "./pdfLayout";
import { detectLanguage, translate, type TranslateStage } from "./browserAi";
import { pools } from "./index";
import { closePdf, openPdf } from "./pdf";
import type { FaceKey, FontFiles, LaidBlock, LaidPage, Rgb } from "./workers/pdftranslate";

/** Target languages the bundled faces can write; the others need shaping or right to left text a pdf can't get from them. */
const WRITABLE = new Set(["en", "it", "es", "fr", "de", "pt", "nl", "pl", "sv", "da", "no", "fi", "cs", "sk", "ro", "hu", "el", "bg", "hr", "sl", "lt", "lv", "et", "uk", "ru", "tr", "vi", "id"]);
export const canKeepLayout = (lang: string) => WRITABLE.has(lang.split("-")[0]!);

const SUBSETS = ["latin", "latin-ext", "greek", "greek-ext", "cyrillic", "cyrillic-ext", "vietnamese"];
const sansUrls = import.meta.glob<string>("/node_modules/@fontsource/noto-sans/files/noto-sans-{latin,latin-ext,greek,greek-ext,cyrillic,cyrillic-ext,vietnamese}-{400,700}-{normal,italic}.woff", { eager: true, query: "?url", import: "default" });
const serifUrls = import.meta.glob<string>("/node_modules/@fontsource/noto-serif/files/noto-serif-{latin,latin-ext,greek,greek-ext,cyrillic,cyrillic-ext,vietnamese}-{400,700}-{normal,italic}.woff", { eager: true, query: "?url", import: "default" });

function fontFiles(): FontFiles {
  const faces: FaceKey[] = ["400-normal", "700-normal", "400-italic", "700-italic"];
  const pick = (urls: Record<string, string>, family: string) =>
    Object.fromEntries(faces.map((f) => [f, SUBSETS.map((s) => urls[`/node_modules/@fontsource/${family}/files/${family}-${s}-${f}.woff`]).filter((u): u is string => Boolean(u))])) as Record<FaceKey, string[]>;
  return { sans: pick(sansUrls, "noto-sans"), serif: pick(serifUrls, "noto-serif") };
}

interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** pdf user space to pixels */
  at(x: number, y: number): [number, number];
}

async function pixelsOf(page: PDFPageProxy): Promise<Pixels> {
  const base = page.getViewport({ scale: 1 });
  // enough detail to tell the colour of small print, without a huge canvas for a poster sized page
  const scale = Math.min(2, Math.sqrt(8_000_000 / (base.width * base.height)));
  const viewport = page.getViewport({ scale });
  const w = Math.ceil(viewport.width);
  const h = Math.ceil(viewport.height);
  const canvas: OffscreenCanvas | HTMLCanvasElement = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: true }) as CanvasRenderingContext2D;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  await page.render({ canvas: canvas as HTMLCanvasElement, canvasContext: ctx, viewport }).promise;
  const data = ctx.getImageData(0, 0, w, h).data;
  return { data, width: w, height: h, at: (x, y) => viewport.convertToViewportPoint(x, y) as [number, number] };
}

const dist = (d: Uint8ClampedArray, i: number, c: Rgb) => Math.hypot(d[i]! - c[0], d[i + 1]! - c[1], d[i + 2]! - c[2]);

/** The colour around a block, the commonest on a ring just outside it, and the colour of its ink, the farthest from that. */
function colours(px: Pixels, corners: [number, number][]): { ground: Rgb; color: Rgb } {
  const pts = corners.map(([x, y]) => px.at(x, y));
  const x0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0]))));
  const x1 = Math.min(px.width - 1, Math.ceil(Math.max(...pts.map((p) => p[0]))));
  const y0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1]))));
  const y1 = Math.min(px.height - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
  const white: Rgb = [255, 255, 255];
  if (x1 <= x0 || y1 <= y0) return { ground: white, color: [0, 0, 0] };
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  const ring = 3;
  const add = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= px.width || y >= px.height) return;
    const i = (y * px.width + x) * 4;
    const d = px.data;
    const key = ((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4);
    const bin = bins.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    bin.n++;
    bin.r += d[i]!;
    bin.g += d[i + 1]!;
    bin.b += d[i + 2]!;
    bins.set(key, bin);
  };
  for (let x = x0 - ring; x <= x1 + ring; x++) for (const y of [y0 - ring, y0 - 1, y1 + 1, y1 + ring]) add(x, y);
  for (let y = y0; y <= y1; y++) for (const x of [x0 - ring, x0 - 1, x1 + 1, x1 + ring]) add(x, y);
  let top = { n: 0, r: 255, g: 255, b: 255 };
  for (const b of bins.values()) if (b.n > top.n) top = b;
  const ground: Rgb = top.n ? [Math.round(top.r / top.n), Math.round(top.g / top.n), Math.round(top.b / top.n)] : white;

  // anti-aliased edges sit between ink and paper, so only the pixels nearest the ink's own colour count
  let far = 0;
  const step = Math.max(1, Math.floor(Math.sqrt(((x1 - x0) * (y1 - y0)) / 40_000)));
  for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) far = Math.max(far, dist(px.data, (y * px.width + x) * 4, ground));
  const lum = 0.299 * ground[0] + 0.587 * ground[1] + 0.114 * ground[2];
  if (far < 48) return { ground, color: lum > 128 ? [0, 0, 0] : [255, 255, 255] };
  let n = 0;
  const sum = [0, 0, 0];
  for (let y = y0; y <= y1; y += step) {
    for (let x = x0; x <= x1; x += step) {
      const i = (y * px.width + x) * 4;
      if (dist(px.data, i, ground) < far * 0.8) continue;
      n++;
      sum[0] += px.data[i]!;
      sum[1] += px.data[i + 1]!;
      sum[2] += px.data[i + 2]!;
    }
  }
  return { ground, color: [Math.round(sum[0]! / n), Math.round(sum[1]! / n), Math.round(sum[2]! / n)] };
}

interface PageDraft {
  blocks: (Omit<LaidBlock, "text"> & { source: string })[];
}

async function readPage(doc: PDFDocumentProxy, n: number): Promise<PageDraft> {
  const page = await doc.getPage(n);
  try {
    // drawing first lets pdf.js load the fonts, which is where bold and italic are learned
    const px = await pixelsOf(page);
    const content = await page.getTextContent();
    const items = content.items.filter((i): i is TextItem => "str" in i);
    const blocks = blocksOf(linesOf(runsOf(page, items, content.styles)));
    const [vx0, vy0, vx1, vy1] = page.view as [number, number, number, number];
    const pageW = vx1 - vx0;
    const pageH = vy1 - vy0;
    const geo = blocks.map((b) => {
      const first = b.lines[0]!;
      const last = b.lines.at(-1)!;
      const size = median(b.lines.map((l) => l.size));
      const x0 = Math.min(...b.lines.map((l) => l.x0));
      const x1 = Math.max(...b.lines.map((l) => l.x1));
      const leading = b.lines.length > 1 ? (first.y - last.y) / (b.lines.length - 1) : size * 1.2;
      return { b, size, x0, x1, top: first.y + size * 0.95, bottom: last.y - size * 0.3, y: first.y, leading };
    });
    const out: PageDraft = { blocks: [] };
    for (const g of geo) {
      const { b, size, x0, x1 } = g;
      let align: LaidBlock["align"] = "left";
      // edges shared with other blocks tell a column of right aligned figures from a line that happens to end near the margin
      const sharesLeft = geo.some((o) => o !== g && Math.abs(o.x0 - x0) < 1.5);
      const sharesRight = geo.some((o) => o !== g && Math.abs(o.x1 - x1) < 1.5);
      if (b.lines.length > 1) {
        // the last line of a justified paragraph is short, so it says nothing about the alignment
        const body = b.lines.length > 2 ? b.lines.slice(0, -1) : b.lines;
        const spread = (f: (l: Line) => number) => Math.max(...body.map(f)) - Math.min(...body.map(f));
        if (spread((l) => l.x0) < size * 0.5) align = "left";
        else if (spread((l) => (l.x0 + l.x1) / 2) < size) align = "center";
        else if (spread((l) => l.x1) < size * 0.5) align = "right";
      } else if (sharesRight && !sharesLeft) align = "right";
      else if (!sharesLeft && Math.abs((x0 + x1) / 2 - (vx0 + pageW / 2)) < pageW * 0.02 && x0 > vx0 + pageW * 0.15) align = "center";

      const margin = pageW * 0.04;
      let roomRight = vx1 - margin - x1;
      let roomLeft = x0 - (vx0 + margin);
      let roomBelow = g.bottom - (vy0 + pageH * 0.04);
      for (const o of geo) {
        if (o === g) continue;
        const sideBySide = o.top > g.bottom && o.bottom < g.top;
        if (sideBySide && o.x0 >= x1 - 1) roomRight = Math.min(roomRight, o.x0 - x1 - size * 0.5);
        if (sideBySide && o.x1 <= x0 + 1) roomLeft = Math.min(roomLeft, x0 - o.x1 - size * 0.5);
        const under = o.x0 < x1 && o.x1 > x0;
        if (under && o.top <= g.bottom + 1) roomBelow = Math.min(roomBelow, g.bottom - o.top - size * 0.2);
      }
      // the room a line may grow into is on the side its alignment lets it grow
      const grow = align === "right" ? roomLeft : align === "center" ? Math.min(roomLeft, roomRight) * 2 : roomRight;

      const angle = b.angle;
      const rad = (angle * Math.PI) / 180;
      const span = x1 - x0;
      const corners: [number, number][] =
        angle === 0
          ? [
              [x0, g.top],
              [x1, g.bottom],
            ]
          : [0, span].flatMap((u) => [size, -size * 0.3].map((v) => [x0 + u * Math.cos(rad) - v * Math.sin(rad), g.y + u * Math.sin(rad) + v * Math.cos(rad)] as [number, number]));
      const { ground, color } = colours(px, corners);
      out.blocks.push({
        source: blockText(b),
        x: x0,
        y: g.y,
        width: span,
        height: size + (b.lines.length - 1) * g.leading,
        size,
        leading: g.leading,
        lines: b.lines.length,
        align,
        angle,
        family: b.family,
        bold: b.bold,
        italic: b.italic,
        color,
        ground,
        roomRight: Math.max(0, grow),
        roomBelow: Math.max(0, roomBelow),
      });
    }
    return out;
  } finally {
    page.cleanup();
  }
}

export interface LayoutHelpers {
  progress(p: number): void;
  say(label: string): void;
}

export interface LayoutResult {
  blob: Blob;
  from: string;
  src: string[];
  out: string[];
}

/** Translates a pdf in place: same pages, pictures and drawings, the words swapped for the translation where they stood. */
export async function translatePdfLayout(file: Blob, from: string, to: string, h: LayoutHelpers): Promise<LayoutResult> {
  h.say("Reading the layout");
  const doc = await openPdf(file, undefined, { fontExtraProperties: true });
  const drafts: PageDraft[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      drafts.push(await readPage(doc, n));
      h.progress((n / doc.numPages) * 0.2);
    }
  } finally {
    await closePdf(doc);
  }
  const all = drafts.flatMap((d) => d.blocks.map((b) => b.source));
  if (!all.some((t) => LETTER.test(t))) throw new Error("This PDF has no text to read, it is probably a scan. Run OCR on it first.");

  const lang = from === "auto" ? await detectLanguage(all.filter((t) => t.length > 20).slice(0, 60).join("\n") || all.join("\n")) : from;
  if (!lang) throw new Error("The language of this PDF could not be detected. Pick it under From.");
  if (lang.split("-")[0] === to.split("-")[0]) throw new Error("This PDF is already in that language.");

  // the same label repeats on every page of an invoice or a form, and needs translating once
  const unique = [...new Set(all.filter((t) => LETTER.test(t) && !VERBATIM.test(t)))];
  const translated = await translate(unique, lang, to, {
    onStage: (stage: TranslateStage, p: number) => {
      if (stage === "downloading") (h.say("Downloading the language model"), h.progress(0.2 + p * 0.1));
      else if (stage === "starting") h.say("Getting the translator ready");
      else (h.say("Translating"), h.progress(0.3 + p * 0.6));
    },
  });
  const map = new Map(unique.map((t, i) => [t, translated[i]?.trim() || t]));
  const pages: LaidPage[] = drafts.map((d) => ({ blocks: d.blocks.map(({ source, ...b }) => ({ ...b, text: map.get(source) ?? source })) }));

  h.say("Writing the translated PDF");
  const remote = Comlink.proxy((p: number) => h.progress(0.9 + p * 0.1));
  const blob = await pools.pdftools.run((api) => api.translateLayout(file, pages, fontFiles(), remote));
  return { blob, from: lang, src: unique, out: unique.map((t) => map.get(t)!) };
}
