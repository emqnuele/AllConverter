// the language models some browsers ship, and firefox's translator as a fallback; documents never leave the device
import * as Comlink from "comlink";
import { WorkerPool } from "./pool";
import type { TranslateWorkerApi } from "./workers/translate.worker";

export type AiAvailability = "unsupported" | "unavailable" | "downloadable" | "downloading" | "available";

interface Monitor {
  addEventListener(type: "downloadprogress", fn: (e: { loaded: number }) => void): void;
}

interface SummarizerLike {
  summarize(text: string, opts?: { context?: string }): Promise<string>;
  measureInputUsage?(text: string): Promise<number>;
  inputQuota?: number;
  destroy(): void;
}

interface TranslatorLike {
  translate(text: string): Promise<string>;
  destroy(): void;
}

interface DetectorLike {
  detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]>;
  destroy(): void;
}

type Factory<T> = {
  availability(opts?: object): Promise<string>;
  create(opts?: Record<string, unknown> & { monitor?: (m: Monitor) => void }): Promise<T>;
};

const g = globalThis as unknown as { Summarizer?: Factory<SummarizerLike>; Translator?: Factory<TranslatorLike>; LanguageDetector?: Factory<DetectorLike> };

async function check<T>(f: Factory<T> | undefined, opts?: object, wait = 8000): Promise<AiAvailability> {
  if (!f) return "unsupported";
  try {
    // some builds expose the api but never answer; after a while that is as good as unavailable
    const late = new Promise<string>((ok) => setTimeout(() => ok("unavailable"), wait));
    const a = await Promise.race([f.availability(opts), late]);
    return (["unavailable", "downloadable", "downloading", "available"].includes(a) ? a : "unavailable") as AiAvailability;
  } catch {
    return "unavailable";
  }
}

export type SummaryType = "key-points" | "tldr" | "teaser" | "headline";
export type SummaryLength = "short" | "medium" | "long";

export const summarizerAvailability = () => check(g.Summarizer, { type: "key-points", format: "markdown", length: "medium" });
export const detectorAvailability = () => check(g.LanguageDetector);

const monitor = (onDownload?: (p: number) => void) => (m: Monitor) => m.addEventListener("downloadprogress", (e) => onDownload?.(e.loaded));

