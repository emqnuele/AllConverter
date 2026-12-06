// puts translated text back where the original stood: the old glyphs are taken out of the content streams, the new ones drawn in their place
import fontkit from "@pdf-lib/fontkit";
import { unzlibSync, zlibSync } from "fflate";
import { PDFArray, PDFDict, PDFName, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream, degrees, rgb, type PDFContext, type PDFDocument, type PDFFont, type PDFPage } from "pdf-lib";
import type { ProgressFn } from "../types";
import { stripText } from "./pdfContent";
import { load, save } from "./pdfedit";

export type Rgb = [number, number, number];
export type FaceKey = "400-normal" | "700-normal" | "400-italic" | "700-italic";
export type FamilyKey = "sans" | "serif";
/** for each family and face, the font files to try in order, one per unicode subset */
export type FontFiles = Record<FamilyKey, Record<FaceKey, string[]>>;

export interface LaidBlock {
  /** the translated text, or the original when there was nothing to translate */
  text: string;
  /** baseline of the first line, pdf user space */
  x: number;
  y: number;
  /** widest line and the space from the top of the first line to the bottom of the last */
  width: number;
  height: number;
  size: number;
  /** distance between baselines in the original, in points */
  leading: number;
  lines: number;
  align: "left" | "center" | "right";
  angle: number;
  family: FamilyKey;
  bold: boolean;
  italic: boolean;
  color: Rgb;
  /** the colour around the text, painted over it when the glyphs are part of a scanned picture */
  ground: Rgb;
  /** free space to the right of and below the block before something else starts */
  roomRight: number;
  roomBelow: number;
}

export interface LaidPage {
  blocks: LaidBlock[];
}

/**
 * A WOFF file back as the TrueType font it wraps. fontkit's subsetter mangles glyphs read straight from WOFF and WOFF2,
 * and WOFF, unlike WOFF2, only deflates each table, so undoing that is all it takes.
 */
export function woffToSfnt(woff: Uint8Array): Uint8Array {
  const v = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  if (v.getUint32(0) !== 0x774f4646) return woff;
  const count = v.getUint16(12);
  const tables = Array.from({ length: count }, (_, i) => {
    const at = 44 + i * 20;
    const offset = v.getUint32(at + 4);
    const comp = v.getUint32(at + 8);
    const orig = v.getUint32(at + 12);
    const raw = woff.subarray(offset, offset + comp);
    return { tag: v.getUint32(at), checksum: v.getUint32(at + 16), data: comp < orig ? unzlibSync(raw) : raw };
  });
  const head = 12 + count * 16;
  const total = tables.reduce((n, t) => n + ((t.data.length + 3) & ~3), head);
  const out = new Uint8Array(total);
  const o = new DataView(out.buffer);
  const pow = 2 ** Math.floor(Math.log2(count));
  o.setUint32(0, v.getUint32(4));
  o.setUint16(4, count);
  o.setUint16(6, pow * 16);
  o.setUint16(8, Math.log2(pow));
  o.setUint16(10, count * 16 - pow * 16);
  let at = head;
  tables.forEach((t, i) => {
    o.setUint32(12 + i * 16, t.tag);
    o.setUint32(16 + i * 16, t.checksum);
    o.setUint32(20 + i * 16, at);
    o.setUint32(24 + i * 16, t.data.length);
    out.set(t.data, at);
    at += (t.data.length + 3) & ~3;
  });
  return out;
}

const unit = (c: Rgb) => rgb(c[0] / 255, c[1] / 255, c[2] / 255);

/** One family and face across several subset files, choosing per character the first file that has it. */
class Face {
  private constructor(
    private readonly fonts: PDFFont[],
    private readonly cover: { hasGlyphForCodePoint(cp: number): boolean }[],
  ) {}

  static async open(doc: PDFDocument, urls: string[]): Promise<Face> {
    const bytes = await Promise.all(
      urls.map(async (u) => {
        const res = await fetch(u);
        if (!res.ok) throw new Error("A font for the translation couldn't be loaded. Check your connection and try again.");
        return woffToSfnt(new Uint8Array(await res.arrayBuffer()));
      }),
    );
    const fonts = await Promise.all(bytes.map((b) => doc.embedFont(b, { subset: true })));
    return new Face(fonts, bytes.map((b) => fontkit.create(b)));
  }

