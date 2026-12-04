import { create } from "zustand";
import { compress, compressKind, type CompressKind } from "@/engine/compress";
import { canonical, extOf, stemOf } from "@/engine/formats";
import type { Engine } from "@/engine/routes";
import type { CompressSettings } from "@/engine/types";
import { Cancelled } from "@/engine/types";
import { frameProgress } from "@/lib/progress";
import { makeThumbnail } from "@/lib/thumbs";
import { useStore, type Status } from "./store";

export interface Shrunk {
  blob: Blob;
  name: string;
  url: string;
  ext: string;
  kept: boolean;
  missed: boolean;
  width?: number;
  height?: number;
}

export interface Job {
  id: string;
  file: File;
  ext: string;
  kind: CompressKind | null;
  status: Status;
  progress: number;
  stage: string;
  engine?: Engine;
  result?: Shrunk;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
  thumb?: string;
}

export const DEFAULT_SETTINGS: CompressSettings = { mode: "level", level: "balanced", target: 1024 * 1024, imageFormat: "same" };

interface State {
  jobs: Job[];
  settings: CompressSettings;
  addFiles(files: File[]): void;
  remove(id: string): void;
  clear(): void;
  /** any change makes finished files stale, so they go back to waiting */
  setSettings(patch: Partial<CompressSettings>): void;
  /** a page such as /compress/image-to-100kb starts from its own goal */
  applyPreset(patch: Partial<CompressSettings>): void;
  compressAll(): void;
  compressOne(id: string): void;
  cancel(id: string): void;
  requestThumb(id: string): void;
}

const controllers = new Map<string, AbortController>();
const thumbRequested = new Set<string>();

export const useCompress = create<State>((set, get) => {
  const patch = (id: string, p: Partial<Job>) => set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...p } : j)) }));

  const reset = (j: Job): Job => {
    if (j.status === "running" || j.status === "queued") return j;
    if (j.result) URL.revokeObjectURL(j.result.url);
    return { ...j, status: "idle", progress: 0, stage: "", result: undefined, error: undefined };
  };

  const change = (next: CompressSettings) => {
    if (JSON.stringify(next) === JSON.stringify(get().settings)) return;
    set((s) => ({ settings: next, jobs: s.jobs.map(reset) }));
  };

  const run = async (id: string) => {
    const job = get().jobs.find((j) => j.id === id);
    if (!job?.kind) return;
    const ctrl = new AbortController();
    controllers.set(id, ctrl);
    const tracker = frameProgress((p, stage) => patch(id, { status: "running", progress: p, stage }));
    patch(id, { status: "queued", progress: 0, stage: "waiting", startedAt: performance.now(), error: undefined });
    try {
      const out = await compress({
        file: job.file,
        settings: get().settings,
        allowServer: useStore.getState().allowServer,
        progress: tracker.push,
        signal: ctrl.signal,
        onEngine: (engine) => patch(id, { engine }),
      });
      tracker.settle();
      const old = get().jobs.find((j) => j.id === id)?.result;
      if (old) URL.revokeObjectURL(old.url);
      patch(id, {
        status: "done",
        progress: 1,
        stage: "done",
        engine: out.engine,
        finishedAt: performance.now(),
        result: {
          blob: out.blob,
          name: `${stemOf(job.file.name)}.${out.ext}`,
          url: URL.createObjectURL(out.blob),
          ext: out.ext,
          kept: Boolean(out.kept),
          missed: Boolean(out.missed),
          width: out.width,
          height: out.height,
        },
      });
    } catch (e) {
      tracker.settle();
      if (ctrl.signal.aborted || e instanceof Cancelled || (e as Error).name === "Cancelled") patch(id, { status: "idle", progress: 0, stage: "", engine: undefined });
      else patch(id, { status: "error", error: (e as Error).message || "Compression failed.", finishedAt: performance.now() });
    } finally {
      controllers.delete(id);
    }
  };

  return {
    jobs: [],
    settings: DEFAULT_SETTINGS,

    addFiles: (files) => {
      const existing = new Set(get().jobs.map((j) => `${j.file.name}:${j.file.size}:${j.file.lastModified}`));
      const fresh: Job[] = files
        .filter((f) => !existing.has(`${f.name}:${f.size}:${f.lastModified}`))
        .map((file) => {
          const ext = canonical(extOf(file.name));
          return { id: crypto.randomUUID(), file, ext, kind: compressKind(ext), status: "idle", progress: 0, stage: "" };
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

    setSettings: (p) => change({ ...get().settings, ...p }),

    applyPreset: (p) => change({ ...DEFAULT_SETTINGS, ...p }),

    compressAll: () => {
      for (const j of get().jobs) if ((j.status === "idle" || j.status === "error") && j.kind) void run(j.id);
    },

    compressOne: (id) => void run(id),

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
