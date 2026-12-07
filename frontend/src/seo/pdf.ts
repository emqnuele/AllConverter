// every pdf tool, its public page and the words people search for it with; read by the app and by the prerenderer

export type PdfToolId =
  | "merge"
  | "split"
  | "organize"
  | "rotate"
  | "remove"
  | "extract"
  | "edit"
  | "sign"
  | "redact"
  | "fill"
  | "watermark"
  | "numbers"
  | "crop"
  | "resize"
  | "nup"
  | "protect"
  | "unlock"
  | "metadata"
  | "compress"
  | "repair"
  | "flatten"
  | "images"
  | "extract-images"
  | "pptx"
  | "excel"
  | "scan"
  | "compare"
  | "ocr"
  | "summarize"
  | "translate"
  | "to-word"
  | "word-to-pdf"
  | "pptx-to-pdf"
  | "excel-to-pdf"
  | "jpg-to-pdf"
  | "html-to-pdf";

export type PdfGroup = "Organize" | "Edit and sign" | "Page layout" | "Security" | "Optimize" | "Convert from PDF" | "Convert to PDF" | "Review and AI";

export interface PdfTool {
  id: PdfToolId;
  group: PdfGroup;
  /** the name on the button and the page title, as people search for it */
  title: string;
  /** the title as a verb phrase for "how do i …?", when the title doesn't read as one */
  task?: string;
  /** how to begin, when it isn't dropping a pdf */
  start?: string;
  /** what the button does, in a few words */
  verb: string;
  /** one plain sentence on why people need it */
  why: string;
  /** what actually happens to the file */
  how: string;
  /** a tool with a page elsewhere links there instead of getting a duplicate */
  href?: string;
  server?: boolean;
  /** opens another page instead of a panel in the studio */
  link?: boolean;
  /** needs a recent browser feature, such as the on-device AI some browsers ship */
  needs?: "browser-ai";
}

