// groups the text runs pdf.js reports into lines and paragraphs, the units a translation is done and drawn in
import type { PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import type { FamilyKey } from "./workers/pdftranslate";

export interface Run {
  x0: number;
  x1: number;
  y: number;
  size: number;
  angle: number;
  text: string;
  bold: boolean;
  italic: boolean;
  family: FamilyKey;
}

export interface Line {
  runs: Run[];
  x0: number;
  x1: number;
  y: number;
  size: number;
}

export interface Block {
  lines: Line[];
  size: number;
  angle: number;
  bold: boolean;
  italic: boolean;
  family: FamilyKey;
}

export const BULLET = /^\s*([\u2022\u25CF\u25AA\u25E6\u2023\u2219\u00B7\u2013\u2014*-]|\(?\d{1,3}[.)]|[a-z][.)])\s/;
// symbol fonts put their bullet in the private use area, so those count too
export const MARKER = /^\s*([\u2022\u25CF\u25AA\u25E6\u2023\u2219\u00B7\u2013\u2014*\-\uF0B7\uF0A7]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s*$/;
export const ENDS = /[.!?:;\u3002]["')\]]?$/;
export const LETTER = /\p{L}/u;
export const VERBATIM = /^\s*(\S+@\S+\.\S+|(https?:\/\/|www\.)\S+)\s*$/i;

export const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)] ?? 0;
};

/** Weight and slant from the font file itself: the OS/2 and head flags, then the names, which subset fonts often keep. */
export function fontStyle(data: Uint8Array): { bold: boolean; italic: boolean } | null {
  if (data.length < 12) return null;
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const count = v.getUint16(4);
  const tables = new Map<string, { at: number; len: number }>();
  for (let i = 0; i < count && 12 + i * 16 + 16 <= data.length; i++) {
    const r = 12 + i * 16;
    tables.set(String.fromCharCode(data[r]!, data[r + 1]!, data[r + 2]!, data[r + 3]!), { at: v.getUint32(r + 8), len: v.getUint32(r + 12) });
  }
  let bold = false;
  let italic = false;
  const os2 = tables.get("OS/2");
  if (os2 && os2.len >= 64 && os2.at + 64 <= data.length) {
    bold ||= v.getUint16(os2.at + 4) >= 600 || Boolean(v.getUint16(os2.at + 62) & 0x20);
    italic ||= Boolean(v.getUint16(os2.at + 62) & 0x01);
  }
  const head = tables.get("head");
  if (head && head.len >= 46 && head.at + 46 <= data.length) {
    bold ||= Boolean(v.getUint16(head.at + 44) & 1);
    italic ||= Boolean(v.getUint16(head.at + 44) & 2);
  }
  const post = tables.get("post");
  if (post && post.at + 8 <= data.length) italic ||= v.getInt32(post.at + 4) !== 0;
  const name = tables.get("name");
  if (name && name.at + 6 <= data.length) {
    const n = v.getUint16(name.at + 2);
    const strings = name.at + v.getUint16(name.at + 4);
    for (let i = 0; i < n; i++) {
      const r = name.at + 6 + i * 12;
      if (r + 12 > data.length) break;
      const id = v.getUint16(r + 6);
      // the full and postscript names, the ones that say Bold or Italic
      if (id !== 4 && id !== 6) continue;
      const len = v.getUint16(r + 8);
      const off = strings + v.getUint16(r + 10);
      const wide = v.getUint16(r) === 3 || v.getUint16(r) === 0;
      let text = "";
      for (let k = 0; k < len && off + k < data.length; k += wide ? 2 : 1) text += String.fromCharCode(wide ? v.getUint16(off + k) : data[off + k]!);
      bold ||= /bold|black|heavy|semibold|demi/i.test(text);
      italic ||= /italic|oblique/i.test(text);
    }
  }
  return { bold, italic };
}

