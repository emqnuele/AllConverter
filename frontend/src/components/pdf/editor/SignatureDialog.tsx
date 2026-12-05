import "@fontsource/dancing-script/latin-600.css";
import "@fontsource/great-vibes/latin-400.css";
import "@fontsource/caveat/latin-600.css";
import { ImagePlus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import Segmented from "../../ui/Segmented";
import Toggle from "../../ui/Toggle";
import type { PdfImage } from "../panels/images";
import { pickImage } from "../panels/images";

const STORE = "ac:signatures";
const INK = [
  { value: "#111827", label: "Black" },
  { value: "#1d3fae", label: "Blue" },
];
const HANDS = [
  { family: '"Dancing Script"', weight: 600 },
  { family: '"Great Vibes"', weight: 400 },
  { family: "Caveat", weight: 600 },
];

export interface SavedSignature {
  id: string;
  url: string;
}

async function asImage(blob: Blob): Promise<PdfImage> {
  const bmp = await createImageBitmap(blob);
  const img = { data: blob, type: "png" as const, width: bmp.width, height: bmp.height, url: URL.createObjectURL(blob) };
  bmp.close();
  return img;
}

export async function signatureFromUrl(url: string): Promise<PdfImage> {
  return asImage(await (await fetch(url)).blob());
}

/** Signatures stay in this browser only, so returning visitors don't have to draw them again. */
export function useSavedSignatures() {
  const [list, setList] = useState<SavedSignature[]>([]);
  useEffect(() => {
    try {
      setList(JSON.parse(localStorage.getItem(STORE) ?? "[]"));
    } catch {
      setList([]);
    }
  }, []);
  const write = (next: SavedSignature[]) => {
    setList(next);
    try {
      localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // a full or blocked storage only costs the convenience of reuse
    }
  };
  const save = (url: string) => write([{ id: crypto.randomUUID(), url }, ...list].slice(0, 6));
  const forget = (id: string) => write(list.filter((s) => s.id !== id));
  return { list, save, forget };
}

/** Crops a canvas to its ink, so the signature can be placed and sized by what is actually drawn. */
function trimmed(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob | null> {
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  const { width: w, height: h } = canvas;
  const d = c.getImageData(0, 0, w, h).data;
  let [l, t, r, b] = [w, h, -1, -1];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3]! > 8) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (y < t) t = y;
        if (y > b) b = y;
      }
  if (r < 0) return Promise.resolve(null);
  const pad = 6;
  l = Math.max(0, l - pad);
  t = Math.max(0, t - pad);
  r = Math.min(w - 1, r + pad);
  b = Math.min(h - 1, b + pad);
  const out = new OffscreenCanvas(r - l + 1, b - t + 1);
  out.getContext("2d")!.drawImage(canvas as CanvasImageSource, l, t, r - l + 1, b - t + 1, 0, 0, r - l + 1, b - t + 1);
  return out.convertToBlob({ type: "image/png" });
}

