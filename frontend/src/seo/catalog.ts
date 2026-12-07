// single source for every public page: read by the app at runtime and by the prerenderer at build time
import { UTILITY_PAGES, findUtility, type UtilityPage } from "./utility";
import { LABEL, categoryOf } from "../engine/formats";
import { RAW_IN, runsLocally } from "../engine/routes";
import { sizeLimit } from "../lib/format";
import { COMPRESS_PAGES, compressHeading, compressPath, compressTitle, findCompressPage, type CompressPage } from "./compress";
import { AI_PAGES, aiPath, findAiPage, type AiPage } from "./ai";
import { PDF_PAGES, findPdfTool, pdfToolPath, type PdfTool } from "./pdf";
import { IMAGE_PAGES, findImagePage, imagePath, type ImagePage } from "./image";
import { VIDEO_PAGES, findVideoPage, videoPath, type VideoPage } from "./video";
import { MOCKUP_PAGES, findMockupPage, mockupPath, type MockupPage } from "./mockup";
import { LEGAL, LEGAL_UPDATED_ISO, findLegal, type LegalDoc } from "./legal";

export const SITE_URL = "https://allconverter.emqnuele.dev";
export const SITE_NAME = "AllConverter";

export interface Pair {
  from: string;
  to: string;
  /** one plain sentence on why people make this conversion */
  why: string;
}

