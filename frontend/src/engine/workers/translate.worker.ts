/// <reference lib="webworker" />
// firefox's translator runs here on the device; its language models are mirrored by this site's server and checked against mozilla's hashes
import * as Comlink from "comlink";
import { decompress } from "fzstd";
import { loadBergamot, type AlignedMemory, type Bergamot, type BlockingService, type TranslationModel } from "./bergamot/bergamot-translator.js";
import wasmUrl from "./bergamot/bergamot-translator.wasm?url";

const RECORDS = "/api/translations/records";
const FILES = "/api/translations/files/";
const HEADERS = { "X-Requested-With": "AllConverter" };
const CACHE = "allconverter-translate-v1";
// the model format the bundled engine reads; firefox pairs the same two
const MODEL_MAJOR = 3;
const PIVOT = "en";
const ALIGN: Record<string, number> = { model: 256, lex: 64, vocab: 64, srcvocab: 64, trgvocab: 64 };
// enough paragraphs per call to keep the engine busy, few enough to report progress often
const BATCH = 8;

interface ModelRecord {
  name: string;
  version: string;
  fileType: string;
  sourceLanguage: string;
  targetLanguage: string;
  decompressedHash: string;
  decompressedSize: number;
  attachment: { hash: string; size: number; location: string };
}

type Files = Record<string, ModelRecord>;

/** Callers speak the codes the page uses; mozilla names a few languages more precisely. */
const CODE: Record<string, string> = { zh: "zh-Hans", "zh-CN": "zh-Hans", "zh-TW": "zh-Hant", no: "nb" };
const code = (c: string) => CODE[c] ?? CODE[c.split("-")[0]!] ?? (c.startsWith("zh") ? c : c.split("-")[0]!);

async function cache(): Promise<Cache | null> {
  try {
    return await caches.open(CACHE);
  } catch {
    // private windows and some embedded browsers have no cache storage
    return null;
  }
}

const newer = (a: string, b: string) => {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

let catalogue: Promise<Map<string, Files>> | null = null;

/** The newest released files of every pair, by "from,to". */
function pairs(): Promise<Map<string, Files>> {
  catalogue ??= (async () => {
    const store = await cache();
    let data: ModelRecord[];
    try {
      const res = await fetch(RECORDS, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(String(res.status));
      const body = await res.text();
      data = JSON.parse(body).data;
      await store?.put(new URL(RECORDS, self.location.href).href, new Response(body, { headers: { "Content-Type": "application/json" } })).catch(() => {});
    } catch {
      // offline, the list from the last visit still knows where every downloaded model is
      const old = await store?.match(new URL(RECORDS, self.location.href).href);
      if (!old) throw new Error("The list of translation languages couldn't be loaded. Check your connection and try again.");
      data = (await old.json()).data;
    }
    const out = new Map<string, Files>();
    for (const r of data) {
      // prereleases end in a letter, like 3.0a1
      if (!/^\d+(\.\d+)*$/.test(r.version) || Number(r.version.split(".")[0]) !== MODEL_MAJOR || !ALIGN[r.fileType]) continue;
      const key = `${r.sourceLanguage},${r.targetLanguage}`;
      const files = out.get(key) ?? {};
      const cur = files[r.fileType];
      if (!cur || newer(r.version, cur.version)) files[r.fileType] = r;
      out.set(key, files);
    }
    return out;
  })();
  catalogue.catch(() => (catalogue = null));
  return catalogue;
}

/** The models a translation goes through: straight, or by way of English. */
async function route(from: string, to: string): Promise<Files[]> {
  const all = await pairs();
  const hop = (a: string, b: string) => {
    const f = all.get(`${a},${b}`);
    return f?.model && (f.vocab || (f.srcvocab && f.trgvocab)) ? f : null;
  };
  const direct = hop(from, to);
  if (direct) return [direct];
  const first = from === PIVOT ? null : hop(from, PIVOT);
  const second = to === PIVOT ? null : hop(PIVOT, to);
  if (first && second) return [first, second];
  throw new Error("Translation between these two languages isn't available yet.");
}

async function keep(store: Cache, url: string, r: ModelRecord, bytes: Uint8Array) {
  const slot = `${r.sourceLanguage},${r.targetLanguage},${r.fileType}`;
  await store.put(url, new Response(bytes as BlobPart, { headers: { "Content-Type": "application/octet-stream", "X-Model": slot } }));
  // the same file from an older release is dead weight once the new one is in
  for (const req of await store.keys()) {
    if (req.url === url) continue;
    const old = await store.match(req);
    if (old?.headers.get("X-Model") === slot) await store.delete(req);
  }
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

/** One model file, decompressed: from the cache, or downloaded and checked first. */
async function file(r: ModelRecord, onBytes: (n: number) => void): Promise<Uint8Array> {
  const url = new URL(FILES + r.attachment.location, self.location.href).href;
  const store = await cache();
  const hit = await store?.match(url);
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    if (bytes.byteLength === r.decompressedSize) {
      onBytes(r.attachment.size);
      return bytes;
    }
    await store?.delete(url);
  }
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok || !res.body) throw new Error(`A translation model couldn't be downloaded (${res.status}).`);
  const packed = new Uint8Array(r.attachment.size);
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.byteLength > packed.byteLength) throw new Error("A translation model arrived damaged. Try again.");
    packed.set(value, got);
    got += value.byteLength;
    onBytes(value.byteLength);
  }
  if (got !== packed.byteLength || hex(await crypto.subtle.digest("SHA-256", packed)) !== r.attachment.hash) throw new Error("A translation model arrived damaged. Try again.");
  const bytes = decompress(packed);
  if (store) await keep(store, url, r, bytes).catch(() => {});
  return bytes;
}