/** Font facts pdf.js learns while drawing the page, read for every run that used the font. */
function fontFacts(page: PDFPageProxy, styles: Record<string, { fontFamily?: string }>, id: string, cache: Map<string, Pick<Run, "bold" | "italic">>): Pick<Run, "bold" | "italic" | "family"> {
  let style = cache.get(id);
  if (!style) {
    style = { bold: false, italic: false };
    try {
      if (page.commonObjs.has(id)) {
        const f = page.commonObjs.get(id) as { bold?: boolean; black?: boolean; italic?: boolean; data?: Uint8Array };
        // pdf.js only names the weight of fonts it swaps for a system one; embedded ones say it in their own tables
        const own = f.data ? fontStyle(f.data) : null;
        style = { bold: Boolean(f.bold || f.black || own?.bold), italic: Boolean(f.italic || own?.italic) };
      }
    } catch {
      // a font pdf.js couldn't load still has a place and a size; it is drawn in the regular face
    }
    cache.set(id, style);
  }
  return { ...style, family: styles[id]?.fontFamily === "serif" ? "serif" : "sans" };
}

export function runsOf(page: PDFPageProxy, items: TextItem[], styles: Record<string, { fontFamily?: string }>): Run[] {
  const runs: Run[] = [];
  const cache = new Map<string, Pick<Run, "bold" | "italic">>();
  for (const it of items) {
    if (!it.str.trim()) continue;
    const [a, b, c, d, e, f] = it.transform as number[];
    const size = Math.hypot(c!, d!) || Math.hypot(a!, b!);
    if (!(size > 0.5)) continue;
    const angle = Math.round((Math.atan2(b!, a!) * 180) / Math.PI);
    runs.push({ x0: e!, x1: e! + it.width, y: f!, size, angle, text: it.str, ...fontFacts(page, styles, it.fontName, cache) });
  }
  return runs;
}

/** Runs on one baseline that follow each other closely make a line; a wide gap starts another, as between table columns. */
export function linesOf(runs: Run[]): Line[] {
  const lines: Line[] = [];
  const sorted = runs.filter((r) => r.angle === 0).sort((p, q) => q.y - p.y || p.x0 - q.x0);
  for (const r of sorted) {
    let best: Line | null = null;
    let bestGap = Infinity;
    for (const l of lines) {
      const tall = Math.max(l.size, r.size);
      const gap = r.x0 - l.x1;
      if (Math.abs(l.y - r.y) < tall * 0.4 && gap > -tall * 0.3 && gap < tall * 0.9 && gap < bestGap) {
        best = l;
        bestGap = gap;
      }
    }
    if (best) {
      const join = bestGap > best.size * 0.12 && !best.runs.at(-1)!.text.endsWith(" ") && !r.text.startsWith(" ") ? " " : "";
      if (join) r.text = join + r.text;
      best.runs.push(r);
      best.x1 = Math.max(best.x1, r.x1);
      // the line keeps the baseline and size of its main text, not of a superscript in it
      if (r.size > best.size) (best.size = r.size), (best.y = r.y);
    } else lines.push({ runs: [r], x0: r.x0, x1: r.x1, y: r.y, size: r.size });
  }
  // a rotated run, such as a stamp or a margin note, stands alone
  for (const r of runs.filter((x) => x.angle !== 0)) lines.push({ runs: [r], x0: r.x0, x1: r.x1, y: r.y, size: r.size });
  return lines;
}

export const lineText = (l: Line) => l.runs.map((r) => r.text).join("");

/** The style most of the line's letters are set in. */
function lineStyle(l: Line): Pick<Run, "bold" | "italic" | "family" | "angle"> {
  const count = (pred: (r: Run) => boolean) => l.runs.filter(pred).reduce((n, r) => n + r.text.length, 0);
  const total = count(() => true);
  return { bold: count((r) => r.bold) * 2 > total, italic: count((r) => r.italic) * 2 > total, family: count((r) => r.family === "serif") * 2 > total ? "serif" : "sans", angle: l.runs[0]!.angle };
}

/** A line just after a bullet or a number standing on its own, which starts a list item rather than carrying on a paragraph. */
function listStarts(lines: Line[]): Set<Line> {
  const markers = lines.filter((l) => MARKER.test(lineText(l)));
  return new Set(lines.filter((l) => markers.some((m) => m !== l && Math.abs(m.y - l.y) < l.size * 0.4 && m.x1 <= l.x0 + 1 && l.x0 - m.x1 < l.size * 3)));
}

