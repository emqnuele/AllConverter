/// <reference lib="webworker" />
// speech to timed text with whisper (openai, apache-2.0), run by onnxruntime on the device:
// the sound is cut into 30 second windows, each turned into a log-mel picture, encoded once, then decoded word by word

import * as Comlink from "comlink";
import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from "mediabunny";
import { WHISPER_MODELS, WHISPER_TOKENIZER, type WhisperSize } from "../aiModels";
import type { Cue } from "../captions";
import type { ProgressFn } from "../types";
import { LocalUnsupported } from "../types";
import { loadModel } from "./models";
import { ModelSlot, openSession, type Loaded, type Ort } from "./ort";

const RATE = 16_000;
const WINDOW = 30 * RATE;
const FRAMES = 3000;
const N_FFT = 400;
const HOP = 160;
const N_MELS = 80;
// longest audio worth holding in memory as 16 kHz floats: four hours is about 900 MB
const MAX_SECONDS = 4 * 3600;

// the special tokens every multilingual whisper shares
const EOT = 50257;
const SOT = 50258;
const LANG_FIRST = 50259;
const TRANSLATE = 50358;
const TRANSCRIBE = 50359;
const NO_SPEECH = 50362;
const NO_TIMESTAMPS = 50363;
const TS_BEGIN = 50364;
const VOCAB = 51865;
const MAX_TOKENS = 224;
// first timestamp at most 1 second into the window, as openai's decoder allows
const MAX_INITIAL_TS = 50;
// non-speech symbols whisper is told never to write (generation_config.json of the multilingual models)
const SUPPRESS = [1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60, 61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893, 902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246, 3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647, 7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331, 12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604, 18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435, 28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425, 49870, 50254, 50258, 50358, 50359, 50360, 50361, 50362];

// the order of the language tokens after <|startoftranscript|>
export const WHISPER_LANGS = ["en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr", "pl", "ca", "nl", "ar", "sv", "it", "id", "hi", "fi", "vi", "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no", "th", "ur", "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk", "te", "fa", "lv", "bn", "sr", "az", "sl", "kn", "et", "mk", "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw", "gl", "mr", "pa", "si", "km", "sn", "yo", "so", "af", "oc", "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo", "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl", "mg", "as", "tt", "haw", "ln", "ha", "ba", "jw", "su"];

export interface TranscribeOptions {
  size: WhisperSize;
  /** a language code, or "auto" to let the model hear it */
  language: string;
  /** whisper's own translation, into english only */
  task?: "transcribe" | "translate";
}

export interface TranscribeResult {
  language: string;
  cues: Cue[];
  duration: number;
  backend: "webgpu" | "wasm";
}

/* ---------------------------------------------------------------- sound */

/** The primary audio track as mono floats at 16 kHz. Each decoded chunk is low-passed by averaging before it is resampled. */
async function decodeAudio(file: Blob, srcExt: string, progress: ProgressFn): Promise<Float32Array> {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    try {
      await input.getFormat();
    } catch {
      throw new LocalUnsupported(`the browser cannot read .${srcExt}`);
    }
    const track = await input.getPrimaryAudioTrack();
    if (!track) throw new Error("This file has no sound to transcribe.");
    if (!(await track.canDecode())) throw new LocalUnsupported("the browser has no decoder for this sound");
    const start = await track.getFirstTimestamp();
    const duration = Math.min(MAX_SECONDS, (await track.computeDuration()) - start);
    const out = new Float32Array(Math.ceil(duration * RATE) + RATE);
    let written = 0;
    const sink = new AudioSampleSink(track);
    let plane = new Float32Array(0);
    let mono = new Float32Array(0);
    for await (const sample of sink.samples()) {
      const n = sample.numberOfFrames;
      const ch = sample.numberOfChannels;
      const rate = sample.sampleRate;
      const at = Math.round((sample.timestamp - start) * RATE);
      if (plane.length < n) plane = new Float32Array(n);
      if (mono.length < n) mono = new Float32Array(n);
      mono.fill(0, 0, n);
      for (let c = 0; c < ch; c++) {
        sample.copyTo(plane, { planeIndex: c, format: "f32-planar" });
        for (let i = 0; i < n; i++) mono[i]! += plane[i]! / ch;
      }
      sample.close();
      const step = rate / RATE;
      const m = Math.floor(n / step);
      for (let j = 0; j < m; j++) {
        const pos = at + j;
        if (pos < 0 || pos >= out.length) continue;
        // a box filter over the source samples that fall into this output sample keeps aliasing out of the voice band
        const a = Math.floor(j * step);
        const b = Math.max(a + 1, Math.floor((j + 1) * step));
        let sum = 0;
        for (let k = a; k < b && k < n; k++) sum += mono[k]!;
        out[pos] = sum / (b - a);
      }
      written = Math.max(written, at + m);
      if (duration > 0) progress(Math.min(0.1, 0.1 * ((sample.timestamp - start) / duration)), "reading the sound");
      if (written >= out.length) break;
    }
    return out.subarray(0, Math.min(written, out.length));
  } finally {
    input.dispose();
  }
}

