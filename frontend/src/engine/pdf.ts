import type { PDFDocumentProxy } from "pdfjs-dist";
import type { DocumentOptions, ProgressFn, WorkerResult } from "./types";
import { escapeHtml, htmlPage } from "./text";
import { stemOf } from "./formats";

type PdfJs = typeof import("pdfjs-dist");
let pdfjsPromise: Promise<PdfJs> | null = null;

function pdfjs(): Promise<PdfJs> {
  pdfjsPromise ??= import("pdfjs-dist").then((mod) => {
    mod.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
    return mod;
  });
  return pdfjsPromise;
}

export class PasswordRequired extends Error {
  constructor() {
    super("This PDF is password protected.");
    this.name = "PasswordRequired";
  }
}

const tasks = new WeakMap<PDFDocumentProxy, { destroy(): Promise<void> }>();

export async function closePdf(doc: PDFDocumentProxy): Promise<void> {
  await tasks.get(doc)?.destroy();
}

/** `fontExtraProperties` keeps each font's file after drawing, for callers that need to read it. */
export async function openPdf(data: Blob | ArrayBuffer, password?: string, opts: { fontExtraProperties?: boolean } = {}): Promise<PDFDocumentProxy> {
  const lib = await pdfjs();
  const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : new Uint8Array(data);
  const task = lib.getDocument({
    data: bytes,
    password,
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    iccUrl: "/pdfjs/iccs/",
    fontExtraProperties: opts.fontExtraProperties ?? false,
  });
  try {
    const doc = await task.promise;
    tasks.set(doc, task);
    return doc;
  } catch (e) {
    if ((e as Error).name === "PasswordException") throw new PasswordRequired();
    throw e;
  }
}

export function parsePages(spec: string | undefined, count: number): number[] {
  if (!spec?.trim()) return Array.from({ length: count }, (_, i) => i + 1);
  const pages: number[] = [];
  for (const part of spec.replace(/\s/g, "").split(",")) {
    if (!part) continue;
    const [a, b] = part.split("-");
    const start = a ? Number(a) : 1;
    const end = part.includes("-") ? (b ? Number(b) : count) : start;
    for (let p = Math.max(1, start); p <= Math.min(count, end); p++) pages.push(p);
  }
  return [...new Set(pages)];
}

const PIXEL_BUDGET = 40_000_000;

export async function renderPage(doc: PDFDocumentProxy, pageNo: number, dpi: number, maxSide?: number, extraRotate = 0): Promise<OffscreenCanvas | HTMLCanvasElement> {
  const page = await doc.getPage(pageNo);
  const rotation = (page.rotate + extraRotate) % 360;
  const base = page.getViewport({ scale: 1, rotation });
  let scale = dpi / 72;
  if (maxSide) scale = Math.min(scale, maxSide / Math.max(base.width, base.height));
  scale = Math.min(scale, Math.sqrt(PIXEL_BUDGET / (base.width * base.height)));
  const viewport = page.getViewport({ scale, rotation });
  const canvas: OffscreenCanvas | HTMLCanvasElement =
    typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height)) : document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas: canvas as HTMLCanvasElement, canvasContext: ctx, viewport }).promise;
  page.cleanup();
  return canvas;
}

export async function canvasBlob(canvas: OffscreenCanvas | HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type, quality });
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("encode failed"))), type, quality));
}

interface Line {
  y: number;
  size: number;
  text: string;
}

async function pageLines(doc: PDFDocumentProxy, pageNo: number): Promise<Line[]> {
  const page = await doc.getPage(pageNo);
  const content = await page.getTextContent();
  const lines: Line[] = [];
  let current: Line | null = null;
  for (const item of content.items) {
    if (!("str" in item)) continue;
    const y = Math.round(item.transform[5]);
    const size = Math.round(Math.hypot(item.transform[2], item.transform[3]));
    // items on the same baseline (within 2pt) belong to one visual line
    if (current && Math.abs(current.y - y) <= 2) {
      current.text += (item.hasEOL || current.text.endsWith(" ") || item.str.startsWith(" ") ? "" : " ") + item.str;
      current.size = Math.max(current.size, size);
    } else {
      if (current) lines.push(current);
      current = { y, size, text: item.str };
    }
    if (item.hasEOL && current) {
      lines.push(current);
      current = null;
    }
  }
  if (current) lines.push(current);
  page.cleanup();
  return lines.filter((l) => l.text.trim());
}

function toParagraphs(lines: Line[]): Line[][] {
  const paras: Line[][] = [];
  let para: Line[] = [];
  let prev: Line | null = null;
  for (const line of lines) {
    const gap = prev ? prev.y - line.y : 0;
    if (prev && (gap > prev.size * 1.8 || line.size !== prev.size)) {
      paras.push(para);
      para = [];
    }
    para.push(line);
    prev = line;
  }
  if (para.length) paras.push(para);
  return paras;
}

