/// <reference lib="webworker" />
import * as Comlink from "comlink";
import type { DocumentOptions, ProgressFn, WorkerResult } from "../types";
import { LocalUnsupported } from "../types";
import { htmlPage, escapeHtml, escapeXml, xmlTag } from "../text";
import { parseCaptions, toPlainText, toSrt, toVtt } from "../captions";

type Row = unknown[];
type XLSXModule = typeof import("xlsx");

let xlsxModule: XLSXModule | null = null;
async function xlsx(): Promise<XLSXModule> {
  xlsxModule ??= await import("xlsx");
  return xlsxModule;
}

function sniffDelimiter(sample: string): string {
  const lines = sample.split(/\r?\n/, 20).filter(Boolean);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", ";", "\t", "|"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    const consistent = counts.every((c) => c === counts[0]);
    const score = (counts[0] ?? 0) * (consistent ? 2 : 1);
    if (score > bestScore) {
      best = d;
      bestScore = score;
    }
  }
  return best;
}

function flatten(obj: Record<string, unknown>, prefix = "", out: Record<string, unknown> = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flatten(v as Record<string, unknown>, key, out);
    else out[key] = Array.isArray(v) ? JSON.stringify(v) : v;
  }
  return out;
}

function recordsFromJson(text: string): Record<string, unknown>[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error(`Invalid JSON: ${(e as Error).message}`);
  }
  if (data && typeof data === "object" && !Array.isArray(data)) {
    const lists = Object.values(data).filter(Array.isArray);
    data = lists.length === 1 ? lists[0] : [data];
  }
  const arr = Array.isArray(data) ? data : [data];
  return arr.map((r) => (r && typeof r === "object" && !Array.isArray(r) ? flatten(r as Record<string, unknown>) : { value: r }));
}

function inferCell(v: unknown): unknown {
  if (typeof v !== "string") return v ?? null;
  if (/^-?(0|[1-9]\d{0,15})(\.\d+)?$/.test(v)) return Number(v);
  if (v === "true" || v === "false") return v === "true";
  return v === "" ? null : v;
}

async function readWorkbook(file: Blob, ext: string) {
  const X = await xlsx();
  if (ext === "csv" || ext === "tsv") {
    const text = await file.text();
    const FS = ext === "tsv" ? "\t" : sniffDelimiter(text.slice(0, 64_000));
    return X.read(text, { type: "string", FS, raw: true, dense: true });
  }
  if (ext === "json") {
    const wb = X.utils.book_new();
    X.utils.book_append_sheet(wb, X.utils.json_to_sheet(recordsFromJson(await file.text()), { dense: true }), "data");
    return wb;
  }
  return X.read(await file.arrayBuffer(), { type: "array", dense: true, cellDates: true });
}

function markdownTable(rows: Row[]): string {
  if (!rows.length) return "";
  const width = Math.max(...rows.map((r) => r.length));
  const cell = (v: unknown) => String(v ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
  const lines = rows.map((r) => "| " + Array.from({ length: width }, (_, i) => cell(r[i])).join(" | ") + " |");
  lines.splice(1, 0, "|" + " --- |".repeat(width));
  return lines.join("\n");
}

async function sheets(file: Blob, srcExt: string, target: string, opts: DocumentOptions, progress: ProgressFn): Promise<Blob> {
  const X = await xlsx();
  progress(0.1, "reading workbook");
  const wb = await readWorkbook(file, srcExt);
  progress(0.6, "writing");
  const sheetName = wb.SheetNames[Math.min(opts.sheet ?? 0, wb.SheetNames.length - 1)]!;
  const ws = wb.Sheets[sheetName]!;
  const typed = srcExt === "csv" || srcExt === "tsv";
  switch (target) {
    case "xlsx":
    case "ods":
      return new Blob([X.write(wb, { bookType: target, type: "array", compression: true })]);
    case "csv":
      return new Blob([X.utils.sheet_to_csv(ws, { FS: opts.delimiter ?? ",", blankrows: false })]);
    case "tsv":
      return new Blob([X.utils.sheet_to_csv(ws, { FS: "\t", blankrows: false })]);
    case "txt":
      return new Blob([
        wb.SheetNames.map((n) => `# ${n}\n` + X.utils.sheet_to_csv(wb.Sheets[n]!, { FS: "\t", blankrows: false })).join("\n\n"),
      ]);
    case "json": {
      const rows = X.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null, raw: true });
      const out = typed ? rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, inferCell(v)]))) : rows;
      return new Blob([JSON.stringify(out, null, 2)]);
    }
    case "md":
      return new Blob([
        wb.SheetNames.map((n) => `## ${n}\n\n` + markdownTable(X.utils.sheet_to_json<Row>(wb.Sheets[n]!, { header: 1, defval: "" }))).join("\n\n") + "\n",
      ]);
    case "html": {
      const body = wb.SheetNames.map((n) => `<h2>${escapeHtml(n)}</h2>` + X.utils.sheet_to_html(wb.Sheets[n]!, { header: "", footer: "" })).join("");
      return new Blob([htmlPage(body, srcExt.toUpperCase())]);
    }
    case "xml": {
      const rows = X.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: "" });
      const xml = rows
        .map((r) => "  <row>\n" + Object.entries(r).map(([k, v], i) => `    <${xmlTag(k, i)}>${escapeXml(String(v))}</${xmlTag(k, i)}>`).join("\n") + "\n  </row>")
        .join("\n");
      return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n<rows>\n${xml}\n</rows>\n`]);
    }
  }
  throw new LocalUnsupported(`no local writer for .${target}`);
}

async function docx(file: Blob, target: string, progress: ProgressFn): Promise<Blob> {
  // the browser build bundles its own zip reader and needs no dom
  const mammoth = (await import("mammoth/mammoth.browser.js")).default as typeof import("mammoth");
  const arrayBuffer = await file.arrayBuffer();
  progress(0.2, "reading document");
  if (target === "txt") return new Blob([(await mammoth.extractRawText({ arrayBuffer })).value]);
  if (target === "md") {
    const md = await (mammoth as unknown as { convertToMarkdown: typeof mammoth.convertToHtml }).convertToMarkdown({ arrayBuffer });
    return new Blob([md.value]);
  }
  const html = await mammoth.convertToHtml({ arrayBuffer });
  return new Blob([htmlPage(html.value, "Document")]);
}

async function markdown(file: Blob, srcExt: string, target: string): Promise<Blob> {
  const text = await file.text();
  if (srcExt === "txt") {
    if (target === "md") return new Blob([text]);
    const body = text.split(/\n{2,}/).map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`).join("\n");
    return new Blob([htmlPage(body, "Document")]);
  }
  const { marked } = await import("marked");
  const html = await marked.parse(text, { gfm: true, breaks: false });
  if (target === "html") return new Blob([htmlPage(html, "Document")]);
  // txt: strip markup but keep paragraph structure
  const plain = html
    .replace(/<\/(p|h\d|li|tr|pre|blockquote)>/g, "\n\n")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n");
  return new Blob([plain.trim() + "\n"]);
}

