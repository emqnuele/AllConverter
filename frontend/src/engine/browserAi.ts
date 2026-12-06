// the language models some browsers ship and run on the device; nothing here talks to a server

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

async function check<T>(f: Factory<T> | undefined, opts?: object): Promise<AiAvailability> {
  if (!f) return "unsupported";
  try {
    const a = await f.availability(opts);
    return (["unavailable", "downloadable", "downloading", "available"].includes(a) ? a : "unavailable") as AiAvailability;
  } catch {
    return "unavailable";
  }
}

export type SummaryType = "key-points" | "tldr" | "teaser" | "headline";
export type SummaryLength = "short" | "medium" | "long";

export const summarizerAvailability = () => check(g.Summarizer, { type: "key-points", format: "markdown", length: "medium" });
export const translatorAvailability = (sourceLanguage: string, targetLanguage: string) => check(g.Translator, { sourceLanguage, targetLanguage });
export const detectorAvailability = () => check(g.LanguageDetector);

const monitor = (onDownload?: (p: number) => void) => (m: Monitor) => m.addEventListener("downloadprogress", (e) => onDownload?.(e.loaded));

/** Splits text into pieces under a size, at paragraph breaks where it can. */
function chunks(paragraphs: string[], max: number): string[] {
  const out: string[] = [];
  let cur = "";
  for (const p of paragraphs) {
    if (p.length > max) {
      if (cur) out.push(cur), (cur = "");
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
export async function summarize(
  paragraphs: string[],
  opts: { type: SummaryType; length: SummaryLength; onDownload?: (p: number) => void; onProgress?: (p: number) => void; title?: string },
): Promise<string> {
  if (!g.Summarizer) throw new Error("This browser has no built-in summarizer.");
  const base = { format: "markdown", sharedContext: opts.title ? `A document titled "${opts.title}".` : undefined, outputLanguage: "en", expectedInputLanguages: ["en"] };
  const final = await g.Summarizer.create({ ...base, type: opts.type, length: opts.length, monitor: monitor(opts.onDownload) });
  try {
    const text = paragraphs.join("\n\n");
    // characters are a safe stand-in for tokens: about four per token, with room to spare
    const quota = Math.max(2000, ((final.inputQuota ?? 4000) * 3.2) | 0);
    if (text.length <= quota) {
      opts.onProgress?.(0.5);
      return (await final.summarize(text)).trim();
    }
    const parts = chunks(paragraphs, quota);
    const brief = await g.Summarizer.create({ ...base, type: "tldr", length: "medium" });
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

export async function detectLanguage(sample: string): Promise<string | null> {
  if (!g.LanguageDetector) return null;
  try {
    const d = await g.LanguageDetector.create();
    try {
      const r = await d.detect(sample.slice(0, 4000));
      const top = r[0];
      return top && top.confidence > 0.4 && top.detectedLanguage !== "und" ? top.detectedLanguage : null;
    } finally {
      d.destroy();
    }
  } catch {
    return null;
  }
}

/** Translates paragraph by paragraph, handing each one back as soon as it is done. */
export async function translate(
  paragraphs: string[],
  from: string,
  to: string,
  opts: { onDownload?: (p: number) => void; onParagraph?: (i: number, text: string) => void; signal?: AbortSignal },
): Promise<string[]> {
  if (!g.Translator) throw new Error("This browser has no built-in translator.");
  const t = await g.Translator.create({ sourceLanguage: from, targetLanguage: to, monitor: monitor(opts.onDownload) });
  try {
    const out: string[] = [];
    for (const [i, p] of paragraphs.entries()) {
      if (opts.signal?.aborted) throw new DOMException("cancelled", "AbortError");
      const text = p.trim() ? await t.translate(p) : "";
      out.push(text);
      opts.onParagraph?.(i, text);
    }
    return out;
  } finally {
    t.destroy();
  }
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