  /** The text cut where the font that can draw it changes. */
  runs(text: string): { text: string; font: PDFFont }[] {
    const out: { text: string; font: PDFFont }[] = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0)!;
      // a combining mark belongs with the letter before it, whatever file has it on its own
      const k = /\p{M}/u.test(ch) && out.length ? this.fonts.indexOf(out.at(-1)!.font) : Math.max(0, this.cover.findIndex((f) => f.hasGlyphForCodePoint(cp)));
      const font = this.fonts[k]!;
      if (out.at(-1)?.font === font) out.at(-1)!.text += ch;
      else out.push({ text: ch, font });
    }
    return out;
  }

  width(text: string, size: number): number {
    return this.runs(text).reduce((w, r) => w + r.font.widthOfTextAtSize(r.text, size), 0);
  }

  draw(page: PDFPage, text: string, x: number, y: number, size: number, color: Rgb, angle: number) {
    const cos = Math.cos((angle * Math.PI) / 180);
    const sin = Math.sin((angle * Math.PI) / 180);
    for (const r of this.runs(text)) {
      page.drawText(r.text, { x, y, size, font: r.font, color: unit(color), rotate: degrees(angle) });
      const w = r.font.widthOfTextAtSize(r.text, size);
      x += w * cos;
      y += w * sin;
    }
  }
}