async function jsonToXml(file: Blob): Promise<Blob> {
  const data = JSON.parse(await file.text());
  const build = (key: string, value: unknown, depth: number): string => {
    const pad = "  ".repeat(depth);
    const tag = xmlTag(key, 0);
    if (Array.isArray(value)) return value.map((v) => build(key, v, depth)).join("\n");
    if (value && typeof value === "object") {
      const inner = Object.entries(value).map(([k, v]) => build(k, v, depth + 1)).join("\n");
      return `${pad}<${tag}>\n${inner}\n${pad}</${tag}>`;
    }
    return `${pad}<${tag}>${escapeXml(String(value ?? ""))}</${tag}>`;
  };
  const body = Array.isArray(data) ? data.map((v) => build("item", v, 1)).join("\n") : Object.entries(data).map(([k, v]) => build(k, v, 1)).join("\n");
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n<root>\n${body}\n</root>\n`]);
}

const SHEETS = new Set(["xlsx", "xls", "xlsm", "xlsb", "ods", "numbers", "csv", "tsv", "json"]);

async function subtitles(file: Blob, target: string): Promise<Blob> {
  const cues = parseCaptions(await file.text());
  if (!cues.length) throw new Error("No subtitles were found in this file.");
  if (target === "srt") return new Blob([toSrt(cues)]);
  if (target === "vtt") return new Blob([toVtt(cues)]);
  return new Blob([toPlainText(cues)]);
}

async function yamlFile(file: Blob, srcExt: string, target: string, opts: DocumentOptions, progress: ProgressFn): Promise<Blob> {
  const YAML = await import("yaml");
  if (srcExt === "yaml" || srcExt === "yml") {
    let data: unknown;
    try {
      data = YAML.parse(await file.text());
    } catch (e) {
      throw new Error(`Invalid YAML: ${(e as Error).message}`);
    }
    const json = new Blob([JSON.stringify(data, null, 2)]);
    if (target === "json") return json;
    // tables go through the json path so nested fields flatten the same way
    return sheets(json, "json", target, opts, progress);
  }
  // to yaml: json keeps its shape, every table becomes a list of rows
  const data = srcExt === "json" ? JSON.parse(await file.text()) : JSON.parse(await (await sheets(file, srcExt, "json", opts, progress)).text());
  return new Blob([YAML.stringify(data)]);
}

const api = {
  async convert(file: Blob, srcExt: string, target: string, opts: DocumentOptions, progress: ProgressFn): Promise<WorkerResult> {
    let blob: Blob;
    if (srcExt === "srt" || srcExt === "vtt") blob = await subtitles(file, target);
    else if (srcExt === "yaml" || srcExt === "yml" || target === "yaml") blob = await yamlFile(file, srcExt, target, opts, progress);
    else if (srcExt === "docx") blob = await docx(file, target, progress);
    else if (srcExt === "json" && target === "xml") blob = await jsonToXml(file);
    else if (SHEETS.has(srcExt)) blob = await sheets(file, srcExt, target, opts, progress);
    else if (srcExt === "md" || srcExt === "txt") blob = await markdown(file, srcExt, target);
    else throw new LocalUnsupported(`no local path for .${srcExt}`);
    progress(1, "done");
    return { blob };
  },

  /** Writes rows into an xlsx here, so the page never loads its own copy of SheetJS. */
  async workbook(sheets: { name: string; rows: unknown[][]; cols?: { wch: number }[] }[]): Promise<Blob> {
    const XLSX = await xlsx();
    const wb = XLSX.utils.book_new();
    for (const s of sheets) {
      const sheet = XLSX.utils.aoa_to_sheet(s.rows);
      if (s.cols) sheet["!cols"] = s.cols;
      XLSX.utils.book_append_sheet(wb, sheet, s.name);
    }
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx", compression: true }) as ArrayBuffer;
    return new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  },
};

export type OfficeWorkerApi = typeof api;
Comlink.expose(api);