export const PAIRS: Pair[] = [
  { from: "heic", to: "jpg", why: "iPhone photos are saved as HEIC, which many apps and websites still refuse to open." },
  { from: "heic", to: "png", why: "PNG keeps every pixel of an iPhone photo, useful when you plan to edit it further." },
  { from: "png", to: "jpg", why: "JPG files are a fraction of the size of PNG screenshots and photos, and open everywhere." },
  { from: "jpg", to: "png", why: "PNG is lossless, so further edits and re-saves never add compression artifacts." },
  { from: "webp", to: "jpg", why: "Images saved from websites are often WebP, which older apps and print services don't accept." },
  { from: "webp", to: "png", why: "Turn a WebP image from the web into a lossless PNG that keeps its transparency." },
  { from: "png", to: "webp", why: "WebP files are usually 25 to 35 percent smaller than PNG at the same quality, so pages load faster." },
  { from: "jpg", to: "webp", why: "WebP shrinks photos noticeably compared to JPG, which makes it the usual choice for websites." },
  { from: "jpg", to: "avif", why: "AVIF is the most efficient image format browsers support, often half the size of a JPG." },
  { from: "png", to: "avif", why: "AVIF keeps transparency like PNG at a much smaller file size." },
  { from: "avif", to: "jpg", why: "Not every app opens AVIF yet; JPG works in all of them." },
  { from: "svg", to: "png", why: "A PNG of a logo or icon is what slides, documents and social networks expect." },
  { from: "png", to: "ico", why: "ICO is the format browsers and Windows use for favicons and app icons." },
  { from: "jpg", to: "pdf", why: "A PDF is the easiest way to send a scan or a photo of a document." },
  { from: "png", to: "pdf", why: "Put a screenshot or a scan into a PDF that prints at the right size." },
  { from: "tiff", to: "jpg", why: "TIFF scans are huge; a JPG is small enough to email or upload." },
  { from: "mov", to: "mp4", why: "iPhone and Mac videos are MOV files; MP4 plays on every device and website." },
  { from: "mkv", to: "mp4", why: "MKV often won't play on phones, TVs or in editors, while MP4 does. Usually no re-encoding is needed." },
  { from: "webm", to: "mp4", why: "Screen recordings and downloads are often WebM, which iPhones and many editors can't open." },
  { from: "mp4", to: "webm", why: "WebM is the open video format for the web, often smaller than MP4." },
  { from: "mp4", to: "gif", why: "A short GIF plays automatically in chats, docs and issue trackers." },
  { from: "mov", to: "gif", why: "Turn a short screen recording from your Mac into a GIF you can paste anywhere." },
  { from: "mp4", to: "mp3", why: "Keep only the audio of a video: a talk, a lesson or a song." },
  { from: "wav", to: "mp3", why: "An MP3 is about a tenth of the size of a WAV recording and plays on everything." },
  { from: "flac", to: "mp3", why: "Lossless FLAC files are large; MP3 fits far more music on a phone." },
  { from: "m4a", to: "mp3", why: "Voice memos and iTunes audio are M4A; MP3 works in every player and editor." },
  { from: "ogg", to: "mp3", why: "Some players and car stereos only take MP3, not OGG." },
  { from: "mp3", to: "wav", why: "Audio editors and samplers often want uncompressed WAV." },
  { from: "wav", to: "flac", why: "FLAC halves the size of WAV recordings without losing a single sample." },
  { from: "pdf", to: "docx", why: "Turn a PDF into a Word document you can edit, keeping its layout, tables and images." },
  { from: "docx", to: "pdf", why: "A PDF looks the same on every device and can't be changed by accident." },
  { from: "pdf", to: "jpg", why: "Turn each page of a PDF into an image for slides, chats or social posts." },
  { from: "pdf", to: "png", why: "Lossless page images, sharp enough for text and diagrams." },
  { from: "pdf", to: "txt", why: "Get the plain text out of a PDF, in reading order, to search, quote or reuse it." },
  { from: "jpg", to: "txt", why: "Copy the text out of a photo of a page, a sign or a receipt instead of typing it again." },
  { from: "png", to: "txt", why: "Get the words out of a screenshot, even ones the app wouldn't let you select." },
  { from: "pdf", to: "md", why: "Markdown keeps headings and lists from a PDF, ready for notes apps, wikis and AI tools." },
  { from: "md", to: "pdf", why: "Turn notes or a README into a clean, printable document." },
  { from: "html", to: "pdf", why: "Save a web page or an HTML export as a PDF that keeps its formatting." },
  { from: "docx", to: "md", why: "Move a Word document into a wiki, a repository or a notes app." },
  { from: "pptx", to: "pdf", why: "Share slides with anyone, even without PowerPoint." },
  { from: "xlsx", to: "pdf", why: "Make a spreadsheet easy to read and print on any device, without Excel." },
  { from: "doc", to: "pdf", why: "Old Word 97 to 2003 documents open everywhere once they are a PDF." },
  { from: "xlsx", to: "csv", why: "CSV is what databases, scripts and most import tools read." },
  { from: "csv", to: "xlsx", why: "Open CSV data in Excel with proper columns, numbers and dates." },
  { from: "csv", to: "json", why: "Feed spreadsheet data to an API or a web app, with numbers typed correctly." },
  { from: "json", to: "csv", why: "Look at API data in a spreadsheet; nested fields become their own columns." },
  { from: "xls", to: "xlsx", why: "Bring old Excel 97 to 2003 workbooks to the modern format." },
  { from: "xml", to: "json", why: "JSON is far easier to work with in JavaScript and most modern tools." },
  { from: "png", to: "svg", why: "An SVG traced from a logo or icon scales to any size without blurring, and cutting machines and editors can use its shapes." },
  { from: "jpg", to: "svg", why: "Turn a photo, a scanned drawing or a sketch into vector shapes that stay sharp at any size." },
  { from: "dng", to: "jpg", why: "DNG raw photos are huge and need an editor; a JPG opens and shares anywhere." },
  { from: "cr2", to: "jpg", why: "Canon raw files open only in photo editors; a JPG works on every phone, site and printer." },
  { from: "nef", to: "jpg", why: "Nikon raw files open only in photo editors; a JPG works on every phone, site and printer." },
  { from: "arw", to: "jpg", why: "Sony raw files open only in photo editors; a JPG works on every phone, site and printer." },
  { from: "cr2", to: "png", why: "Develop a Canon raw photo into a lossless PNG to keep editing without new compression." },
  { from: "dng", to: "tiff", why: "TIFF keeps every pixel of a developed raw photo for print and archive." },
  { from: "ass", to: "srt", why: "Styled ASS subtitles from anime and fansubs play in more players once they are plain SRT." },
  { from: "srt", to: "ass", why: "ASS adds a font, size and outline that players like VLC and mpv show exactly." },
  { from: "ttf", to: "woff2", why: "WOFF2 is the smallest web font format, often a third of the size of a TTF, and every browser reads it." },
  { from: "otf", to: "woff2", why: "Put a desktop font on a website: WOFF2 is the compressed format browsers load fastest." },
  { from: "woff2", to: "ttf", why: "Install a web font on your computer or use it in a design app, which want TTF." },
  { from: "otf", to: "ttf", why: "Some apps, embroidery machines and older systems only accept TrueType fonts." },
  { from: "ttf", to: "woff", why: "WOFF is the compressed web font older browsers and some email clients still read." },
  { from: "woff", to: "ttf", why: "Install a web font on your computer, or open it in a font editor." },
  { from: "rar", to: "zip", why: "Windows, macOS and phones open ZIP files on their own; RAR needs an extra app." },
  { from: "7z", to: "zip", why: "ZIP opens with a double click on every computer and phone, no 7-Zip needed." },
  { from: "rar", to: "tgz", why: "A .tar.gz opens on Linux and macOS servers without installing unrar." },
  { from: "tgz", to: "zip", why: "Open a .tar.gz from Linux or a download site on Windows without extra tools." },
  { from: "zip", to: "tar", why: "TAR keeps Unix file names and folders for servers, Docker images and backups." },
  { from: "epub", to: "mobi", why: "Older Kindles read MOBI, not EPUB." },
  { from: "epub", to: "azw3", why: "AZW3 is the Kindle format that keeps an EPUB's fonts, layout and table of contents." },
  { from: "mobi", to: "epub", why: "EPUB opens in Apple Books, Kobo, Google Play Books and almost every reading app." },
  { from: "azw3", to: "epub", why: "Read a Kindle book you own in Apple Books, Kobo or any other EPUB reader." },
  { from: "pdf", to: "epub", why: "An EPUB reflows to fit a phone or e-reader screen, where a PDF page is too small to read." },
  { from: "webp", to: "gif", why: "Many chat apps and forums still only animate GIFs, not WebP images saved from the web." },
  { from: "gif", to: "mp4", why: "An MP4 of a GIF is often ten times smaller and plays smoothly on every phone and social network." },
  { from: "gif", to: "webm", why: "WebM keeps a GIF's motion at a fraction of the size, ideal for embedding animations on a website." },
  { from: "gif", to: "png", why: "Pull out a crisp still frame of a GIF, with its transparency kept." },
  { from: "svg", to: "jpg", why: "Upload a logo or diagram where SVG files are refused, such as forms, marketplaces and email." },
  { from: "heic", to: "pdf", why: "Send iPhone photos of receipts and documents as one PDF that anyone can open." },
  { from: "heic", to: "webp", why: "Put iPhone photos on a website in a format browsers load quickly." },
  { from: "avif", to: "png", why: "Open an AVIF image in editors that don't read it yet, without losing quality or transparency." },
  { from: "bmp", to: "jpg", why: "BMP files are uncompressed and huge; a JPG is a small fraction of the size with no visible difference." },
  { from: "bmp", to: "png", why: "Shrink an old BMP screenshot or scan losslessly, keeping every pixel exactly." },
  { from: "ico", to: "png", why: "Get the largest picture out of a favicon or Windows icon to use it elsewhere." },
  { from: "jpg", to: "ico", why: "Turn a logo photo into the icon file browsers and Windows shortcuts use." },
  { from: "tiff", to: "pdf", why: "Scanners save multi-page TIFFs; a PDF keeps all the pages and opens on every device." },
  { from: "tiff", to: "png", why: "Turn a heavy TIFF into a lossless PNG that every app and website accepts." },
  { from: "psd", to: "jpg", why: "Show a Photoshop design to someone without Photoshop, as an image they can open anywhere." },
  { from: "psd", to: "png", why: "Export the flattened Photoshop picture losslessly, transparency included." },
  { from: "psd", to: "webp", why: "Put a Photoshop design on a website as a small image, without opening Photoshop." },
  { from: "jpg", to: "psd", why: "Open a photo in Photoshop, Photopea or GIMP as an unlocked layer, ready to edit." },
  { from: "png", to: "psd", why: "Hand a PNG to a designer as a Photoshop file, transparency kept on a real layer." },
  { from: "webp", to: "psd", why: "Photoshop versions before 23.2 refuse WebP; a PSD opens in every version." },
  { from: "heic", to: "psd", why: "Edit an iPhone photo in Photoshop or Photopea without installing a HEIC plugin." },
  { from: "png", to: "heic", why: "HEIC is what iPhones use, about half the size of a PNG photo, handy for filling an Apple photo library." },
  { from: "mp4", to: "wav", why: "Audio editors and transcription tools often want the uncompressed sound of a video as WAV." },
  { from: "mov", to: "mp3", why: "Keep only the sound of an iPhone or Mac video, such as a talk or a voice note, as an MP3." },
  { from: "mp4", to: "mov", why: "Final Cut, iMovie and other Apple apps work most smoothly with MOV files." },
  { from: "mp4", to: "m4a", why: "M4A keeps a video's soundtrack at good quality in the format Apple devices prefer." },
  { from: "mkv", to: "mp3", why: "Pull the audio out of an MKV video to listen to it on any player." },
  { from: "webm", to: "mp3", why: "Turn a WebM recording or download into an MP3 that plays on everything." },
  { from: "webm", to: "gif", why: "Make a short GIF of a screen recording to drop into a chat, a doc or a bug report." },
  { from: "avi", to: "mp4", why: "Old AVI videos from cameras and DVDs play on modern phones and TVs once they are MP4." },
  { from: "wmv", to: "mp4", why: "WMV is a Windows-only format; MP4 plays on Macs, phones and every website." },
  { from: "flv", to: "mp4", why: "Old Flash videos no longer play in browsers; MP4 brings them back." },
  { from: "3gp", to: "mp4", why: "Videos from old phones are 3GP; MP4 opens them in any player or editor." },
  { from: "m4a", to: "wav", why: "Edit a voice memo or an iTunes track in software that expects WAV." },
  { from: "flac", to: "wav", why: "Some DJ software, samplers and older players read WAV but not FLAC." },
  { from: "aac", to: "mp3", why: "MP3 plays in car stereos and older players that don't know AAC." },
  { from: "opus", to: "mp3", why: "WhatsApp and Telegram voice messages are Opus; MP3 opens them anywhere." },
  { from: "wma", to: "mp3", why: "Old Windows Media audio plays everywhere once it's an MP3." },
  { from: "aiff", to: "mp3", why: "AIFF files from Macs and studios are large; MP3 makes them easy to share." },
  { from: "docx", to: "txt", why: "Get just the words of a Word document, without formatting, to paste or process anywhere." },
  { from: "docx", to: "html", why: "Publish a Word document on a website or in a CMS with its headings, lists and tables." },
  { from: "docx", to: "odt", why: "LibreOffice and OpenOffice users get the document in their own native format." },
  { from: "docx", to: "epub", why: "Read a long Word document on an e-reader, with text that reflows to the screen." },
  { from: "pdf", to: "html", why: "Put the text of a PDF on a web page where it can be searched, linked and read on phones." },
  { from: "pdf", to: "xlsx", why: "Get the tables of a PDF report or bank statement into Excel, with figures as real numbers." },
  { from: "epub", to: "pdf", why: "Print an e-book, or read it on a device that has no e-book app." },
  { from: "epub", to: "docx", why: "Edit or quote an e-book's text in Word." },
  { from: "odt", to: "pdf", why: "Share a LibreOffice document with anyone, laid out exactly as you wrote it." },
  { from: "odt", to: "docx", why: "Send a LibreOffice document to someone who works in Microsoft Word." },
  { from: "rtf", to: "pdf", why: "Turn a WordPad or TextEdit document into a PDF that looks the same everywhere." },
  { from: "rtf", to: "docx", why: "Bring an old RTF document into Word's modern format to keep editing it." },
  { from: "ppt", to: "pdf", why: "Old PowerPoint 97 to 2003 slides open on any device once they are a PDF." },
  { from: "odp", to: "pdf", why: "Share LibreOffice Impress slides with people who don't have it." },
  { from: "md", to: "docx", why: "Hand notes written in Markdown to someone who works in Word, with headings and lists intact." },
  { from: "md", to: "html", why: "Turn Markdown into a web page you can publish or paste into an email." },
  { from: "html", to: "docx", why: "Edit a saved web page or an HTML export in Word." },
  { from: "html", to: "md", why: "Move web content into a notes app, a wiki or an AI prompt as clean Markdown." },
  { from: "txt", to: "pdf", why: "Turn a plain text file into a tidy document that prints well." },
  { from: "xls", to: "csv", why: "Get data out of an old Excel 97 to 2003 workbook for a database or a script." },
  { from: "ods", to: "xlsx", why: "Send a LibreOffice Calc spreadsheet to someone who uses Excel." },
  { from: "xlsx", to: "json", why: "Feed a spreadsheet to a web app or an API, one object per row with typed values." },
  { from: "json", to: "xlsx", why: "Open API data in Excel with one column per field, nested ones included." },
  { from: "tsv", to: "csv", why: "Most import tools expect commas rather than tabs between columns." },
  { from: "json", to: "yaml", why: "YAML is what Kubernetes, Docker Compose and CI pipelines read, and it's easier to edit by hand." },
  { from: "yaml", to: "json", why: "Turn a YAML config into JSON for tools and APIs that only read JSON." },
  { from: "csv", to: "yaml", why: "Turn rows of data into YAML for static site generators and config files." },
  { from: "xml", to: "csv", why: "Look at XML exports in a spreadsheet, one row per record." },
  { from: "json", to: "xml", why: "Some older systems and feeds only accept XML." },
  { from: "srt", to: "vtt", why: "Web video players need WebVTT subtitles; most subtitle downloads are SRT." },
  { from: "vtt", to: "srt", why: "Video editors, TVs and media players expect SRT subtitles." },
];

