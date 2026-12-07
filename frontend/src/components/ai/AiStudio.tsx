import { ChevronDown, Plus, Smartphone } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { AI_LABEL, type AiTool } from "@/engine/ai";
import { MATTING_MODELS, WHISPER_MODELS, mattingCached, modelCached, whisperBytes } from "@/engine/aiModels";
import type { MattingQuality } from "@/engine/aiModels";
import type { BlurStyle, CutoutBackground, CutoutSettings, DenoiseStrength, TranscribeSettings, UpscaleSettings, WhisperSize } from "@/engine/types";
import { WHISPER_LANGUAGES } from "@/engine/whisperLanguages";
import { bytes, download } from "@/lib/format";
import { useAi } from "@/state/ai";
import { EmptyState, useFilePickers } from "../Converter";
import { Field } from "../OptionsPanel";
import AutoHeight from "../ui/AutoHeight";
import Reveal from "../ui/Reveal";
import Segmented from "../ui/Segmented";
import Toggle from "../ui/Toggle";
import AiRow from "./AiRow";
import PreviewDialog from "./PreviewDialog";

const spring = { type: "spring", bounce: 0, duration: 0.45 } as const;

const SWATCHES = ["#ffffff", "#000000", "#f2f2f2", "#d9e8ff", "#ffe8d9", "#e3f6e8"];

const STRENGTH_HINT: Record<DenoiseStrength, string> = {
  light: "Takes the edge off; keeps some of the room",
  balanced: "Removes most noise, voices stay natural",
  strong: "Silence between words; best for loud noise",
};

const HEAVY_MB = Math.round(MATTING_MODELS.best.bytes / 1e6 / 10) * 10;

function isPhone(): boolean {
  const ua = navigator as Navigator & { userAgentData?: { mobile: boolean } };
  return ua.userAgentData?.mobile ?? /Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent);
}

// rechecked after each finished file, since that is when a first download lands in the cache
function useCached(quality: MattingQuality): boolean | null {
  const [cached, setCached] = useState<boolean | null>(null);
  const done = useAi((st) => st.jobs.some((j) => j.tool === "cutout" && j.status === "done"));
  useEffect(() => {
    let live = true;
    void mattingCached(quality).then((v) => live && setCached(v));
    return () => {
      live = false;
    };
  }, [quality, done]);
  return cached;
}

function ModelField() {
  const quality = useAi((st) => st.cutout.quality);
  const set = useAi((st) => st.setCutout);
  const cached = useCached("best");
  const [phone] = useState(isPhone);
  const hint = quality === "fast" ? "Quick, and light enough for any device" : cached ? "Sharper on hair and glass; already downloaded" : `Sharper on hair and glass; downloads about ${HEAVY_MB} MB once`;
  return (
    <div>
      <Field label="Model" hint={hint} stack>
        <Segmented
          full
          value={quality}
          onChange={(v) => set({ quality: v as MattingQuality })}
          options={[
            { value: "fast", label: "Fast" },
            { value: "best", label: "High quality" },
          ]}
        />
      </Field>
      <Reveal show={quality === "best" && phone}>
        <p className="mb-2.5 flex items-start gap-2 rounded-lg bg-sunken px-3 py-2 text-[0.78rem] text-ink-2" role="note" data-testid="phone-warning">
          <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mute" />
          <span>Not recommended on phones: it needs a lot of memory and can be slow or close the tab. Fast works well here.</span>
        </p>
      </Reveal>
    </div>
  );
}

