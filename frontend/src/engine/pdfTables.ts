// tables out of a pdf: words become rows by their baseline and columns by the gaps that line up down the page
import { closePdf, openPdf, pageWords, type PositionedWord } from "./pdf";

type Cell = string | number;

interface Run {
  text: string;
  x0: number;
  x1: number;
  size: number;
}

/** "1.234,56", "(1,234.56)", "€ 12", "45%" as numbers; anything else stays text. */
export function toNumber(s: string): number | string {
  const t = s.trim();
  if (!/^[-+(−]?\s?[$€£¥]?\s?\d[\d.,'\s]*%?\s?[$€£¥]?\)?$/.test(t) || t.replace(/\D/g, "").length > 15) return s;
  const negative = /^[-(−]/.test(t);
  const percent = t.includes("%");
  let core = t.replace(/[^\d.,]/g, "");
  const lastDot = core.lastIndexOf(".");
  const lastComma = core.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // the separator that comes last is the decimal one
    const dec = lastDot > lastComma ? "." : ",";
    core = core.replace(dec === "." ? /,/g : /\./g, "").replace(",", ".");
  } else if (lastComma >= 0) {
    // one comma followed by exactly three digits reads as thousands
    core = /^\d{1,3}(,\d{3})+$/.test(core) ? core.replace(/,/g, "") : core.replace(",", ".");
  } else if (lastDot >= 0 && /^\d{1,3}(\.\d{3}){2,}$/.test(core)) core = core.replace(/\./g, "");
  const n = Number(core);
  if (!Number.isFinite(n)) return s;
  return (negative ? -n : n) / (percent ? 100 : 1);
}

function rowsOf(words: PositionedWord[]): Run[][] {
  const sorted = [...words].sort((a, b) => a.y - b.y || a.x - b.x);
  const rows: { y: number; size: number; words: PositionedWord[] }[] = [];
  for (const w of sorted) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(w.y - row.y) <= Math.max(2, Math.min(w.size, row.size) * 0.45)) row.words.push(w);
    else rows.push({ y: w.y, size: w.size, words: [w] });
  }
  // runs closer than a wide space join into one cell; a bigger gap starts the next cell
  return rows.map((r) => {
    const ws = r.words.sort((a, b) => a.x - b.x);
    const runs: Run[] = [];
    for (const w of ws) {
      const last = runs[runs.length - 1];
      const gap = last ? w.x - last.x1 : Infinity;
      if (last && gap < w.size * 0.9) {
        last.text += (gap > w.size * 0.12 && !last.text.endsWith(" ") && !w.str.startsWith(" ") ? " " : "") + w.str;
        last.x1 = Math.max(last.x1, w.x + w.w);
      } else runs.push({ text: w.str, x0: w.x, x1: w.x + w.w, size: w.size });
    }
    return runs.map((x) => ({ ...x, text: x.text.trim() })).filter((x) => x.text);
  });
}

/** Column edges where many cells start or end at the same place. */
function columns(rows: Run[][], width: number): number[] {
  const tol = Math.max(4, width * 0.012);
  const starts: number[] = [];
  for (const r of rows) for (const c of r) starts.push(c.x0);
  starts.sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const x of starts) {
    const g = groups[groups.length - 1];
    if (g && x - g[g.length - 1]! <= tol) g.push(x);
    else groups.push([x]);
  }
  return groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
}

export function tableOf(words: PositionedWord[], width: number): Cell[][] {
  const rows = rowsOf(words);
  if (!rows.length) return [];
  const cols = columns(rows, width);
  return rows.map((r) => {
    const out: Cell[] = new Array(cols.length).fill("");
    for (const run of r) {
      // the nearest column edge to the left of the cell; right-aligned numbers fall back to the closest edge
      let best = 0;
      let dist = Infinity;
      for (let i = 0; i < cols.length; i++) {
        const d = Math.abs(cols[i]! - run.x0);
        if (d < dist) (dist = d), (best = i);
      }
      while (out[best] !== "" && best < cols.length - 1) best++;
      const v = toNumber(run.text);
      out[best] = out[best] === "" ? v : `${out[best]} ${run.text}`;
    }
    return out;
  });
}

/** Drops columns that stay empty on every row, which loose layouts produce. */
function compact(t: Cell[][]): Cell[][] {
  if (!t.length) return t;
  const keep = t[0]!.map((_, i) => t.some((r) => r[i] !== ""));
  return t.map((r) => r.filter((_, i) => keep[i]));
}

export async function pdfToWorkbook(file: Blob, opts: { oneSheet: boolean }, progress: (p: number) => void): Promise<Blob> {
  const XLSX = await import("xlsx");
  const doc = await openPdf(file);
  try {
    const wb = XLSX.utils.book_new();
    const all: Cell[][] = [];
    let words = 0;
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await pageWords(doc, p);
      words += page.words.length;
      const table = compact(tableOf(page.words, page.width));
      if (opts.oneSheet) all.push(...table, []);
      else if (table.length) {
        const sheet = XLSX.utils.aoa_to_sheet(table);
        sheet["!cols"] = widths(table);
        XLSX.utils.book_append_sheet(wb, sheet, `Page ${p}`);
      }
      progress(p / doc.numPages);
    }
    if (!words) throw new Error("This PDF has no text to read, it is probably a scan. Run OCR on it first, then convert it.");
    if (opts.oneSheet) {
      const sheet = XLSX.utils.aoa_to_sheet(all);
      sheet["!cols"] = widths(all);
      XLSX.utils.book_append_sheet(wb, sheet, "Tables");
    }
    const out = XLSX.write(wb, { type: "array", bookType: "xlsx", compression: true }) as ArrayBuffer;
    return new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  } finally {
    await closePdf(doc);
  }
}

function widths(t: Cell[][]) {
  const n = Math.max(0, ...t.map((r) => r.length));
  return Array.from({ length: n }, (_, i) => ({ wch: Math.min(60, Math.max(6, ...t.map((r) => String(r[i] ?? "").length + 1))) }));
}