export const label = (ext: string) => LABEL[ext] ?? ext.toUpperCase();
/** format names as people search for them: "JPG", not "JPEG" */
export const name = (ext: string) => ({ jpg: "JPG", docx: "Word", txt: "TXT", md: "Markdown", ico: "ICO" } as Record<string, string>)[ext] ?? label(ext);

export const pairSlug = (p: Pair) => `${p.from}-to-${p.to}`;
export const pairPath = (p: Pair) => `/convert/${pairSlug(p)}`;
export const findPair = (slug: string) => PAIRS.find((p) => pairSlug(p) === slug) ?? null;

export type Route =
  | { kind: "home" }
  | { kind: "pdf"; tool: PdfTool | null }
  | { kind: "pair"; pair: Pair }
  | { kind: "compress"; page: CompressPage | null }
  | { kind: "ai"; page: AiPage | null }
  | { kind: "image"; page: ImagePage | null }
  | { kind: "video"; page: VideoPage | null }
  | { kind: "mockup"; page: MockupPage | null }
  | { kind: "utility"; page: UtilityPage }
  | { kind: "tools" }
  | { kind: "credits" }
  | { kind: "legal"; doc: LegalDoc }
  | { kind: "notfound" };

export function parseRoute(path: string): Route {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === "/") return { kind: "home" };
  if (clean === "/pdf") return { kind: "pdf", tool: null };
  const t = /^\/pdf\/([a-z0-9-]+)$/.exec(clean);
  if (t) {
    const tool = findPdfTool(t[1]!);
    return tool ? { kind: "pdf", tool } : { kind: "notfound" };
  }
  if (clean === "/tools") return { kind: "tools" };
  const utility = findUtility(clean);
  if (utility) return { kind: "utility", page: utility };
  if (clean === "/credits") return { kind: "credits" };
  const legal = findLegal(clean);
  if (legal) return { kind: "legal", doc: legal };
  if (clean === "/mockup") return { kind: "mockup", page: null };
  const mk = /^\/mockup\/([a-z0-9-]+)$/.exec(clean);
  if (mk) {
    const page = findMockupPage(mk[1]!);
    return page ? { kind: "mockup", page } : { kind: "notfound" };
  }
  if (clean === "/image") return { kind: "image", page: null };
  const im = /^\/image\/([a-z0-9-]+)$/.exec(clean);
  if (im) {
    const page = findImagePage(im[1]!);
    return page ? { kind: "image", page } : { kind: "notfound" };
  }
  if (clean === "/video") return { kind: "video", page: null };
  const v = /^\/video\/([a-z0-9-]+)$/.exec(clean);
  if (v) {
    const page = findVideoPage(v[1]!);
    return page ? { kind: "video", page } : { kind: "notfound" };
  }
  if (clean === "/ai") return { kind: "ai", page: null };
  const a = /^\/ai\/([a-z0-9-]+)$/.exec(clean);
  if (a) {
    const page = findAiPage(a[1]!);
    return page ? { kind: "ai", page } : { kind: "notfound" };
  }
  if (clean === "/compress") return { kind: "compress", page: null };
  const c = /^\/compress\/([a-z0-9-]+)$/.exec(clean);
  if (c) {
    const page = findCompressPage(c[1]!);
    return page ? { kind: "compress", page } : { kind: "notfound" };
  }
  const m = /^\/convert\/([a-z0-9]+-to-[a-z0-9]+)$/.exec(clean);
  const pair = m ? findPair(m[1]!) : null;
  return pair ? { kind: "pair", pair } : { kind: "notfound" };
}

export function routePath(r: Route): string {
  if (r.kind === "compress") return compressPath(r.page);
  if (r.kind === "ai") return aiPath(r.page);
  if (r.kind === "pdf") return pdfToolPath(r.tool);
  if (r.kind === "image") return imagePath(r.page);
  if (r.kind === "video") return videoPath(r.page);
  if (r.kind === "tools") return "/tools";
  if (r.kind === "utility") return r.page.path;
  if (r.kind === "credits") return "/credits";
  if (r.kind === "legal") return r.doc.path;
  if (r.kind === "mockup") return mockupPath(r.page);
  return r.kind === "home" ? "/" : r.kind === "pair" ? pairPath(r.pair) : "/404";
}

export interface Faq {
  q: string;
  /** {serverLimit} is filled in from the running server's configuration */
  a: string;
}

export function faqAnswer(a: string, serverLimit: number | null): string {
  // prerendered pages can't know the limit a deployment sets, so they don't claim a number
  const sentence = serverLimit === null
    ? "Files sent to the server have a size limit, and the converter tells you before uploading a file that's too large."
    : `Files sent to the server can be up to ${sizeLimit(serverLimit)}.`;
  return a.replace("{serverLimit}", sentence);
}

// keeps a leading acronym such as pdf or ocr in capitals
const lowerFirst = (t: string) => (/^[A-Z][a-z]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);
const taskOf = (p: { title: string; task?: string }) => p.task ?? lowerFirst(p.title);

export const HOME_FAQ: Faq[] = [
  {
    q: "Are my files uploaded?",
    a: "Most conversions run entirely in your browser, using your device's own image, audio and video encoders, so the file never leaves your device. A few formats, like Word to PDF, need the server; those files are deleted as soon as you download the result. You can turn the server off in settings, and nothing will ever be uploaded.",
  },
  {
    q: "Is it free?",
    a: "Yes. There's no sign-up, no watermark and no daily limit.",
  },
  {
    q: "How large can files be?",
    a: "On-device conversions are limited only by your device's memory; long videos are streamed to disk as they're encoded. {serverLimit}",
  },
  {
    q: "Can I convert many files at once?",
    a: "Yes. Drop as many files or whole folders as you like, pick one format for all of them, and download the results one by one or together as a ZIP.",
  },
  {
    q: "Does it work offline?",
    a: "Once the page has loaded, on-device conversions keep working without a connection.",
  },
  {
    q: "Can it remove backgrounds or noise?",
    a: "Yes. The AI tools remove the background from photos, making it transparent, a solid colour or blurred, and remove background noise from voice recordings and videos. Both run in your browser, so nothing is uploaded.",
  },
];

