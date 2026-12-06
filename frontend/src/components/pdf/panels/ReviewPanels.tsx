import { ArrowDownUp, Camera, Copy, Download, Languages, Sparkles } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  LANGUAGES,
  detectLanguage,
  languageName,
  openSummarizer,
  summarize,
  summarizerAvailability,
  openTranslator,
  translate,
  translatorAvailability,
  type AiAvailability,
  type SummaryLength,
  type SummaryType,
} from "@/engine/browserAi";
import { pdfParagraphs } from "@/engine/pdf";
import { convertOnServer } from "@/engine/server";
import { download } from "@/lib/format";
import { useStore } from "@/state/store";
import Select from "../../ui/Select";
import { useStudio } from "../studio";
import { Apply, Choice, Note, Row, Stack, Switch } from "./ui";

const ScanDialog = lazy(() => import("../ScanDialog"));
const CompareDialog = lazy(() => import("../CompareDialog"));

function ServerOff() {
  return <Note tone="bad">This tool needs the server, which is turned off in settings.</Note>;
}

export function PptxPanel() {
  const s = useStudio();
  const [dpi, setDpi] = useState("150");
  const [notes, setNotes] = useState(true);
  return (
    <>
      <Row label="Slide sharpness" hint="Higher looks crisper on big screens and makes a larger file.">
        <Choice
          value={dpi}
          onChange={setDpi}
          label="Slide sharpness"
          options={[
            { value: "110", label: "Light" },
            { value: "150", label: "Sharp" },
            { value: "220", label: "Print" },
          ]}
        />
      </Row>
      <Switch label="Page text in speaker notes" hint="Keeps the words searchable and handy while you present." checked={notes} onChange={setNotes} />
      <Apply
        onClick={() =>
          s.run("Making slides", async ({ progress }) => {
            const { pdfToPptx } = await import("@/engine/pptx");
            const doc = await s.assemble();
            const blob = await pdfToPptx(doc, { dpi: Number(dpi), notes, title: s.baseName }, progress);
            return { kind: "file", blob, name: `${s.baseName}.pptx`, note: `${s.ws.pages.length} slides` };
          })
        }
      >
        Convert to PowerPoint
      </Apply>
      <Note>Each page becomes a slide picture of the page. Opens in PowerPoint, Keynote and Google Slides.</Note>
    </>
  );
}

export function ExcelPanel() {
  const s = useStudio();
  const [oneSheet, setOneSheet] = useState(false);
  return (
    <>
      <Switch label="All pages on one sheet" hint="Otherwise every page gets a sheet of its own." checked={oneSheet} onChange={setOneSheet} />
      <Apply
        onClick={() =>
          s.run("Reading tables", async ({ progress }) => {
            const { pdfToWorkbook } = await import("@/engine/pdfTables");
            const doc = await s.assemble();
            const blob = await pdfToWorkbook(doc, { oneSheet }, progress);
            return { kind: "file", blob, name: `${s.baseName}.xlsx`, note: "Excel workbook ready" };
          })
        }
      >
        Convert to Excel
      </Apply>
      <Note>Works best on PDFs made by a program, such as bank statements and invoices. Numbers become real numbers you can add up.</Note>
    </>
  );
}

/** The camera opens on top of the studio and the flattened pages join the document. */
export function ScanLauncher({ open, onClose }: { open: boolean; onClose(): void }) {
  const s = useStudio();
  if (!open) return null;
  return (
    <Suspense fallback={null}>
      <ScanDialog open={open} onClose={onClose} onDone={(files) => (onClose(), void s.ws.add(files))} />
    </Suspense>
  );
}

export function ScanPanel() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press mt-1 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink hover:opacity-90"
      >
        <Camera className="h-4 w-4" /> Scan pages
      </button>
      <Note>Use the camera or pick photos. The page edges are found and straightened, and the paper is cleaned up. Scanned pages are added after the ones here.</Note>
      <ScanLauncher open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function OcrPanel() {
  const s = useStudio();
  const installed = useStore((x) => x.caps?.ocr_languages);
  const operations = useStore((x) => x.caps?.operations.pdf);
  const options = useMemo(() => (installed?.length ? installed : ["eng"]), [installed]);
  const [langs, setLangs] = useState<string[]>(() => [options.includes("eng") ? "eng" : options[0]!]);
  if (!s.allowServer) return <ServerOff />;
  // the server only offers ocr where tesseract is installed
  if (operations && !operations.includes("ocr")) return <Note tone="bad">Text recognition isn't available on this server right now, so scanned pages can't be made searchable here.</Note>;
  const toggle = (l: string) => setLangs((cur) => (cur.includes(l) ? (cur.length > 1 ? cur.filter((x) => x !== l) : cur) : [...cur, l].slice(-3)));
  return (
    <>
      <Stack label="Languages in the document" hint="Pick up to three. The right language makes recognition much more accurate.">
        <div className="flex flex-wrap gap-1.5">
          {options.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={langs.includes(l)}
              onClick={() => toggle(l)}
              className={`press rounded-lg border px-2.5 py-1 text-[0.78rem] font-medium ${langs.includes(l) ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-faint"}`}
            >
              {TESS_NAME[l] ?? l}
            </button>
          ))}
        </div>
      </Stack>
      <Apply
        onClick={() =>
          s.run("Recognising text", async ({ progress }) => {
            const doc = await s.assemble();
            const r = await convertOnServer(doc, `${s.baseName}.pdf`, "pdf", "ocr", { lang: langs.join("+") }, progress);
            return { kind: "pdf", blob: r.blob, note: "Text is now searchable and can be copied" };
          })
        }
      >
        Make searchable
      </Apply>
      <Note>Only scanned pages are read, by Tesseract on the server; pages with real text stay as they are. Nothing changes how the pages look. The file is deleted right after.</Note>
    </>
  );
}

