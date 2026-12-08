import { defaultOcrLangs, OCR_LANGS } from "@/engine/ocr";
import { ArrowDownUp, Camera, Copy, Download, Languages, Sparkles } from "lucide-react";
import { lazy, Suspense, useEffect, useState } from "react";
import {
  LANGUAGES,
  detectLanguage,
  languageName,
  openSummarizer,
  summarize,
  summarizerAvailability,
  translate,
  type AiAvailability,
  type SummaryLength,
  type SummaryType,
  type TranslateStage,
} from "@/engine/browserAi";
import { canKeepLayout, translatePdfLayout } from "@/engine/pdfTranslate";
import { pdfParagraphs } from "@/engine/pdf";
import { convertOnServer } from "@/engine/server";
import { download } from "@/lib/format";
import { useStore } from "@/state/store";
import Select from "../../ui/Select";
import { useStudio } from "../studio";
import { Apply, Choice, Note, Row, Stack, Switch } from "./ui";

const ScanDialog = lazy(() => import("../ScanDialog"));
const CompareDialog = lazy(() => import("../CompareDialog"));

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
  const [langs, setLangs] = useState<string[]>(() => defaultOcrLangs());
  const [force, setForce] = useState(false);
  const serverLangs = useStore((x) => x.caps?.ocr_languages);
  const serverOcr = useStore((x) => x.caps?.operations.pdf?.includes("ocr") ?? false);
  const toggle = (l: string) => setLangs((cur) => (cur.includes(l) ? (cur.length > 1 ? cur.filter((x) => x !== l) : cur) : [...cur, l].slice(-3)));
  return (
    <>
      <Stack label="Languages in the document" hint="Pick up to three. The right language makes recognition much more accurate; each is downloaded once.">
        <div className="flex flex-wrap gap-1.5">
          {OCR_LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              aria-pressed={langs.includes(l.code)}
              onClick={() => toggle(l.code)}
              className={`press rounded-lg border px-2.5 py-1 text-[0.78rem] font-medium ${langs.includes(l.code) ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-faint"}`}
            >
              {l.name}
            </button>
          ))}
        </div>
      </Stack>
      <Switch label="Read every page" hint="Also pages that already have text, such as a scan with a poor text layer" checked={force} onChange={setForce} />
      <Apply
        onClick={() =>
          s.run("Recognising text", async ({ progress, say }) => {
            const doc = await s.assemble();
            const { ocrPdf } = await import("@/engine/pdfOcr");
            try {
              const r = await ocrPdf(doc, langs, (p, stage) => (progress(p), say(stage.charAt(0).toUpperCase() + stage.slice(1))), force);
              const pages = `${r.read} page${r.read === 1 ? "" : "s"}`;
              return { kind: "pdf", blob: r.blob, note: r.words ? `Text found on ${pages} is now searchable and can be copied` : `No text was found on ${pages}` };
            } catch (e) {
              // the device could not run tesseract (an old browser, a language file that didn't load): the server gets a second try
              const known = langs.filter((l) => serverLangs?.includes(l));
              if ((e as Error).name === "OcrRefused" || !s.allowServer || !serverOcr || !known.length) throw e;
              console.info("[allconverter] on-device ocr failed, retrying on server:", e);
              say("Recognising text on the server");
              const r = await convertOnServer(doc, `${s.baseName}.pdf`, "pdf", "ocr", { lang: known.join("+") }, progress);
              return { kind: "pdf", blob: r.blob, note: "Text is now searchable and can be copied (read on the server, file deleted right after)" };
            }
          })
        }
      >
        Make searchable
      </Apply>
      <Note>Tesseract reads the scanned pages on your device, so the document is not uploaded. An invisible layer of text is laid over each page; nothing changes how the pages look.</Note>
    </>
  );
}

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

type TranslateOutput = "pdf" | "text";

