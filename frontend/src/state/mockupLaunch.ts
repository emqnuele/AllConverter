import { create } from "zustand";
import type { MockupPreset } from "@/seo/mockup";

/**
 * What the mockup landing hands to the studio. The studio's own store pulls in three.js,
 * so the landing and other tools talk to it through this small one and the studio loads only once opened.
 */
interface Launch {
  open: boolean;
  /** the set-up the studio starts from when it has no work yet */
  preset: MockupPreset | null;
  files: File[];
  /** the studio opens on the project saved before the last reload */
  resume: boolean;
  /** opens the saved project, unless the studio is already open */
  reopen(): void;
  launch(preset: MockupPreset | null, files?: File[]): void;
  /** the studio took the files */
  take(): File[];
  close(): void;
}

export const useMockupLaunch = create<Launch>((set, get) => ({
  open: false,
  preset: null,
  files: [],
  resume: false,
  reopen: () => set((s) => (s.open ? s : { open: true, resume: true, preset: null })),
  launch: (preset, files = []) => set((s) => ({ open: true, resume: false, preset, files: [...s.files, ...files] })),
  take() {
    const files = get().files;
    if (files.length) set({ files: [] });
    return files;
  },
  close: () => set({ open: false, resume: false, preset: null, files: [] }),
}));
