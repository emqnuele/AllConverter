import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import * as Comlink from "comlink";
import { pools } from "@/engine";
import { categoryOf, canonical, extOf } from "@/engine/formats";
import { closePdf, openPdf, PasswordRequired, renderPage } from "@/engine/pdf";
import type { Box } from "@/engine/workers/pdfedit";

export interface Source {
  id: string;
  name: string;
  /** always a pdf: images are wrapped into one-page pdfs on arrival */
  blob: Blob;
  pages: number;
  locked?: boolean;
  /** opens without a password but carries restrictions that stop it from being rebuilt */
  encrypted?: boolean;
  error?: string;
  /** blank pages live in sources of their own that are not shown as files */
  hidden?: boolean;
}

export interface PageItem {
  key: string;
  src: string;
  page: number;
  rotate: number;
}

interface Snapshot {
  sources: Source[];
  pages: PageItem[];
}

export interface Scan {
  blank: boolean;
  /** where the ink is, as shares of the page as it renders without extra rotation */
  box: Box;
}

const noop = Comlink.proxy(() => {});

async function imageToPdf(file: File): Promise<Blob> {
  const ext = canonical(extOf(file.name));
  const passthrough = ext === "jpg" || ext === "png";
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

/** pdf.js paints on the main thread; a few renders at a time keep scrolling and typing responsive. */
const queue: (() => void)[] = [];
let running = 0;
async function limited<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((go) => queue.push(go));
  running++;
  try {
    return await job();
  } finally {
    running--;
    queue.shift()?.();
  }
}

const pagesOf = (id: string, n: number): PageItem[] => Array.from({ length: n }, (_, i) => ({ key: `${id}:${i}`, src: id, page: i, rotate: 0 }));

/** Turns a box measured on the unrotated render by a further clockwise rotation. */
export function turnBox(b: Box, rotate: number): Box {
  let r = b;
  for (let k = 0; k < ((rotate / 90) % 4); k++) r = { l: 1 - r.b, t: r.l, r: 1 - r.t, b: r.r };
  return r;
}

