// every public compression page; read by the app and by the prerenderer
import type { CompressSettings } from "../engine/types";

export type CompressGroup = "Images" | "PDF and documents" | "Video and audio";

export interface CompressPage {
  slug: string;
  /** how people name the thing they want smaller, as it reads mid-sentence */
  noun: string;
  group: CompressGroup;
  /** one plain sentence on why people shrink this */
  why: string;
  /** what actually happens to the file, for readers and answer engines alike */
  how: string;
  preset?: Partial<CompressSettings>;
  /** size pages lead with the number people search for */
  sizeLabel?: string;
}

const KB = 1024;
const MB = 1024 * 1024;

const HOW = {
  jpg: "JPGs are re-encoded with MozJPEG, the encoder most image optimizers are built on, using trellis quantization and progressive scans. Camera details and GPS location are dropped along the way.",
  png: "PNGs are reduced to a palette of up to 256 colours with error diffusion, the technique pngquant uses, then repacked by Oxipng. Transparency is kept, and photos keep smooth gradients.",
  webp: "WebP images are re-encoded with libwebp at its most thorough setting, which searches harder for a smaller file at the same quality.",
  gif: "Animated GIFs get one shared palette, and pixels that barely change between frames are stored once instead of in every frame, the same idea behind gifsicle's lossy mode.",
  image: "Each image is re-encoded with the best encoder for its format: MozJPEG for JPG, libwebp for WebP, a palette with error diffusion plus Oxipng for PNG. Metadata such as GPS location is removed. You can also switch to WebP or AVIF, which are usually far smaller.",
  size: "AllConverter searches for the highest quality that still fits under the size you pick, encoding the image several times. If no quality level fits, it scales the image down just enough, rather than turning it into a blur.",
  pdf: "Images inside the PDF are recompressed and scaled down to a resolution that still prints and zooms cleanly. Text, fonts, links and form fields are left untouched, so the text stays sharp and selectable.",
  video: "The video is re-encoded with your device's own hardware encoder, H.264 for MP4 and MOV, VP9 for WebM. With a target size, AllConverter works out the bitrate from the video's length and lowers the resolution only if the picture would otherwise fall apart.",
  audio: "Audio is re-encoded at a lower bitrate. WAV, FLAC and AIFF become MP3, which is about a tenth of the size and plays everywhere.",
  office: "Office files are zip archives, and almost all of their weight is pictures. The pictures inside are scaled down and recompressed; text, formatting and layout are not touched, because the document stores each picture's display size separately.",
};

const sizePage = (slug: string, noun: string, group: CompressGroup, target: number, label: string, why: string, how: string): CompressPage => ({
  slug,
  noun,
  group,
  why,
  how,
  preset: { mode: "size", target },
  sizeLabel: label,
});

