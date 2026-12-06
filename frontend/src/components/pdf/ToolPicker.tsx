import { ArrowLeftRight, ArrowUpRight, ChevronDown, Cloud, Sparkles } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useId, useState } from "react";
import { Link } from "@/lib/router";
import { PDF_GROUPS, type PdfGroup, type PdfTool, type PdfToolId } from "@/seo/pdf";
import { TOOL_ICON } from "./studio";

const item = "press flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink";
const CONVERT: PdfGroup[] = ["Convert from PDF", "Convert to PDF"];
// under a from or to heading the format alone is enough, and it fits the narrow column
const SHORT: Partial<Record<PdfToolId, string>> = {
  images: "Images",
  pptx: "PowerPoint",
  excel: "Excel",
  "to-word": "Word",
  "word-to-pdf": "Word",
  "pptx-to-pdf": "PowerPoint",
  "excel-to-pdf": "Excel",
  "jpg-to-pdf": "Images",
  "html-to-pdf": "HTML",
};

function ToolItem({ t, onPick, label = t.verb }: { t: PdfTool; onPick(id: PdfToolId): void; label?: string }) {
  const Icon = TOOL_ICON[t.id];
  const inner = (
    <>
      <Icon className="h-4 w-4 shrink-0 text-mute" strokeWidth={1.9} />
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {t.link ? (
        <ArrowUpRight className="h-3 w-3 shrink-0 text-faint" aria-label="opens its own page" />
      ) : t.needs === "browser-ai" ? (
        <Sparkles className="h-3 w-3 shrink-0 text-faint" aria-label="uses the AI built into your browser" />
      ) : (
        t.server && <Cloud className="h-3 w-3 shrink-0 text-faint" aria-label="uses the server" />
      )}
    </>
  );
  return (
    <li>
      {t.link && t.href ? (
        <Link href={t.href} title={t.why} className={item}>
          {inner}
        </Link>
      ) : (
        <button type="button" onClick={() => onPick(t.id)} title={t.why} className={item}>
          {inner}
        </button>
      )}
    </li>
  );
}

/** Every conversion behind one button, so the list stays about what you do to a PDF. */
function ConvertGroup({ active, onPick }: { active: PdfToolId | null; onPick(id: PdfToolId): void }) {
  const groups = PDF_GROUPS.filter((g) => CONVERT.includes(g.title));
  const [open, setOpen] = useState(() => groups.some((g) => g.tools.some((t) => t.id === active)));
  const panel = useId();
  return (
    <div>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={panel} className={`${item} ${open ? "bg-sunken text-ink" : ""}`}>
        <ArrowLeftRight className="h-4 w-4 shrink-0 text-mute" strokeWidth={1.9} />
        <span className="shrink-0">Convert</span>
        <span className="min-w-0 flex-1 truncate text-[0.74rem] font-normal text-faint">Word, PowerPoint, Excel, images</span>
        <m.span className="flex text-mute" animate={{ rotate: open ? 180 : 0 }} transition={{ type: "spring", bounce: 0, duration: 0.3 }}>
          <ChevronDown className="h-4 w-4" />
        </m.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <m.div
            id={panel}
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.32 }}
            className="overflow-hidden"
          >
            <div className="mt-1 ml-3.5 space-y-2 border-l border-line pl-1.5">
              {groups.map((g) => (
                <div key={g.title}>
                  <p className="px-2 pt-1 pb-0.5 text-[0.72rem] text-faint">{g.title === "Convert from PDF" ? "From PDF" : "To PDF"}</p>
                  <ul className="grid grid-cols-2 gap-x-1">
                    {g.tools.map((t) => (
                      <ToolItem key={t.id} t={t} onPick={onPick} label={SHORT[t.id]} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** Every tool, grouped the way people think about them, as a compact list for the side panel. */
export default function ToolPicker({ onPick, active = null }: { onPick(id: PdfToolId): void; active?: PdfToolId | null }) {
  return (
    <nav aria-label="PDF tools" className="space-y-4">
      {PDF_GROUPS.map((g) =>
        g.title === "Convert to PDF" ? null : g.title === "Convert from PDF" ? (
          <ConvertGroup key="convert" active={active} onPick={onPick} />
        ) : (
          <div key={g.title}>
            <p className="px-1 pb-1.5 text-[0.76rem] font-medium text-faint">{g.title}</p>
            <ul className="grid grid-cols-2 gap-1">
              {g.tools.map((t) => (
                <ToolItem key={t.id} t={t} onPick={onPick} />
              ))}
            </ul>
          </div>
        ),
      )}
    </nav>
  );
}
