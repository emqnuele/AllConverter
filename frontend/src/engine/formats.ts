export type Category = "image" | "video" | "audio" | "document" | "data" | "unknown";

export const CATEGORY_OF: Record<string, Category> = {};

const assign = (cat: Category, exts: string[]) => exts.forEach((e) => (CATEGORY_OF[e] = cat));
assign("image", ["jpg", "jpeg", "jfif", "png", "apng", "gif", "bmp", "tiff", "tif", "webp", "ico", "avif", "heic", "heif", "svg", "ppm", "pgm", "pbm", "pnm", "tga", "psd", "dds", "jp2", "qoi"]);
assign("video", ["mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "flv", "mpeg", "mpg", "3gp", "vob", "ogv", "mts", "m2ts", "ts", "asf", "f4v", "divx"]);
assign("audio", ["mp3", "wav", "ogg", "oga", "opus", "flac", "aac", "m4a", "wma", "aiff", "aif", "alac", "ac3", "amr", "caf", "mka", "weba"]);
assign("document", ["pdf", "docx", "doc", "odt", "rtf", "pptx", "ppt", "odp", "md", "markdown", "html", "htm", "txt", "epub", "tex", "rst", "org", "ipynb"]);
assign("data", ["xlsx", "xls", "xlsm", "xlsb", "ods", "numbers", "csv", "tsv", "json", "xml"]);

export const LABEL: Record<string, string> = {
  jpg: "JPEG", png: "PNG", webp: "WebP", avif: "AVIF", gif: "GIF", bmp: "BMP", tiff: "TIFF", ico: "Icon",
  pdf: "PDF", ppm: "PPM", heic: "HEIC", svg: "SVG",
  mp4: "MP4", mov: "MOV", mkv: "MKV", webm: "WebM", avi: "AVI",
  mp3: "MP3", wav: "WAV", ogg: "OGG", opus: "Opus", flac: "FLAC", aac: "AAC", m4a: "M4A", aiff: "AIFF",
  docx: "Word", pptx: "PowerPoint", odt: "ODT", rtf: "RTF", md: "Markdown", html: "HTML", txt: "Text", epub: "EPUB", tex: "LaTeX",
  xlsx: "Excel", ods: "ODS", csv: "CSV", tsv: "TSV", json: "JSON", xml: "XML",
};

export const HINT: Record<string, string> = {
  jpg: "Universal photo", png: "Lossless, transparency", webp: "Small, web-ready", avif: "Smallest, modern",
  gif: "Animated / legacy", bmp: "Uncompressed", tiff: "Print & archive", ico: "Favicon", pdf: "Document",
  mp4: "Plays everywhere", mov: "Apple editing", mkv: "Flexible container", webm: "Open web video",
  mp3: "Universal audio", wav: "Uncompressed", flac: "Lossless", opus: "Best quality / size", aac: "Apple & mobile",
  m4a: "Apple audio", ogg: "Open audio",
  docx: "Editable Word", pptx: "PowerPoint slides", md: "Plain markup", html: "Web page", txt: "Plain text",
  xlsx: "Excel workbook", csv: "Spreadsheet data", json: "Structured data", xml: "Structured markup",
};

export function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

export function canonical(ext: string): string {
  return ({ jpeg: "jpg", jfif: "jpg", tif: "tiff", htm: "html", markdown: "md", aif: "aiff", heif: "heic" } as Record<string, string>)[ext] ?? ext;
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
};

export function mimeOf(ext: string): string {
  return MIME[ext] ?? "application/octet-stream";
}