export const PDF_FAQ: Faq[] = [
  {
    q: "Are my PDFs uploaded?",
    a: "Most tools run in your browser, so the file never leaves your device: merging, splitting, editing, signing, redacting, filling forms, compressing, comparing, summarising and translating among them. Adding or removing a password, OCR, repairing a badly damaged file and converting PDF to Word, or Word, PowerPoint, Excel and HTML to PDF, use the server, and those files are deleted right after. Turn the server off in settings and nothing is ever uploaded.",
  },
  {
    q: "Can I use several tools on the same PDF?",
    a: "Yes. Each tool works on the document in front of you, so you can sign it, add page numbers and then compress it, and save once at the end. Every step can be undone.",
  },
  {
    q: "How do I merge PDFs?",
    a: "Drop two or more PDFs, drag pages into the order you want, and choose Merge. Images dropped alongside become pages of their own.",
  },
  {
    q: "Can I open a password-protected PDF?",
    a: "Yes. Enter the password when asked, and you can save a copy without it.",
  },
  {
    q: "Is it free?",
    a: "Yes. There's no sign-up, no watermark on your files and no limit on the number of files or pages.",
  },
];

export function pdfFaq(t: PdfTool): Faq[] {
  return [
    {
      q: `How do I ${taskOf(t)}?`,
      a: t.start ?? `Drop your PDF on this page. ${t.verb} is already open on the right, so set the options and apply it, then save the PDF. You can keep going with other tools before you save.`,
    },
    { q: "How does it work?", a: t.how },
    {
      q: "Is my PDF uploaded?",
      a: t.server
        ? `${t.title} runs on the server, because browsers can't encrypt PDFs. The file is deleted as soon as you download the result, and the tool is disabled if the server is turned off in settings.`
        : `No. It runs entirely in your browser, so the file never leaves your device.`,
    },
    PDF_FAQ[4]!,
  ];
}

/** What is particular to a family of conversions: how the new formats are made, in a sentence or two. */
function familyFaq(p: Pair): Faq[] {
  const from = name(p.from);
  const to = name(p.to);
  if (p.to === "svg")
    return [
      { q: "How does the picture become a vector?", a: "vtracer, an open source tracer running in your browser as WebAssembly, groups the pixels into regions of one colour and fits smooth curves around each, stacked from the background up. Pick Black and white for logos and line art, Colour for illustrations and photos, and the level of detail that suits the file size you want." },
      { q: "Will it look exactly like the original?", a: "Flat artwork such as logos, icons, signatures and drawings traces almost perfectly. Photos become a painterly picture made of shapes, which is useful for posters, cutting machines and stylised art, but is not a copy of every pixel." },
    ];
  if (p.to === "psd")
    return [
      { q: "Will the PSD have a real layer?", a: "Yes. The picture is saved as an unlocked layer, not a locked background, so transparency is kept and it can be moved, masked and blended straight away. The file also carries the merged picture, so previews in Finder, Explorer and Bridge show it." },
      { q: "Which apps open it?", a: "Every version of Photoshop, Photopea, GIMP, Affinity Photo, Krita and Pixelmator. To get a PSD with several layers, such as the photo, a text and a logo kept apart, build it in the image editor and save it as PSD, layered." },
    ];
  if (p.to === "txt" && categoryOf(p.from) === "image")
    return [
      { q: "How is the text read?", a: "Tesseract, the open source text recognition engine, runs in your browser. Small pictures are enlarged first, since it reads best when letters are about 30 pixels tall. Pick the languages of the text under the options: the right ones make a large difference." },
      { q: "Which languages can it read?", a: "22: English, Italian, Spanish, French, German, Portuguese, Dutch, Polish, Czech, Romanian, Swedish, Turkish, Greek, Russian, Ukrainian, Arabic, Hindi, Vietnamese, Chinese, Japanese and Korean. Each is downloaded once, about 2 MB, and the picture is never uploaded." },
      { q: "Does it read handwriting?", a: "Neat block letters often work. Joined-up handwriting is beyond Tesseract; printed and typed text, screenshots and photos of pages read best." },
    ];
  if (p.from === "psd")
    return [
      { q: "Are all the layers kept?", a: `The ${to} is the picture as Photoshop shows it, with every visible layer merged, exactly what Photoshop stores for previews. It is read in your browser; the rare PSDs saved without that merged copy, or in 32 bit, go to the server and are deleted after the download.` },
      { q: "Do I need Photoshop?", a: "No. The file is opened by the converter itself, on your device." },
    ];
  if (RAW_IN.includes(p.from))
    return [
      { q: `How is the ${from} file developed?`, a: "LibRaw, the open source raw decoder behind many photo apps, runs in your browser. It applies the white balance your camera recorded, demosaics the sensor data and converts it to sRGB with automatic exposure, much like the camera's own JPEG. If your browser can't run it, the full size preview the camera saved inside the raw file is used instead." },
      { q: "Which cameras are supported?", a: "Canon CR2 and CR3, Nikon NEF, Sony ARW, Adobe DNG (also from phones), Fujifilm RAF, Olympus ORF, Panasonic RW2, Pentax PEF and hundreds of other models LibRaw reads." },
    ];
  if (categoryOf(p.from) === "subtitle")
    return [
      { q: "Are the timings kept?", a: `Yes, to the millisecond. Each line keeps its start and end, and line breaks are carried over. ${p.to === "ass" ? "The ASS file gets a clear default style, white text with a black outline at the bottom of the picture." : p.from === "ass" ? "ASS styling such as fonts, colours and positions is dropped, since SRT and WebVTT hold only the words." : "Formatting tags are removed so every player shows the text cleanly."}` },
      { q: "Can I shift or translate the subtitles?", a: "Yes. The subtitle tool shifts every line earlier or later, edits the text, translates it with an AI model on your device, and can even write subtitles from a video's sound." },
    ];
  if (categoryOf(p.from) === "font")
    return [
      { q: "Does the font change?", a: p.from === "otf" && p.to === "ttf" ? "The curves are converted from the cubic outlines of OpenType to the quadratic ones of TrueType, which follow them to within a fraction of a unit. Kerning, ligatures and every other OpenType feature are copied over unchanged." : "No. TTF, OTF, WOFF and WOFF2 hold the same tables; WOFF and WOFF2 only compress them. Glyphs, kerning, ligatures and hinting are kept byte for byte." },
      { q: "Can I use the font on my website?", a: "Only if its license allows web embedding. Converting a font doesn't change what its license permits, so check it first. Open source fonts such as those on Google Fonts allow it." },
    ];
  if (categoryOf(p.from) === "archive")
    return [
      { q: "How is the archive converted?", a: `libarchive, the library behind macOS and BSD's tar, runs in your browser as WebAssembly. It unpacks the ${from} in memory and packs every file and folder into the new ${to}, with the same names and paths. Nothing is uploaded.` },
      { q: "What about password protected archives?", a: "Open them in the archive tool, which asks for the password and can extract single files or everything. RAR 4 and 5, 7z and ZIP with AES encryption are supported." },
    ];
  if (["epub", "mobi", "azw3", "azw", "fb2"].includes(p.from) || (p.from === "pdf" && ["epub", "mobi", "azw3"].includes(p.to)))
    return [
      { q: "How is the ebook converted?", a: "Calibre, the open source ebook manager, converts it on the server, keeping the chapters, the table of contents, pictures and the cover. The file is deleted as soon as you download the result." },
      { q: "Can it convert Kindle books I bought?", a: "Only books without DRM. Books bought in the Kindle store are usually locked to your account, and the converter can't and won't remove that protection." },
    ];
  return [];
}

export function pairFaq(p: Pair): Faq[] {
  const local = runsLocally(p.from, p.to);
  const from = name(p.from);
  const to = name(p.to);
  return [
    ...familyFaq(p),
    {
      q: `How do I convert ${from} to ${to}?`,
      a: `Drop your ${from} files on this page, or click to choose them. ${to} is already selected, so choose Convert, then Save. Many files can be converted at once and downloaded as a ZIP.`,
    },
    {
      q: `Is my ${from} file uploaded?`,
      a: local
        ? `No. ${from} to ${to} runs entirely in your browser, so the file never leaves your device.`
        : `${from} to ${to} needs the server. The file is processed there and deleted as soon as you download the result. Nothing is kept.`,
    },
    {
      q: "Is it free?",
      a: "Yes, with no sign-up, no watermark and no limit on the number of files.",
    },
  ];
}

