import * as Comlink from "comlink";
import { ArrowDown, ArrowUp, Check, Link2, ListChecks, Play, Plus, Share2, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { pools } from "@/engine";
import { categoryOf, extOf, stemOf } from "@/engine/formats";
import { FILTERS, type Anchor, type FilterId } from "@/engine/imageEdit";
import {
  STEP_LABEL,
  TEMPLATES,
  describe,
  formatFor,
  fromHash,
  loadRecipes,
  newStep,
  qualityOf,
  saveRecipes,
  toEdit,
  toHash,
  type Recipe,
  type RecipeStep,
  type StepKind,
} from "@/engine/recipes";
import { bytes, download } from "@/lib/format";
import { canShare, shareFile } from "@/lib/share";
import { useUtilityFiles } from "./useUtilityFiles";

const btn = "press flex h-8 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[0.8rem] font-medium text-ink-2 hover:border-faint hover:text-ink disabled:pointer-events-none disabled:opacity-40";
const primary = "press flex h-11 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-[0.9rem] font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50";
const field = "h-8 rounded-lg border border-line bg-surface px-2 text-[0.8rem] text-ink";
const num = `${field} tabular w-20`;

const ANCHORS: { value: Anchor; label: string }[] = [
  { value: "br", label: "Bottom right" },
  { value: "bl", label: "Bottom left" },
  { value: "bc", label: "Bottom centre" },
  { value: "tr", label: "Top right" },
  { value: "tl", label: "Top left" },
  { value: "mc", label: "Centre" },
];

interface Job {
  id: string;
  file: File;
  status: "idle" | "running" | "done" | "error";
  progress: number;
  out?: { blob: Blob; name: string };
  error?: string;
}

const uid = () => crypto.randomUUID().slice(0, 8);

function NumberField({ value, onChange, min, max, label, unit }: { value: number; onChange(v: number): void; min: number; max: number; label: string; unit?: string }) {
  return (
    <label className="flex items-center gap-1.5 text-[0.78rem] text-mute">
      {label}
      <input type="number" min={min} max={max} value={value} onChange={(e) => onChange(Math.min(max, Math.max(min, Number(e.target.value) || 0)))} className={num} aria-label={label} />
      {unit}
    </label>
  );
}

function StepFields({ step, onChange }: { step: RecipeStep; onChange(s: RecipeStep): void }) {
  const set = (patch: Partial<RecipeStep>) => onChange({ ...step, ...patch } as RecipeStep);
  switch (step.kind) {
    case "resize":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <select value={step.mode} onChange={(e) => set({ mode: e.target.value as "fit" })} className={field} aria-label="How to resize">
            <option value="fit">Fit inside</option>
            <option value="cover">Crop to exactly</option>
            <option value="percent">Scale by percent</option>
          </select>
          {step.mode === "percent" ? (
            <NumberField label="" value={step.percent} min={1} max={400} unit="%" onChange={(percent) => set({ percent })} />
          ) : (
            <>
              <NumberField label="W" value={step.width} min={1} max={16000} onChange={(width) => set({ width })} />
              <NumberField label="H" value={step.height} min={1} max={16000} onChange={(height) => set({ height })} />
            </>
          )}
        </div>
      );
    case "rotate":
      return (
        <select value={step.angle} onChange={(e) => set({ angle: Number(e.target.value) as 90 })} className={field} aria-label="Rotate by">
          <option value={90}>90° clockwise</option>
          <option value={180}>180°</option>
          <option value={270}>90° anticlockwise</option>
        </select>
      );
    case "flip":
      return (
        <select value={step.axis} onChange={(e) => set({ axis: e.target.value as "horizontal" })} className={field} aria-label="Flip">
          <option value="horizontal">Mirror left to right</option>
          <option value="vertical">Upside down</option>
        </select>
      );
    case "adjust":
      return (
        <div className="flex flex-wrap gap-2">
          <NumberField label="Brightness" value={step.brightness} min={-100} max={100} onChange={(brightness) => set({ brightness })} />
          <NumberField label="Contrast" value={step.contrast} min={-100} max={100} onChange={(contrast) => set({ contrast })} />
          <NumberField label="Saturation" value={step.saturation} min={-100} max={100} onChange={(saturation) => set({ saturation })} />
        </div>
      );
    case "filter":
      return (
        <select value={step.id} onChange={(e) => set({ id: e.target.value as FilterId })} className={field} aria-label="Filter">
          {(Object.keys(FILTERS) as FilterId[])
            .filter((f) => f !== "none")
            .map((f) => (
              <option key={f} value={f}>
                {FILTERS[f].label}
              </option>
            ))}
        </select>
      );
    case "watermark":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <input value={step.text} onChange={(e) => set({ text: e.target.value })} className={`${field} w-40`} aria-label="Watermark text" />
          <select value={step.anchor} onChange={(e) => set({ anchor: e.target.value as Anchor })} className={field} aria-label="Watermark position">
            {ANCHORS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
          <NumberField label="Opacity" value={step.opacity} min={5} max={100} unit="%" onChange={(opacity) => set({ opacity })} />
        </div>
      );
    case "border":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <NumberField label="Width" value={step.padding} min={0} max={40} unit="%" onChange={(padding) => set({ padding })} />
          <input type="color" value={step.color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-10 rounded-lg border border-line" aria-label="Border colour" />
          <NumberField label="Round" value={step.radius} min={0} max={100} unit="%" onChange={(radius) => set({ radius })} />
        </div>
      );
    case "strip":
      return <p className="text-[0.78rem] text-mute">GPS location, camera, dates and other hidden data are removed.</p>;
    case "format":
      return (
        <div className="flex flex-wrap items-center gap-2">
          <select value={step.format} onChange={(e) => set({ format: e.target.value as "jpg" })} className={field} aria-label="Format">
            <option value="same">Same as the file</option>
            <option value="jpg">JPG</option>
            <option value="webp">WebP</option>
            <option value="avif">AVIF</option>
            <option value="png">PNG</option>
          </select>
          {step.format !== "png" && <NumberField label="Quality" value={step.quality} min={1} max={100} unit="%" onChange={(quality) => set({ quality })} />}
        </div>
      );
  }
}

