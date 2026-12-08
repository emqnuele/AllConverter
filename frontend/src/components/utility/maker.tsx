// the frame the small makers share (QR codes, favicons, GIFs, collages): a live preview beside its settings,
// with the save and share buttons under the settings, as in the image editor
import { Check, Copy, Download, Share2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { download } from "@/lib/format";
import { canShare, shareFile } from "@/lib/share";

export const btn =
  "press flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[0.82rem] font-medium text-ink-2 hover:border-faint hover:text-ink disabled:pointer-events-none disabled:opacity-40";
export const primary =
  "press flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent px-4 text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40";

export function MakerShell({ preview, children, footer, label }: { preview: ReactNode; children: ReactNode; footer: ReactNode; label: string }) {
  return (
    <section aria-label={label} className="surface mx-auto grid max-w-[64rem] overflow-hidden rounded-[1.6rem] lg:min-h-[36rem] lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="relative flex min-h-[20rem] items-center justify-center bg-sunken/60 p-4 sm:p-6">{preview}</div>
      <aside className="flex min-h-0 flex-col border-t border-line lg:border-t-0 lg:border-l">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2 lg:max-h-[44rem]">{children}</div>
        <div className="border-t border-line px-4 py-3">{footer}</div>
      </aside>
    </section>
  );
}

export function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="border-b border-line py-3 last:border-b-0">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h2 className="text-[0.72rem] font-semibold tracking-[0.06em] text-faint uppercase">{title}</h2>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** Save, and Share where the browser can hand the file to another app (on iOS that is how a picture reaches Photos). */
export function SaveRow({ make, label, disabled, name }: { make: () => Promise<Blob>; label: string; disabled?: boolean; name: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shareable = typeof navigator !== "undefined" && Boolean(navigator.canShare);
  const run = async (share: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const blob = await make();
      if (share && canShare(blob, name)) await shareFile(blob, name, () => download(blob, name));
      else download(blob, name);
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="flex gap-2">
        <button type="button" className={primary} disabled={disabled || busy} onClick={() => void run(false)}>
          <Download className="h-4 w-4" />
          {label}
        </button>
        {shareable && (
          <button type="button" className={`${btn} h-11 w-11 rounded-xl px-0`} disabled={disabled || busy} onClick={() => void run(true)} aria-label="Share" title="Share">
            <Share2 className="h-4 w-4" />
          </button>
        )}
      </div>
      {error && (
        <p className="mt-2 text-[0.78rem] text-bad" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={btn}
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
    >
      {done ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
      {done ? "Copied" : label}
    </button>
  );
}

/** A picture file as a bitmap, svg included, at its natural size (svg without a size gets 1024 pixels). */
export async function loadBitmap(file: Blob): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // svg and the formats only an <img> decodes
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const w = img.naturalWidth || 1024;
      const h = img.naturalHeight || 1024;
      const k = Math.max(1, 1024 / Math.max(w, h));
      return await createImageBitmap(img, { resizeWidth: Math.round(w * k), resizeHeight: Math.round(h * k), resizeQuality: "high" });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export const canvasBlob = (c: HTMLCanvasElement | OffscreenCanvas, type = "image/png", quality?: number): Promise<Blob> =>
  c instanceof OffscreenCanvas
    ? c.convertToBlob({ type, quality })
    : new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("The picture could not be made."))), type, quality));

/** Relative luminance contrast between two hex colours, as WCAG defines it. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const v = hex.replace("#", "");
    const n = v.length === 3 ? v.split("").map((c) => c + c).join("") : v.slice(0, 6);
    const [r, g, bl] = [0, 2, 4].map((i) => {
      const c = parseInt(n.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
