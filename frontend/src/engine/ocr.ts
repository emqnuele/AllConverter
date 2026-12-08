// text recognition on the device: Tesseract compiled to WebAssembly, with its worker, its core and the language files
// all served by this site, so a scanned page or a photo of a document is read without being uploaded

import type { Worker as TessWorker } from "tesseract.js";

/** The languages the site serves files for; keep in step with the tessdata list in scripts/fetch_models.py. */
export const OCR_LANGS: { code: string; name: string; iso: string }[] = [
  { code: "eng", name: "English", iso: "en" },
  { code: "ita", name: "Italian", iso: "it" },
  { code: "spa", name: "Spanish", iso: "es" },
  { code: "fra", name: "French", iso: "fr" },
  { code: "deu", name: "German", iso: "de" },
  { code: "por", name: "Portuguese", iso: "pt" },
  { code: "nld", name: "Dutch", iso: "nl" },
  { code: "pol", name: "Polish", iso: "pl" },
  { code: "ces", name: "Czech", iso: "cs" },
  { code: "ron", name: "Romanian", iso: "ro" },
  { code: "swe", name: "Swedish", iso: "sv" },
  { code: "tur", name: "Turkish", iso: "tr" },
  { code: "ell", name: "Greek", iso: "el" },
  { code: "rus", name: "Russian", iso: "ru" },
  { code: "ukr", name: "Ukrainian", iso: "uk" },
  { code: "ara", name: "Arabic", iso: "ar" },
  { code: "hin", name: "Hindi", iso: "hi" },
  { code: "vie", name: "Vietnamese", iso: "vi" },
  { code: "chi_sim", name: "Chinese (Simplified)", iso: "zh" },
  { code: "chi_tra", name: "Chinese (Traditional)", iso: "zh-tw" },
  { code: "jpn", name: "Japanese", iso: "ja" },
  { code: "kor", name: "Korean", iso: "ko" },
];

export const ocrName = (code: string) => OCR_LANGS.find((l) => l.code === code)?.name ?? code;

/** The visitor's own languages first, then English, which is on most documents somewhere. */
export function defaultOcrLangs(): string[] {
  const out: string[] = [];
  const wanted = typeof navigator === "undefined" ? [] : navigator.languages ?? [navigator.language];
  for (const tag of wanted) {
    const t = tag.toLowerCase();
    const hit = OCR_LANGS.find((l) => (t === "zh-tw" || t === "zh-hk" ? l.code === "chi_tra" : l.iso === t.split("-")[0]));
    if (hit && !out.includes(hit.code)) out.push(hit.code);
  }
  if (!out.includes("eng")) out.push("eng");
  return out.slice(0, 2);
}

export interface OcrWord {
  text: string;
  /** pixels of the picture that was read */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  confidence: number;
}

