import type { Capabilities } from "./routes";
import type { JobOptions, ProgressFn, WorkerResult } from "./types";
import { Cancelled } from "./types";

const HEADERS = { "X-Requested-With": "AllConverter" };

export async function fetchCapabilities(): Promise<Capabilities | null> {
  try {
    const res = await fetch("/api/capabilities", { headers: HEADERS });
    return res.ok ? ((await res.json()) as Capabilities) : null;
  } catch {
    return null;
  }
}

interface JobState {
  status: "queued" | "running" | "done" | "error";
  progress: number;
  stage: string;
  out_name: string | null;
  size: number | null;
  error: string | null;
}

function upload(file: Blob, name: string, target: string, operation: string, options: JobOptions, progress: ProgressFn, signal?: AbortSignal) {
  return new Promise<{ id: string; token: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/jobs");
    xhr.setRequestHeader("X-Requested-With", "AllConverter");
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("X-File-Name", encodeURIComponent(name));
    xhr.setRequestHeader("X-Target", target);
    xhr.setRequestHeader("X-Operation", operation);
    // options can hold passwords, so they travel in a header rather than the url
    xhr.setRequestHeader("X-Job-Options", encodeURIComponent(JSON.stringify(toServerOptions(options))));
    xhr.upload.onprogress = (e) => e.lengthComputable && progress(e.loaded / e.total, "uploading");
    xhr.onload = () => {
      if (xhr.status === 202) resolve(JSON.parse(xhr.responseText));
      else reject(new Error(detail(xhr.responseText) ?? `Server error ${xhr.status}`));
    };
    xhr.onerror = () => reject(new Error("Network error while uploading."));
    xhr.onabort = () => reject(new Cancelled());
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(file);
  });
}

function detail(body: string): string | null {
  try {
    const d = JSON.parse(body).detail;
    return typeof d === "string" ? d : null;
  } catch {
    return null;
  }
}

function toServerOptions(o: JobOptions): Record<string, unknown> {
  const { tier, ...rest } = o;
  return { ...rest, ...(tier ? { quality: tier } : {}) };
}

function follow(id: string, token: string, progress: ProgressFn, signal?: AbortSignal): Promise<JobState> {
  return new Promise((resolve, reject) => {
    const es = new EventSource(`/api/jobs/${id}/events?token=${encodeURIComponent(token)}`);
    let last: JobState | null = null;
    const close = () => es.close();
    signal?.addEventListener("abort", () => {
      close();
      reject(new Cancelled());
    }, { once: true });
    es.onmessage = (e) => {
      const state = JSON.parse(e.data) as JobState;
      last = state;
      if (state.status === "running" || state.status === "queued") progress(state.progress, state.stage);
      if (state.status === "done" || state.status === "error") {
        close();
        resolve(state);
      }
    };
    es.onerror = async () => {
      close();
      // the stream can drop behind proxies; a single status read settles it
      try {
        const res = await fetch(`/api/jobs/${id}?token=${encodeURIComponent(token)}`);
        if (res.status === 404) return reject(new Error("The server dropped this job."));
        const state = (await res.json()) as JobState;
        if (state.status === "done" || state.status === "error") resolve(state);
        else resolve(await poll(id, token, progress, signal));
      } catch {
        reject(new Error(last ? "Lost connection to the server." : "Could not reach the server."));
      }
    };
  });
}

async function poll(id: string, token: string, progress: ProgressFn, signal?: AbortSignal): Promise<JobState> {
  for (;;) {
    if (signal?.aborted) throw new Cancelled();
    await new Promise((r) => setTimeout(r, 700));
    const res = await fetch(`/api/jobs/${id}?token=${encodeURIComponent(token)}`, { signal });
    if (!res.ok) throw new Error(res.status === 404 ? "The server dropped this job." : `Server error ${res.status}`);
    const state = (await res.json()) as JobState;
    if (state.status === "done" || state.status === "error") return state;
    progress(state.progress, state.stage);
  }
}

async function download(url: string, total: number | null, progress: ProgressFn, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status}).`);
  let received = 0;
  const counter = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, ctrl) {
      received += chunk.length;
      if (total) progress(received / total, "downloading");
      ctrl.enqueue(chunk);
    },
  });
  // a blob assembled by the browser can live on disk; an array of chunks would stay in js memory
  return new Response(res.body.pipeThrough(counter)).blob();
}

// each server job holds an upload and a server worker, so only a few run at once
let freeSlots = 3;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  while (freeSlots === 0) await new Promise<void>((r) => waiting.push(r));
  freeSlots--;
  try {
    return await fn();
  } finally {
    freeSlots++;
    waiting.shift()?.();
  }
}

/**
 * Upload, server-side conversion and download mapped onto one 0..1 progress:
 * 30% upload, 60% processing, 10% download.
 */
export function convertOnServer(...args: Parameters<typeof convertOnServerNow>) {
  return slot(() => convertOnServerNow(...args));
}

async function convertOnServerNow(
  file: Blob,
  name: string,
  target: string,
  operation: string,
  options: JobOptions,
  progress: ProgressFn,
  signal?: AbortSignal,
): Promise<WorkerResult & { outName: string | null }> {
  const job = await upload(file, name, target, operation, options, (p, s) => progress(p * 0.3, s), signal);
  const cleanup = () => fetch(`/api/jobs/${job.id}?token=${encodeURIComponent(job.token)}`, { method: "DELETE", headers: HEADERS }).catch(() => {});
  try {
    const state = await follow(job.id, job.token, (p, s) => progress(0.3 + p * 0.6, s), signal);
    if (state.status === "error") throw new Error(state.error ?? "Conversion failed on the server.");
    const blob = await download(`/api/jobs/${job.id}/result?token=${encodeURIComponent(job.token)}`, state.size, (p, s) => progress(0.9 + p * 0.1, s), signal);
    const outName = state.out_name;
    const ext = outName?.endsWith(".zip") ? outName.split(".").slice(-2).join(".") : undefined;
    return { blob, ext, outName };
  } finally {
    // results are not kept server side once the browser holds them
    void cleanup();
  }
}
