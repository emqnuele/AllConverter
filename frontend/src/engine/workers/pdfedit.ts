/// <reference lib="webworker" />
import {
  PDFArray,
  PDFBool,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFHexString,
  PDFName,
  PDFOptionList,
  PDFRadioGroup,
  PDFRawStream,
  PDFRef,
  PDFSignature,
  PDFTextField,
  StandardFonts,
  degrees,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import type { ProgressFn } from "../types";
import { LocalUnsupported } from "../types";
import { bitmapOf, channels, filters, name, num } from "./pdfshrink";
import { labelCorner, stampCentres, type Anchor, type Corner } from "./stampLayout";

export type FontId = "sans" | "serif" | "mono";
/** a point on the page as the reader sees it, in points from the top left corner */
type Mapper = (vx: number, vy: number) => [number, number];
export type { Anchor, Corner };

export interface ImageData_ {
  data: Blob;
  type: "png" | "jpg";
}

export interface WatermarkOptions {
  kind: "text" | "image";
  text: string;
  font: FontId;
  bold: boolean;
  size: number;
  color: string;
  image?: ImageData_;
  /** image width as a share of the page width */
  scale: number;
  opacity: number;
  /** counter-clockwise, as the reader sees it */
  angle: number;
  position: Anchor;
  tile: boolean;
  layer: "over" | "under";
  pages?: number[];
}

export interface NumberingOptions {
  /** {n} and {total} are replaced */
  template: string;
  position: Corner;
  size: number;
  color: string;
  font: FontId;
  start: number;
  margin: number;
  pages?: number[];
}

/** shares of the visible page to keep, measured from each edge as the reader sees it */
export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export type CropOptions = { mode: "margins"; margins: { top: number; right: number; bottom: number; left: number }; pages?: number[] } | { mode: "boxes"; boxes: Record<number, Box> };

export interface SheetOptions {
  /** portrait width and height in points */
  size: [number, number];
  orientation: "auto" | "portrait" | "landscape";
  margin: number;
  pages?: number[];
}

export interface NupOptions {
  perSheet: 2 | 4 | 6 | 9 | 16;
  size: [number, number];
  orientation: "auto" | "portrait" | "landscape";
  margin: number;
  gap: number;
  border: boolean;
  order: "row" | "column";
}

interface Rect {
  page: number;
  /** shares of the visible page, from its top left corner */
  x: number;
  y: number;
  w: number;
  h: number;
}

export type EditItem =
  | (Rect & { kind: "text"; text: string; font: FontId; bold: boolean; size: number; color: string })
  | (Rect & { kind: "image"; image: ImageData_ })
  | (Rect & { kind: "rect"; fill: string | null; stroke: string | null; opacity: number })
  | (Rect & { kind: "check"; color: string })
  | (Rect & { kind: "line"; color: string; width: number });

export interface MetadataFields {
  title: string;
  author: string;
  subject: string;
  keywords: string;
  creator: string;
  producer: string;
  created?: number;
  modified?: number;
  pages: number;
}

export type FieldValue = string | boolean | string[];

export interface FormField {
  name: string;
  type: "text" | "check" | "radio" | "dropdown" | "list";
  value: FieldValue;
  options?: string[];
  multiline?: boolean;
  readOnly: boolean;
}

export async function load(data: Blob): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await data.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: false });
  } catch (e) {
    if (String(e).includes("encrypted")) throw new Error("This PDF is encrypted. Unlock it first.");
    throw new Error("This file is not a readable PDF.");
  }
}

export async function save(doc: PDFDocument, opts: { stamp?: boolean; appearances?: boolean } = {}): Promise<Blob> {
  if (opts.stamp !== false) doc.setProducer("AllConverter");
  const bytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: opts.appearances ?? true });
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