export const COMPRESS_FAQ: Faq[] = [
  {
    q: "Will compressing lower the quality?",
    a: "Balanced, the default, is tuned so the difference can't be seen at normal viewing size. Open the before and after view on any image to check for yourself, zoomed in. Choose Best quality for a lighter touch, or Smallest file when size matters most.",
  },
  {
    q: "Are my files uploaded?",
    a: "No. Images, PDFs, videos, audio and Office files are compressed in your browser, so they never leave your device. Only a PDF the browser can't open, such as an encrypted one, is sent to the server, and only if the server is turned on in settings.",
  },
  {
    q: "Can I compress a file to an exact size?",
    a: "Yes. Turn on Target size and pick a limit such as 100 KB or 10 MB. AllConverter finds the highest quality that fits under it, and only scales the file down if no quality level would fit.",
  },
  {
    q: "What if a file is already as small as it gets?",
    a: "You get the original back, untouched. AllConverter never hands you a compressed file that is larger than the one you started with.",
  },
  {
    q: "Is it free?",
    a: "Yes. There's no sign-up, no watermark, no daily limit and no cap on the number of files.",
  },
];

export function compressFaq(p: CompressPage): Faq[] {
  const noun = p.noun;
  const it = /s$|audio/.test(noun) ? "them" : "it";
  return [
    {
      q: p.sizeLabel ? `How do I ${compressHeading(p).replace(/^Compress/, "compress")}?` : `How do I compress ${noun}?`,
      a: p.sizeLabel
        ? `Drop the file on this page. The ${p.sizeLabel} limit is already set, so choose Compress, then Save. AllConverter finds the highest quality that fits.`
        : `Drop your files on this page or click to choose ${it}. Balanced is selected, so choose Compress, then Save each file or all of them as a ZIP.`,
    },
    { q: "How does it work?", a: p.how },
    {
      q: "Are my files uploaded?",
      a: p.group === "PDF and documents" && p.slug.startsWith("pdf")
        ? "No. The PDF is compressed in your browser. Only a PDF the browser can't open, such as an encrypted one, goes to the server, and only if the server is turned on in settings."
        : "No. Everything happens in your browser, so the file never leaves your device.",
    },
    COMPRESS_FAQ[3]!,
  ];
}

export const AI_FAQ: Faq[] = [
  {
    q: "Are my files uploaded?",
    a: "No. Background removal and noise removal run inside your browser, so photos and recordings never leave your device. Only an audio or video format the browser can't open, such as WMA or AVI, is cleaned on the server, and only if the server is turned on in settings; it is deleted right after.",
  },
  {
    q: "Why is there a download the first time?",
    a: "Background removal uses an AI model of about 44 MB, or about 100 MB for High quality. It is downloaded from this site once and stored on your device, so later images start straight away, even offline. Noise removal uses a much smaller model that loads in an instant.",
  },
  {
    q: "Can I process many files at once?",
    a: "Yes. Drop photos and recordings together: pictures get their background removed, audio and video get their noise removed. Save the results one by one or all together as a ZIP.",
  },
  {
    q: "Does it work on any device?",
    a: "It works in any recent browser on a computer, tablet or phone. Larger photos and long recordings simply take a little longer on slower devices.",
  },
  {
    q: "Is it free?",
    a: "Yes. There's no sign-up, no watermark, no credits and no limit on the number of files.",
  },
];

export function aiFaq(p: AiPage): Faq[] {
  const image = p.accepts === "image";
  return [
    {
      q: `How do I ${taskOf(p)}?`,
      a: image
        ? "Drop your photos on this page or click to choose them, then choose Start. Open the result to compare it with the original, and save it."
        : `Drop your ${p.accepts === "video" ? "videos" : "recordings"} on this page or click to choose them, pick how strong the cleanup should be, then choose Start. Listen to the before and after in the preview, and save.`,
    },
    ...p.faq,
    { q: "How does it work?", a: p.how },
    AI_FAQ[0]!,
    image ? AI_FAQ[1]! : AI_FAQ[4]!,
  ];
}

export const IMAGE_FAQ: Faq[] = [
  {
    q: "Are my images uploaded?",
    a: "No. Resizing, cropping, editing, watermarking, blurring and removing metadata all run in your browser, so your photos never leave your device.",
  },
  {
    q: "Can I edit many images at once?",
    a: "Yes. Drop as many images as you like. Size, rotation, light and colour, filters, frames and the watermark apply to all of them; crops, blurred areas, text, drawings, layers and retouching are set per image. Everything downloads as one ZIP.",
  },
  {
    q: "Which formats can I use?",
    a: "JPG, PNG, WebP, AVIF, HEIC from iPhones, GIF, TIFF and BMP go in. Save as JPG, PNG, WebP or AVIF, at the quality you choose.",
  },
  {
    q: "Can I undo a change?",
    a: "Yes. Every change can be undone and redone with the buttons or Ctrl+Z and Ctrl+Shift+Z, and holding Compare shows the original at any time.",
  },
  {
    q: "Is it free?",
    a: "Yes. There's no sign-up, no watermark of ours and no limit on the number of images.",
  },
];

export function imageFaq(p: ImagePage): Faq[] {
  return [
    {
      q: `How do I ${taskOf(p)}?`,
      a: "Drop your images on this page or click to choose them. The tool is already open on the right: set it up while the preview follows along, then save the image, or all of them as a ZIP.",
    },
    ...p.faq,
    { q: "How does it work?", a: p.how },
    IMAGE_FAQ[0]!,
    IMAGE_FAQ[4]!,
  ];
}

export const MOCKUP_FAQ: Faq[] = [
  {
    q: "Are my screenshots uploaded?",
    a: "No. The 3D devices, backgrounds and exports are all drawn in your browser with your own graphics card. Your pictures and videos never leave your device.",
  },
  {
    q: "Which devices are there?",
    a: "3D models of the iPhone 17 Pro Max, iPhone 15 Pro Max, iPhone 13 Pro Max, iPad mini, MacBook Pro 14 and 16, MacBook Air, Pro Display XDR and Apple Watch, plus browser, desktop window and plain screenshot frames that follow the shape of your picture.",
  },
  {
    q: "Can I make a video mockup?",
    a: "Yes. Put a screen recording on a device, or pick a ready motion or set camera moves and entrances in Motion, then save as MP4, WebM or GIF. Animated backgrounds keep moving in the video.",
  },
  {
    q: "How large can the export be?",
    a: "Up to four times the canvas size, so a 16:9 slide saves at 7680 × 4320. Several slides save together in a ZIP.",
  },
  {
    q: "Is there a watermark?",
    a: "No. A watermark is only added if you turn one on yourself in Scene.",
  },
];

export function mockupFaq(p: MockupPage): Faq[] {
  return [
    {
      q: `How do I ${p.task}?`,
      a: "Drop a screenshot or a screen recording on this page, or click to choose it. The studio opens with the device already set up: turn it, pick a backdrop, add a headline, then save an image or a video.",
    },
    ...p.faq,
    { q: "How does it work?", a: p.how },
    MOCKUP_FAQ[0]!,
    MOCKUP_FAQ[4]!,
  ];
}

