import { Moon, Sun, SlidersHorizontal } from "lucide-react";
import { m } from "motion/react";
import { useState } from "react";
import { Link } from "@/lib/router";
import Settings from "./Settings";

export type Mode = "convert" | "compress" | "pdf" | "ai";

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
  { id: "pdf", label: "PDF tools", short: "PDF", href: "/pdf" },
  { id: "ai", label: "AI tools", short: "AI", href: "/ai" },
];

export default function Header({ mode, onToggleTheme, onHome }: { mode: Mode; onToggleTheme(): void; onHome(): void }) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <header className="material sticky top-0 z-40">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <Link href="/" onClick={onHome} className="press flex items-center gap-2.5 rounded-lg py-1 pr-1" aria-label="AllConverter home">
          <LogoMark />
          <span className="hidden text-[0.9rem] font-semibold tracking-[-0.01em] text-ink/90 sm:inline">allconverter</span>
        </Link>

        <nav className="mx-auto flex rounded-xl bg-sunken p-1" aria-label="Main">
          {MODES.map((tab) => (
            <Link
              key={tab.id}
              href={tab.href}
              aria-current={mode === tab.id ? "page" : undefined}
              className={`press relative rounded-[9px] px-2.5 py-1.5 text-[0.82rem] sm:px-3.5 font-medium ${mode === tab.id ? "text-ink" : "text-mute hover:text-ink-2"}`}
            >
              {mode === tab.id && (
                <m.span
                  layoutId="mode-pill"
                  className="absolute inset-0 rounded-[9px] bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.08),0_0_0_1px_var(--color-line)]"
                  transition={{ type: "spring", bounce: 0, duration: 0.35 }}
                />
              )}
              <span className="relative sm:hidden">{tab.short}</span>
              <span className="relative hidden sm:inline">{tab.label}</span>
            </Link>
          ))}
        </nav>

        <div className="relative flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            aria-expanded={settingsOpen}
            aria-label="Privacy and processing settings"
            className="press flex h-9 w-9 items-center justify-center rounded-xl text-mute hover:bg-sunken hover:text-ink"
          >
            <SlidersHorizontal className="h-[15px] w-[15px]" />
          </button>
          {/* the icon follows the html class set before paint, so prerendered markup never disagrees with it */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark theme"
            className="press flex h-9 w-9 items-center justify-center rounded-xl text-mute hover:bg-sunken hover:text-ink"
          >
            <Sun className="h-[15px] w-[15px] dark:hidden" />
            <Moon className="hidden h-[15px] w-[15px] dark:block" />
          </button>
          <Settings open={settingsOpen} onClose={() => setSettingsOpen(false)} />
        </div>
      </div>
    </header>
  );
}
