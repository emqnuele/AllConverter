import type { ReactNode } from "react";
import Segmented from "../../ui/Segmented";
import Toggle from "../../ui/Toggle";
import { useStudio } from "../studio";

export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-[0.82rem] font-medium text-ink-2">{label}</p>
        {hint && <p className="text-[0.72rem] leading-snug text-faint">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function Stack({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5 py-2">
      <div>
        <p className="text-[0.82rem] font-medium text-ink-2">{label}</p>
        {hint && <p className="text-[0.72rem] leading-snug text-faint">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <Row label={label} hint={hint}>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </Row>
  );
}

export const inputClass = "h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.82rem] text-ink transition-colors placeholder:text-faint hover:border-faint focus:border-accent";

export function NumberField({ value, onChange, min, max, step = 1, suffix, label }: { value: number; onChange(v: number): void; min?: number; max?: number; step?: number; suffix?: string; label: string }) {
  return (
    <span className="relative inline-flex">
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const v = Number(e.target.value);
          if (e.target.value !== "" && Number.isFinite(v)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v)));
        }}
        className={`tabular h-8 w-[5.5rem] rounded-lg border border-line bg-surface pl-2.5 text-[0.82rem] text-ink hover:border-faint focus:border-accent ${suffix ? "pr-9" : "pr-2"}`}
      />
      {suffix && <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[0.74rem] text-faint">{suffix}</span>}
    </span>
  );
}

export function Slider({ value, onChange, min, max, step = 1, label, format }: { value: number; onChange(v: number): void; min: number; max: number; step?: number; label: string; format(v: number): string }) {
  return (
    <div className="flex items-center gap-3">
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="min-w-0 flex-1 accent-[var(--color-accent)]" />
      <span className="tabular w-12 shrink-0 text-right text-[0.78rem] text-mute">{format(value)}</span>
    </div>
  );
}

const SWATCHES = ["#111827", "#6b7280", "#dc2626", "#2563eb", "#16a34a", "#ffffff"];

export function ColorField({ value, onChange, label }: { value: string; onChange(v: string): void; label: string }) {
  return (
    <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value.toLowerCase() === c}
          aria-label={c}
          onClick={() => onChange(c)}
          className={`press h-6 w-6 rounded-full ring-1 ring-black/10 ring-inset ${value.toLowerCase() === c ? "outline-2 outline-offset-2 outline-accent" : ""}`}
          style={{ background: c }}
        />
      ))}
      <label className="press relative h-6 w-6 cursor-pointer overflow-hidden rounded-full bg-[conic-gradient(red,yellow,lime,cyan,blue,magenta,red)] ring-1 ring-black/10 ring-inset" title="Other colour">
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`${label}, other colour`} />
      </label>
    </div>
  );
}

const ANCHORS = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"] as const;
const ANCHOR_NAME: Record<string, string> = { t: "top", m: "middle", b: "bottom", l: "left", c: "centre", r: "right" };

/** A page-shaped grid of the places a stamp can go. */
export function PositionPicker<T extends string>({ value, onChange, allowed }: { value: T; onChange(v: T): void; allowed: readonly T[] }) {
  return (
    <div role="radiogroup" aria-label="Position" className="grid aspect-[3/4] w-[4.5rem] grid-cols-3 grid-rows-3 gap-0.5 rounded-md bg-sunken p-1 ring-1 ring-line">
      {ANCHORS.map((a) => {
        const ok = (allowed as readonly string[]).includes(a);
        const on = value === a;
        return (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={!ok}
            aria-label={a === "mc" ? "centre" : `${ANCHOR_NAME[a[0]!]} ${ANCHOR_NAME[a[1]!]}`}
            onClick={() => onChange(a as T)}
            className={`press flex items-center justify-center rounded-[3px] ${ok ? "hover:bg-surface" : "invisible"}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full transition-colors ${on ? "scale-150 bg-accent" : "bg-faint"}`} />
          </button>
        );
      })}
    </div>
  );
}

export type ScopeValue = "all" | "selected";

/** Every page, or only the ones picked in the grid. */
export function Scope({ value, onChange }: { value: ScopeValue; onChange(v: ScopeValue): void }) {
  const { selected } = useStudio();
  const n = selected.size;
  return (
    <Row label="Pages">
      <Segmented
        value={n ? value : "all"}
        onChange={(v) => onChange(v as ScopeValue)}
        options={[
          { value: "all", label: "All" },
          ...(n ? [{ value: "selected", label: `Selected (${n})` }] : []),
        ]}
      />
    </Row>
  );
}

/** The page positions a scoped tool should touch, or undefined for all of them. */
export function useScopePages(scope: ScopeValue): number[] | undefined {
  const { selected, selectedIndexes } = useStudio();
  return scope === "selected" && selected.size ? selectedIndexes() : undefined;
}

export function Apply({ children, onClick, disabled }: { children: ReactNode; onClick(): void; disabled?: boolean }) {
  const { busy, ws } = useStudio();
  return (
    <button
      type="button"
      onClick={onClick}
      // a file still being read has no pages yet, and a job would run on an empty document
      disabled={disabled || busy || !ws.pages.length}
      className="press mt-3 h-11 w-full rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
    >
      {children}
    </button>
  );
}

export function Note({ children, tone = "mute" }: { children: ReactNode; tone?: "mute" | "bad" }) {
  return <p className={`py-1.5 text-[0.76rem] leading-relaxed ${tone === "bad" ? "text-bad" : "text-mute"}`}>{children}</p>;
}

export function Choice<T extends string>({ value, onChange, options, label }: { value: T; onChange(v: NoInfer<T>): void; options: { value: NoInfer<T>; label: string }[]; label: string }) {
  return (
    <div aria-label={label}>
      <Segmented value={value} onChange={(v) => onChange(v as T)} options={options} />
    </div>
  );
}
