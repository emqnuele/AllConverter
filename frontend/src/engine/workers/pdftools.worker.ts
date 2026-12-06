/// <reference lib="webworker" />
import * as Comlink from "comlink";
import { PDFDocument, degrees, type PDFPage } from "pdf-lib";
import type { ProgressFn } from "../types";
import { addBookmarks, crop, edit, extractImages, fillForm, flatten, formFields, load, number, nup, rasterize, readMetadata, repair, resize, save, watermark, writeMetadata } from "./pdfedit";
import { compressPdf } from "./pdfshrink";
import { translateLayout } from "./pdftranslate";

export interface PageRef {
  /** index into the sources array */
  src: number;
  /** zero-based page index within that source */
  page: number;
  /** extra clockwise rotation in degrees */
  rotate: number;
}

export interface AssembleOptions {
  /** one outline entry per source, pointing at its first page in the result */
  bookmarks?: string[];
}

const api = {
  compress: compressPdf,
  watermark,
  number,
  edit,
  rasterize,
  crop,
  resize,
  nup,
  readMetadata,
  writeMetadata,
  formFields,
  fillForm,
  flatten,
  repair,
  extractImages,
  translateLayout,

  async count(data: Blob): Promise<number> {
    return (await load(data)).getPageCount();
  },

  /** Builds one document from any sequence of pages across any number of sources. */
  async assemble(sources: Blob[], pages: PageRef[], progress: ProgressFn, opts: AssembleOptions = {}): Promise<Blob> {
    const only = sources.length === 1 && !opts.bookmarks?.length ? sources[0]! : null;
    if (only) {
      const doc = await load(only);
      const untouched = pages.length === doc.getPageCount() && pages.every((p, i) => p.page === i);
      // the same pages in the same order keep forms, outlines and links, which copying pages would drop
      if (untouched) {
        if (pages.every((p) => !p.rotate)) return only;
        pages.forEach((p, i) => p.rotate && doc.getPage(i).setRotation(degrees((doc.getPage(i).getRotation().angle + p.rotate) % 360)));
        return save(doc);
      }
    }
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
    if (opts.bookmarks?.length) {
      const firsts = new Map<number, number>();
      pages.forEach((p, i) => !firsts.has(p.src) && firsts.set(p.src, i));
      await addBookmarks(out, [...firsts].sort((a, b) => a[1] - b[1]).map(([src, page]) => ({ title: opts.bookmarks![src] ?? `File ${src + 1}`, page })));
    }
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

  /** A blank page the size of the visible page it follows. */
  async blank(width: number, height: number): Promise<Blob> {
    const doc = await PDFDocument.create();
    doc.addPage([width, height]);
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
};

export type PdfToolsApi = typeof api;
Comlink.expose(api);
