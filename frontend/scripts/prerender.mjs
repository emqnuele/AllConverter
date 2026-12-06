// writes one static html page per public route, plus sitemap, robots and llms.txt
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const ssr = join(root, "dist-ssr");
const mod = await import(pathToFileURL(join(ssr, "entry-server.js")).href);
const { ALL_ROUTES, routePath, parseRoute, render, headTags, SITE_URL, PAIRS, metaFor, name, pairPath, COMPRESS_PAGES, compressPath, compressTitle, PDF_PAGES, pdfToolPath, AI_PAGES, aiPath, IMAGE_PAGES, imagePath, VIDEO_PAGES, videoPath } = mod;

const template = await readFile(join(dist, "index.html"), "utf8");
if (!template.includes("<!--app-head-->") || !template.includes("<!--app-html-->")) throw new Error("index.html lost its placeholders");

// the latin face is needed for every page; preloading it saves a round trip behind the stylesheet
const font = (await readdir(join(dist, "assets"))).find((f) => /^outfit-latin-wght-normal-.*\.woff2$/.test(f));
if (!font) throw new Error("outfit latin font not found in the build");
const preload = `<link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin />`;

const page = (route, path) =>
  template.replace("<!--app-head-->", `${preload}\n    ${headTags(route)}`).replace("<!--app-html-->", render(path));

for (const route of ALL_ROUTES) {
  const path = routePath(route);
  const file = path === "/" ? join(dist, "index.html") : join(dist, path.slice(1), "index.html");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, page(route, path));
}
await writeFile(join(dist, "404.html"), page(parseRoute("/404"), "/404"));

const today = new Date().toISOString().slice(0, 10);
const urls = ALL_ROUTES.map((r) => routePath(r));
await writeFile(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${SITE_URL}${u}</loc><lastmod>${today}</lastmod></url>`)
    .join("\n")}\n</urlset>\n`,
);

await writeFile(join(dist, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);

const home = metaFor({ kind: "home" });
const pdf = metaFor({ kind: "pdf" });
const squeeze = metaFor({ kind: "compress", page: null });
const ai = metaFor({ kind: "ai", page: null });
const image = metaFor({ kind: "image", page: null });
const video = metaFor({ kind: "video", page: null });
const tools = metaFor({ kind: "tools" });
await writeFile(
  join(dist, "llms.txt"),
  `# AllConverter

> ${home.description}

AllConverter is a free web app that converts and compresses files. Most conversions run inside the browser with WebAssembly and the device's own media encoders, so files are never uploaded. Conversions the browser cannot do, such as Word to PDF or PDF to editable Word, run on the server and the files are deleted right after download. There is no account, no watermark and no file count limit.

- Images: JPG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP, ICO, SVG
- Video: MP4, MOV, MKV, WebM, AVI, and video to GIF or MP3
- Audio: MP3, WAV, FLAC, AAC, M4A, Opus, OGG
- Documents: PDF, Word (DOCX), ODT, RTF, Markdown, HTML, EPUB, PowerPoint to PDF
- Spreadsheets and data: XLSX, XLS, ODS, Numbers, CSV, TSV, JSON, XML
- Compression: images (JPG, PNG, WebP, GIF, HEIC), PDF, video, audio, Word and PowerPoint, by quality level or to an exact size such as 100 KB, all on the device
- AI tools, running in the browser: remove the background from photos (transparent, a solid colour or blurred) and remove background noise from audio and video recordings
- PDF tools: merge, split, organize, rotate, delete and extract pages, edit, sign, redact, fill forms, watermark, page numbers, crop, page size, pages per sheet, metadata, repair, flatten, extract images, compress, password protect and unlock, PDF to PowerPoint, PDF to Excel, scan to PDF with the camera, compare two versions, OCR, and summarize or translate with the AI model built into the browser
- Image editor, in the browser: resize, crop, rotate and flip, straighten, filters and colour adjustments, watermark, blur or pixelate faces and plates, remove EXIF and GPS data, for one photo or a whole batch
- Video and audio editor, in the browser: trim, crop, rotate, resize, brightness, contrast and saturation, mute, change volume, fade in and out, extract audio

## Pages

- [Converter](${SITE_URL}/): ${home.lede}
- [Compress files](${SITE_URL}/compress): ${squeeze.lede}
- [PDF tools](${SITE_URL}/pdf): ${pdf.lede}
- [AI tools](${SITE_URL}/ai): ${ai.lede}
- [Image editor](${SITE_URL}/image): ${image.lede}
- [Video and audio editor](${SITE_URL}/video): ${video.lede}
- [All tools](${SITE_URL}/tools): ${tools.lede}

## Conversions

${PAIRS.map((p) => `- [${name(p.from)} to ${name(p.to)}](${SITE_URL}${pairPath(p)}): ${p.why}`).join("\n")}

## Compression

${COMPRESS_PAGES.map((p) => `- [${compressTitle(p)}](${SITE_URL}${compressPath(p)}): ${p.why} ${p.how}`).join("\n")}

## PDF tools

${PDF_PAGES.map((t) => `- [${t.title}](${SITE_URL}${pdfToolPath(t)}): ${t.why} ${t.how}`).join("\n")}

## Image tools

${IMAGE_PAGES.map((p) => `- [${p.title}](${SITE_URL}${imagePath(p)}): ${p.why} ${p.how}`).join("\n")}

## Video and audio tools

${VIDEO_PAGES.map((p) => `- [${p.title}](${SITE_URL}${videoPath(p)}): ${p.why} ${p.how}`).join("\n")}

## AI tools

${AI_PAGES.map((p) => `- [${p.title}](${SITE_URL}${aiPath(p)}): ${p.why} ${p.how}`).join("\n")}
`,
);

await rm(ssr, { recursive: true, force: true });
console.log(`prerendered ${ALL_ROUTES.length + 1} pages`);