export interface OcrLine {
  text: string;
  words: OcrWord[];
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrResult {
  text: string;
  lines: OcrLine[];
  confidence: number;
}

let current: { key: string; worker: Promise<TessWorker> } | null = null;
let progressSink: ((p: number, stage: string) => void) | null = null;
let queue: Promise<unknown> = Promise.resolve();

/** one job at a time: a second would steal the shared progress sink, or terminate the worker under the first */
function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

async function workerFor(langs: string[]): Promise<TessWorker> {
  const key = langs.join("+");
  if (current?.key === key) return current.worker;
  const old = current;
  const worker = (async () => {
    if (old) void (await old.worker.catch(() => null))?.terminate();
    const { createWorker, OEM } = await import("tesseract.js");
    return createWorker(langs, OEM.LSTM_ONLY, {
      workerPath: "/tesseract/worker.min.js",
      corePath: "/tesseract",
      langPath: "/models/tessdata",
      gzip: false,
      // a classic worker from this origin; a blob worker would need a looser policy
      workerBlobURL: false,
      // the browser's own cache keeps the files, so the worker doesn't keep a second copy
      cacheMethod: "none",
      logger: (m) => {
        const stage = m.status.includes("loading") ? "loading the language" : m.status.includes("recogniz") ? "reading" : m.status;
        progressSink?.(m.progress, stage);
      },
    });
  })();
  current = { key, worker };
  worker.catch(() => current?.worker === worker && (current = null));
  return worker;
}

/** Reads the text in a picture, line by line with the place of every word. */
export async function recognize(image: ImageBitmap | HTMLCanvasElement | OffscreenCanvas | Blob, langs: string[], progress?: (p: number, stage: string) => void): Promise<OcrResult> {
  // the bitmap is read now: the caller may close it while the job still waits its turn
  const input = await ocrInput(image);
  return exclusive(() => recognizeNow(input, langs, progress));
}

async function ocrInput(image: ImageBitmap | HTMLCanvasElement | OffscreenCanvas | Blob): Promise<HTMLCanvasElement | Blob> {
  // the worker takes canvases and files; a bitmap or an offscreen canvas goes through a png
  if (image instanceof ImageBitmap) {
    const c = new OffscreenCanvas(image.width, image.height);
    c.getContext("2d")!.drawImage(image, 0, 0);
    return c.convertToBlob({ type: "image/png" });
  }
  if (image instanceof OffscreenCanvas) return image.convertToBlob({ type: "image/png" });
  return image;
}

async function recognizeNow(input: HTMLCanvasElement | Blob, langs: string[], progress?: (p: number, stage: string) => void): Promise<OcrResult> {
  const use = langs.length ? langs : ["eng"];
  progressSink = progress ?? null;
  try {
    const worker = await workerFor(use);
    const { data } = await worker.recognize(input, {}, { text: true, blocks: true });
    const lines: OcrLine[] = [];
    for (const block of data.blocks ?? [])
      for (const para of block.paragraphs)
        for (const line of para.lines) {
          const words = line.words
            .filter((w) => w.text.trim())
            .map((w) => ({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, confidence: w.confidence }));
          if (words.length) lines.push({ text: words.map((w) => w.text).join(" "), words, ...line.bbox });
        }
    return { text: data.text.replace(/\n{3,}/g, "\n\n").trim(), lines, confidence: data.confidence };
  } finally {
    progressSink = null;
  }
}

/**
 * The words of a picture as a PDF page of invisible text, in Tesseract's glyphless font, which carries any script.
 * Laid over the page the picture was rendered from, it makes a scan searchable and copyable without changing a pixel.
 */
export async function textLayerPdf(image: OffscreenCanvas | HTMLCanvasElement, langs: string[], progress?: (p: number, stage: string) => void): Promise<{ pdf: Uint8Array; words: number }> {
  const input = await ocrInput(image);
  return exclusive(() => textLayerNow(input, langs, progress));
}

async function textLayerNow(input: HTMLCanvasElement | Blob, langs: string[], progress?: (p: number, stage: string) => void): Promise<{ pdf: Uint8Array; words: number }> {
  progressSink = progress ?? null;
  try {
    const worker = await workerFor(langs.length ? langs : ["eng"]);
    const { data } = await worker.recognize(input, { pdfTextOnly: true, pdfTitle: "OCR" }, { pdf: true, text: true });
    if (!data.pdf) throw new Error("The text layer could not be made.");
    return { pdf: new Uint8Array(data.pdf), words: data.text.split(/\s+/).filter(Boolean).length };
  } finally {
    progressSink = null;
  }
}

/** Lets go of the worker and the language files it holds in memory. */
export function releaseOcr(): Promise<void> {
  return exclusive(async () => {
    const c = current;
    current = null;
    if (c) await (await c.worker.catch(() => null))?.terminate();
  });
}

/**
 * A picture made ready for reading: Tesseract wants letters around 30 pixels tall, so small screenshots and phone
 * photos of a page are enlarged, and huge ones scaled down to keep memory in check.
 */
export async function prepareForOcr(file: Blob): Promise<ImageBitmap> {
  const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
  const long = Math.max(bm.width, bm.height);
  const k = long < 1600 ? Math.min(3, 2400 / long) : long > 5000 ? 5000 / long : 1;
  if (k === 1) return bm;
  const out = await createImageBitmap(bm, { resizeWidth: Math.round(bm.width * k), resizeHeight: Math.round(bm.height * k), resizeQuality: "high" });
  bm.close();
  return out;
}