export const VIDEO_FAQ: Faq[] = [
  {
    q: "Are my videos uploaded?",
    a: "No. Every edit, from cuts and crops to captions, overlays, zooms and the sound, runs in your browser with your device's own video encoder. The file never leaves your device.",
  },
  {
    q: "How long can a video be?",
    a: "There is no fixed limit. The video is read straight from disk and large results are written back to disk as they are encoded, so hour-long recordings work on most computers.",
  },
  {
    q: "Which formats work?",
    a: "MP4, MOV, MKV and WebM videos, and MP3, M4A, AAC, WAV, FLAC, OGG and Opus audio. Save as MP4, WebM, MOV, MKV or GIF, or keep only the sound as MP3, M4A, AAC, WAV, FLAC, Opus or OGG.",
  },
  {
    q: "Can I combine several edits?",
    a: "Yes. Cut, crop, add text, overlays, zooms, transitions and effects, and change the sound in one go. Everything stays on the timeline until you save, every step can be undone, and the preview shows the result as you go.",
  },
  {
    q: "Is it free?",
    a: "Yes. There's no sign-up, no watermark and no limit.",
  },
];

export function videoFaq(p: VideoPage): Faq[] {
  return [
    {
      q: `How do I ${taskOf(p)}?`,
      a: `Drop your ${p.accepts === "audio" ? "recording" : p.accepts === "video" ? "video" : "file"} on this page or click to choose it. The tool is already open: set it up while you watch or listen to the preview, then save.`,
    },
    ...p.faq,
    { q: "How does it work?", a: p.how },
    VIDEO_FAQ[0]!,
    VIDEO_FAQ[4]!,
  ];
}

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  h1: string;
  lede: string;
  faq: Faq[];
  /** how the tool treats this kind of file, shown under the tool */
  how?: string;
}

export function metaFor(r: Route): PageMeta {
  switch (r.kind) {
    case "home":
      return {
        title: "AllConverter: free file converter that runs in your browser",
        description:
          "Convert images, video, audio, PDF, Word and Excel files right in your browser. Most files never leave your device. Free, no sign-up, no watermark.",
        path: "/",
        h1: "Convert anything",
        lede: "Images, audio, video and documents, converted right in your browser.",
        faq: HOME_FAQ,
      };
    case "pdf": {
      const t = r.tool;
      if (!t)
        return {
          title: "PDF tools: merge, split, edit, sign and compress PDFs | AllConverter",
          description:
            "Merge, split, edit, sign, redact, watermark, crop and compress PDFs, fill forms and add page numbers. Over twenty tools that run in your browser, free and without sign-up.",
          path: "/pdf",
          h1: "PDF tools",
          lede: "Merge, edit, sign and organize PDFs on your device. Chain as many tools as you like, then save once.",
          faq: PDF_FAQ,
        };
      return {
        title: `${t.title} online, free and private | AllConverter`,
        description: `${t.title}, free. ${t.why} ${t.server ? "Files deleted right after." : "Runs in your browser, nothing uploaded."} No sign-up, no watermark.`,
        path: pdfToolPath(t),
        h1: t.title,
        lede: `${t.why} ${t.server ? "Files are deleted right after." : "Done on your device, never uploaded."}`,
        faq: pdfFaq(t),
        how: t.how,
      };
    }
    case "compress": {
      const p = r.page;
      if (!p)
        return {
          title: "Compress images, PDFs and videos online, free and private | AllConverter",
          description:
            "Make images, PDFs, videos, audio and Word files smaller without visible quality loss, or fit them to an exact size. Runs in your browser; nothing is uploaded.",
          path: "/compress",
          h1: "Compress files",
          lede: "Make images, PDFs, videos and documents smaller, without a visible loss of quality. Everything runs on your device.",
          faq: COMPRESS_FAQ,
        };
      const title = compressTitle(p);
      return {
        title: `${title} online, free and private | AllConverter`,
        description: `${title}, free. ${p.why} Compressed in your browser, nothing uploaded, no sign-up.`,
        path: compressPath(p),
        h1: compressHeading(p),
        lede: `${p.why} Compressed on your device, never uploaded.`,
        faq: compressFaq(p),
        how: p.how,
      };
    }
    case "ai": {
      const p = r.page;
      if (!p)
        return {
          title: "AI tools: remove backgrounds and noise, free and private | AllConverter",
          description:
            "Remove the background from photos and the noise from audio and video with AI that runs in your browser. Nothing is uploaded. Free, no sign-up, no watermark.",
          path: "/ai",
          h1: "Remove backgrounds and noise with AI",
          lede: "Cut out the subject of a photo, or clean the noise out of a recording. The AI runs on your device, so nothing is uploaded.",
          faq: AI_FAQ,
        };
      return {
        title: `${p.title} with AI, free and private | AllConverter`,
        description: `${p.title}, free. ${p.why} The AI runs in your browser, nothing uploaded, no sign-up, no watermark.`,
        path: aiPath(p),
        h1: p.title,
        lede: `${p.why} The AI runs on your device, so nothing is uploaded.`,
        faq: aiFaq(p),
        how: p.how,
      };
    }
    case "image": {
      const p = r.page;
      if (!p)
        return {
          title: "Free online image editor: crop, retouch, add text, remove background | AllConverter",
          description:
            "A full photo editor in your browser: crop, resize, light and colour, curves and levels, filters, layers with blend modes, healing and clone brushes, liquify, a magic wand, text, arrows, borders, watermarks, AI background removal, blur and EXIF removal, one photo or hundreds. Nothing is uploaded.",
          path: "/image",
          h1: "Online image editor",
          lede: "Crop, colour, retouch, layer, add text, cut out the background and clean up photos, one or hundreds at a time. Your pictures never leave your device.",
          faq: IMAGE_FAQ,
        };
      return {
        title: `${p.title} online, free and private | AllConverter`,
        description: `${p.title}, free. ${p.why} Runs in your browser, nothing uploaded, no sign-up, no watermark.`,
        path: imagePath(p),
        h1: p.title,
        lede: `${p.why} Done on your device, never uploaded.`,
        faq: imageFaq(p),
        how: p.how,
      };
    }
    case "video": {
      const p = r.page;
      if (!p)
        return {
          title: "Free online video editor: cut, auto zoom, subtitles, backgrounds | AllConverter",
          description:
            "A video editor with a timeline in your browser: split and cut clips, remove silences, auto zoom on screen recordings, gradient backgrounds with rounded corners, subtitles from SRT, overlays, green screen, transitions, colour looks, speed and sound. Exports MP4, WebM, GIF or MP3. Nothing is uploaded.",
          path: "/video",
          h1: "Online video editor",
          lede: "Cut, zoom, caption, colour and reframe videos on a timeline, polish screen recordings and edit the sound. Everything runs on your device, even for long recordings.",
          faq: VIDEO_FAQ,
        };
      return {
        title: `${p.title} online, free and private | AllConverter`,
        description: `${p.title}, free. ${p.why} Runs in your browser, nothing uploaded, no sign-up, no watermark.`,
        path: videoPath(p),
        h1: p.title,
        lede: `${p.why} Done on your device, never uploaded.`,
        faq: videoFaq(p),
        how: p.how,
      };
    }
    case "mockup": {
      const p = r.page;
      if (!p)
        return {
          title: "Free mockup generator: iPhone, MacBook, iPad and browser mockups | AllConverter",
          description:
            "Put screenshots and videos into 3D iPhone, iPad, MacBook, Pro Display XDR and Apple Watch models or browser frames, on studio and animated backgrounds. Tilt, light, add text, animate the camera and export PNG, 4K images, MP4 or GIF. Free, no watermark, nothing uploaded.",
          path: "/mockup",
          h1: "Mockup generator",
          lede: "Drop a screenshot or a screen recording and it lands in a real 3D device, ready to tilt, light and animate. Everything runs on your device.",
          faq: MOCKUP_FAQ,
        };
      return {
        title: `${p.title}${/maker|beautifier|generator$/.test(p.title) ? "" : " generator"}, free and private | AllConverter`,
        description: `${p.title}, free. ${p.why} Runs in your browser, nothing uploaded, no sign-up, no watermark.`,
        path: mockupPath(p),
        h1: p.title,
        lede: `${p.why} Made on your device, never uploaded.`,
        faq: mockupFaq(p),
        how: p.how,
      };
    }
    case "tools":
      return {
        title: "Every tool: convert, compress, edit PDFs, images and video | AllConverter",
        description:
          "Every AllConverter tool on one page: converters, compressors, PDF tools, image and video editors, a mockup generator and AI tools. Free, private and running in your browser.",
        path: "/tools",
        h1: "Every tool",
        lede: "Convert, compress and edit PDFs, images, video and audio, and put screenshots on 3D devices. Almost everything runs on your device.",
        faq: HOME_FAQ.slice(0, 3),
      };
    case "utility":
      return { title: r.page.title, description: r.page.description, path: r.page.path, h1: r.page.h1, lede: r.page.lede, faq: r.page.faq, how: r.page.how };
    case "credits":
      return {
        title: "Credits: 3D models, AI models, libraries and fonts | AllConverter",
        description:
          "The people and projects behind AllConverter: the artists who made the 3D device models on Sketchfab, the open source AI models, and the libraries and fonts used, with licences and changes.",
        path: "/credits",
        h1: "Credits",
        lede: "The 3D models, AI models, libraries and fonts AllConverter is built with, and the people who made them.",
        faq: [],
      };
    case "legal":
      return { title: r.doc.title, description: r.doc.description, path: r.doc.path, h1: r.doc.h1, lede: r.doc.lede, faq: [] };
    case "pair": {
      const p = r.pair;
      const from = name(p.from);
      const to = name(p.to);
      const local = runsLocally(p.from, p.to);
      return {
        title: `${from} to ${to} converter, free and private | AllConverter`,
        description: `${from} to ${to}, free. ${p.why} ${local ? "Runs in your browser, nothing uploaded." : "Files deleted after download."}`,
        path: pairPath(p),
        h1: `${from} to ${to}`,
        lede: `${p.why} ${local ? "Converted on your device, never uploaded." : "Files are deleted as soon as you download them."}`,
        faq: pairFaq(p),
      };
    }
    default:
      return {
        title: "Page not found | AllConverter",
        description: "This page doesn't exist.",
        path: "/404",
        h1: "Page not found",
        lede: "This page doesn't exist. You can still convert files below.",
        faq: [],
      };
  }
}

