import { Cloud, Search, X } from "lucide-react";
import { memo, useDeferredValue, useMemo, useState } from "react";
import { Link } from "@/lib/router";
import { CATS, TOOLS, picksFor, searchTools, type ToolCat, type ToolEntry } from "@/seo/tools";
import { CAT_ICON, iconFor } from "./toolIcons";

const OPEN: Record<ToolCat, string> = {
  pdf: "Open the PDF studio",
  image: "Open the image editor",
  video: "Open the video editor",
  mockup: "Open the mockup studio",
  ai: "Open the AI tools",
  compress: "Open the compressor",
  convert: "Open the converter",
};
const linkClass = "text-[0.86rem] text-mute underline-offset-[3px] hover:text-ink hover:underline";
const wide = "min(76rem, calc(100vw - 2rem))";
// the same raised segment the header's tabs use
const PILL = "bg-surface text-ink shadow-[0_1px_2px_rgb(16_24_40/0.08),0_0_0_1px_var(--color-line)]";

/** One tool as a row, the same shape as the studios' tool lists. */
const ToolRow = memo(function ToolRow({ t }: { t: ToolEntry }) {
  const Icon = iconFor(t.icon);
  return (
    <Link href={t.href} className="press group flex items-start gap-3 rounded-xl px-3 py-2.5 hover:bg-sunken">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-sunken text-ink-2 transition-colors group-hover:bg-surface group-hover:text-ink">
        <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1 pt-px">
        <span className="flex items-center gap-1.5 text-[0.86rem] font-medium text-ink">
          <span className="truncate">{t.title}</span>
          {t.server && <Cloud className="h-3 w-3 shrink-0 text-faint" aria-label="uses the server" />}
        </span>
        <span className="mt-0.5 line-clamp-2 text-[0.76rem] leading-snug text-faint">{t.desc}</span>
      </span>
    </Link>
  );
});

const RowPanel = memo(function RowPanel({ tools }: { tools: ToolEntry[] }) {
  return (
    <ul className="surface grid gap-0.5 rounded-[1.6rem] p-2 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((t) => (
        <li key={t.key}>
          <ToolRow t={t} />
        </li>
      ))}
    </ul>
  );
});

/** Every tool on the site, searchable and grouped by family. */
export default function ToolsGrid() {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<ToolCat | "all">("all");
  // the field answers every keystroke; the long list catches up when the browser has a moment
  const found = useDeferredValue(query);

  const shown = useMemo(() => searchTools(found, cat === "all" ? TOOLS : TOOLS.filter((t) => t.cat === cat)), [found, cat]);

  // without a search the list reads best in families; conversions are many, so only a few show at first
  const sections = useMemo(
    () =>
      found.trim()
        ? null
        : CATS.filter((c) => cat === "all" || c.id === cat).map((c) => {
            const all = shown.filter((t) => t.cat === c.id);
            const cut = c.id === "convert" && cat === "all" ? 9 : all.length;
            return { ...c, tools: all.slice(0, cut), more: all.length - cut };
          }),
    [found, shown, cat],
  );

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
          <div className="scrollbar-none mt-3 overflow-x-auto">
            <div className="inline-flex rounded-xl bg-sunken p-1" role="radiogroup" aria-label="Kind of tool">
              {[{ id: "all" as const, label: "All" }, ...CATS].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  aria-checked={cat === c.id}
                  onClick={() => setCat(c.id)}
                  className={`press shrink-0 rounded-[9px] px-3 py-1.5 text-[0.8rem] font-medium whitespace-nowrap transition-colors ${cat === c.id ? PILL : "text-mute hover:text-ink-2"}`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {sections
          ? sections.map((s) => (
              <section key={s.id} className="mt-8" aria-labelledby={`cat-${s.id}`}>
                <div className="mb-3 flex items-baseline gap-2 px-1">
                  <h2 id={`cat-${s.id}`} className="text-[1.1rem] font-semibold tracking-[-0.01em] text-ink">
                    {s.label}
                  </h2>
                  <span className="tabular text-[0.8rem] text-faint">{s.tools.length + s.more}</span>
                  <Link href={s.href} className="ml-auto text-[0.82rem] font-medium text-accent underline-offset-[3px] hover:underline">
                    {OPEN[s.id]}
                  </Link>
                </div>
                <RowPanel tools={s.tools} />
                {s.more > 0 && (
                  <button type="button" onClick={() => setCat("convert")} className="press mt-3 px-1 text-[0.84rem] font-medium text-accent hover:underline">
                    Show {s.more} more conversions
                  </button>
                )}
              </section>
            ))
          : shown.length > 0 && (
              <div className="mt-6">
                <RowPanel tools={shown} />
              </div>
            )}
        {!shown.length && (
          <p className="py-16 text-center text-[0.9rem] text-mute">
            Nothing matches “{found}”. Try a format such as{" "}
            <button type="button" className="font-medium text-accent" onClick={() => setQuery("pdf")}>
              PDF
            </button>{" "}
            or a verb such as{" "}
            <button type="button" className="font-medium text-accent" onClick={() => setQuery("resize")}>
              resize
            </button>
            .
          </p>
        )}
      </div>
    </div>
  );
}

/** The other families of tools, at the end of every page, so each part of the site leads to the rest. */
export function MoreTools({ current }: { current: ToolCat }) {
  return (
    <section className="mt-16" aria-labelledby="more-tools-title">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="more-tools-title" className="text-[1.35rem] font-semibold tracking-[-0.02em] text-ink">
          More tools
        </h2>
        <Link href="/tools" className="text-[0.86rem] font-medium text-accent underline-offset-[3px] hover:underline">
          See all {TOOLS.length}
        </Link>
      </div>
      <div className="mt-5 grid gap-x-10 gap-y-8 sm:grid-cols-3">
        {CATS.filter((c) => c.id !== current).map((c) => {
          const Icon = CAT_ICON[c.id];
          return (
            <div key={c.id}>
              <Link href={c.href} className="group flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-[10px] bg-sunken text-ink-2 transition-colors group-hover:text-accent">
                  <Icon className="h-4 w-4" strokeWidth={1.9} />
                </span>
                <span className="text-[0.95rem] font-semibold text-ink-2 group-hover:text-ink">{c.label}</span>
              </Link>
              <p className="mt-2 text-[0.8rem] leading-snug text-faint">{c.blurb}</p>
              <ul className="mt-2 space-y-1.5">
                {picksFor(c.id).map((t) => (
                  <li key={t.key}>
                    <Link href={t.href} className={linkClass}>
                      {t.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
