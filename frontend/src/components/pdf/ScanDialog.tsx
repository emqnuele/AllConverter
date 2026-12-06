import { Camera, Check, ImagePlus, RotateCw, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { FULL_QUAD, applyFilter, detectQuad, loadPhoto, scanPage, warp, type Quad, type ScanFilter } from "@/engine/scan";
import Segmented from "../ui/Segmented";

interface Shot {
  id: string;
  bitmap: ImageBitmap;
  url: string;
  quad: Quad;
  filter: ScanFilter;
  rotate: number;
}

const FILTERS: { value: ScanFilter; label: string }[] = [
  { value: "enhance", label: "Clean" },
  { value: "bw", label: "B&W" },
  { value: "gray", label: "Gray" },
  { value: "original", label: "Photo" },
];

let seq = 0;

/** Four handles over the photo, one per corner of the page. */
function Corners({ shot, onChange }: { shot: Shot; onChange(q: Quad): void }) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<number | null>(null);
  const move = (e: ReactPointerEvent) => {
    if (drag.current === null || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const q = shot.quad.map((p) => ({ ...p })) as Quad;
    q[drag.current] = { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
    onChange(q);
  };
  const pts = shot.quad.map((p) => `${p.x * 100},${p.y * 100}`).join(" ");
  const size = useFit(stage, shot.bitmap.width / shot.bitmap.height);
  return (
    <div ref={stage} className="flex h-full w-full items-center justify-center">
    <div ref={box} className="relative touch-none select-none" style={size} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}>
      <img src={shot.url} alt="" draggable={false} className="h-full w-full rounded-lg object-contain" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
        <defs>
          <mask id="scan-mask">
            <rect width="100" height="100" fill="white" />
            <polygon points={pts} fill="black" />
          </mask>
        </defs>
        <rect width="100" height="100" fill="rgb(0 0 0 / 0.45)" mask="url(#scan-mask)" />
        <polygon points={pts} fill="none" stroke="var(--color-accent)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {shot.quad.map((p, i) => (
        <button
          key={i}
          type="button"
          aria-label={["Top left corner", "Top right corner", "Bottom right corner", "Bottom left corner"][i]}
          onPointerDown={(e) => {
            e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
            drag.current = i;
          }}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 0.02 : 0.005;
            const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
            if (!d) return;
            e.preventDefault();
            const q = shot.quad.map((x) => ({ ...x })) as Quad;
            q[i] = { x: Math.min(1, Math.max(0, p.x + d[0]!)), y: Math.min(1, Math.max(0, p.y + d[1]!)) };
            onChange(q);
          }}
          className="absolute h-7 w-7 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white bg-accent/80 shadow-[0_2px_8px_rgb(0_0_0/0.35)] active:cursor-grabbing"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }}
        />
      ))}
    </div>
    </div>
  );
}

/** The largest box of a given shape that fits its container. */
function useFit(ref: RefObject<HTMLElement | null>, ratio: number) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      setSize(w / h > ratio ? { width: h * ratio, height: h } : { width: w, height: w / ratio });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref, ratio]);
  return size;
}

/** What the page will look like once flattened and cleaned, redrawn as the corners move. */
function Preview({ shot }: { shot: Shot }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const c = applyFilter(warp(shot.bitmap, shot.bitmap.width, shot.bitmap.height, shot.quad, 700), shot.filter);
      const out = ref.current;
      if (!out) return;
      const turn = shot.rotate % 180 !== 0;
      out.width = turn ? c.height : c.width;
      out.height = turn ? c.width : c.height;
      const ctx = out.getContext("2d")!;
      ctx.translate(out.width / 2, out.height / 2);
      ctx.rotate((shot.rotate * Math.PI) / 180);
      ctx.drawImage(c, -c.width / 2, -c.height / 2);
    });
    return () => cancelAnimationFrame(id);
  }, [shot]);
  return <canvas ref={ref} className="mx-auto max-h-full max-w-full rounded-lg bg-white shadow-[0_8px_24px_-8px_rgb(0_0_0/0.35)]" />;
}

