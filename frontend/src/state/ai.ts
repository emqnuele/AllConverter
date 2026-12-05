import { create } from "zustand";
import { accepts, runAi, type AiTool } from "@/engine/ai";
import { canonical, extOf, stemOf } from "@/engine/formats";
import type { Engine } from "@/engine/routes";
import type { AiPreset, CutoutSettings, DenoiseSettings } from "@/engine/types";
import { Cancelled } from "@/engine/types";
import { frameProgress } from "@/lib/progress";
import { makeThumbnail } from "@/lib/thumbs";
import { useStore, type Status } from "./store";

export interface AiOutput {
  blob: Blob;
  name: string;
  url: string;
  ext: string;
  width?: number;
  height?: number;
}

export interface AiJob {
  id: string;
  file: File;
  ext: string;
  /** picked from the file: pictures lose their background, recordings lose their noise */
  tool: AiTool | null;
  status: Status;
  progress: number;
  stage: string;
  engine?: Engine;
  result?: AiOutput;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
  thumb?: string;
}

export const DEFAULT_CUTOUT: CutoutSettings = { quality: "fast", background: "transparent", color: "#ffffff", format: "png", crop: false };
export const DEFAULT_DENOISE: DenoiseSettings = { strength: "balanced" };

const QUALITY_KEY = "ac-ai-quality";

// the heavy model is a deliberate choice with a big download behind it, so it is remembered between visits
function loadQuality(): CutoutSettings["quality"] {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(QUALITY_KEY) === "best" ? "best" : "fast";
  } catch {
    return "fast";
  }
}

const toolFor = (ext: string): AiTool | null => (accepts("cutout", ext) ? "cutout" : accepts("denoise", ext) ? "denoise" : null);

interface State {
  jobs: AiJob[];
  cutout: CutoutSettings;
  denoise: DenoiseSettings;
  addFiles(files: File[]): void;
  remove(id: string): void;
  clear(): void;
  /** a change makes finished files of that tool stale, so they go back to waiting */
  setCutout(patch: Partial<CutoutSettings>): void;
  setDenoise(patch: Partial<DenoiseSettings>): void;
  /** a page such as /ai/white-background starts from its own settings */
  applyPreset(preset: AiPreset): void;
  runAll(): void;
  runOne(id: string): void;
  cancel(id: string): void;
  requestThumb(id: string): void;
}

const controllers = new Map<string, AbortController>();
const thumbRequested = new Set<string>();

