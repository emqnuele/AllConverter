/// <reference lib="webworker" />
import * as Comlink from "comlink";
import { PDFDocument, StandardFonts, degrees, rgb, type PDFPage } from "pdf-lib";
import type { ProgressFn } from "../types";
import { compressPdf } from "./pdfshrink";

export interface PageRef {
  /** index into the sources array */
  src: number;
  /** zero-based page index within that source */
  page: number;
  /** extra clockwise rotation in degrees */
  rotate: number;
}

export interface WatermarkOptions {
  text: string;
  opacity: number;
  size: number;
  diagonal: boolean;
}

export interface NumberingOptions {
  position: "bottom-center" | "bottom-right" | "top-right";
  format: "n" | "n / total" | "Page n of total";
  start: number;
}

async function load(data: Blob): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(await data.arrayBuffer(), { updateMetadata: false });
  } catch (e) {
    if (String(e).includes("encrypted")) throw new Error("This PDF is encrypted. Unlock it first.");
    throw new Error("This file is not a readable PDF.");
  }
}

async function save(doc: PDFDocument): Promise<Blob> {
  doc.setProducer("AllConverter");
  return new Blob([(await doc.save({ useObjectStreams: true })) as BlobPart], { type: "application/pdf" });
}

function forEachPage(doc: PDFDocument, fn: (page: PDFPage, i: number, total: number) => void) {
  const pages = doc.getPages();
  pages.forEach((p, i) => fn(p, i, pages.length));
}

const api = {
  compress: compressPdf,

  async count(data: Blob): Promise<number> {
    return (await load(data)).getPageCount();
  },

  /** Builds one document from any sequence of pages across any number of sources. */
  async assemble(sources: Blob[], pages: PageRef[], progress: ProgressFn): Promise<Blob> {
    const out = await PDFDocument.create();
    const loaded: PDFDocument[] = [];
    for (const [i, s] of sources.entries()) {
      loaded.push(await load(s));
      progress(((i + 1) / sources.length) * 0.4, "reading");
    }
    // one copyPages call per source shares fonts and images across its pages;
    // duplicated indexes still come back as distinct page objects
    const bySource = new Map<number, number[]>();
    pages.forEach((p, i) => bySource.set(p.src, [...(bySource.get(p.src) ?? []), i]));
    const copied: PDFPage[] = new Array(pages.length);
    for (const [src, order] of bySource) {
      const result = await out.copyPages(loaded[src]!, order.map((i) => pages[i]!.page));
      order.forEach((i, k) => (copied[i] = result[k]!));
    }
    pages.forEach((ref, i) => {
      const page = copied[i]!;
      if (ref.rotate) page.setRotation(degrees((page.getRotation().angle + ref.rotate) % 360));
      out.addPage(page);
      progress(0.4 + ((i + 1) / pages.length) * 0.5, "assembling");
    });
    return save(out);
  },

  async split(data: Blob, groups: number[][], progress: ProgressFn): Promise<Blob[]> {
    const src = await load(data);
    const outs: Blob[] = [];
    for (const [i, group] of groups.entries()) {
      const doc = await PDFDocument.create();
      (await doc.copyPages(src, group)).forEach((p) => doc.addPage(p));
      outs.push(await save(doc));
      progress((i + 1) / groups.length, "splitting");
    }
    return outs;
  },

  async watermark(data: Blob, opts: WatermarkOptions, progress: ProgressFn): Promise<Blob> {
    const doc = await load(data);
    const font = await doc.embedFont(StandardFonts.HelveticaBold);
    forEachPage(doc, (page, i, total) => {
      const { width, height } = page.getSize();
      const textWidth = font.widthOfTextAtSize(opts.text, opts.size);
      const angle = opts.diagonal ? Math.atan2(height, width) : 0;
      page.drawText(opts.text, {
        x: width / 2 - (Math.cos(angle) * textWidth) / 2,
        y: height / 2 - (Math.sin(angle) * textWidth) / 2,
        size: opts.size,
        font,
        color: rgb(0.5, 0.5, 0.5),
        opacity: opts.opacity,
        rotate: degrees((angle * 180) / Math.PI),
      });
      progress((i + 1) / total, "stamping");
    });
    return save(doc);
  },

  async number(data: Blob, opts: NumberingOptions, progress: ProgressFn): Promise<Blob> {
    const doc = await load(data);
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const size = 10;
    forEachPage(doc, (page, i, total) => {
      const n = i + opts.start;
      const last = total + opts.start - 1;
      const label = opts.format === "n" ? `${n}` : opts.format === "n / total" ? `${n} / ${last}` : `Page ${n} of ${last}`;
      const { width, height } = page.getSize();
      const w = font.widthOfTextAtSize(label, size);
      const margin = 28;
      const x = opts.position === "bottom-center" ? (width - w) / 2 : width - margin - w;
      const y = opts.position === "top-right" ? height - margin : margin - size / 2;
      page.drawText(label, { x, y, size, font, color: rgb(0.25, 0.25, 0.25) });
      progress((i + 1) / total, "numbering");
    });
    return save(doc);
  },

  async fromImages(images: { data: Blob; type: "jpg" | "png"; width: number; height: number }[], fit: "image" | "a4", progress: ProgressFn): Promise<Blob> {
    const doc = await PDFDocument.create();
    for (const [i, img] of images.entries()) {
      const bytes = await img.data.arrayBuffer();
      const embedded = img.type === "jpg" ? await doc.embedJpg(bytes) : await doc.embedPng(bytes);
      if (fit === "a4") {
        const [pw, ph] = img.width > img.height ? [842, 595] : [595, 842];
        const page = doc.addPage([pw, ph]);
        const k = Math.min((pw - 48) / img.width, (ph - 48) / img.height);
        page.drawImage(embedded, { x: (pw - img.width * k) / 2, y: (ph - img.height * k) / 2, width: img.width * k, height: img.height * k });
      } else {
        const k = 72 / 150;
        const page = doc.addPage([img.width * k, img.height * k]);
        page.drawImage(embedded, { x: 0, y: 0, width: img.width * k, height: img.height * k });
      }
      progress((i + 1) / images.length, "placing images");
    }
    return save(doc);
  },

  async metadata(data: Blob): Promise<{ title?: string; author?: string; pages: number }> {
    const doc = await load(data);
    return { title: doc.getTitle(), author: doc.getAuthor(), pages: doc.getPageCount() };
  },
};

export type PdfToolsApi = typeof api;
Comlink.expose(api);