export async function convertPdf(file: Blob, name: string, target: string, opts: DocumentOptions, progress: ProgressFn): Promise<WorkerResult> {
  if (target === "pptx") {
    const { pdfToPptx } = await import("./pptx");
    return { blob: await pdfToPptx(file, { dpi: opts.dpi ?? 150, notes: true, title: stemOf(name) }, (p) => progress(p, "drawing slides")) };
  }
  if (target === "xlsx") {
    const { pdfToWorkbook } = await import("./pdfTables");
    return { blob: await pdfToWorkbook(file, { oneSheet: false }, (p) => progress(p, "reading tables")) };
  }
  const doc = await openPdf(file, opts.password);
  try {
    const pages = parsePages(opts.pages, doc.numPages);
    if (["png", "jpg", "webp"].includes(target)) {
      const type = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" }[target]!;
      const images: { name: string; blob: Blob }[] = [];
      const width = String(doc.numPages).length;
      for (const [i, p] of pages.entries()) {
        const canvas = await renderPage(doc, p, opts.dpi ?? 150);
        images.push({ name: `${stemOf(name)}-page-${String(p).padStart(width, "0")}.${target}`, blob: await canvasBlob(canvas, type, 0.9) });
        progress((i + 1) / pages.length * 0.95, `rendering page ${i + 1} of ${pages.length}`);
      }
      if (images.length === 1) return { blob: images[0]!.blob };
      const { zipBlobs } = await import("@/lib/zip");
      return { blob: await zipBlobs(images), ext: `${target}.zip` };
    }

    // text based targets
    const sizes: number[] = [];
    const all: Line[][] = [];
    for (const [i, p] of pages.entries()) {
      const lines = await pageLines(doc, p);
      lines.forEach((l) => sizes.push(l.size));
      all.push(lines);
      progress((i + 1) / pages.length * 0.9, "extracting text");
    }
    sizes.sort((a, b) => a - b);
    const body = sizes[Math.floor(sizes.length / 2)] ?? 12;

    if (target === "txt") {
      return { blob: new Blob([all.map((ls) => toParagraphs(ls).map((pa) => pa.map((l) => l.text).join("\n")).join("\n\n")).join("\n\n\f\n\n") + "\n"]) };
    }
    const heading = (size: number) => (size >= body * 1.6 ? 1 : size >= body * 1.3 ? 2 : size >= body * 1.12 ? 3 : 0);
    if (target === "md") {
      const md = all
        .map((ls) =>
          toParagraphs(ls)
            .map((pa) => {
              const level = heading(pa[0]!.size);
              const text = pa.map((l) => l.text.trim()).join(" ").replace(/\s+/g, " ");
              if (/^[•▪◦·-]\s/.test(text)) return text.replace(/^[•▪◦·-]\s/, "- ");
              return level && text.length < 140 ? `${"#".repeat(level)} ${text}` : text;
            })
            .join("\n\n"),
        )
        .join("\n\n---\n\n");
      return { blob: new Blob([md + "\n"]) };
    }
    const html = all
      .map(
        (ls, i) =>
          `<section id="page-${pages[i]}">` +
          toParagraphs(ls)
            .map((pa) => {
              const level = heading(pa[0]!.size);
              const text = escapeHtml(pa.map((l) => l.text.trim()).join(" ").replace(/\s+/g, " "));
              return level && text.length < 140 ? `<h${level}>${text}</h${level}>` : `<p>${text}</p>`;
            })
            .join("\n") +
          "</section>",
      )
      .join("\n<hr>\n");
    return { blob: new Blob([htmlPage(html, stemOf(name))]) };
  } finally {
    await closePdf(doc);
  }
}

export async function pdfThumbnail(file: Blob, pageNo = 1, maxSide = 320): Promise<Blob | null> {
  try {
    const doc = await openPdf(file);
    try {
      return await canvasBlob(await renderPage(doc, pageNo, 72, maxSide), "image/webp", 0.8);
    } finally {
      await closePdf(doc);
    }
  } catch {
    return null;
  }
}

/** The text of each page as paragraphs in reading order, for summaries, translation and comparison. */
export async function pdfParagraphs(file: Blob, progress?: (p: number) => void): Promise<string[][]> {
  const doc = await openPdf(file);
  try {
    const out: string[][] = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const lines = await pageLines(doc, p);
      out.push(toParagraphs(lines).map((pa) => pa.map((l) => l.text.trim()).join(" ").replace(/\s+/g, " ").replace(/(\w)- (\w)/g, "$1$2")));
      progress?.(p / doc.numPages);
    }
    return out;
  } finally {
    await closePdf(doc);
  }
}

export interface PositionedWord {
  str: string;
  x: number;
  y: number;
  w: number;
  size: number;
}

/** Every text run of a page with where it sits, top-left origin, in points. */
export async function pageWords(doc: PDFDocumentProxy, pageNo: number): Promise<{ words: PositionedWord[]; width: number; height: number }> {
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const words: PositionedWord[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str.trim()) continue;
    // the viewport transform turns pdf space into the page as shown, rotation included
    const [a, b, c, d, e, f] = item.transform as number[];
    const m = vp.transform;
    const x = m[0]! * e! + m[2]! * f! + m[4]!;
    const y = m[1]! * e! + m[3]! * f! + m[5]!;
    const size = Math.hypot(c!, d!) || Math.hypot(a!, b!) || 10;
    words.push({ str: item.str, x, y, w: item.width, size });
  }
  page.cleanup();
  return { words, width: vp.width, height: vp.height };
}
