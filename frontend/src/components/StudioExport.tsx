import { AnimatePresence, m } from "motion/react";
import { Check, Download, LoaderCircle, type LucideIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { SPRING } from "./mockup/motion";

export { Popover } from "./mockup/kit";

/** The accent button top right of every editor: it opens what the work can be saved as, and shows a running save. */
export function ExportButton({ ref, open, onClick, progress, done }: { ref: Ref<HTMLButtonElement>; open: boolean; onClick(): void; progress: number | null; done: boolean }) {
  const busy = progress !== null;
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      aria-expanded={open}
      aria-haspopup="dialog"
      title="Save what you made as a file"
      className="press relative flex h-9 shrink-0 items-center gap-2 overflow-hidden rounded-[12px] bg-accent px-3 text-[0.84rem] font-semibold text-accent-ink shadow-[0_6px_18px_-8px_var(--color-accent)] transition-opacity hover:opacity-90 sm:px-4"
    >
      {busy && <m.span className="absolute inset-y-0 left-0 bg-white/25" animate={{ width: `${progress * 100}%` }} transition={SPRING} />}
      <AnimatePresence mode="popLayout" initial={false}>
        <m.span key={busy ? "busy" : done ? "done" : "dl"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={SPRING} className="relative flex">
          {busy ? <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" strokeWidth={2.4} /> : done ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Download className="h-4 w-4" />}
        </m.span>
      </AnimatePresence>
      <span className="tabular relative">{busy ? `${Math.round(progress * 100)}%` : "Export"}</span>
    </button>
  );
}

export function ExportHeading({ children, first = false }: { children: ReactNode; first?: boolean }) {
  return <p className={`${first ? "" : "pt-3.5"} pb-2 text-[0.76rem] font-semibold text-ink`}>{children}</p>;
}

export interface Choice<T extends string> {
  id: T;
  label: string;
  sub?: string;
  icon?: LucideIcon;
}

/** Formats as tiles, so every choice is visible at once instead of hidden in a list. */
export function ChoiceTiles<T extends string>({ options, value, onChange, layoutId, cols = 3, small = false }: { options: Choice<T>[]; value: T; onChange(v: T): void; layoutId: string; cols?: 3 | 4; small?: boolean }) {
  return (
    <div className={`grid gap-1.5 ${cols === 4 ? "grid-cols-4" : "grid-cols-3"}`}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            type="button"
            onClick={() => onChange(o.id)}
            aria-pressed={on}
            className={`press relative flex flex-col items-center justify-center gap-0.5 rounded-[11px] font-semibold transition-colors ${small ? "h-9 text-[0.7rem]" : "h-12 text-[0.74rem]"} ${on ? "text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}
          >
            {on && <m.span layoutId={layoutId} transition={SPRING} className="absolute inset-0 rounded-[11px] bg-accent-soft ring-1 ring-accent" />}
            {o.icon && <o.icon className="relative h-3.5 w-3.5" strokeWidth={1.9} />}
            <span className="relative">{o.label}</span>
            {o.sub && <span className="relative text-[0.6rem] font-medium opacity-70">{o.sub}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** The main save button of the export panel, with a quieter one beside it. */
export function ExportPrimary({ label, onClick, disabled, busy = false, children }: { label: string; onClick(): void; disabled?: boolean; busy?: boolean; children?: ReactNode }) {
  return (
    <div className="mt-3 flex gap-2">
      <button type="button" disabled={disabled} onClick={onClick} className="press flex h-10 flex-1 items-center justify-center gap-2 rounded-[12px] bg-accent text-[0.86rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40">
        {busy ? <LoaderCircle className="h-4 w-4 motion-safe:animate-spin" /> : <Download className="h-4 w-4" />}
        {busy ? "Saving…" : label}
      </button>
      {children}
    </div>
  );
}

export function ExportProgress({ label, progress }: { label: string; progress: number }) {
  return (
    <div className="relative mt-2 h-9 overflow-hidden rounded-[11px] bg-sunken" role="status">
      <m.div className="absolute inset-y-0 left-0 bg-accent/20" animate={{ width: `${progress * 100}%` }} transition={SPRING} />
      <p className="tabular relative flex h-full items-center justify-center text-[0.8rem] font-medium text-ink-2">
        {label} {Math.round(progress * 100)}%
      </p>
    </div>
  );
}

export function ExportError({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 rounded-[11px] bg-bad-soft px-3 py-2 text-[0.76rem] text-bad" role="alert">
      {children}
    </p>
  );
}

/** What the last save made, with a way to download it again and send it on. */
export function ExportDone({ children, onAgain, extra }: { children: ReactNode; onAgain(): void; extra?: ReactNode }) {
  return (
    <m.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={SPRING} className="overflow-hidden" role="status">
      <div className="tabular flex items-center gap-1.5 pt-2 text-[0.74rem] text-ink-2">
        <Check className="h-3.5 w-3.5 shrink-0 text-ok" strokeWidth={3} />
        <span className="min-w-0 flex-1 truncate">{children}</span>
        <button type="button" onClick={onAgain} className="press shrink-0 font-medium text-accent hover:underline">
          Again
        </button>
        {extra}
      </div>
    </m.div>
  );
}