export default function RecipeStudio({ dragging }: { dragging: boolean }) {
  const [saved, setSaved] = useState<Recipe[]>([]);
  const [draft, setDraft] = useState<Recipe>(() => ({ id: uid(), ...structuredClone(TEMPLATES[0]!) }));
  const [fromLink, setFromLink] = useState(false);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [copied, setCopied] = useState(false);
  const [zipping, setZipping] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  // saved recipes, and a recipe arriving in the link, are only known in the browser
  useEffect(() => {
    const list = loadRecipes();
    setSaved(list);
    const shared = fromHash(location.hash);
    if (shared) {
      setDraft({ id: uid(), ...shared });
      setFromLink(true);
    } else if (list[0]) setDraft(structuredClone(list[0]));
  }, []);

  const isSaved = saved.some((r) => r.id === draft.id);
  const dirty = isSaved && JSON.stringify(saved.find((r) => r.id === draft.id)) !== JSON.stringify(draft);

  const persist = () => {
    const next = isSaved ? saved.map((r) => (r.id === draft.id ? draft : r)) : [...saved, draft];
    setSaved(next);
    saveRecipes(next);
    setFromLink(false);
  };
  const remove = (id: string) => {
    const next = saved.filter((r) => r.id !== id);
    setSaved(next);
    saveRecipes(next);
    if (draft.id === id) setDraft({ id: uid(), ...structuredClone(TEMPLATES[0]!) });
  };

  const copyLink = async () => {
    history.replaceState(null, "", `/recipes${toHash(draft)}`);
    try {
      await navigator.clipboard.writeText(`${location.origin}/recipes${toHash(draft)}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard refused: the address bar now holds the link, ready to copy by hand
    }
  };

  const setStep = (i: number, s: RecipeStep) => setDraft((d) => ({ ...d, steps: d.steps.map((x, j) => (j === i ? s : x)) }));
  const move = (i: number, by: number) =>
    setDraft((d) => {
      const steps = d.steps.slice();
      const [s] = steps.splice(i, 1);
      steps.splice(i + by, 0, s!);
      return { ...d, steps };
    });

  const addFiles = useCallback((files: File[]) => {
    const images = files.filter((f) => categoryOf(extOf(f.name)) === "image" && extOf(f.name) !== "svg");
    setJobs((j) => [...j, ...images.map((file) => ({ id: uid(), file, status: "idle" as const, progress: 0 }))]);
  }, []);
  useUtilityFiles(addFiles);

  const runOne = async (job: Job, recipe: Recipe) => {
    const src = extOf(job.file.name);
    const fmt = formatFor(recipe.steps, src);
    const patch = (p: Partial<Job>) => setJobs((all) => all.map((j) => (j.id === job.id ? { ...j, ...p } : j)));
    patch({ status: "running", progress: 0, error: undefined, out: undefined });
    try {
      const r = await pools.imagestudio.run((api) =>
        api.render(job.file, src, toEdit(recipe.steps), null, fmt, qualityOf(recipe.steps), Comlink.proxy((progress: number) => patch({ progress }))),
      );
      patch({ status: "done", progress: 1, out: { blob: r.blob, name: `${stemOf(job.file.name)}.${fmt}` } });
    } catch (e) {
      patch({ status: "error", error: (e as Error).message || "This image couldn't be processed." });
    }
  };

  const runAll = async () => {
    const recipe = structuredClone(draft);
    const queue = jobs.filter((j) => j.status !== "running");
    // two at a time keeps the page responsive while the cores stay busy
    const lanes = Array.from({ length: Math.min(2, queue.length) }, async () => {
      for (let job = queue.shift(); job; job = queue.shift()) await runOne(job, recipe);
    });
    await Promise.all(lanes);
  };

  const done = jobs.filter((j) => j.out);
  const running = jobs.some((j) => j.status === "running");
  const saveAll = async () => {
    setZipping(true);
    try {
      const { zipBlobs } = await import("@/lib/zip");
      download(await zipBlobs(done.map((j) => ({ name: j.out!.name, blob: j.out!.blob }))), `${draft.name.replace(/[^\w-]+/g, "-").toLowerCase() || "recipe"}.zip`);
    } finally {
      setZipping(false);
    }
  };
  const shareAll = async () => {
    const files = done.map((j) => new File([j.out!.blob], j.out!.name, { type: j.out!.blob.type }));
    try {
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== "AbortError") void saveAll();
    }
  };
  const canShareAll = done.length > 1 && typeof navigator !== "undefined" && !!navigator.canShare?.({ files: done.map((j) => new File([j.out!.blob], j.out!.name, { type: j.out!.blob.type })) });

  return (
    <div className="mx-auto grid max-w-[64rem] gap-4 lg:grid-cols-[1fr_1fr]" data-testid="recipes">
      <input ref={picker} type="file" multiple accept="image/*,.heic,.heif,.dng,.cr2,.nef,.arw" className="hidden" onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; addFiles(f); }} />
      <section className="surface overflow-hidden rounded-[1.6rem]" aria-label="Recipe">
        <div className="flex flex-wrap gap-1.5 border-b border-line px-4 py-3">
          {saved.map((r) => (
            <span key={r.id} className={`flex items-center rounded-lg text-[0.8rem] ${r.id === draft.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2"}`}>
              <button type="button" className="press px-2.5 py-1.5 font-medium" onClick={() => { setDraft(structuredClone(r)); setFromLink(false); }}>
                {r.name}
              </button>
              <button type="button" className="press py-1.5 pr-2 text-faint hover:text-ink" onClick={() => remove(r.id)} aria-label={`Delete ${r.name}`}>
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <select
            value=""
            onChange={(e) => {
              const t = TEMPLATES[Number(e.target.value)];
              if (t) setDraft({ id: uid(), ...structuredClone(t) });
              else if (e.target.value === "blank") setDraft({ id: uid(), name: "My recipe", steps: [newStep("format")] });
            }}
            className="press h-8 rounded-lg bg-sunken px-2 text-[0.8rem] font-medium text-ink-2"
            aria-label="New recipe"
          >
            <option value="">+ New recipe</option>
            <option value="blank">Empty</option>
            {TEMPLATES.map((t, i) => (
              <option key={t.name} value={i}>
                From “{t.name}”
              </option>
            ))}
          </select>
        </div>
        {fromLink && (
          <p className="flex items-center gap-2 border-b border-line bg-accent-soft/50 px-4 py-2.5 text-[0.82rem] text-ink-2" role="status" data-testid="recipe-from-link">
            <Link2 className="h-3.5 w-3.5 shrink-0 text-accent" />
            Opened from a link. Save it to keep it on this device.
          </p>
        )}
        <div className="space-y-3 p-4">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            className="w-full rounded-lg border border-transparent bg-transparent px-1 text-[1.05rem] font-semibold text-ink hover:border-line focus:border-accent focus:outline-none"
            aria-label="Recipe name"
          />
          <ol className="space-y-2" aria-label="Steps">
            {draft.steps.map((s, i) => (
              <li key={i} className="rounded-xl border border-line bg-canvas/40 p-3" data-testid="recipe-step">
                <div className="mb-2 flex items-center gap-2">
                  <span className="tabular flex h-5 w-5 items-center justify-center rounded-full bg-sunken text-[0.68rem] font-semibold text-mute">{i + 1}</span>
                  <p className="flex-1 text-[0.84rem] font-semibold text-ink">
                    {STEP_LABEL[s.kind]} <span className="font-normal text-mute">{describe(s)}</span>
                  </p>
                  <button type="button" className="press p-1 text-faint hover:text-ink disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="press p-1 text-faint hover:text-ink disabled:opacity-30" disabled={i === draft.steps.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" className="press p-1 text-faint hover:text-ink" onClick={() => setDraft({ ...draft, steps: draft.steps.filter((_, j) => j !== i) })} aria-label={`Remove step ${i + 1}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <StepFields step={s} onChange={(n) => setStep(i, n)} />
              </li>
            ))}
          </ol>
          <select
            value=""
            onChange={(e) => e.target.value && setDraft({ ...draft, steps: [...draft.steps, newStep(e.target.value as StepKind)] })}
            className="press h-9 w-full rounded-xl border border-dashed border-line bg-transparent px-3 text-[0.84rem] font-medium text-ink-2 hover:border-faint"
            aria-label="Add a step"
            data-testid="add-step"
          >
            <option value="">+ Add a step</option>
            {(Object.keys(STEP_LABEL) as StepKind[]).map((k) => (
              <option key={k} value={k}>
                {STEP_LABEL[k]}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button type="button" className={`${btn} flex-1 h-10!`} onClick={persist} disabled={isSaved && !dirty} data-testid="save-recipe">
              {isSaved && !dirty ? <Check className="h-3.5 w-3.5" /> : null}
              {isSaved ? (dirty ? "Save changes" : "Saved") : "Save recipe"}
            </button>
            <button type="button" className={`${btn} flex-1 h-10!`} onClick={() => void copyLink()} data-testid="copy-recipe-link">
              <Link2 className="h-3.5 w-3.5" />
              {copied ? "Link copied" : "Copy link"}
            </button>
          </div>
          <p className="text-[0.74rem] text-faint">The link holds only the steps, after the # sign, which browsers never send to a server.</p>
        </div>
      </section>

      <section className={`surface flex flex-col overflow-hidden rounded-[1.6rem] transition-[border-color,box-shadow] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`} aria-label="Batch">
        {jobs.length === 0 ? (
          <button type="button" onClick={() => picker.current?.click()} className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-16 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-sunken text-ink-2">
              <ListChecks className="h-6 w-6" />
            </span>
            <span className="text-[1rem] font-semibold">Drop images to run the recipe on</span>
            <span className="text-[0.84rem] text-mute">They are processed on your device, a few at a time.</span>
          </button>
        ) : (
          <>
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="text-[0.84rem] text-mute">
                <span className="font-semibold text-ink">{jobs.length} image{jobs.length === 1 ? "" : "s"}</span>
                {done.length > 0 && `, ${done.length} done`}
              </p>
              <div className="flex gap-1">
                <button type="button" className={btn} onClick={() => picker.current?.click()}>
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
                <button type="button" className={btn} onClick={() => setJobs([])} disabled={running}>
                  Clear
                </button>
              </div>
            </div>
            <ul className="max-h-[26rem] flex-1 divide-y divide-line overflow-y-auto">
              {jobs.map((j) => (
                <li key={j.id} className="relative flex items-center gap-3 px-4 py-2" data-testid="recipe-job" data-status={j.status}>
                  {j.status === "running" && <div aria-hidden className="absolute inset-y-0 left-0 bg-accent-soft" style={{ width: `${j.progress * 100}%` }} />}
                  <div className="relative min-w-0 flex-1">
                    <p className="truncate text-[0.86rem] text-ink">{j.file.name}</p>
                    <p className="tabular text-[0.74rem] text-mute">
                      {j.status === "error" ? <span className="text-bad">{j.error}</span> : j.out ? `${bytes(j.file.size)} → ${bytes(j.out.blob.size)} ${j.out.name.split(".").pop()!.toUpperCase()}` : bytes(j.file.size)}
                    </p>
                  </div>
                  {j.out && (
                    <>
                      {canShare(j.out.blob, j.out.name) && (
                        <button type="button" className="press relative p-1.5 text-mute hover:text-ink" onClick={() => void shareFile(j.out!.blob, j.out!.name, () => download(j.out!.blob, j.out!.name))} aria-label={`Share ${j.out.name}`}>
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button type="button" className="press relative rounded-md px-2 py-1 text-[0.78rem] font-medium text-accent hover:bg-accent-soft" onClick={() => download(j.out!.blob, j.out!.name)}>
                        Save
                      </button>
                    </>
                  )}
                  <button type="button" className="press relative p-1.5 text-faint hover:text-ink" onClick={() => setJobs((all) => all.filter((x) => x.id !== j.id))} aria-label={`Remove ${j.file.name}`} disabled={j.status === "running"}>
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="space-y-2 border-t border-line bg-canvas/40 p-4">
              <button type="button" className={`${primary} w-full`} onClick={() => void runAll()} disabled={running || !draft.steps.length} data-testid="run-recipe">
                <Play className="h-4 w-4" />
                {running ? "Running…" : `Run “${draft.name}” on ${jobs.length} image${jobs.length === 1 ? "" : "s"}`}
              </button>
              {done.length > 1 && (
                <div className={`grid gap-2 ${canShareAll ? "grid-cols-[1fr_auto]" : ""}`}>
                  <button type="button" className={`${btn} h-10!`} onClick={() => void saveAll()} disabled={zipping} data-testid="recipe-save-all">
                    {zipping ? "Packing…" : `Save all ${done.length} as ZIP`}
                  </button>
                  {canShareAll && (
                    <button type="button" className={`${btn} h-10!`} onClick={() => void shareAll()} aria-label="Share all">
                      <Share2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
