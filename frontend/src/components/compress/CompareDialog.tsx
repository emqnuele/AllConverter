import { ChevronsLeftRight, Download, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { pools } from "@/engine";
import { DISPLAYABLE } from "@/engine/compress";
import { bytes, download, sizeDelta } from "@/lib/format";
import type { Job } from "@/state/compress";
import Segmented from "../ui/Segmented";

const clamp = (v: number) => Math.min(100, Math.max(0, v));

/** The original as something an img tag can show; heic and tiff are decoded once by the image worker. */
function useOriginalUrl(job: Job | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!job) return;
    let live = true;
    let made: string | null = null;
    const show = (blob: Blob) => {
      made = URL.createObjectURL(blob);
      if (live) setUrl(made);
      else URL.revokeObjectURL(made);
    };
    if (DISPLAYABLE.has(job.ext)) show(job.file);
    else void pools.image.run((api) => api.preview(job.file, job.ext)).then(show, () => live && setUrl(null));
    return () => {
      live = false;
      setUrl(null);
      if (made) URL.revokeObjectURL(made);
    };
  }, [job]);
  return url;
}

export default function CompareDialog({ job, onClose }: { job: Job | null; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "split" | "pan"; x: number; y: number; left: number; top: number } | null>(null);
  // the last job stays rendered while the sheet animates closed
  const [shown, setShown] = useState<Job | null>(null);
  const [pos, setPos] = useState(50);
  const [zoom, setZoom] = useState<"fit" | "actual">("fit");
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [handleTop, setHandleTop] = useState<number | null>(null);
  const before = useOriginalUrl(shown);
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (job) {
      setShown(job);
      setPos(50);
      setZoom("fit");
      setNatural(null);
      if (!d.open) d.showModal();
    } else if (d.open) d.close();
  }, [job]);

  const result = shown?.result;
  const ratio = natural ? natural.w / natural.h : (result?.width && result?.height ? result.width / result.height : 4 / 3);

  const placeHandle = () => {
    const s = scroller.current;
    if (s && zoom === "actual") setHandleTop(s.scrollTop + s.clientHeight / 2);
    else setHandleTop(null);
  };
  useLayoutEffect(() => {
    const s = scroller.current;
    // zooming in lands on the divider, where the eye already is, not on the top left corner
    if (s && zoom === "actual" && natural) {
      s.scrollLeft = (natural.w * posRef.current) / 100 - s.clientWidth / 2;
      s.scrollTop = (natural.h - s.clientHeight) / 2;
    }
    placeHandle();
  }, [zoom, natural]);

  const splitAt = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    setPos(clamp(((clientX - r.left) / r.width) * 100));
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const onHandle = (e.target as Element).closest("[data-handle]");
    const s = scroller.current!;
    // zoomed in, a drag away from the handle pans like any image viewer
    const mode = zoom === "actual" && !onHandle ? "pan" : "split";
    drag.current = { mode, x: e.clientX, y: e.clientY, left: s.scrollLeft, top: s.scrollTop };
    if (mode === "split") splitAt(e.clientX);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    if (d.mode === "split") splitAt(e.clientX);
    else {
      scroller.current!.scrollLeft = d.left - (e.clientX - d.x);
      scroller.current!.scrollTop = d.top - (e.clientY - d.y);
    }
  };
  const up = () => (drag.current = null);

  const keys = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 2;
    const next = e.key === "ArrowLeft" ? pos - step : e.key === "ArrowRight" ? pos + step : e.key === "Home" ? 0 : e.key === "End" ? 100 : null;
    if (next === null) return;
    e.preventDefault();
    setPos(clamp(next));
  };

  const delta = shown && result ? sizeDelta(shown.file.size, result.blob.size) : null;
  const label = "absolute top-3 z-10 rounded-md bg-black/55 px-2 py-1 text-[0.72rem] font-medium text-white backdrop-blur-sm";

  return (
    <dialog
      ref={dialog}
      className="sheet w-[min(100vw-1.5rem,72rem)]"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-label={shown ? `Compare ${shown.file.name} before and after` : "Compare"}
    >
      {shown && result && (
        <div className="surface flex max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden rounded-[1.4rem]">
          <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2.5 border-b border-line px-4 py-3 sm:flex sm:gap-x-4 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.9rem] font-semibold text-ink" title={shown.file.name}>
                {shown.file.name}
              </p>
              <p className="tabular text-[0.78rem] text-mute">
                {bytes(shown.file.size)} to {bytes(result.blob.size)}
                {delta && <span className={`ml-2 whitespace-nowrap font-semibold ${delta.startsWith("-") ? "text-ok" : "text-mute"}`}>{delta}</span>}
                {result.width && result.height && <span className="ml-2 hidden text-faint sm:inline">{result.width} × {result.height}</span>}
              </p>
            </div>
            {/* on phones the controls take their own row so the name and sizes keep the full width */}
            <div className="order-last col-span-2 flex items-center justify-between gap-2 sm:order-none">
              <Segmented
                value={zoom}
                onChange={(v) => setZoom(v as "fit" | "actual")}
                options={[
                  { value: "fit", label: "Fit" },
                  { value: "actual", label: "Actual size" },
                ]}
              />
              <button
                type="button"
                onClick={() => download(result.url, result.name)}
                className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90"
              >
                <Download className="h-3.5 w-3.5" />
                Save
              </button>
            </div>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="relative min-h-0 flex-1 bg-sunken">
            <span className={`${label} left-3`}>Original</span>
            <span className={`${label} right-3`}>Compressed{result.ext !== shown.ext ? `, ${result.ext.toUpperCase()}` : ""}</span>
            <div ref={scroller} onScroll={placeHandle} className={`h-full max-h-[calc(100dvh-7.5rem)] ${zoom === "actual" ? "overflow-auto" : "overflow-hidden p-3 sm:p-5"}`}>
              <div
                ref={box}
                onPointerDown={down}
                onPointerMove={move}
                onPointerUp={up}
                onPointerCancel={up}
                onDoubleClick={() => setZoom((z) => (z === "fit" ? "actual" : "fit"))}
                className={`checker relative mx-auto touch-none select-none ${zoom === "actual" ? "cursor-grab active:cursor-grabbing" : "cursor-ew-resize"}`}
                style={
                  zoom === "actual" && natural
                    ? { width: natural.w, height: natural.h }
                    : { aspectRatio: ratio, width: `min(100%, calc((100dvh - 10.5rem) * ${ratio}))` }
                }
              >
                {before ? (
                  <img src={before} alt="Original" draggable={false} onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} className="absolute inset-0 h-full w-full" />
                ) : (
                  <div className="absolute inset-0 animate-pulse bg-sunken" aria-hidden />
                )}
                <img src={result.url} alt="Compressed" draggable={false} className="absolute inset-0 h-full w-full" style={{ clipPath: `inset(0 0 0 ${pos}%)` }} />
                <div className="pointer-events-none absolute inset-y-0 w-0" style={{ left: `${pos}%` }}>
                  <div className="absolute inset-y-0 -left-px w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.15),0_0_12px_rgb(0_0_0/0.25)]" />
                  <div
                    data-handle
                    role="slider"
                    tabIndex={0}
                    aria-label="Divider between original and compressed"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(pos)}
                    onKeyDown={keys}
                    className="pointer-events-auto absolute -left-[18px] flex h-9 w-9 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full bg-white text-[#121620] shadow-[0_2px_10px_rgb(0_0_0/0.3)]"
                    style={{ top: handleTop ?? "50%" }}
                  >
                    <ChevronsLeftRight className="h-4 w-4" strokeWidth={2.25} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