export function relatedPairs(p: Pair, limit = 8): Pair[] {
  const cat = categoryOf(p.from);
  const same = PAIRS.filter((x) => x !== p && (x.from === p.from || x.to === p.to));
  const near = PAIRS.filter((x) => x !== p && !same.includes(x) && categoryOf(x.from) === cat);
  return [...same, ...near].slice(0, limit);
}

export const POPULAR_GROUPS: { title: string; pairs: Pair[] }[] = (() => {
  const by = (cats: string[]) => PAIRS.filter((p) => cats.includes(categoryOf(p.from)));
  return [
    { title: "Images", pairs: by(["image"]) },
    { title: "Video and audio", pairs: by(["video", "audio"]) },
    { title: "Documents", pairs: by(["document"]) },
    { title: "Spreadsheets and data", pairs: by(["data"]) },
    { title: "Subtitles and fonts", pairs: by(["subtitle", "font"]) },
    { title: "Archives", pairs: by(["archive"]) },
  ];
})();

/** Where a page's markdown copy is served, for agents and llms.txt. */
export const markdownPath = (path: string) => (path === "/" ? "/index.md" : `${path}.md`);

const WEBSITE_ID = `${SITE_URL}/#website`;
const AUTHOR_ID = `${SITE_URL}/#author`;
const OG_IMAGE = `${SITE_URL}/og-image.png`;
const FREE = { "@type": "Offer", price: "0", priceCurrency: "USD" };

/** The category schema.org and search engines file a tool page under. */
function appCategory(r: Route): string {
  if (r.kind === "video" || r.kind === "ai") return "MultimediaApplication";
  if (r.kind === "image" || r.kind === "mockup") return "DesignApplication";
  return "UtilitiesApplication";
}

function howTo(name: string, steps: [string, string][]) {
  return {
    "@type": "HowTo",
    name,
    totalTime: "PT1M",
    tool: { "@type": "HowToTool", name: "A web browser" },
    step: steps.map(([n, text], i) => ({ "@type": "HowToStep", position: i + 1, name: n, text })),
  };
}

/**
 * One connected graph per page: the site and its author, the page, the tool it offers, its trail, questions and steps,
 * each with an @id so search engines read them as one entity rather than loose snippets.
 */
export interface Crumb {
  name: string;
  path: string;
}

/** The path from the home page down to this one; empty for the home page and the 404. */
export function breadcrumbs(r: Route): Crumb[] {
  if (r.kind === "home" || r.kind === "notfound") return [];
  const trail: Crumb[] = [{ name: SITE_NAME, path: "/" }];
  if (r.kind === "compress" && r.page) trail.push({ name: "Compress files", path: "/compress" });
  if (r.kind === "pdf" && r.tool) trail.push({ name: "PDF tools", path: "/pdf" });
  if (r.kind === "ai" && r.page) trail.push({ name: "AI tools", path: "/ai" });
  if (r.kind === "image" && r.page) trail.push({ name: "Image tools", path: "/image" });
  if (r.kind === "video" && r.page) trail.push({ name: "Video and audio tools", path: "/video" });
  if (r.kind === "mockup" && r.page) trail.push({ name: "Mockup generator", path: "/mockup" });
  const m = metaFor(r);
  trail.push({ name: m.h1, path: m.path });
  return trail;
}

