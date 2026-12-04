import { ChevronDown, Cloud } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HINT, LABEL } from "@/engine/formats";
import { useAnchoredPosition } from "@/lib/useAnchoredPosition";

interface Props {
  value: string | null;
  local: string[];
  server: string[];
  serverAvailable: boolean;
  onChange(target: string): void;
  disabled?: boolean;
  /** accessible name of the row this menu belongs to */
  label?: string;
}

const MENU_W = 256;
const MENU_H = 320;

export default function FormatMenu({ value, local, server, serverAvailable, onChange, disabled, label }: Props) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const pos = useAnchoredPosition(trigger, open, MENU_W, MENU_H);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null) => t instanceof Node && (menu.current?.contains(t) || trigger.current?.contains(t));
    const onDown = (e: PointerEvent) => !inside(e.target) && close(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(true);
    // like native menus: scrolling the page behind dismisses rather than leaving the panel detached
    const onScroll = (e: Event) => !inside(e.target) && close(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !pos) return;
    const selected = menu.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? menu.current?.querySelector<HTMLElement>("[role=option]:not(:disabled)");
    selected?.focus({ preventScroll: true });
    selected?.scrollIntoView({ block: "nearest" });
  }, [open, pos !== null]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    const options = [...(menu.current?.querySelectorAll<HTMLElement>("[role=option]:not(:disabled)") ?? [])];
    const i = options.indexOf(document.activeElement as HTMLElement);
    const go = (j: number) => {
      e.preventDefault();
      options[(j + options.length) % options.length]?.focus();
    };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(options.length - 1);
    else if (e.key === "Tab") close(false);
  };

  const pick = (t: string) => {
    onChange(t);
    close(true);
  };

  const option = (t: string, remote: boolean) => (
    <button
      key={t}
      type="button"
      role="option"
      aria-selected={t === value}
      disabled={remote && !serverAvailable}
      onClick={() => pick(t)}
      className={`press flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left outline-none focus-visible:bg-sunken disabled:opacity-40 ${
        t === value ? "bg-accent-soft! text-accent" : "hover:bg-sunken"
      }`}
    >
      <span className="w-12 text-[0.8rem] font-semibold">.{t}</span>
      <span className="flex-1 truncate text-[0.78rem] text-mute">{HINT[t] ?? LABEL[t] ?? ""}</span>
      {remote && <Cloud className="h-3.5 w-3.5 shrink-0 text-faint" aria-label="Runs on the server" />}
    </button>
  );

  return (
    <>
      <button
        ref={trigger}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label ? `Output format for ${label}: ${value ?? "none"}` : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`press flex h-8 w-[5.25rem] items-center justify-between gap-1 rounded-lg border bg-surface pr-1.5 pl-2.5 text-[0.8rem] font-semibold text-ink disabled:opacity-50 ${
          open ? "border-accent" : "border-line hover:border-faint"
        }`}
      >
        {value ? `.${value}` : "Pick"}
        <ChevronDown className={`h-3.5 w-3.5 text-mute transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {createPortal(
        <AnimatePresence>
          {open && pos && (
            <motion.div
              ref={menu}
              id={id}
              role="listbox"
              aria-label="Output format"
              onKeyDown={onMenuKey}
              initial={{ opacity: 0, scale: 0.96, y: pos.placement === "below" ? -4 : 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: pos.placement === "below" ? -4 : 4 }}
              transition={{ type: "spring", bounce: 0, duration: 0.25 }}
              style={{
                top: pos.top,
                bottom: pos.bottom,
                left: pos.left,
                width: MENU_W,
                maxHeight: pos.maxHeight,
                transformOrigin: pos.placement === "below" ? "top right" : "bottom right",
              }}
              className="popover fixed z-50 overflow-y-auto overscroll-contain rounded-xl p-1.5"
            >
              {local.length > 0 && <p className="px-2.5 pt-1 pb-1.5 text-[0.72rem] font-medium text-faint">On this device</p>}
              {local.map((t) => option(t, false))}
              {server.length > 0 && (
                <p className="px-2.5 pt-2.5 pb-1.5 text-[0.72rem] font-medium text-faint">{serverAvailable ? "On the server" : "Needs the server (turned off)"}</p>
              )}
              {server.map((t) => option(t, true))}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
