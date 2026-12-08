// "Save image as JPG, PNG or WebP" on every picture's right-click menu. The picture is fetched, decoded and
// encoded again inside the browser, then saved; nothing is sent anywhere, AllConverter's server included.

import { rasterize } from "./raster.js";

const SITE = "https://allconverter.emqnuele.dev";
const FORMATS = {
  jpg: { label: "JPG", mime: "image/jpeg", quality: 0.92 },
  png: { label: "PNG", mime: "image/png" },
  webp: { label: "WebP", mime: "image/webp", quality: 0.9 },
};
const api = globalThis.browser ?? globalThis.chrome;

function createMenus() {
  api.contextMenus.removeAll(() => {
    api.contextMenus.create({ id: "save-as", title: "Save image as", contexts: ["image"] });
    for (const [id, f] of Object.entries(FORMATS)) api.contextMenus.create({ id: `save-as-${id}`, parentId: "save-as", title: f.label, contexts: ["image"] });
    api.contextMenus.create({ id: "sep", parentId: "save-as", type: "separator", contexts: ["image"] });
    api.contextMenus.create({ id: "open-site", parentId: "save-as", title: "More formats and tools in AllConverter…", contexts: ["image"] });
  });
}
api.runtime.onInstalled.addListener(createMenus);
api.runtime.onStartup?.addListener(createMenus);

api.action.onClicked.addListener(() => api.tabs.create({ url: SITE }));

api.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "open-site") return void api.tabs.create({ url: SITE });
  const fmt = String(info.menuItemId).replace("save-as-", "");
  if (!FORMATS[fmt] || !info.srcUrl) return;
  try {
    const blob = await fetchPicture(info.srcUrl, tab, info.frameId ?? 0);
    const out = await convert(blob, fmt);
    await save(out, fileName(info.srcUrl, fmt));
  } catch (e) {
    console.error("[allconverter]", e);
    await notify(tab, info.frameId ?? 0, `This picture could not be saved as ${FORMATS[fmt].label}: ${e?.message ?? e}`);
  }
});

/** The picture's bytes; blob urls and pictures behind the page's own login are read from inside the page. */
async function fetchPicture(url, tab, frameId = 0) {
  if (!url.startsWith("blob:")) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (res.ok) return await res.blob();
    } catch {
      // read from the page below
    }
  }
  if (!tab?.id) throw new Error("the picture could not be downloaded");
  // the frame the picture is in: a blob url only resolves inside the document that made it
  const [result] = await api.scripting.executeScript({
    target: { tabId: tab.id, frameIds: [frameId] },
    func: async (src) => {
      const res = await fetch(src);
      const b = await res.blob();
      return await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.readAsDataURL(b);
      });
    },
    args: [url],
  });
  if (!result?.result) throw new Error("the picture could not be downloaded");
  return await (await fetch(result.result)).blob();
}

/** Decoded here where the browser can; svg needs a document to draw in, which an offscreen page gives. */
export async function convert(blob, fmt) {
  const f = FORMATS[fmt];
  let bitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    bitmap = await rasterizeOffscreen(blob);
  }
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext("2d");
  if (fmt === "jpg") {
    // jpeg has no transparency; white reads better than the black it would otherwise become
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const out = await canvas.convertToBlob({ type: f.mime, quality: f.quality });
  if (out.type !== f.mime) throw new Error(`this browser cannot write ${f.label}`);
  return out;
}

async function rasterizeOffscreen(blob) {
  if (!api.offscreen) {
    // firefox has no offscreen pages, but its background page has a document to draw in
    if (typeof document === "undefined") throw new Error("this kind of picture cannot be opened here");
    const png = await rasterize(await toDataUrl(blob));
    if (!png) throw new Error("this picture could not be drawn");
    return createImageBitmap(await (await fetch(png)).blob());
  }
  const url = api.runtime.getURL("offscreen.html");
  const open = await api.runtime.getContexts?.({ contextTypes: ["OFFSCREEN_DOCUMENT"], documentUrls: [url] });
  if (!open?.length) await api.offscreen.createDocument({ url, reasons: ["DOM_PARSER"], justification: "Draw SVG pictures so they can be saved as JPG, PNG or WebP." });
  const dataUrl = await toDataUrl(blob);
  const png = await api.runtime.sendMessage({ type: "rasterize", dataUrl });
  if (!png) throw new Error("this picture could not be drawn");
  return createImageBitmap(await (await fetch(png)).blob());
}

function toDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/** The picture's own name where it has one, with the new extension. */
export function fileName(src, fmt) {
  let stem = "image";
  try {
    const u = new URL(src);
    if (u.protocol === "http:" || u.protocol === "https:") {
      const last = decodeURIComponent(u.pathname.split("/").filter(Boolean).pop() ?? "");
      stem = last.replace(/\.[a-z0-9]{2,5}$/i, "") || u.hostname.replace(/^www\./, "");
    }
  } catch {
    // data urls and the like keep the plain name
  }
  stem = stem.replace(/[\\/:*?"<>|\x00-\x1f]+/g, "_").replace(/^\.+/, "").slice(0, 120) || "image";
  return `${stem}.${fmt}`;
}

async function save(blob, filename) {
  // a service worker has no object urls, so the file goes to the downloads api as a data url
  const url = await toDataUrl(blob);
  await api.downloads.download({ url, filename, saveAs: false, conflictAction: "uniquify" });
}

async function notify(tab, frameId, message) {
  if (!tab?.id) return;
  try {
    await api.scripting.executeScript({ target: { tabId: tab.id, frameIds: [frameId] }, func: (m) => alert(m), args: [message] });
  } catch {
    // pages the extension may not touch, such as the browser's own, get no message
  }
}

// for the tests, which drive the worker directly
globalThis.allconverter = { convert, fileName, fetchPicture };
