import { ArrowDownUp, FilePlus2, RotateCcw, RotateCw, ScanLine, Shuffle } from "lucide-react";
import { useState } from "react";
import { pools } from "@/engine";
import { zipBlobs } from "@/lib/zip";
import { parseGroups, parseRanges, useStudio } from "../studio";
import type { PageItem } from "../usePdfSources";
import { Apply, Choice, Note, Row, Scope, Stack, Switch, inputClass, type ScopeValue } from "./ui";

const pad = (n: number, total: number) => String(n).padStart(String(total).length, "0");

function QuickButton({ icon: Icon, children, onClick, disabled }: { icon: typeof RotateCw; children: string; onClick(): void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="press flex h-9 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-[0.8rem] font-medium text-ink-2 hover:border-faint disabled:opacity-40"
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{children}</span>
    </button>
  );
}

export function MergePanel() {
  const s = useStudio();
  const files = s.ws.sources.filter((x) => !x.hidden && !x.error && !x.locked);
  const [bookmarks, setBookmarks] = useState(true);
  const sortByName = (dir: 1 | -1) => s.ws.moveSource([...files].sort((a, b) => dir * a.name.localeCompare(b.name, undefined, { numeric: true })).map((f) => f.id));
  return (
    <>
      {files.length < 2 ? (
        <Note>Add more PDFs or images with the Add button to merge them. Each file's pages join the end, and you can drag single pages anywhere.</Note>
      ) : (
        <>
          <Stack label="File order" hint="Pages keep their order inside each file.">
            <div className="grid grid-cols-2 gap-2">
              <QuickButton icon={ArrowDownUp} onClick={() => sortByName(1)}>
                Name, A to Z
              </QuickButton>
              <QuickButton icon={ArrowDownUp} onClick={() => sortByName(-1)}>
                Name, Z to A
              </QuickButton>
            </div>
          </Stack>
          <Switch label="Bookmark each file" hint="Readers show the file names in their sidebar, so you can jump between them." checked={bookmarks} onChange={setBookmarks} />
        </>
      )}
      <Apply
        disabled={!s.ws.pages.length}
        onClick={() =>
          s.run("Merging", async ({ remote }) => {
            const blob = await s.assemble({ bookmarks: bookmarks && files.length > 1, remote });
            return { kind: "file", blob, name: `${s.baseName}.pdf`, note: `${s.ws.pages.length} pages in one PDF` };
          })
        }
      >
        {files.length > 1 ? `Merge ${files.length} files` : "Save PDF"}
      </Apply>
    </>
  );
}

type SplitMode = "every" | "each" | "ranges";

export function SplitPanel() {
  const s = useStudio();
  const total = s.ws.pages.length;
  const [mode, setMode] = useState<SplitMode>("every");
  const [every, setEvery] = useState(2);
  const [ranges, setRanges] = useState("");
  const groups: number[][] | null =
    mode === "ranges"
      ? parseGroups(ranges, total)
      : Array.from({ length: Math.ceil(total / (mode === "each" ? 1 : every)) }, (_, g) => {
          const size = mode === "each" ? 1 : every;
          return Array.from({ length: Math.min(size, total - g * size) }, (_, k) => g * size + k);
        });
  return (
    <>
      <Row label="Split">
        <Choice
          label="Split mode"
          value={mode}
          onChange={setMode}
          options={[
            { value: "every", label: "Every" },
            { value: "each", label: "Each page" },
            { value: "ranges", label: "Ranges" },
          ]}
        />
      </Row>
      {mode === "every" && (
        <Row label="Pages per file">
          <input
            type="number"
            min={1}
            max={total}
            value={every}
            onChange={(e) => setEvery(Math.max(1, Math.min(total, Number(e.target.value) || 1)))}
            className="tabular h-8 w-20 rounded-lg border border-line bg-surface px-2.5 text-[0.82rem]"
            aria-label="Pages per file"
          />
        </Row>
      )}
      {mode === "ranges" && (
        <Stack label="Ranges" hint="Each range becomes one file, for example 1-3, 4-10, 11-">
          <input value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="1-3, 4-10, 11-" className={inputClass} aria-label="Page ranges" />
        </Stack>
      )}
      <Note tone={groups ? "mute" : "bad"}>{groups ? `${groups.length} file${groups.length === 1 ? "" : "s"}, downloaded together as a ZIP.` : "Type ranges like 1-3, 4-10."}</Note>
      <Apply
        disabled={!groups?.length}
        onClick={() =>
          s.run("Splitting", async ({ remote }) => {
            const doc = await s.assemble();
            const parts = await pools.pdftools.run((api) => api.split(doc, groups!, remote));
            if (parts.length === 1) return { kind: "file", blob: parts[0]!, name: `${s.baseName}-part-1.pdf`, note: "1 file" };
            const blob = await zipBlobs(parts.map((b, i) => ({ name: `${s.baseName}-part-${pad(i + 1, parts.length)}.pdf`, blob: b })));
            return { kind: "file", blob, name: `${s.baseName}-split.zip`, note: `${parts.length} files in a ZIP` };
          })
        }
      >
        Split into {groups?.length ?? 0} files
      </Apply>
    </>
  );
}