let engine: Promise<Bergamot> | null = null;

function boot(): Promise<Bergamot> {
  engine ??= fetch(wasmUrl)
    .then((r) => r.arrayBuffer())
    .then(
      (wasmBinary) =>
        new Promise<Bergamot>((resolve, reject) => {
          const b = loadBergamot({
            wasmBinary,
            // starting small and growing uses less memory than guessing high
            INITIAL_MEMORY: 41_943_040,
            print: () => {},
            printErr: () => {},
            onAbort: () => reject(new Error("The translator couldn't start in this browser.")),
            // the module object is only complete a tick after this fires
            onRuntimeInitialized: () => void Promise.resolve().then(() => resolve(b)),
          });
        }),
    );
  engine.catch(() => (engine = null));
  return engine;
}

const config = (modelName: string) => {
  const opts: Record<string, string> = {
    "beam-size": "1",
    normalize: "1.0",
    "word-penalty": "0",
    "max-length-break": "128",
    "mini-batch-words": "1024",
    workspace: "128",
    "max-length-factor": "2.0",
    "skip-cost": "true",
    "cpu-threads": "0",
    quiet: "true",
    "quiet-translation": "true",
    "gemm-precision": modelName.endsWith("intgemm8.bin") ? "int8shiftAll" : "int8shiftAlphaAll",
    alignment: "soft",
  };
  // marian reads this as yaml, indented the way firefox writes it
  const pad = "            ";
  return `\n${Object.entries(opts)
    .map(([k, v]) => `${pad}${k}: ${v}\n`)
    .join("")}${pad}`;
};

let service: BlockingService | null = null;
// models stay loaded between jobs, so translating a second file in the same pair starts at once
const loaded = new Map<string, TranslationModel>();

function build(b: Bergamot, files: Files, data: Record<string, Uint8Array>): TranslationModel {
  const mem: Record<string, AlignedMemory> = {};
  for (const [type, bytes] of Object.entries(data)) {
    const m = new b.AlignedMemory(bytes.byteLength, ALIGN[type]!);
    m.getByteArrayView().set(bytes);
    mem[type] = m;
  }
  const vocabs = new b.AlignedMemoryList();
  if (mem.vocab) vocabs.push_back(mem.vocab);
  else (vocabs.push_back(mem.srcvocab!), vocabs.push_back(mem.trgvocab!));
  const r = files.model!;
  return new b.TranslationModel(r.sourceLanguage, r.targetLanguage, config(r.name), mem.model!, mem.lex ?? null, vocabs, null);
}

export type TranslatePhase = "downloading" | "starting" | "translating";

const api = {
  async translate(from: string, to: string, paragraphs: string[], progress: (phase: TranslatePhase, p: number) => void, onDone?: (i: number, text: string) => void): Promise<string[]> {
    const steps = await route(code(from), code(to));
    const keys = steps.map((f) => `${f.model!.sourceLanguage},${f.model!.targetLanguage},${f.model!.version}`);
    const missing = steps.filter((_, i) => !loaded.has(keys[i]!));
    const total = missing.reduce((n, f) => n + Object.values(f).reduce((m, r) => m + r.attachment.size, 0), 0);
    let got = 0;
    const onBytes = (n: number) => {
      got += n;
      progress("downloading", total ? got / total : 1);
    };
    const [b, data] = await Promise.all([boot(), Promise.all(missing.map((f) => Promise.all(Object.entries(f).map(async ([t, r]) => [t, await file(r, onBytes)] as const)).then(Object.fromEntries)))]);
    progress("starting", 0);
    // only the models this job needs stay in memory
    for (const [k, m] of loaded) if (!keys.includes(k)) (m.delete(), loaded.delete(k));
    missing.forEach((f, i) => loaded.set(`${f.model!.sourceLanguage},${f.model!.targetLanguage},${f.model!.version}`, build(b, f, data[i] as Record<string, Uint8Array>)));
    service ??= new b.BlockingService({ cacheSize: 0 });
    const models = keys.map((k) => loaded.get(k)!);

    const out: string[] = new Array(paragraphs.length).fill("");
    const todo = paragraphs.map((p, i) => [i, p.trim()] as const).filter(([, p]) => p);
    let done = 0;
    for (let at = 0; at < todo.length; at += BATCH) {
      const part = todo.slice(at, at + BATCH);
      const messages = new b.VectorString();
      const options = new b.VectorResponseOptions();
      let responses: ReturnType<BlockingService["translate"]> | null = null;
      try {
        for (const [, p] of part) {
          messages.push_back(p);
          options.push_back({ qualityScores: false, alignment: false, html: false });
        }
        responses = models.length === 1 ? service.translate(models[0]!, messages, options) : service.translateViaPivoting(models[0]!, models[1]!, messages, options);
        for (const [k, [i]] of part.entries()) {
          const text = responses.get(k).getTranslatedText();
          out[i] = text;
          onDone?.(i, text);
        }
      } finally {
        messages.delete();
        options.delete();
        responses?.delete();
      }
      done += part.length;
      progress("translating", done / todo.length);
    }
    return out;
  },
};

export type TranslateWorkerApi = typeof api;
Comlink.expose(api);
