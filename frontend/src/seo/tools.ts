// every tool across the site as one list, for the tools page, the home grid and the command palette
import { AI_PAGES, aiPath } from "./ai";
import { COMPRESS_PAGES, compressPath, compressTitle } from "./compress";
import { IMAGE_PAGES, imagePath } from "./image";
import { PDF_TOOLS, pdfToolPath } from "./pdf";
import { VIDEO_PAGES, videoPath } from "./video";
import { MOCKUP_PAGES, mockupPath } from "./mockup";
import { PAIRS, name, pairPath, registerDirectory } from "./catalog";
import { utilityPage } from "./utility";

export type ToolCat = "pdf" | "image" | "video" | "mockup" | "ai" | "compress" | "convert";

export const CATS: { id: ToolCat; label: string; href: string; blurb: string }[] = [
  { id: "pdf", label: "PDF", href: "/pdf", blurb: "Merge, sign, edit and compress PDFs" },
  { id: "image", label: "Image", href: "/image", blurb: "Resize, crop, retouch and clean photos" },
  { id: "video", label: "Video and audio", href: "/video", blurb: "Cut, zoom, caption and fix the sound" },
  { id: "mockup", label: "Mockup", href: "/mockup", blurb: "Screenshots on 3D devices, as images or videos" },
  { id: "ai", label: "AI", href: "/ai", blurb: "Cut out backgrounds, clean up noise" },
  { id: "compress", label: "Compress", href: "/compress", blurb: "Make any file smaller" },
  { id: "convert", label: "Convert", href: "/", blurb: "Turn one format into another" },
];

export interface ToolEntry {
  key: string;
  href: string;
  title: string;
  desc: string;
  cat: ToolCat;
  /** a pdf tool id, an image or video tool id, or a kind of file, for picking the icon */
  icon: string;
  server?: boolean;
  /** extra words people type for it */
  words?: string;
}

export const TOOLS: ToolEntry[] = [
  ...PDF_TOOLS.map((t) => ({
    key: `pdf-${t.id}`,
    href: pdfToolPath(t),
    title: t.title,
    desc: t.why,
    cat: "pdf" as const,
    icon: `pdf:${t.id}`,
    server: t.server,
    words: `${t.verb} pdf`,
  })),
  ...IMAGE_PAGES.map((p) => ({
    key: `image-${p.slug}`,
    href: imagePath(p),
    title: p.title,
    desc: p.why,
    cat: "image" as const,
    icon: `image:${p.tool}`,
    words: `${p.short} photo picture jpg png`,
  })),
  ...VIDEO_PAGES.map((p) => ({
    key: `video-${p.slug}`,
    href: videoPath(p),
    title: p.title,
    desc: p.why,
    cat: "video" as const,
    icon: `video:${p.tool}`,
    words: `${p.short} ${p.accepts} mp4 mp3`,
  })),
  {
    key: "mockup-generator",
    href: "/mockup",
    title: "Mockup generator",
    desc: "Put screenshots and screen recordings into 3D iPhone, iPad and MacBook models on studio backgrounds, then save an image or a video.",
    cat: "mockup" as const,
    icon: "mockup:generator",
    words: "mockup device frame iphone macbook ipad screenshot app store shots",
  },
  ...MOCKUP_PAGES.map((p) => ({
    key: `mockup-${p.slug}`,
    href: mockupPath(p),
    title: p.title,
    desc: p.why,
    cat: "mockup" as const,
    icon: `mockup:${p.slug}`,
    words: `${p.short} mockup device frame screenshot`,
  })),
  ...AI_PAGES.map((p) => ({
    key: `ai-${p.slug}`,
    href: aiPath(p),
    title: p.title,
    desc: p.why,
    cat: "ai" as const,
    icon: p.accepts === "image" ? "ai:image" : "ai:audio",
    words: `${p.short} ai`,
  })),
  ...COMPRESS_PAGES.filter((p) => !p.preset).map((p) => ({
    key: `compress-${p.slug}`,
    href: compressPath(p),
    title: compressTitle(p),
    desc: p.why,
    cat: "compress" as const,
    icon: `compress:${p.group}`,
    words: `${p.noun} smaller reduce size shrink`,
  })),
  {
    key: "utility-subtitles",
    href: "/subtitles",
    title: "Subtitle editor",
    desc: utilityPage("subtitles").lede,
    cat: "convert" as const,
    icon: "convert:srt",
    words: "subtitles captions srt vtt ass sync shift translate generate whisper",
  },
  {
    key: "utility-archive",
    href: "/archive",
    title: "Open and create archives",
    desc: utilityPage("archive").lede,
    cat: "convert" as const,
    icon: "convert:zip",
    words: "zip rar 7z tar extract unzip unrar open archive password",
  },
  {
    key: "utility-recipes",
    href: "/recipes",
    title: "Batch recipes",
    desc: utilityPage("recipes").lede,
    cat: "image" as const,
    icon: "image:resize",
    words: "batch pipeline recipe automate many images bulk resize convert",
  },
  {
    key: "utility-qr",
    href: "/qr-code-generator",
    title: "QR code generator",
    desc: utilityPage("qr").lede,
    cat: "image" as const,
    icon: "make:qr",
    words: "qr code barcode wifi link vcard contact generator scan",
  },
  {
    key: "utility-favicon",
    href: "/favicon-generator",
    title: "Favicon generator",
    desc: utilityPage("favicon").lede,
    cat: "image" as const,
    icon: "make:favicon",
    words: "favicon ico apple touch icon manifest website icon pwa",
  },
  {
    key: "utility-gif",
    href: "/gif-maker",
    title: "GIF maker",
    desc: utilityPage("gif").lede,
    cat: "image" as const,
    icon: "make:gif",
    words: "gif animated animation frames slideshow pictures to gif",
  },
  {
    key: "utility-collage",
    href: "/collage-maker",
    title: "Collage maker",
    desc: utilityPage("collage").lede,
    cat: "image" as const,
    icon: "make:collage",
    words: "collage grid photo layout instagram story combine pictures",
  },
  ...PAIRS.map((p) => ({
    key: `convert-${p.from}-${p.to}`,
    href: pairPath(p),
    title: `${name(p.from)} to ${name(p.to)}`,
    desc: p.why,
    cat: "convert" as const,
    icon: `convert:${p.from}`,
    words: `${p.from} ${p.to} convert`,
  })),
];

