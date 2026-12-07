// subtitle files in and out: SRT and WebVTT are both blocks of "start --> end" followed by the words

export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** 00:01:02,500 or 01:02.500 or 1:02:03 to seconds */
function stamp(v: string): number | null {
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

function srtTime(t: number): string {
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

function vttTime(t: number): string {
  return srtTime(t).replace(",", ".");
}

export function toVtt(cues: Cue[]): string {
  const body = cues
    .slice()
    .sort((a, b) => a.start - b.start)
    .map((c) => `${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.text}\n`)
    .join("\n");
  return `WEBVTT\n\n${body}`;
}

export function toPlainText(cues: Cue[]): string {
  return cues.map((c) => c.text).join("\n") + "\n";
}
