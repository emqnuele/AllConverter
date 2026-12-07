/// <reference lib="webworker" />
// onnxruntime for the AI workers: the webgpu build where the device has a usable gpu, the wasm build everywhere,
// and a quiet move from one to the other when a driver or a memory limit says no

import type { ModelSpec } from "../aiModels";
import type { ProgressFn } from "../types";
import { loadModel } from "./models";

export type Ort = typeof import("onnxruntime-web/wasm");
export type Session = import("onnxruntime-web/wasm").InferenceSession;
export type Tensor = import("onnxruntime-web/wasm").Tensor;
export type Backend = "webgpu" | "wasm";

const threads = () => (self.crossOriginIsolated ? Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) : 1);

let wasmModule: Promise<Ort> | null = null;
let gpuModule: Promise<Ort> | null = null;

export function ort(backend: Backend): Promise<Ort> {
  if (backend === "wasm") {
    wasmModule ??= import("onnxruntime-web/wasm").then((mod) => {
      mod.env.wasm.numThreads = threads();
      return mod;
    });
    return wasmModule;
  }
  gpuModule ??= import("onnxruntime-web/webgpu").then((mod) => {
    mod.env.wasm.numThreads = threads();
    mod.env.webgpu.powerPreference = "high-performance";
    return mod as unknown as Ort;
  });
  return gpuModule;
}

let gpuUsable: Promise<boolean> | null = null;

/** True when the browser hands out a gpu adapter; the first failed run turns this off for the rest of the worker's life. */
export function hasGpu(): Promise<boolean> {
  gpuUsable ??= (async () => {
    try {
      const adapter = await (navigator as Navigator & { gpu?: GPU }).gpu?.requestAdapter({ powerPreference: "high-performance" });
      return !!adapter;
    } catch {
      return false;
    }
  })();
  return gpuUsable;
}

export function gpuFailed(e: unknown) {
  console.warn("[allconverter] webgpu failed, using the cpu:", e);
  gpuUsable = Promise.resolve(false);
}

export interface Loaded {
  ort: Ort;
  session: Session;
  backend: Backend;
}

/** A session for one model on one backend; the bytes come from the cache when they can. */
export async function openSession(spec: ModelSpec, backend: Backend, progress: ProgressFn, span: [number, number] = [0, 0.4]): Promise<Loaded> {
  const mod = await ort(backend);
  const [from, to] = span;
  const bytes = await loadModel(spec, (p, stage) => progress(from + p * (to - from), stage), 1);
  progress(to, "starting the model");
  const session = await mod.InferenceSession.create(new Uint8Array(bytes), {
    executionProviders: [backend],
    graphOptimizationLevel: "all",
  });
  return { ort: mod, session, backend };
}

/**
 * Keeps one session per key alive between files, and opens it on the gpu first when asked to.
 * `run` gets the loaded session; if it throws on the gpu, the session is dropped and the job runs again on the cpu.
 */
export class ModelSlot {
  private current: { key: string; loaded: Promise<Loaded> } | null = null;

  async get(key: string, open: (backend: Backend) => Promise<Loaded>, backend: Backend): Promise<Loaded> {
    const full = `${key}:${backend}`;
    if (this.current?.key === full) return this.current.loaded;
    await this.release();
    const loaded = open(backend);
    this.current = { key: full, loaded };
    loaded.catch(() => {
      if (this.current?.key === full) this.current = null;
    });
    return loaded;
  }

  async release() {
    const old = this.current;
    this.current = null;
    if (old) await old.loaded.then((l) => l.session.release()).catch(() => {});
  }

  /** Runs `job` on the gpu when one is usable and `preferGpu` is set, falling back to the cpu on any gpu error. */
  async run<T>(key: string, preferGpu: boolean, open: (backend: Backend) => Promise<Loaded>, job: (l: Loaded) => Promise<T>): Promise<T> {
    if (preferGpu && (await hasGpu())) {
      try {
        return await job(await this.get(key, open, "webgpu"));
      } catch (e) {
        gpuFailed(e);
        await this.release();
      }
    }
    return job(await this.get(key, open, "wasm"));
  }
}
