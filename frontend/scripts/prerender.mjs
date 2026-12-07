// writes one static html page and one markdown copy per public route, plus sitemap, robots, llms.txt and a tool catalogue
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import TurndownService from "turndown";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const ssr = join(root, "dist-ssr");
const mod = await import(pathToFileURL(join(ssr, "entry-server.js")).href);
const { CHANGELOG, ALL_ROUTES, routePath, parseRoute, render, headTags, SITE_URL, markdownPath, PAIRS, metaFor, name, pairPath, COMPRESS_PAGES, compressPath, compressTitle, PDF_PAGES, pdfToolPath, AI_PAGES, aiPath, IMAGE_PAGES, imagePath, VIDEO_PAGES, videoPath, MOCKUP_PAGES, mockupPath } = mod;

const template = await readFile(join(dist, "index.html"), "utf8");
if (!template.includes("<!--app-head-->") || !template.includes("<!--app-html-->")) throw new Error("index.html lost its placeholders");

// the latin face is needed for every page; preloading it saves a round trip behind the stylesheet
const font = (await readdir(join(dist, "assets"))).find((f) => /^outfit-latin-wght-normal-.*\.woff2$/.test(f));
if (!font) throw new Error("outfit latin font not found in the build");
const preload = `<link rel="preload" href="/assets/${font}" as="font" type="font/woff2" crossorigin />`;

const page = (route, path, body) =>
  template.replace("<!--app-head-->", `${preload}\n    ${headTags(route)}`).replace("<!--app-html-->", body);

