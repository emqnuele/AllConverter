import { useEffect } from "react";

const EVENT = "ac-utility-files";

/** Files dropped or pasted anywhere on a utility page reach the tool through this event. */
export function sendUtilityFiles(files: File[]) {
  window.dispatchEvent(new CustomEvent<File[]>(EVENT, { detail: files }));
}

export function useUtilityFiles(onFiles: (files: File[]) => void) {
  useEffect(() => {
    const take = (e: Event) => onFiles((e as CustomEvent<File[]>).detail);
    window.addEventListener(EVENT, take);
    return () => window.removeEventListener(EVENT, take);
  }, [onFiles]);
}
