import { ChevronDown, Plus } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import type { CompressKind } from "@/engine/compress";
import type { CompressLevel, CompressSettings } from "@/engine/types";
import { bytes, download } from "@/lib/format";
import { useAutoHeight } from "@/lib/useAutoHeight";
import { useCompress } from "@/state/compress";
import { EmptyState, useFilePickers } from "../Converter";
import { Field } from "../OptionsPanel";
import Select from "../ui/Select";
import Segmented from "../ui/Segmented";
import Toggle from "../ui/Toggle";
import CompareDialog from "./CompareDialog";
import CompressRow from "./CompressRow";

const spring = { type: "spring", bounce: 0, duration: 0.45 } as const;
const KB = 1024;
const MB = 1024 * 1024;

const PRESETS: Record<CompressKind, number[]> = {
  image: [50 * KB, 100 * KB, 200 * KB, 500 * KB, MB],
  pdf: [200 * KB, 500 * KB, MB, 2 * MB, 5 * MB],
  package: [500 * KB, MB, 2 * MB, 5 * MB, 10 * MB],
  audio: [MB, 3 * MB, 5 * MB, 10 * MB],
  video: [8 * MB, 10 * MB, 20 * MB, 25 * MB, 50 * MB],
};
// the largest kind present decides the presets, since its limits are the ones people are fighting
const ORDER: CompressKind[] = ["video", "package", "pdf", "audio", "image"];

const sizeLabel = (n: number) => (n >= MB ? `${+(n / MB).toFixed(1)} MB` : `${Math.round(n / KB)} KB`);

function TargetSize({ kinds }: { kinds: Set<CompressKind | null> }) {
  const target = useCompress((s) => s.settings.target);
  const setSettings = useCompress((s) => s.setSettings);
  const [unit, setUnit] = useState<"KB" | "MB">(target >= MB ? "MB" : "KB");
  const [draft, setDraft] = useState<string | null>(null);
  const k = unit === "MB" ? MB : KB;
  const shown = draft ?? String(+(target / k).toFixed(2));
  const dominant = ORDER.find((kind) => kinds.has(kind)) ?? "image";

  const commit = (text: string, u = unit) => {
    const v = Number(text.replace(",", "."));
    if (v > 0) setSettings({ target: Math.round(v * (u === "MB" ? MB : KB)) });
    setDraft(null);
  };

  return (
    <div className="py-2.5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[0.84rem] font-medium text-ink-2">Largest allowed</p>
          <p className="text-[0.74rem] text-faint">Each file ends up no larger than this</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <input
            inputMode="decimal"
            value={shown}
            onChange={(e) => setDraft(e.target.value.replace(/[^\d.,]/g, ""))}
            onBlur={(e) => commit(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && commit(e.currentTarget.value)}
            aria-label={`Target size in ${unit}`}
            className="tabular h-8 w-[4.5rem] rounded-lg border border-line bg-surface px-2 text-right text-[0.84rem]"
          />
          <Segmented
            value={unit}
            onChange={(u) => {
              setUnit(u as "KB" | "MB");
              commit(shown, u as "KB" | "MB");
            }}
            options={[
              { value: "KB", label: "KB" },
              { value: "MB", label: "MB" },
            ]}
          />
        </div>
      </div>
      <div className="scrollbar-none scroll-fade -mx-1 mt-2.5 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {PRESETS[dominant].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={target === n}
            onClick={() => {
              setUnit(n >= MB ? "MB" : "KB");
              setSettings({ target: n });
            }}
            className={`press tabular shrink-0 rounded-lg border px-2.5 py-1 text-[0.78rem] font-semibold ${target === n ? "border-accent bg-accent text-accent-ink" : "border-line bg-surface text-ink-2 hover:border-faint"}`}
          >
            {sizeLabel(n)}
          </button>
        ))}
      </div>
    </div>
  );
}

const LEVEL_HINT: Record<CompressLevel, string> = {
  small: "Smallest file; a close look may show it",
  balanced: "No visible difference at normal size",
  high: "Lighter touch, larger files",
};

