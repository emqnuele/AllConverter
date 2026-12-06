import { AlertCircle, Check, Cloud, Download, Eye, RotateCw, X } from "lucide-react";
import { m } from "motion/react";
import { memo, useEffect, useRef } from "react";
import { bytes, download, seconds } from "@/lib/format";
import { useAi, type AiJob } from "@/state/ai";
import { Thumb } from "../FileRow";
import { ROW_EXIT } from "@/lib/rowMotion";
import NextSteps from "../NextSteps";

const VERB = { cutout: "Removing background", denoise: "Removing noise" } as const;

function Meta({ job }: { job: AiJob }) {
  if (!job.tool) return <span>AI tools take photos, audio and video, not .{job.ext} files</span>;
  if (job.status === "error") {
    return (
      <span className="flex min-w-0 items-center gap-1.5 text-bad">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{job.error}</span>
      </span>
    );
  }
  if (job.status === "done" && job.result) {
    const r = job.result;
    const took = job.finishedAt && job.startedAt ? seconds(job.finishedAt - job.startedAt) : null;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="tabular truncate">
          {job.tool === "cutout" ? "Background removed" : "Noise removed"}, {bytes(r.blob.size)} {r.ext.toUpperCase()}
        </span>
        {took && <span className="tabular hidden text-faint sm:inline">in {took}</span>}
      </span>
    );
  }
  if (job.status === "running" || job.status === "queued") {
    return (
      <span className="flex items-center gap-2">
        <span className="tabular font-medium text-accent">{job.status === "queued" ? "Waiting" : `${Math.round(job.progress * 100)}%`}</span>
        <span className="truncate">{job.stage === "waiting" ? "" : job.stage}</span>
      </span>
    );
  }
  return (
    <span className="tabular truncate">
      {bytes(job.file.size)} <span className="text-faint">· {job.tool === "cutout" ? "remove background" : "remove noise"}</span>
    </span>
  );
}

function AiRow({ job, animateLayout, onPreview }: { job: AiJob; animateLayout: boolean; onPreview(id: string): void }) {
  const remove = useAi((s) => s.remove);
  const cancel = useAi((s) => s.cancel);
  const runOne = useAi((s) => s.runOne);
  const requestThumb = useAi((s) => s.requestThumb);
  const row = useRef<HTMLLIElement>(null);
  const busy = job.status === "running" || job.status === "queued";
  const done = job.status === "done" && job.result;

  useEffect(() => {
    const el = row.current;
    if (!el || job.thumb) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        requestThumb(job.id);
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [job.id, job.thumb, requestThumb]);

  return (
    <m.li
      ref={row}
      layout={animateLayout ? "position" : false}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={ROW_EXIT}
      transition={{ type: "spring", bounce: 0, duration: 0.4 }}
      className="row relative"
      data-testid="ai-row"
      data-status={job.status}
    >
      {job.status === "running" && (
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-xl">
          <m.div className="h-full bg-accent-soft" initial={{ width: 0 }} animate={{ width: `${job.progress * 100}%` }} transition={{ type: "spring", bounce: 0, duration: 0.5 }} />
        </div>
      )}
      <div className="relative flex items-center gap-3 rounded-xl px-2 py-2 sm:px-3">
        {done ? (
          <button type="button" onClick={() => onPreview(job.id)} className="press shrink-0 rounded-[10px]" aria-label={`Preview ${job.file.name} before and after`}>
            {job.tool === "cutout" ? (
              // a finished cutout shows itself, over the checkerboard that marks transparency
              <span className="checker flex h-11 w-11 items-center justify-center overflow-hidden rounded-[10px] ring-1 ring-line">
                <img src={job.result!.url} alt="" className="h-full w-full object-contain" draggable={false} />
              </span>
            ) : (
              <Thumb item={job} />
            )}
          </button>
        ) : (
          <Thumb item={job} />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.88rem] font-medium text-ink" title={job.file.name}>
            {job.file.name}
          </p>
          <div className="mt-0.5 flex items-center gap-2 text-[0.76rem] text-mute">
            <Meta job={job} />
            {job.engine === "server" && (
              <span className="hidden items-center gap-1 rounded-md bg-sunken px-1.5 py-0.5 text-[0.7rem] font-medium text-mute sm:inline-flex" title="Processed on the server, then deleted">
                <Cloud className="h-3 w-3" />
                Server
              </span>
            )}
          </div>
          {busy && job.tool && (
            <div className="sr-only" role="progressbar" aria-valuenow={Math.round(job.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`${VERB[job.tool]} from ${job.file.name}`} />
          )}
        </div>

        {done && (
          <>
            <button type="button" onClick={() => onPreview(job.id)} className="press hidden h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken sm:flex">
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={() => download(job.result!.url, job.result!.name)}
              className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              Save
            </button>
            <NextSteps blob={job.result!.blob} name={job.result!.name} from="ai" />
          </>
        )}
        {job.status === "error" ? (
          <button type="button" onClick={() => runOne(job.id)} aria-label={`Retry ${job.file.name}`} className="press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        ) : job.status === "done" ? (
          <span className="hidden h-8 w-8 items-center justify-center text-ok sm:flex" aria-label="Done">
            <Check className="h-4 w-4" strokeWidth={2.5} />
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => (busy ? cancel(job.id) : remove(job.id))}
          aria-label={busy ? `Stop ${job.file.name}` : `Remove ${job.file.name}`}
          className="press flex h-8 w-8 items-center justify-center rounded-lg text-faint hover:bg-sunken hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </m.li>
  );
}

export default memo(AiRow);
