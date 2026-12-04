# AllConverter

**A file converter that runs in your browser.** Images, video, audio, PDF, Word and spreadsheets: most conversions happen on your own device and the file is never uploaded. The few that browsers can't do, like Word to PDF, go to a small FastAPI server that deletes the file as soon as you download the result.

[allconverter.emqnuele.dev](https://allconverter.emqnuele.dev)

This is a small project I made a long time ago, and later rebuilt from scratch with [Claude Code](https://claude.ai/code) to see how far it could take a realistic project.

*— ema*

## What it does

- **Images.** JPG, PNG, WebP, AVIF, HEIC, GIF, TIFF, BMP, ICO, SVG, with resizing and quality control. Encoded on the device with the same codecs image tools use (MozJPEG, libwebp, libavif, OxiPNG) compiled to WebAssembly.
- **Video and audio.** MP4, MOV, MKV, WebM, GIF, MP3, M4A, AAC, Opus, OGG, FLAC, WAV. Uses the device's hardware encoders through WebCodecs. Changing the container without re-encoding takes seconds, even for long videos, and large outputs stream to disk instead of memory.
- **Documents.** PDF to text, Markdown, HTML, images or editable Word. Word, ODT, RTF, PowerPoint, Markdown and HTML to PDF. PDF compression, OCR, password protection and unlocking.
- **Spreadsheets and data.** XLSX, XLS, ODS, Numbers, CSV with any delimiter, TSV, JSON with nested fields flattened, XML.
- **PDF tools.** Merge files, reorder pages by dragging, rotate, split, add page numbers or a watermark, turn images into pages.
- **Batches.** Drop hundreds of files or whole folders, pick one format for all, download everything as one ZIP. Previews are made only for the rows on screen, and the ZIP is streamed to disk so a batch of large videos never has to fit in memory.
- **Privacy switch.** Turn the server off in settings and no file ever leaves the device.
- **Installs as an app.** Once installed it opens files from the operating system ("Open with AllConverter"), and works offline for every engine it has already loaded.

## How it works

```
browser ─┬─ image worker pool    jSquash (wasm), heic-to, utif2
         ├─ media worker pool    mediabunny (WebCodecs), wasm mp3 and flac encoders, OPFS for large files
         ├─ office worker pool   SheetJS, mammoth, marked
         ├─ pdf worker pool      pdf-lib            ─ pdf.js on the main thread for rendering
         └─ server (only when needed)
               POST /api/jobs ─ raw streamed upload ─ process pool ─ SSE progress ─ GET result ─ deleted
                               ffmpeg, LibreOffice, pandoc, PyMuPDF, pdf2docx, WeasyPrint, tesseract
```

Every conversion picks the local engine first. If the browser lacks a codec for a particular file, the same job is retried on the server automatically, unless the server is switched off.

Outputs too large for memory are written to the origin private file system. Each tab writes into its own folder and holds a Web Lock on it, so opening a second tab never deletes the first one's results; folders of closed tabs are removed on the next visit.

The server keeps no database: each job is a folder with an atomically written `state.json`, removed two hours after its last change at the latest. Conversions run in a process pool so a crashing converter never takes the API down. LibreOffice gets a fresh profile per call and only sees files whose content matches their extension.

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Motion, Zustand, Comlink |
| On-device engines | mediabunny, jSquash, pdf.js, pdf-lib, SheetJS, mammoth, fflate |
| API | FastAPI, Uvicorn, Pydantic |
| Server engines | FFmpeg, LibreOffice, Pandoc, PyMuPDF, pymupdf4llm, pdf2docx, WeasyPrint, Pillow, Tesseract |

The build writes Brotli and gzip copies of every asset next to the original, and the server picks one by `Accept-Encoding`, so nothing is compressed at request time. Hashed assets are cached for a year.

Every public page (the converter, the PDF tools and one page per popular conversion such as `/convert/heic-to-jpg`) is prerendered at build time with its own title, description, structured data and FAQ, then hydrated. The build also writes `sitemap.xml`, `robots.txt` and `llms.txt`.

## Development

Requires [uv](https://docs.astral.sh/uv/) and Node.js 24. Optional: `ffmpeg`, `libreoffice`, `pandoc` and `tesseract` on your `PATH` for the server-side formats; without ffmpeg a static build is downloaded on first use.

```bash
uv sync
npm --prefix frontend install
```

Run the API and the frontend in two terminals:

```bash
uv run uvicorn main:app --reload
```

```bash
npm --prefix frontend run dev
```

Open http://localhost:5173. The dev server proxies `/api` to the API on port 8000.

Tests and type checks:

```bash
uv run pytest
```

```bash
npm --prefix frontend run typecheck
```

## Production

The `Dockerfile` builds the frontend, installs every server engine and serves both from one container on port 8000.

```bash
docker build -t allconverter .
```

```bash
docker run --rm -p 8000:8000 allconverter
```

### Dokploy

1. Create an **Application**, connect this repository and choose the **Dockerfile** build type.
2. Under **Domains**, add your domain with container port `8000` and HTTPS on.
3. Under **Environment**, set `TRUST_PROXY_HEADERS=true` so rate limits apply per visitor behind Traefik. If Cloudflare proxies the domain too, also set `TRUSTED_PROXY_HOPS=2`.
4. Deploy. The container reports its health on `/health`.

Jobs live in `/app/jobs` and are temporary, so no volume is needed. To add OCR languages, set the build argument `OCR_LANGS`, for example `eng ita deu`.

If you deploy on another domain, change `SITE_URL` in `frontend/src/seo/catalog.ts` so canonical links and the sitemap point to it.

## Configuration

All settings are environment variables; see [`.env.example`](.env.example) for the full list with defaults.

| Variable | Default | Purpose |
|---|---|---|
| `TRUST_PROXY_HEADERS` | `false` | Read the visitor's IP from `X-Forwarded-For` |
| `TRUSTED_PROXY_HOPS` | `1` | Reverse proxies that append to `X-Forwarded-For` |
| `MAX_FILE_SIZE` | `1073741824` | Largest upload, in bytes |
| `MAX_WORKERS` | `0` | Conversion processes, `0` for one per CPU core |
| `RATE_LIMIT_JOBS` | `120/minute` | Jobs a visitor may submit |
| `JOB_TTL_HOURS` | `2` | When leftover jobs are deleted |
| `CORS_ORIGINS` | empty | Other origins allowed to call the API |

## Project layout

```
main.py                    app factory, security headers, static serving
app/
  converters/              one module per family, plus a registry of routes
  jobs/                    job store, option validation, process pool runner
  routes/jobs.py           the HTTP API
frontend/
  src/engine/              routing between engines, worker pools, server client
  src/components/          converter, PDF tools, shared UI
  src/seo/                 page catalog shared by the app and the prerenderer
  scripts/prerender.mjs    writes one static page per route after the build
  scripts/compress.mjs     writes brotli and gzip copies of every asset
scripts/brand_assets.py    renders the icons and the social preview image
tests/                     API, converter and static serving tests
.github/workflows/ci.yml   tests, type checks, build and docker image on every push
```

## License

[MIT](LICENSE)