/* ---------------------------------------------------------------- log-mel features, as whisper's feature extractor makes them */

let melBank: Float32Array | null = null;
let dftCos: Float32Array | null = null;
let dftSin: Float32Array | null = null;
let hann: Float32Array | null = null;

const BINS = N_FFT / 2 + 1;

/** Slaney-style mel filters with area normalisation, the ones librosa and whisper use. */
function melFilters(): Float32Array {
  if (melBank) return melBank;
  const fSp = 200 / 3;
  const minLogHz = 1000;
  const minLogMel = minLogHz / fSp;
  const logStep = Math.log(6.4) / 27;
  const hzToMel = (f: number) => (f >= minLogHz ? minLogMel + Math.log(f / minLogHz) / logStep : f / fSp);
  const melToHz = (m: number) => (m >= minLogMel ? minLogHz * Math.exp(logStep * (m - minLogMel)) : fSp * m);
  const top = hzToMel(RATE / 2);
  const pts = Array.from({ length: N_MELS + 2 }, (_, i) => melToHz((top * i) / (N_MELS + 1)));
  const bank = new Float32Array(N_MELS * BINS);
  for (let m = 0; m < N_MELS; m++) {
    const enorm = 2 / (pts[m + 2]! - pts[m]!);
    for (let k = 0; k < BINS; k++) {
      const f = (k * RATE) / N_FFT;
      const lower = (f - pts[m]!) / (pts[m + 1]! - pts[m]!);
      const upper = (pts[m + 2]! - f) / (pts[m + 2]! - pts[m + 1]!);
      bank[m * BINS + k] = Math.max(0, Math.min(lower, upper)) * enorm;
    }
  }
  return (melBank = bank);
}

function tables() {
  if (dftCos && dftSin && hann) return;
  dftCos = new Float32Array(BINS * N_FFT);
  dftSin = new Float32Array(BINS * N_FFT);
  for (let k = 0; k < BINS; k++) {
    for (let n = 0; n < N_FFT; n++) {
      const a = (2 * Math.PI * k * n) / N_FFT;
      dftCos[k * N_FFT + n] = Math.cos(a);
      dftSin[k * N_FFT + n] = Math.sin(a);
    }
  }
  hann = new Float32Array(N_FFT);
  for (let n = 0; n < N_FFT; n++) hann[n] = 0.5 - 0.5 * Math.cos((2 * Math.PI * n) / N_FFT);
}

/** 80 x 3000 log-mel features of one 30 second window, zero padded, with whisper's clamping and scaling. */
function logMel(audio: Float32Array): Float32Array {
  tables();
  const bank = melFilters();
  const padded = new Float32Array(WINDOW + N_FFT);
  padded.set(audio.subarray(0, WINDOW), N_FFT / 2);
  // reflect padding at both ends, like a centred stft
  for (let i = 1; i <= N_FFT / 2; i++) {
    padded[N_FFT / 2 - i] = padded[N_FFT / 2 + i] ?? 0;
    padded[N_FFT / 2 + WINDOW - 1 + i] = padded[N_FFT / 2 + WINDOW - 1 - i] ?? 0;
  }
  const out = new Float32Array(N_MELS * FRAMES);
  const frame = new Float32Array(N_FFT);
  const power = new Float32Array(BINS);
  let max = -Infinity;
  for (let t = 0; t < FRAMES; t++) {
    const off = t * HOP;
    let energy = 0;
    for (let n = 0; n < N_FFT; n++) {
      frame[n] = padded[off + n]! * hann![n]!;
      energy += frame[n]! * frame[n]!;
    }
    if (energy === 0) power.fill(0);
    else {
      for (let k = 0; k < BINS; k++) {
        let re = 0;
        let im = 0;
        const row = k * N_FFT;
        for (let n = 0; n < N_FFT; n++) {
          re += frame[n]! * dftCos![row + n]!;
          im -= frame[n]! * dftSin![row + n]!;
        }
        power[k] = re * re + im * im;
      }
    }
    for (let m = 0; m < N_MELS; m++) {
      let sum = 0;
      const row = m * BINS;
      for (let k = 0; k < BINS; k++) sum += bank[row + k]! * power[k]!;
      const v = Math.log10(Math.max(sum, 1e-10));
      out[m * FRAMES + t] = v;
      if (v > max) max = v;
    }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i]!, max - 8) + 4) / 4;
  return out;
}

