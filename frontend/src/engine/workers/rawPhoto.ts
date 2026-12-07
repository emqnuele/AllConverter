/// <reference lib="webworker" />
// camera raw files: developed by LibRaw in wasm, or, where it can't start, the full size JPEG the camera stored beside the raw data

import { RAW_IN } from "../routes";
import { LocalUnsupported } from "../types";

export const isRaw = (ext: string) => RAW_IN.includes(ext);

interface LibRawInstance {
  open(bytes: Uint8Array, settings: Record<string, unknown>): unknown;
  imageData(): { width: number; height: number; colors: number; bits: number; data: Uint8Array | Uint16Array };
  delete?(): void;
}
interface LibRawModule {
  LibRaw: new () => LibRawInstance;
}

let module: Promise<LibRawModule> | null = null;

function libraw(): Promise<LibRawModule> {
  // the build shares memory between its threads, which only a cross-origin isolated page may do
  if (!self.crossOriginIsolated) return Promise.reject(new LocalUnsupported("raw decoding needs a cross-origin isolated page"));
  module ??= import("./libraw/libraw.js").then((m) => (m.default as unknown as (o?: object) => Promise<LibRawModule>)({ print: () => {}, printErr: () => {} }));
  module.catch(() => (module = null));
  return module;
}

export interface RawDevelop {
  /** the white balance the camera measured, rather than one guessed from the picture */
  cameraWb?: boolean;
  /** half the width and height: four times faster, for previews */
  half?: boolean;
}

/** Develops the raw data the way a camera's default profile would: camera white balance, sRGB, auto brightness. */
async function develop(bytes: Uint8Array, opts: RawDevelop): Promise<ImageBitmap> {
  const mod = await libraw();
  const raw = new mod.LibRaw();
  try {
    raw.open(bytes, {
      useCameraWb: opts.cameraWb ?? true,
      halfSize: opts.half ?? false,
      outputColor: 1,
      outputBps: 8,
      // AHD demosaicing, the usual default of raw developers
      userQual: 3,
      highlight: 0,
    });
    const img = raw.imageData();
    const { width: w, height: h } = img;
    if (!w || !h) throw new LocalUnsupported("libraw produced no image");
    const src = img.data as Uint8Array;
    const rgba = new Uint8ClampedArray(w * h * 4);
    if (img.colors === 3) {
      for (let p = 0, i = 0, j = 0; p < w * h; p++, i += 4, j += 3) {
        rgba[i] = src[j]!;
        rgba[i + 1] = src[j + 1]!;
        rgba[i + 2] = src[j + 2]!;
        rgba[i + 3] = 255;
      }
    } else {
      for (let p = 0, i = 0; p < w * h; p++, i += 4) {
        rgba[i] = rgba[i + 1] = rgba[i + 2] = src[p]!;
        rgba[i + 3] = 255;
      }
    }
    return await createImageBitmap(new ImageData(rgba, w, h));
  } finally {
    raw.delete?.();
  }
}

/**
 * The largest JPEG inside the file. DNG, CR2, NEF, ARW and the rest are TIFF-like containers that keep a preview
 * the camera rendered itself, usually at full size; it is what the camera's own screen shows.
 */
export function embeddedJpeg(bytes: Uint8Array): Uint8Array | null {
  let best: [number, number] | null = null;
  for (let i = 0; i < bytes.length - 3; i++) {
    if (bytes[i] !== 0xff || bytes[i + 1] !== 0xd8 || bytes[i + 2] !== 0xff) continue;
    // walk the markers to the end of the image, so thumbnails nested in the exif block don't cut it short
    let j = i + 2;
    let end = -1;
    while (j + 4 <= bytes.length) {
      if (bytes[j] !== 0xff) break;
      const marker = bytes[j + 1]!;
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        j += 2;
        continue;
      }
      const len = (bytes[j + 2]! << 8) | bytes[j + 3]!;
      if (marker === 0xda) {
        // entropy coded data runs until a marker that is not a stuffed byte or a restart
        let k = j + 2 + len;
        while (k + 1 < bytes.length && !(bytes[k] === 0xff && bytes[k + 1] !== 0 && !(bytes[k + 1]! >= 0xd0 && bytes[k + 1]! <= 0xd7))) k++;
        if (bytes[k + 1] === 0xd9) {
          end = k + 2;
          break;
        }
        j = k;
        continue;
      }
      j += 2 + len;
    }
    if (end > 0) {
      if (!best || end - i > best[1] - best[0]) best = [i, end];
      i = end - 1;
    }
  }
  return best && best[1] - best[0] > 16_384 ? bytes.subarray(best[0], best[1]) : null;
}

export async function decodeRaw(input: Blob, opts: RawDevelop = {}): Promise<ImageBitmap> {
  const bytes = new Uint8Array(await input.arrayBuffer());
  try {
    return await develop(bytes, opts);
  } catch (e) {
    console.info("[allconverter] libraw could not develop this file, using its embedded preview:", e);
    const jpeg = embeddedJpeg(bytes);
    if (!jpeg) throw new LocalUnsupported("this raw file has no picture this browser can read");
    return createImageBitmap(new Blob([jpeg as BlobPart], { type: "image/jpeg" }), { imageOrientation: "from-image" });
  }
}
