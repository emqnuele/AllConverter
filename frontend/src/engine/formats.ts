export type Category = "image" | "video" | "audio" | "document" | "data" | "subtitle" | "font" | "archive" | "unknown";

export const CATEGORY_OF: Record<string, Category> = {};

const assign = (cat: Category, exts: string[]) => exts.forEach((e) => (CATEGORY_OF[e] = cat));
assign("image", ["jpg", "jpeg", "jfif", "png", "apng", "gif", "bmp", "tiff", "tif", "webp", "ico", "avif", "heic", "heif", "svg", "ppm", "pgm", "pbm", "pnm", "tga", "psd", "dds", "jp2", "qoi",
  // camera raw files, developed by LibRaw on the device
  "dng", "cr2", "cr3", "nef", "nrw", "arw", "srf", "sr2", "raf", "orf", "rw2", "pef", "srw", "x3f", "3fr", "iiq", "erf", "mrw", "kdc", "dcr", "rwl"]);
assign("video", ["mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "flv", "mpeg", "mpg", "3gp", "vob", "ogv", "mts", "m2ts", "ts", "asf", "f4v", "divx"]);
assign("audio", ["mp3", "wav", "ogg", "oga", "opus", "flac", "aac", "m4a", "wma", "aiff", "aif", "alac", "ac3", "amr", "caf", "mka", "weba"]);
assign("document", ["pdf", "docx", "doc", "odt", "rtf", "pptx", "ppt", "odp", "md", "markdown", "html", "htm", "txt", "epub", "mobi", "azw3", "azw", "fb2", "tex", "rst", "org", "ipynb"]);
assign("subtitle", ["srt", "vtt", "ass", "ssa", "sbv"]);
assign("font", ["ttf", "otf", "woff", "woff2"]);
assign("archive", ["zip", "rar", "7z", "tar", "tgz", "gz", "bz2", "tbz2", "xz", "txz", "cab", "iso", "cpio", "lzh", "lha", "ar"]);
assign("data", ["xlsx", "xls", "xlsm", "xlsb", "ods", "numbers", "csv", "tsv", "json", "xml", "yaml", "yml"]);

export const LABEL: Record<string, string> = {
  jpg: "JPEG", png: "PNG", webp: "WebP", avif: "AVIF", gif: "GIF", bmp: "BMP", tiff: "TIFF", ico: "Icon",
  pdf: "PDF", ppm: "PPM", heic: "HEIC", svg: "SVG", jp2: "JPEG 2000", tga: "TGA", qoi: "QOI", psd: "Photoshop",
  mp4: "MP4", mov: "MOV", mkv: "MKV", webm: "WebM", avi: "AVI",
  mp3: "MP3", wav: "WAV", ogg: "OGG", opus: "Opus", flac: "FLAC", aac: "AAC", m4a: "M4A", aiff: "AIFF",
  docx: "Word", pptx: "PowerPoint", odt: "ODT", rtf: "RTF", md: "Markdown", html: "HTML", txt: "Text", epub: "EPUB", tex: "LaTeX",
  xlsx: "Excel", ods: "ODS", csv: "CSV", tsv: "TSV", json: "JSON", xml: "XML", yaml: "YAML", odp: "ODP",
  mobi: "MOBI", azw3: "AZW3", azw: "AZW", fb2: "FB2",
  dng: "DNG", cr2: "CR2", cr3: "CR3", nef: "NEF", arw: "ARW", raf: "RAF", orf: "ORF", rw2: "RW2",
  srt: "SRT", vtt: "WebVTT", ass: "ASS", ssa: "SSA", sbv: "SBV",
  ttf: "TTF", otf: "OTF", woff: "WOFF", woff2: "WOFF2",
  zip: "ZIP", rar: "RAR", "7z": "7z", tar: "TAR", tgz: "TAR.GZ", gz: "GZip", iso: "ISO",
};

export const HINT: Record<string, string> = {
  jpg: "Universal photo", png: "Lossless, transparency", webp: "Small, web-ready", avif: "Smallest, modern",
  gif: "Animated / legacy", bmp: "Uncompressed", tiff: "Print & archive", ico: "Favicon", pdf: "Document",
  mp4: "Plays everywhere", mov: "Apple editing", mkv: "Flexible container", webm: "Open web video",
  mp3: "Universal audio", wav: "Uncompressed", flac: "Lossless", opus: "Best quality / size", aac: "Apple & mobile",
  m4a: "Apple audio", ogg: "Open audio",
  docx: "Editable Word", pptx: "PowerPoint slides", md: "Plain markup", html: "Web page", txt: "Plain text",
  xlsx: "Excel workbook", csv: "Spreadsheet data", json: "Structured data", xml: "Structured markup",
  svg: "Vector, scales to any size", epub: "Ebook, reflows", mobi: "Older Kindles", azw3: "Kindle", fb2: "FictionBook",
  srt: "Plays everywhere", vtt: "Web video", ass: "Styled subtitles",
  ttf: "Desktop font", otf: "Desktop font", woff: "Web font", woff2: "Smallest web font",
  zip: "Opens everywhere", "7z": "Smallest archive", tar: "Unix archive", tgz: "Compressed tar",
  heic: "iPhone photo", psd: "Layered, for Photoshop", jp2: "Archives & cinema", tga: "Games & textures", qoi: "Fast lossless", ppm: "Raw pixels",
  avi: "Older players", aiff: "Apple uncompressed", odt: "OpenDocument text",
  rtf: "Rich text", tex: "LaTeX source", odp: "OpenDocument slides", ods: "OpenDocument sheet",
  tsv: "Tab-separated data", yaml: "Config files",
};

// a compressed tarball is one format with a two part extension
const TARBALL = /\.tar\.(gz|bz2|xz)$/i;
const TARBALL_EXT: Record<string, string> = { gz: "tgz", bz2: "tbz2", xz: "txz" };

export function extOf(name: string): string {
  const tar = TARBALL.exec(name);
  if (tar) return TARBALL_EXT[tar[1]!.toLowerCase()]!;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function stemOf(name: string): string {
  const tar = TARBALL.exec(name);
  if (tar) return name.slice(0, tar.index);
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

export function canonical(ext: string): string {
  return ({ jpeg: "jpg", jfif: "jpg", tif: "tiff", htm: "html", markdown: "md", aif: "aiff", heif: "heic", yml: "yaml" } as Record<string, string>)[ext] ?? ext;
}

export function categoryOf(ext: string): Category {
  return CATEGORY_OF[ext] ?? "unknown";
}

const MIME: Record<string, string> = {
  jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", gif: "image/gif", bmp: "image/bmp",
  tiff: "image/tiff", ico: "image/x-icon", svg: "image/svg+xml", pdf: "application/pdf",
  mp4: "video/mp4", mov: "video/quicktime", mkv: "video/x-matroska", webm: "video/webm",
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", aac: "audio/aac", m4a: "audio/mp4",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  md: "text/markdown", html: "text/html", txt: "text/plain", csv: "text/csv", tsv: "text/tab-separated-values",
  json: "application/json", xml: "application/xml", zip: "application/zip",
  epub: "application/epub+zip", mobi: "application/x-mobipocket-ebook", azw3: "application/vnd.amazon.ebook", fb2: "application/x-fictionbook+xml",
  srt: "application/x-subrip", vtt: "text/vtt", ass: "text/x-ssa", ssa: "text/x-ssa", sbv: "text/plain",
  ttf: "font/ttf", otf: "font/otf", woff: "font/woff", woff2: "font/woff2",
  "7z": "application/x-7z-compressed", rar: "application/vnd.rar", tar: "application/x-tar", tgz: "application/gzip", gz: "application/gzip",
  heic: "image/heic", psd: "image/vnd.adobe.photoshop", jp2: "image/jp2", qoi: "image/qoi", tga: "image/x-tga", yaml: "application/yaml",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
};

export function mimeOf(ext: string): string {
  return MIME[ext] ?? "application/octet-stream";
}