function SettingsPanel() {
  const jobs = useCompress((s) => s.jobs);
  const settings = useCompress((s) => s.settings);
  const setSettings = useCompress((s) => s.setSettings);
  const kinds = useMemo(() => new Set(jobs.map((j) => j.kind)), [jobs]);
  const set = (p: Partial<CompressSettings>) => setSettings(p);

  return (
    <div className="divide-y divide-line">
      <Field label="Exact size" hint={settings.mode === "size" ? undefined : "Fit every file under a limit"}>
        <Toggle checked={settings.mode === "size"} onChange={(v) => set(v ? { mode: "size", target: PRESETS[ORDER.find((k) => kinds.has(k)) ?? "image"][1]! } : { mode: "level" })} label="Compress to an exact size" />
      </Field>
      <AnimatePresence initial={false} mode="popLayout">
        {settings.mode === "size" ? (
          <m.div key="size" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <TargetSize kinds={kinds} />
          </m.div>
        ) : (
          <m.div key="level" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
            <Field label="Compression" hint={LEVEL_HINT[settings.level]} stack>
              <Segmented
                full
                value={settings.level}
                onChange={(v) => set({ level: v as CompressLevel })}
                options={[
                  { value: "small", label: "Smallest" },
                  { value: "balanced", label: "Balanced" },
                  { value: "high", label: "Best quality" },
                ]}
              />
            </Field>
          </m.div>
        )}
      </AnimatePresence>
      {kinds.has("image") && (
        <>
          <Field label="Image format" hint={settings.imageFormat === "same" ? "WebP and AVIF are often half the size" : undefined}>
            <Select
              value={settings.imageFormat}
              onChange={(e) => set({ imageFormat: e.target.value as CompressSettings["imageFormat"] })}
              aria-label="Image format"
            >
              <option value="same">Keep each format</option>
              <option value="webp">WebP</option>
              <option value="avif">AVIF</option>
              <option value="jpg">JPG</option>
            </Select>
          </Field>
          <Field label="Longest side">
            <Select
              value={settings.max_side ?? ""}
              onChange={(e) => set({ max_side: e.target.value ? Number(e.target.value) : undefined })}
              aria-label="Longest side of images"
            >
              <option value="">Original</option>
              {[3840, 2560, 1920, 1280, 1080, 800].map((s) => (
                <option key={s} value={s}>
                  {s}px
                </option>
              ))}
            </Select>
          </Field>
        </>
      )}
      {kinds.has("video") && settings.mode === "level" && (
        <Field label="Video resolution">
          <Select
            value={settings.height ?? ""}
            onChange={(e) => set({ height: e.target.value ? Number(e.target.value) : undefined })}
            aria-label="Video resolution"
          >
            <option value="">Automatic</option>
            {[1080, 720, 480, 360].map((h) => (
              <option key={h} value={h}>
                {h}p
              </option>
            ))}
          </Select>
        </Field>
      )}
    </div>
  );
}

function ActionBar() {
  const jobs = useCompress((s) => s.jobs);
  const compressAll = useCompress((s) => s.compressAll);
  const clear = useCompress((s) => s.clear);
  const [zipProgress, setZipProgress] = useState<number | null>(null);
  const pending = jobs.filter((j) => (j.status === "idle" || j.status === "error") && j.kind);
  const running = jobs.filter((j) => j.status === "running" || j.status === "queued");
  const done = jobs.filter((j) => j.status === "done" && j.result);
  const overall = running.length ? (done.length + running.reduce((n, j) => n + j.progress, 0)) / (done.length + running.length) : 0;
  const before = done.reduce((n, j) => n + j.file.size, 0);
  const after = done.reduce((n, j) => n + j.result!.blob.size, 0);
  const saved = before - after;

  const downloadAll = async () => {
    setZipProgress(0);
    try {
      const { zipBlobs } = await import("@/lib/zip");
      const zip = await zipBlobs(
        done.map((j) => ({ name: j.result!.name, blob: j.result!.blob })),
        (p) => setZipProgress(Math.floor(p * 100) / 100),
      );
      download(zip, `allconverter-compressed-${new Date().toISOString().slice(0, 10)}.zip`);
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
          <button type="button" onClick={compressAll} className="press h-12 rounded-xl bg-accent px-5 text-[0.9rem] font-semibold text-accent-ink hover:opacity-90">
            Compress {pending.length} more
          </button>
        )}
      </div>
    );
  }

  if (pending.length) {
    return (
      <button type="button" onClick={compressAll} className="press h-12 w-full rounded-xl bg-accent text-[0.95rem] font-semibold text-accent-ink hover:opacity-90">
        Compress {pending.length} file{pending.length === 1 ? "" : "s"}
      </button>
    );
  }

  if (!done.length) return null;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-3 px-1" role="status">
        <p className="text-[0.9rem] text-mute">
          {saved > 0 ? (
            <>
              <span className="tabular text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">{bytes(saved)}</span> saved
            </>
          ) : (
            "These files were already as small as they get"
          )}
        </p>
        {saved > 0 && <p className="tabular text-[0.84rem] font-semibold text-ok">{Math.round((saved / before) * 100)}% smaller</p>}
      </div>
      <div className={`grid gap-2 ${done.length > 1 ? "grid-cols-2" : ""}`}>
        {done.length > 1 && (
          <button type="button" onClick={downloadAll} disabled={zipProgress !== null} className="press h-12 rounded-xl bg-accent text-[0.95rem] font-semibold text-accent-ink hover:opacity-90 disabled:opacity-60">
            {zipProgress !== null ? `Packing ${Math.round(zipProgress * 100)}%` : "Save all as ZIP"}
          </button>
        )}
        <button type="button" onClick={clear} className="press h-12 rounded-xl border border-line bg-surface px-4 text-[0.9rem] font-medium text-ink-2 hover:border-faint">
          Start over
        </button>
      </div>
    </div>
  );
}

