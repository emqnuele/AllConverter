import { ArrowRight, Cloud, Search, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useMemo, useState, type CSSProperties } from "react";
import { Link } from "@/lib/router";
import { CATS, POPULAR_KEYS, TOOLS, searchTools, type ToolCat, type ToolEntry } from "@/seo/tools";
import { CAT_COLOR, iconFor } from "./toolIcons";

const spring = { type: "spring", bounce: 0, duration: 0.35 } as const;

export function ToolCard({ t, index = 0 }: { t: ToolEntry; index?: number }) {
  const Icon = iconFor(t.icon);
  const color = CAT_COLOR[t.cat];
  return (
    <Link
      href={t.href}
      className="tool-card surface group relative flex h-full flex-col rounded-2xl p-4 sm:p-5"
      style={{ "--tool": color, animationDelay: `${Math.min(index, 16) * 18}ms` } as CSSProperties}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="flex h-11 w-11 items-center justify-center rounded-[13px] transition-transform duration-300 group-hover:scale-[1.06] group-hover:-rotate-3" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}>
          <Icon className="h-[21px] w-[21px]" strokeWidth={1.9} />
        </span>
        {t.isNew ? (
          <span className="rounded-md px-1.5 py-0.5 text-[0.68rem] font-semibold" style={{ background: `color-mix(in srgb, ${color} 12%, transparent)`, color }}>
            New
          </span>
        ) : t.server ? (
          <span className="flex items-center gap-1 rounded-md bg-sunken px-1.5 py-0.5 text-[0.68rem] font-medium text-faint" title="Uses the server; files are deleted right after">
            <Cloud className="h-3 w-3" /> Server
          </span>
        ) : null}
      </span>
      <span className="mt-3.5 text-[0.98rem] font-semibold tracking-[-0.01em] text-ink">{t.title}</span>
      <span className="mt-1 line-clamp-2 text-[0.8rem] leading-snug text-mute">{t.desc}</span>
    </Link>
  );
}

const wide = "min(76rem, calc(100vw - 2rem))";

/** The home page's short pick, or every tool with search and filters. */
export default function ToolsGrid({ compact = false }: { compact?: boolean }) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<ToolCat | "all">("all");

  const shown = useMemo(() => {
    if (compact) return POPULAR_KEYS.map((k) => TOOLS.find((t) => t.key === k)).filter(Boolean) as ToolEntry[];
    const pool = cat === "all" ? TOOLS : TOOLS.filter((t) => t.cat === cat);
    return searchTools(query, pool);
  }, [compact, query, cat]);

  if (compact)
    return (
      <section className="mt-16" aria-labelledby="popular-tools-title" style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}>
        <div className="mx-auto max-w-[68rem]">
          <div className="flex items-end justify-between gap-4">
            <h2 id="popular-tools-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
              Popular tools
            </h2>
            <Link href="/tools" className="press group flex items-center gap-1 text-[0.86rem] font-medium text-accent">
              All {TOOLS.length} tools <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((t, i) => (
              <li key={t.key}>
                <ToolCard t={t} index={i} />
              </li>
            ))}
          </ul>
        </div>
      </section>
    );

  // without a search, the full list reads best in sections; converters are many, so only a few show
  const sections = query.trim()
    ? null
    : CATS.filter((c) => cat === "all" || c.id === cat).map((c) => {
        const all = shown.filter((t) => t.cat === c.id);
        return { ...c, tools: c.id === "convert" && cat === "all" ? all.slice(0, 8) : all, more: c.id === "convert" && cat === "all" ? all.length - 8 : 0 };
      });

  return (
    <div style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}>
      <div className="mx-auto max-w-[68rem]">
        <div className="material sticky top-14 z-30 -mx-2 rounded-2xl px-2 py-3">
          <label className="surface flex h-12 items-center gap-3 rounded-xl px-4 focus-within:border-accent">
            <Search className="h-4 w-4 shrink-0 text-faint" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${TOOLS.length} tools: merge, resize, trim, HEIC…`}
              aria-label="Search tools"
              className="h-full min-w-0 flex-1 bg-transparent text-[0.95rem] text-ink outline-none placeholder:text-faint"
            />
            {query && (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="press rounded-md p-1 text-faint hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            )}
          </label>
          <div className="scrollbar-none scroll-fade mt-3 flex gap-1.5 overflow-x-auto" role="tablist" aria-label="Kind of tool">
            {[{ id: "all" as const, label: "All" }, ...CATS].map((c) => (
              <button
                key={c.id}
                type="button"
                role="tab"
                aria-selected={cat === c.id}
                onClick={() => setCat(c.id)}
                className={`press shrink-0 rounded-full px-3.5 py-1.5 text-[0.8rem] font-medium transition-colors ${cat === c.id ? "bg-ink text-canvas" : "bg-sunken text-ink-2 hover:text-ink"}`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        {sections ? (
          sections.map((s) => (
            <section key={s.id} className="mt-8" aria-labelledby={`cat-${s.id}`}>
              <div className="flex items-center gap-2.5">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: CAT_COLOR[s.id] }} />
                <h2 id={`cat-${s.id}`} className="text-[1.1rem] font-semibold tracking-[-0.01em] text-ink">
                  {s.label}
                </h2>
                <span className="text-[0.8rem] text-faint">{s.tools.length + s.more}</span>
                <Link href={s.href} className="ml-auto text-[0.8rem] font-medium text-accent hover:underline">
                  Open
                </Link>
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {s.tools.map((t, i) => (
                  <li key={t.key}>
                    <ToolCard t={t} index={i} />
                  </li>
                ))}
              </ul>
              {s.more > 0 && (
                <button type="button" onClick={() => setCat("convert")} className="press mt-3 text-[0.84rem] font-medium text-accent hover:underline">
                  Show {s.more} more conversions
                </button>
              )}
            </section>
          ))
        ) : (
          <m.ul layout className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            <AnimatePresence mode="popLayout" initial={false}>
              {shown.map((t) => (
                <m.li key={t.key} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }} transition={spring}>
                  <ToolCard t={t} />
                </m.li>
              ))}
            </AnimatePresence>
          </m.ul>
        )}
        {!shown.length && (
          <p className="py-16 text-center text-[0.9rem] text-mute">
            Nothing matches “{query}”. Try a format such as <button type="button" className="font-medium text-accent" onClick={() => setQuery("pdf")}>PDF</button> or a verb such as <button type="button" className="font-medium text-accent" onClick={() => setQuery("resize")}>resize</button>.
          </p>
        )}
      </div>
    </div>
  );
}
