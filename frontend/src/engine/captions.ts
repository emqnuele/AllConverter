// subtitle files in and out: SRT and WebVTT are both blocks of "start --> end" followed by the words

export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** 00:01:02,500 or 01:02.500 or 1:02:03 to seconds */
export function stamp(v: string): number | null {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(v.trim());
  if (!m) return null;
  const ms = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000;
}

export function parseCaptions(raw: string): Cue[] {
  const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const cues: Cue[] = [];
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split("\n").map((l) => l.trimEnd());
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const [a, rest] = lines[at]!.split("-->");
    // a WebVTT timing line may carry settings after the end time
    const start = stamp(a ?? "");
    const end = stamp((rest ?? "").trim().split(/\s+/)[0] ?? "");
    if (start === null || end === null || end <= start) continue;
    const words = lines
      .slice(at + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .trim();
    if (words) cues.push({ start, end, text: words });
  }
  return cues.sort((x, y) => x.start - y.start);
}

const pad = (n: number, w = 2) => String(Math.floor(n)).padStart(w, "0");

export function srtTime(t: number): string {
  const ms = Math.round(t * 1000);
  return `${pad(ms / 3_600_000)}:${pad((ms / 60_000) % 60)}:${pad((ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
}

export function toSrt(cues: Cue[]): string {
  return cues
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${c.text}\n`)
    .join("\n");
}

/* ---------------------------------------------------------------- every format */

export type CaptionFormat = "srt" | "vtt" | "ass" | "ssa" | "sbv" | "txt";
export const CAPTION_IN = ["srt", "vtt", "ass", "ssa", "sbv"] as const;
export const CAPTION_OUT = ["srt", "vtt", "ass", "sbv", "txt"] as const;

/** 0:00:01.23 in an ASS event, or 0:00:01.230 in an SBV block */
function clockTime(v: string): number | null {
  const m = /^(\d+):(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(v.trim());
  if (!m) return null;
  const frac = m[4] ? Number(`0.${m[4]}`) : 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + frac;
}

/** The Dialogue lines of an ASS or SSA script; override tags are dropped and \N becomes a line break. */
export function parseAss(raw: string): Cue[] {
  const text = raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  let format: string[] = ["layer", "start", "end", "style", "name", "marginl", "marginr", "marginv", "effect", "text"];
  let inEvents = false;
  const cues: Cue[] = [];
  for (const line of text.split("\n")) {
    const t = line.trim();
    if (/^\[.*\]$/.test(t)) {
      inEvents = /^\[events\]$/i.test(t);
      continue;
    }
    if (!inEvents) continue;
    const colon = t.indexOf(":");
    if (colon < 0) continue;
    const key = t.slice(0, colon).trim().toLowerCase();
    const body = t.slice(colon + 1).trim();
    if (key === "format") {
      format = body.split(",").map((f) => f.trim().toLowerCase());
      continue;
    }
    if (key !== "dialogue") continue;
    // the text is the last field and may itself hold commas
    const parts = body.split(",");
    const head = parts.slice(0, format.length - 1);
    const rest = parts.slice(format.length - 1).join(",");
    const at = (name: string) => head[format.indexOf(name)] ?? "";
    const start = clockTime(at("start"));
    const end = clockTime(at("end"));
    if (start === null || end === null || end <= start) continue;
    const words = rest
      .replace(/\{[^}]*\}/g, "")
      .replace(/\\[Nn]/g, "\n")
      .replace(/\\h/g, " ")
      .trim();
    if (words) cues.push({ start, end, text: words });
  }
  return cues.sort((x, y) => x.start - y.start);
}

/** YouTube's SBV: "0:00:01.000,0:00:03.500" then the words. */
function parseSbv(raw: string): Cue[] {
  const cues: Cue[] = [];
  for (const block of raw.replace(/^﻿/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/)) {
    const [timing, ...lines] = block.split("\n");
    const [a, b] = (timing ?? "").split(",");
    const start = clockTime(a ?? "");
    const end = clockTime(b ?? "");
    const words = lines.join("\n").trim();
    if (start !== null && end !== null && end > start && words) cues.push({ start, end, text: words });
  }
  return cues.sort((x, y) => x.start - y.start);
}

/** Reads any subtitle file, by its extension or, failing that, by what it looks like. */
export function parseAny(raw: string, ext = ""): Cue[] {
  if (ext === "ass" || ext === "ssa" || /^\s*\[script info\]/i.test(raw)) return parseAss(raw);
  if (ext === "sbv") return parseSbv(raw);
  const cues = parseCaptions(raw);
  return cues.length ? cues : parseSbv(raw);
}

function vttTime(t: number): string {
  return srtTime(t).replace(",", ".");
}

