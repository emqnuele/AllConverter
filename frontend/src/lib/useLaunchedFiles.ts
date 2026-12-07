import { useEffect, useRef } from "react";

interface LaunchParams {
  files: FileSystemFileHandle[];
}

declare global {
  interface Window {
    launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
  }
}

const SHARE_CACHE = "share-target";

/** Files the service worker kept from the system share sheet ("Share → AllConverter"), read once and then dropped. */
async function takeSharedFiles(): Promise<File[]> {
  if (typeof caches === "undefined") return [];
  const cache = await caches.open(SHARE_CACHE);
  const keys = await cache.keys();
  const files: File[] = [];
  for (const key of [...keys].sort((a, b) => a.url.localeCompare(b.url, undefined, { numeric: true }))) {
    const res = await cache.match(key);
    if (!res) continue;
    const name = decodeURIComponent(res.headers.get("X-File-Name") ?? "shared");
    const blob = await res.blob();
    files.push(new File([blob], name, { type: blob.type }));
  }
  await caches.delete(SHARE_CACHE);
  return files;
}

/**
 * Files opened with the installed app from the operating system ("Open with AllConverter"), and files shared to it
 * from another app.
 */
export function useLaunchedFiles(onFiles: (files: File[]) => void) {
  const cb = useRef(onFiles);
  cb.current = onFiles;
  useEffect(() => {
    window.launchQueue?.setConsumer(async ({ files }) => {
      if (!files.length) return;
      const picked = await Promise.all(files.map((h) => h.getFile()));
      cb.current(picked);
    });
    const params = new URLSearchParams(location.search);
    if (!params.has("shared")) return;
    params.delete("shared");
    const rest = params.toString();
    history.replaceState(history.state, "", location.pathname + (rest ? `?${rest}` : "") + location.hash);
    takeSharedFiles()
      .then((files) => files.length && cb.current(files))
      .catch(() => {});
  }, []);
}