const rot = (page: PDFPage) => (((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270;

/** The visible page as the reader sees it, rotation included, and how to reach pdf space from it. */
function view(page: PDFPage): { w: number; h: number; r: number; at: Mapper } {
  const r = rot(page);
  const { x, y, width: W, height: H } = page.getCropBox();
  const at: Mapper =
    r === 90 ? (vx, vy) => [x + vy, y + vx] : r === 180 ? (vx, vy) => [x + W - vx, y + vy] : r === 270 ? (vx, vy) => [x + W - vy, y + H - vx] : (vx, vy) => [x + vx, y + H - vy];
  return r % 180 ? { w: H, h: W, r, at } : { w: W, h: H, r, at };
}

function color(hex: string): RGB {
  const v = /^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? "000000";
  return rgb(parseInt(v.slice(0, 2), 16) / 255, parseInt(v.slice(2, 4), 16) / 255, parseInt(v.slice(4, 6), 16) / 255);
}

/** Wraps what is already on the page in q/Q, so a stray transform left by its writer can't move what we add. */
function isolate(page: PDFPage) {
  const ctx = page.doc.context;
  page.node.normalize();
  page.node.wrapContentStreams(ctx.register(ctx.contentStream([pushGraphicsState()])), ctx.register(ctx.contentStream([popGraphicsState()])));
}

function sendToBack(page: PDFPage) {
  const contents = page.node.lookup(PDFName.of("Contents"));
  if (!(contents instanceof PDFArray) || contents.size() < 2) return;
  const last = contents.get(contents.size() - 1);
  contents.remove(contents.size() - 1);
  contents.insert(0, last);
}

const STD: Record<FontId, [StandardFonts, StandardFonts]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold],
};
const CSS_FONT: Record<FontId, string> = { sans: "Helvetica, Arial, sans-serif", serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' };
// where the first baseline sits below the top of a line box at line-height 1.2, as browsers lay it out
const BASELINE: Record<FontId, number> = { sans: 0.93, serif: 0.92, mono: 0.86 };
const LINE = 1.2;

class Fonts {
  private cache = new Map<string, Promise<PDFFont>>();
  constructor(private doc: PDFDocument) {}
  get(id: FontId, bold: boolean) {
    const key = `${id}${bold}`;
    if (!this.cache.has(key)) this.cache.set(key, this.doc.embedFont(STD[id][bold ? 1 : 0]));
    return this.cache.get(key)!;
  }
}

function encodable(font: PDFFont, text: string) {
  try {
    font.encodeText(text.replace(/\n/g, ""));
    return true;
  } catch {
    return false;
  }
}

/** Text the standard fonts can't encode (Cyrillic, CJK, emoji) is drawn by the browser and placed as an image. */
async function textImage(doc: PDFDocument, text: string, font: FontId, bold: boolean, size: number, hex: string): Promise<{ image: PDFImage; w: number; h: number }> {
  const k = 4;
  const lines = text.split("\n");
  const css = `${bold ? "bold " : ""}${size * k}px ${CSS_FONT[font]}`;
  const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
  probe.font = css;
  const w = Math.max(1, ...lines.map((l) => probe.measureText(l).width)) / k;
  const h = lines.length * LINE * size;
  const canvas = new OffscreenCanvas(Math.ceil(w * k), Math.ceil(h * k));
  const c = canvas.getContext("2d")!;
  c.font = css;
  c.fillStyle = hex;
  lines.forEach((l, i) => c.fillText(l, 0, (i * LINE + BASELINE[font]) * size * k));
  const png = await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer();
  return { image: await doc.embedPng(png), w, h };
}

/** Width and height of a block of text, in points. */
function measure(font: PDFFont, text: string, size: number) {
  const lines = text.split("\n");
  return { w: Math.max(...lines.map((l) => font.widthOfTextAtSize(l, size))), h: lines.length * LINE * size };
}

interface Stamp {
  text: string;
  font: FontId;
  bold: boolean;
  size: number;
  color: string;
  opacity?: number;
}

/**
 * Draws text so that its block's top left corner lands at (vx, vy) as the reader sees the page,
 * turned by `angle` degrees counter-clockwise around that corner.
 */
async function drawStamp(page: PDFPage, fonts: Fonts, s: Stamp, vx: number, vy: number, angle = 0) {
  const v = view(page);
  const font = await fonts.get(s.font, s.bold);
  const a = (angle * Math.PI) / 180;
  // a step "down" the reader's page, turned with the text
  const down = (d: number): [number, number] => [vx + Math.sin(a) * d, vy + Math.cos(a) * d];
  if (encodable(font, s.text)) {
    s.text.split("\n").forEach((line, i) => {
      const [x, y] = v.at(...down((i * LINE + BASELINE[s.font]) * s.size));
      page.drawText(line, { x, y, size: s.size, font, color: color(s.color), opacity: s.opacity, rotate: degrees(v.r + angle) });
    });
    return;
  }
  const img = await textImage(page.doc, s.text, s.font, s.bold, s.size, s.color);
  const [x, y] = v.at(...down(img.h));
  page.drawImage(img.image, { x, y, width: img.w, height: img.h, opacity: s.opacity, rotate: degrees(v.r + angle) });
}

async function stampSize(fonts: Fonts, s: Stamp) {
  const font = await fonts.get(s.font, s.bold);
  if (encodable(font, s.text)) return measure(font, s.text, s.size);
  const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
  probe.font = `${s.bold ? "bold " : ""}${s.size}px ${CSS_FONT[s.font]}`;
  const lines = s.text.split("\n");
  return { w: Math.max(...lines.map((l) => probe.measureText(l).width)), h: lines.length * LINE * s.size };
}

async function embedImage(doc: PDFDocument, img: ImageData_) {
  const bytes = await img.data.arrayBuffer();
  return img.type === "jpg" ? doc.embedJpg(bytes) : doc.embedPng(bytes);
}

const pick = (doc: PDFDocument, pages?: number[]) => {
  const all = doc.getPages();
  return pages ? pages.map((i) => all[i]).filter((p): p is PDFPage => Boolean(p)) : all;
};

export async function watermark(data: Blob, o: WatermarkOptions, progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  const fonts = new Fonts(doc);
  const image = o.kind === "image" && o.image ? await embedImage(doc, o.image) : null;
  const stamp: Stamp = { text: o.text || "DRAFT", font: o.font, bold: o.bold, size: o.size, color: o.color, opacity: o.opacity };
  const pages = pick(doc, o.pages);
  const textBox = image ? null : await stampSize(fonts, stamp);
  const a = (o.angle * Math.PI) / 180;
  for (const [i, page] of pages.entries()) {
    const v = view(page);
    const w = image ? v.w * o.scale : textBox!.w;
    const h = image ? (w * image.height) / image.width : textBox!.h;
    // the corner to draw from, so the block turns around its centre (cx, cy)
    const corner = (cx: number, cy: number): [number, number] => [cx - (Math.cos(a) * w) / 2 - (Math.sin(a) * h) / 2, cy + (Math.sin(a) * w) / 2 - (Math.cos(a) * h) / 2];
    const centres = stampCentres(v.w, v.h, w, h, o.angle, o.position, o.tile);
    isolate(page);
    for (const [cx, cy] of centres) {
      const [x0, y0] = corner(cx, cy);
      if (image) {
        // images are placed by their bottom left corner, one block height down the turned page
        const [x, y] = v.at(x0 + Math.sin(a) * h, y0 + Math.cos(a) * h);
        page.drawImage(image, { x, y, width: w, height: h, opacity: o.opacity, rotate: degrees(v.r + o.angle) });
      } else await drawStamp(page, fonts, stamp, x0, y0, o.angle);
    }
    if (o.layer === "under") sendToBack(page);
    progress((i + 1) / pages.length, "stamping");
  }
  return save(doc);
}

export async function number(data: Blob, o: NumberingOptions, progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  const fonts = new Fonts(doc);
  const pages = pick(doc, o.pages);
  const last = pages.length + o.start - 1;
  for (const [i, page] of pages.entries()) {
    const text = o.template.replaceAll("{n}", String(i + o.start)).replaceAll("{total}", String(last));
    const stamp: Stamp = { text, font: o.font, bold: false, size: o.size, color: o.color };
    const { w, h } = await stampSize(fonts, stamp);
    const v = view(page);
    const [x, y] = labelCorner(v.w, v.h, w, h, o.position, o.margin);
    isolate(page);
    await drawStamp(page, fonts, stamp, x, y);
    progress((i + 1) / pages.length, "numbering");
  }
  return save(doc);
}

/** Adds text, images, shapes and signatures where the reader placed them. */
export async function edit(data: Blob, items: EditItem[], progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  const fonts = new Fonts(doc);
  const all = doc.getPages();
  const touched = new Set<number>();
  for (const [i, it] of items.entries()) {
    const page = all[it.page];
    if (!page) continue;
    if (!touched.has(it.page)) {
      isolate(page);
      touched.add(it.page);
    }
    const v = view(page);
    const x = it.x * v.w;
    const y = it.y * v.h;
    const w = it.w * v.w;
    const h = it.h * v.h;
    const [bx, by] = v.at(x, y + h);
    const turn = degrees(v.r);
    switch (it.kind) {
      case "text":
        await drawStamp(page, fonts, { text: it.text, font: it.font, bold: it.bold, size: it.size * v.w, color: it.color }, x, y);
        break;
      case "image":
        page.drawImage(await embedImage(doc, it.image), { x: bx, y: by, width: w, height: h, rotate: turn });
        break;
      case "rect":
        page.drawRectangle({
          x: bx,
          y: by,
          width: w,
          height: h,
          rotate: turn,
          color: it.fill ? color(it.fill) : undefined,
          opacity: it.opacity,
          borderColor: it.stroke ? color(it.stroke) : undefined,
          borderWidth: it.stroke ? Math.max(1, Math.min(w, h) * 0.04) : 0,
        });
        break;
      case "check": {
        const [tx, ty] = v.at(x, y);
        page.drawSvgPath("M2 13 L5.5 9.5 L9.5 13.5 L18.5 4.5 L22 8 L9.5 20.5 Z", { x: tx, y: ty, scale: Math.min(w, h) / 24, color: color(it.color), rotate: turn });
        break;
      }
      case "line": {
        const [sx, sy] = v.at(x, y + h / 2);
        const [ex, ey] = v.at(x + w, y + h / 2);
        page.drawLine({ start: { x: sx, y: sy }, end: { x: ex, y: ey }, thickness: it.width * v.w, color: color(it.color) });
        break;
      }
    }
    progress((i + 1) / items.length, "placing");
  }
  return save(doc);
}

/** Swaps pages for flat images of themselves, then rebuilds the file so nothing of the old pages survives. */
export async function rasterize(data: Blob, pages: { index: number; jpg: Blob }[], progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  for (const [i, p] of pages.entries()) {
    const old = doc.getPage(p.index);
    const v = view(old);
    const img = await doc.embedJpg(await p.jpg.arrayBuffer());
    const fresh = doc.insertPage(p.index, [v.w, v.h]);
    fresh.drawImage(img, { x: 0, y: 0, width: v.w, height: v.h });
    doc.removePage(p.index + 1);
    progress(((i + 1) / pages.length) * 0.8, "redacting");
  }
  // pdf-lib writes every object it holds, referenced or not; copying pages keeps only what is reachable
  const clean = await PDFDocument.create();
  (await clean.copyPages(doc, doc.getPageIndices())).forEach((pg) => clean.addPage(pg));
  progress(1, "redacting");
  return save(clean);
}

function edgeMap(r: number, m: { top: number; right: number; bottom: number; left: number }) {
  // which pdf edge each reader edge lands on once the page is turned
  if (r === 90) return { top: m.right, right: m.bottom, bottom: m.left, left: m.top };
  if (r === 180) return { top: m.bottom, right: m.left, bottom: m.top, left: m.right };
  if (r === 270) return { top: m.left, right: m.top, bottom: m.right, left: m.bottom };
  return m;
}

export async function crop(data: Blob, o: CropOptions, progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  const all = doc.getPages();
  const jobs: [number, PDFPage][] = o.mode === "boxes" ? Object.keys(o.boxes).map((k) => [Number(k), all[Number(k)]!]) : (o.pages ?? all.map((_, i) => i)).map((i) => [i, all[i]!]);
  for (const [n, [i, page]] of jobs.entries()) {
    if (!page) continue;
    const v = view(page);
    let m: { top: number; right: number; bottom: number; left: number };
    if (o.mode === "boxes") {
      const b = o.boxes[i]!;
      m = { left: b.l * v.w, top: b.t * v.h, right: (1 - b.r) * v.w, bottom: (1 - b.b) * v.h };
    } else m = o.margins;
    const pdf = edgeMap(v.r, { top: m.top, right: m.right, bottom: m.bottom, left: m.left });
    const box = page.getCropBox();
    const w = box.width - pdf.left - pdf.right;
    const h = box.height - pdf.top - pdf.bottom;
    if (w < 36 || h < 36) throw new Error(`The margins leave almost nothing of page ${i + 1}.`);
    page.setMediaBox(box.x + pdf.left, box.y + pdf.bottom, w, h);
    page.setCropBox(box.x + pdf.left, box.y + pdf.bottom, w, h);
    progress((n + 1) / jobs.length, "cropping");
  }
  return save(doc);
}

/** Draws a whole source page into a box on a new sheet, upright as the reader saw it. */
function drawFitted(sheet: PDFPage, embedded: Awaited<ReturnType<PDFDocument["embedPage"]>>, r: number, box: { x: number; y: number; w: number; h: number }) {
  const { width: w, height: h } = embedded;
  const [vw, vh] = r % 180 ? [h, w] : [w, h];
  const s = Math.min(box.w / vw, box.h / vh);
  const X0 = box.x + (box.w - vw * s) / 2;
  const Y0 = box.y + (box.h - vh * s) / 2;
  const [x, y] = r === 90 ? [X0, Y0 + s * w] : r === 180 ? [X0 + s * w, Y0 + s * h] : r === 270 ? [X0 + s * h, Y0] : [X0, Y0];
  sheet.drawPage(embedded, { x, y, xScale: s, yScale: s, rotate: degrees(-r) });
  return { x: X0, y: Y0, w: vw * s, h: vh * s };
}

async function embedAll(out: PDFDocument, pages: PDFPage[]) {
  return out.embedPages(
    pages,
    pages.map((p) => {
      const b = p.getCropBox();
      return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height };
    }),
  );
}

const orient = (size: [number, number], landscape: boolean): [number, number] => (landscape ? [Math.max(...size), Math.min(...size)] : [Math.min(...size), Math.max(...size)]);

export async function resize(data: Blob, o: SheetOptions, progress: ProgressFn): Promise<Blob> {
  const src = await load(data);
  const out = await PDFDocument.create();
  const all = src.getPages();
  const chosen = new Set(o.pages ?? all.map((_, i) => i));
  const embedded = await embedAll(out, all.filter((_, i) => chosen.has(i)));
  let e = 0;
  for (const [i, page] of all.entries()) {
    if (!chosen.has(i)) {
      out.addPage((await out.copyPages(src, [i]))[0]!);
      continue;
    }
    const v = view(page);
    const landscape = o.orientation === "auto" ? v.w > v.h : o.orientation === "landscape";
    const [W, H] = orient(o.size, landscape);
    const sheet = out.addPage([W, H]);
    drawFitted(sheet, embedded[e++]!, v.r, { x: o.margin, y: o.margin, w: W - o.margin * 2, h: H - o.margin * 2 });
    progress((i + 1) / all.length, "resizing");
  }
  return save(out);
}

/** The column and row count and sheet direction that print the pages largest. */
function layout(n: number, size: [number, number], orientation: NupOptions["orientation"], margin: number, gap: number, aspect: number) {
  const pairs: [number, number][] = [];
  for (let c = 1; c <= n; c++) if (n % c === 0) pairs.push([c, n / c]);
  const sheets = orientation === "auto" ? [false, true] : [orientation === "landscape"];
  let best = { cols: 1, rows: n, W: 0, H: 0, s: -1 };
  for (const land of sheets)
    for (const [cols, rows] of pairs) {
      const [W, H] = orient(size, land);
      const cw = (W - margin * 2 - gap * (cols - 1)) / cols;
      const ch = (H - margin * 2 - gap * (rows - 1)) / rows;
      const s = Math.min(cw / aspect, ch);
      if (s > best.s) best = { cols, rows, W, H, s };
    }
  return best;
}

export async function nup(data: Blob, o: NupOptions, progress: ProgressFn): Promise<Blob> {
  const src = await load(data);
  const out = await PDFDocument.create();
  const all = src.getPages();
  const embedded = await embedAll(out, all);
  const first = view(all[0]!);
  const g = layout(o.perSheet, o.size, o.orientation, o.margin, o.gap, first.w / first.h);
  const cw = (g.W - o.margin * 2 - o.gap * (g.cols - 1)) / g.cols;
  const ch = (g.H - o.margin * 2 - o.gap * (g.rows - 1)) / g.rows;
  let sheet: PDFPage | null = null;
  for (const [i, page] of all.entries()) {
    const slot = i % o.perSheet;
    if (slot === 0) sheet = out.addPage([g.W, g.H]);
    const [col, row] = o.order === "row" ? [slot % g.cols, Math.floor(slot / g.cols)] : [Math.floor(slot / g.rows), slot % g.rows];
    const box = { x: o.margin + col * (cw + o.gap), y: g.H - o.margin - (row + 1) * ch - row * o.gap, w: cw, h: ch };
    const drawn = drawFitted(sheet!, embedded[i]!, view(page).r, box);
    if (o.border) sheet!.drawRectangle({ x: drawn.x, y: drawn.y, width: drawn.w, height: drawn.h, borderColor: rgb(0.6, 0.6, 0.6), borderWidth: 0.5 });
    progress((i + 1) / all.length, "arranging");
  }
  return save(out);
}

export async function addBookmarks(doc: PDFDocument, entries: { title: string; page: number }[]) {
  if (!entries.length) return;
  const ctx = doc.context;
  const root = ctx.nextRef();
  const refs = entries.map(() => ctx.nextRef());
  entries.forEach((e, i) => {
    const item = ctx.obj({ Parent: root, Dest: [doc.getPage(e.page).ref, "Fit"] }) as PDFDict;
    item.set(PDFName.of("Title"), PDFHexString.fromText(e.title));
    if (i > 0) item.set(PDFName.of("Prev"), refs[i - 1]!);
    if (i < refs.length - 1) item.set(PDFName.of("Next"), refs[i + 1]!);
    ctx.assign(refs[i]!, item);
  });
  ctx.assign(root, ctx.obj({ Type: "Outlines", First: refs[0]!, Last: refs[refs.length - 1]!, Count: refs.length }));
  doc.catalog.set(PDFName.of("Outlines"), root);
  doc.catalog.set(PDFName.of("PageMode"), PDFName.of("UseOutlines"));
}

export async function readMetadata(data: Blob): Promise<MetadataFields> {
  const doc = await load(data);
  return {
    title: doc.getTitle() ?? "",
    author: doc.getAuthor() ?? "",
    subject: doc.getSubject() ?? "",
    keywords: doc.getKeywords() ?? "",
    creator: doc.getCreator() ?? "",
    producer: doc.getProducer() ?? "",
    created: doc.getCreationDate()?.getTime(),
    modified: doc.getModificationDate()?.getTime(),
    pages: doc.getPageCount(),
  };
}

export async function writeMetadata(data: Blob, f: Partial<MetadataFields>, strip: boolean): Promise<Blob> {
  const doc = await load(data);
  if (strip) {
    const info = doc.context.lookup(doc.context.trailerInfo.Info);
    if (info instanceof PDFDict) for (const key of info.keys()) info.delete(key);
    doc.catalog.delete(PDFName.of("Metadata"));
    return save(doc, { stamp: false });
  }
  doc.setTitle(f.title ?? "", { showInWindowTitleBar: Boolean(f.title) });
  doc.setAuthor(f.author ?? "");
  doc.setSubject(f.subject ?? "");
  doc.setKeywords([(f.keywords ?? "").trim()]);
  doc.setCreator(f.creator ?? "");
  doc.setModificationDate(new Date());
  // an xmp packet left behind would contradict the fields just set, and most readers prefer it
  doc.catalog.delete(PDFName.of("Metadata"));
  return save(doc, { stamp: false });
}

export async function formFields(data: Blob): Promise<FormField[]> {
  const doc = await load(data);
  const fields: FormField[] = [];
  for (const f of doc.getForm().getFields()) {
    const base = { name: f.getName(), readOnly: f.isReadOnly() };
    if (f instanceof PDFTextField) fields.push({ ...base, type: "text", value: f.getText() ?? "", multiline: f.isMultiline() });
    else if (f instanceof PDFCheckBox) fields.push({ ...base, type: "check", value: f.isChecked() });
    else if (f instanceof PDFRadioGroup) fields.push({ ...base, type: "radio", value: f.getSelected() ?? "", options: f.getOptions() });
    else if (f instanceof PDFDropdown) fields.push({ ...base, type: "dropdown", value: f.getSelected()[0] ?? "", options: f.getOptions() });
    else if (f instanceof PDFOptionList) fields.push({ ...base, type: "list", value: f.getSelected(), options: f.getOptions() });
    else if (!(f instanceof PDFSignature)) continue;
  }
  return fields;
}

export async function fillForm(data: Blob, values: Record<string, FieldValue>, flatten: boolean, progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  const form = doc.getForm();
  const helv = await doc.embedFont(StandardFonts.Helvetica);
  let plain = true;
  for (const [key, value] of Object.entries(values)) {
    const f = form.getFieldMaybe(key);
    if (!f || f.isReadOnly()) continue;
    if (f instanceof PDFTextField) {
      const text = String(value);
      if (!encodable(helv, text)) plain = false;
      f.setText(text || undefined);
    } else if (f instanceof PDFCheckBox) value ? f.check() : f.uncheck();
    else if (f instanceof PDFRadioGroup) value ? f.select(String(value)) : f.clear();
    else if (f instanceof PDFDropdown) value ? f.select(String(value)) : f.clear();
    else if (f instanceof PDFOptionList) Array.isArray(value) && value.length ? f.select(value) : f.clear();
  }
  progress(0.6, "filling");
  if (plain) form.updateFieldAppearances(helv);
  else {
    if (flatten) throw new Error("Some answers use characters the standard PDF fonts can't show, so the form can't be flattened. Turn off flattening and try again.");
    // readers redraw the fields themselves, in a font that has the characters
    form.acroForm.dict.set(PDFName.of("NeedAppearances"), PDFBool.True);
  }
  if (flatten) {
    form.flatten();
    pruneAnnots(doc);
  }
  return save(doc, { appearances: plain });
}

/** pdf-lib deletes flattened widgets but can leave them listed on their page, which strict readers report as damage. */
function pruneAnnots(doc: PDFDocument) {
  for (const page of doc.getPages()) {
    const annots = page.node.lookup(PDFName.of("Annots"));
    if (!(annots instanceof PDFArray)) continue;
    for (let i = annots.size() - 1; i >= 0; i--) {
      const ref = annots.get(i);
      if (ref instanceof PDFRef && !doc.context.lookup(ref)) annots.remove(i);
    }
    if (!annots.size()) page.node.delete(PDFName.of("Annots"));
  }
}

export async function flatten(data: Blob): Promise<Blob> {
  const doc = await load(data);
  const form = doc.getForm();
  if (!form.getFields().length) throw new Error("This PDF has no form fields to flatten.");
  form.flatten();
  pruneAnnots(doc);
  return save(doc);
}

export async function repair(data: Blob, progress: ProgressFn): Promise<Blob> {
  let src: PDFDocument;
  try {
    src = await PDFDocument.load(await data.arrayBuffer(), { updateMetadata: false, throwOnInvalidObject: false, ignoreEncryption: false });
  } catch {
    throw new LocalUnsupported("pdf-lib cannot read this pdf");
  }
  progress(0.4, "rebuilding");
  const out = await PDFDocument.create();
  const pages = await out.copyPages(src, src.getPageIndices()).catch(() => {
    throw new LocalUnsupported("pages could not be copied");
  });
  pages.forEach((p) => out.addPage(p));
  const t = src.getTitle();
  if (t) out.setTitle(t);
  progress(1, "rebuilding");
  return save(out);
}

/** Pulls out every picture: jpegs exactly as stored, everything else as png. */
export async function extractImages(data: Blob, stem: string, progress: ProgressFn): Promise<{ name: string; blob: Blob }[]> {
  const doc = await load(data);
  const ctx = doc.context;
  const images: [PDFRef, PDFRawStream][] = [];
  const masks = new Set<PDFRef>();
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || name(obj.dict.get(PDFName.of("Subtype"))) !== "/Image") continue;
    images.push([ref, obj]);
    const sm = obj.dict.get(PDFName.of("SMask"));
    if (sm instanceof PDFRef) masks.add(sm);
  }
  const out: { name: string; blob: Blob }[] = [];
  const width = Math.max(3, String(images.length).length);
  for (const [i, [ref, stream]] of images.entries()) {
    progress((i + 1) / images.length, "extracting");
    const d = stream.dict;
    const w = num(d.get(PDFName.of("Width")));
    const h = num(d.get(PDFName.of("Height")));
    if (masks.has(ref) || !w || !h || w * h < 1600 || d.get(PDFName.of("ImageMask")) === PDFBool.True) continue;
    const f = filters(d, doc);
    const comps = channels(d, doc);
    const label = `${stem}-image-${String(out.length + 1).padStart(width, "0")}`;
    if (f.length === 1 && f[0] === "/DCTDecode" && comps && !d.has(PDFName.of("SMask"))) {
      out.push({ name: `${label}.jpg`, blob: new Blob([stream.contents as BlobPart], { type: "image/jpeg" }) });
      continue;
    }
    if (f.length === 1 && f[0] === "/JPXDecode") {
      out.push({ name: `${label}.jp2`, blob: new Blob([stream.contents as BlobPart], { type: "image/jp2" }) });
      continue;
    }
    const kind = f.length === 0 ? "raw" : f.length === 1 ? f[0]! : "?";
    if (!comps || num(d.get(PDFName.of("BitsPerComponent"))) !== 8 || !["raw", "/DCTDecode", "/FlateDecode"].includes(kind)) continue;
    const bitmap = await bitmapOf(stream, kind, w, h, comps, doc).catch(() => null);
    if (!bitmap) continue;
    const canvas = new OffscreenCanvas(w, h);
    const c = canvas.getContext("2d")!;
    c.drawImage(bitmap, 0, 0);
    bitmap.close();
    const smask = ctx.lookup(d.get(PDFName.of("SMask")));
    if (smask instanceof PDFRawStream) {
      const sk = filters(smask.dict, doc);
      const alpha = await bitmapOf(smask, sk.length === 0 ? "raw" : sk[0]!, w, h, 1, doc).catch(() => null);
      if (alpha && alpha.width === w && alpha.height === h) {
        const a = new OffscreenCanvas(w, h).getContext("2d")!;
        a.drawImage(alpha, 0, 0);
        const mask = a.getImageData(0, 0, w, h).data;
        const px = c.getImageData(0, 0, w, h);
        for (let p = 3; p < px.data.length; p += 4) px.data[p] = mask[p - 3]!;
        c.putImageData(px, 0, 0);
      }
      alpha?.close();
    }
    out.push({ name: `${label}.png`, blob: await canvas.convertToBlob({ type: "image/png" }) });
  }
  if (!out.length) throw new Error("This PDF has no pictures to extract.");
  return out;
}