const TESS_NAME: Record<string, string> = {
  eng: "English",
  ita: "Italian",
  deu: "German",
  fra: "French",
  spa: "Spanish",
  por: "Portuguese",
  nld: "Dutch",
  pol: "Polish",
  rus: "Russian",
  ukr: "Ukrainian",
  tur: "Turkish",
  ara: "Arabic",
  chi_sim: "Chinese (Simplified)",
  chi_tra: "Chinese (Traditional)",
  jpn: "Japanese",
  kor: "Korean",
  hin: "Hindi",
};

export function ComparePanel() {
  const s = useStudio();
  const files = s.ws.sources.filter((x) => !x.hidden && !x.locked && !x.error && x.pages > 0);
  const [swap, setSwap] = useState(false);
  const [open, setOpen] = useState(false);
  if (files.length < 2) return <Note>Add the other version with the Add button above. The first file is treated as the old version and the second as the new one.</Note>;
  const pair = files.slice(0, 2);
  const [a, b] = swap ? [pair[1]!, pair[0]!] : [pair[0]!, pair[1]!];
  return (
    <>
      <div className="mt-1 space-y-1.5">
        <p className="flex items-center gap-2 rounded-lg bg-bad-soft/60 px-2.5 py-2 text-[0.8rem]">
          <span className="shrink-0 font-semibold text-bad">Old</span>
          <span className="min-w-0 truncate text-ink-2">{a.name}</span>
        </p>
        <button
          type="button"
          onClick={() => setSwap(!swap)}
          className="press mx-auto flex items-center gap-1 rounded-md px-2 py-0.5 text-[0.74rem] font-medium text-mute hover:bg-sunken hover:text-ink"
        >
          <ArrowDownUp className="h-3 w-3" /> Swap
        </button>
        <p className="flex items-center gap-2 rounded-lg bg-accent-soft px-2.5 py-2 text-[0.8rem]">
          <span className="shrink-0 font-semibold text-accent">New</span>
          <span className="min-w-0 truncate text-ink-2">{b.name}</span>
        </p>
      </div>
      {files.length > 2 && <Note>Only the first two files are compared.</Note>}
      <Apply onClick={() => setOpen(true)}>Compare</Apply>
      <Note>The words are compared one by one and the pages are overlaid to show changes in pictures and layout. Nothing is uploaded.</Note>
      {open && (
        <Suspense fallback={null}>
          <CompareDialog a={{ name: a.name, blob: a.blob }} b={{ name: b.name, blob: b.blob }} onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

/** Says plainly when the browser has no built-in model, and which browsers do. */
function AiState({ state, what }: { state: AiAvailability | null; what: string }) {
  if (state === null) return <Note>Checking for the AI built into your browser…</Note>;
  if (state === "unsupported")
    return (
      <div className="mt-1 rounded-xl border border-line bg-sunken/60 px-3 py-2.5 text-[0.78rem] leading-relaxed text-mute">
        <p className="font-medium text-ink-2">This browser has no built-in {what} yet.</p>
        <p className="mt-1">It runs on your device in recent desktop versions of Chrome and Edge. We don't send documents to an online AI instead, to keep them private.</p>
      </div>
    );
  if (state === "unavailable") return <Note tone="bad">The built-in {what} can't run on this device, usually for lack of memory or disk space.</Note>;
  if (state !== "available") return <Note>The first time, your browser downloads the model once. After that it works offline.</Note>;
  return null;
}

function Markdown({ text }: { text: string }) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    let live = true;
    void Promise.all([import("marked"), import("dompurify")]).then(async ([{ marked }, { default: DOMPurify }]) => {
      const raw = await marked.parse(text, { async: true });
      if (live) setHtml(DOMPurify.sanitize(raw));
    });
    return () => void (live = false);
  }, [text]);
  return <div className="prose-ai text-[0.84rem] leading-relaxed text-ink-2" dangerouslySetInnerHTML={{ __html: html }} />;
}

function useText() {
  const s = useStudio();
  return async (progress: (p: number) => void) => {
    const doc = await s.assemble();
    const pages = await pdfParagraphs(doc, (p) => progress(p * 0.25));
    const paragraphs = pages.flat().filter((p) => p.trim());
    if (!paragraphs.length) throw new Error("This PDF has no text to read, it is probably a scan. Run OCR on it first.");
    return paragraphs;
  };
}

export function SummarizePanel() {
  const s = useStudio();
  const read = useText();
  const [state, setState] = useState<AiAvailability | null>(null);
  const [type, setType] = useState<SummaryType>("key-points");
  const [length, setLength] = useState<SummaryLength>("medium");
  const [summary, setSummary] = useState<string | null>(null);
  useEffect(() => void summarizerAvailability().then(setState), []);
  const usable = state !== null && state !== "unsupported" && state !== "unavailable";
  return (
    <>
      <Row label="Style">
        <Select value={type} onChange={(e) => setType(e.target.value as SummaryType)} aria-label="Summary style">
          <option value="key-points">Key points</option>
          <option value="tldr">Short paragraph</option>
          <option value="teaser">Teaser</option>
          <option value="headline">Headline</option>
        </Select>
      </Row>
      <Row label="Length">
        <Choice
          value={length}
          onChange={setLength}
          label="Length"
          options={[
            { value: "short", label: "Short" },
            { value: "medium", label: "Medium" },
            { value: "long", label: "Long" },
          ]}
        />
      </Row>
      <AiState state={state} what="summarizer" />
      <Apply
        disabled={!usable}
        onClick={() =>
          s.run("Summarizing", async ({ progress, say }) => {
            setSummary(null);
            // asked for before anything is awaited, while the click still lets the browser download the model
            const summarizer = openSummarizer({
              type,
              length,
              title: s.baseName,
              onDownload: (p) => {
                say("Downloading the summary model");
                progress(0.25 + p * 0.15);
              },
            });
            summarizer.catch(() => {});
            let paragraphs: string[];
            try {
              paragraphs = await read(progress);
            } catch (e) {
              void summarizer.then(
                (m) => m.destroy(),
                () => {},
              );
              throw e;
            }
            const out = await summarize(
              paragraphs,
              summarizer.then((m) => (say("Summarizing"), m)),
              { type, length, title: s.baseName, onProgress: (p) => progress(0.4 + p * 0.55) },
            );
            setSummary(out);
            setState("available");
          })
        }
      >
        <Sparkles className="mr-1.5 -mt-0.5 inline h-4 w-4" /> Summarize
      </Apply>
      {summary && (
        <div className="mt-3 rounded-xl border border-line bg-surface p-3">
          <Markdown text={summary} />
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(summary)}
              className="press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-[0.78rem] font-medium text-ink-2 hover:border-faint"
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </button>
            <button
              type="button"
              onClick={() => download(new Blob([summary + "\n"], { type: "text/markdown" }), `${s.baseName}-summary.md`)}
              className="press flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-line text-[0.78rem] font-medium text-ink-2 hover:border-faint"
            >
              <Download className="h-3.5 w-3.5" /> Save
            </button>
          </div>
        </div>
      )}
      <Note>Written by the AI model inside your browser, on your device. Summaries can miss nuance, so check anything important against the document.</Note>
    </>
  );
}

