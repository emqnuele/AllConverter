// shared by the page and the matting worker: the page tells people what a model costs before it is fetched

export const MODEL_CACHE = "allconverter-models-v1";

export interface ModelSpec {
  /** served by this site under /models; the name carries a version so a new model never hits a stale cache */
  url: string;
  /** shown while the model downloads, and used when the server sends no length */
  bytes: number;
}

export interface MattingModel extends ModelSpec {
  /** the square the picture is squashed into */
  size: number;
  mean: readonly [number, number, number];
  std: readonly [number, number, number];
  /** raw scores that need a sigmoid, rather than a matte to stretch */
  logits: boolean;
}

export type MattingQuality = "fast" | "best";

// isnet general use (apache-2.0) with its convolutions quantized to 8 bits: a quarter of the size, the same mattes
const ISNET: MattingModel = { url: "/models/isnet-general-use-q8-v1.onnx", bytes: 44_344_797, size: 1024, mean: [0.5, 0.5, 0.5], std: [1, 1, 1], logits: false };

// birefnet lite (mit) in the clevr.tools browser export, whose deformable convolutions onnxruntime-web can run;
// its 512 pixel export is faster on the cpu but loses whole subjects on some photos, so the cpu gets 768 as well
const BIREFNET: MattingModel = { url: "/models/birefnet-lite-768-v1.onnx", bytes: 104_329_641, size: 768, mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225], logits: true };

export const MATTING_MODELS: Record<MattingQuality, MattingModel> = { fast: ISNET, best: BIREFNET };

export async function mattingCached(quality: MattingQuality): Promise<boolean> {
  try {
    return !!(await (await caches.open(MODEL_CACHE)).match(MATTING_MODELS[quality].url));
  } catch {
    // no cache storage in private windows: every visit downloads again
  }
  return false;
}

/* ---------------------------------------------------------------- the other on-device models */

export type { WhisperSize } from "./types";
import type { WhisperSize } from "./types";

export interface WhisperModel {
  /** 8 bit weights for the cpu */
  encoder: ModelSpec;
  /** half precision weights for webgpu, with float inputs and outputs like the cpu one */
  encoderGpu: ModelSpec;
  /** the merged decoder: one graph for the first step and for the steps that reuse the key-value cache */
  decoder: ModelSpec;
  layers: number;
  heads: number;
  width: number;
}

export const WHISPER_TOKENIZER: ModelSpec = { url: "/models/whisper-tokenizer-v1.json", bytes: 2_480_466 };

// whisper tiny and base (apache-2.0), in the onnx-community exports
export const WHISPER_MODELS: Record<WhisperSize, WhisperModel> = {
  tiny: {
    encoder: { url: "/models/whisper-tiny-encoder-q8-v1.onnx", bytes: 10_124_990 },
    encoderGpu: { url: "/models/whisper-tiny-encoder-fp16-v1.onnx", bytes: 16_519_192 },
    decoder: { url: "/models/whisper-tiny-decoder-q8-v1.onnx", bytes: 30_719_241 },
    layers: 4,
    heads: 6,
    width: 384,
  },
  base: {
    encoder: { url: "/models/whisper-base-encoder-q8-v1.onnx", bytes: 23_201_314 },
    encoderGpu: { url: "/models/whisper-base-encoder-fp16-v1.onnx", bytes: 41_332_612 },
    decoder: { url: "/models/whisper-base-decoder-q8-v1.onnx", bytes: 53_693_315 },
    layers: 6,
    heads: 8,
    width: 512,
  },
};

/** What a transcription downloads the first time, for the page to say before it starts. */
export const whisperBytes = (size: WhisperSize, gpu = false) => {
  const m = WHISPER_MODELS[size];
  return (gpu ? m.encoderGpu : m.encoder).bytes + m.decoder.bytes + WHISPER_TOKENIZER.bytes;
};

// mi-gan (mit, picsart ai research) as its whole pipeline: it crops around the mask, inpaints at 512 and blends back
export const MIGAN: ModelSpec = { url: "/models/migan-pipeline-v1.onnx", bytes: 28_079_181 };

// real-esrgan general x4v3 (bsd-3-clause): the compact network, light enough to tile across a whole photo
export const ESRGAN: ModelSpec = { url: "/models/realesr-general-x4v3-v1.onnx", bytes: 4_866_417 };

// yunet (mit) and its licence plate sibling lpd-yunet (apache-2.0), from the opencv model zoo
export const YUNET_FACE: ModelSpec = { url: "/models/yunet-face-2023mar-v1.onnx", bytes: 232_589 };
export const YUNET_PLATE: ModelSpec = { url: "/models/yunet-plate-2023mar-v1.onnx", bytes: 4_146_213 };

export async function modelCached(spec: ModelSpec): Promise<boolean> {
  try {
    return !!(await (await caches.open(MODEL_CACHE)).match(spec.url));
  } catch {
    return false;
  }
}
