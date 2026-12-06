import { AlertCircle, Check, Cloud, Cpu, Download, FileAudio, FileText, FileVideo, Image as ImageIcon, RotateCw, Sheet, X } from "lucide-react";
import { m } from "motion/react";
import { memo, useEffect, useRef } from "react";
import { categoryOf } from "@/engine/formats";
import { planFor, targetsFor } from "@/engine/routes";
import { serverSizeError } from "@/engine/server";
import { bytes, download, seconds, sizeDelta } from "@/lib/format";
import { useStore, type Item } from "@/state/store";
import FormatMenu from "./FormatMenu";
import { ROW_EXIT } from "@/lib/rowMotion";
import NextSteps from "./NextSteps";

const ICON = { image: ImageIcon, video: FileVideo, audio: FileAudio, document: FileText, data: Sheet, unknown: FileText };

export function Thumb({ item }: { item: { thumb?: string; ext: string } }) {
  const Icon = ICON[categoryOf(item.ext)];
  return (
    <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-sunken ring-1 ring-line">
      {item.thumb ? (
        item.ext === "pdf" ? (
        <img src={item.thumb} alt="" className="h-[34px] w-auto rounded-[3px] bg-white shadow-[0_1px_3px_rgb(16_24_40/0.18)] ring-1 ring-black/5" draggable={false} />
      ) : (
        <img src={item.thumb} alt="" className="h-full w-full object-cover" draggable={false} />
      )
      ) : (
        <Icon className="h-[18px] w-[18px] text-faint" strokeWidth={1.75} />
      )}
    </div>
  );
}

function Meta({ item, tooLarge }: { item: Item; tooLarge: string | null }) {
  if (item.status === "error") {
    return (
      <span className="flex items-center gap-1.5 text-bad">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{item.error}</span>
      </span>
    );
  }
  if (item.status === "done" && item.result) {
    const delta = sizeDelta(item.file.size, item.result.blob.size);
    const took = item.finishedAt && item.startedAt ? seconds(item.finishedAt - item.startedAt) : null;
    return (
      <span className="flex min-w-0 items-center gap-2">
        <span className="tabular truncate">
          {bytes(item.file.size)} to {bytes(item.result.blob.size)}
        </span>
        {delta && <span className={`tabular font-medium ${delta.startsWith("-") ? "text-ok" : "text-mute"}`}>{delta}</span>}
        {took && <span className="tabular hidden text-faint sm:inline">in {took}</span>}
      </span>
    );
  }
  if (item.status === "running" || item.status === "queued") {
    return (
      <span className="flex items-center gap-2">
        <span className="tabular font-medium text-accent">{item.status === "queued" ? "Waiting" : `${Math.round(item.progress * 100)}%`}</span>
        <span className="truncate">{item.stage === "waiting" ? "" : item.stage}</span>
      </span>
    );
  }
  if (tooLarge) {
    return (
      <span className="flex items-center gap-1.5 text-bad">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate" title={tooLarge}>{tooLarge}</span>
      </span>
    );
  }
  return <span className="tabular">{bytes(item.file.size)}</span>;
}

function EngineTag({ item }: { item: Item }) {
  if (!item.engine || item.status === "idle") return null;
  const server = item.engine === "server";
  return (
    <span
      className={`hidden items-center gap-1 rounded-md px-1.5 py-0.5 text-[0.7rem] font-medium sm:inline-flex ${server ? "bg-sunken text-mute" : "bg-accent-soft text-accent"}`}
      title={server ? "Converted on the server, then deleted" : "Converted on this device, never uploaded"}
    >
      {server ? <Cloud className="h-3 w-3" /> : <Cpu className="h-3 w-3" />}
      {server ? "Server" : "On device"}
    </span>
  );
}

