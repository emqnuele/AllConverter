// QR codes made on the device: links, Wi-Fi logins, contact cards and more, styled and saved as PNG or SVG
import { ImagePlus, Link2, Mail, MessageSquare, Phone, QrCode, Type, UserRound, Wifi, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { encode, QrCodeDataType } from "uqr";
import { ColorField, inputClass, Row, Slider, Stack, Switch } from "../pdf/panels/ui";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { btn, canvasBlob, contrast, CopyButton, MakerShell, SaveRow, Section } from "./maker";
import { useUtilityFiles } from "./useUtilityFiles";

type Kind = "url" | "text" | "wifi" | "email" | "phone" | "sms" | "contact";
type Dots = "square" | "rounded" | "dots";
type Eyes = "square" | "rounded" | "circle";
type Ecc = "L" | "M" | "Q" | "H";

const KINDS: { id: Kind; label: string; icon: typeof Link2 }[] = [
  { id: "url", label: "Link", icon: Link2 },
  { id: "text", label: "Text", icon: Type },
  { id: "wifi", label: "Wi-Fi", icon: Wifi },
  { id: "contact", label: "Contact", icon: UserRound },
  { id: "email", label: "Email", icon: Mail },
  { id: "phone", label: "Call", icon: Phone },
  { id: "sms", label: "SMS", icon: MessageSquare },
];

interface Fields {
  url: string;
  text: string;
  ssid: string;
  password: string;
  auth: "WPA" | "WEP" | "nopass";
  hidden: boolean;
  email: string;
  subject: string;
  body: string;
  phone: string;
  message: string;
  first: string;
  last: string;
  org: string;
  title: string;
  site: string;
}

const EMPTY: Fields = { url: "", text: "", ssid: "", password: "", auth: "WPA", hidden: false, email: "", subject: "", body: "", phone: "", message: "", first: "", last: "", org: "", title: "", site: "" };

// the wifi and mecard formats use these characters as separators
const wifiEsc = (s: string) => s.replace(/([\\;,:"])/g, "\\$1");
const vEsc = (s: string) => s.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");

/** What the code holds, in the forms phone cameras recognise. */
export function payload(kind: Kind, f: Fields): string {
  switch (kind) {
    case "url": {
      const u = f.url.trim();
      if (!u) return "";
      return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : `https://${u}`;
    }
    case "text":
      return f.text;
    case "wifi":
      if (!f.ssid) return "";
      return `WIFI:T:${f.auth};S:${wifiEsc(f.ssid)};${f.auth !== "nopass" ? `P:${wifiEsc(f.password)};` : ""}${f.hidden ? "H:true;" : ""};`;
    case "email": {
      if (!f.email.trim()) return "";
      const q = [f.subject && `subject=${encodeURIComponent(f.subject)}`, f.body && `body=${encodeURIComponent(f.body)}`].filter(Boolean).join("&");
      return `mailto:${f.email.trim()}${q ? `?${q}` : ""}`;
    }
    case "phone":
      return f.phone.trim() ? `tel:${f.phone.replace(/[^\d+*#]/g, "")}` : "";
    case "sms":
      return f.phone.trim() ? `SMSTO:${f.phone.replace(/[^\d+*#]/g, "")}:${f.message}` : "";
    case "contact": {
      if (!f.first && !f.last && !f.phone && !f.email) return "";
      const lines = [
        "BEGIN:VCARD",
        "VERSION:3.0",
        `N:${vEsc(f.last)};${vEsc(f.first)};;;`,
        `FN:${vEsc([f.first, f.last].filter(Boolean).join(" "))}`,
        f.org && `ORG:${vEsc(f.org)}`,
        f.title && `TITLE:${vEsc(f.title)}`,
        f.phone && `TEL;TYPE=CELL:${f.phone.trim()}`,
        f.email && `EMAIL:${f.email.trim()}`,
        f.site && `URL:${f.site.trim()}`,
        "END:VCARD",
      ];
      // the vcard spec ends every line with crlf; some address books reject a bare lf
      return lines.filter(Boolean).join("\r\n");
    }
  }
}

interface Look {
  fg: string;
  bg: string;
  eye: string;
  transparent: boolean;
  dots: Dots;
  eyes: Eyes;
  margin: number;
  ecc: Ecc;
  logoSize: number;
}

const LOOK: Look = { fg: "#111827", bg: "#ffffff", eye: "#111827", transparent: false, dots: "square", eyes: "square", margin: 3, ecc: "M", logoSize: 22 };

const PRESETS: { name: string; look: Partial<Look> }[] = [
  { name: "Classic", look: { fg: "#111827", eye: "#111827", bg: "#ffffff", dots: "square", eyes: "square" } },
  { name: "Soft", look: { fg: "#1e3a8a", eye: "#2563eb", bg: "#ffffff", dots: "rounded", eyes: "rounded" } },
  { name: "Dots", look: { fg: "#111827", eye: "#dc2626", bg: "#ffffff", dots: "dots", eyes: "circle" } },
  { name: "Forest", look: { fg: "#14532d", eye: "#16a34a", bg: "#f0fdf4", dots: "rounded", eyes: "rounded" } },
  { name: "Night", look: { fg: "#f8fafc", eye: "#facc15", bg: "#0f172a", dots: "dots", eyes: "rounded" } },
];

/** One rounded corner path for a module: a corner is rounded only where both of its neighbours are empty. */
function modulePath(x: number, y: number, on: (x: number, y: number) => boolean, r: number): string {
  const t = !on(x, y - 1);
  const b = !on(x, y + 1);
  const l = !on(x - 1, y);
  const rt = !on(x + 1, y);
  const tl = t && l ? r : 0;
  const tr = t && rt ? r : 0;
  const br = b && rt ? r : 0;
  const bl = b && l ? r : 0;
  return (
    `M${x + tl},${y}H${x + 1 - tr}` +
    (tr ? `A${tr},${tr} 0 0 1 ${x + 1},${y + tr}` : "") +
    `V${y + 1 - br}` +
    (br ? `A${br},${br} 0 0 1 ${x + 1 - br},${y + 1}` : "") +
    `H${x + bl}` +
    (bl ? `A${bl},${bl} 0 0 1 ${x},${y + 1 - bl}` : "") +
    `V${y + tl}` +
    (tl ? `A${tl},${tl} 0 0 1 ${x + tl},${y}` : "") +
    "Z"
  );
}

function roundedSquare(x: number, y: number, s: number, r: number): string {
  if (r <= 0) return `M${x},${y}h${s}v${s}h${-s}Z`;
  return `M${x + r},${y}h${s - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${s - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(s - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(s - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}Z`;
}

function eyeSvg(x: number, y: number, style: Eyes, color: string): string {
  // the outer ring is drawn as one path with the hole cut out by the even-odd rule
  const outer = style === "circle" ? `M${x + 3.5},${y}a3.5,3.5 0 1 1 0,7a3.5,3.5 0 1 1 0,-7Z` : roundedSquare(x, y, 7, style === "rounded" ? 2 : 0);
  const hole = style === "circle" ? `M${x + 3.5},${y + 1}a2.5,2.5 0 1 1 0,5a2.5,2.5 0 1 1 0,-5Z` : roundedSquare(x + 1, y + 1, 5, style === "rounded" ? 1.3 : 0);
  const inner = style === "circle" ? `M${x + 3.5},${y + 2}a1.5,1.5 0 1 1 0,3a1.5,1.5 0 1 1 0,-3Z` : roundedSquare(x + 2, y + 2, 3, style === "rounded" ? 0.9 : 0);
  return `<path fill-rule="evenodd" fill="${color}" d="${outer}${hole}"/><path fill="${color}" d="${inner}"/>`;
}

export interface QrDrawing {
  svg: string;
  /** modules on a side, margin included */
  size: number;
  version: number;
}

/** The code as an SVG document in module units, so it scales to any size without blurring. */
export function qrSvg(text: string, look: Look, logo: { url: string; w: number; h: number } | null): QrDrawing {
  const ecc = logo ? "H" : look.ecc;
  const qr = encode(text, { ecc, border: look.margin });
  const n = qr.size;
  const m = look.margin;
  const inner = n - 2 * m;
  // the middle cleared for a logo, in whole modules, centred, with one module of breathing room
  let hole: [number, number] | null = null;
  if (logo) {
    let side = Math.round((inner * look.logoSize) / 100);
    if ((inner - side) % 2) side++;
    const start = m + (inner - side) / 2;
    hole = [start, start + side];
  }
  const inHole = (x: number, y: number) => hole !== null && x >= hole[0] && x < hole[1] && y >= hole[0] && y < hole[1];
  const isEye = (x: number, y: number) => qr.types[y]?.[x] === QrCodeDataType.Position;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n && Boolean(qr.data[y]![x]) && !isEye(x, y) && !inHole(x, y);
  let d = "";
  let circles = "";
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (!on(x, y)) continue;
      if (look.dots === "dots") circles += `M${x + 0.5},${y + 0.08}a0.42,0.42 0 1 1 0,0.84a0.42,0.42 0 1 1 0,-0.84Z`;
      else if (look.dots === "rounded") d += modulePath(x, y, on, 0.5);
      else d += `M${x},${y}h1v1h-1Z`;
    }
  const eyes = [
    [m, m],
    [n - m - 7, m],
    [m, n - m - 7],
  ]
    .map(([x, y]) => eyeSvg(x!, y!, look.eyes, look.eye))
    .join("");
  let logoSvg = "";
  if (logo && hole) {
    const box = hole[1] - hole[0];
    const pad = 0.6;
    const k = Math.min((box - 2 * pad) / logo.w, (box - 2 * pad) / logo.h);
    const w = logo.w * k;
    const h = logo.h * k;
    logoSvg = `<image href="${logo.url}" x="${hole[0] + (box - w) / 2}" y="${hole[0] + (box - h) / 2}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const bg = look.transparent ? "" : `<rect width="${n}" height="${n}" fill="${look.bg}"/>`;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="${look.dots === "square" ? "crispEdges" : "geometricPrecision"}">` +
    bg +
    `<path fill="${look.fg}" d="${d}${circles}"/>` +
    eyes +
    logoSvg +
    `</svg>`;
  return { svg, size: n, version: qr.version };
}

async function svgToPng(svg: string, px: number, type = "image/png"): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = c.height = px;
    const x = c.getContext("2d")!;
    if (type === "image/jpeg") {
      x.fillStyle = "#fff";
      x.fillRect(0, 0, px, px);
    }
    x.drawImage(img, 0, 0, px, px);
    return await canvasBlob(c, type, 0.95);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const fileToDataUrl = (f: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });

export default function QrStudio({ dragging: _dragging }: { dragging: boolean }) {
  const [kind, setKind] = useState<Kind>("url");
  const [f, setF] = useState<Fields>(EMPTY);
  const [look, setLook] = useState<Look>(LOOK);
  const [logo, setLogo] = useState<{ url: string; w: number; h: number; name: string } | null>(null);
  const [format, setFormat] = useState<"png" | "svg" | "jpg">("png");
  const [px, setPx] = useState(1024);
  const logoInput = useRef<HTMLInputElement>(null);
  const set = (p: Partial<Fields>) => setF((cur) => ({ ...cur, ...p }));
  const style = (p: Partial<Look>) => setLook((cur) => ({ ...cur, ...p }));

  const takeLogo = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/") && !/\.(svg|png|jpe?g|webp|gif|avif)$/i.test(file.name)) return;
    const url = await fileToDataUrl(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    setLogo({ url, w: img.naturalWidth || 1, h: img.naturalHeight || 1, name: file.name });
  }, []);
  // a picture dropped on the page becomes the logo in the middle
  useUtilityFiles(useCallback((files: File[]) => void (files[0] && takeLogo(files[0])), [takeLogo]));

  const text = payload(kind, f);
  const drawing = useMemo(() => {
    if (!text) return null;
    try {
      return qrSvg(text, look, logo);
    } catch {
      return "too-long" as const;
    }
  }, [text, look, logo]);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!drawing || drawing === "too-long") return setPreviewUrl(null);
    const url = URL.createObjectURL(new Blob([drawing.svg], { type: "image/svg+xml" }));
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [drawing]);

  const ratio = contrast(look.fg, look.transparent ? "#ffffff" : look.bg);
  const lightOnDark = !look.transparent && contrast(look.fg, "#000") > contrast(look.bg, "#000");
  const warnings = [
    ratio < 3 && "The colours are too close: many phones will fail to read the code. Darken the dots or lighten the background.",
    lightOnDark && "Light dots on a dark background are read by most new phones but not by every scanner.",
    look.margin < 2 && "Without a margin, the code can blend into what is printed around it.",
  ].filter(Boolean) as string[];

  const filename = `qr-code.${format}`;
  const make = async () => {
    if (!drawing || drawing === "too-long") throw new Error("Enter what the code should hold first.");
    if (format === "svg") return new Blob([drawing.svg], { type: "image/svg+xml" });
    return svgToPng(drawing.svg, px, format === "jpg" ? "image/jpeg" : "image/png");
  };

  const field = (label: string, value: string, onChange: (v: string) => void, opts: { placeholder?: string; type?: string; area?: boolean; autoFocus?: boolean } = {}) => (
    <label className="block py-1.5">
      <span className="mb-1 block text-[0.78rem] font-medium text-ink-2">{label}</span>
      {opts.area ? (
        <textarea value={value} onChange={(e) => onChange(e.target.value)} rows={4} placeholder={opts.placeholder} className={`${inputClass} h-auto resize-y py-1.5 leading-snug`} />
      ) : (
        <input value={value} onChange={(e) => onChange(e.target.value)} type={opts.type ?? "text"} placeholder={opts.placeholder} autoFocus={opts.autoFocus} className={inputClass} spellCheck={false} />
      )}
    </label>
  );

  const preview = (
    <div className="flex w-full flex-col items-center gap-4">
      <div
        className={`relative flex aspect-square w-full max-w-[26rem] items-center justify-center rounded-2xl ${look.transparent ? "bg-[conic-gradient(#e5e7eb_25%,#fff_0_50%,#e5e7eb_0_75%,#fff_0)] bg-[length:20px_20px]" : "bg-white"} shadow-[0_10px_40px_-12px_rgb(0_0_0/0.25)]`}
      >
        {previewUrl ? (
          <img src={previewUrl} alt="The QR code" className="h-full w-full rounded-2xl" data-testid="qr-preview" />
        ) : (
          <div className="flex flex-col items-center gap-3 px-8 text-center text-mute">
            <QrCode className="h-14 w-14 opacity-30" strokeWidth={1.25} />
            <p className="text-[0.86rem]">{drawing === "too-long" ? "That is more than a QR code can hold. Shorten it, or use a link." : "Type a link or a message and the code appears here."}</p>
          </div>
        )}
      </div>
      {drawing && drawing !== "too-long" && (
        <p className="tabular text-[0.76rem] text-faint">
          Version {drawing.version}, {drawing.size - look.margin * 2} × {drawing.size - look.margin * 2} modules, error correction {logo ? "H (needed for the logo)" : look.ecc}
        </p>
      )}
    </div>
  );

  return (
    <MakerShell
      label="QR code generator"
      preview={preview}
      footer={
        <>
          <div className="mb-2.5 flex items-center gap-2">
            <Segmented value={format} onChange={(v) => setFormat(v as typeof format)} options={[{ value: "png", label: "PNG" }, { value: "svg", label: "SVG" }, { value: "jpg", label: "JPG" }]} />
            {format !== "svg" && (
              <Select value={String(px)} onChange={(e) => setPx(Number(e.target.value))} aria-label="Size" className="ml-auto w-28">
                {[512, 1024, 2048, 4096].map((s) => (
                  <option key={s} value={s}>
                    {s} px
                  </option>
                ))}
              </Select>
            )}
          </div>
          <SaveRow make={make} label="Save QR code" disabled={!drawing || drawing === "too-long"} name={filename} />
          {text && (
            <div className="mt-2 flex justify-end">
              <CopyButton text={text} label="Copy what it holds" />
            </div>
          )}
        </>
      }
    >
      <Section title="Content">
        <div role="tablist" aria-label="What the code holds" className="grid grid-cols-4 gap-1 py-1">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              role="tab"
              aria-selected={kind === k.id}
              onClick={() => setKind(k.id)}
              className={`press flex flex-col items-center gap-1 rounded-lg py-2 text-[0.7rem] font-medium transition-colors ${kind === k.id ? "bg-accent-soft text-accent" : "text-mute hover:bg-sunken hover:text-ink"}`}
            >
              <k.icon className="h-4 w-4" />
              {k.label}
            </button>
          ))}
        </div>
        {kind === "url" && field("Link", f.url, (v) => set({ url: v }), { placeholder: "example.com", type: "url", autoFocus: true })}
        {kind === "text" && field("Text", f.text, (v) => set({ text: v }), { area: true, placeholder: "Anything up to about 2,000 characters" })}
        {kind === "wifi" && (
          <>
            {field("Network name", f.ssid, (v) => set({ ssid: v }), { placeholder: "My Wi-Fi" })}
            <Row label="Security">
              <Segmented value={f.auth} onChange={(v) => set({ auth: v as Fields["auth"] })} options={[{ value: "WPA", label: "WPA" }, { value: "WEP", label: "WEP" }, { value: "nopass", label: "None" }]} />
            </Row>
            {f.auth !== "nopass" && field("Password", f.password, (v) => set({ password: v }))}
            <Switch label="Hidden network" checked={f.hidden} onChange={(v) => set({ hidden: v })} />
            <p className="pb-1 text-[0.74rem] text-faint">Guests point their camera at it and join without typing the password. It never leaves this device.</p>
          </>
        )}
        {kind === "contact" && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {field("First name", f.first, (v) => set({ first: v }))}
              {field("Last name", f.last, (v) => set({ last: v }))}
            </div>
            {field("Phone", f.phone, (v) => set({ phone: v }), { type: "tel" })}
            {field("Email", f.email, (v) => set({ email: v }), { type: "email" })}
            <div className="grid grid-cols-2 gap-2">
              {field("Company", f.org, (v) => set({ org: v }))}
              {field("Job title", f.title, (v) => set({ title: v }))}
            </div>
            {field("Website", f.site, (v) => set({ site: v }), { type: "url" })}
          </>
        )}
        {kind === "email" && (
          <>
            {field("To", f.email, (v) => set({ email: v }), { type: "email" })}
            {field("Subject", f.subject, (v) => set({ subject: v }))}
            {field("Message", f.body, (v) => set({ body: v }), { area: true })}
          </>
        )}
        {(kind === "phone" || kind === "sms") && field("Phone number", f.phone, (v) => set({ phone: v }), { type: "tel", placeholder: "+39 333 123 4567" })}
        {kind === "sms" && field("Message", f.message, (v) => set({ message: v }), { area: true })}
      </Section>

      <Section title="Style">
        <div className="flex flex-wrap gap-1.5 py-1.5">
          {PRESETS.map((p) => (
            <button key={p.name} type="button" className={`${btn} h-8 px-2.5 text-[0.76rem]`} onClick={() => style(p.look)}>
              <span className="h-3 w-3 rounded-full ring-1 ring-black/10" style={{ background: p.look.fg }} />
              {p.name}
            </button>
          ))}
        </div>
        <Row label="Dots">
          <Segmented value={look.dots} onChange={(v) => style({ dots: v as Dots })} options={[{ value: "square", label: "Square" }, { value: "rounded", label: "Rounded" }, { value: "dots", label: "Dots" }]} />
        </Row>
        <Row label="Corners">
          <Segmented value={look.eyes} onChange={(v) => style({ eyes: v as Eyes })} options={[{ value: "square", label: "Square" }, { value: "rounded", label: "Rounded" }, { value: "circle", label: "Circle" }]} />
        </Row>
        <Stack label="Dot colour">
          <ColorField value={look.fg} onChange={(v) => style({ fg: v, eye: look.eye === look.fg ? v : look.eye })} label="Dot colour" />
        </Stack>
        <Stack label="Corner colour">
          <ColorField value={look.eye} onChange={(v) => style({ eye: v })} label="Corner colour" />
        </Stack>
        <Switch label="Transparent background" checked={look.transparent} onChange={(v) => style({ transparent: v })} />
        {!look.transparent && (
          <Stack label="Background">
            <ColorField value={look.bg} onChange={(v) => style({ bg: v })} label="Background colour" />
          </Stack>
        )}
        {warnings.map((w) => (
          <p key={w} className="py-1 text-[0.76rem] leading-snug text-bad" role="status">
            {w}
          </p>
        ))}
      </Section>

      <Section title="Logo">
        <input
          ref={logoInput}
          type="file"
          accept="image/*,.svg"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void takeLogo(file);
          }}
        />
        {logo ? (
          <>
            <div className="flex items-center gap-2 py-1.5">
              <img src={logo.url} alt="" className="h-9 w-9 rounded-md bg-sunken object-contain p-0.5" />
              <span className="min-w-0 flex-1 truncate text-[0.82rem] text-ink-2">{logo.name}</span>
              <button type="button" className={btn} onClick={() => setLogo(null)} aria-label="Remove the logo">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <Stack label="Logo size">
              <Slider label="Logo size" min={12} max={30} value={look.logoSize} onChange={(v) => style({ logoSize: v })} format={(v) => `${v}%`} />
            </Stack>
          </>
        ) : (
          <button type="button" className={`${btn} my-1.5 w-full`} onClick={() => logoInput.current?.click()}>
            <ImagePlus className="h-3.5 w-3.5" /> Add a logo in the middle
          </button>
        )}
        <p className="pb-1 text-[0.74rem] text-faint">The code switches to its strongest error correction, so it still reads with the middle covered.</p>
      </Section>

      <Section title="Advanced">
        <Row label="Error correction" hint="Higher survives scratches and logos, but packs more dots">
          <Segmented value={logo ? "H" : look.ecc} onChange={(v) => style({ ecc: v as Ecc })} options={(["L", "M", "Q", "H"] as const).map((e) => ({ value: e, label: e }))} />
        </Row>
        <Stack label="Margin">
          <Slider label="Margin" min={0} max={8} value={look.margin} onChange={(v) => style({ margin: v })} format={(v) => `${v} dots`} />
        </Stack>
      </Section>
    </MakerShell>
  );
}
