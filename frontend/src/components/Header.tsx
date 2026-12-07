import { ArrowLeftRight, ChevronDown, FileText, Film, Images, LayoutGrid, Minimize2, Moon, Search, SlidersHorizontal, Smartphone, Sparkles, Sun, type LucideIcon } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "@/lib/router";
import { usePill } from "@/lib/usePill";
import { useStore } from "@/state/store";
import Settings from "./Settings";
import Toggle from "./ui/Toggle";

const CommandPalette = lazy(() => import("./CommandPalette"));

export type Mode = "convert" | "compress" | "pdf" | "image" | "video" | "mockup" | "ai" | "tools" | "credits" | "changelog" | "legal";

function LogoMark() {
  return (
    <svg width="24" height="24" viewBox="0 0 26 26" fill="none" aria-hidden="true" className="shrink-0">
      <rect x="1.5" y="1.5" width="13" height="13" rx="3.5" stroke="var(--color-accent)" strokeWidth="1.5" />
      <rect x="11.5" y="11.5" width="13" height="13" rx="3.5" fill="var(--color-accent)" />
    </svg>
  );
}

const MODES: { id: Mode; label: string; short: string; href: string; icon: LucideIcon; blurb: string }[] = [
  { id: "convert", label: "Convert", short: "Convert", href: "/", icon: ArrowLeftRight, blurb: "Turn one format into another" },
  { id: "compress", label: "Compress", short: "Compress", href: "/compress", icon: Minimize2, blurb: "Make any file smaller" },
  { id: "pdf", label: "PDF", short: "PDF", href: "/pdf", icon: FileText, blurb: "Merge, sign, edit and compress PDFs" },
  { id: "image", label: "Image", short: "Image", href: "/image", icon: Images, blurb: "Resize, crop, retouch and clean photos" },
  { id: "video", label: "Video", short: "Video", href: "/video", icon: Film, blurb: "Cut, zoom, caption and fix the sound" },
  { id: "mockup", label: "Mockup", short: "Mockup", href: "/mockup", icon: Smartphone, blurb: "Screenshots in 3D devices, as images or videos" },
  { id: "ai", label: "AI", short: "AI", href: "/ai", icon: Sparkles, blurb: "Cut out backgrounds, clean up noise" },
  { id: "tools", label: "All tools", short: "All tools", href: "/tools", icon: LayoutGrid, blurb: "Every tool on one page" },
];

const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;
const PILL = "rounded-[9px] bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.08),0_0_0_1px_var(--color-line)]";

