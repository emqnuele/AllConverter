// packs the browser extension into one zip for the chrome and firefox stores
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { zipSync } from "fflate";

const root = new URL("../../extension/", import.meta.url).pathname;
const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name !== "README.md") files[relative(root, path)] = readFileSync(path);
  }
};
walk(root);
const out = new URL("../../extension.zip", import.meta.url).pathname;
writeFileSync(out, zipSync(files, { level: 9, mtime: new Date(2026, 0, 1) }));
console.log(`extension.zip: ${Object.keys(files).length} files`);
