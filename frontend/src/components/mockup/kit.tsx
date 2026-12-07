// the studio's own controls: every choice is a picture or an icon, every number a bar you can grab anywhere
import { AnimatePresence, m } from "motion/react";
import { ChevronDown, type LucideIcon } from "lucide-react";
import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SPRING } from "./motion";

export const pct = (v: number) => `${Math.round(v * 100)}%`;
export const degs = (v: number) => `${Math.round(v)}°`;

export interface ToolDef<T extends string> {
  id: T;
  label: string;
  /** what the tool is for, under its title in the inspector */
  blurb: string;
  icon: LucideIcon;
  key: string;
}

/**
 * The column of tools beside the stage, in groups that follow how a mockup is made.
 * A soft highlight glides to the tool that is open.
 */
export function Rail<T extends string>({ groups, value, onChange }: { groups: { label: string; tools: ToolDef<T>[] }[]; value: T; onChange(v: T): void }) {
  const nav = useRef<HTMLElement>(null);
  // on a phone the row may still be wider than the screen; a fade on the cut side says there is more
  const [cut, setCut] = useState({ start: false, end: false });
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const measure = () => setCut({ start: el.scrollLeft > 2, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener("scroll", measure, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, []);
  // the selected tool stays in view when a shortcut or another panel picks it
  useEffect(() => {
    const btn = nav.current?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (btn && nav.current && nav.current.scrollWidth > nav.current.clientWidth) btn.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [value]);
  const fade = cut.start || cut.end ? `linear-gradient(to right, ${cut.start ? "transparent, black 2.5rem" : "black"}, ${cut.end ? "black calc(100% - 2.5rem), transparent" : "black"})` : undefined;

  return (
    <nav
      ref={nav}
      aria-label="Tools"
      style={{ maskImage: fade, WebkitMaskImage: fade }}
      className="scrollbar-none flex gap-0.5 overflow-x-auto p-2 sm:gap-1 lg:flex-col lg:gap-0 lg:overflow-x-visible lg:overflow-y-auto lg:px-2 lg:py-3"
    >
      {groups.map((g, gi) => (
        <div
          key={g.label}
          role="group"
          aria-label={g.label}
          style={{ "--tools": g.tools.length } as CSSProperties}
          // below the desktop layout the groups share the row by how many tools they hold, so every tool fits on most phones
          className={`flex shrink-0 grow-(--tools) gap-0.5 sm:gap-1 lg:grow-0 lg:flex-col ${gi ? "border-l border-line pl-0.5 sm:pl-1 lg:mt-2 lg:border-t lg:border-l-0 lg:pt-2 lg:pl-0" : ""}`}
        >
          {g.tools.map((t) => {
            const on = t.id === value;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onChange(t.id)}
                aria-pressed={on}
                title={`${t.label} (${t.key.toUpperCase()})`}
                className={`group flex min-w-[2.55rem] flex-1 shrink-0 flex-col items-center gap-1 py-1.5 text-[0.62rem] font-medium sm:min-w-[2.9rem] sm:text-[0.66rem] lg:w-[3.9rem] lg:flex-none transition-colors duration-150 ${on ? "text-ink" : "text-mute hover:text-ink"}`}
              >
                {/* one indicator glides between tools; nothing else moves */}
                <span className={`relative flex h-9 w-9 items-center justify-center rounded-[11px] transition-colors duration-150 ${on ? "text-accent" : ""}`}>
                  {on && <m.span layoutId="mockup-rail" className="absolute inset-0 rounded-[11px] bg-accent-soft" transition={SPRING} />}
                  <t.icon className="relative h-[18px] w-[18px]" strokeWidth={1.8} />
                </span>
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

/** a titled group inside the inspector */
export function Group({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="px-4 pt-4 pb-1">
      {(title || aside) && (
        <div className="mb-2 flex min-h-6 items-center gap-2">
          {title && <h3 className="text-[0.78rem] font-semibold tracking-[-0.005em] text-ink">{title}</h3>}
          <div className="ml-auto flex items-center gap-1">{aside}</div>
        </div>
      )}
      {children}
    </section>
  );
}

const GridId = createContext<string | null>(null);

export function Grid({ cols = 3, children, className = "" }: { cols?: number; children: ReactNode; className?: string }) {
  const id = useId();
  return (
    <GridId.Provider value={id}>
      <div className={`grid gap-x-2 gap-y-2.5 ${className}`} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {children}
      </div>
    </GridId.Provider>
  );
}

/** a picture you pick, with its name under it; the ring that marks the pick glides between tiles */
export function Tile({
  on,
  onClick,
  label,
  children,
  aspect = "4/3",
  title,
  className = "",
}: {
  on?: boolean;
  onClick(): void;
  label?: string;
  children: ReactNode;
  aspect?: string;
  title?: string;
  className?: string;
}) {
  const gid = useContext(GridId);
  return (
    <button type="button" onClick={onClick} aria-pressed={on} title={title ?? label} className={`press group flex min-w-0 flex-col items-stretch gap-1.5 text-left ${className}`}>
      <span className="relative block w-full" style={{ aspectRatio: aspect }}>
        <span className="absolute inset-0 overflow-hidden rounded-[12px] bg-sunken ring-1 ring-line transition-[box-shadow] duration-150 group-hover:ring-faint/70">
          {children}
        </span>
        {on &&
          (gid ? (
            <m.span layoutId={`${gid}-ring`} transition={SPRING} className="pointer-events-none absolute -inset-[3px] rounded-[15px] ring-2 ring-accent" />
          ) : (
            <span className="pointer-events-none absolute -inset-[3px] rounded-[15px] ring-2 ring-accent" />
          ))}
      </span>
      {label && <span className={`truncate px-0.5 text-center text-[0.68rem] font-medium transition-colors ${on ? "text-ink" : "text-mute group-hover:text-ink-2"}`}>{label}</span>}
    </button>
  );
}

export interface IconOpt<T extends string> {
  value: T;
  label: string;
  icon: LucideIcon;
}

/** a row of icon buttons, one of which is on; a pill slides under the one picked */
export function IconSeg<T extends string>({ value, onChange, options, compact, label }: { value: T; onChange(v: T): void; options: IconOpt<T>[]; compact?: boolean; label: string }) {
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-1 rounded-[12px] bg-sunken p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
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
            className={`press relative flex flex-col items-center justify-center gap-0.5 rounded-[9px] text-[0.64rem] font-medium transition-colors ${compact ? "h-7" : "py-1.5"} ${on ? "text-ink" : "text-mute hover:text-ink"}`}
          >
            {on && <m.span layoutId={`${id}-pill`} transition={SPRING} className="absolute inset-0 rounded-[9px] bg-surface shadow-[0_1px_3px_rgb(16_24_40/0.16)]" />}
            <o.icon className="relative h-[15px] w-[15px]" strokeWidth={1.8} />
            {!compact && <span className="relative">{o.label}</span>}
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
      className={`press flex h-8 flex-1 items-center justify-center rounded-[10px] transition-colors duration-200 ${on ? "bg-accent-soft text-accent" : "bg-sunken text-mute hover:text-ink"}`}
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

/**
 * A slider whose whole bar is the handle, with its name inside.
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
  const changed = reset !== undefined && Math.abs(value - reset) > step / 2;
  return (
    <div className="group/k relative my-1.5 h-9 overflow-hidden rounded-[11px] bg-sunken ring-1 ring-transparent transition-shadow hover:ring-line focus-within:ring-accent/60" onDoubleClick={() => reset !== undefined && onChange(reset)}>
      <span className="pointer-events-none absolute inset-y-0 bg-accent/14 transition-colors group-hover/k:bg-accent/20" style={{ left: `${left * 100}%`, width: `${width * 100}%` }} />
      <span className="pointer-events-none absolute inset-y-2 w-[3px] -translate-x-1/2 rounded-full bg-accent transition-[height,top] group-active/k:inset-y-1.5" style={{ left: `${at * 100}%` }} />
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center gap-1.5 text-[0.75rem] font-medium text-ink-2">
        {label}
        {changed && <span className="h-1 w-1 rounded-full bg-accent" title="Changed. Double-click to reset" />}
      </span>
      <span className="tabular pointer-events-none absolute inset-y-0 right-3 flex items-center text-[0.75rem] text-mute">{format(value)}</span>
      <input type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0" />
    </div>
  );
}

/** the fine controls, folded away until asked for; it opens by height */
export function Adjust({ children, label = "Adjust", defaultOpen = false }: { children: ReactNode; label?: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <div className="px-4 pt-3">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)} className="press flex w-full items-center gap-1.5 rounded-lg py-1 text-[0.76rem] font-semibold text-ink-2 hover:text-ink">
        <m.span animate={{ rotate: open ? 0 : -90 }} transition={SPRING} className="flex">
          <ChevronDown className="h-3.5 w-3.5 text-faint" />
        </m.span>
        {label}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <m.div id={id} key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="overflow-hidden">
            <div className="pb-1">{children}</div>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

type Place = "left" | "below" | "above";

/** a panel that grows out of its button and closes on a click outside or Escape; it lives in the body, so no scrolling panel clips it */
export function Popover({ open, onClose, children, className = "", anchor, place }: { open: boolean; onClose(): void; children: ReactNode; className?: string; anchor: React.RefObject<HTMLElement | null>; place: Place }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ style: React.CSSProperties; origin: string; from: { x: number; y: number } } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const r = anchor.current?.getBoundingClientRect();
      if (!r) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const side = place === "left" && vw < 1024 ? "below-start" : place;
      if (side === "left") {
        const top = Math.max(12, Math.min(r.top, vh - 460));
        // it opens level with its button, so only the room below that edge is free; the list scrolls inside it
        setPos({ style: { right: vw - r.left + 16, top, maxHeight: vh - top - 12 }, origin: "right top", from: { x: 10, y: 0 } });
      }
      else if (side === "below-start") setPos({ style: { left: Math.max(12, r.left), top: r.bottom + 8, maxHeight: vh - r.bottom - 20 }, origin: "left top", from: { x: 0, y: -6 } });
      else if (side === "below") setPos({ style: { right: Math.max(12, vw - r.right), top: r.bottom + 8, maxHeight: vh - r.bottom - 20 }, origin: "right top", from: { x: 0, y: -6 } });
      else setPos({ style: { left: Math.max(12, Math.min(r.left, vw - 400)), bottom: vh - r.top + 10, maxHeight: r.top - 24 }, origin: "left bottom", from: { x: 0, y: 6 } });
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

  if (typeof document === "undefined") return null;
  return createPortal(
    <AnimatePresence>
      {open && pos && (
        <m.div
          ref={ref}
          role="dialog"
          style={{ ...pos.style, transformOrigin: pos.origin }}
          initial={{ opacity: 0, scale: 0.96, ...pos.from }}
          animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
          exit={{ opacity: 0, scale: 0.97, transition: { duration: 0.14 } }}
          transition={SPRING}
          className={`popover fixed z-50 flex flex-col overflow-hidden rounded-[18px] ${className}`}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** a square you drag a dot across, for two angles at once; the dot springs when something else moves it */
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
  const [held, setHeld] = useState(false);
  const grab = (e: React.PointerEvent) => {
    const el = ref.current;
    if (!el) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    setHeld(true);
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
      setHeld(false);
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
      className={`studio-stage relative aspect-[16/10] w-full touch-none overflow-hidden rounded-[14px] ring-1 ring-line select-none ${held ? "cursor-grabbing" : "cursor-grab"}`}
    >
      {/* rings like a lens, so the middle reads as facing straight on */}
      <span className="pointer-events-none absolute top-1/2 left-1/2 aspect-square h-[70%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line" />
      <span className="pointer-events-none absolute top-1/2 left-1/2 aspect-square h-[36%] -translate-x-1/2 -translate-y-1/2 rounded-full border border-line" />
      <span className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-line" />
      <span className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-line" />
      <m.span
        className="pointer-events-none absolute -mt-2.5 -ml-2.5 h-5 w-5 rounded-full border-2 border-white bg-accent shadow-[0_2px_10px_rgb(0_0_0/0.35)]"
        animate={{ left: `${(x + 1) * 50}%`, top: `${(y + 1) * 50}%`, scale: held ? 1.2 : 1 }}
        transition={held ? { duration: 0, scale: SPRING } : SPRING}
        initial={false}
      />
      {hint && <span className="tabular pointer-events-none absolute bottom-1.5 left-2.5 text-[0.66rem] font-medium text-faint">{hint}</span>}
    </div>
  );
}