/** follows the html class, which the theme toggle and other tabs may change */
function useDark() {
  const [dark, setDark] = useState(() => typeof document !== "undefined" && document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const html = document.documentElement;
    const mo = new MutationObserver(() => setDark(html.classList.contains("dark")));
    mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

const EASE = [0.22, 1, 0.36, 1] as const;

/** The sections and settings on a phone, where the bar has no room for them. */
function SiteMenu({ mode, onClose, onToggleTheme }: { mode: Mode; onClose(): void; onToggleTheme(): void }) {
  const allowServer = useStore((s) => s.allowServer);
  const setAllowServer = useStore((s) => s.setAllowServer);
  const capsState = useStore((s) => s.capsState);
  const dark = useDark();
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("[aria-current=page]")?.focus({ preventScroll: true });
    return () => opener?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <m.div
        aria-hidden
        onClick={onClose}
        className="fixed inset-x-0 top-14 bottom-0 bg-black/20 backdrop-blur-[2px] md:hidden"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1, transition: { duration: 0.22, ease: EASE } }}
        exit={{ opacity: 0, transition: { duration: 0.16 } }}
      />
      <m.div
        ref={panel}
        id="site-menu"
        className="surface absolute inset-x-2 top-[3.6rem] max-h-[calc(100dvh-4.25rem)] overflow-y-auto overscroll-contain rounded-[20px] p-1.5 shadow-[0_24px_48px_-16px_rgb(0_0_0/0.35),0_0_0_1px_var(--color-line)] md:hidden"
        style={{ transformOrigin: "24% top" }}
        variants={SHEET}
        initial="initial"
        animate="animate"
        exit="exit"
      >
        <nav aria-label="Sections" className="grid">
          {MODES.map((x) => {
            const on = x.id === mode;
            return (
              <m.div key={x.id} variants={ITEM}>
                <Link
                  href={x.href}
                  onClick={onClose}
                  aria-current={on ? "page" : undefined}
                  className={`press group flex items-center gap-3 rounded-[14px] px-2.5 py-2 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent/50 ${on ? "bg-sunken" : "active:bg-sunken"}`}
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] transition-colors duration-200 ${on ? "bg-accent text-white shadow-[0_2px_6px_-2px_var(--color-accent)]" : "bg-sunken text-ink-2 ring-1 ring-line/60"}`}
                  >
                    <x.icon className="h-[17px] w-[17px]" strokeWidth={1.9} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[0.9rem] leading-tight font-medium text-ink">{x.label}</span>
                    <span className="mt-0.5 block truncate text-[0.75rem] text-mute">{x.blurb}</span>
                  </span>
                </Link>
              </m.div>
            );
          })}
        </nav>
        <m.div variants={ITEM} className="mx-2.5 my-1.5 h-px bg-line" />
        <m.div variants={ITEM} className="flex items-center gap-3 px-2.5 py-2">
          <span className="min-w-0 flex-1">
            <span className="block text-[0.86rem] font-medium text-ink">Use the server when needed</span>
            <span className="mt-0.5 block text-[0.75rem] leading-snug text-mute">
              {capsState === "offline"
                ? "The server is unreachable, so only on-device tools work."
                : allowServer
                  ? "Only for the few formats this device can't handle."
                  : "No file ever leaves this device."}
            </span>
          </span>
          <Toggle checked={allowServer} onChange={setAllowServer} label="Use the server when needed" />
        </m.div>
        <m.div variants={ITEM} className="flex items-center gap-3 px-2.5 py-2">
          <span className="flex-1 text-[0.86rem] font-medium text-ink">Dark theme</span>
          <Toggle checked={dark} onChange={onToggleTheme} label="Dark theme" />
        </m.div>
      </m.div>
    </>
  );
}

// children take their cue from the sheet, so the rows settle in one after another as it opens
const SHEET = {
  initial: { opacity: 0, y: -8, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1, transition: { type: "spring", bounce: 0.12, duration: 0.38, staggerChildren: 0.022, delayChildren: 0.03 } },
  exit: { opacity: 0, y: -6, scale: 0.98, transition: { duration: 0.14, ease: "easeIn" } },
} as const;

const ITEM = {
  initial: { opacity: 0, y: -4 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.24, ease: EASE } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
};

export default function Header({ mode, onToggleTheme, onHome }: { mode: Mode; onToggleTheme(): void; onHome(): void }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const current = MODES.find((x) => x.id === mode);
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

  useEffect(() => setMenuOpen(false), [mode]);

  useEffect(() => {
    if (!menuOpen) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    // past this width the full bar is back, and the sheet would hang under it
    const wide = window.matchMedia("(min-width: 768px)");
    const close = () => wide.matches && setMenuOpen(false);
    const overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("keydown", key);
    wide.addEventListener("change", close);
    return () => {
      document.documentElement.style.overflow = overflow;
      window.removeEventListener("keydown", key);
      wide.removeEventListener("change", close);
    };
  }, [menuOpen]);
  return (
    <header className="material sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-1.5 px-3 min-[380px]:gap-2 min-[380px]:px-4 sm:gap-3 sm:px-6">
        <Link href="/" onClick={onHome} className="press flex items-center gap-2.5 rounded-lg py-1 min-[380px]:pr-1" aria-label="AllConverter home">
          <LogoMark />
          <span className="hidden text-[0.9rem] font-semibold tracking-[-0.01em] text-ink/90 lg:inline">allconverter</span>
        </Link>

        <button
          type="button"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          aria-label={`${current?.label ?? "Sections"}, switch section`}
          className={`press flex h-9 min-w-0 items-center gap-1.5 rounded-xl px-2.5 text-[0.9rem] font-semibold tracking-[-0.01em] text-ink transition-colors duration-200 md:hidden ${menuOpen ? "bg-sunken" : "hover:bg-sunken"}`}
        >
          <AnimatePresence mode="popLayout" initial={false}>
            <m.span key={current?.id ?? "sections"} className="truncate" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={SPRING}>
              {current?.label ?? "Sections"}
            </m.span>
          </AnimatePresence>
          <m.span className="flex shrink-0 text-mute" animate={{ rotate: menuOpen ? 180 : 0 }} transition={SPRING}>
            <ChevronDown className="h-4 w-4" />
          </m.span>
        </button>

        <nav ref={nav} className="scrollbar-none relative mx-auto hidden min-w-0 overflow-x-auto rounded-xl bg-sunken p-1 md:flex" aria-label="Main">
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
              className={`press relative shrink-0 rounded-[9px] px-3 py-1.5 text-[0.82rem] font-medium lg:px-3.5 ${mode === tab.id ? "text-ink" : "text-mute hover:text-ink-2"}`}
            >
              {/* a shared layout animation measured against the page would fly in from the old scroll position of this sticky bar */}
              {mode === tab.id && !pill && <span className={`absolute inset-0 ${PILL}`} />}
              <span className="relative lg:hidden">{tab.short}</span>
              <span className="relative hidden lg:inline">{tab.label}</span>
            </Link>
          ))}
        </nav>

        <div className="relative ml-auto flex shrink-0 items-center gap-1 md:ml-0 md:gap-1.5">
          <button
            type="button"
            onClick={openPalette}
            aria-label="Find a tool"
            aria-keyshortcuts="Control+K Meta+K"
            className="press flex h-9 w-9 items-center justify-center gap-2 rounded-xl text-mute hover:bg-sunken hover:text-ink lg:w-auto lg:bg-sunken lg:pr-2 lg:pl-3"
          >
            <Search className="h-[15px] w-[15px]" />
            <span className="hidden text-[0.8rem] lg:inline">Search</span>
            <kbd className="hidden rounded-md bg-surface px-1.5 py-0.5 text-[0.68rem] font-medium text-faint shadow-[0_0_0_1px_var(--color-line)] lg:inline">{isMac ? "⌘K" : "Ctrl K"}</kbd>
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            aria-label="Privacy and processing settings"
            className="press hidden h-9 w-9 items-center justify-center rounded-xl text-mute hover:bg-sunken hover:text-ink md:flex"
          >
            <SlidersHorizontal className="h-[15px] w-[15px]" />
          </button>
          {/* the icon follows the html class set before paint, so prerendered markup never disagrees with it */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark theme"
            className="press hidden h-9 w-9 items-center justify-center rounded-xl text-mute hover:bg-sunken hover:text-ink md:flex"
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
      <AnimatePresence>{menuOpen && <SiteMenu mode={mode} onClose={() => setMenuOpen(false)} onToggleTheme={onToggleTheme} />}</AnimatePresence>
    </header>
  );
}
