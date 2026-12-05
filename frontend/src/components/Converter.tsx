import { ChevronDown, Cloud, FolderOpen, Plus, ShieldCheck, Upload } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useMemo, useRef, useState } from "react";
import { HINT, LABEL } from "@/engine/formats";
import { commonTargets, targetsFor } from "@/engine/routes";
import { bytes, download } from "@/lib/format";
import { useStore } from "@/state/store";
import FileRow from "./FileRow";
import OptionsPanel from "./OptionsPanel";
import AutoHeight from "./ui/AutoHeight";
import Reveal from "./ui/Reveal";

const spring = { type: "spring", bounce: 0, duration: 0.45 } as const;

export function useFilePickers({ onFiles }: { onFiles(files: File[]): void }) {
  const files = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    // folder picks include system files such as .DS_Store
    const picked = [...(e.target.files ?? [])].filter((f) => !f.name.startsWith("."));
    if (picked.length) onFiles(picked);
    e.target.value = "";
  };
  return {
    pickFiles: () => files.current?.click(),
    pickFolder: () => folder.current?.click(),
    inputs: (
      <>
        <input ref={files} type="file" multiple hidden onChange={take} />
        <input ref={folder} type="file" hidden onChange={take} {...{ webkitdirectory: "", directory: "" }} />
      </>
    ),
  };
}

/** Paste is only worth mentioning where there is a keyboard; the key depends on the platform. */
export function EmptyState({
  dragging,
  onPick,
  onFolder,
  verb = "convert",
  note = "Converted on your device whenever possible",
}: {
  dragging: boolean;
  onPick(): void;
  onFolder(): void;
  verb?: string;
  note?: string;
}) {
  return (
    <m.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.12 } }} transition={{ duration: 0.2 }}>
      <button
        type="button"
        onClick={onPick}
        className="group flex w-full flex-col items-center px-6 pt-14 pb-10 text-center outline-none sm:pt-16"
        aria-label={`Choose files to ${verb}`}
      >
        <m.span
          animate={{ y: dragging ? -6 : 0, scale: dragging ? 1.06 : 1 }}
          transition={{ type: "spring", bounce: 0.25, duration: 0.4 }}
          className={`flex h-20 w-20 items-center justify-center rounded-[22px] transition-colors duration-200 ${dragging ? "bg-accent text-accent-ink" : "bg-sunken text-ink-2 group-hover:text-ink"}`}
        >
          <Upload className="h-7 w-7" strokeWidth={1.75} />
        </m.span>
        <span className="mt-7 text-[1.05rem] font-semibold tracking-[-0.01em] text-ink">{dragging ? "Drop to add" : "Drag & drop your files here"}</span>
        {/* chosen by css, so the prerendered page shows each device its own words from the first paint */}
        <span className="mt-1.5 text-[0.88rem] text-mute">
          <span className="pointer-fine:hidden">or browse your files</span>
          <span className="hidden pointer-fine:inline">
            or click to browse, or paste with <span className="mac:hidden">Ctrl+V</span>
            <span className="hidden mac:inline">⌘V</span>
          </span>
        </span>
      </button>
      <div className="flex flex-col items-center gap-y-2.5 px-6 pb-9 text-center text-[0.78rem] text-faint sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-5">
        <button type="button" onClick={onFolder} className="press flex items-center gap-1.5 rounded-md hover:text-ink-2">
          <FolderOpen className="h-3.5 w-3.5" />
          Add a whole folder
        </button>
        {/* the icon rides inline, so a note that wraps on a phone stays centred under the button instead of hanging off its icon */}
        <span className="max-w-[17rem] text-balance sm:max-w-none">
          <ShieldCheck className="mr-1.5 -mt-0.5 inline h-3.5 w-3.5 align-middle" />
          {note}
        </span>
      </div>
    </m.div>
  );
}

