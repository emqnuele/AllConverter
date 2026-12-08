// scanned PDFs made searchable on the device: each page without real text is rendered, read by tesseract,
// and the invisible text it finds is laid over the page, which keeps exactly how it looked
import { closePdf, openPdf, renderPage } from "./pdf";
import { textLayerPdf } from "./ocr";

/** Pages with fewer letters than this are treated as scans; the server's ocr uses the same line. */
const MIN_CHARS = 32;
/** 300 dpi is what tesseract is trained for; a cap keeps poster sized pages in memory */
const DPI = 300;
const MAX_SIDE = 4200;

/** A document this tool won't read as it is; the server would refuse it the same way, so there is no retry. */
export class OcrRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OcrRefused";
  }
}

export interface OcrOutcome {
  blob: Blob;
  read: number;
  skipped: number;
  words: number;
}

export async function ocrPdf(file: Blob, langs: string[], progress: (p: number, stage: string) => void, force = false): Promise<OcrOutcome> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const doc = await openPdf(bytes.slice().buffer);
  const todo: number[] = [];
  try {
    for (let n = 1; n <= doc.numPages; n++) {
      if (force) {
        todo.push(n);
        continue;
      }
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const chars = content.items.reduce((sum, it) => sum + ("str" in it ? it.str.replace(/\s/g, "").length : 0), 0);
      if (chars < MIN_CHARS) todo.push(n);
      page.cleanup();
    }
    if (!todo.length) throw new OcrRefused("Every page already has text that can be searched and copied, so there is nothing to read.");
    if (todo.length > 500) throw new OcrRefused("Text recognition is limited to 500 pages at a time.");

    const { PDFDocument, degrees } = await import("pdf-lib");
    // pdf-lib cannot decrypt: saving an encrypted file would leave its /Encrypt entry over an unencrypted text layer
    const out = await PDFDocument.load(bytes, { updateMetadata: false }).catch((e: unknown) => {
      if (String(e).includes("encrypted")) throw new OcrRefused("This PDF is encrypted. Unlock it first.");
      throw e;
    });
    let words = 0;
    for (const [i, n] of todo.entries()) {
      const share = (p: number) => (i + p) / todo.length;
      progress(share(0), `rendering page ${n}`);
      const canvas = await renderPage(doc, n, DPI, MAX_SIDE);
      const layer = await textLayerPdf(canvas, langs, (p, stage) => progress(share(stage === "reading" ? 0.1 + 0.85 * p : 0.1 * p), stage === "reading" ? `reading page ${n}` : stage));
      words += layer.words;
      if (!layer.words) continue;
      const [embedded] = await out.embedPdf(layer.pdf, [0]);
      const page = out.getPage(n - 1);
      const box = page.getCropBox();
      const rot = ((page.getRotation().angle % 360) + 360) % 360;
      // the layer was read as the page is shown; it is turned back into the page's own unrotated space
      const shownW = rot % 180 ? box.height : box.width;
      const shownH = rot % 180 ? box.width : box.height;
      const xScale = shownW / embedded!.width;
      const yScale = shownH / embedded!.height;
      const at = { 0: [0, 0], 90: [box.width, 0], 180: [box.width, box.height], 270: [0, box.height] }[rot as 0 | 90 | 180 | 270] ?? [0, 0];
      page.drawPage(embedded!, { x: box.x + at[0]!, y: box.y + at[1]!, xScale, yScale, rotate: degrees(rot) });
    }
    progress(1, "saving");
    const saved = await out.save({ useObjectStreams: true });
    return { blob: new Blob([saved as Uint8Array<ArrayBuffer>], { type: "application/pdf" }), read: todo.length, skipped: doc.numPages - todo.length, words };
  } finally {
    await closePdf(doc);
  }
}
