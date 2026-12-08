// packs the browser extension into one zip per store, each with the manifest that browser expects
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { strToU8, zipSync } from "fflate";

const root = new URL("../../extension/", import.meta.url).pathname;
const files = {};
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (name !== "README.md" && name !== "manifest.json") files[relative(root, path)] = readFileSync(path);
  }
};
walk(root);

// the source manifest declares both backgrounds so the folder loads unpacked in either browser
const manifest = JSON.parse(readFileSync(join(root, "manifest.json"), "utf8"));
const { service_worker, scripts, type } = manifest.background;
const targets = {
  chrome: {
    ...manifest,
    background: { service_worker, type },
    browser_specific_settings: undefined,
  },
  // firefox has no offscreen pages and runs the background as a page, which draws svg itself
  firefox: {
    ...manifest,
    background: { scripts, type },
    permissions: manifest.permissions.filter((p) => p !== "offscreen"),
  },
};

for (const [browser, m] of Object.entries(targets)) {
  const out = new URL(`../../extension-${browser}.zip`, import.meta.url).pathname;
  const own = browser === "firefox" ? Object.fromEntries(Object.entries(files).filter(([p]) => !p.startsWith("offscreen."))) : files;
  writeFileSync(out, zipSync({ ...own, "manifest.json": strToU8(JSON.stringify(m, null, 2)) }, { level: 9, mtime: new Date(2026, 0, 1) }));
  console.log(`extension-${browser}.zip: ${Object.keys(own).length + 1} files`);
}
