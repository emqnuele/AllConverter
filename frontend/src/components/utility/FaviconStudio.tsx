// a complete favicon package from one picture or a few letters: ico, png sizes, apple touch icon,
// maskable icons for Android and the web app manifest, with the html to paste
import { ImagePlus, Type, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ColorField, inputClass, Row, Slider, Stack, Switch } from "../pdf/panels/ui";
import Segmented from "../ui/Segmented";
import { btn, canvasBlob, CopyButton, loadBitmap, MakerShell, SaveRow, Section } from "./maker";
import { useUtilityFiles } from "./useUtilityFiles";

type Source = { kind: "image"; bitmap: ImageBitmap; svg: string | null; name: string } | { kind: "text" };
type Shape = "square" | "rounded" | "circle";

interface Look {
  text: string;
  font: "sans" | "serif" | "mono" | "rounded";
  bold: boolean;
  fg: string;
  /** behind the picture in the browser tab icons; the app icons are always filled */
  bg: string;
  transparent: boolean;
  shape: Shape;
  /** empty space around the picture, percent of the side */
  padding: number;
  name: string;
  short: string;
  theme: string;
}

const LOOK: Look = { text: "A", font: "sans", bold: true, fg: "#ffffff", bg: "#2563eb", transparent: false, shape: "rounded", padding: 8, name: "My site", short: "Site", theme: "#2563eb" };

const FONT: Record<Look["font"], string> = {
  sans: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "ui-monospace, 'SF Mono', Menlo, monospace",
  rounded: "'Outfit Variable', ui-rounded, system-ui, sans-serif",
};

/**
 * One icon drawn at a size: the shape filled with the background, the picture or letters inside it.
 * `safe` is the share of the side that must stay clear for masks (Android crops maskable icons to a circle of 80%).
 */
function drawIcon(src: Source, look: Look, size: number, opts: { fill: boolean; safe?: number; shape?: Shape }): OffscreenCanvas {
  const c = new OffscreenCanvas(size, size);
  const x = c.getContext("2d")!;
  x.imageSmoothingQuality = "high";
  const shape = opts.shape ?? look.shape;
  const filled = opts.fill || !look.transparent;
  if (filled) {
    x.fillStyle = look.bg;
    x.beginPath();
    if (shape === "circle" && !opts.fill) x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    else if (shape === "rounded" && !opts.fill) x.roundRect(0, 0, size, size, size * 0.22);
    else x.rect(0, 0, size, size);
    x.fill();
  }
  const pad = size * Math.max(look.padding / 100, opts.safe ?? 0);
  const box = size - pad * 2;
  if (src.kind === "text") {
    const t = [...look.text.trim()].slice(0, 3).join("") || "A";
    x.fillStyle = look.fg;
    x.textAlign = "center";
    x.textBaseline = "alphabetic";
    // the letters are fitted by their real ink box, so one letter and three letters both fill the icon
    let px = box;
    x.font = `${look.bold ? 700 : 500} ${px}px ${FONT[look.font]}`;
    let m = x.measureText(t);
    const inkW = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    const k = Math.min((box * 0.86) / Math.max(1, inkW), (box * 0.78) / Math.max(1, inkH));
    px *= k;
    x.font = `${look.bold ? 700 : 500} ${px}px ${FONT[look.font]}`;
    m = x.measureText(t);
    const cy = size / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    const cx = size / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2;
    x.fillText(t, cx, cy);
  } else {
    const { bitmap } = src;
    const k = Math.min(box / bitmap.width, box / bitmap.height);
    const w = bitmap.width * k;
    const h = bitmap.height * k;
    // a large picture is stepped down in halves so tiny icons stay crisp instead of aliased
    let img: CanvasImageSource = bitmap;
    let iw = bitmap.width;
    let ih = bitmap.height;
    while (iw / 2 >= w && ih / 2 >= h) {
      const half = new OffscreenCanvas(Math.max(1, Math.round(iw / 2)), Math.max(1, Math.round(ih / 2)));
      const hx = half.getContext("2d")!;
      hx.imageSmoothingQuality = "high";
      hx.drawImage(img, 0, 0, half.width, half.height);
      img = half;
      iw = half.width;
      ih = half.height;
    }
    if (filled && !opts.fill && shape !== "square") {
      x.save();
      x.beginPath();
      if (shape === "circle") x.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
      else x.roundRect(0, 0, size, size, size * 0.22);
      x.clip();
    }
    x.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
    if (filled && !opts.fill && shape !== "square") x.restore();
  }
  return c;
}