export function usePdfSources() {
  const [state, setState] = useState<Snapshot>({ sources: [], pages: [] });
  const [history, setHistory] = useState({ past: 0, future: 0 });
  const past = useRef<Snapshot[]>([]);
  const future = useRef<Snapshot[]>([]);
  const stateRef = useRef(state);
  stateRef.current = state;
  const docs = useRef(new Map<string, PDFDocumentProxy>());
  const thumbs = useRef(new Map<string, Promise<string | null>>());
  const scans = useRef(new Map<string, Promise<Scan | null>>());

  const syncHistory = () => setHistory({ past: past.current.length, future: future.current.length });

  /** Remembers the current state so the next change can be undone. */
  const checkpoint = useCallback(() => {
    past.current.push(stateRef.current);
    if (past.current.length > 100) past.current.shift();
    future.current = [];
    syncHistory();
  }, []);

  const commit = useCallback(
    (fn: (s: Snapshot) => Snapshot, record = true) => {
      if (record) checkpoint();
      setState((s) => fn(s));
    },
    [checkpoint],
  );

  const open = useCallback(async (id: string, blob: Blob, password?: string) => {
    const doc = await openPdf(blob, password);
    const old = docs.current.get(id);
    if (old && old !== doc) await closePdf(old);
    docs.current.set(id, doc);
    const info = (await doc.getMetadata().catch(() => null))?.info as { EncryptFilterName?: string } | undefined;
    return { doc, encrypted: Boolean(info?.EncryptFilterName) };
  }, []);

  const register = useCallback(
    async (id: string, blob: Blob, password?: string) => {
      try {
        const { doc, encrypted } = await open(id, blob, password);
        setState((s) => {
          const rest = s.pages.filter((pg) => pg.src !== id);
          // files finish opening in any order; their pages still follow the order the files were added in
          const before = new Set(s.sources.slice(0, s.sources.findIndex((x) => x.id === id)).map((x) => x.id));
          const at = rest.reduce((n, pg, i) => (before.has(pg.src) ? i + 1 : n), 0);
          return {
            sources: s.sources.map((x) => (x.id === id ? { ...x, blob, pages: doc.numPages, locked: false, encrypted, error: undefined } : x)),
            pages: [...rest.slice(0, at), ...pagesOf(id, doc.numPages), ...rest.slice(at)],
          };
        });
      } catch (e) {
        setState((s) => ({
          ...s,
          sources: s.sources.map((x) =>
            x.id === id ? (e instanceof PasswordRequired ? { ...x, blob, locked: true } : { ...x, blob, error: "This file could not be opened as a PDF." }) : x,
          ),
        }));
      }
    },
    [open],
  );

  const add = useCallback(
    async (files: File[]) => {
      const accepted = files.filter((f) => extOf(f.name) === "pdf" || categoryOf(canonical(extOf(f.name))) === "image");
      if (!accepted.length) return;
      const fresh = accepted.map((f) => ({ id: crypto.randomUUID(), name: f.name, blob: f as Blob, pages: 0 }));
      commit((s) => ({ ...s, sources: [...s.sources, ...fresh] }));
      await Promise.all(
        fresh.map(async (src, i) => {
          const file = accepted[i]!;
          const blob = extOf(file.name) === "pdf" ? file : await imageToPdf(file).catch(() => null);
          if (!blob) {
            setState((s) => ({ ...s, sources: s.sources.map((x) => (x.id === src.id ? { ...x, error: "This image could not be read." } : x)) }));
            return;
          }
          await register(src.id, blob);
        }),
      );
    },
    [commit, register],
  );

  /** Makes a finished document the new starting point, keeping the old one a step back in history. */
  const replaceAll = useCallback(
    async (blob: Blob, name: string) => {
      const id = crypto.randomUUID();
      const { doc, encrypted } = await open(id, blob);
      commit(() => ({ sources: [{ id, name, blob, pages: doc.numPages, encrypted }], pages: pagesOf(id, doc.numPages) }));
    },
    [commit, open],
  );

  /** Swaps one file's bytes in place, for unlocking and repairing. */
  const replaceSource = useCallback(
    async (id: string, blob: Blob) => {
      checkpoint();
      await register(id, blob);
    },
    [checkpoint, register],
  );

  const setPages = useCallback((pages: PageItem[], record = true) => commit((s) => ({ ...s, pages }), record), [commit]);

  const insertBlank = useCallback(
    async (at: number, size: { w: number; h: number }) => {
      const id = crypto.randomUUID();
      const blob = await pools.pdftools.run((api) => api.blank(size.w, size.h));
      await open(id, blob);
      commit((s) => {
        const pages = [...s.pages];
        pages.splice(at, 0, { key: `${id}:0`, src: id, page: 0, rotate: 0 });
        return { sources: [...s.sources, { id, name: "Blank page", blob, pages: 1, hidden: true }], pages };
      });
    },
    [commit, open],
  );

  const duplicate = useCallback(
    (keys: Set<string>) =>
      commit((s) => ({
        ...s,
        pages: s.pages.flatMap((p) => (keys.has(p.key) ? [p, { ...p, key: `${p.src}:${p.page}:${crypto.randomUUID().slice(0, 8)}` }] : [p])),
      })),
    [commit],
  );

  const removeSource = useCallback(
    (id: string) => commit((s) => ({ sources: s.sources.filter((x) => x.id !== id), pages: s.pages.filter((pg) => pg.src !== id) })),
    [commit],
  );

  const moveSource = useCallback(
    (order: string[]) =>
      commit((s) => {
        const rank = new Map(order.map((id, i) => [id, i]));
        // pages keep their order within each file; files trade places as blocks
        return { sources: [...s.sources].sort((a, b) => (rank.get(a.id) ?? 1e9) - (rank.get(b.id) ?? 1e9)), pages: [...s.pages].sort((a, b) => (rank.get(a.src) ?? 1e9) - (rank.get(b.src) ?? 1e9)) };
      }),
    [commit],
  );

  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(stateRef.current);
    setState(prev);
    syncHistory();
  }, []);

  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(stateRef.current);
    setState(next);
    syncHistory();
  }, []);

  const reset = useCallback(() => {
    for (const doc of docs.current.values()) void closePdf(doc);
    docs.current.clear();
    for (const t of thumbs.current.values()) void t.then((u) => u && URL.revokeObjectURL(u));
    thumbs.current.clear();
    scans.current.clear();
    past.current = [];
    future.current = [];
    syncHistory();
    setState({ sources: [], pages: [] });
  }, []);

  /** A page as an image url; thumbnails are cached because the grid remounts them often. */
  const thumbnail = useCallback((src: string, page: number, width: number): Promise<string | null> => {
    const key = `${src}:${page}:${width}`;
    let hit = thumbs.current.get(key);
    if (!hit) {
      hit = (async () => {
        const doc = docs.current.get(src);
        if (!doc) return null;
        const canvas = await limited(() => renderPage(doc, page + 1, 72, width));
        const blob = "convertToBlob" in canvas ? await canvas.convertToBlob({ type: "image/webp", quality: 0.8 }) : null;
        return blob ? URL.createObjectURL(blob) : null;
      })().catch(() => null);
      thumbs.current.set(key, hit);
    }
    return hit;
  }, []);

  /** A sharp render for the page editor, turned the way the reader will see it. */
  const render = useCallback(async (src: string, page: number, rotate: number, maxSide: number) => {
    const doc = docs.current.get(src);
    if (!doc) return null;
    return renderPage(doc, page + 1, 300, maxSide, rotate);
  }, []);

  /** The page's visible size in points, as the reader sees it. */
  const pageSize = useCallback(async (src: string, page: number, rotate = 0) => {
    const doc = docs.current.get(src);
    if (!doc) return null;
    const p = await doc.getPage(page + 1);
    const v = p.getViewport({ scale: 1, rotation: (p.rotate + rotate) % 360 });
    return { w: v.width, h: v.height };
  }, []);

  const scan = useCallback((src: string, page: number): Promise<Scan | null> => {
    const key = `${src}:${page}`;
    let hit = scans.current.get(key);
    if (!hit) {
      hit = (async () => {
        const doc = docs.current.get(src);
        if (!doc) return null;
        const canvas = await limited(() => renderPage(doc, page + 1, 72, 200));
        const { width: w, height: h } = canvas;
        const data = (canvas.getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
        const rows = new Uint32Array(h);
        const cols = new Uint32Array(w);
        let ink = 0;
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const i = (y * w + x) * 4;
            // anything clearly darker than paper counts, so faint scan noise doesn't
            if (Math.min(data[i]!, data[i + 1]!, data[i + 2]!) < 225) {
              rows[y]!++;
              cols[x]!++;
              ink++;
            }
          }
        const first = (a: Uint32Array) => a.findIndex((v) => v > 1);
        const last = (a: Uint32Array) => a.length - 1 - [...a].reverse().findIndex((v) => v > 1);
        const t = first(rows);
        const l = first(cols);
        if (t < 0 || l < 0) return { blank: true, box: { l: 0, t: 0, r: 1, b: 1 } };
        return { blank: ink / (w * h) < 0.002, box: { l: l / w, t: t / h, r: (last(cols) + 1) / w, b: (last(rows) + 1) / h } };
      })().catch(() => null);
      scans.current.set(key, hit);
    }
    return hit;
  }, []);

  const docOf = useCallback((src: string) => docs.current.get(src) ?? null, []);

  useEffect(
    () => () => {
      for (const doc of docs.current.values()) void closePdf(doc);
    },
    [],
  );

  // one stable object, so effects that depend on the workspace don't rerun on every render
  return useMemo(
    () => ({
      sources: state.sources,
      pages: state.pages,
      canUndo: history.past > 0,
      canRedo: history.future > 0,
      setPages,
      checkpoint,
      add,
      register,
      replaceAll,
      replaceSource,
      insertBlank,
      duplicate,
      removeSource,
      moveSource,
      undo,
      redo,
      reset,
      thumbnail,
      render,
      pageSize,
      scan,
      docOf,
    }),
    [state, history, setPages, checkpoint, add, register, replaceAll, replaceSource, insertBlank, duplicate, removeSource, moveSource, undo, redo, reset, thumbnail, render, pageSize, scan, docOf],
  );
}

export type PdfWorkspace = ReturnType<typeof usePdfSources>;
