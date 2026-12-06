import {
  Code,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Image,
  Languages,
  Presentation,
  ScanLine,
  ScanText,
  Sheet,
  Sparkles,
  Combine,
  Crop,
  EyeOff,
  FileOutput,
  Grid2x2,
  Hash,
  ImageDown,
  Images,
  Layers,
  LayoutGrid,
  Lock,
  LockOpen,
  Minimize2,
  PenLine,
  RotateCw,
  Scaling,
  Scissors,
  Signature,
  Stamp,
  Tags,
  TextCursorInput,
  Trash2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { createContext, useContext } from "react";
import type { PdfToolId } from "@/seo/pdf";
import type { PageItem, PdfWorkspace } from "./usePdfSources";

export const TOOL_ICON: Record<PdfToolId, LucideIcon> = {
  merge: Combine,
  split: Scissors,
  organize: LayoutGrid,
  rotate: RotateCw,
  remove: Trash2,
  extract: FileOutput,
  edit: PenLine,
  sign: Signature,
  redact: EyeOff,
  fill: TextCursorInput,
  watermark: Stamp,
  numbers: Hash,
  crop: Crop,
  resize: Scaling,
  nup: Grid2x2,
  protect: Lock,
  unlock: LockOpen,
  metadata: Tags,
  compress: Minimize2,
  repair: Wrench,
  flatten: Layers,
  images: ImageDown,
  "extract-images": Images,
  pptx: Presentation,
  excel: FileSpreadsheet,
  scan: ScanLine,
  compare: GitCompare,
  ocr: ScanText,
  summarize: Sparkles,
  translate: Languages,
  "to-word": FileText,
  "word-to-pdf": FileText,
  "pptx-to-pdf": Presentation,
  "excel-to-pdf": Sheet,
  "jpg-to-pdf": Image,
  "html-to-pdf": Code,
};

/** tools that swap the page grid for a single page you draw on */
export const EDITOR_TOOLS = new Set<PdfToolId>(["edit", "sign", "redact"]);

export type Outcome =
  /** becomes the document in front of the user, one undo step away from the old one */
  | { kind: "pdf"; blob: Blob; note: string; before?: number }
  /** something to download that leaves the document as it is */
  | { kind: "file"; blob: Blob; name: string; note: string; before?: number };

export interface RunHelpers {
  /** for main thread work */
  progress(p: number): void;
  /** for worker calls, already wrapped for comlink */
  remote: (p: number) => void;
  /** replaces the words next to the progress, for a job with steps of its own */
  say(label: string): void;
}

export interface StudioApi {
  ws: PdfWorkspace;
  baseName: string;
  selected: Set<string>;
  setSelected(s: Set<string>): void;
  /** positions of the selected pages in the output, in order */
  selectedIndexes(): number[];
  allowServer: boolean;
  busy: boolean;
  assemble(opts?: { subset?: PageItem[]; bookmarks?: boolean; remote?: (p: number) => void }): Promise<Blob>;
  run(label: string, fn: (h: RunHelpers) => Promise<Outcome | void>): Promise<void>;
  fail(message: string): void;
  unlock(id: string, password: string): Promise<void>;
}

export const StudioContext = createContext<StudioApi | null>(null);

export function useStudio(): StudioApi {
  const s = useContext(StudioContext);
  if (!s) throw new Error("useStudio outside the pdf studio");
  return s;
}

const RANGE = /^\s*(\d+)?\s*(-)?\s*(\d+)?\s*$/;

/** Reads "1-3, 7, 9-" into zero-based page positions, or null when it can't be read. */
export function parseRanges(spec: string, count: number): number[] | null {
  const out: number[] = [];
  for (const part of spec.split(",")) {
    if (!part.trim()) continue;
    const m = RANGE.exec(part);
    if (!m || (!m[1] && !m[3])) return null;
    const a = m[1] ? Number(m[1]) : 1;
    const b = m[2] ? (m[3] ? Number(m[3]) : count) : a;
    if (a < 1 || b < a) return null;
    for (let p = a; p <= Math.min(b, count); p++) out.push(p - 1);
  }
  return out.length ? [...new Set(out)] : null;
}

/** Splits "1-3, 4-8" into groups, keeping each range as its own file. */
export function parseGroups(spec: string, count: number): number[][] | null {
  const groups = spec.split(",").filter((p) => p.trim()).map((p) => parseRanges(p, count));
  return groups.length && groups.every(Boolean) ? (groups as number[][]) : null;
}

export const MM = 72 / 25.4;

export const PAPER: Record<string, { label: string; size: [number, number] }> = {
  a4: { label: "A4", size: [595.28, 841.89] },
  letter: { label: "Letter", size: [612, 792] },
  legal: { label: "Legal", size: [612, 1008] },
  a3: { label: "A3", size: [841.89, 1190.55] },
  a5: { label: "A5", size: [419.53, 595.28] },
};