const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Original and translation paragraph by paragraph, as a page that prints well to PDF too. */
function translationPage(title: string, from: string, to: string, src: string[], out: string[], side: boolean): string {
  const rows = src.map((p, i) => (side ? `<tr><td lang="${from}">${esc(p)}</td><td lang="${to}">${esc(out[i] ?? "")}</td></tr>` : `<p lang="${to}">${esc(out[i] ?? "")}</p>`)).join("\n");
  return `<!doctype html><html lang="${to}"><meta charset="utf-8"><title>${esc(title)} (${esc(languageName(to))})</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:${side ? "64rem" : "42rem"};margin:2rem auto;padding:0 1rem;color:#1f2937}table{border-collapse:collapse;width:100%}td{vertical-align:top;padding:.5rem .75rem;border-top:1px solid #e5e7eb;width:50%}td:first-child{color:#6b7280}h1{font-size:1.25rem}.m{color:#6b7280;font-size:.85rem}@media print{body{margin:0}}</style>
<h1>${esc(title)}</h1><p class="m">Translated from ${esc(languageName(from))} to ${esc(languageName(to))} on this device with AllConverter.</p>
${side ? `<table>${rows}</table>` : rows}</html>`;
}

export function TranslatePanel() {
  const s = useStudio();
  const read = useText();
  const [from, setFrom] = useState<string>("auto");
  const [to, setTo] = useState<string>(() => (typeof navigator !== "undefined" ? (navigator.language || "en").split("-")[0]! : "en"));
  const [state, setState] = useState<AiAvailability | null>(null);
  const [side, setSide] = useState(true);
  const [result, setResult] = useState<{ from: string; src: string[]; out: string[] } | null>(null);

  useEffect(() => {
    let live = true;
    const probe = from === "auto" ? (to === "en" ? "it" : "en") : from;
    void translatorAvailability(probe, to).then((a) => live && setState(a));
    return () => void (live = false);
  }, [from, to]);

  // with detect the real pair is only known after reading, so it may still work
  const usable = state !== null && state !== "unsupported" && (state !== "unavailable" || from === "auto");
  return (
    <>
      <Row label="From">
        <Select value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Source language">
          <option value="auto">Detect</option>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </Select>
      </Row>
      <Row label="To">
        <Select value={to} onChange={(e) => setTo(e.target.value)} aria-label="Target language">
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.name}
            </option>
          ))}
        </Select>
      </Row>
      <Switch label="Side by side with the original" checked={side} onChange={setSide} />
      <AiState state={state === "unavailable" && from === "auto" ? "downloadable" : state} what="translator" />
      <Apply
        disabled={!usable}
        onClick={() =>
          s.run("Translating", async ({ progress, say }) => {
            setResult(null);
            const onDownload = (p: number) => {
              say("Downloading the translation model");
              progress(0.25 + p * 0.1);
            };
            // asked for before anything is awaited, while the click still lets the browser download the model
            let translator = from !== "auto" && from !== to ? openTranslator(from, to, { onDownload }) : null;
            translator?.catch(() => {});
            try {
              const paragraphs = await read(progress);
              const lang = from === "auto" ? await detectLanguage(paragraphs.slice(0, 30).join("\n")) : from;
              if (!lang) throw new Error("The language of this PDF could not be detected. Pick it under From.");
              if (lang.split("-")[0] === to.split("-")[0]) throw new Error(`This PDF is already in ${languageName(to)}.`);
              if (!translator) {
                const a = await translatorAvailability(lang, to);
                if (a === "unavailable") throw new Error(`Your browser can't translate from ${languageName(lang)} to ${languageName(to)} yet.`);
                // the click has long passed by now; with the language filled in, the next one downloads straight away
                if (a !== "available" && !navigator.userActivation?.isActive) {
                  setFrom(lang);
                  throw new Error(`This PDF is in ${languageName(lang)}. Press Translate again to download the ${languageName(lang)} to ${languageName(to)} model, once.`);
                }
                translator = openTranslator(lang, to, { onDownload });
              }
              const ready = translator;
              translator = null;
              say("Getting the translation model ready");
              const out = await translate(
                paragraphs,
                ready.then((t) => (say("Translating"), t)),
                {
                  onParagraph: (i) => progress(0.35 + ((i + 1) / paragraphs.length) * 0.6),
                },
              );
              setResult({ from: lang, src: paragraphs, out });
              const html = translationPage(s.baseName, lang, to, paragraphs, out, side);
              return { kind: "file", blob: new Blob([html], { type: "text/html" }), name: `${s.baseName}-${to}.html`, note: `Translated from ${languageName(lang)}` };
            } finally {
              // a translator opened for a job that stopped early is let go
              void translator?.then(
                (t) => t.destroy(),
                () => {},
              );
            }
          })
        }
      >
        <Languages className="mr-1.5 -mt-0.5 inline h-4 w-4" /> Translate
      </Apply>
      {result && (
        <div className="mt-3 max-h-72 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-3 text-[0.8rem] leading-relaxed text-ink-2">
          {result.out.slice(0, 40).map((p, i) => (
            <p key={i} lang={to}>
              {p}
            </p>
          ))}
          {result.out.length > 40 && <p className="text-faint">…and {result.out.length - 40} more paragraphs in the download.</p>}
          <button
            type="button"
            onClick={() => {
              const w = window.open("", "_blank");
              if (!w) return;
              w.document.write(translationPage(s.baseName, result.from, to, result.src, result.out, side));
              w.document.close();
              w.focus();
              w.print();
            }}
            className="press flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-line text-[0.78rem] font-medium text-ink-2 hover:border-faint"
          >
            Print or save as PDF
          </button>
        </div>
      )}
      <Note>The translation model runs in your browser and works offline once downloaded. The layout of the PDF is not kept, only its text.</Note>
    </>
  );
}