function CutoutPanel() {
  const s = useAi((st) => st.cutout);
  const set = useAi((st) => st.setCutout);
  return (
    <div className="divide-y divide-line">
      <ModelField />
      <Field label="Background" stack>
        <Segmented
          full
          value={s.background}
          onChange={(v) => set({ background: v as CutoutBackground })}
          options={[
            { value: "transparent", label: "Transparent" },
            { value: "color", label: "Colour" },
            { value: "blur", label: "Blurred" },
          ]}
        />
      </Field>
      <Reveal show={s.background === "color"}>
        <Field label="Colour">
          <div className="flex items-center gap-1.5">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set({ color: c })}
                aria-label={`Background ${c}`}
                aria-pressed={s.color.toLowerCase() === c}
                className={`press h-7 w-7 rounded-full ring-1 ring-line ${s.color.toLowerCase() === c ? "outline-2 outline-offset-2 outline-accent" : ""}`}
                style={{ background: c }}
              />
            ))}
            <label className="press relative h-7 w-7 overflow-hidden rounded-full ring-1 ring-line" title="Any colour" style={{ background: "conic-gradient(red, yellow, lime, aqua, blue, magenta, red)" }}>
              <input type="color" value={s.color} onChange={(e) => set({ color: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick any background colour" />
            </label>
          </div>
        </Field>
      </Reveal>
      <Field label="Format" hint={s.background === "transparent" ? "PNG and WebP keep the transparency" : undefined}>
        <Segmented
          value={s.format}
          onChange={(v) => set({ format: v as CutoutSettings["format"] })}
          options={[
            { value: "png", label: "PNG" },
            { value: "webp", label: "WebP" },
            { value: "jpg", label: "JPG" },
          ]}
        />
      </Field>
      <Field label="Crop to subject" hint="Trim the empty space around it">
        <Toggle checked={s.crop} onChange={(v) => set({ crop: v })} label="Crop to the subject" />
      </Field>
    </div>
  );
}

function DenoisePanel() {
  const s = useAi((st) => st.denoise);
  const set = useAi((st) => st.setDenoise);
  return (
    <Field label="Noise removal" hint={STRENGTH_HINT[s.strength]} stack>
      <Segmented
        full
        value={s.strength}
        onChange={(v) => set({ strength: v as DenoiseStrength })}
        options={[
          { value: "light", label: "Light" },
          { value: "balanced", label: "Balanced" },
          { value: "strong", label: "Strong" },
        ]}
      />
    </Field>
  );
}

function UpscalePanel() {
  const s = useAi((st) => st.upscale);
  const set = useAi((st) => st.setUpscale);
  return (
    <div className="divide-y divide-line">
      <Field label="Enlarge" hint={s.scale === 4 ? "Four times the width and height" : "Twice the width and height, extra sharp"}>
        <Segmented
          value={String(s.scale)}
          onChange={(v) => set({ scale: Number(v) as UpscaleSettings["scale"] })}
          options={[
            { value: "2", label: "2x" },
            { value: "4", label: "4x" },
          ]}
        />
      </Field>
      <Field label="Format" hint={s.format === "png" ? "Lossless, the largest file" : undefined}>
        <Segmented
          value={s.format}
          onChange={(v) => set({ format: v as UpscaleSettings["format"] })}
          options={[
            { value: "png", label: "PNG" },
            { value: "webp", label: "WebP" },
            { value: "jpg", label: "JPG" },
          ]}
        />
      </Field>
    </div>
  );
}

const STYLE_HINT: Record<BlurStyle, string> = {
  blur: "A soft blur that can't be undone",
  pixelate: "Large square pixels",
  solid: "A dark box, the most certain",
};

function BlurPanel() {
  const s = useAi((st) => st.blur);
  const set = useAi((st) => st.setBlur);
  return (
    <div className="divide-y divide-line">
      <Field label="Faces">
        <Toggle checked={s.faces} onChange={(v) => set({ faces: v })} label="Hide faces" />
      </Field>
      <Field label="Number plates">
        <Toggle checked={s.plates} onChange={(v) => set({ plates: v })} label="Hide number plates" />
      </Field>
      <Field label="Style" hint={STYLE_HINT[s.style]} stack>
        <Segmented
          full
          value={s.style}
          onChange={(v) => set({ style: v as BlurStyle })}
          options={[
            { value: "blur", label: "Blur" },
            { value: "pixelate", label: "Pixelate" },
            { value: "solid", label: "Box" },
          ]}
        />
      </Field>
    </div>
  );
}

function useWhisperCached(size: WhisperSize): boolean | null {
  const [cached, setCached] = useState<boolean | null>(null);
  const done = useAi((st) => st.jobs.some((j) => j.tool === "transcribe" && j.status === "done"));
  useEffect(() => {
    let live = true;
    void modelCached(WHISPER_MODELS[size].decoder).then((v) => live && setCached(v));
    return () => {
      live = false;
    };
  }, [size, done]);
  return cached;
}

function TranscribePanel() {
  const s = useAi((st) => st.transcribe);
  const set = useAi((st) => st.setTranscribe);
  const cached = useWhisperCached(s.size);
  const mb = Math.round(whisperBytes(s.size) / 1e6);
  const modelHint = (s.size === "tiny" ? "Quick, good on clear speech" : "More accurate, a little slower") + (cached ? "; already downloaded" : `; downloads about ${mb} MB once`);
  return (
    <div className="divide-y divide-line">
      <Field label="Model" hint={modelHint} stack>
        <Segmented
          full
          value={s.size}
          onChange={(v) => set({ size: v as WhisperSize })}
          options={[
            { value: "tiny", label: "Fast" },
            { value: "base", label: "Accurate" },
          ]}
        />
      </Field>
      <Field label="Language">
        <select
          value={s.language}
          onChange={(e) => set({ language: e.target.value })}
          className="h-9 max-w-[12rem] rounded-lg border border-line bg-surface px-2 text-[0.85rem] text-ink"
          aria-label="Spoken language"
          data-testid="transcribe-language"
        >
          <option value="auto">Detect</option>
          {WHISPER_LANGUAGES.map(([code, name]) => (
            <option key={code} value={code}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Save as" hint={s.format === "txt" ? "Plain text, no timings" : "Subtitles for players and editors"}>
        <Segmented
          value={s.format}
          onChange={(v) => set({ format: v as TranscribeSettings["format"] })}
          options={[
            { value: "srt", label: "SRT" },
            { value: "vtt", label: "VTT" },
            { value: "txt", label: "Text" },
          ]}
        />
      </Field>
      <Field label="Into English" hint="Writes English for speech in any language">
        <Toggle checked={s.translate} onChange={(v) => set({ translate: v })} label="Translate into English" />
      </Field>
    </div>
  );
}

const PANELS: Record<AiTool, () => React.JSX.Element> = {
  cutout: CutoutPanel,
  upscale: UpscalePanel,
  blur: BlurPanel,
  denoise: DenoisePanel,
  transcribe: TranscribePanel,
};

function SettingsPanel() {
  const jobs = useAi((s) => s.jobs);
  const tools = useMemo(() => (Object.keys(PANELS) as AiTool[]).filter((t) => jobs.some((j) => j.tool === t)), [jobs]);
  const several = tools.length > 1;
  return (
    <div className="space-y-1">
      {tools.map((t, i) => {
        const Panel = PANELS[t];
        return (
          <div key={t} className={several && i > 0 ? "border-t border-line" : ""}>
            {several && <p data-testid="ai-group" className="pt-2 text-[0.72rem] font-semibold tracking-wide text-faint uppercase">{AI_LABEL[t]}</p>}
            <Panel />
          </div>
        );
      })}
    </div>
  );
}

function ActionBar() {
  const jobs = useAi((s) => s.jobs);
  const runAll = useAi((s) => s.runAll);
  const clear = useAi((s) => s.clear);
  const [zipProgress, setZipProgress] = useState<number | null>(null);
  const pending = jobs.filter((j) => (j.status === "idle" || j.status === "error") && j.tool);
  const running = jobs.filter((j) => j.status === "running" || j.status === "queued");
  const done = jobs.filter((j) => j.status === "done" && j.result);
  const overall = running.length ? (done.length + running.reduce((n, j) => n + j.progress, 0)) / (done.length + running.length) : 0;
  const total = done.reduce((n, j) => n + j.result!.blob.size, 0);

  const downloadAll = async () => {
    setZipProgress(0);
    try {
      const { zipBlobs } = await import("@/lib/zip");
      const zip = await zipBlobs(
        done.map((j) => ({ name: j.result!.name, blob: j.result!.blob })),
        (p) => setZipProgress(Math.floor(p * 100) / 100),
      );
      download(zip, `allconverter-ai-${new Date().toISOString().slice(0, 10)}.zip`);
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
          <button type="button" onClick={runAll} className="press h-12 rounded-xl bg-accent px-5 text-[0.9rem] font-semibold text-accent-ink hover:opacity-90">
            Start {pending.length} more
          </button>
        )}
      </div>
    );
  }

  if (pending.length) {
    return (
      <button type="button" onClick={runAll} className="press h-12 w-full rounded-xl bg-accent text-[0.95rem] font-semibold text-accent-ink hover:opacity-90">
        Start {pending.length} file{pending.length === 1 ? "" : "s"}
      </button>
    );
  }

  if (!done.length) return null;
  return (
    <div className="space-y-3">
      <p className="px-1 text-[0.9rem] text-mute" role="status">
        <span className="font-semibold text-ink">{done.length} done</span>, {bytes(total)} in all. Open a result to compare it with the original.
      </p>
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

export default function AiStudio({ dragging }: { dragging: boolean }) {
  const jobs = useAi((s) => s.jobs);
  const addFiles = useAi((s) => s.addFiles);
  const clear = useAi((s) => s.clear);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const pickers = useFilePickers({ onFiles: addFiles });
  const totalSize = jobs.reduce((n, j) => n + j.file.size, 0);
  const editable = jobs.some((j) => j.tool) && !jobs.some((j) => j.status === "running" || j.status === "queued");
  const waiting = jobs.some((j) => (j.status === "idle" || j.status === "error") && j.tool);
  const [retune, setRetune] = useState(false);
  useEffect(() => {
    if (waiting) setRetune(false);
  }, [waiting]);
  const animateRows = jobs.length <= 40;
  const previewing = jobs.find((j) => j.id === previewId && j.result) ?? null;

  return (
    <>
      {pickers.inputs}
      <section
        className={`surface relative overflow-hidden rounded-[1.6rem] transition-[border-color,box-shadow] duration-200 ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
        aria-label="Files for the AI tools"
      >
        <AutoHeight>
            <AnimatePresence mode="popLayout" initial={false}>
              {jobs.length === 0 ? (
                <EmptyState dragging={dragging} onPick={pickers.pickFiles} onFolder={pickers.pickFolder} verb="process" note="The AI runs on your device, nothing is uploaded" />
              ) : (
                <m.div key="list" initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { duration: 0.2, delay: 0.08 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }}>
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
                        <AiRow key={job.id} job={job} animateLayout={animateRows} onPreview={setPreviewId} />
                      ))}
                    </AnimatePresence>
                  </ul>

                  <div className="border-t border-line bg-canvas/40 px-4 pt-2 pb-4 sm:px-5">
                    <Reveal show={editable && waiting}>
                      <div className="pb-3">
                        <SettingsPanel />
                      </div>
                    </Reveal>
                    <ActionBar />
                    <Reveal show={editable && !waiting}>
                      <div className="pt-3">
                        <button
                          type="button"
                          onClick={() => setRetune((v) => !v)}
                          aria-expanded={retune}
                          className="press flex items-center gap-1.5 rounded-md px-1 text-[0.8rem] font-medium text-mute hover:text-ink"
                        >
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${retune ? "" : "-rotate-90"}`} />
                          Change settings and run again
                        </button>
                        <Reveal show={retune}>
                          <SettingsPanel />
                        </Reveal>
                      </div>
                    </Reveal>
                  </div>
                </m.div>
              )}
            </AnimatePresence>
        </AutoHeight>
      </section>
      <PreviewDialog job={previewing} onClose={() => setPreviewId(null)} />
    </>
  );
}