/* ---------------------------------------------------------------- tokens to text */

let vocab: Promise<string[]> | null = null;

/** GPT-2's byte level vocabulary: each token is a run of bytes spelled with printable stand-ins. */
function loadVocab(progress: ProgressFn): Promise<string[]> {
  vocab ??= loadModel(WHISPER_TOKENIZER, progress, 0).then((buf) => {
    const json = JSON.parse(new TextDecoder().decode(buf)) as { model: { vocab: Record<string, number> }; added_tokens: { id: number; content: string }[] };
    const out: string[] = new Array(VOCAB).fill("");
    for (const [tok, id] of Object.entries(json.model.vocab)) out[id] = tok;
    for (const t of json.added_tokens) out[t.id] = t.content;
    return out;
  });
  vocab.catch(() => (vocab = null));
  return vocab;
}

let byteOf: Map<string, number> | null = null;

function bytesToUnicode(): Map<string, number> {
  if (byteOf) return byteOf;
  const bs: number[] = [];
  for (let b = 33; b <= 126; b++) bs.push(b);
  for (let b = 161; b <= 172; b++) bs.push(b);
  for (let b = 174; b <= 255; b++) bs.push(b);
  const cs = bs.slice();
  let n = 0;
  for (let b = 0; b < 256; b++) {
    if (!bs.includes(b)) {
      bs.push(b);
      cs.push(256 + n++);
    }
  }
  byteOf = new Map(cs.map((c, i) => [String.fromCharCode(c), bs[i]!]));
  return byteOf;
}

