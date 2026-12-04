import { create } from "zustand";
import { convert } from "@/engine";
import { canonical, categoryOf, extOf, stemOf, type Category } from "@/engine/formats";
import { defaultTarget, type Capabilities, type Engine } from "@/engine/routes";
import type { DocumentOptions, ImageOptions, MediaOptions } from "@/engine/types";
import { Cancelled } from "@/engine/types";
import { makeThumbnail } from "@/lib/thumbs";

export type Status = "idle" | "queued" | "running" | "done" | "error";

export interface Result {
  blob: Blob;
  name: string;
  url: string;
}

export interface Item {
  id: string;
  file: File;
  ext: string;
  category: Category;
  target: string | null;
  status: Status;
  progress: number;
  stage: string;
  engine?: Engine;
  result?: Result;
  error?: string;
  startedAt?: number;
  finishedAt?: number;
  thumb?: string;
}

export interface Options {
  image: ImageOptions;
  media: MediaOptions;
  document: DocumentOptions;
}

export interface HistoryEntry {
  name: string;
  target: string;
  at: number;
  engine: Engine;
}

interface State {
  items: Item[];
  caps: Capabilities | null;
  capsState: "loading" | "ready" | "offline";
  options: Options;
  allowServer: boolean;
  history: HistoryEntry[];
  /** set by a conversion page such as /convert/heic-to-jpg */
  preferred: { from: string; to: string } | null;

  setPreferred(p: { from: string; to: string } | null): void;
  setCaps(caps: Capabilities | null): void;
  addFiles(files: File[]): void;
  remove(id: string): void;
  clear(): void;
  setTarget(id: string, target: string): void;
  setTargetForAll(target: string): void;
  setOptions<K extends keyof Options>(key: K, patch: Partial<Options[K]>): void;
  setAllowServer(v: boolean): void;
  convertAll(): void;
  convertOne(id: string): void;
  cancel(id: string): void;
  clearHistory(): void;
  /** previews are made only for rows that scroll into view */
  requestThumb(id: string): void;
}

const controllers = new Map<string, AbortController>();
const thumbRequested = new Set<string>();
const HISTORY_KEY = "ac-history-v2";
const SERVER_KEY = "ac-allow-server";

// the store module is also evaluated during prerendering, where there is no storage
const storage = typeof localStorage === "undefined" ? null : localStorage;

