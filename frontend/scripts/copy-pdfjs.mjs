// pdf.js fetches cmaps, standard fonts, icc profiles and wasm decoders at runtime by url, and tesseract its worker and core
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = dirname(require.resolve("pdfjs-dist/package.json"));
const dest = new URL("../public/pdfjs/", import.meta.url).pathname;

rmSync(dest, { recursive: true, force: true });
mkdirSync(dest, { recursive: true });
for (const dir of ["cmaps", "standard_fonts", "iccs", "wasm"]) {
  cpSync(join(root, dir), join(dest, dir), {
    recursive: true,
    filter: (src) => !/quickjs|LICENSE/.test(src),
  });
}

// tesseract's worker and its wasm cores are served from this site, never from a cdn
const tess = dirname(require.resolve("tesseract.js/package.json"));
const core = dirname(require.resolve("tesseract.js-core/package.json"));
const tessDest = new URL("../public/tesseract/", import.meta.url).pathname;
rmSync(tessDest, { recursive: true, force: true });
mkdirSync(tessDest, { recursive: true });
cpSync(join(tess, "dist", "worker.min.js"), join(tessDest, "worker.min.js"));
// only the lstm engines: the legacy one needs language files twice the size and reads worse
for (const name of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) cpSync(join(core, name), join(tessDest, name));
