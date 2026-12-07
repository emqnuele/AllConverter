import { sizeLimit } from "@/lib/format";
import type { Capabilities } from "./routes";
import type { JobOptions, ProgressFn, WorkerResult } from "./types";
import { Cancelled } from "./types";

const HEADERS = { "X-Requested-With": "AllConverter" };

let maxFileSize: number | null = null;

export async function fetchCapabilities(): Promise<Capabilities | null> {
  try {
    const res = await fetch("/api/capabilities", { headers: HEADERS });
    if (!res.ok) return null;
    const caps = (await res.json()) as Capabilities;
    maxFileSize = caps.max_file_size;
    return caps;
  } catch {
    return null;
  }
}

/** The reason a file can't go to the server, or null when it fits. */
export function serverSizeError(size: number, limit: number | null = maxFileSize): string | null {
  return limit !== null && size > limit ? `Too large for the server, which takes files up to ${sizeLimit(limit)}.` : null;
}

interface JobState {
  status: "uploading" | "queued" | "running" | "done" | "error";
  progress: number;
  stage: string;
  out_name: string | null;
  size: number | null;
  error: string | null;
}

interface Job {
  id: string;
  token: string;
}

// cloudflare rejects request bodies over 100 MB, so larger files go up in pieces below that
const CHUNK_SIZE = 64 * 1024 * 1024;
const CHUNK_RETRIES = 4;

class RequestFailed extends Error {
  constructor(message: string, readonly status: number, readonly offset: number | null = null, readonly retryAfter: number | null = null) {
    super(message);
    this.name = "RequestFailed";
  }

  /** Network drops, server hiccups and a piece still in flight are worth another try. */
  get retryable(): boolean {
    return this.status === 0 || this.status === 409 || this.status >= 500;
  }
}

function send<T>(
  method: string,
  url: string,
  body: Blob | null,
  headers: Record<string, string>,
  expected: number,
  onSent: (loaded: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (signal?.aborted) return reject(new Cancelled());
    const xhr = new XMLHttpRequest();
    xhr.open(method, url);
    for (const [k, v] of Object.entries({ ...HEADERS, ...headers })) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onSent(e.loaded);
    xhr.onload = () => {
      if (xhr.status === expected) return resolve(JSON.parse(xhr.responseText) as T);
      const offset = xhr.getResponseHeader("X-Upload-Offset");
      const after = Number(xhr.getResponseHeader("Retry-After"));
      reject(new RequestFailed(detail(xhr.responseText) ?? `Server error ${xhr.status}`, xhr.status, offset === null ? null : Number(offset), after > 0 ? after : null));
    };
    xhr.onerror = () => reject(new RequestFailed("Network error while uploading.", 0));
    xhr.onabort = () => reject(new Cancelled());
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Cancelled());
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new Cancelled());
    }, { once: true });
  });
}

function jobUrl(job: Job, suffix = ""): string {
  return `/api/jobs/${job.id}${suffix}?token=${encodeURIComponent(job.token)}`;
}

function removeJob(job: Job): void {
  void fetch(jobUrl(job), { method: "DELETE", headers: HEADERS }).catch(() => {});
}

// a full or overloaded server may stay that way, so after this long the file gives up; a 429 only means this visitor's own files are ahead, so it waits for them
const BUSY_GIVE_UP_MS = 10 * 60 * 1000;

/** A busy or full server says when to come back; the file waits for it instead of failing. */
async function whenFree<T>(start: () => Promise<T>, progress: ProgressFn, signal?: AbortSignal): Promise<T> {
  const since = Date.now();
  for (;;) {
    try {
      return await start();
    } catch (e) {
      if (!(e instanceof RequestFailed) || (e.status !== 429 && e.status !== 503)) throw e;
      if (e.status === 503 && Date.now() - since > BUSY_GIVE_UP_MS) throw e;
      progress(0, "waiting for the server");
      await wait(Math.min(60, e.retryAfter ?? 10) * 1000, signal);
    }
  }
}

async function upload(file: Blob, name: string, target: string, operation: string, options: JobOptions, progress: ProgressFn, signal?: AbortSignal): Promise<Job> {
  const headers = {
    "Content-Type": "application/octet-stream",
    "X-File-Name": encodeURIComponent(name),
    "X-Target": target,
    "X-Operation": operation,
    // options can hold passwords, so they travel in a header rather than the url
    "X-Job-Options": encodeURIComponent(JSON.stringify(toServerOptions(options))),
  };
  const sent = (loaded: number) => progress(Math.min(1, loaded / (file.size || 1)), "uploading");
  if (file.size <= CHUNK_SIZE) return whenFree(() => send<Job>("POST", "/api/jobs", file, headers, 202, sent, signal), progress, signal);

  const job = await whenFree(() => send<Job>("POST", "/api/jobs/chunked", null, { ...headers, "X-Upload-Length": String(file.size) }, 201, () => {}, signal), progress, signal);
  try {
    let offset = 0;
    let failures = 0;
    while (offset < file.size) {
      const start = offset;
      try {
        const piece = file.slice(start, start + CHUNK_SIZE);
        offset = (await send<{ received: number }>("PATCH", jobUrl(job, "/content"), piece, { "X-Upload-Offset": String(start) }, 200, (n) => sent(start + n), signal)).received;
        failures = 0;
      } catch (e) {
        if (!(e instanceof RequestFailed) || !e.retryable || ++failures > CHUNK_RETRIES) throw e;
        // after a dropped connection the server says where it actually stopped
        if (e.offset !== null) offset = e.offset;
        await wait(500 * 2 ** failures, signal);
      }
    }
  } catch (e) {
    removeJob(job);
    throw e;
  }
  return job;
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
async function slot<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  while (freeSlots === 0) {
    // a file cancelled while it waits its turn leaves the line at once
    await new Promise<void>((resolve, reject) => {
      const go = () => {
        signal?.removeEventListener("abort", stop);
        resolve();
      };
      const stop = () => {
        const at = waiting.indexOf(go);
        if (at >= 0) waiting.splice(at, 1);
        reject(new Cancelled());
      };
      if (signal?.aborted) return reject(new Cancelled());
      waiting.push(go);
      signal?.addEventListener("abort", stop, { once: true });
    });
  }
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
  return slot(() => convertOnServerNow(...args), args[6]);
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
  const tooLarge = serverSizeError(file.size);
  if (tooLarge) throw new Error(tooLarge);
  const job = await upload(file, name, target, operation, options, (p, s) => progress(p * 0.3, s), signal);
  try {
    const state = await follow(job.id, job.token, (p, s) => progress(0.3 + p * 0.6, s), signal);
    if (state.status === "error") throw new Error(state.error ?? "Conversion failed on the server.");
    const blob = await download(jobUrl(job, "/result"), state.size, (p, s) => progress(0.9 + p * 0.1, s), signal);
    const outName = state.out_name;
    const ext = outName?.endsWith(".zip") ? outName.split(".").slice(-2).join(".") : undefined;
    return { blob, ext, outName };
  } finally {
    // results are not kept server side once the browser holds them
    removeJob(job);
  }
}