export default function Compressor({ dragging }: { dragging: boolean }) {
  const jobs = useCompress((s) => s.jobs);
  const addFiles = useCompress((s) => s.addFiles);
  const clear = useCompress((s) => s.clear);
  const [compareId, setCompareId] = useState<string | null>(null);
  const pickers = useFilePickers({ onFiles: addFiles });
  const totalSize = jobs.reduce((n, j) => n + j.file.size, 0);
  // settings stay reachable after a run: changing them sends finished files back to the queue for another try
  const editable = jobs.some((j) => j.kind) && !jobs.some((j) => j.status === "running" || j.status === "queued");
  const waiting = jobs.some((j) => (j.status === "idle" || j.status === "error") && j.kind);
  const [retune, setRetune] = useState(false);
  useEffect(() => {
    if (waiting) setRetune(false);
  }, [waiting]);
  const animateRows = jobs.length <= 40;
  const [body, bodyHeight] = useAutoHeight<HTMLDivElement>();
  const comparing = jobs.find((j) => j.id === compareId && j.result) ?? null;

  return (
    <>
      {pickers.inputs}
      <section
        className={`surface relative overflow-hidden rounded-[1.6rem] transition-[border-color,box-shadow] duration-200 ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
        aria-label="Files to compress"
      >
        <m.div initial={false} animate={{ height: bodyHeight }} transition={spring}>
          <div ref={body} className="relative">
            <AnimatePresence mode="popLayout" initial={false}>
              {jobs.length === 0 ? (
                <EmptyState dragging={dragging} onPick={pickers.pickFiles} onFolder={pickers.pickFolder} verb="compress" note="Compressed on your device, never uploaded" />
              ) : (
                <m.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
                  <div className="flex items-center justify-between gap-3 px-4 pt-4 pb-2 sm:px-5">
                    <p className="tabular text-[0.84rem] text-mute">
                      <span className="font-semibold text-ink">
                        {jobs.length} file{jobs.length === 1 ? "" : "s"}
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
                      {jobs.map((job) => (
                        <CompressRow key={job.id} job={job} animateLayout={animateRows} onCompare={setCompareId} />
                      ))}
                    </AnimatePresence>
                  </ul>

                  <div className="space-y-3 border-t border-line bg-canvas/40 px-4 pt-2 pb-4 sm:px-5">
                    {editable && waiting && <SettingsPanel />}
                    <ActionBar />
                    {editable && !waiting && (
                      // once everything is done the result leads; the knobs stay one tap away for another try
                      <div>
                        <button
                          type="button"
                          onClick={() => setRetune((v) => !v)}
                          aria-expanded={retune}
                          className="press flex items-center gap-1.5 rounded-md px-1 text-[0.8rem] font-medium text-mute hover:text-ink"
                        >
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${retune ? "" : "-rotate-90"}`} />
                          Change settings and compress again
                        </button>
                        <AnimatePresence initial={false}>
                          {retune && (
                            <m.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
                              <SettingsPanel />
                            </m.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </m.div>
      </section>
      <CompareDialog job={comparing} onClose={() => setCompareId(null)} />
    </>
  );
}