export const PDF_TOOLS: PdfTool[] = [
  {
    id: "merge",
    group: "Organize",
    title: "Merge PDF",
    verb: "Merge",
    why: "Combine contracts, scans and reports into one file that is easier to send, print and keep.",
    how: "Drop the files in the order you like, or drag single pages between them. Pages are copied over with their fonts and images untouched, so nothing is re-rendered or loses quality, and a bookmark can mark where each file starts.",
  },
  {
    id: "split",
    group: "Organize",
    title: "Split PDF",
    verb: "Split",
    why: "Break a long PDF into chapters, single pages or the exact ranges you need.",
    how: "Split after every few pages, into one file per page, or by ranges such as 1-3, 4-10. Each part keeps the original pages as they are, and the parts download together in one ZIP.",
  },
  {
    id: "organize",
    group: "Organize",
    title: "Organize PDF pages",
    verb: "Organize",
    why: "Put pages in the right order, take out the ones you don't need, and add blank pages where they belong.",
    how: "Every page shows as a thumbnail. Drag to reorder, select several with a click, then rotate, duplicate or delete them together. Undo is always one click away, and the file is only rebuilt when you save.",
  },
  {
    id: "rotate",
    group: "Organize",
    title: "Rotate PDF",
    verb: "Rotate",
    why: "Fix scans and photos that came out sideways or upside down.",
    how: "Turn every page, or only the ones you select, by a quarter or half turn. Rotation is stored in the page itself, so the content is not re-rendered and keeps its full quality.",
  },
  {
    id: "remove",
    group: "Organize",
    title: "Delete pages from PDF",
    verb: "Delete pages",
    why: "Take out empty, duplicate or private pages before you share a document.",
    how: "Click the pages to delete or type their numbers, such as 2, 5-7. AllConverter can also find blank pages for you by looking at how much of each page is empty.",
  },
  {
    id: "extract",
    group: "Organize",
    title: "Extract pages from PDF",
    verb: "Extract pages",
    why: "Save just the pages you need as a new PDF, without touching the original.",
    how: "Pick pages by clicking them or by typing ranges. They are copied into a new PDF in the order you choose, either as one file or as one file per page.",
  },
  {
    id: "edit",
    group: "Edit and sign",
    title: "Edit PDF",
    verb: "Edit",
    why: "Add text, images, shapes and checkmarks to a PDF, or white out what should not be there.",
    how: "Open a page and click to place text, an image, a box, a highlight or a checkmark, then drag to move and resize. Text is written with real PDF fonts, so it stays sharp and searchable.",
  },
  {
    id: "sign",
    group: "Edit and sign",
    title: "Sign PDF",
    verb: "Sign",
    why: "Sign contracts and forms without printing and scanning them.",
    how: "Draw your signature, type it in a handwriting style or upload a photo of it, then drop it onto the page with the date or your initials. Your signature is kept only in this browser.",
  },
  {
    id: "redact",
    group: "Edit and sign",
    title: "Redact PDF",
    verb: "Redact",
    why: "Black out names, numbers and other private details so they can't be recovered.",
    how: "Draw boxes over what must go. Covering text with a black shape is not enough, because the text is still underneath, so each redacted page is flattened into an image with the boxes burned in, and the file is rebuilt so nothing of the old page survives.",
  },
  {
    id: "fill",
    group: "Edit and sign",
    title: "Fill PDF forms",
    verb: "Fill form",
    why: "Type into PDF forms, tick their boxes and pick options without a desktop PDF app.",
    how: "Every field of the form is listed with its current answer. Fill them in, then save the PDF as a form that can still be edited, or flatten it so the answers can't be changed.",
  },
  {
    id: "watermark",
    group: "Edit and sign",
    title: "Add watermark to PDF",
    verb: "Watermark",
    why: "Mark drafts, confidential copies and proofs so everyone can see what they are.",
    how: "Stamp text or a logo on every page or a selection, choosing size, colour, angle, opacity and position, or repeat it across the page. It can sit above the content or behind it.",
  },
  {
    id: "numbers",
    group: "Edit and sign",
    title: "Add page numbers to PDF",
    verb: "Page numbers",
    why: "Number pages so a printed document stays in order and is easy to refer to.",
    how: "Choose a corner or the centre, a style such as Page 1 of 10 or your own wording, the size and the first number. The numbers follow each page's rotation, so they always read upright.",
  },
  {
    id: "crop",
    group: "Page layout",
    title: "Crop PDF",
    verb: "Crop",
    why: "Trim wide white margins from scans and slides so the content fills the screen.",
    how: "Set margins to cut from each side, or let AllConverter find the content on every page and trim the white space around it. The page content is kept, only the visible area changes.",
  },
  {
    id: "resize",
    group: "Page layout",
    title: "Resize PDF pages",
    verb: "Page size",
    why: "Fit pages of mixed sizes onto A4 or Letter so the document prints cleanly.",
    how: "Each page is scaled to fit the paper size you choose, centred and kept upright, with an optional margin. The content stays vector, so text remains sharp.",
  },
  {
    id: "nup",
    group: "Page layout",
    title: "Multiple pages per sheet",
    task: "put several PDF pages on one sheet",
    verb: "Pages per sheet",
    why: "Print slides and handouts with two, four or more pages on each sheet to save paper.",
    how: "Pages are placed in a grid on each sheet, in reading order or down columns, with an optional thin border. AllConverter picks the sheet direction that prints the pages largest.",
  },
  {
    id: "protect",
    group: "Security",
    title: "Protect PDF with a password",
    verb: "Protect",
    why: "Keep a PDF private so only people with the password can open it.",
    how: "The file is encrypted with AES-256, the strongest encryption the PDF format offers. You can also stop it from being printed, copied or changed. This runs on the server, and the file is deleted right after.",
    server: true,
  },
  {
    id: "unlock",
    group: "Security",
    title: "Unlock PDF",
    verb: "Unlock",
    why: "Remove the password from a PDF you are allowed to open, so you don't have to type it every time.",
    how: "Enter the password once; the server decrypts the file and saves it without encryption, then deletes both copies. Files without the password can't be unlocked.",
    server: true,
  },
  {
    id: "metadata",
    group: "Security",
    title: "Edit PDF metadata",
    verb: "Metadata",
    why: "Set the title shown in browser tabs and search results, or strip the author and software details before sharing.",
    how: "Edit the title, author, subject and keywords stored in the file, or remove all of them along with the hidden XMP copy most readers prefer.",
  },
  {
    id: "compress",
    group: "Optimize",
    title: "Compress PDF",
    verb: "Compress",
    why: "Make scanned and image-heavy PDFs small enough to email or upload.",
    how: "Images inside the PDF are recompressed and scaled to a resolution that still prints cleanly. Text and fonts are untouched.",
    href: "/compress/pdf",
  },
  {
    id: "repair",
    group: "Optimize",
    title: "Repair PDF",
    verb: "Repair",
    why: "Recover PDFs that won't open or show errors because of a broken download or a faulty app.",
    how: "The file is read leniently, skipping damaged objects, and every page that can be recovered is written into a fresh, valid PDF. If that fails, the server rebuilds the file's index with MuPDF.",
  },
  {
    id: "flatten",
    group: "Optimize",
    title: "Flatten PDF",
    verb: "Flatten",
    why: "Lock form answers into the page so they print correctly and can't be edited.",
    how: "Every form field is turned into ordinary page content showing its current value, so the PDF looks the same in every reader.",
  },
  {
    id: "images",
    group: "Convert from PDF",
    title: "PDF to images",
    verb: "To images",
    why: "Turn pages into images for slides, chats and social posts.",
    how: "Each page is rendered at the resolution you choose and saved as JPG, PNG or WebP.",
    href: "/convert/pdf-to-jpg",
  },
  {
    id: "extract-images",
    group: "Convert from PDF",
    title: "Extract images from PDF",
    verb: "Extract images",
    why: "Get the original photos and graphics out of a PDF at full quality.",
    how: "Pictures are pulled from the file itself rather than screenshotted, so you get them at their stored resolution. JPEGs come out byte for byte as they were embedded; everything else is saved as PNG, with transparency.",
  },
  {
    id: "pptx",
    group: "Convert from PDF",
    title: "PDF to PowerPoint",
    task: "convert a PDF to PowerPoint",
    verb: "To PowerPoint",
    why: "Turn a PDF into slides you can present, reorder and add to in PowerPoint, Keynote or Google Slides.",
    how: "Each page becomes a slide of the same shape, with the page drawn sharply at the resolution you pick, and the page's text copied into the speaker notes so it stays searchable. The PowerPoint file is written in your browser; nothing is uploaded.",
  },
  {
    id: "excel",
    group: "Convert from PDF",
    title: "PDF to Excel",
    task: "convert a PDF to Excel",
    verb: "To Excel",
    why: "Pull tables out of invoices, statements and reports into a spreadsheet instead of retyping them.",
    how: "The position of every word on the page is read from the PDF, words are grouped into rows by their baseline and into columns by the gaps that line up down the page, and numbers become real numbers. Each page becomes a sheet of an Excel workbook, written in your browser. Scanned PDFs need OCR first.",
  },
  {
    id: "to-word",
    group: "Convert from PDF",
    title: "PDF to Word",
    verb: "To Word",
    why: "Turn a PDF into a Word document you can edit, keeping its layout, tables and images.",
    how: "The layout, fonts, tables and pictures are rebuilt as an editable DOCX on the server, and the file is deleted as soon as you download it.",
    href: "/convert/pdf-to-docx",
    link: true,
    server: true,
  },
  {
    id: "word-to-pdf",
    group: "Convert to PDF",
    title: "Word to PDF",
    verb: "Word to PDF",
    why: "Make DOC and DOCX files easy to read and print anywhere by converting them to PDF.",
    how: "The document is laid out by LibreOffice on the server, exactly as a word processor would print it, and deleted right after.",
    href: "/convert/docx-to-pdf",
    link: true,
    server: true,
  },
  {
    id: "pptx-to-pdf",
    group: "Convert to PDF",
    title: "PowerPoint to PDF",
    verb: "PowerPoint to PDF",
    why: "Share slides with anyone, even without PowerPoint.",
    how: "Every slide is rendered to a PDF page on the server, and the file is deleted right after.",
    href: "/convert/pptx-to-pdf",
    link: true,
    server: true,
  },
  {
    id: "excel-to-pdf",
    group: "Convert to PDF",
    title: "Excel to PDF",
    verb: "Excel to PDF",
    why: "Make spreadsheets easy to read and print by converting them to PDF.",
    how: "Each sheet is laid out on pages on the server, and the file is deleted right after.",
    href: "/convert/xlsx-to-pdf",
    link: true,
    server: true,
  },
  {
    id: "jpg-to-pdf",
    group: "Convert to PDF",
    title: "JPG to PDF",
    verb: "Images to PDF",
    why: "Put photos and scans into one PDF, in the order you want.",
    how: "Drop images here and each becomes a page, which you can reorder, rotate and merge with other PDFs before saving. It all runs in your browser.",
    href: "/convert/jpg-to-pdf",
    link: true,
  },
  {
    id: "html-to-pdf",
    group: "Convert to PDF",
    title: "HTML to PDF",
    verb: "HTML to PDF",
    why: "Save a web page or an HTML export as a PDF that keeps its formatting.",
    how: "The page is laid out with print styles on the server, without loading anything from other sites, and deleted right after.",
    href: "/convert/html-to-pdf",
    link: true,
    server: true,
  },
  {
    id: "scan",
    group: "Organize",
    title: "Scan to PDF",
    start: "Open the scanner on this page, then take a photo of each page with your camera or pick photos from your gallery. AllConverter straightens them and adds them to the PDF, ready to save.",
    verb: "Scan",
    why: "Turn paper documents into a clean PDF with your phone or laptop camera, no scanner app needed.",
    how: "Take photos with the camera or pick them from your gallery. AllConverter finds the edges of the page, straightens it as if it had been scanned flat, and can clean it up to crisp black and white. Pages join the PDF in front of you, ready to reorder, sign or compress. The photos never leave your device.",
  },
  {
    id: "ocr",
    group: "Review and AI",
    title: "OCR PDF",
    task: "make a scanned PDF searchable",
    verb: "OCR",
    why: "Make scanned PDFs searchable and let you select and copy their text.",
    how: "Only the pages that are pictures of text are read, by Tesseract running in your browser in 22 languages, from English and Italian to Russian, Arabic, Chinese and Japanese. Pages that already have real text are left alone, since their text is exact. On the scanned pages an invisible text layer is laid over the words, so every page looks exactly as before but can be searched and copied. The document is never uploaded.",
  },
  {
    id: "compare",
    group: "Review and AI",
    title: "Compare PDF",
    start: "Drop both versions on this page, the old one first. Compare is already open on the right, so choose Compare to see the changes side by side.",
    verb: "Compare",
    why: "See exactly what changed between two versions of a contract, a report or a drawing.",
    how: "The text of both versions is compared word by word, with additions and deletions highlighted side by side, and the pages are overlaid so changes to pictures and layout show up in colour. Both files stay in your browser.",
  },
  {
    id: "summarize",
    group: "Review and AI",
    title: "Summarize PDF",
    verb: "Summarize",
    why: "Get the key points of a long PDF in seconds, without uploading it to an AI service.",
    how: "The text is read from the PDF and summarised by the AI model built into your browser, which runs on your own device, so the document is never sent anywhere. Pick key points, a short paragraph or a headline. Browsers without a built-in model are told so.",
    needs: "browser-ai",
  },
  {
    id: "translate",
    group: "Review and AI",
    title: "Translate PDF",
    verb: "Translate",
    why: "Get the same PDF back in another language, with its layout, pictures and colours where they were, translated privately on your device.",
    how: "The language of the PDF is detected and every paragraph, heading and table cell is translated on your device, by the same open translation models Firefox uses. The original words are taken out of the pages and the translation is set in their place, in the same size, weight and colour, so you get a new PDF that looks like the old one. Each language downloads once and then works offline. You can also get the text alone, side by side with the original.",
  },
];

