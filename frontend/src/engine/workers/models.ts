/// <reference lib="webworker" />
// AI models are large, so they are fetched once from this site and kept in Cache Storage for every later visit

import { MODEL_CACHE, type ModelSpec } from "../aiModels";
import type { ProgressFn } from "../types";

async function fromCache(url: string): Promise<ArrayBuffer | null> {
  try {
    const hit = await (await caches.open(MODEL_CACHE)).match(url);
    return hit ? await hit.arrayBuffer() : null;
  } catch {
    // private windows and some embedded browsers have no cache storage
    return null;
  }
}

async function store(url: string, body: Uint8Array) {
  try {
    const cache = await caches.open(MODEL_CACHE);
    await cache.put(url, new Response(body as BlobPart, { headers: { "Content-Type": "application/octet-stream", "Content-Length": String(body.byteLength) } }));
    // earlier model versions are dead weight once a new one is stored
    const current = new URL(url, self.location.href).pathname;
    const family = current.replace(/-v\d+\.onnx$/, "-v");
    for (const key of await cache.keys()) {
      const path = new URL(key.url).pathname;
      if (path !== current && path.startsWith(family)) await cache.delete(key);
    }
  } catch {
    // a full disk only means the model is downloaded again next time
  }
}

// a server without the model may answer with its web page instead, which must never be kept as the model
const looksLikeModel = (bytes: Uint8Array, spec: ModelSpec) => bytes.byteLength >= spec.bytes * 0.9 && bytes[0] !== 0x3c;

async function forget(url: string) {
  try {
    await (await caches.open(MODEL_CACHE)).delete(url);
  } catch {
    // nothing to forget without cache storage
  }
}

const NOT_INSTALLED = "The AI model is not installed on this server.";

/** The model bytes, from the cache when possible; download progress is reported between 0 and `span`. */
export async function loadModel(spec: ModelSpec, progress: ProgressFn, span = 0.5): Promise<ArrayBuffer> {
  const cached = await fromCache(spec.url);
  if (cached && looksLikeModel(new Uint8Array(cached), spec)) return cached;
  if (cached) await forget(spec.url);
  progress(0.01, "downloading model");
  const res = await fetch(spec.url);
  if (!res.ok || !res.body) throw new Error(res.status === 404 ? NOT_INSTALLED : `The AI model could not be downloaded (${res.status}).`);
  if (/html/i.test(res.headers.get("Content-Type") ?? "")) throw new Error(NOT_INSTALLED);
  // a compressed response's length counts the bytes on the wire, but the reader hands out the decoded model
  const total = (!res.headers.has("Content-Encoding") && Number(res.headers.get("Content-Length"))) || spec.bytes;
  const out = new Uint8Array(total);
  let buf = out;
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.byteLength > buf.byteLength) {
      // the length header was missing or wrong
      const bigger = new Uint8Array(Math.max(buf.byteLength * 2, got + value.byteLength));
      bigger.set(buf.subarray(0, got));
      buf = bigger;
    }
    buf.set(value, got);
    got += value.byteLength;
    progress(Math.min(span, (got / total) * span), "downloading model");
  }
  const bytes = got === buf.byteLength ? buf : buf.slice(0, got);
  if (!looksLikeModel(bytes, spec)) throw new Error(NOT_INSTALLED);
  await store(spec.url, bytes);
  return bytes.buffer as ArrayBuffer;
}
