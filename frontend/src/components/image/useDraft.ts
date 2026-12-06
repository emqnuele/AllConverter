import { useEffect, useRef, useState } from "react";

export interface Draft {
  key: string;
  blob: Blob;
  ext: string;
  lossless: boolean;
}

/**
 * The file a save would write, made in the background a moment after the settings stop changing.
 * Only one is made at a time and only the latest settings are kept, so fast changes never pile up work.
 */
export function useDraft(key: string | null, make: () => Promise<Omit<Draft, "key">>, delay = 450) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const want = useRef<{ key: string; make: typeof make } | null>(null);
  const running = useRef(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  useEffect(() => {
    want.current = null;
    if (!key) return;
    const timer = setTimeout(() => {
      want.current = { key, make };
      if (running.current) return;
      running.current = true;
      void (async () => {
        while (want.current) {
          const job = want.current;
          want.current = null;
          try {
            const r = await job.make();
            if (alive.current) setDraft({ key: job.key, ...r });
          } catch {
            // the save button reports real failures; a failed estimate just leaves the size unknown
          }
        }
        running.current = false;
      })();
    }, delay);
    return () => clearTimeout(timer);
    // the key carries every input of make, so make itself is read only when the key changes
  }, [key]);

  const fresh = draft && draft.key === key ? draft : null;
  return { draft: fresh, pending: Boolean(key) && !fresh };
}