/** Whole-document page moves that the selection bar has no room for. */
export function OrganizePanel() {
  const s = useStudio();
  const { pages, setPages, insertBlank, pageSize } = s.ws;
  const files = s.ws.sources.filter((x) => !x.hidden && x.pages > 0);
  const [finding, setFinding] = useState(false);

  const interleave = () => {
    const [a, b] = files;
    const pa = pages.filter((p) => p.src === a!.id);
    const pb = pages.filter((p) => p.src === b!.id).reverse();
    const out: PageItem[] = [];
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      if (pa[i]) out.push(pa[i]!);
      if (pb[i]) out.push(pb[i]!);
    }
    setPages([...out, ...pages.filter((p) => p.src !== a!.id && p.src !== b!.id)]);
  };

  const blank = async () => {
    const at = s.selected.size ? Math.max(...s.selectedIndexes()) + 1 : pages.length;
    const ref = pages[Math.max(0, at - 1)];
    const size = (ref && (await pageSize(ref.src, ref.page, ref.rotate))) ?? { w: 595.28, h: 841.89 };
    await insertBlank(at, size);
  };

  return (
    <>
      <Note>Drag pages to reorder. Click to select, shift-click for a range, then use the bar above the pages to rotate, duplicate or delete them.</Note>
      <div className="grid gap-2 py-2">
        <QuickButton icon={FilePlus2} onClick={() => void blank()}>
          {s.selected.size ? "Insert blank page after selection" : "Add blank page at the end"}
        </QuickButton>
        <QuickButton icon={ArrowDownUp} onClick={() => setPages([...pages].reverse())} disabled={pages.length < 2}>
          Reverse page order
        </QuickButton>
        <QuickButton
          icon={ScanLine}
          disabled={finding}
          onClick={async () => {
            setFinding(true);
            const found = await findBlank(s);
            setFinding(false);
            if (!found.size) return s.fail("No blank pages found.");
            s.setSelected(found);
          }}
        >
          {finding ? "Looking for blank pages" : "Select blank pages"}
        </QuickButton>
        {files.length === 2 && (
          <QuickButton icon={Shuffle} onClick={interleave}>
            Collate fronts and backs
          </QuickButton>
        )}
      </div>
      {files.length === 2 && <Note>Collate takes two scans, one of the fronts and one of the backs in reverse, and puts the pages back in reading order.</Note>}
      <Apply
        onClick={() =>
          s.run("Saving", async ({ remote }) => ({ kind: "file", blob: await s.assemble({ remote }), name: `${s.baseName}.pdf`, note: `${pages.length} pages` }))
        }
      >
        Save PDF
      </Apply>
    </>
  );
}

export async function findBlank(s: ReturnType<typeof useStudio>): Promise<Set<string>> {
  const results = await Promise.all(s.ws.pages.map(async (p) => ((await s.ws.scan(p.src, p.page))?.blank ? p.key : null)));
  return new Set(results.filter((k): k is string => Boolean(k)));
}

export function RotatePanel() {
  const s = useStudio();
  const [scope, setScope] = useState<ScopeValue>("all");
  const turn = (deg: number) => {
    const only = scope === "selected" && s.selected.size ? s.selected : null;
    s.ws.setPages(s.ws.pages.map((p) => (!only || only.has(p.key) ? { ...p, rotate: (p.rotate + deg + 360) % 360 } : p)));
  };
  return (
    <>
      <Scope value={scope} onChange={setScope} />
      <div className="grid grid-cols-3 gap-2 py-2">
        <QuickButton icon={RotateCcw} onClick={() => turn(-90)}>
          Left
        </QuickButton>
        <QuickButton icon={RotateCw} onClick={() => turn(90)}>
          Right
        </QuickButton>
        <QuickButton icon={ArrowDownUp} onClick={() => turn(180)}>
          180°
        </QuickButton>
      </div>
      <Note>Rotation is stored in each page, so nothing is re-rendered and quality stays the same.</Note>
      <Apply onClick={() => s.run("Saving", async ({ remote }) => ({ kind: "file", blob: await s.assemble({ remote }), name: `${s.baseName}-rotated.pdf`, note: "Rotated" }))}>Save PDF</Apply>
    </>
  );
}

