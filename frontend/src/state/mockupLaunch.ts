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
  launch(preset: MockupPreset | null, files?: File[]): void;
  /** the studio took the files */
  take(): File[];
  close(): void;
}

export const useMockupLaunch = create<Launch>((set, get) => ({
  open: false,
  preset: null,
  files: [],
  launch: (preset, files = []) => set((s) => ({ open: true, preset, files: [...s.files, ...files] })),
  take() {
    const files = get().files;
    if (files.length) set({ files: [] });
    return files;
  },
  close: () => set({ open: false, preset: null, files: [] }),
}));
