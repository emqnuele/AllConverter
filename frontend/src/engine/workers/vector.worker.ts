/// <reference lib="webworker" />
// raster to vector with vtracer (visioncortex, MIT) compiled to wasm: colour regions become stacked curves

import * as Comlink from "comlink";
import type { ProgressFn, VectorOptions, WorkerResult } from "../types";
import { decode } from "./raster";

type VectorMode = NonNullable<VectorOptions["vector_mode"]>;
type VectorDetail = NonNullable<VectorOptions["vector_detail"]>;

// tracing cost grows with the number of pixels; past this the picture is scaled down first
const MAX_PIXELS = 4_000_000;

let ready: Promise<typeof import("vtracer-wasm")> | null = null;
function vtracer() {
  ready ??= import("vtracer-wasm").then(async (mod) => {
    const { default: wasmUrl } = await import("vtracer-wasm/vtracer.wasm?url");
    await mod.default({ module_or_path: wasmUrl });
    return mod;
  });
  ready.catch(() => (ready = null));
  return ready;
}

const rad = (deg: number) => (deg * Math.PI) / 180;

/**
 * vtracer's settings for each level of detail: fewer, larger shapes at low, closer to the photo at high. The wasm build
 * takes its settings raw, the way its own web app passes them: angles in radians, colour precision as the bits dropped
 * from each channel, and the speckle filter as an area in pixels. Given in degrees and kept bits instead, every shape
 * comes out as one smooth blob in a couple of colours.
 */
function config(mode: VectorMode, detail: VectorDetail) {
  const d = { low: 0, medium: 1, high: 2 }[detail];
  const speckle = [12, 4, 2][d]!;
  return {
    binary: mode === "bw",
    mode: mode === "pixel" ? "pixel" : "spline",
    hierarchical: "stacked",
    filterSpeckle: speckle * speckle,
    colorPrecision: 8 - [5, 6, 7][d]!,
    layerDifference: [32, 16, 8][d]!,
    cornerThreshold: rad(60),
    lengthThreshold: 4,
    maxIterations: 10,
    spliceThreshold: rad(45),
    pathPrecision: [2, 3, 3][d]!,
  };
}

const api = {
  async convert(file: Blob, srcExt: string, opts: VectorOptions, progress: ProgressFn): Promise<WorkerResult> {
    progress(0.05, "reading");
    const [mod, decoded] = await Promise.all([vtracer(), decode(file, srcExt)]);
    let bitmap = decoded;
    if (bitmap.width * bitmap.height > MAX_PIXELS) {
      const k = Math.sqrt(MAX_PIXELS / (bitmap.width * bitmap.height));
      const smaller = await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * k), resizeHeight: Math.round(bitmap.height * k), resizeQuality: "high" });
      bitmap.close();
      bitmap = smaller;
    }
    const { width: w, height: h } = bitmap;
    const ctx = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!;
    const mode = opts.vector_mode ?? "color";
    if (mode === "bw") {
      // a white ground, so transparent logos trace as dark on light rather than as noise
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = new Uint8Array(ctx.getImageData(0, 0, w, h).data.buffer);
    progress(0.3, "tracing");
    let svg: string;
    try {
      svg = mod.to_svg(pixels, w, h, config(mode, opts.vector_detail ?? "medium"));
    } catch (e) {
      throw new Error(`The picture couldn't be traced: ${String((e as Error)?.message ?? e)}`);
    }
    progress(1, "done");
    return { blob: new Blob([svg], { type: "image/svg+xml" }), width: w, height: h };
  },
};

export type VectorWorkerApi = typeof api;
Comlink.expose(api);