function TargetChips() {
  const items = useStore((s) => s.items);
  const caps = useStore((s) => s.caps);
  const setTargetForAll = useStore((s) => s.setTargetForAll);
  const exts = useMemo(() => [...new Set(items.map((i) => i.ext))], [items]);
  const common = useMemo(() => commonTargets(exts, caps), [exts, caps]);
  const localEverywhere = new Set(common.filter((t) => exts.every((e) => targetsFor(e, caps).local.includes(t))));
  const allSame = items.length > 0 && items.every((i) => i.target === items[0]!.target) ? items[0]!.target : null;
  if (!common.length) return <p className="px-1 text-[0.8rem] text-mute">These files have no format in common. Pick a format on each row.</p>;
  const sorted = [...common].sort((a, b) => Number(localEverywhere.has(b)) - Number(localEverywhere.has(a)));
  return (
    <div>
      <p className="mb-2 px-1 text-[0.8rem] font-medium text-ink-2">Convert everything to</p>
      <div className="scrollbar-none scroll-fade -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {sorted.map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTargetForAll(t)}
            aria-pressed={allSame === t}
            title={HINT[t]}
            className={`press flex shrink-0 items-center gap-1 rounded-lg border px-3 py-1.5 text-[0.8rem] font-semibold ${
              allSame === t ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-ink-2 hover:border-faint"
            }`}
          >
            {LABEL[t] ?? t.toUpperCase()}
            {!localEverywhere.has(t) && <Cloud className="h-3 w-3 opacity-60" aria-label="uses the server" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function ActionBar() {
  const items = useStore((s) => s.items);
  const convertAll = useStore((s) => s.convertAll);
  const clear = useStore((s) => s.clear);
  const [zipProgress, setZipProgress] = useState<number | null>(null);
  const pending = items.filter((i) => (i.status === "idle" || i.status === "error") && i.target);
  const running = items.filter((i) => i.status === "running" || i.status === "queued");
  const done = items.filter((i) => i.status === "done" && i.result);
  // finished files count toward the batch, so the bar never slides back as rows complete
  const overall = running.length ? (done.length + running.reduce((n, i) => n + i.progress, 0)) / (done.length + running.length) : 0;

  const downloadAll = async () => {
    setZipProgress(0);
    try {
      const { zipBlobs } = await import("@/lib/zip");
      const zip = await zipBlobs(
        done.map((i) => ({ name: i.result!.name, blob: i.result!.blob })),
        (p) => setZipProgress(Math.floor(p * 100) / 100),
      );
      download(zip, `allconverter-${new Date().toISOString().slice(0, 10)}.zip`);
    } finally {
      setZipProgress(null);
    }
  };

  if (running.length) {
    return (
      <div className="flex gap-2">
        <div className="relative h-12 flex-1 overflow-hidden rounded-xl bg-sunken" role="status">
          <m.div className="absolute inset-y-0 left-0 bg-accent/15" animate={{ width: `${overall * 100}%` }} transition={spring} />
          <p className="tabular relative flex h-full items-center justify-center text-[0.9rem] font-medium text-ink-2">
            {done.length} of {done.length + running.length} done
          </p>
        </div>
        {pending.length > 0 && (
          <button type="button" onClick={convertAll} className="press h-12 rounded-xl bg-accent px-5 text-[0.9rem] font-semibold text-accent-ink hover:opacity-90">
            Convert {pending.length} more
          </button>
        )}
      </div>
    );
  }

  if (pending.length) {
    return (
      <button type="button" onClick={convertAll} className="press h-12 w-full rounded-xl bg-accent text-[0.95rem] font-semibold text-accent-ink hover:opacity-90">
        Convert {pending.length} file{pending.length === 1 ? "" : "s"}
      </button>
    );
  }

  if (done.length) {
    return (
      <div className="flex gap-2">
        {done.length > 1 && (
          <button type="button" onClick={downloadAll} disabled={zipProgress !== null} className="press h-12 flex-1 rounded-xl bg-accent text-[0.95rem] font-semibold text-accent-ink hover:opacity-90 disabled:opacity-60">
            {zipProgress !== null ? `Packing ${Math.round(zipProgress * 100)}%` : "Save all as ZIP"}
          </button>
        )}
        <button type="button" onClick={clear} className={`press h-12 rounded-xl border border-line bg-surface px-5 text-[0.9rem] font-medium text-ink-2 hover:border-faint ${done.length > 1 ? "" : "flex-1"}`}>
          Convert more files
        </button>
      </div>
    );
  }
  return null;
}

export default function Converter({ dragging }: { dragging: boolean }) {
  const items = useStore((s) => s.items);
  const addFiles = useStore((s) => s.addFiles);
  const clear = useStore((s) => s.clear);
  const [showOptions, setShowOptions] = useState(false);
  const pickers = useFilePickers({ onFiles: addFiles });
  const totalSize = items.reduce((n, i) => n + i.file.size, 0);
  const kinds = new Set(items.map((i) => (i.ext === "pdf" ? "pdf" : i.category)));
  const targets = new Set(items.map((i) => i.target).filter(Boolean) as string[]);
  const editable = items.some((i) => i.status === "idle" || i.status === "error");
  // every layout row is re-measured on each update, which turns long batches into dropped frames
  const animateRows = items.length <= 40;

  return (
    <>
      {pickers.inputs}
      <section
        className={`surface relative overflow-hidden rounded-[1.6rem] transition-[border-color,box-shadow] duration-200 ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
        aria-label="Files to convert"
      >
        <AutoHeight>
            <AnimatePresence mode="popLayout" initial={false}>
              {items.length === 0 ? (
                <EmptyState dragging={dragging} onPick={pickers.pickFiles} onFolder={pickers.pickFolder} />
              ) : (
                <m.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2, delay: 0.08 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
                  <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
                    <p className="tabular text-[0.84rem] text-mute">
                      <span className="font-semibold text-ink">
                        {items.length} file{items.length === 1 ? "" : "s"}
                      </span>{" "}
                      {bytes(totalSize)}
                    </p>
                    <div className="flex items-center gap-1">
                      <button type="button" onClick={pickers.pickFiles} className="press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken">
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                      <button type="button" onClick={clear} className="press h-8 rounded-lg px-2.5 text-[0.8rem] font-medium text-mute hover:bg-sunken hover:text-ink">
                        Clear
                      </button>
                    </div>
                  </div>
    
                  <ul className="max-h-[min(52vh,34rem)] space-y-0.5 overflow-y-auto px-2 pb-2 sm:px-2.5">
                    <AnimatePresence initial={false}>
                      {items.map((item) => (
                        <FileRow key={item.id} item={item} animateLayout={animateRows} />
                      ))}
                    </AnimatePresence>
                  </ul>
    
                  <div className="border-t border-line bg-canvas/40 px-4 pt-4 pb-4 sm:px-5">
                    {/* the gaps live inside the reveals, so a row closing takes its spacing with it instead of leaving a jump */}
                    <Reveal show={editable && items.length > 1}>
                      <div className="pb-4">
                        <TargetChips />
                      </div>
                    </Reveal>
                    <Reveal show={editable && targets.size > 0}>
                      <div className="pb-4">
                        <button
                          type="button"
                          onClick={() => setShowOptions((v) => !v)}
                          aria-expanded={showOptions}
                          className="press flex items-center gap-1.5 rounded-md px-1 text-[0.8rem] font-medium text-mute hover:text-ink"
                        >
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${showOptions ? "" : "-rotate-90"}`} />
                          Options
                        </button>
                        <Reveal show={showOptions} className="px-1">
                          <OptionsPanel kinds={kinds} targets={targets} />
                        </Reveal>
                      </div>
                    </Reveal>
                    <ActionBar />
                  </div>
                </m.div>
              )}
            </AnimatePresence>
        </AutoHeight>
      </section>
    </>
  );
}
