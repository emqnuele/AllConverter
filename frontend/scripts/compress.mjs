// writes .br and .gz next to every compressible file, so the server never compresses at request time
import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const br = promisify(brotliCompress);
const gz = promisify(gzip);
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const COMPRESSIBLE = /\.(js|mjs|css|html|md|svg|wasm|json|webmanifest|txt|xml|map|bcmap|pfb|ttf|icc)$/;
const MIN_BYTES = 1024;
// the slowest setting takes most of the build, and ci throws its build away
const QUALITY = Number(process.env.BROTLI_QUALITY ?? constants.BROTLI_MAX_QUALITY);

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

const jobs = [];
let before = 0;
let after = 0;
for await (const path of walk(dist)) {
  if (!COMPRESSIBLE.test(path) || (await stat(path)).size < MIN_BYTES) continue;
  jobs.push(
    (async () => {
      const data = await readFile(path);
      const [b, g] = await Promise.all([
        br(data, { params: { [constants.BROTLI_PARAM_QUALITY]: QUALITY, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } }),
        gz(data, { level: 9 }),
      ]);
      // a compressed copy that saves nothing only costs a disk read
      if (b.length < data.length * 0.95) await writeFile(`${path}.br`, b);
      if (g.length < data.length * 0.95) await writeFile(`${path}.gz`, g);
      before += data.length;
      after += Math.min(b.length, data.length);
    })(),
  );
}
await Promise.all(jobs);
console.log(`compressed ${jobs.length} files, ${(before / 1e6).toFixed(1)} MB to ${(after / 1e6).toFixed(1)} MB with brotli`);
