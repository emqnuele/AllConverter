import { CopyPlus, FilePlus2, Redo2, RotateCcw, RotateCw, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import Select from "../ui/Select";
import { findBlank } from "./panels/OrganizePanels";
import { parseRanges, useStudio } from "./studio";

function IconButton({ icon: Icon, label, onClick, disabled, tone }: { icon: typeof Undo2; label: string; onClick(): void; disabled?: boolean; tone?: "bad" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`press flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-mute hover:bg-sunken disabled:pointer-events-none disabled:opacity-30 ${tone === "bad" ? "hover:text-bad" : "hover:text-ink"}`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

/** Selection and page actions that every tool shares, above the page grid. */
export default function SelectionBar() {
  const s = useStudio();
  const { pages, setPages, duplicate, insertBlank, pageSize, undo, redo, canUndo, canRedo } = s.ws;
  const [range, setRange] = useState("");
  const n = s.selected.size;
  const keys = (pick: (i: number) => boolean) => new Set(pages.filter((_, i) => pick(i)).map((p) => p.key));

  const choose = async (how: string) => {
    if (how === "all") s.setSelected(keys(() => true));
    else if (how === "none") s.setSelected(new Set());
    else if (how === "odd") s.setSelected(keys((i) => i % 2 === 0));
    else if (how === "even") s.setSelected(keys((i) => i % 2 === 1));
    else if (how === "invert") s.setSelected(new Set(pages.filter((p) => !s.selected.has(p.key)).map((p) => p.key)));
    else if (how === "blank") {
      const found = await findBlank(s);
      if (!found.size) s.fail("No blank pages found.");
      s.setSelected(found);
    }
  };

  const turn = (deg: number) => setPages(pages.map((p) => (s.selected.has(p.key) ? { ...p, rotate: (p.rotate + deg + 360) % 360 } : p)));
  const blank = async () => {
    const at = n ? Math.max(...s.selectedIndexes()) + 1 : pages.length;
    const ref = pages[Math.max(0, at - 1)];
    await insertBlank(at, (ref && (await pageSize(ref.src, ref.page, ref.rotate))) ?? { w: 595.28, h: 841.89 });
  };

  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-2">
      <Select value="" onChange={(e) => void choose(e.target.value)} aria-label="Select pages" className="w-[6.5rem]">
        <option value="" disabled>
          Select
        </option>
        <option value="all">All pages</option>
        <option value="odd">Odd pages</option>
        <option value="even">Even pages</option>
        <option value="invert">Invert</option>
        <option value="blank">Blank pages</option>
        <option value="none">None</option>
      </Select>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const picked = parseRanges(range, pages.length);
          if (!picked) return s.fail("Type pages like 1-3, 8.");
          s.setSelected(new Set(picked.map((i) => pages[i]!.key)));
        }}
      >
        <input value={range} onChange={(e) => setRange(e.target.value)} placeholder="Pages, e.g. 1-3" aria-label="Select pages by number" className="h-8 w-[7.5rem] rounded-lg border border-line bg-surface px-2.5 text-[0.8rem] placeholder:text-faint hover:border-faint focus:border-accent" />
      </form>
      <span className="tabular text-[0.76rem] text-faint" aria-live="polite">
        {n ? `${n} of ${pages.length} selected` : `${pages.length} page${pages.length === 1 ? "" : "s"}`}
      </span>
      <div className="ml-auto flex items-center gap-0.5">
        <IconButton icon={RotateCcw} label="Rotate selected left" onClick={() => turn(-90)} disabled={!n} />
        <IconButton icon={RotateCw} label="Rotate selected right" onClick={() => turn(90)} disabled={!n} />
        <IconButton icon={CopyPlus} label="Duplicate selected" onClick={() => duplicate(s.selected)} disabled={!n} />
        <IconButton
          icon={Trash2}
          label="Delete selected"
          tone="bad"
          disabled={!n || n >= pages.length}
          onClick={() => {
            setPages(pages.filter((p) => !s.selected.has(p.key)));
            s.setSelected(new Set());
          }}
        />
        <IconButton icon={FilePlus2} label={n ? "Insert blank page after selection" : "Add blank page at the end"} onClick={() => void blank()} />
        <span className="mx-1 h-5 w-px bg-line" />
        <IconButton icon={Undo2} label="Undo" onClick={undo} disabled={!canUndo} />
        <IconButton icon={Redo2} label="Redo" onClick={redo} disabled={!canRedo} />
      </div>
    </div>
  );
}