export const PDF_GROUPS: { title: PdfGroup; tools: PdfTool[] }[] = (["Organize", "Edit and sign", "Review and AI", "Page layout", "Convert from PDF", "Convert to PDF", "Security", "Optimize"] as PdfGroup[]).map((title) => ({
  title,
  tools: PDF_TOOLS.filter((t) => t.group === title),
}));

const SLUG: Partial<Record<PdfToolId, string>> = {
  numbers: "page-numbers",
  remove: "delete-pages",
  extract: "extract-pages",
  fill: "fill-form",
  nup: "pages-per-sheet",
  resize: "page-size",
  pptx: "pdf-to-powerpoint",
  excel: "pdf-to-excel",
  scan: "scan-to-pdf",
};

export const pdfToolSlug = (t: PdfTool) => SLUG[t.id] ?? t.id;
export const pdfToolPath = (t: PdfTool | null) => (t ? (t.href ?? `/pdf/${pdfToolSlug(t)}`) : "/pdf");
/** tools with a page of their own under /pdf */
export const PDF_PAGES = PDF_TOOLS.filter((t) => !t.href);
export const findPdfTool = (slug: string) => PDF_PAGES.find((t) => pdfToolSlug(t) === slug) ?? null;
export const pdfTool = (id: PdfToolId) => PDF_TOOLS.find((t) => t.id === id)!;

export function relatedPdfTools(t: PdfTool): PdfTool[] {
  const same = PDF_PAGES.filter((o) => o.group === t.group && o.id !== t.id);
  const rest = PDF_PAGES.filter((o) => o.group !== t.group);
  return [...same, ...rest].slice(0, 8);
}