/** An .ico holding png pictures, which every system since Windows Vista reads. */
export async function encodeIco(pictures: { size: number; png: Blob }[]): Promise<Blob> {
  const bodies = await Promise.all(pictures.map(async (p) => new Uint8Array(await p.png.arrayBuffer())));
  const header = new Uint8Array(6 + 16 * pictures.length);
  const v = new DataView(header.buffer);
  v.setUint16(2, 1, true);
  v.setUint16(4, pictures.length, true);
  let offset = header.length;
  pictures.forEach((p, i) => {
    const e = 6 + i * 16;
    header[e] = p.size >= 256 ? 0 : p.size;
    header[e + 1] = p.size >= 256 ? 0 : p.size;
    v.setUint16(e + 4, 1, true);
    v.setUint16(e + 6, 32, true);
    v.setUint32(e + 8, bodies[i]!.length, true);
    v.setUint32(e + 12, offset, true);
    offset += bodies[i]!.length;
  });
  return new Blob([header, ...bodies], { type: "image/x-icon" });
}

function textSvg(look: Look): string {
  const t = [...look.text.trim()].slice(0, 3).join("") || "A";
  const esc = t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const bg = look.transparent ? "" : look.shape === "circle" ? `<circle cx="50" cy="50" r="50" fill="${look.bg}"/>` : `<rect width="100" height="100" rx="${look.shape === "rounded" ? 22 : 0}" fill="${look.bg}"/>`;
  const size = t.length === 1 ? 68 : t.length === 2 ? 50 : 36;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${bg}<text x="50" y="50" dy=".35em" text-anchor="middle" font-family="${FONT[look.font].replace(/'/g, "")}" font-weight="${look.bold ? 700 : 500}" font-size="${size}" fill="${look.fg}">${esc}</text></svg>`;
}

export function snippet(look: Look, hasSvg: boolean): string {
  return [
    `<link rel="icon" href="/favicon.ico" sizes="48x48">`,
    hasSvg && `<link rel="icon" href="/favicon.svg" type="image/svg+xml">`,
    `<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">`,
    `<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">`,
    `<link rel="apple-touch-icon" href="/apple-touch-icon.png">`,
    `<link rel="manifest" href="/site.webmanifest">`,
    `<meta name="theme-color" content="${look.theme}">`,
  ]
    .filter(Boolean)
    .join("\n");
}

function manifest(look: Look): string {
  return JSON.stringify(
    {
      name: look.name || "My site",
      short_name: look.short || look.name || "Site",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
      theme_color: look.theme,
      background_color: look.bg,
      display: "standalone",
    },
    null,
    2,
  );
}

const png = (c: OffscreenCanvas) => canvasBlob(c);

export async function buildPackage(src: Source, look: Look): Promise<{ name: string; blob: Blob }[]> {
  const tab = (s: number) => png(drawIcon(src, look, s, { fill: false }));
  const ico = await encodeIco(await Promise.all([16, 32, 48].map(async (size) => ({ size, png: await tab(size) }))));
  const svg = src.kind === "text" ? textSvg(look) : src.svg;
  const files: { name: string; blob: Blob }[] = [
    { name: "favicon.ico", blob: ico },
    { name: "favicon-16x16.png", blob: await tab(16) },
    { name: "favicon-32x32.png", blob: await tab(32) },
    { name: "favicon-96x96.png", blob: await tab(96) },
    // iOS draws its own rounded corners and shows transparency as black, so this one is square and filled
    { name: "apple-touch-icon.png", blob: await png(drawIcon(src, { ...look, padding: Math.max(look.padding, 6) }, 180, { fill: true })) },
    { name: "icon-192.png", blob: await png(drawIcon(src, look, 192, { fill: false })) },
    { name: "icon-512.png", blob: await png(drawIcon(src, look, 512, { fill: false })) },
    // android crops maskable icons to any shape inside the middle 80%, so the picture stays within it
    { name: "icon-maskable-512.png", blob: await png(drawIcon(src, look, 512, { fill: true, safe: 0.1 + look.padding / 200 })) },
    { name: "site.webmanifest", blob: new Blob([manifest(look)], { type: "application/manifest+json" }) },
    { name: "favicon-snippet.html", blob: new Blob([snippet(look, Boolean(svg)) + "\n"], { type: "text/html" }) },
  ];
  if (svg) files.splice(1, 0, { name: "favicon.svg", blob: new Blob([svg], { type: "image/svg+xml" }) });
  return files;
}

function useCanvasUrl(make: () => OffscreenCanvas | null, deps: unknown[]): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const c = make();
    if (!c) return setUrl(null);
    let live = true;
    let made: string | null = null;
    void png(c).then((b) => {
      if (!live) return;
      made = URL.createObjectURL(b);
      setUrl(made);
    });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return url;
}

