import { Moon, Search, Sun, SlidersHorizontal } from "lucide-react";
import { m } from "motion/react";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "@/lib/router";
import { usePill } from "@/lib/usePill";
import Settings from "./Settings";

const CommandPalette = lazy(() => import("./CommandPalette"));

export type Mode = "convert" | "compress" | "pdf" | "image" | "video" | "ai" | "tools";

function LogoMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" stroke="var(--color-accent)" strokeWidth="1.5" />
      <rect x="11.5" y="11.5" width="13" height="13" rx="3.5" fill="var(--color-accent)" />
    </svg>
  );
}

const MODES: { id: Mode; label: string; short: string; href: string }[] = [
  { id: "convert", label: "Convert", short: "Convert", href: "/" },
  { id: "compress", label: "Compress", short: "Compress", href: "/compress" },
  { id: "pdf", label: "PDF", short: "PDF", href: "/pdf" },
  { id: "image", label: "Image", short: "Image", href: "/image" },
  { id: "video", label: "Video", short: "Video", href: "/video" },
  { id: "ai", label: "AI tools", short: "AI", href: "/ai" },
  { id: "tools", label: "All tools", short: "All", href: "/tools" },
];

const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;
const PILL = "rounded-[9px] bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.08),0_0_0_1px_var(--color-line)]";

export default function Header({ mode, onToggleTheme, onHome }: { mode: Mode; onToggleTheme(): void; onHome(): void }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  // the palette's code loads on first use, but the shortcut works from the first paint
  const [paletteLoaded, setPaletteLoaded] = useState(false);
  const [nav, pill] = usePill<HTMLElement>(mode, "[aria-current=page]");
  const [isMac, setIsMac] = useState(false);

  const openPalette = () => {
    setPaletteLoaded(true);
    setPaletteOpen(true);
  };

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t?.closest("input, textarea, select, [contenteditable]");
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
        e.preventDefault();
        openPalette();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <header className="material sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-1.5 px-3 min-[380px]:gap-2 min-[380px]:px-4 sm:gap-3 sm:px-6">
        <Link href="/" onClick={onHome} className="press flex items-center gap-2.5 rounded-lg py-1 min-[380px]:pr-1" aria-label="AllConverter home">
          <LogoMark />
          <span className="hidden text-[0.9rem] font-semibold tracking-[-0.01em] text-ink/90 lg:inline">allconverter</span>
        </Link>

        <nav ref={nav} className="scrollbar-none relative mx-auto flex min-w-0 overflow-x-auto rounded-xl bg-sunken p-0.5 min-[380px]:p-1" aria-label="Main">
          {pill && (
            <m.span
              aria-hidden
              className={`pointer-events-none absolute top-0 left-0 ${PILL}`}
              initial={false}
              animate={{ x: pill.x, y: pill.y, width: pill.width, height: pill.height }}
              transition={pill.snap ? { duration: 0 } : SPRING}
            />
          )}
          {MODES.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={mode === tab.id ? "page" : undefined}
              className={`press relative shrink-0 rounded-[9px] px-2 py-1.5 text-[0.8rem] min-[380px]:px-2.5 min-[380px]:text-[0.82rem] sm:px-3.5 font-medium ${mode === tab.id ? "text-ink" : "text-mute hover:text-ink-2"}`}
            >
              {/* a shared layout animation measured against the page would fly in from the old scroll position of this sticky bar */}
              {mode === tab.id && !pill && <span className={`absolute inset-0 ${PILL}`} />}
              <span className="relative sm:hidden">{tab.short}</span>
              <span className="relative hidden sm:inline">{tab.label}</span>
            </Link>
          ))}
        </nav>

        <div className="relative flex shrink-0 items-center gap-0.5 min-[380px]:gap-1.5">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Find a tool"
            aria-keyshortcuts="Control+K Meta+K"
            className="press flex h-9 w-8 items-center justify-center gap-2 rounded-xl text-mute hover:bg-sunken hover:text-ink min-[380px]:w-9 md:w-auto md:bg-sunken md:pr-2 md:pl-3"
          >
            <Search className="h-[15px] w-[15px]" />
            <span className="hidden text-[0.8rem] md:inline">Search</span>
            <kbd className="hidden rounded-md bg-surface px-1.5 py-0.5 text-[0.68rem] font-medium text-faint shadow-[0_0_0_1px_var(--color-line)] md:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            aria-label="Privacy and processing settings"
            className="press flex h-9 w-8 items-center justify-center rounded-xl text-mute hover:bg-sunken hover:text-ink min-[380px]:w-9"
          >
            <SlidersHorizontal className="h-[15px] w-[15px]" />
          </button>
          {/* the icon follows the html class set before paint, so prerendered markup never disagrees with it */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark theme"
            className="press flex h-9 w-8 items-center justify-center rounded-xl text-mute hover:bg-sunken hover:text-ink min-[380px]:w-9"
          >
            <Sun className="h-[15px] w-[15px] dark:hidden" />
            <Moon className="hidden h-[15px] w-[15px] dark:block" />
          </button>
          <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
          {paletteLoaded && (
            <Suspense fallback={null}>
              <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
            </Suspense>
          )}
        </div>
      </div>
    </header>
  );
}
