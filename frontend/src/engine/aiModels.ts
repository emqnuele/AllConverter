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
