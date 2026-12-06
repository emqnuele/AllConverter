import { create } from "zustand";

/** Files handed to the PDF studio from another tool, taken by the studio once it is open. */
export const usePdfInbox = create<{ files: File[]; put(files: File[]): void; take(): void }>((set) => ({
  files: [],
  put: (files) => set({ files }),
  take: () => set({ files: [] }),
}));