/**
 * How far right each line's column reaches: the furthest any nearby line of the same size goes when it starts at
 * the same place or a little to the left, which is what a ragged or indented line would have filled had it gone on.
 */
function columnEdges(lines: Line[]): Map<Line, number> {
  const out = new Map<Line, number>();
  for (const l of lines) {
    let right = l.x1;
    for (const m of lines) {
      if (Math.abs(m.size - l.size) > l.size * 0.3 || Math.abs(m.y - l.y) > l.size * 12) continue;
      if (m.x0 <= l.x0 + 1 && m.x0 >= l.x0 - l.size * 4) right = Math.max(right, m.x1);
    }
    out.set(l, right);
  }
  return out;
}

/** Lines one under the other, in the same size and style and at a steady spacing, make a paragraph. */
export function blocksOf(lines: Line[]): Block[] {
  const blocks: (Block & { x0: number; x1: number; leading: number })[] = [];
  const ordered = [...lines].sort((p, q) => q.y - p.y || p.x0 - q.x0);
  const items = listStarts(lines);
  const edge = columnEdges(lines);
  for (const l of ordered) {
    const st = lineStyle(l);
    const text = lineText(l);
    let best: (typeof blocks)[number] | null = null;
    let bestDrop = Infinity;
    if (st.angle === 0 && !BULLET.test(text) && !MARKER.test(text) && !items.has(l)) {
      for (const b of blocks) {
        const last = b.lines.at(-1)!;
        const drop = last.y - l.y;
        if (b.angle !== 0 || b.bold !== st.bold || b.italic !== st.italic || MARKER.test(lineText(last))) continue;
        if (Math.abs(l.size - b.size) > b.size * 0.12) continue;
        if (drop < b.size * 0.9 || drop > b.size * 1.8 || (b.lines.length > 1 && Math.abs(drop - b.leading) > b.leading * 0.2)) continue;
        if (l.x0 > b.x1 || l.x1 < b.x0) continue;
        const s = b.size * 1.5;
        const aligned = Math.abs(l.x0 - b.x0) < s || Math.abs(l.x1 - b.x1) < s || Math.abs((l.x0 + l.x1) / 2 - (b.x0 + b.x1) / 2) < s;
        // text wraps only when the next word won't fit, so a break with room left for that word was made on purpose
        const widest = Math.max(edge.get(last)!, edge.get(l)!) - last.x0;
        const lastW = last.x1 - last.x0;
        const trimmed = text.trim();
        const perChar = (l.x1 - l.x0) / Math.max(1, trimmed.length);
        const firstWord = (trimmed.split(/\s/)[0]?.length ?? 0) * perChar;
        const closed = (lastW < widest * 0.8 && ENDS.test(lineText(last).trim())) || lastW + perChar + firstWord * 0.9 < widest;
        if (aligned && !closed && drop < bestDrop) {
          best = b;
          bestDrop = drop;
        }
      }
    }
    if (best) {
      if (best.lines.length === 1) best.leading = bestDrop;
      else best.leading = (best.leading * (best.lines.length - 1) + bestDrop) / best.lines.length;
      best.lines.push(l);
      best.x0 = Math.min(best.x0, l.x0);
      best.x1 = Math.max(best.x1, l.x1);
    } else blocks.push({ lines: [l], size: l.size, ...st, x0: l.x0, x1: l.x1, leading: l.size * 1.2 });
  }
  return blocks;
}

/** The text of a paragraph as one string, with words broken across lines put back together. */
export function blockText(b: Block): string {
  let out = "";
  for (const l of b.lines) {
    const t = lineText(l).replace(/\s+/g, " ").trim();
    if (!out) out = t;
    else if (/\p{L}-$/u.test(out) && /^\p{Ll}/u.test(t)) out = out.slice(0, -1) + t;
    else out += " " + t;
  }
  return out;
}