function DrawPad({ ink, onReady }: { ink: string; onReady(fn: (() => Promise<Blob | null>) | null): void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number; mx: number; my: number } | null>(null);
  const [empty, setEmpty] = useState(true);

  // the pad mounts before the dialog opens, when it has no size yet, so it is sized whenever layout gives it one
  useEffect(() => {
    const c = canvas.current!;
    const fit = () => {
      const k = Math.min(3, devicePixelRatio || 1);
      const w = Math.round(c.clientWidth * k);
      const h = Math.round(c.clientHeight * k);
      if (!w || !h || (w === c.width && h === c.height)) return;
      // resizing wipes a canvas, so strokes already drawn are carried over
      const prior = c.width && c.height ? new OffscreenCanvas(c.width, c.height) : null;
      prior?.getContext("2d")!.drawImage(c, 0, 0);
      c.width = w;
      c.height = h;
      if (prior) c.getContext("2d")!.drawImage(prior, 0, 0, w, h);
    };
    const ro = new ResizeObserver(fit);
    ro.observe(c);
    return () => ro.disconnect();
  }, []);

  useEffect(() => onReady(empty ? null : () => trimmed(canvas.current!)), [empty, onReady]);

  const at = (e: PointerEvent) => {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  };
  const down = (e: PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = at(e);
    last.current = { ...p, mx: p.x, my: p.y };
    const ctx = canvas.current!.getContext("2d")!;
    ctx.fillStyle = ink;
    ctx.beginPath();
    ctx.arc(p.x, p.y, canvas.current!.width / 260, 0, Math.PI * 2);
    ctx.fill();
    setEmpty(false);
  };
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    const l = last.current;
    if (!l) return;
    const p = at(e);
    const ctx = canvas.current!.getContext("2d")!;
    const mx = (l.x + p.x) / 2;
    const my = (l.y + p.y) / 2;
    // pressure from pens thickens the stroke; mice and fingers report 0.5
    ctx.lineWidth = (canvas.current!.width / 150) * (0.6 + (e.pressure || 0.5) * 0.8);
    ctx.strokeStyle = ink;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(l.mx, l.my);
    ctx.quadraticCurveTo(l.x, l.y, mx, my);
    ctx.stroke();
    last.current = { ...p, mx, my };
  };
  const up = () => (last.current = null);
  const clear = () => {
    const c = canvas.current!;
    c.getContext("2d")!.clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  };

  return (
    <div className="relative">
      <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="aspect-[3/1] w-full touch-none rounded-xl bg-white ring-1 ring-line" aria-label="Signature pad" />
      <div className="pointer-events-none absolute right-6 bottom-[22%] left-6 border-b border-dashed border-line" />
      {empty ? (
        <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-[0.86rem] text-faint">Sign here with your mouse, finger or pen</p>
      ) : (
        <button type="button" onClick={clear} className="press absolute top-2 right-2 rounded-md px-2 py-1 text-[0.74rem] font-medium text-mute hover:bg-sunken hover:text-ink">
          Clear
        </button>
      )}
    </div>
  );
}