function loadHistory(): HistoryEntry[] {
  try {
    if (!storage) return [];
    return JSON.parse(storage.getItem(HISTORY_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export const useStore = create<State>((set, get) => {
  const patch = (id: string, p: Partial<Item>) =>
    set((s) => ({ items: s.items.map((it) => (it.id === id ? { ...it, ...p } : it)) }));

  const run = async (id: string) => {
    const item = get().items.find((i) => i.id === id);
    if (!item || !item.target) return;
    const ctrl = new AbortController();
    controllers.set(id, ctrl);
    const { options, caps, allowServer } = get();
    const opts = { ...options.image, ...options.media, ...options.document };
    // progress events arrive far faster than frames; coalesce them per animation frame
    let pending: { p: number; s: string } | null = null;
    let raf = 0;
    // progress travels on its own message channel, so a last update can arrive after the result
    let settled = false;
    const progress = (p: number, s: string) => {
      if (settled) return;
      pending = { p, s };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (pending && !settled) patch(id, { status: "running", progress: pending.p, stage: pending.s });
        });
    };
    patch(id, { status: "queued", progress: 0, stage: "waiting", startedAt: performance.now(), error: undefined });
    try {
      const target = item.target;
      const out = await convert({
        file: item.file,
        target,
        options: opts,
        caps,
        allowServer,
        progress,
        signal: ctrl.signal,
        onEngine: (engine) => {
          patch(id, { engine });
        },
      });
      settled = true;
      cancelAnimationFrame(raf);
      const ext = out.ext ?? target;
      const name = `${stemOf(item.file.name)}.${ext}`;
      const old = get().items.find((i) => i.id === id)?.result;
      if (old) URL.revokeObjectURL(old.url);
      patch(id, {
        status: "done",
        progress: 1,
        stage: "done",
        engine: out.engine,
        finishedAt: performance.now(),
        result: { blob: out.blob, name, url: URL.createObjectURL(out.blob) },
      });
      const history = [{ name: item.file.name, target, at: Date.now(), engine: out.engine }, ...get().history].slice(0, 12);
      set({ history });
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
    } catch (e) {
      settled = true;
      cancelAnimationFrame(raf);
      // an aborted fetch rejects with its own AbortError rather than Cancelled
      if (ctrl.signal.aborted || e instanceof Cancelled || (e as Error).name === "Cancelled") {
        patch(id, { status: "idle", progress: 0, stage: "", engine: undefined });
      } else {
        patch(id, { status: "error", error: (e as Error).message || "Conversion failed.", finishedAt: performance.now() });
      }
    } finally {
      controllers.delete(id);
    }
  };

  const pick = (ext: string, caps: Capabilities | null) => {
    const pref = get().preferred;
    return pref && pref.from === ext ? pref.to : defaultTarget(ext, caps);
  };

  // every engine queues inside its own pool, so all files can be dispatched at once
  const schedule = (id: string) => void run(id);

  return {
    items: [],
    caps: null,
    capsState: "loading",
    options: { image: { quality: 82 }, media: { tier: "balanced" }, document: { dpi: 150 } },
    allowServer: storage?.getItem(SERVER_KEY) !== "false",
    history: loadHistory(),
    preferred: null,

    setPreferred: (preferred) => {
      set({ preferred });
      // files already waiting follow the page's conversion when they match it
      if (preferred)
        set((s) => ({ items: s.items.map((it) => (it.ext === preferred.from && it.status === "idle" ? { ...it, target: preferred.to } : it)) }));
    },

    setCaps: (caps) => {
      set({ caps, capsState: caps ? "ready" : "offline" });
      set((s) => ({ items: s.items.map((it) => (it.target ? it : { ...it, target: pick(it.ext, caps) })) }));
    },

    addFiles: (files) => {
      const existing = new Set(get().items.map((i) => `${i.file.name}:${i.file.size}:${i.file.lastModified}`));
      const fresh: Item[] = files
        .filter((f) => !existing.has(`${f.name}:${f.size}:${f.lastModified}`))
        .map((file) => {
          const ext = canonical(extOf(file.name));
          return {
            id: crypto.randomUUID(),
            file,
            ext,
            category: categoryOf(ext),
            target: pick(ext, get().caps),
            status: "idle",
            progress: 0,
            stage: "",
          };
        });
      if (!fresh.length) return;
      // a newly added file follows the choice already made for files of its kind
      const chosen = new Map(get().items.map((i) => [i.category, i.target]));
      const withTargets = fresh.map((it) => {
        const prev = chosen.get(it.category);
        return prev && prev !== it.ext && get().preferred?.from !== it.ext ? { ...it, target: prev } : it;
      });
      set((s) => ({ items: [...s.items, ...withTargets] }));
    },

    requestThumb: (id) => {
      if (thumbRequested.has(id)) return;
      thumbRequested.add(id);
      const it = get().items.find((i) => i.id === id);
      if (!it) return;
      void makeThumbnail(it.file, it.ext).then((thumb) => {
        if (!thumb) return;
        if (get().items.some((i) => i.id === id)) patch(id, { thumb });
        else URL.revokeObjectURL(thumb);
      });
    },

    remove: (id) => {
      controllers.get(id)?.abort();
      const it = get().items.find((i) => i.id === id);
      if (it?.result) URL.revokeObjectURL(it.result.url);
      if (it?.thumb) URL.revokeObjectURL(it.thumb);
      set((s) => ({ items: s.items.filter((i) => i.id !== id) }));
    },

    clear: () => {
      for (const it of get().items) {
        controllers.get(it.id)?.abort();
        if (it.result) URL.revokeObjectURL(it.result.url);
        if (it.thumb) URL.revokeObjectURL(it.thumb);
      }
      set({ items: [] });
    },

    setTarget: (id, target) => patch(id, { target, status: "idle", progress: 0, result: undefined, error: undefined }),

    setTargetForAll: (target) =>
      set((s) => ({
        items: s.items.map((it) => (it.status === "running" || it.status === "queued" ? it : { ...it, target, status: "idle", progress: 0, result: undefined, error: undefined })),
      })),

    setOptions: (key, p) => set((s) => ({ options: { ...s.options, [key]: { ...s.options[key], ...p } } })),

    setAllowServer: (v) => {
      localStorage.setItem(SERVER_KEY, String(v));
      set({ allowServer: v });
    },

    convertAll: () => {
      for (const it of get().items) if (it.status === "idle" || it.status === "error") schedule(it.id);
    },

    convertOne: (id) => schedule(id),

    cancel: (id) => controllers.get(id)?.abort(),

    clearHistory: () => {
      localStorage.removeItem(HISTORY_KEY);
      set({ history: [] });
    },
  };
});
