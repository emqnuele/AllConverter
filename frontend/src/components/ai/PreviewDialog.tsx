import { Download, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { pools } from "@/engine";
import { DISPLAYABLE } from "@/engine/compress";
import { categoryOf } from "@/engine/formats";
import { bytes, download } from "@/lib/format";
import { clock } from "@/engine/captions";
import type { AiJob } from "@/state/ai";
import Segmented from "../ui/Segmented";
import { DONE } from "./AiRow";

type Side = "before" | "after";

/** The original as something the page can show; heic and tiff are decoded once by the image worker. */
function useOriginalUrl(job: AiJob | null): string | null {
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
    if (job.tool === "transcribe") return;
    if (categoryOf(job.ext) !== "image" || DISPLAYABLE.has(job.ext)) show(job.file);
    else void pools.image.run((api) => api.preview(job.file, job.ext)).then(show, () => live && setUrl(null));
    return () => {
      live = false;
      setUrl(null);
      if (made) URL.revokeObjectURL(made);
    };
  }, [job]);
  return url;
}

/** One player whose source flips between the original and the cleaned file, keeping its place, so the difference is easy to hear. */
function MediaAB({ before, after, side, video }: { before: string; after: string; side: Side; video: boolean }) {
  const el = useRef<HTMLMediaElement | null>(null);
  const src = side === "before" ? before : after;
  const resume = useRef<{ t: number; playing: boolean } | null>(null);
  useEffect(() => {
    const m = el.current;
    if (!m || m.getAttribute("src") === src) return;
    resume.current = { t: m.currentTime, playing: !m.paused };
    m.src = src;
  }, [src]);
  const onLoaded = () => {
    const m = el.current;
    const r = resume.current;
    if (!m || !r) return;
    m.currentTime = r.t;
    if (r.playing) void m.play().catch(() => {});
    resume.current = null;
  };
  // the source is set by hand above: a src prop would restart playback before its position is read
  const common = { controls: true, onLoadedMetadata: onLoaded, className: "w-full rounded-xl", "data-testid": "preview-media" };
  return video ? (
    <video ref={(n) => void (el.current = n)} playsInline {...common} className="max-h-[60vh] w-full rounded-xl bg-black" />
  ) : (
    <audio ref={(n) => void (el.current = n)} {...common} />
  );
}

export default function PreviewDialog({ job, onClose }: { job: AiJob | null; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  // the last job stays rendered while the sheet animates closed
  const [shown, setShown] = useState<AiJob | null>(null);
  const [side, setSide] = useState<Side>("after");
  const before = useOriginalUrl(shown);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (job) {
      setShown(job);
      setSide("after");
      if (!d.open) d.showModal();
    } else if (d.open) d.close();
  }, [job]);

  const result = shown?.result;
  const video = shown ? categoryOf(shown.ext) === "video" : false;
  const picture = result ? categoryOf(result.ext) === "image" : false;
  const transcript = shown?.tool === "transcribe";
  const afterLabel = shown?.tool ? DONE[shown.tool] : "Result";

  return (
    <dialog
      ref={dialog}
      className="sheet w-[min(100vw-1.5rem,56rem)]"
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && dialog.current.close()}
      aria-label="Before and after"
    >
      {shown && result && (
        <div className="surface flex max-h-[calc(100dvh-1.5rem)] flex-col overflow-hidden rounded-[1.4rem]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-line px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1">
              <p className="truncate text-[0.9rem] font-semibold text-ink" title={result.name}>
                {result.name}
              </p>
              <p className="tabular text-[0.78rem] text-mute">
                {bytes(result.blob.size)} {result.ext.toUpperCase()}
                {result.width && result.height && <span className="ml-2 text-faint">{result.width} × {result.height}</span>}
              </p>
            </div>
            {!transcript && <Segmented
              value={side}
              onChange={(v) => setSide(v as Side)}
              options={[
                { value: "before", label: "Before" },
                { value: "after", label: "After" },
              ]}
            />}
            <button
              type="button"
              onClick={() => download(result.url, result.name)}
              className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              Save
            </button>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto bg-sunken p-3 sm:p-5">
            {transcript ? (
              <ol className="mx-auto max-w-2xl space-y-2 py-2" data-testid="transcript">
                {(result.cues ?? []).map((c, i) => (
                  <li key={i} className="flex gap-3 text-[0.9rem] leading-relaxed">
                    <span className="tabular w-14 shrink-0 pt-0.5 text-[0.78rem] text-faint">{clock(c.start)}</span>
                    <span className="text-ink">{c.text}</span>
                  </li>
                ))}
              </ol>
            ) : picture ? (
              <div className="checker mx-auto w-fit max-w-full overflow-hidden rounded-xl">
                {side === "before" && !before ? (
                  <div className="h-64 w-80 animate-pulse bg-sunken" aria-hidden />
                ) : (
                  <img
                    src={side === "before" ? before! : result.url}
                    alt={side === "before" ? "Original" : afterLabel}
                    className="block max-h-[calc(100dvh-10rem)] max-w-full object-contain"
                    draggable={false}
                    data-testid="preview-image"
                  />
                )}
              </div>
            ) : before ? (
              <div className="mx-auto max-w-2xl space-y-3 py-4">
                <MediaAB before={before} after={result.url} side={side} video={video} />
                <p className="text-center text-[0.8rem] text-mute">Switch between before and after while it plays; it keeps its place.</p>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </dialog>
  );
}