export function jsonLd(r: Route): object[] {
  const m = metaFor(r);
  const url = SITE_URL + (m.path === "/" ? "/" : m.path);
  const pageId = `${url}#webpage`;
  const appId = `${url}#app`;
  const graph: Record<string, unknown>[] = [
    {
      "@type": "Person",
      "@id": AUTHOR_ID,
      name: "Emanuele Faraci",
      url: "https://emanuelefaraci.com",
    },
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: SITE_URL + "/",
      name: SITE_NAME,
      alternateName: ["All Converter", "allconverter"],
      description: metaFor({ kind: "home" }).description,
      inLanguage: "en",
      publisher: { "@id": AUTHOR_ID },
    },
  ];
  if (r.kind === "notfound") return [{ "@context": "https://schema.org", "@graph": graph }];

  const isTool = r.kind !== "tools" && r.kind !== "credits" && r.kind !== "legal";
  const page: Record<string, unknown> = {
    "@type": r.kind === "tools" ? "CollectionPage" : "WebPage",
    "@id": pageId,
    url,
    name: m.title,
    headline: m.h1,
    description: m.description,
    inLanguage: "en",
    isPartOf: { "@id": WEBSITE_ID },
    author: { "@id": AUTHOR_ID },
    primaryImageOfPage: { "@type": "ImageObject", url: OG_IMAGE, width: 1200, height: 630 },
    // a markdown copy of the page, for agents that read text rather than markup
    encoding: { "@type": "MediaObject", encodingFormat: "text/markdown", contentUrl: SITE_URL + markdownPath(m.path) },
  };
  if (isTool) page.mainEntity = { "@id": appId };
  if (r.kind === "legal") page.dateModified = LEGAL_UPDATED_ISO;
  graph.push(page);

  if (isTool) {
    const app: Record<string, unknown> = {
      "@type": "WebApplication",
      "@id": appId,
      name: r.kind === "home" ? SITE_NAME : r.kind === "image" && !r.page ? `${SITE_NAME} image editor` : r.kind === "video" && !r.page ? `${SITE_NAME} video editor` : r.kind === "mockup" && !r.page ? `${SITE_NAME} mockup generator` : m.h1,
      url,
      description: m.description,
      applicationCategory: appCategory(r),
      operatingSystem: "Any",
      browserRequirements: "Requires a modern browser with JavaScript",
      isAccessibleForFree: true,
      offers: FREE,
      author: { "@id": AUTHOR_ID },
      isPartOf: { "@id": WEBSITE_ID },
    };
    if (m.how) app.abstract = m.how;
    if (r.kind === "home") {
      app.featureList = [
        "Converts images: JPG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP, ICO, SVG",
        "Converts video: MP4, MOV, MKV, WebM, AVI, GIF",
        "Converts audio: MP3, WAV, FLAC, AAC, M4A, Opus, OGG",
        "Converts documents: PDF, Word, ODT, RTF, Markdown, HTML, EPUB",
        "Converts spreadsheets and data: XLSX, XLS, ODS, CSV, TSV, JSON, XML",
        "Most conversions run on the device; files are never uploaded",
        "Merge, split, edit, sign, redact, watermark, crop, number and password-protect PDFs, and fill PDF forms",
        "Translates PDFs into a new PDF with the same layout, on the device",
        "Batch conversion with ZIP download",
        "Compresses images, PDFs, video, audio and Office files on the device, to a quality level or an exact size",
        "Removes image backgrounds and audio and video noise with AI models that run on the device",
        "Edits images in batches: crop, resize, light and colour, filters, text layers, drawing, borders and patterns, watermarks, background removal, blur and EXIF removal",
        "Edits video on a timeline: split and delete clips, timed text, colour looks, speed, crop and vertical canvas, animated backgrounds, volume, fades and noise removal",
        "Turns PDFs into PowerPoint and Excel, compares PDFs, scans documents with the camera and summarises PDFs with on-device AI",
      ];
    }
    if (r.kind === "image" && !r.page) {
      app.featureList = [
        "Crop, rotate, flip and straighten",
        "Resize to pixels, percent or social sizes, with borders or a blurred fill",
        "Light, colour and detail sliders, tone curves, levels, colour mixer and colour grading",
        "Filters with adjustable strength",
        "Layers with blend modes, shadows and painted or gradient masks",
        "Heal, clone, smudge, blur, dodge, burn and liquify brushes",
        "Magic wand to recolour, lighten, darken, blur or remove a colour",
        "Text with styles and seven fonts, pen, highlighter, arrows and shapes",
        "Borders, rounded corners, shadows and animated backgrounds",
        "Text and logo watermarks",
        "Blur, pixelate and EXIF removal",
        "Batch editing with ZIP download",
      ];
    }
    if (r.kind === "mockup" && !r.page) {
      app.featureList = [
        "3D iPhone, iPad, MacBook, Pro Display XDR and Apple Watch models with real lighting",
        "Browser, desktop window and screenshot frames",
        "Studio, gradient and over 80 animated shader backgrounds",
        "Tilt, rotate and arrange several devices with ready layouts",
        "Cast shadows, light effects, shapes, text and watermark",
        "Canvas sizes for social networks and the app stores",
        "Camera moves and entrances exported as MP4, WebM or GIF",
        "PNG, JPG and WebP up to 4x, several slides in a ZIP",
      ];
    }
    if (r.kind === "video" && !r.page) {
      app.featureList = [
        "Timeline with split, trim, delete and joining several clips",
        "Automatic zoom that follows the action in screen recordings",
        "Silence and pause removal",
        "Timed text and captions, with SRT and WebVTT import and SRT export",
        "Image and shape overlays with entrance and exit animations",
        "Transitions, camera moves and fades",
        "Colour looks, correction and green screen removal",
        "Speed from 0.25x to 8x, per clip",
        "Crop, rotate and vertical 9:16 canvas",
        "Gradient, animated, blurred or picture backgrounds",
        "Volume, fades, equaliser and AI noise removal",
        "Export to MP4, WebM, MOV, MKV, GIF and audio formats",
        "Save a frame as PNG",
      ];
    }
    graph.push(app);
  }

  const trail = breadcrumbs(r);
  if (trail.length) {
    graph.push({ "@type": "BreadcrumbList", "@id": `${url}#breadcrumb`, itemListElement: trail.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.name, item: SITE_URL + t.path })) });
    page.breadcrumb = { "@id": `${url}#breadcrumb` };
  }

  if (m.faq.length) {
    graph.push({
      "@type": "FAQPage",
      "@id": `${url}#faq`,
      isPartOf: { "@id": pageId },
      mainEntity: m.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: faqAnswer(f.a, null) } })),
    });
  }

  if (r.kind === "compress" && r.page) {
    const p = r.page;
    graph.push(howTo(`How to ${m.h1.replace(/^Compress/, "compress")}`, [
      ["Add files", "Drop your files on the page or click to choose them."],
      ["Compress", p.sizeLabel ? `The ${p.sizeLabel} limit is preset. Choose Compress.` : "Keep Balanced, or pick Smallest file or Best quality, then choose Compress."],
      ["Save", "Save each file, or all of them as a ZIP."],
    ]));
  }
  if (r.kind === "pdf" && r.tool) {
    graph.push(howTo(`How to ${taskOf(r.tool)}`, [
      r.tool.start ? ["Start", r.tool.start] : ["Add a PDF", "Drop your PDF on the page or click to choose it."],
      [r.tool.verb, `${r.tool.verb} is already open. Set the options and apply.`],
      ["Save", "Save the PDF, or keep going with another tool first."],
    ]));
  }
  if (r.kind === "ai" && r.page) {
    graph.push(howTo(`How to ${taskOf(r.page)}`, [
      ["Add files", "Drop your files on the page or click to choose them."],
      ["Start", "Check the settings, then choose Start. The AI runs on your device."],
      ["Save", "Preview the result, then save each file or all of them as a ZIP."],
    ]));
  }
  if ((r.kind === "image" || r.kind === "video") && r.page) {
    graph.push(howTo(`How to ${taskOf(r.page)}`, [
      ["Add files", "Drop your files on the page or click to choose them."],
      ["Edit", "The tool is already open. Adjust it while the preview follows along."],
      ["Save", r.kind === "image" ? "Save the image, or all of them as a ZIP." : "Choose the format and save."],
    ]));
  }
  if (r.kind === "mockup" && r.page) {
    graph.push(howTo(`How to ${r.page.task}`, [
      ["Add a screenshot", "Drop a screenshot or a screen recording on the page, or click to choose it."],
      ["Adjust", "The device is already set up. Turn it, change the backdrop and add a headline."],
      ["Save", "Save a PNG, JPG or WebP, or a video as MP4, WebM or GIF."],
    ]));
  }
  if (r.kind === "pair") {
    const from = name(r.pair.from);
    const to = name(r.pair.to);
    graph.push(howTo(`How to convert ${from} to ${to}`, [
      ["Add files", `Drop your ${from} files on the page or click to choose them.`],
      ["Convert", `${to} is preselected. Choose Convert.`],
      ["Save", "Save each file, or all of them as a ZIP."],
    ]));
  }
  if (r.kind === "tools") {
    // the whole directory as a list, so search engines see every tool and where it lives
    const list = { "@type": "ItemList", "@id": `${url}#list`, name: "AllConverter tools", numberOfItems: directory.length, itemListElement: directory.map((t, i) => ({ "@type": "ListItem", position: i + 1, name: t.title, url: SITE_URL + t.href })) };
    graph.push(list);
    page.mainEntity = { "@id": `${url}#list` };
  }
  return [{ "@context": "https://schema.org", "@graph": graph }];
}

// tools.ts builds its list from this module, so it hands the list back here instead of being imported
let directory: { title: string; href: string }[] = [];
export function registerDirectory(list: { title: string; href: string }[]) {
  directory = list;
}

export const ALL_ROUTES: Route[] = [
  { kind: "home" },
  { kind: "pdf", tool: null },
  ...PDF_PAGES.map((tool) => ({ kind: "pdf" as const, tool })),
  { kind: "compress", page: null },
  ...COMPRESS_PAGES.map((page) => ({ kind: "compress" as const, page })),
  { kind: "ai", page: null },
  ...AI_PAGES.map((page) => ({ kind: "ai" as const, page })),
  { kind: "image", page: null },
  ...IMAGE_PAGES.map((page) => ({ kind: "image" as const, page })),
  { kind: "video", page: null },
  ...VIDEO_PAGES.map((page) => ({ kind: "video" as const, page })),
  { kind: "mockup", page: null },
  ...MOCKUP_PAGES.map((page) => ({ kind: "mockup" as const, page })),
  ...UTILITY_PAGES.map((page) => ({ kind: "utility" as const, page })),
  { kind: "tools" },
  { kind: "credits" },
  { kind: "legal", doc: LEGAL.privacy },
  { kind: "legal", doc: LEGAL.terms },
  ...PAIRS.map((pair) => ({ kind: "pair" as const, pair }))];
