import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import * as Comlink from "comlink";
import { pools } from "@/engine";
import { categoryOf, canonical, extOf } from "@/engine/formats";
import { closePdf, openPdf, PasswordRequired, renderPage } from "@/engine/pdf";

export interface Source {
  id: string;
  name: string;
  /** always a pdf: images are wrapped into one-page pdfs on arrival */
  blob: Blob;
  pages: number;
  locked?: boolean;
  error?: string;
}

export interface PageItem {
  key: string;
  src: string;
  page: number;
  rotate: number;
}

async function imageToPdf(file: File): Promise<Blob> {
  const ext = canonical(extOf(file.name));
  const passthrough = ext === "jpg" || ext === "png";
  const noop = Comlink.proxy(() => {});
  let data: Blob = file;
  let type: "jpg" | "png" = ext === "png" ? "png" : "jpg";
  let width = 0;
  let height = 0;
  if (passthrough) {
    const bmp = await createImageBitmap(file);
    width = bmp.width;
    height = bmp.height;
    bmp.close();
  } else {
    // pdf-lib only embeds jpeg and png, so everything else is re-encoded first
    const r = await pools.image.run((api) => api.convert(file, ext, "jpg", { quality: 92 }, noop));
    data = r.blob;
    type = "jpg";
    width = r.width ?? 1000;
    height = r.height ?? 1000;
  }
  return pools.pdftools.run((api) => api.fromImages([{ data, type, width, height }], "image", noop));
}

export function usePdfSources() {
  const [sources, setSources] = useState<Source[]>([]);
  const [pages, setPages] = useState<PageItem[]>([]);
  const docs = useRef(new Map<string, PDFDocumentProxy>());

  const register = useCallback(async (id: string, blob: Blob, password?: string) => {
    try {
      const doc = await openPdf(blob, password);
      docs.current.get(id) && (await closePdf(docs.current.get(id)!));
      docs.current.set(id, doc);
      setSources((s) => s.map((x) => (x.id === id ? { ...x, blob, pages: doc.numPages, locked: false, error: undefined } : x)));
      setPages((p) => [
        ...p.filter((pg) => pg.src !== id),
        ...Array.from({ length: doc.numPages }, (_, i) => ({ key: `${id}:${i}`, src: id, page: i, rotate: 0 })),
      ]);
    } catch (e) {
      setSources((s) =>
        s.map((x) =>
          x.id === id ? (e instanceof PasswordRequired ? { ...x, blob, locked: true } : { ...x, error: "This file could not be opened as a PDF." }) : x,
        ),
      );
    }
  }, []);

  const add = useCallback(
    async (files: File[]) => {
      const accepted = files.filter((f) => extOf(f.name) === "pdf" || categoryOf(canonical(extOf(f.name))) === "image");
      const fresh = accepted.map((f) => ({ id: crypto.randomUUID(), name: f.name, blob: f as Blob, pages: 0 }));
      setSources((s) => [...s, ...fresh]);
      await Promise.all(
        fresh.map(async (src, i) => {
          const file = accepted[i]!;
          const blob = extOf(file.name) === "pdf" ? file : await imageToPdf(file).catch(() => null);
          if (!blob) {
            setSources((s) => s.map((x) => (x.id === src.id ? { ...x, error: "This image could not be read." } : x)));
            return;
          }
          await register(src.id, blob);
        }),
      );
    },
    [register],
  );

  const removeSource = useCallback((id: string) => {
    const doc = docs.current.get(id);
    if (doc) void closePdf(doc);
    docs.current.delete(id);
    setSources((s) => s.filter((x) => x.id !== id));
    setPages((p) => p.filter((pg) => pg.src !== id));
  }, []);

  const reset = useCallback(() => {
    for (const doc of docs.current.values()) void closePdf(doc);
    docs.current.clear();
    setSources([]);
    setPages([]);
  }, []);

  const thumbnail = useCallback(async (src: string, page: number, width: number): Promise<string | null> => {
    const doc = docs.current.get(src);
    if (!doc) return null;
    const canvas = await renderPage(doc, page + 1, 72, width);
    const blob = "convertToBlob" in canvas ? await canvas.convertToBlob({ type: "image/webp", quality: 0.8 }) : null;
    return blob ? URL.createObjectURL(blob) : null;
  }, []);

  useEffect(() => () => {
    for (const doc of docs.current.values()) void closePdf(doc);
  }, []);

  return { sources, pages, setPages, add, register, removeSource, reset, thumbnail };
}