function FileRow({ item, animateLayout }: { item: Item; animateLayout: boolean }) {
  const caps = useStore((s) => s.caps);
  const allowServer = useStore((s) => s.allowServer);
  const setTarget = useStore((s) => s.setTarget);
  const remove = useStore((s) => s.remove);
  const cancel = useStore((s) => s.cancel);
  const convertOne = useStore((s) => s.convertOne);
  const requestThumb = useStore((s) => s.requestThumb);
  const row = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const el = row.current;
    if (!el || item.thumb) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        requestThumb(item.id);
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [item.id, item.thumb, requestThumb]);

  const { local, server } = targetsFor(item.ext, caps);
  const busy = item.status === "running" || item.status === "queued";
  const unsupported = !local.length && !server.length;
  // only conversions that can't run on this device are flagged up front; the rest may never reach the server
  const onlyOnServer = item.target !== null && planFor(item.ext, item.target, caps)?.engine === "server";
  const tooLarge = onlyOnServer ? serverSizeError(item.file.size, caps?.max_file_size ?? null) : null;

  return (
    <m.li
      ref={row}
      layout={animateLayout ? "position" : false}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={ROW_EXIT}
      transition={{ type: "spring", bounce: 0, duration: 0.4 }}
      className="row relative"
    >
      {busy && item.status === "running" && (
        // the clip keeps a small fill flush with the row's corners instead of a floating pill
        <div aria-hidden className="absolute inset-0 overflow-hidden rounded-xl">
          <m.div
            className="h-full bg-accent-soft"
            initial={{ width: 0 }}
            animate={{ width: `${item.progress * 100}%` }}
            transition={{ type: "spring", bounce: 0, duration: 0.5 }}
          />
        </div>
      )}
      <div className="relative flex items-center gap-3 rounded-xl px-2 py-2 sm:px-3">
        <Thumb item={item} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[0.88rem] font-medium text-ink" title={item.file.name}>
            {item.file.name}
          </p>
          <div className="mt-0.5 flex items-center gap-2 text-[0.76rem] text-mute">
            <Meta item={item} tooLarge={tooLarge} />
            <EngineTag item={item} />
          </div>
          {busy && (
            <div className="sr-only" role="progressbar" aria-valuenow={Math.round(item.progress * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={`Converting ${item.file.name}`} />
          )}
        </div>

        {unsupported ? (
          <span className="text-[0.76rem] text-faint">Not supported</span>
        ) : item.status === "done" && item.result ? (
          <>
            <span className="hidden text-[0.8rem] font-semibold text-ink-2 sm:inline">.{item.target}</span>
            <button
              type="button"
              onClick={() => download(item.result!.url, item.result!.name)}
              className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90"
            >
              <Download className="h-3.5 w-3.5" />
              Save
            </button>
            <NextSteps blob={item.result.blob} name={item.result.name} from="convert" />
          </>
        ) : (
          <FormatMenu value={item.target} local={local} server={server} serverAvailable={allowServer && Boolean(caps)} onChange={(t) => setTarget(item.id, t)} disabled={busy} label={item.file.name} />
        )}

        {item.status === "error" ? (
          <button type="button" onClick={() => convertOne(item.id)} aria-label={`Retry ${item.file.name}`} className="press flex h-8 w-8 items-center justify-center rounded-lg text-mute hover:bg-sunken hover:text-ink">
            <RotateCw className="h-3.5 w-3.5" />
          </button>
        ) : item.status === "done" ? (
          <span className="flex h-8 w-8 items-center justify-center text-ok" aria-label="Converted">
            <Check className="h-4 w-4" strokeWidth={2.5} />
          </span>
        ) : null}
        <button
          type="button"
          onClick={() => (busy ? cancel(item.id) : remove(item.id))}
          aria-label={busy ? `Stop converting ${item.file.name}` : `Remove ${item.file.name}`}
          className="press flex h-8 w-8 items-center justify-center rounded-lg text-faint hover:bg-sunken hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </m.li>
  );
}

export default memo(FileRow);
