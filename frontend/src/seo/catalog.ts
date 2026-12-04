// single source for every public page: read by the app at runtime and by the prerenderer at build time
import { LABEL, categoryOf } from "../engine/formats";
import { runsLocally } from "../engine/routes";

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
  { from: "pdf", to: "md", why: "Markdown keeps headings and lists from a PDF, ready for notes apps, wikis and AI tools." },
  { from: "md", to: "pdf", why: "Turn notes or a README into a clean, printable document." },
  { from: "html", to: "pdf", why: "Save a web page or an HTML export as a PDF that keeps its formatting." },
  { from: "docx", to: "md", why: "Move a Word document into a wiki, a repository or a notes app." },
  { from: "pptx", to: "pdf", why: "Share slides with anyone, even without PowerPoint." },
  { from: "xlsx", to: "csv", why: "CSV is what databases, scripts and most import tools read." },
  { from: "csv", to: "xlsx", why: "Open CSV data in Excel with proper columns, numbers and dates." },
  { from: "csv", to: "json", why: "Feed spreadsheet data to an API or a web app, with numbers typed correctly." },
  { from: "json", to: "csv", why: "Look at API data in a spreadsheet; nested fields become their own columns." },
  { from: "xls", to: "xlsx", why: "Bring old Excel 97 to 2003 workbooks to the modern format." },
  { from: "xml", to: "json", why: "JSON is far easier to work with in JavaScript and most modern tools." },
];

export const label = (ext: string) => LABEL[ext] ?? ext.toUpperCase();
/** format names as people search for them: "JPG", not "JPEG" */
export const name = (ext: string) => ({ jpg: "JPG", docx: "Word", txt: "TXT", md: "Markdown", ico: "ICO" } as Record<string, string>)[ext] ?? label(ext);

export const pairSlug = (p: Pair) => `${p.from}-to-${p.to}`;
export const pairPath = (p: Pair) => `/convert/${pairSlug(p)}`;
export const findPair = (slug: string) => PAIRS.find((p) => pairSlug(p) === slug) ?? null;

export type Route = { kind: "home" } | { kind: "pdf" } | { kind: "pair"; pair: Pair } | { kind: "notfound" };

export function parseRoute(path: string): Route {
  const clean = path.replace(/\/+$/, "") || "/";
  if (clean === "/") return { kind: "home" };
  if (clean === "/pdf") return { kind: "pdf" };
  const m = /^\/convert\/([a-z0-9]+-to-[a-z0-9]+)$/.exec(clean);
  const pair = m ? findPair(m[1]!) : null;
  return pair ? { kind: "pair", pair } : { kind: "notfound" };
}

export function routePath(r: Route): string {
  return r.kind === "home" ? "/" : r.kind === "pdf" ? "/pdf" : r.kind === "pair" ? pairPath(r.pair) : "/404";
}

export interface Faq {
  q: string;
  a: string;
}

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
    a: "On-device conversions are limited only by your device's memory; long videos are streamed to disk as they're encoded. Files sent to the server can be up to 1 GB.",
  },
  {
    q: "Can I convert many files at once?",
    a: "Yes. Drop as many files or whole folders as you like, pick one format for all of them, and download the results one by one or together as a ZIP.",
  },
  {
    q: "Does it work offline?",
    a: "Once the page has loaded, on-device conversions keep working without a connection.",
  },
];

export const PDF_FAQ: Faq[] = [
  {
    q: "How do I merge PDFs?",
    a: "Drop two or more PDFs, drag pages into the order you want, and choose Save. Images dropped alongside become pages of their own.",
  },
  {
    q: "Are my PDFs uploaded?",
    a: "Merging, reordering, rotating, splitting, watermarks and page numbers run in your browser. Compressing and password protection use the server, and those files are deleted right after.",
  },
  {
    q: "Can I open a password-protected PDF?",
    a: "Yes. Enter the password when asked, and you can save a copy without it.",
  },
];

export function pairFaq(p: Pair): Faq[] {
  const local = runsLocally(p.from, p.to);
  const from = name(p.from);
  const to = name(p.to);
  return [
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

export interface PageMeta {
  title: string;
  description: string;
  path: string;
  h1: string;
  lede: string;
  faq: Faq[];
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
    case "pdf":
      return {
        title: "PDF tools: merge, split, reorder and compress PDFs | AllConverter",
        description:
          "Merge PDFs, reorder and rotate pages, split, add page numbers or a watermark, and turn images into a PDF. Runs in your browser, free and without sign-up.",
        path: "/pdf",
        h1: "PDF tools",
        lede: "Merge, reorder, split and stamp PDFs on your device. Drop images too; each becomes a page.",
        faq: PDF_FAQ,
      };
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
  ];
})();

export function jsonLd(r: Route): object[] {
  const m = metaFor(r);
  const url = SITE_URL + (m.path === "/" ? "/" : m.path);
  const graph: object[] = [];
  if (r.kind === "home") {
    graph.push({
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: SITE_NAME,
      url: SITE_URL + "/",
      description: m.description,
      applicationCategory: "UtilitiesApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires a modern browser with JavaScript",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      featureList: [
        "Converts images: JPG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP, ICO, SVG",
        "Converts video: MP4, MOV, MKV, WebM, AVI, GIF",
        "Converts audio: MP3, WAV, FLAC, AAC, M4A, Opus, OGG",
        "Converts documents: PDF, Word, ODT, RTF, Markdown, HTML, EPUB",
        "Converts spreadsheets and data: XLSX, XLS, ODS, CSV, TSV, JSON, XML",
        "Most conversions run on the device; files are never uploaded",
        "Merge, split, reorder, rotate, compress and password-protect PDFs",
        "Batch conversion with ZIP download",
      ],
      author: { "@type": "Person", name: "Emanuele Faraci", url: "https://emanuelefaraci.com" },
    });
  }
  if (m.faq.length) {
    graph.push({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: m.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    });
  }
  if (r.kind === "pair" || r.kind === "pdf") {
    graph.push({
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: SITE_NAME, item: SITE_URL + "/" },
        { "@type": "ListItem", position: 2, name: m.h1, item: url },
      ],
    });
  }
  if (r.kind === "pair") {
    const from = name(r.pair.from);
    const to = name(r.pair.to);
    graph.push({
      "@context": "https://schema.org",
      "@type": "HowTo",
      name: `How to convert ${from} to ${to}`,
      totalTime: "PT1M",
      step: [
        { "@type": "HowToStep", position: 1, name: "Add files", text: `Drop your ${from} files on the page or click to choose them.` },
        { "@type": "HowToStep", position: 2, name: "Convert", text: `${to} is preselected. Choose Convert.` },
        { "@type": "HowToStep", position: 3, name: "Save", text: "Save each file, or all of them as a ZIP." },
      ],
    });
  }
  return graph;
}

export const ALL_ROUTES: Route[] = [{ kind: "home" }, { kind: "pdf" }, ...PAIRS.map((pair) => ({ kind: "pair" as const, pair }))];