export default function FaviconStudio({ dragging: _dragging }: { dragging: boolean }) {
  const [src, setSrc] = useState<Source>({ kind: "text" });
  const [look, setLook] = useState<Look>(LOOK);
  const [error, setError] = useState<string | null>(null);
  const [tabDark, setTabDark] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const style = (p: Partial<Look>) => setLook((cur) => ({ ...cur, ...p }));

  const take = useCallback(async (files: File[]) => {
    const file = files.find((f) => f.type.startsWith("image/") || /\.(svg|png|jpe?g|webp|gif|avif|ico|bmp)$/i.test(f.name));
    if (!file) return;
    setError(null);
    try {
      const bitmap = await loadBitmap(file);
      const svg = /svg/.test(file.type) || /\.svg$/i.test(file.name) ? await file.text() : null;
      setSrc((old) => {
        if (old.kind === "image") old.bitmap.close();
        return { kind: "image", bitmap, svg, name: file.name };
      });
      // a logo usually brings its own background, so the tab icon starts see-through
      setLook((cur) => ({ ...cur, transparent: true, bg: "#ffffff", padding: 0 }));
    } catch {
      setError("This picture could not be opened. Try a PNG, JPG or SVG.");
    }
  }, []);
  useUtilityFiles(useCallback((files: File[]) => void take(files), [take]));

  const deps = [src, look];
  const tab16 = useCanvasUrl(() => drawIcon(src, look, 32, { fill: false }), deps);
  const big = useCanvasUrl(() => drawIcon(src, look, 256, { fill: false }), deps);
  const apple = useCanvasUrl(() => drawIcon(src, { ...look, padding: Math.max(look.padding, 6) }, 180, { fill: true }), deps);
  const maskable = useCanvasUrl(() => drawIcon(src, look, 256, { fill: true, safe: 0.1 + look.padding / 200 }), deps);
  const html = useMemo(() => snippet(look, src.kind === "text" || Boolean(src.kind === "image" && src.svg)), [look, src]);

  const make = async () => {
    const files = await buildPackage(src, look);
    const { zipBlobs } = await import("@/lib/zip");
    return zipBlobs(files);
  };

  const preview = (
    <div className="flex w-full max-w-[34rem] flex-col gap-5">
      {/* the icon where people see it most: a browser tab */}
      <div className={`overflow-hidden rounded-xl ring-1 ring-black/10 ${tabDark ? "bg-[#202124]" : "bg-[#dee1e6]"}`}>
        <div className="flex items-end gap-1 px-2 pt-2">
          <div className={`flex h-9 w-56 items-center gap-2 rounded-t-lg px-3 ${tabDark ? "bg-[#35363a] text-[#e8eaed]" : "bg-white text-[#3c4043]"}`}>
            {tab16 && <img src={tab16} alt="" className="h-4 w-4" data-testid="favicon-tab" />}
            <span className="truncate text-[0.78rem]">{look.name || "My site"}</span>
            <X className="ml-auto h-3 w-3 opacity-60" />
          </div>
          <div className={`flex h-9 w-40 items-center gap-2 rounded-t-lg px-3 opacity-60 ${tabDark ? "text-[#e8eaed]" : "text-[#3c4043]"}`}>
            <span className="h-4 w-4 rounded-full bg-current opacity-30" />
            <span className="truncate text-[0.78rem]">Another tab</span>
          </div>
        </div>
        <div className={`h-8 ${tabDark ? "bg-[#35363a]" : "bg-white"}`} />
      </div>
      <div className="grid grid-cols-3 gap-4">
        <figure className="flex flex-col items-center gap-2">
          <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-[conic-gradient(#e5e7eb_25%,#fff_0_50%,#e5e7eb_0_75%,#fff_0)] bg-[length:12px_12px] ring-1 ring-line">
            {big && <img src={big} alt="" className="h-20 w-20" />}
          </div>
          <figcaption className="text-[0.72rem] text-mute">Favicon</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-2">
          <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-indigo-600">
            {apple && <img src={apple} alt="" className="h-[60px] w-[60px] rounded-[14px] shadow-md" />}
          </div>
          <figcaption className="text-[0.72rem] text-mute">iPhone home screen</figcaption>
        </figure>
        <figure className="flex flex-col items-center gap-2">
          <div className="flex h-24 w-24 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-300 to-teal-600">
            {maskable && <img src={maskable} alt="" className="h-[60px] w-[60px] rounded-full shadow-md" />}
          </div>
          <figcaption className="text-[0.72rem] text-mute">Android, round mask</figcaption>
        </figure>
      </div>
    </div>
  );

  return (
    <MakerShell
      label="Favicon generator"
      preview={preview}
      footer={
        <>
          <SaveRow make={make} label="Save favicon package" name="favicon-package.zip" />
          <p className="mt-2 text-[0.74rem] text-faint">favicon.ico, PNGs from 16 to 512 px, the Apple touch icon, a maskable Android icon, site.webmanifest and the HTML below, in one ZIP.</p>
        </>
      }
    >
      <input
        ref={picker}
        type="file"
        accept="image/*,.svg,.ico"
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void take(files);
        }}
      />
      <Section title="Start from">
        <div className="flex gap-2 py-1.5">
          <button type="button" className={`${btn} flex-1 ${src.kind === "image" ? "border-accent! bg-accent-soft text-accent!" : ""}`} onClick={() => picker.current?.click()}>
            <ImagePlus className="h-3.5 w-3.5" /> {src.kind === "image" ? "Another picture" : "A picture or logo"}
          </button>
          <button
            type="button"
            className={`${btn} flex-1 ${src.kind === "text" ? "border-accent! bg-accent-soft text-accent!" : ""}`}
            onClick={() => {
              if (src.kind === "image") src.bitmap.close();
              setSrc({ kind: "text" });
              setLook((cur) => ({ ...cur, transparent: false, bg: cur.bg === "#ffffff" ? LOOK.bg : cur.bg, padding: LOOK.padding }));
            }}
          >
            <Type className="h-3.5 w-3.5" /> Letters or emoji
          </button>
        </div>
        {src.kind === "image" && <p className="truncate pb-1 text-[0.76rem] text-mute">{src.name}{src.svg ? ", kept as favicon.svg too" : ""}</p>}
        {error && <p className="pb-1 text-[0.78rem] text-bad" role="alert">{error}</p>}
        {src.kind === "text" && (
          <>
            <label className="block py-1.5">
              <span className="mb-1 block text-[0.78rem] font-medium text-ink-2">Up to three characters</span>
              <input value={look.text} onChange={(e) => style({ text: e.target.value })} className={inputClass} maxLength={12} aria-label="Icon text" />
            </label>
            <Row label="Font">
              <Segmented value={look.font} onChange={(v) => style({ font: v as Look["font"] })} options={[{ value: "sans", label: "Sans" }, { value: "rounded", label: "Round" }, { value: "serif", label: "Serif" }, { value: "mono", label: "Mono" }]} />
            </Row>
            <Switch label="Bold" checked={look.bold} onChange={(v) => style({ bold: v })} />
            <Stack label="Letter colour">
              <ColorField value={look.fg} onChange={(v) => style({ fg: v })} label="Letter colour" />
            </Stack>
          </>
        )}
      </Section>

      <Section title="Shape">
        <Row label="Tab icon">
          <Segmented value={look.shape} onChange={(v) => style({ shape: v as Shape })} options={[{ value: "square", label: "Square" }, { value: "rounded", label: "Rounded" }, { value: "circle", label: "Circle" }]} />
        </Row>
        <Switch label="See-through background" checked={look.transparent} onChange={(v) => style({ transparent: v })} />
        <Stack label={look.transparent ? "Background of the app icons" : "Background"} hint={look.transparent ? "Phones fill home screen icons, so they need a colour" : undefined}>
          <ColorField value={look.bg} onChange={(v) => style({ bg: v })} label="Background colour" />
        </Stack>
        <Stack label="Padding">
          <Slider label="Padding" min={0} max={30} value={look.padding} onChange={(v) => style({ padding: v })} format={(v) => `${v}%`} />
        </Stack>
      </Section>

      <Section title="App">
        <label className="block py-1.5">
          <span className="mb-1 block text-[0.78rem] font-medium text-ink-2">Name</span>
          <input value={look.name} onChange={(e) => style({ name: e.target.value })} className={inputClass} />
        </label>
        <label className="block py-1.5">
          <span className="mb-1 block text-[0.78rem] font-medium text-ink-2">Short name, under the home screen icon</span>
          <input value={look.short} onChange={(e) => style({ short: e.target.value })} className={inputClass} maxLength={24} />
        </label>
        <Stack label="Theme colour" hint="Tints the address bar on Android">
          <ColorField value={look.theme} onChange={(v) => style({ theme: v })} label="Theme colour" />
        </Stack>
        <Switch label="Dark browser preview" checked={tabDark} onChange={setTabDark} />
      </Section>

      <Section title="HTML" aside={<CopyButton text={html} />}>
        <pre className="my-1.5 overflow-x-auto rounded-lg bg-sunken p-2.5 text-[0.68rem] leading-relaxed text-ink-2" data-testid="favicon-html">
          {html}
        </pre>
        <p className="pb-1 text-[0.74rem] text-faint">Put the files at the root of your site and these lines in the page&apos;s &lt;head&gt;.</p>
      </Section>
    </MakerShell>
  );
}
