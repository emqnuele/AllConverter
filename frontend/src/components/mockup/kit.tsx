// the studio's own controls: every choice is a picture or an icon, every number a slider you can grab anywhere
import { ChevronDown, type LucideIcon } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const degs = (v: number) => `${Math.round(v)}°`;

export interface TabDef<T extends string> {
  id: T;
  label: string;
  icon: LucideIcon;
  key: string;
}

/** icon tabs across the top of a panel */
export function PanelTabs<T extends string>({ tabs, value, onChange, label }: { tabs: TabDef<T>[]; value: T; onChange(v: T): void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="grid gap-1 border-b border-line p-1.5" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((t) => {
        const on = t.id === value;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            title={`${t.label} (${t.key.toUpperCase()})`}
            className={`press flex flex-col items-center gap-0.5 rounded-lg py-1.5 text-[0.68rem] font-medium transition-colors ${on ? "bg-sunken text-ink" : "text-mute hover:text-ink-2"}`}
          >
            <t.icon className={`h-[17px] w-[17px] ${on ? "text-accent" : ""}`} strokeWidth={on ? 2.1 : 1.8} />
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

/** a titled group inside a panel */
export function Group({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="px-3 pt-3 pb-1">
      {(title || aside) && (
        <div className="mb-1.5 flex min-h-5 items-center gap-2">
          {title && <h3 className="text-[0.76rem] font-semibold text-ink-2">{title}</h3>}
          <div className="ml-auto flex items-center gap-1">{aside}</div>
        </div>
      )}
      {children}
    </section>
  );
}

/** a picture you pick, with its name under it */
export function Tile({
  on,
  onClick,
  label,
  children,
  aspect = "4/3",
  title,
  badge,
  className = "",
}: {
  on?: boolean;
  onClick(): void;
  label?: string;
  children: ReactNode;
  aspect?: string;
  title?: string;
  badge?: ReactNode;
  className?: string;
}) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title ?? label} className={`press group flex min-w-0 flex-col items-stretch gap-1 text-left ${className}`}>
      <span
        className={`relative block w-full overflow-hidden rounded-[10px] bg-sunken transition-shadow ${on ? "ring-2 ring-accent ring-offset-2 ring-offset-surface" : "ring-1 ring-line group-hover:ring-faint"}`}
        style={{ aspectRatio: aspect }}
      >
        {children}
        {badge && <span className="absolute top-1 right-1">{badge}</span>}
      </span>
      {label && <span className={`truncate px-0.5 text-center text-[0.68rem] font-medium ${on ? "text-ink" : "text-mute group-hover:text-ink-2"}`}>{label}</span>}
    </button>
  );
}

export function Grid({ cols = 3, children, className = "" }: { cols?: number; children: ReactNode; className?: string }) {
  return (
    <div className={`grid gap-x-2 gap-y-2.5 ${className}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {children}
    </div>
  );
}

export interface IconOpt<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
}

/** a row of icon buttons, one of which is on; labels under the icons unless `compact` */
export function IconSeg<T extends string>({ value, onChange, options, compact, label }: { value: T; onChange(v: T): void; options: IconOpt<T>[]; compact?: boolean; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-[10px] bg-sunken p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.label}
            title={o.label}
            onClick={() => onChange(o.value)}
            className={`press flex flex-col items-center justify-center gap-0.5 rounded-[7px] text-[0.66rem] font-medium transition-colors ${compact ? "h-7" : "py-1.5"} ${on ? "bg-surface text-ink shadow-[0_1px_2px_rgb(16_24_40/0.12)]" : "text-mute hover:text-ink-2"}`}
          >
            <o.icon className="h-[15px] w-[15px]" strokeWidth={on ? 2.1 : 1.8} />
            {!compact && o.label}
          </button>
        );
      })}
    </div>
  );
}

/** an on/off button with an icon, for things like italic or capitals */
export function IconToggle({ on, onClick, icon: Icon, label }: { on: boolean; onClick(): void; icon: LucideIcon; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`press flex h-8 flex-1 items-center justify-center rounded-lg transition-colors ${on ? "bg-accent-soft text-accent" : "bg-sunken text-mute hover:text-ink"}`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

/**
 * A slider whose whole bar is the handle, with its name inside, as in a photo editor.
 * Double-click puts it back to `reset`.
 */
export function Knob({
  label,
  value,
  onChange,
  min,
  max,
  step = 0.01,
  format,
  reset,
}: {
  label: string;
  value: number;
  onChange(v: number): void;
  min: number;
  max: number;
  step?: number;
  format(v: number): string;
  reset?: number;
}) {
  const span = max - min || 1;
  const at = (Math.min(max, Math.max(min, value)) - min) / span;
  // a slider that runs either side of zero fills out from the middle
  const zero = min < 0 && max > 0 ? -min / span : 0;
  const left = Math.min(zero, at);
  const width = Math.abs(at - zero);
  return (
    <div className="relative my-1 h-8 overflow-hidden rounded-lg bg-sunken" onDoubleClick={() => reset !== undefined && onChange(reset)}>
      <span className="pointer-events-none absolute inset-y-0 bg-accent/15" style={{ left: `${left * 100}%`, width: `${width * 100}%` }} />
      <span className="pointer-events-none absolute inset-y-1.5 w-[3px] -translate-x-1/2 rounded-full bg-accent" style={{ left: `${at * 100}%` }} />
      <span className="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-[0.74rem] font-medium text-ink-2">{label}</span>
      <span className="tabular pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-[0.74rem] text-mute">{format(value)}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
    </div>
  );
}

/** the fine controls, folded away until asked for */
export function Adjust({ children, label = "Adjust", defaultOpen = false }: { children: ReactNode; label?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="px-3 pt-2">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="press flex w-full items-center gap-1.5 py-1 text-[0.76rem] font-semibold text-ink-2 hover:text-ink">
        <ChevronDown className={`h-3.5 w-3.5 text-faint transition-transform ${open ? "" : "-rotate-90"}`} />
        {label}
      </button>
      {open && (
        <div id={id} className="pb-1">
          {children}
        </div>
      )}
    </div>
  );
}

/** a panel that opens next to its button and closes on a click outside or Escape */
export function Popover({
  open,
  onClose,
  children,
  className = "",
  anchor,
  place,
}: {
  open: boolean;
  onClose(): void;
  children: ReactNode;
  className?: string;
  anchor: React.RefObject<HTMLElement | null>;
  /** right: beside the anchor, over the stage; below: under it, right edges aligned; above: over it, left edges aligned */
  place: "right" | "below" | "above";
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<React.CSSProperties | null>(null);

  // it lives in the body, so a scrolling panel never clips it
  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const update = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const side = place === "right" && vw >= 1024 ? "right" : place === "right" ? "below-start" : place;
      if (side === "right") setPos({ left: r.right + 20, top: Math.max(12, Math.min(r.top, vh - 420)), maxHeight: vh - 24 });
      else if (side === "below-start") setPos({ left: Math.max(12, r.left), top: r.bottom + 8, maxHeight: vh - r.bottom - 20 });
      else if (side === "below") setPos({ right: Math.max(12, vw - r.right), top: r.bottom + 8, maxHeight: vh - r.bottom - 20 });
      else setPos({ left: Math.max(12, r.left), bottom: vh - r.top + 12, maxHeight: r.top - 24 });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, place, anchor]);

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key, true);
    };
  }, [open, onClose, anchor]);
  if (!open || !pos) return null;
  return createPortal(
    <div ref={ref} role="dialog" style={pos} className={`fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_18px_50px_-12px_rgb(0_0_0/0.45)] ${className}`}>
      {children}
    </div>,
    document.body,
  );
}

/** a square you drag a dot across, for two angles at once */
export function Pad({
  x,
  y,
  onChange,
  label,
  hint,
  onReset,
}: {
  /** -1..1 each */
  x: number;
  y: number;
  onChange(x: number, y: number, done: boolean): void;
  label: string;
  hint?: string;
  onReset?(): void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const grab = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    const at = (ev: { clientX: number; clientY: number }, done: boolean) => {
      const r = el.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((ev.clientX - r.left) / r.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((ev.clientY - r.top) / r.height) * 2 - 1));
      onChange(nx, ny, done);
    };
    at(e, false);
    const move = (ev: PointerEvent) => at(ev, false);
    const up = (ev: PointerEvent) => {
      at(ev, true);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
  };
  const key = (e: React.KeyboardEvent) => {
    const s = e.shiftKey ? 0.1 : 0.02;
    const d: Record<string, [number, number]> = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] };
    const v = d[e.key];
    if (!v) return;
    e.preventDefault();
    onChange(Math.max(-1, Math.min(1, x + v[0])), Math.max(-1, Math.min(1, y + v[1])), true);
  };
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuetext={hint}
      onPointerDown={grab}
      onKeyDown={key}
      onDoubleClick={onReset}
      className="studio-stage relative aspect-[16/10] w-full cursor-crosshair touch-none overflow-hidden rounded-xl ring-1 ring-line select-none"
    >
      <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-line" />
      <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-line" />
      <span
        className="pointer-events-none absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-accent shadow-[0_2px_8px_rgb(0_0_0/0.35)]"
        style={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%` }}
      />
      {hint && <span className="tabular pointer-events-none absolute bottom-1.5 left-2 text-[0.66rem] font-medium text-faint">{hint}</span>}
    </div>
  );
}
