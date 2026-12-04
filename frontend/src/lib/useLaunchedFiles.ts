import { useEffect, useRef } from "react";

interface LaunchParams {
  files: FileSystemFileHandle[];
}

declare global {
  interface Window {
    launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void };
  }
}

/** Files opened with the installed app from the operating system ("Open with AllConverter"). */
export function useLaunchedFiles(onFiles: (files: File[]) => void) {
  const cb = useRef(onFiles);
  cb.current = onFiles;
  useEffect(() => {
    window.launchQueue?.setConsumer(async ({ files }) => {
      if (!files.length) return;
      const picked = await Promise.all(files.map((h) => h.getFile()));
      cb.current(picked);
    });
  }, []);
}
