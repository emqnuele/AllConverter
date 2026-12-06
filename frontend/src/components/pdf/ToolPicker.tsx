import { ArrowUpRight, Cloud, Sparkles } from "lucide-react";
import { Link } from "@/lib/router";
import { PDF_GROUPS, type PdfToolId } from "@/seo/pdf";
import { TOOL_ICON } from "./studio";

const item = "press flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink";

/** Every tool, grouped the way people think about them, as a compact list for the side panel. */
export default function ToolPicker({ onPick }: { onPick(id: PdfToolId): void }) {
  return (
    <nav aria-label="PDF tools" className="space-y-4">
      {PDF_GROUPS.map((g) => (
        <div key={g.title}>
          <p className="px-1 pb-1.5 text-[0.76rem] font-medium text-faint">{g.title}</p>
          <ul className="grid grid-cols-2 gap-1">
            {g.tools.map((t) => {
              const Icon = TOOL_ICON[t.id];
              const inner = (
                <>
                  <Icon className="h-4 w-4 shrink-0 text-mute" strokeWidth={1.9} />
                  <span className="min-w-0 flex-1 truncate">{t.verb}</span>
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
                <li key={t.id}>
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
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
