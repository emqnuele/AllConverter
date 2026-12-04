// pdf.js fetches cmaps, standard fonts, icc profiles and wasm decoders at runtime by url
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