function TypePad({ ink, initial, onReady }: { ink: string; initial: string; onReady(fn: (() => Promise<Blob | null>) | null): void }) {
  const [name, setName] = useState(initial);
  const [hand, setHand] = useState(0);
  useEffect(() => {
    if (!name.trim()) return onReady(null);
    onReady(async () => {
      const h = HANDS[hand]!;
      const font = `${h.weight} 120px ${h.family}`;
      await document.fonts.load(font, name);
      const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
      probe.font = font;
      const w = Math.ceil(probe.measureText(name).width) + 80;
      const c = new OffscreenCanvas(w, 220);
      const ctx = c.getContext("2d")!;
      ctx.font = font;
      ctx.fillStyle = ink;
      ctx.fillText(name, 40, 150);
      return trimmed(c);
    });
  }, [name, hand, ink, onReady]);
  return (
    <div className="space-y-3">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" maxLength={60} autoFocus className="h-10 w-full rounded-lg border border-line bg-surface px-3 text-[0.9rem] focus:border-accent" aria-label="Your name" />
      <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Handwriting style">
        {HANDS.map((h, i) => (
          <button
            key={h.family}
            type="button"
            role="radio"
            aria-checked={hand === i}
            onClick={() => setHand(i)}
            className={`press flex h-20 items-center justify-center overflow-hidden rounded-xl bg-white px-3 text-[1.9rem] ring-1 ${hand === i ? "ring-2 ring-accent" : "ring-line hover:ring-faint"}`}
            style={{ fontFamily: h.family, fontWeight: h.weight, color: ink }}
          >
            <span className="truncate">{name || "Your name"}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function UploadPad({ onReady }: { onReady(fn: (() => Promise<Blob | null>) | null): void }) {
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [clean, setClean] = useState(true);
  const render = useCallback(async () => {
    if (!bitmap) return null;
    const k = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const c = new OffscreenCanvas(Math.round(bitmap.width * k), Math.round(bitmap.height * k));
    const ctx = c.getContext("2d")!;
    ctx.drawImage(bitmap, 0, 0, c.width, c.height);
    if (clean) {
      // paper turns transparent and ink keeps its colour, so a photo of a signature sits on any page
      const px = ctx.getImageData(0, 0, c.width, c.height);
      const d = px.data;
      for (let i = 0; i < d.length; i += 4) {
        const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
        d[i + 3] = Math.round(Math.min(1, Math.max(0, (205 - lum) / 90)) * d[i + 3]!);
      }
      ctx.putImageData(px, 0, 0);
    }
    return trimmed(c);
  }, [bitmap, clean]);
  useEffect(() => {
    onReady(bitmap ? render : null);
    let live = true;
    let url: string | null = null;
    void render().then((b) => {
      if (!b || !live) return;
      url = URL.createObjectURL(b);
      setPreview(url);
    });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [bitmap, render, onReady]);
  return bitmap ? (
    <div className="space-y-3">
      <div className="checker flex aspect-[3/1] items-center justify-center rounded-xl p-4 ring-1 ring-line">{preview && <img src={preview} alt="Uploaded signature" className="max-h-full max-w-full" />}</div>
      <div className="flex items-center justify-between">
        <span className="text-[0.84rem] text-ink-2">Remove the paper background</span>
        <Toggle checked={clean} onChange={setClean} label="Remove the paper background" />
      </div>
    </div>
  ) : (
    <button
      type="button"
      onClick={async () => {
        const f = await pickImage();
        if (f) setBitmap(await createImageBitmap(f).catch(() => null));
      }}
      className="press flex aspect-[3/1] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line text-[0.86rem] text-mute hover:border-faint hover:text-ink"
    >
      <ImagePlus className="h-5 w-5" />
      Choose a photo or scan of your signature
    </button>
  );
}

export default function SignatureDialog({ open, title, initial, onClose, onDone }: { open: boolean; title: string; initial: string; onClose(): void; onDone(img: PdfImage, remember: boolean): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<"draw" | "type" | "upload">("draw");
  const [ink, setInk] = useState(INK[0]!.value);
  const [remember, setRemember] = useState(true);
  const [ready, setReady] = useState<{ fn: () => Promise<Blob | null> } | null>(null);
  const onReady = useCallback((fn: (() => Promise<Blob | null>) | null) => setReady(fn ? { fn } : null), []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);

  const done = async () => {
    const blob = await ready?.fn();
    if (!blob) return;
    onDone(await asImage(blob), remember);
  };

  return (
    <dialog ref={dialog} className="sheet w-[min(100vw-1.5rem,36rem)]" onClose={onClose} onClick={(e) => e.target === dialog.current && dialog.current.close()} aria-label={title}>
      {open && (
        <div className="surface rounded-[1.4rem] p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[1rem] font-semibold text-ink">{title}</h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <Segmented
              value={tab}
              onChange={(v) => {
                setTab(v as typeof tab);
                setReady(null);
              }}
              options={[
                { value: "draw", label: "Draw" },
                { value: "type", label: "Type" },
                { value: "upload", label: "Upload" },
              ]}
            />
            {tab !== "upload" && (
              <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Ink colour">
                {INK.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    role="radio"
                    aria-checked={ink === c.value}
                    aria-label={c.label}
                    onClick={() => setInk(c.value)}
                    className={`press h-6 w-6 rounded-full ${ink === c.value ? "outline-2 outline-offset-2 outline-accent" : ""}`}
                    style={{ background: c.value }}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="mt-4">
            {tab === "draw" && <DrawPad ink={ink} onReady={onReady} />}
            {tab === "type" && <TypePad ink={ink} initial={initial} onReady={onReady} />}
            {tab === "upload" && <UploadPad onReady={onReady} />}
          </div>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2.5 text-[0.82rem] text-mute">
              <Toggle checked={remember} onChange={setRemember} label="Remember in this browser" />
              Remember in this browser
            </label>
            <button type="button" onClick={() => void done()} disabled={!ready} className="press h-10 rounded-xl bg-accent px-5 text-[0.88rem] font-semibold text-accent-ink hover:opacity-90 disabled:opacity-40">
              Use signature
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