function usePickedPages() {
  const s = useStudio();
  const [spec, setSpec] = useState("");
  const typed = spec.trim() ? parseRanges(spec, s.ws.pages.length) : null;
  const picked = typed ? new Set(typed.map((i) => s.ws.pages[i]!.key)) : s.selected;
  return { spec, setSpec, picked, invalid: Boolean(spec.trim()) && !typed };
}

export function RemovePanel() {
  const s = useStudio();
  const { spec, setSpec, picked, invalid } = usePickedPages();
  const [finding, setFinding] = useState(false);
  return (
    <>
      <Stack label="Pages to delete" hint="Click pages in the grid, or type their numbers.">
        <input value={spec} onChange={(e) => setSpec(e.target.value)} placeholder="2, 5-7" className={inputClass} aria-label="Pages to delete" />
      </Stack>
      {invalid && <Note tone="bad">Type pages like 2, 5-7.</Note>}
      <button
        type="button"
        disabled={finding}
        onClick={async () => {
          setFinding(true);
          const found = await findBlank(s);
          setFinding(false);
          setSpec("");
          if (!found.size) return s.fail("No blank pages found.");
          s.setSelected(found);
        }}
        className="press flex items-center gap-1.5 py-1.5 text-[0.8rem] font-medium text-accent hover:underline disabled:opacity-50"
      >
        <ScanLine className="h-3.5 w-3.5" />
        {finding ? "Looking for blank pages" : "Find blank pages"}
      </button>
      <Apply
        disabled={!picked.size || picked.size >= s.ws.pages.length}
        onClick={() => {
          s.ws.setPages(s.ws.pages.filter((p) => !picked.has(p.key)));
          s.setSelected(new Set());
          setSpec("");
        }}
      >
        {picked.size ? `Delete ${picked.size} page${picked.size === 1 ? "" : "s"}` : "Delete pages"}
      </Apply>
      {picked.size > 0 && picked.size >= s.ws.pages.length && <Note tone="bad">A PDF needs at least one page.</Note>}
    </>
  );
}

export function ExtractPanel() {
  const s = useStudio();
  const { spec, setSpec, picked, invalid } = usePickedPages();
  const [separate, setSeparate] = useState(false);
  const subset = s.ws.pages.filter((p) => picked.has(p.key));
  return (
    <>
      <Stack label="Pages to extract" hint="Click pages in the grid, or type their numbers.">
        <input value={spec} onChange={(e) => setSpec(e.target.value)} placeholder="1-3, 8" className={inputClass} aria-label="Pages to extract" />
      </Stack>
      {invalid && <Note tone="bad">Type pages like 1-3, 8.</Note>}
      <Switch label="One file per page" checked={separate} onChange={setSeparate} />
      <Apply
        disabled={!subset.length}
        onClick={() =>
          s.run("Extracting", async ({ remote, progress }) => {
            if (!separate || subset.length === 1) {
              const blob = await s.assemble({ subset, remote });
              return { kind: "file", blob, name: `${s.baseName}-pages.pdf`, note: `${subset.length} page${subset.length === 1 ? "" : "s"}` };
            }
            const parts: { name: string; blob: Blob }[] = [];
            for (const [i, p] of subset.entries()) {
              parts.push({ name: `${s.baseName}-page-${pad(s.ws.pages.indexOf(p) + 1, s.ws.pages.length)}.pdf`, blob: await s.assemble({ subset: [p] }) });
              progress((i + 1) / subset.length);
            }
            return { kind: "file", blob: await zipBlobs(parts), name: `${s.baseName}-pages.zip`, note: `${parts.length} files in a ZIP` };
          })
        }
      >
        {subset.length ? `Extract ${subset.length} page${subset.length === 1 ? "" : "s"}` : "Extract pages"}
      </Apply>
    </>
  );
}
