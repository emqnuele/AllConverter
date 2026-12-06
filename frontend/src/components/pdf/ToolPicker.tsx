import { ArrowLeftRight, ArrowUpRight, ChevronRight, Cloud, Sparkles } from "lucide-react";
import { Link } from "@/lib/router";
import { PDF_GROUPS, type PdfGroup, type PdfTool, type PdfToolId } from "@/seo/pdf";
import { TOOL_ICON } from "./studio";

/** a tool in the side panel, or convert, which stands for every conversion and opens a list of them */
export type StudioTool = PdfToolId | "convert";

const item = "press flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink";
export const CONVERT_GROUPS: PdfGroup[] = ["Convert from PDF", "Convert to PDF"];
export const isConversion = (id: StudioTool | null) => PDF_GROUPS.some((g) => CONVERT_GROUPS.includes(g.title) && g.tools.some((t) => t.id === id));

function Badge({ t }: { t: PdfTool }) {
  if (t.link) return <ArrowUpRight className="h-3 w-3 shrink-0 text-faint" aria-label="opens its own page" />;
  if (t.needs === "browser-ai") return <Sparkles className="h-3 w-3 shrink-0 text-faint" aria-label="uses the AI built into your browser" />;
  return t.server ? <Cloud className="h-3 w-3 shrink-0 text-faint" aria-label="uses the server" /> : null;
}

function ToolItem({ t, onPick }: { t: PdfTool; onPick(id: StudioTool): void }) {
  const Icon = TOOL_ICON[t.id];
  const inner = (
    <>
      <Icon className="h-4 w-4 shrink-0 text-mute" strokeWidth={1.9} />
      <span className="min-w-0 flex-1 truncate">{t.verb}</span>
      <Badge t={t} />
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

// optimize takes the place the conversions had, since it now opens with the convert button
const PICKER_GROUPS = PDF_GROUPS.filter((g) => g.title !== "Optimize").flatMap((g) =>
  g.title === "Convert from PDF" ? PDF_GROUPS.filter((o) => o.title === "Optimize") : CONVERT_GROUPS.includes(g.title) ? [] : [g],
);

/** Every tool, grouped the way people think about them, as a compact list for the side panel. */
export default function ToolPicker({ onPick }: { onPick(id: StudioTool): void }) {
  return (
    <nav aria-label="PDF tools" className="space-y-4">
      {PICKER_GROUPS.map((g) => (
        <div key={g.title}>
          <p className="px-1 pb-1.5 text-[0.76rem] font-medium text-faint">{g.title === "Optimize" ? "Convert and optimize" : g.title}</p>
          <ul className="grid grid-cols-2 gap-1">
            {g.title === "Optimize" && (
              <li>
                <button type="button" onClick={() => onPick("convert")} title="Turn a PDF into Word, PowerPoint, Excel or images, and other files into PDF" className={item}>
                  <ArrowLeftRight className="h-4 w-4 shrink-0 text-mute" strokeWidth={1.9} />
                  <span className="min-w-0 flex-1 truncate">Convert</span>
                </button>
              </li>
            )}
            {g.tools.map((t) => (
              <ToolItem key={t.id} t={t} onPick={onPick} />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** The convert tool's panel: every conversion, each opening its own tool or page. */
export function ConvertPanel({ onPick }: { onPick(id: StudioTool): void }) {
  const row = "press group flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-sunken";
  return (
    <div className="space-y-4">
      {PDF_GROUPS.filter((g) => CONVERT_GROUPS.includes(g.title)).map((g) => (
        <section key={g.title}>
          <h3 className="px-2 pb-1 text-[0.76rem] font-medium text-faint">{g.title === "Convert from PDF" ? "From PDF" : "To PDF"}</h3>
          <ul>
            {g.tools.map((t) => {
              const Icon = TOOL_ICON[t.id];
              const inner = (
                <>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-2 transition-colors group-hover:bg-surface">
                    <Icon className="h-4 w-4" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[0.84rem] font-medium text-ink">{t.title}</span>
                  {t.link ? <Badge t={t} /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-faint" />}
                </>
              );
              return (
                <li key={t.id}>
                  {t.link && t.href ? (
                    <Link href={t.href} title={t.why} className={row}>
                      {inner}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => onPick(t.id)} title={t.why} className={row}>
                      {inner}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