function wrap(face: Face, text: string, size: number, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && face.width(next, size) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * The largest size, at most the original, at which the text fits the room the original left.
 * A single line, such as a label or a table cell, shrinks a little before it may wrap, and wraps only where there is room below.
 * A paragraph first borrows a little free margin and tightens its line spacing, which shows less than smaller type.
 */
function fit(face: Face, b: LaidBlock): { size: number; lines: string[]; step: number } {
  const text = b.text.normalize("NFC");
  const single = b.lines <= 1;
  const ratio = b.leading / b.size;
  const maxWidth = single ? b.width + Math.max(0, b.roomRight) : b.width + Math.min(Math.max(0, b.roomRight), b.width * 0.08);
  const maxHeight = b.height + Math.max(0, b.roomBelow);
  // past this the text is too small to read, and running into the next block is the lesser harm
  const floor = Math.max(4, b.size * 0.55);
  const tight = Math.max(1.08, ratio * 0.9);
  const widest = (lines: string[], size: number) => Math.max(0, ...lines.map((l) => face.width(l, size)));
  if (single) {
    for (let size = b.size; size >= b.size * 0.8; size *= 0.96) if (face.width(text, size) <= maxWidth + 0.5) return { size, lines: [text], step: size * ratio };
  }
  for (let size = b.size; ; size *= 0.94) {
    const lines = wrap(face, text, size, maxWidth);
    if (widest(lines, size) <= maxWidth + 0.5) {
      for (const r of single ? [ratio] : [ratio, (ratio + tight) / 2, tight]) if (size + (lines.length - 1) * size * r <= maxHeight + 0.5) return { size, lines, step: size * r };
    }
    if (size * 0.94 < floor) return single ? { size, lines: [text], step: size * ratio } : { size, lines, step: size * tight };
  }
}

/** Replaces a stream's bytes in place, so every page or form that points at it sees the cleaned one. */
function rewrite(ctx: PDFContext, ref: PDFRef, stream: PDFRawStream, bytes: Uint8Array) {
  const dict = stream.dict.clone(ctx);
  dict.delete(PDFName.of("DecodeParms"));
  dict.delete(PDFName.of("Length"));
  dict.set(PDFName.of("Filter"), PDFName.of("FlateDecode"));
  ctx.assign(ref, PDFRawStream.of(dict, zlibSync(bytes)));
}

const decoded = (s: PDFStream) => (s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents());

/**
 * Takes the text out of a page and of the forms it draws.
 * Returns how many text operators were visible and how many invisible, or null when a stream could not be read.
 */
function strip(page: PDFPage, seen: Set<PDFRef>): { shown: number; hidden: number } | null {
  const ctx = page.doc.context;
  const node = page.node;
  const contents = node.get(PDFName.of("Contents"));
  const refs: PDFRef[] = contents instanceof PDFRef && ctx.lookup(contents) instanceof PDFArray ? (ctx.lookup(contents) as PDFArray).asArray().filter((r): r is PDFRef => r instanceof PDFRef) : contents instanceof PDFArray ? contents.asArray().filter((r): r is PDFRef => r instanceof PDFRef) : contents instanceof PDFRef ? [contents] : [];
  if (!refs.length) return { shown: 0, hidden: 0 };
  const parts: Uint8Array[] = [];
  try {
    for (const r of refs) {
      const s = ctx.lookup(r);
      if (!(s instanceof PDFStream)) return null;
      parts.push(decoded(s));
    }
  } catch {
    return null;
  }
  // an operator may straddle two streams, so they are cleaned as one and written back as one
  const joined = new Uint8Array(parts.reduce((n, p) => n + p.length + 1, 0));
  let at = 0;
  for (const p of parts) {
    joined.set(p, at);
    joined[at + p.length] = 10;
    at += p.length + 1;
  }
  const res = stripText(joined);
  node.set(PDFName.of("Contents"), ctx.register(ctx.flateStream(res.bytes)));
  let { shown, hidden } = res;
  const forms = stripForms(ctx, node.Resources(), res.forms, seen);
  shown += forms.shown;
  hidden += forms.hidden;
  return { shown, hidden };
}

function stripForms(ctx: PDFContext, resources: PDFDict | undefined, names: Set<string>, seen: Set<PDFRef>): { shown: number; hidden: number } {
  let shown = 0;
  let hidden = 0;
  const xobjects = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  if (!xobjects) return { shown, hidden };
  for (const name of names) {
    const ref = xobjects.get(PDFName.of(name));
    if (!(ref instanceof PDFRef) || seen.has(ref)) continue;
    seen.add(ref);
    const s = ctx.lookup(ref);
    if (!(s instanceof PDFRawStream) || s.dict.get(PDFName.of("Subtype")) !== PDFName.of("Form")) continue;
    try {
      const res = stripText(decodePDFRawStream(s).decode());
      rewrite(ctx, ref, s, res.bytes);
      shown += res.shown;
      hidden += res.hidden;
      const inner = stripForms(ctx, s.dict.lookupMaybe(PDFName.of("Resources"), PDFDict) ?? resources, res.forms, seen);
      shown += inner.shown;
      hidden += inner.hidden;
    } catch {
      // a filter pdf-lib can't undo: that form keeps its text, which is better than losing the page
    }
  }
  return { shown, hidden };
}

export async function translateLayout(data: Blob, pages: LaidPage[], files: FontFiles, progress: ProgressFn): Promise<Blob> {
  const doc = await load(data);
  doc.registerFontkit(fontkit);
  const faces = new Map<string, Promise<Face>>();
  const face = (b: LaidBlock) => {
    const key = `${b.family}/${b.bold ? 700 : 400}-${b.italic ? "italic" : "normal"}` as const;
    if (!faces.has(key)) faces.set(key, Face.open(doc, files[b.family][key.split("/")[1] as FaceKey]));
    return faces.get(key)!;
  };
  const all = doc.getPages();
  const seen = new Set<PDFRef>();
  for (const [i, laid] of pages.entries()) {
    const page = all[i];
    if (!page || !laid.blocks.length) continue;
    const counts = strip(page, seen);
    // a scan has its words in the picture, so they are painted over; so is text in a stream that couldn't be cleaned
    const cover = !counts || counts.hidden > counts.shown;
    for (const b of laid.blocks) {
      const f = await face(b);
      const { size, lines, step } = fit(f, b);
      const cos = Math.cos((b.angle * Math.PI) / 180);
      const sin = Math.sin((b.angle * Math.PI) / 180);
      if (cover) {
        // worked out along the text and up from its first baseline, then turned with it, so rotated blocks are covered too
        const pad = b.size * 0.15;
        const w = Math.max(b.width, ...lines.map((l) => f.width(l, size)));
        const top = b.size + pad;
        const bottom = -Math.max((lines.length - 1) * step, (b.lines - 1) * b.leading) - 0.3 * b.size - pad;
        const u = -pad;
        page.drawRectangle({ x: b.x + u * cos - bottom * sin, y: b.y + u * sin + bottom * cos, width: w + pad * 2, height: top - bottom, color: unit(b.ground), rotate: degrees(b.angle) });
      }
      lines.forEach((line, k) => {
        const w = f.width(line, size);
        const dx = b.align === "center" ? (b.width - w) / 2 : b.align === "right" ? b.width - w : 0;
        const down = k * step;
        f.draw(page, line, b.x + dx * cos + down * sin, b.y + dx * sin - down * cos, size, b.color, b.angle);
      });
    }
    progress((i + 1) / pages.length, "writing");
  }
  return save(doc);
}