export const COMPRESS_PAGES: CompressPage[] = [
  { slug: "image", noun: "images", group: "Images", why: "Smaller photos upload faster, fit within email and form limits, and make web pages load sooner.", how: HOW.image },
  { slug: "jpg", noun: "JPG", group: "Images", why: "Photos straight from a camera or phone are often several megabytes; most of that is detail no screen shows.", how: HOW.jpg },
  { slug: "png", noun: "PNG", group: "Images", why: "Screenshots and graphics saved as PNG are often five times larger than they need to be.", how: HOW.png },
  { slug: "webp", noun: "WebP", group: "Images", why: "Even WebP images can usually lose a third of their size before anyone could tell.", how: HOW.webp },
  { slug: "gif", noun: "GIF", group: "Images", why: "Animated GIFs get huge quickly, and chats and issue trackers cap how large they can be.", how: HOW.gif },
  sizePage("image-to-50kb", "an image", "Images", 50 * KB, "50 KB", "Application portals and government forms often cap photos and signatures at 50 KB.", HOW.size),
  sizePage("image-to-100kb", "an image", "Images", 100 * KB, "100 KB", "Many forms, job portals and profile pages refuse images over 100 KB.", HOW.size),
  sizePage("image-to-200kb", "an image", "Images", 200 * KB, "200 KB", "200 KB keeps a photo sharp on screen while staying under most upload limits.", HOW.size),
  sizePage("image-to-500kb", "an image", "Images", 500 * KB, "500 KB", "500 KB is plenty for a sharp full-screen photo, and fits most upload limits.", HOW.size),
  sizePage("image-to-1mb", "an image", "Images", MB, "1 MB", "Many websites and forms cap uploads at 1 MB, while phone photos are often three or four times that.", HOW.size),
  { slug: "pdf", noun: "PDF", group: "PDF and documents", why: "Scanned and image-heavy PDFs often run to tens of megabytes, too big to email or upload.", how: HOW.pdf },
  sizePage("pdf-to-1mb", "a PDF", "PDF and documents", MB, "1 MB", "Online applications and portals commonly limit PDF uploads to 1 MB.", HOW.pdf),
  sizePage("pdf-to-500kb", "a PDF", "PDF and documents", 500 * KB, "500 KB", "Some forms only accept PDFs under 500 KB.", HOW.pdf),
  sizePage("pdf-to-200kb", "a PDF", "PDF and documents", 200 * KB, "200 KB", "Government and exam portals sometimes require documents under 200 KB.", HOW.pdf),
  { slug: "word", noun: "Word documents", group: "PDF and documents", why: "A few pasted photos can turn a Word document into a file too large to email.", how: HOW.office },
  { slug: "powerpoint", noun: "PowerPoint files", group: "PDF and documents", why: "Slide decks full of photos easily grow past email attachment limits.", how: HOW.office },
  { slug: "video", noun: "videos", group: "Video and audio", why: "Phone videos take about 100 MB a minute, far beyond what email and most chats accept.", how: HOW.video },
  { slug: "mp4", noun: "MP4", group: "Video and audio", why: "Most MP4s from phones and screen recorders use far more bitrate than the picture needs.", how: HOW.video },
  { slug: "mov", noun: "MOV", group: "Video and audio", why: "iPhone and Mac videos are recorded at a very high bitrate, which makes them huge to share.", how: HOW.video },
  sizePage("video-for-discord", "a video for Discord", "Video and audio", 10 * MB, "10 MB", "Discord limits uploads to 10 MB without Nitro.", HOW.video),
  sizePage("video-for-email", "a video for email", "Video and audio", 20 * MB, "20 MB", "Gmail and Outlook attachments stop at 20 to 25 MB, so a video has to fit under that.", HOW.video),
  { slug: "audio", noun: "audio", group: "Video and audio", why: "Recordings and lossless audio take up a lot of space and are slow to send.", how: HOW.audio },
  { slug: "mp3", noun: "MP3", group: "Video and audio", why: "Podcasts and voice recordings rarely need the bitrate they were exported at.", how: HOW.audio },
  { slug: "wav", noun: "WAV", group: "Video and audio", why: "A minute of WAV takes about 10 MB; the same minute as MP3 takes about one.", how: HOW.audio },
];

export const compressPath = (p: CompressPage | null) => (p ? `/compress/${p.slug}` : "/compress");
export const findCompressPage = (slug: string) => COMPRESS_PAGES.find((p) => p.slug === slug) ?? null;

export function compressHeading(p: CompressPage): string {
  if (p.sizeLabel) return p.slug.startsWith("video-for") ? `Compress ${p.noun}` : `Compress ${p.noun} to ${p.sizeLabel}`;
  return `Compress ${p.noun}`;
}

/** Display name for titles: "Compress JPG", "Compress images". */
export const compressTitle = (p: CompressPage) => compressHeading(p).replace(/^Compress an? /, "Compress ");

export function relatedCompress(p: CompressPage, limit = 8): CompressPage[] {
  const same = COMPRESS_PAGES.filter((x) => x !== p && x.group === p.group);
  const other = COMPRESS_PAGES.filter((x) => x.group !== p.group && !x.sizeLabel);
  return [...same, ...other].slice(0, limit);
}

export const COMPRESS_GROUPS: { title: CompressGroup; pages: CompressPage[] }[] = (["Images", "PDF and documents", "Video and audio"] as const).map((title) => ({
  title,
  pages: COMPRESS_PAGES.filter((p) => p.group === title),
}));