/** Camera or gallery photos in, flat page images out, ready to join the PDF. */
export default function ScanDialog({ open, onClose, onDone }: { open: boolean; onClose(): void; onDone(files: File[]): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [shots, setShots] = useState<Shot[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [view, setView] = useState<"corners" | "result">("corners");
  const [saving, setSaving] = useState(false);

  const stop = useCallback(() => {
    setStream((s) => {
      s?.getTracks().forEach((t) => t.stop());
      return null;
    });
  }, []);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
    if (!open) stop();
  }, [open, stop]);

  useEffect(() => {
    if (video.current && stream) {
      video.current.srcObject = stream;
      void video.current.play().catch(() => {});
    }
  }, [stream]);

  useEffect(() => () => stop(), [stop]);

  const addPhoto = async (blob: Blob) => {
    const bitmap = await loadPhoto(blob);
    const shot: Shot = { id: `s${++seq}`, bitmap, url: URL.createObjectURL(blob), quad: detectQuad(bitmap, bitmap.width, bitmap.height), filter: "enhance", rotate: 0 };
    setShots((s) => [...s, shot]);
    setActive(shot.id);
    setView("corners");
  };

  const startCamera = async () => {
    setCamError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false });
      setStream(s);
      setActive(null);
    } catch {
      setCamError("The camera could not be opened. Allow camera access, or pick photos instead.");
    }
  };

  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth;
    c.height = v.videoHeight;
    c.getContext("2d")!.drawImage(v, 0, 0);
    c.toBlob((b) => b && void addPhoto(b), "image/jpeg", 0.92);
  };

  const update = (id: string, patch: Partial<Shot>) => setShots((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  const remove = (id: string) => {
    setShots((s) => {
      const gone = s.find((x) => x.id === id);
      if (gone) URL.revokeObjectURL(gone.url), gone.bitmap.close();
      const rest = s.filter((x) => x.id !== id);
      if (active === id) setActive(rest[rest.length - 1]?.id ?? null);
      return rest;
    });
  };

  const reset = () => {
    shots.forEach((s) => (URL.revokeObjectURL(s.url), s.bitmap.close()));
    setShots([]);
    setActive(null);
  };

  const finish = async () => {
    setSaving(true);
    try {
      const files: File[] = [];
      for (const [i, s] of shots.entries()) {
        const blob = await scanPage(s.bitmap, s.quad, s.filter, s.rotate);
        files.push(new File([blob], `scan-${String(i + 1).padStart(2, "0")}.${blob.type === "image/png" ? "png" : "jpg"}`, { type: blob.type }));
      }
      stop();
      reset();
      onDone(files);
    } finally {
      setSaving(false);
    }
  };

  const shot = shots.find((s) => s.id === active) ?? null;
  const live = Boolean(stream) && !shot;

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Scan pages" className="sheet h-[min(46rem,calc(100dvh-1.5rem))] w-[min(64rem,calc(100vw-1.5rem))] rounded-2xl">
      <div className="popover flex h-full flex-col overflow-hidden rounded-2xl">
        <header className="flex items-center gap-2 border-b border-line px-4 py-3">
          <h2 className="text-[0.98rem] font-semibold tracking-[-0.01em] text-ink">Scan to PDF</h2>
          <span className="text-[0.76rem] text-faint">{shots.length ? `${shots.length} page${shots.length === 1 ? "" : "s"}` : "Photos stay on your device"}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="press ml-auto rounded-lg p-1.5 text-mute hover:bg-sunken hover:text-ink">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="relative min-h-0 flex-1 bg-sunken/60 p-3 sm:p-4">
          {live ? (
            <div className="relative flex h-full items-center justify-center">
              <video ref={video} playsInline muted className="max-h-full max-w-full rounded-xl bg-black" />
              <button type="button" onClick={capture} aria-label="Take photo" className="press absolute bottom-4 left-1/2 flex h-16 w-16 -translate-x-1/2 items-center justify-center rounded-full border-4 border-white bg-white/30 shadow-lg backdrop-blur hover:bg-white/50">
                <span className="h-11 w-11 rounded-full bg-white" />
              </button>
            </div>
          ) : shot ? (
            <div className="flex h-full items-center justify-center">{view === "corners" ? <Corners shot={shot} onChange={(quad) => update(shot.id, { quad })} /> : <Preview shot={shot} />}</div>
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-surface text-ink-2 shadow-sm">
                <Camera className="h-7 w-7" strokeWidth={1.75} />
              </span>
              <p className="max-w-[24rem] text-[0.88rem] text-mute">Photograph each page on a darker surface. The edges are found for you, and you can drag the corners to fix them.</p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => void startCamera()} className="press flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-[0.86rem] font-medium text-canvas">
                  <Camera className="h-4 w-4" /> Use camera
                </button>
                <button type="button" onClick={() => picker.current?.click()} className="press flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-4 text-[0.86rem] font-medium text-ink-2 hover:border-faint">
                  <ImagePlus className="h-4 w-4" /> Pick photos
                </button>
              </div>
              {camError && <p className="text-[0.8rem] text-bad">{camError}</p>}
            </div>
          )}
        </div>

        {shot && (
          <div className="flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
            <Segmented value={view} onChange={(v) => setView(v as "corners" | "result")} options={[{ value: "corners", label: "Corners" }, { value: "result", label: "Result" }]} />
            <Segmented value={shot.filter} onChange={(v) => (update(shot.id, { filter: v as ScanFilter }), setView("result"))} options={FILTERS} />
            <button type="button" onClick={() => (update(shot.id, { rotate: (shot.rotate + 90) % 360 }), setView("result"))} aria-label="Rotate page" className="press rounded-lg p-2 text-mute hover:bg-sunken hover:text-ink">
              <RotateCw className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => update(shot.id, { quad: FULL_QUAD })} className="press rounded-lg px-2 py-1.5 text-[0.78rem] font-medium text-mute hover:bg-sunken hover:text-ink">
              Whole photo
            </button>
            <button type="button" onClick={() => remove(shot.id)} aria-label="Delete page" className="press ml-auto rounded-lg p-2 text-mute hover:bg-sunken hover:text-bad">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}

        <footer className="flex items-center gap-2 border-t border-line px-4 py-3">
          <ul className="scrollbar-none flex min-w-0 flex-1 gap-2 overflow-x-auto">
            {shots.map((s, i) => (
              <li key={s.id}>
                <button type="button" onClick={() => (stop(), setActive(s.id))} aria-label={`Page ${i + 1}`} aria-current={s.id === active} className={`press relative block h-14 w-11 overflow-hidden rounded-md ring-2 ${s.id === active ? "ring-accent" : "ring-transparent"}`}>
                  <img src={s.url} alt="" className="h-full w-full object-cover" />
                  <span className="tabular absolute right-0.5 bottom-0.5 rounded bg-black/60 px-1 text-[0.6rem] font-semibold text-white">{i + 1}</span>
                </button>
              </li>
            ))}
            {shots.length > 0 && (
              <li className="flex gap-1">
                <button type="button" onClick={() => void startCamera()} aria-label="Take another photo" className="press flex h-14 w-11 items-center justify-center rounded-md border border-dashed border-line text-faint hover:text-ink">
                  <Camera className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => picker.current?.click()} aria-label="Add photos" className="press flex h-14 w-11 items-center justify-center rounded-md border border-dashed border-line text-faint hover:text-ink">
                  <ImagePlus className="h-4 w-4" />
                </button>
              </li>
            )}
          </ul>
          <button type="button" disabled={!shots.length || saving} onClick={() => void finish()} className="press flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-accent px-4 text-[0.86rem] font-semibold text-accent-ink disabled:opacity-40">
            <Check className="h-4 w-4" /> {saving ? "Saving…" : `Add ${shots.length || ""} to PDF`}
          </button>
        </footer>
        <input
          ref={picker}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const list = [...(e.target.files ?? [])];
            e.target.value = "";
            stop();
            void (async () => {
              for (const f of list) await addPhoto(f);
            })();
          }}
        />
      </div>
    </dialog>
  );
}