registerDirectory(TOOLS);

/** a short pick for the home page, the tools people come for most */
export const POPULAR_KEYS = [
  "pdf-merge",
  "pdf-compress",
  "pdf-edit",
  "pdf-sign",
  "image-resize",
  "image-remove-exif",
  "video-trim-video",
  "ai-remove-background",
  "pdf-pptx",
  "pdf-scan",
  "convert-heic-jpg",
  "image-photo-editor",
  "mockup-generator",
];

/** The few tools a family is best known for, popular ones first. */
export function picksFor(cat: ToolCat, n = 4): ToolEntry[] {
  const own = TOOLS.filter((t) => t.cat === cat);
  const popular = POPULAR_KEYS.map((k) => own.find((t) => t.key === k)).filter(Boolean) as ToolEntry[];
  return [...new Set([...popular, ...own])].slice(0, n);
}

const lowered = new WeakMap<ToolEntry, { title: string; hay: string }>();
// the lowercased text is built once per tool, not on every keystroke
function indexOf(t: ToolEntry) {
  let x = lowered.get(t);
  if (!x) {
    const title = t.title.toLowerCase();
    x = { title, hay: `${title} ${t.desc.toLowerCase()} ${t.words ?? ""} ${t.cat}` };
    lowered.set(t, x);
  }
  return x;
}

/** Matches every word of the query against the title, description and extra words, best title hits first. */
export function searchTools(query: string, list: ToolEntry[] = TOOLS): ToolEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return list;
  const starts = words.map((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  const scored: { t: ToolEntry; score: number }[] = [];
  for (const t of list) {
    const { title, hay } = indexOf(t);
    if (!words.every((w) => hay.includes(w))) continue;
    let score = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i]!;
      if (title.startsWith(w)) score += 6;
      else if (starts[i]!.test(title)) score += 4;
      else if (title.includes(w)) score += 2;
    }
    if (t.cat !== "convert") score += 1;
    scored.push({ t, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.t);
}