// the page's own words as markdown, without the controls that only make sense in a browser
const turndown = new TurndownService({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*" });
turndown.remove(["button", "svg", "script", "style", "form", "input", "select", "textarea", "noscript", "template", "dialog"]);
// the front matter already carries the url, so the trail would only push the title down
turndown.remove((node) => node.nodeName === "NAV" && node.getAttribute("aria-label") === "Breadcrumb");
// pickers made of buttons leave only their labels and bullets behind, so a page marks them as controls
turndown.remove((node) => node.nodeType === 1 && node.hasAttribute("data-controls"));
turndown.addRule("question", { filter: "summary", replacement: (content) => `\n\n### ${content.trim()}\n\n` });
turndown.addRule("absolute links", {
  filter: (node) => node.nodeName === "A" && node.getAttribute("href"),
  replacement: (content, node) => {
    const href = node.getAttribute("href");
    const text = content.trim();
    return text ? `[${text}](${href.startsWith("/") ? SITE_URL + href : href})` : "";
  },
});

const yaml = (s) => JSON.stringify(s);
function markdown(route, body) {
  const m = metaFor(route);
  const main = body.match(/<main\b[^>]*>([\s\S]*)<\/main>/)?.[1] ?? body;
  const text = turndown
    .turndown(main)
    .replace(/^(\s*)-\s{2,}/gm, "$1- ")
    .replace(/^(\s*\d+\.)\s{2,}/gm, "$1 ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return `---\ntitle: ${yaml(m.title)}\ndescription: ${yaml(m.description)}\nurl: ${SITE_URL}${m.path === "/" ? "/" : m.path}\n---\n\n${text}\n`;
}

const docs = [];
for (const route of ALL_ROUTES) {
  const path = routePath(route);
  const file = path === "/" ? join(dist, "index.html") : join(dist, path.slice(1), "index.html");
  const body = render(path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, page(route, path, body));
  const md = markdown(route, body);
  await writeFile(join(dist, markdownPath(path).slice(1)), md);
  docs.push({ route, path, md });
}
await writeFile(join(dist, "404.html"), page(parseRoute("/404"), "/404", render("/404")));

// no lastmod: the build date would claim every page changed on every deploy, and google stops trusting it
const urls = ALL_ROUTES.map((r) => routePath(r));
await writeFile(
  join(dist, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls
    .map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`)
    .join("\n")}\n</urlset>\n`,
);

await writeFile(join(dist, "robots.txt"), `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);

const home = metaFor({ kind: "home" });
const pdf = metaFor({ kind: "pdf" });
const squeeze = metaFor({ kind: "compress", page: null });
const ai = metaFor({ kind: "ai", page: null });
const image = metaFor({ kind: "image", page: null });
const video = metaFor({ kind: "video", page: null });
const mockup = metaFor({ kind: "mockup", page: null });
const tools = metaFor({ kind: "tools" });
const credits = metaFor({ kind: "credits" });
const changelog = metaFor({ kind: "changelog" });
await writeFile(
  join(dist, "llms.txt"),
  `# AllConverter

> ${home.description}

AllConverter is a free web app that converts and compresses files. Most conversions run inside the browser with WebAssembly and the device's own media encoders, so files are never uploaded. Conversions the browser cannot do, such as Word to PDF or PDF to editable Word, run on the server and the files are deleted right after download. There is no account, no watermark and no file count limit.

- Images: JPG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP, ICO, SVG, PSD, JPEG 2000, TGA, QOI, and GIF to MP4 or WebM
- Video: MP4, MOV, MKV, WebM, AVI, and video to GIF or MP3
- Audio: MP3, WAV, FLAC, AAC, M4A, Opus, OGG
- Documents: PDF, Word (DOCX), ODT, RTF, Markdown, HTML, EPUB, PowerPoint to PDF
- Spreadsheets and data: XLSX, XLS, ODS, Numbers, CSV, TSV, JSON, XML, YAML
- Subtitles: SRT and WebVTT, either way or as plain text
- Compression: images (JPG, PNG, WebP, GIF, HEIC), PDF, video, audio, Word and PowerPoint, by quality level or to an exact size such as 100 KB, all on the device
- AI tools, running in the browser: remove the background from photos (transparent, a solid colour or blurred) and remove background noise from audio and video recordings
- PDF tools: merge, split, organize, rotate, delete and extract pages, edit, sign, redact, fill forms, watermark, page numbers, crop, page size, pages per sheet, metadata, repair, flatten, extract images, compress, password protect and unlock, PDF to PowerPoint, PDF to Excel, scan to PDF with the camera, compare two versions, OCR, summarize with the AI model built into the browser, and translate into a new PDF that keeps the layout, pictures and colours of the original, on the device
- Image editor, in the browser: resize, crop, rotate and flip, straighten, filters and colour adjustments, borders with generated patterns, watermark, blur or pixelate faces and plates, remove EXIF and GPS data, for one photo or a whole batch
- Mockup generator, in the browser: screenshots and screen recordings on 3D iPhone, iPad, MacBook, monitor and Apple Watch models or in browser frames, App Store and social media sizes, saved as images or MP4, WebM and GIF videos
- Video and audio editor, in the browser: trim, crop, rotate, resize, brightness, contrast and saturation, the video as a card on an animated or gradient background, mute, change volume, fade in and out, extract audio

## Pages

- [Converter](${SITE_URL}/index.md): ${home.lede}
- [Compress files](${SITE_URL}/compress.md): ${squeeze.lede}
- [PDF tools](${SITE_URL}/pdf.md): ${pdf.lede}
- [AI tools](${SITE_URL}/ai.md): ${ai.lede}
- [Image editor](${SITE_URL}/image.md): ${image.lede}
- [Video and audio editor](${SITE_URL}/video.md): ${video.lede}
- [Mockup generator](${SITE_URL}/mockup.md): ${mockup.lede}
- [All tools](${SITE_URL}/tools.md): ${tools.lede}
- [Credits](${SITE_URL}/credits.md): ${credits.lede}
- [What's new](${SITE_URL}/changelog.md): ${changelog.lede}

## Conversions

${PAIRS.map((p) => `- [${name(p.from)} to ${name(p.to)}](${SITE_URL}${markdownPath(pairPath(p))}): ${p.why}`).join("\n")}

## Compression

${COMPRESS_PAGES.map((p) => `- [${compressTitle(p)}](${SITE_URL}${markdownPath(compressPath(p))}): ${p.why} ${p.how}`).join("\n")}

## PDF tools

${PDF_PAGES.map((t) => `- [${t.title}](${SITE_URL}${markdownPath(pdfToolPath(t))}): ${t.why} ${t.how}`).join("\n")}

## Image tools

${IMAGE_PAGES.map((p) => `- [${p.title}](${SITE_URL}${markdownPath(imagePath(p))}): ${p.why} ${p.how}`).join("\n")}

## Video and audio tools

${VIDEO_PAGES.map((p) => `- [${p.title}](${SITE_URL}${markdownPath(videoPath(p))}): ${p.why} ${p.how}`).join("\n")}

## Mockups

${MOCKUP_PAGES.map((p) => `- [${p.title}](${SITE_URL}${markdownPath(mockupPath(p))}): ${p.why} ${p.how}`).join("\n")}

## AI tools

${AI_PAGES.map((p) => `- [${p.title}](${SITE_URL}${markdownPath(aiPath(p))}): ${p.why} ${p.how}`).join("\n")}

## Optional

- [Every page in one file](${SITE_URL}/llms-full.txt): the markdown of all ${docs.length} pages, one after the other
- [Privacy policy](${SITE_URL}/privacy.md): how files and data are handled, and your rights under the GDPR
- [Terms of use](${SITE_URL}/terms.md): the rules for using the site
- [Tool catalogue](${SITE_URL}/tools.json): every tool as JSON, with its page, its markdown copy, its category and what it does
- Any page is also served as markdown at its address with \`.md\` added, or when a request sends \`Accept: text/markdown\`
`,
);

await writeFile(join(dist, "llms-full.txt"), `# AllConverter, every page\n\n> ${home.description}\n\n${docs
  .map((d) =>
    d.md
      .replace(/^---\n[\s\S]*?\n---\n\n/, `<!-- ${SITE_URL}${d.path === "/" ? "/" : d.path} -->\n\n`)
      // the site-wide directory repeats on every page; once, in the tools page, is enough here
      .replace(d.route.kind === "tools" ? /$^/ : /\n## More tools\n[\s\S]*?(?=\n## |$)/, ""),
  )
  .join("\n---\n\n")}`);

const CATEGORY = { home: "Converter", pair: "Conversion", compress: "Compression", pdf: "PDF", ai: "AI", image: "Image editing", video: "Video and audio editing", mockup: "Mockups", tools: "Directory", credits: "Credits", changelog: "Changelog", legal: "Legal" };
await writeFile(
  join(dist, "tools.json"),
  JSON.stringify(
    {
      name: "AllConverter",
      url: SITE_URL + "/",
      description: home.description,
      generated: new Date().toISOString().slice(0, 10),
      tools: docs
        .filter((d) => d.route.kind !== "tools" && d.route.kind !== "credits" && d.route.kind !== "changelog" && d.route.kind !== "legal")
        .map((d) => {
          const m = metaFor(d.route);
          return { name: m.h1, title: m.title, category: CATEGORY[d.route.kind], description: m.description, url: SITE_URL + (d.path === "/" ? "/" : d.path), markdown: SITE_URL + markdownPath(d.path), how: m.how ?? null };
        }),
    },
    null,
    2,
  ) + "\n",
);

// an atom feed, so people and readers can follow new tools without visiting
const xml = (v) => String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
await writeFile(
  join(dist, "changelog.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>AllConverter: what's new</title>
  <id>${SITE_URL}/changelog</id>
  <link href="${SITE_URL}/changelog"/>
  <link rel="self" href="${SITE_URL}/changelog.xml"/>
  <updated>${CHANGELOG[0].date}T00:00:00Z</updated>
  <author><name>Emanuele Faraci</name></author>
${CHANGELOG.map(
  (r) => `  <entry>
    <title>${xml(r.title)}</title>
    <id>${SITE_URL}/changelog#${r.date}</id>
    <link href="${SITE_URL}/changelog"/>
    <updated>${r.date}T00:00:00Z</updated>
    <content type="html">${xml(`<ul>${r.items.map((i) => `<li>${xml(i)}</li>`).join("")}</ul>`)}</content>
  </entry>`,
).join("\n")}
</feed>
`,
);

await rm(ssr, { recursive: true, force: true });
console.log(`prerendered ${ALL_ROUTES.length + 1} pages`);
