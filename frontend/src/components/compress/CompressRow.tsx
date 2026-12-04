import { AlertCircle, Check, ChevronsLeftRight, Cloud, Download, RotateCw, X } from "lucide-react";
import { m } from "motion/react";
import { memo, useEffect, useRef } from "react";
import { bytes, download, seconds, sizeDelta } from "@/lib/format";
import { useCompress, type Job } from "@/state/compress";
import { Thumb } from "../FileRow";

function Meta({ job }: { job: Job }) {
  if (!job.kind) return <span>Can't compress .{job.ext} files yet</span>;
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
    if (r.kept) return <span className="truncate">{bytes(job.file.size)}, already as small as it gets</span>;
    const delta = sizeDelta(job.file.size, r.blob.size);
    const took = job.finishedAt && job.startedAt ? seconds(job.finishedAt - job.startedAt) : null;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="tabular truncate">
          {bytes(job.file.size)} to {bytes(r.blob.size)}
          {r.ext !== job.ext && ` ${r.ext.toUpperCase()}`}
        </span>
        {delta && <span className={`tabular font-semibold ${delta.startsWith("-") ? "text-ok" : "text-mute"}`}>{delta}</span>}
        {r.missed ? (
          <span className="truncate text-bad">smallest it could go</span>
        ) : (
          took && <span className="tabular hidden text-faint sm:inline">in {took}</span>
        )}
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
  return <span className="tabular">{bytes(job.file.size)}</span>;
}

/** How much of the original is left, drawn under the name once a file is done. */
function Remaining({ job }: { job: Job }) {
  const r = job.result;
  if (!r || r.kept || job.status !== "done") return null;
  const left = Math.min(1, r.blob.size / job.file.size);
  return (
    <div className="mt-1.5 h-1 w-full max-w-[12rem] overflow-hidden rounded-full bg-sunken" aria-hidden>
      <m.div className="h-full rounded-full bg-ok/70" initial={{ width: "100%" }} animate={{ width: `${left * 100}%` }} transition={{ type: "spring", bounce: 0, duration: 0.8 }} />
    </div>
  );
}

function CompressRow({ job, animateLayout, onCompare }: { job: Job; animateLayout: boolean; onCompare(id: string): void }) {
  const remove = useCompress((s) => s.remove);
  const cancel = useCompress((s) => s.cancel);
  const compressOne = useCompress((s) => s.compressOne);
  const requestThumb = useCompress((s) => s.requestThumb);
  const row = useRef<HTMLLIElement>(null);
  const busy = job.status === "running" || job.status === "queued";
  const comparable = job.kind === "image" && job.status === "done" && job.result && !job.result.kept;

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
      exit={{ opacity: 0, x: -12, transition: { duration: 0.18 } }}
      transition={{ type: "spring", bounce: 0, duration: 0.4 }}
      className="row relative"
    >
      {job.status === "running" && (
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-xl">
          <m.div className="h-full bg-accent-soft" initial={{ width: 0 }} animate={{ width: `${job.progress * 100}%` }} transition={{ type: "spring", bounce: 0, duration: 0.5 }} />
        </div>
      )}
      <div className="relative flex items-center gap-3 rounded-xl px-2 py-2 sm:px-3">
        {comparable ? (
          <button type="button" onClick={() => onCompare(job.id)} className="press shrink-0 rounded-[10px]" aria-label={`Compare ${job.file.name} before and after`}>
            <Thumb item={job} />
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
              <span className="hidden items-center gap-1 rounded-md bg-sunken px-1.5 py-0.5 text-[0.7rem] font-medium text-mute sm:inline-flex" title="Compressed on the server, then deleted">
                <Cloud className="h-3 w-3" />
                Server
              </span>
            )}
          </div>
          <Remaining job={job} />
          {busy && <div className="sr-only" role="progressbar" aria-valuenow={Math.round(job.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Compressing ${job.file.name}`} />}
        </div>

        {comparable && (
          <button
            type="button"
            onClick={() => onCompare(job.id)}
            className="press hidden h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken sm:flex"
          >
            <ChevronsLeftRight className="h-3.5 w-3.5" />
            Compare
          </button>
        )}
        {job.status === "done" && job.result && (
          <button
            type="button"
            onClick={() => download(job.result!.url, job.result!.name)}
            className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90"
          >
            <Download className="h-3.5 w-3.5" />
            Save
          </button>
        )}
        {job.status === "error" ? (
          <button type="button" onClick={() => compressOne(job.id)} aria-label={`Retry ${job.file.name}`} className="press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        ) : job.status === "done" ? (
          <span className="hidden h-8 w-8 items-center justify-center text-ok sm:flex" aria-label="Compressed">
            <Check className="h-4 w-4" strokeWidth={2.5} />
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => (busy ? cancel(job.id) : remove(job.id))}
          aria-label={busy ? `Stop compressing ${job.file.name}` : `Remove ${job.file.name}`}
          className="press flex h-8 w-8 items-center justify-center rounded-lg text-faint hover:bg-sunken hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </m.li>
  );
}

export default memo(CompressRow);