function detokenize(tokens: number[], words: string[]): string {
  const map = bytesToUnicode();
  const bytes: number[] = [];
  for (const t of tokens) {
    if (t >= EOT) continue;
    for (const ch of words[t] ?? "") {
      const b = map.get(ch);
      if (b !== undefined) bytes.push(b);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/* ---------------------------------------------------------------- the model */

const encoders = new ModelSlot();
let decoder: { key: string; loaded: Promise<Loaded> } | null = null;

function openDecoder(size: WhisperSize, progress: ProgressFn): Promise<Loaded> {
  if (decoder?.key === size) return decoder.loaded;
  const old = decoder?.loaded;
  void old?.then((l) => l.session.release()).catch(() => {});
  // the decoder runs one token at a time, where a gpu's per-call cost outweighs its speed, so it stays on the cpu
  const loaded = openSession(WHISPER_MODELS[size].decoder, "wasm", progress, [0.1, 0.3]);
  decoder = { key: size, loaded };
  loaded.catch(() => {
    if (decoder?.key === size) decoder = null;
  });
  return loaded;
}

type Feeds = Record<string, import("onnxruntime-web/wasm").Tensor>;

function softmaxMax(logits: Float32Array, from: number, to: number): { max: number; sum: number } {
  let max = -Infinity;
  for (let i = from; i < to; i++) if (logits[i]! > max) max = logits[i]!;
  let sum = 0;
  for (let i = from; i < to; i++) sum += Math.exp(logits[i]! - max);
  return { max, sum };
}

function logSumExp(logits: Float32Array, from: number, to: number): number {
  const { max, sum } = softmaxMax(logits, from, to);
  return max + Math.log(sum);
}

/** OpenAI's timestamp rules: timestamps come in pairs, never go back, and win when they are likelier than any word. */
function applyRules(logits: Float32Array, seq: number[], prompt: number) {
  for (const t of SUPPRESS) logits[t] = -Infinity;
  logits[NO_TIMESTAMPS] = -Infinity;
  const sampled = seq.slice(prompt);
  if (sampled.length === 0) {
    // the first token of a window is a timestamp within its first second
    logits.fill(-Infinity, 0, TS_BEGIN);
    logits.fill(-Infinity, TS_BEGIN + MAX_INITIAL_TS + 1);
    return;
  }
  const last = sampled[sampled.length - 1]! >= TS_BEGIN;
  const penultimate = sampled.length < 2 || sampled[sampled.length - 2]! >= TS_BEGIN;
  if (last) {
    if (penultimate) logits.fill(-Infinity, TS_BEGIN);
    else logits.fill(-Infinity, 0, EOT);
  }
  const stamps = sampled.filter((t) => t >= TS_BEGIN);
  if (stamps.length) {
    const lastStamp = stamps[stamps.length - 1]!;
    const floor = last && !penultimate ? lastStamp : lastStamp + 1;
    logits.fill(-Infinity, TS_BEGIN, floor);
  }
  // when time is likelier than any single word, it is time
  const tsMass = logSumExp(logits, TS_BEGIN, VOCAB);
  let textMax = -Infinity;
  for (let i = 0; i < TS_BEGIN; i++) if (logits[i]! > textMax) textMax = logits[i]!;
  const all = logSumExp(logits, 0, VOCAB);
  if (tsMass - all > textMax - all) logits.fill(-Infinity, 0, TS_BEGIN);
}

function argmax(a: Float32Array): number {
  let best = 0;
  for (let i = 1; i < a.length; i++) if (a[i]! > a[best]!) best = i;
  return best;
}

interface Segment {
  start: number;
  end: number;
  tokens: number[];
}

interface WindowResult {
  segments: Segment[];
  /** seconds into the window where the next one should start */
  advance: number;
  language: number;
  noSpeech: boolean;
}

async function decodeWindow(ortMod: Ort, dec: Loaded, hidden: import("onnxruntime-web/wasm").Tensor, size: WhisperSize, langToken: number | null, task: number, windowSeconds: number): Promise<WindowResult> {
  const { layers, heads, width } = WHISPER_MODELS[size];
  const headDim = width / heads;
  const empty = () => new ortMod.Tensor("float32", new Float32Array(0), [1, heads, 0, headDim]);
  let past: Feeds = {};
  for (let i = 0; i < layers; i++) {
    for (const kind of ["decoder", "encoder"]) for (const kv of ["key", "value"]) past[`past_key_values.${i}.${kind}.${kv}`] = empty();
  }
  const step = async (ids: number[], useCache: boolean) => {
    const input = new ortMod.Tensor("int64", BigInt64Array.from(ids.map(BigInt)), [1, ids.length]);
    const feeds: Feeds = { input_ids: input, encoder_hidden_states: hidden, use_cache_branch: new ortMod.Tensor("bool", new Uint8Array([useCache ? 1 : 0]), [1]), ...past };
    const out = await dec.session.run(feeds);
    const logits = out.logits!;
    const vocabSize = logits.dims[2]!;
    const data = (await logits.getData()) as Float32Array;
    const lastRow = data.slice((ids.length - 1) * vocabSize, ids.length * vocabSize);
    const next: Feeds = {};
    for (const [name, t] of Object.entries(out)) {
      if (!name.startsWith("present.")) continue;
      const key = name.replace("present.", "past_key_values.");
      // with the cache on, the encoder half of the cache comes back empty and the first step's copy stays
      if (useCache && name.includes(".encoder.")) {
        next[key] = past[key]!;
        t.dispose();
      } else next[key] = t;
    }
    for (const [k, t] of Object.entries(past)) if (next[k] !== t) t.dispose();
    past = next;
    logits.dispose();
    input.dispose();
    return lastRow;
  };

  try {
    // the language is the likeliest language token after <|startoftranscript|>
    let lang = langToken;
    const first = await step([SOT], false);
    if (lang === null) {
      let best = LANG_FIRST;
      for (let t = LANG_FIRST; t < LANG_FIRST + WHISPER_LANGS.length; t++) if (first[t]! > first[best]!) best = t;
      lang = best;
    }
    // the probability of silence at the start, which lets a window of music or room noise be skipped
    const prompt = [SOT, lang, task];
    let logits = await step([lang, task], true);
    const noSpeechP = Math.exp(logits[NO_SPEECH]! - logSumExp(logits, 0, VOCAB));
    const seq = prompt.slice();
    let sumLogProb = 0;
    for (let i = 0; i < MAX_TOKENS; i++) {
      applyRules(logits, seq, prompt.length);
      const t = argmax(logits);
      sumLogProb += logits[t]! - logSumExp(logits, 0, VOCAB);
      if (t === EOT) break;
      seq.push(t);
      // a model stuck repeating itself fills the window with one phrase; four identical tokens in a row end it
      if (seq.length > prompt.length + 8 && seq.slice(-4).every((x) => x === t) && t < EOT) break;
      logits = await step([t], true);
    }
    const sampled = seq.slice(prompt.length);
    const avgLogProb = sumLogProb / Math.max(1, sampled.length);
    if (noSpeechP > 0.6 && avgLogProb < -1) return { segments: [], advance: windowSeconds, language: lang, noSpeech: true };

    // pairs of timestamps around runs of words make segments
    const segments: Segment[] = [];
    let start: number | null = null;
    let words: number[] = [];
    let lastEnd = 0;
    for (let i = 0; i < sampled.length; i++) {
      const t = sampled[i]!;
      if (t >= TS_BEGIN) {
        const time = (t - TS_BEGIN) * 0.02;
        if (start === null) start = time;
        else if (words.length) {
          segments.push({ start, end: time, tokens: words });
          lastEnd = time;
          words = [];
          start = null;
        } else start = time;
      } else if (t < EOT) words.push(t);
    }
    const endsCleanly = sampled.length >= 2 && sampled[sampled.length - 1]! >= TS_BEGIN && sampled[sampled.length - 2]! < TS_BEGIN;
    if (words.length && start !== null) {
      // words with no closing time ran past the window's end: say them until the window ends, unless a later window will
      if (segments.length === 0) segments.push({ start, end: windowSeconds, tokens: words });
    }
    // after a complete last segment the rest of the window is silence; otherwise start the next window where speech was cut
    const advance = endsCleanly || segments.length === 0 || lastEnd < 1 ? windowSeconds : lastEnd;
    return { segments, advance, language: lang, noSpeech: false };
  } finally {
    for (const t of Object.values(past)) t.dispose();
  }
}

const api = {
  async transcribe(file: Blob, srcExt: string, opts: TranscribeOptions, progress: ProgressFn, onCue?: (cue: Cue) => void): Promise<TranscribeResult> {
    progress(0.005, "reading the sound");
    const audio = await decodeAudio(file, srcExt, progress);
    const duration = audio.length / RATE;
    if (duration < 0.2) throw new Error("This recording is too short to transcribe.");
    const words = await loadVocab(() => {});
    const dec = await openDecoder(opts.size, progress);
    const model = WHISPER_MODELS[opts.size];
    const langIndex = opts.language === "auto" ? -1 : WHISPER_LANGS.indexOf(opts.language.split("-")[0]!);
    const langToken = langIndex >= 0 ? LANG_FIRST + langIndex : null;
    const task = opts.task === "translate" ? TRANSLATE : TRANSCRIBE;
    const cues: Cue[] = [];
    let language: number | null = langToken;
    let backend: "webgpu" | "wasm" = "wasm";
    let seek = 0;
    while (seek < audio.length - RATE * 0.1) {
      const chunk = audio.subarray(seek, seek + WINDOW);
      const windowSeconds = Math.min(30, chunk.length / RATE);
      const features = logMel(chunk);
      const offset = seek / RATE;
      const span = 0.3 + 0.7 * (offset / duration);
      progress(span, "listening");
      const result = await encoders.run(
        opts.size,
        true,
        (b) => openSession(b === "webgpu" ? model.encoderGpu : model.encoder, b, (p, s) => progress(Math.min(span, p), s), [0.1, 0.3]),
        async (enc) => {
          backend = enc.backend;
          const input = new enc.ort.Tensor("float32", features, [1, N_MELS, FRAMES]);
          const out = await enc.session.run({ input_features: input });
          input.dispose();
          const raw = out.last_hidden_state!;
          // the gpu build's tensors are copied into the cpu build's for the decoder
          const data = (await raw.getData()) as Float32Array;
          const hidden = new dec.ort.Tensor("float32", data.slice(), raw.dims as number[]);
          raw.dispose();
          try {
            return await decodeWindow(dec.ort, dec, hidden, opts.size, language, task, windowSeconds);
          } finally {
            hidden.dispose();
          }
        },
      );
      // the first window decides the language for the rest, so a cough in a later window doesn't switch it
      language ??= result.language;
      for (const s of result.segments) {
        const text = detokenize(s.tokens, words).trim();
        if (!text) continue;
        const cue = { start: offset + s.start, end: Math.min(duration, offset + Math.max(s.end, s.start + 0.2)), text };
        cues.push(cue);
        onCue?.(cue);
      }
      seek += Math.max(RATE, Math.round(result.advance * RATE));
    }
    progress(1, "done");
    const code = language !== null ? (WHISPER_LANGS[language - LANG_FIRST] ?? "en") : "en";
    return { language: code, cues, duration, backend };
  },
};

export type WhisperWorkerApi = typeof api;
Comlink.expose(api);
