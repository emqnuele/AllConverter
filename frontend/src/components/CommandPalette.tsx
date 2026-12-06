import { CornerDownLeft, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { navigate } from "@/lib/router";
import { CATS, POPULAR_KEYS, TOOLS, searchTools, type ToolEntry } from "@/seo/tools";
import { CAT_COLOR, iconFor } from "./toolIcons";

const CAT_LABEL = Object.fromEntries(CATS.map((c) => [c.id, c.label]));

/** Every tool a few keystrokes away: Ctrl+K or ⌘K, or / when nothing has focus. */
export default function CommandPalette({ open, onClose }: { open: boolean; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      setQuery("");
      setActive(0);
      d.showModal();
      requestAnimationFrame(() => input.current?.focus());
    } else if (!open && d.open) d.close();
  }, [open]);

  const results = useMemo<ToolEntry[]>(() => {
    if (!query.trim()) return POPULAR_KEYS.map((k) => TOOLS.find((t) => t.key === k)!).filter(Boolean);
    return searchTools(query).slice(0, 40);
  }, [query]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const go = (t: ToolEntry | undefined) => {
    if (!t) return;
    onClose();
    navigate(t.href);
  };

  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(results[active]);
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      aria-label="Find a tool"
      className="sheet mt-[12vh] w-[min(36rem,calc(100vw-1.5rem))] rounded-2xl"
    >
      <div className="popover overflow-hidden rounded-2xl">
        <label className="flex h-14 items-center gap-3 border-b border-line px-4">
          <Search className="h-[18px] w-[18px] shrink-0 text-faint" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={key}
            placeholder="What do you want to do?"
            aria-label="Search tools"
            aria-controls="palette-results"
            aria-activedescendant={results[active] ? `palette-${results[active].key}` : undefined}
            className="h-full min-w-0 flex-1 bg-transparent text-[1rem] text-ink outline-none placeholder:text-faint"
          />
          <kbd className="rounded-md bg-sunken px-1.5 py-0.5 text-[0.7rem] font-medium text-faint">Esc</kbd>
        </label>
        <p className="px-4 pt-3 pb-1 text-[0.72rem] font-medium text-faint">{query.trim() ? `${results.length} result${results.length === 1 ? "" : "s"}` : "Popular"}</p>
        <ul ref={list} id="palette-results" role="listbox" className="max-h-[min(52vh,26rem)] overflow-y-auto px-2 pb-2">
          {results.map((t, i) => {
            const Icon = iconFor(t.icon);
            const color = CAT_COLOR[t.cat];
            return (
              <li
                key={t.key}
                id={`palette-${t.key}`}
                data-i={i}
                role="option"
                aria-selected={i === active}
                onMouseMove={() => setActive(i)}
                onClick={() => go(t)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-2 py-2 ${i === active ? "bg-sunken" : ""}`}
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px]" style={{ background: `color-mix(in srgb, ${color} 14%, transparent)`, color }}>
                  <Icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[0.88rem] font-medium text-ink">{t.title}</span>
                    {t.isNew && <span className="shrink-0 rounded px-1 text-[0.64rem] font-semibold" style={{ color, background: `color-mix(in srgb, ${color} 12%, transparent)` }}>New</span>}
                  </span>
                  <span className="block truncate text-[0.74rem] text-faint">{t.desc}</span>
                </span>
                <span className="hidden shrink-0 text-[0.72rem] text-faint sm:inline">{CAT_LABEL[t.cat]}</span>
                {i === active && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 text-faint" />}
              </li>
            );
          })}
          {!results.length && <li className="px-3 py-10 text-center text-[0.86rem] text-mute">No tool matches that. Try “merge”, “resize” or “mp4”.</li>}
        </ul>
      </div>
    </dialog>
  );
}