export function toVtt(cues: Cue[]): string {
  const body = cues
    .slice()
    .sort((a, b) => a.start - b.start)
    // a blank line ends a cue in WebVTT, and "-->" would read as a timing line
    .map((c) => `${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.text.replace(/\n{2,}/g, "\n").replace(/-->/g, "->")}\n`)
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

function assTime(t: number): string {
  const cs = Math.round(t * 100);
  return `${Math.floor(cs / 360_000)}:${pad((cs / 6000) % 60)}:${pad((cs / 100) % 60)}.${pad(cs % 100)}`;
}

export interface AssStyle {
  font?: string;
  /** in pixels of a 1080 line script */
  size?: number;
  /** #rrggbb */
  color?: string;
  outline?: string;
  bold?: boolean;
}

const assColor = (hex: string) => {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex) ?? ["", "ff", "ff", "ff"];
  // ASS writes colours as &HAABBGGRR
  return `&H00${m[3]}${m[2]}${m[1]}`.toUpperCase();
};

export function toAss(cues: Cue[], style: AssStyle = {}, title = "Subtitles"): string {
  const s = { font: "Arial", size: 54, color: "#ffffff", outline: "#000000", bold: false, ...style };
  const events = cues
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c) => `Dialogue: 0,${assTime(c.start)},${assTime(c.end)},Default,,0,0,0,,${c.text.replace(/\{/g, "(").replace(/\}/g, ")").replace(/\n/g, "\\N")}`)
    .join("\n");
  return [
    "[Script Info]",
    `Title: ${title.replace(/\n/g, " ")}`,
    "ScriptType: v4.00+",
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "PlayResX: 1920",
    "PlayResY: 1080",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,${s.font},${s.size},${assColor(s.color)},&H000000FF,${assColor(s.outline)},&H64000000,${s.bold ? -1 : 0},0,0,0,100,100,0,0,1,2.5,1,2,60,60,50,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    events,
    "",
  ].join("\n");
}

function toSbv(cues: Cue[]): string {
  const t = (v: number) => assTime(v).replace(/\.(\d\d)$/, (_, cs) => `.${cs}0`);
  return cues
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c) => `${t(c.start)},${t(c.end)}\n${c.text}\n`)
    .join("\n");
}

/** A plain transcript: the words alone, one cue to a line. */
export function toTranscript(cues: Cue[]): string {
  return cues.map((c) => c.text.replace(/\n/g, " ")).join("\n") + "\n";
}

export function formatCaptions(cues: Cue[], format: CaptionFormat, style?: AssStyle): string {
  switch (format) {
    case "srt":
      return toSrt(cues);
    case "vtt":
      return toVtt(cues);
    case "ass":
    case "ssa":
      return toAss(cues, style);
    case "sbv":
      return toSbv(cues);
    case "txt":
      return toTranscript(cues);
  }
}

/** Moves every cue by `by` seconds and stretches time by `rate` (for a 25 fps file played at 23.976, and the like). */
export function retime(cues: Cue[], by: number, rate = 1): Cue[] {
  return cues
    .map((c) => ({ ...c, start: Math.max(0, c.start * rate + by), end: Math.max(0, c.end * rate + by) }))
    .filter((c) => c.end > c.start);
}

/** Stretches and moves every cue so the first starts at `first` and the last at `last`, for subtitles that drift. */
export function fitTo(cues: Cue[], first: number, last: number): Cue[] {
  if (cues.length < 2) return retime(cues, first - (cues[0]?.start ?? 0));
  const sorted = cues.slice().sort((a, b) => a.start - b.start);
  const a = sorted[0]!.start;
  const b = sorted[sorted.length - 1]!.start;
  if (b - a < 0.001) return retime(cues, first - a);
  const rate = (last - first) / (b - a);
  return retime(cues, first - a * rate, rate);
}

/** Reads text in the encoding it was saved in: UTF-8 when it decodes cleanly, Windows-1252 for the many old subtitle files that are not. */
export async function readText(file: Blob): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export const CAPTION_MIME: Record<CaptionFormat, string> = {
  srt: "application/x-subrip",
  vtt: "text/vtt",
  ass: "text/x-ssa",
  ssa: "text/x-ssa",
  sbv: "text/plain",
  txt: "text/plain",
};

/** Converts one subtitle file to another format, on the main thread: it is only text. */
export async function convertCaptions(file: Blob, src: string, target: CaptionFormat): Promise<Blob> {
  const cues = parseAny(await readText(file), src);
  if (!cues.length) throw new Error("No subtitles were found in this file.");
  return new Blob([formatCaptions(cues, target)], { type: `${CAPTION_MIME[target]};charset=utf-8` });
}

/** A short clock for people: 1:05 or 1:02:05. */
export function clock(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}