export function TranslatePanel() {
  const s = useStudio();
  const read = useText();
  const [from, setFrom] = useState<string>("auto");
  const [to, setTo] = useState<string>(() => (typeof navigator !== "undefined" ? (navigator.language || "en").split("-")[0]! : "en"));
  const [output, setOutput] = useState<TranslateOutput>("pdf");
  const [side, setSide] = useState(true);
  const [result, setResult] = useState<{ from: string; src: string[]; out: string[]; layout: boolean } | null>(null);
  const layout = output === "pdf" && canKeepLayout(to);

  const stage = (say: (l: string) => void, progress: (p: number) => void) => (st: TranslateStage, p: number) => {
    if (st === "downloading") (say("Downloading the language model"), progress(0.2 + p * 0.15));
    else if (st === "starting") say("Getting the translator ready");
    else (say("Translating"), progress(0.35 + p * 0.6));
  };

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
      <Row label="Result">
        <Choice
          value={output}
          onChange={setOutput}
          label="Result"
          options={[
            { value: "pdf", label: "Translated PDF" },
            { value: "text", label: "Text page" },
          ]}
        />
      </Row>
      {output === "pdf" && !canKeepLayout(to) && <Note tone="bad">A PDF in {languageName(to)} needs fonts and right to left or joined letters this tool can't draw yet, so you'll get a text page instead.</Note>}
      {!layout && <Switch label="Side by side with the original" checked={side} onChange={setSide} />}
      <Note>
        {layout
          ? "Every page keeps its pictures, drawings and colours; the words are replaced where they stood, in the same size and colour, and shrink a little where the translation runs longer."
          : "Only the text is kept, paragraph by paragraph, as a page you can read, print or save as PDF."}{" "}
        Translated on your device. The first time, each language downloads once, about 25 MB, and is kept for next time. Languages other than English go by way of English.
      </Note>
      <Apply
        disabled={from === to}
        onClick={() =>
          s.run("Translating", async ({ progress, say }) => {
            setResult(null);
            if (layout) {
              const doc = await s.assemble();
              const r = await translatePdfLayout(doc, from, to, { progress, say });
              setResult({ from: r.from, src: r.src, out: r.out, layout: true });
              return { kind: "pdf", blob: r.blob, note: `Translated from ${languageName(r.from)} to ${languageName(to)}` };
            }
            const paragraphs = await read(progress);
            const lang = from === "auto" ? await detectLanguage(paragraphs.slice(0, 30).join("\n")) : from;
            if (!lang) throw new Error("The language of this PDF could not be detected. Pick it under From.");
            if (lang.split("-")[0] === to.split("-")[0]) throw new Error(`This PDF is already in ${languageName(to)}.`);
            const out = await translate(paragraphs, lang, to, { onStage: stage(say, progress) });
            setResult({ from: lang, src: paragraphs, out, layout: false });
            const html = translationPage(s.baseName, lang, to, paragraphs, out, side);
            return { kind: "file", blob: new Blob([html], { type: "text/html" }), name: `${s.baseName}-${to}.html`, note: `Translated from ${languageName(lang)}` };
          })
        }
      >
        <Languages className="mr-1.5 -mt-0.5 inline h-4 w-4" /> Translate
      </Apply>
      {result && (
        <div className="mt-3 max-h-72 space-y-2 overflow-y-auto rounded-xl border border-line bg-surface p-3 text-[0.8rem] leading-relaxed text-ink-2">
          {result.layout && <p className="text-faint">The pages now show the translation. Save the PDF, or undo to get the original back.</p>}
          {result.out.slice(0, 40).map((p, i) => (
            <p key={i} lang={to}>
              {p}
            </p>
          ))}
          {result.out.length > 40 && <p className="text-faint">…and {result.out.length - 40} more {result.layout ? "passages in the PDF" : "paragraphs in the download"}.</p>}
          {!result.layout && (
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
          )}
        </div>
      )}
    </>
  );
}