export const useAi = create<State>((set, get) => {
  const patch = (id: string, p: Partial<AiJob>) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...p } : j)) }));

  const reset = (tool: AiTool) => (j: AiJob): AiJob => {
    if (j.tool !== tool || j.status === "running" || j.status === "queued") return j;
    if (j.result) URL.revokeObjectURL(j.result.url);
    return { ...j, status: "idle", progress: 0, stage: "", result: undefined, error: undefined };
  };

  const run = async (id: string) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job?.tool) return;
    const ctrl = new AbortController();
    controllers.set(id, ctrl);
    // the clock starts when the file leaves the queue: models run one file at a time, and waiting is not work
    const tracker = frameProgress((p, stage) => {
      const startedAt = get().jobs.find((j) => j.id === id)?.startedAt ?? performance.now();
      patch(id, { status: "running", progress: p, stage, startedAt });
    });
    patch(id, { status: "queued", progress: 0, stage: "waiting", startedAt: undefined, error: undefined });
    try {
      const out = await runAi({
        tool: job.tool,
        file: job.file,
        cutout: get().cutout,
        denoise: get().denoise,
        allowServer: useStore.getState().allowServer,
        progress: tracker.push,
        signal: ctrl.signal,
        onEngine: (engine) => patch(id, { engine }),
      });
      tracker.settle();
      const old = get().jobs.find((j) => j.id === id)?.result;
      if (old) URL.revokeObjectURL(old.url);
      const suffix = job.tool === "cutout" ? "-cutout" : "-clean";
      patch(id, {
        status: "done",
        progress: 1,
        stage: "done",
        engine: out.engine,
        finishedAt: performance.now(),
        result: {
          blob: out.blob,
          name: `${stemOf(job.file.name)}${suffix}.${out.ext}`,
          url: URL.createObjectURL(out.blob),
          ext: out.ext,
          width: out.width,
          height: out.height,
        },
      });
    } catch (e) {
      tracker.settle();
      if (ctrl.signal.aborted || e instanceof Cancelled || (e as Error).name === "Cancelled") patch(id, { status: "idle", progress: 0, stage: "", engine: undefined });
      else patch(id, { status: "error", error: (e as Error).message || "Something went wrong.", finishedAt: performance.now() });
    } finally {
      controllers.delete(id);
    }
  };

  return {
    jobs: [],
    cutout: { ...DEFAULT_CUTOUT, quality: loadQuality() },
    denoise: DEFAULT_DENOISE,

    addFiles: (files) => {
      const existing = new Set(get().jobs.map((j) => `${j.file.name}:${j.file.size}:${j.file.lastModified}`));
      const fresh: AiJob[] = files
        .filter((f) => !existing.has(`${f.name}:${f.size}:${f.lastModified}`))
        .map((file) => {
          const ext = canonical(extOf(file.name));
          return { id: crypto.randomUUID(), file, ext, tool: toolFor(ext), status: "idle", progress: 0, stage: "" };
        });
      if (fresh.length) set((s) => ({ jobs: [...s.jobs, ...fresh] }));
    },

    remove: (id) => {
      controllers.get(id)?.abort();
      const j = get().jobs.find((x) => x.id === id);
      if (j?.result) URL.revokeObjectURL(j.result.url);
      if (j?.thumb) URL.revokeObjectURL(j.thumb);
      set((s) => ({ jobs: s.jobs.filter((x) => x.id !== id) }));
    },

    clear: () => {
      for (const j of get().jobs) {
        controllers.get(j.id)?.abort();
        if (j.result) URL.revokeObjectURL(j.result.url);
        if (j.thumb) URL.revokeObjectURL(j.thumb);
      }
      set({ jobs: [] });
    },

    setCutout: (p) => {
      const next = { ...get().cutout, ...p };
      // jpg cannot hold transparency, so picking it while the background is see-through fills it with white
      if (p.format === "jpg" && next.background === "transparent") next.background = "color";
      if (p.background === "transparent" && next.format === "jpg") next.format = "png";
      if (JSON.stringify(next) === JSON.stringify(get().cutout)) return;
      if (p.quality) {
        try {
          localStorage.setItem(QUALITY_KEY, p.quality);
        } catch {
          // storage can be full or blocked; the choice then lasts until the tab closes
        }
      }
      set((s) => ({ cutout: next, jobs: s.jobs.map(reset("cutout")) }));
    },

    setDenoise: (p) => {
      const next = { ...get().denoise, ...p };
      if (JSON.stringify(next) === JSON.stringify(get().denoise)) return;
      set((s) => ({ denoise: next, jobs: s.jobs.map(reset("denoise")) }));
    },

    applyPreset: (preset) => {
      const s = get();
      // pages set what the result looks like; which model makes it stays the person's choice
      const cutout = { ...DEFAULT_CUTOUT, quality: s.cutout.quality, ...preset.cutout };
      const denoise = { ...DEFAULT_DENOISE, ...preset.denoise };
      if (JSON.stringify(cutout) !== JSON.stringify(s.cutout)) set((st) => ({ cutout, jobs: st.jobs.map(reset("cutout")) }));
      if (JSON.stringify(denoise) !== JSON.stringify(s.denoise)) set((st) => ({ denoise, jobs: st.jobs.map(reset("denoise")) }));
    },

    runAll: () => {
      for (const j of get().jobs) if ((j.status === "idle" || j.status === "error") && j.tool) void run(j.id);
    },

    runOne: (id) => void run(id),

    cancel: (id) => controllers.get(id)?.abort(),

    requestThumb: (id) => {
      if (thumbRequested.has(id)) return;
      thumbRequested.add(id);
      const j = get().jobs.find((x) => x.id === id);
      if (!j) return;
      void makeThumbnail(j.file, j.ext).then((thumb) => {
        if (!thumb) return;
        if (get().jobs.some((x) => x.id === id)) patch(id, { thumb });
        else URL.revokeObjectURL(thumb);
      });
    },
  };
});