/** Splits text into pieces under a size, at paragraph breaks where it can. */
function chunks(paragraphs: string[], max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of paragraphs) {
    if (p.length > max) {
      if (cur) (out.push(cur), (cur = ""));
      for (let i = 0; i < p.length; i += max) out.push(p.slice(i, i + max));
    } else if (cur.length + p.length + 2 > max) {
      out.push(cur);
      cur = p;
    } else cur = cur ? `${cur}\n\n${p}` : p;
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Long documents don't fit the model's input at once: each part is summarised briefly,
 * then the summaries are summarised in the form asked for.
 */
type SummaryOptions = { type: SummaryType; length: SummaryLength; title?: string };

const summaryBase = (title?: string) => ({ format: "markdown", sharedContext: title ? `A document titled "${title}".` : undefined, outputLanguage: "en", expectedInputLanguages: ["en"] });

/** Opens the summarizer; like the translator, straight from a click, so a model still to download can start. */
export function openSummarizer(opts: SummaryOptions & { onDownload?: (p: number) => void }): Promise<SummarizerLike> {
  if (!g.Summarizer) return Promise.reject(new Error("This browser has no built-in summarizer."));
  return g.Summarizer.create({ ...summaryBase(opts.title), type: opts.type, length: opts.length, monitor: monitor(opts.onDownload) }).catch((e: Error) => {
    if (e?.name === "NotAllowedError") throw new Error("Press Summarize again to download the summary model. It's needed once.");
    throw e;
  });
}

export async function summarize(paragraphs: string[], summarizer: Promise<SummarizerLike>, opts: SummaryOptions & { onProgress?: (p: number) => void }): Promise<string> {
  const base = summaryBase(opts.title);
  const final = await summarizer;
  try {
    const text = paragraphs.join("\n\n");
    // characters are a safe stand-in for tokens: about four per token, with room to spare
    const quota = Math.max(2000, ((final.inputQuota ?? 4000) * 3.2) | 0);
    if (text.length <= quota) {
      opts.onProgress?.(0.5);
      return (await final.summarize(text)).trim();
    }
    const parts = chunks(paragraphs, quota);
    const brief = await g.Summarizer!.create({ ...base, type: "tldr", length: "medium" });
    const notes: string[] = [];
    try {
      for (const [i, part] of parts.entries()) {
        notes.push(await brief.summarize(part, { context: `Part ${i + 1} of ${parts.length}.` }));
        opts.onProgress?.((i + 1) / (parts.length + 1));
      }
    } finally {
      brief.destroy();
    }
    let joined = notes.join("\n\n");
    if (joined.length > quota) joined = joined.slice(0, quota);
    return (await final.summarize(joined, { context: "These are summaries of consecutive parts of one long document." })).trim();
  } finally {
    final.destroy();
  }
}

/** franc names languages by ISO 639-3; these are the ones the translator offers. */
const ISO3: Record<string, string> = {
  eng: "en", ita: "it", spa: "es", fra: "fr", deu: "de", por: "pt", nld: "nl", pol: "pl", swe: "sv", dan: "da", nob: "no", nno: "no",
  fin: "fi", ces: "cs", slk: "sk", ron: "ro", hun: "hu", ell: "el", bul: "bg", hrv: "hr", slv: "sl", lit: "lt", lvs: "lv", ekk: "et",
  ukr: "uk", rus: "ru", tur: "tr", arb: "ar", heb: "he", hin: "hi", ben: "bn", tam: "ta", tel: "te", mar: "mr", kan: "kn", tha: "th",
  vie: "vi", ind: "id", jpn: "ja", kor: "ko", cmn: "zh",
};

export async function detectLanguage(sample: string): Promise<string | null> {
  const text = sample.slice(0, 4000);
  if (g.LanguageDetector) {
    try {
      const d = await g.LanguageDetector.create();
      try {
        const top = (await d.detect(text))[0];
        if (top && top.confidence > 0.4 && top.detectedLanguage !== "und") return top.detectedLanguage;
      } finally {
        d.destroy();
      }
    } catch {
      // the browser's detector may need a download it can't start; the bundled one needs none
    }
  }
  const { franc } = await import("franc");
  // only languages the translator offers, or short english reads as scots and italian as corsican
  return ISO3[franc(text, { minLength: 20, only: Object.keys(ISO3) })] ?? null;
}

let pool: WorkerPool<TranslateWorkerApi> | null = null;
const translatorPool = () => (pool ??= new WorkerPool<TranslateWorkerApi>(() => new Worker(new URL("./workers/translate.worker.ts", import.meta.url), { type: "module" }), 1));

export type TranslateStage = "downloading" | "starting" | "translating";

/**
 * Translates paragraph by paragraph on the device. The browser's own model is used when it is already
 * downloaded, since it is the quickest; otherwise firefox's translator, which works in every browser.
 */
export async function translate(
  paragraphs: string[],
  from: string,
  to: string,
  opts: { onStage?: (stage: TranslateStage, p: number) => void; onParagraph?: (i: number, text: string) => void; signal?: AbortSignal } = {},
): Promise<string[]> {
  // a browser that is slow to say so has no model ready, and the fallback is quick to start
  if ((await check(g.Translator, { sourceLanguage: from, targetLanguage: to }, 1500)) === "available") {
    try {
      const t = await g.Translator!.create({ sourceLanguage: from, targetLanguage: to });
      try {
        const out: string[] = [];
        for (const [i, p] of paragraphs.entries()) {
          if (opts.signal?.aborted) throw new DOMException("cancelled", "AbortError");
          const text = p.trim() ? await t.translate(p) : "";
          out.push(text);
          opts.onParagraph?.(i, text);
          opts.onStage?.("translating", (i + 1) / paragraphs.length);
        }
        return out;
      } finally {
        t.destroy();
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") throw e;
      // a browser model that fails is no reason to give up: the bundled translator takes over
    }
  }
  const stage = Comlink.proxy((s: TranslateStage, p: number) => opts.onStage?.(s, p));
  const each = opts.onParagraph && Comlink.proxy(opts.onParagraph);
  return translatorPool().run((api) => api.translate(from, to, paragraphs, stage, each), opts.signal);
}

export const LANGUAGES: { code: string; name: string }[] = [
  { code: "en", name: "English" },
  { code: "it", name: "Italian" },
  { code: "es", name: "Spanish" },
  { code: "fr", name: "French" },
  { code: "de", name: "German" },
  { code: "pt", name: "Portuguese" },
  { code: "nl", name: "Dutch" },
  { code: "pl", name: "Polish" },
  { code: "sv", name: "Swedish" },
  { code: "da", name: "Danish" },
  { code: "no", name: "Norwegian" },
  { code: "fi", name: "Finnish" },
  { code: "cs", name: "Czech" },
  { code: "sk", name: "Slovak" },
  { code: "ro", name: "Romanian" },
  { code: "hu", name: "Hungarian" },
  { code: "el", name: "Greek" },
  { code: "bg", name: "Bulgarian" },
  { code: "hr", name: "Croatian" },
  { code: "sl", name: "Slovenian" },
  { code: "lt", name: "Lithuanian" },
  { code: "lv", name: "Latvian" },
  { code: "et", name: "Estonian" },
  { code: "uk", name: "Ukrainian" },
  { code: "ru", name: "Russian" },
  { code: "tr", name: "Turkish" },
  { code: "ar", name: "Arabic" },
  { code: "he", name: "Hebrew" },
  { code: "hi", name: "Hindi" },
  { code: "bn", name: "Bengali" },
  { code: "ta", name: "Tamil" },
  { code: "te", name: "Telugu" },
  { code: "mr", name: "Marathi" },
  { code: "kn", name: "Kannada" },
  { code: "th", name: "Thai" },
  { code: "vi", name: "Vietnamese" },
  { code: "id", name: "Indonesian" },
  { code: "ja", name: "Japanese" },
  { code: "ko", name: "Korean" },
  { code: "zh", name: "Chinese (Simplified)" },
  { code: "zh-Hant", name: "Chinese (Traditional)" },
];

export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code || code.startsWith(l.code + "-"))?.name ?? code;
