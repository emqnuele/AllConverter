import { RotateCw, Trash2 } from "lucide-react";
import { animate, m, useMotionValue } from "motion/react";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PageItem } from "./usePdfSources";

interface Props {
  pages: PageItem[];
  onChange(pages: PageItem[], record?: boolean): void;
  /** called once when a drag starts, so the whole drag undoes in one step */
  onGesture(): void;
  selected: Set<string>;
  onToggle(key: string, range: boolean): void;
  thumbnail(src: string, page: number, width: number): Promise<string | null>;
  sourceIndex: Map<string, number>;
}

const THUMB_W = 220;
const DRAG_THRESHOLD = 6;

const Thumb = memo(function Thumb({ item, thumbnail }: { item: PageItem; thumbnail: Props["thumbnail"] }) {
  const [url, setUrl] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    // pages render only once they scroll near the viewport; large documents stay cheap
    const io = new IntersectionObserver(
      async ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        const made = await thumbnail(item.src, item.page, THUMB_W * Math.min(2, devicePixelRatio));
        if (!cancelled) setUrl(made);
      },
      { rootMargin: "400px" },
    );
    if (ref.current) io.observe(ref.current);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [item.src, item.page, thumbnail]);
  return (
    <div ref={ref} className="flex aspect-[3/4] items-center justify-center overflow-hidden rounded-lg bg-sunken p-2 ring-1 ring-line">
      {url ? (
        <m.img
          src={url}
          alt=""
          draggable={false}
          // a sideways page must shrink to fit the portrait slot instead of being clipped
          animate={{ rotate: item.rotate, scale: item.rotate % 180 ? 0.74 : 1 }}
          transition={{ type: "spring", bounce: 0, duration: 0.4 }}
          className="max-h-full max-w-full rounded-[3px] bg-white object-contain shadow-[0_1px_3px_rgb(16_24_40/0.2)] ring-1 ring-black/5"
        />
      ) : (
        <div className="aspect-[1/1.414] h-full max-w-full animate-pulse rounded-[3px] bg-line/60" />
      )}
    </div>
  );
});

interface Actions {
  register(key: string, el: HTMLElement | null): void;
  down(e: React.PointerEvent, key: string): void;
  click(key: string, shift: boolean): void;
  toggle(key: string, shift: boolean): void;
  move(key: string, delta: number): void;
  rotate(key: string): void;
  remove(key: string): void;
}

interface CardProps {
  item: PageItem;
  n: number;
  badge: number | null;
  selected: boolean;
  hidden: boolean;
  thumbnail: Props["thumbnail"];
  actions: Actions;
}

const Card = memo(function Card({ item: p, n, badge, selected, hidden, thumbnail, actions }: CardProps) {
  return (
    <m.li
      layout
      transition={{ type: "spring", bounce: 0, duration: 0.35 }}
      ref={(el) => actions.register(p.key, el)}
      onPointerDown={(e) => actions.down(e, p.key)}
      onClick={(e) => actions.click(p.key, e.shiftKey)}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          actions.toggle(p.key, e.shiftKey);
        } else if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
          e.preventDefault();
          actions.move(p.key, e.key === "ArrowLeft" ? -1 : 1);
        } else if (e.key === "Delete" || e.key === "Backspace") {
          actions.remove(p.key);
        }
      }}
      tabIndex={0}
      aria-selected={selected}
      aria-label={`Page ${n}${badge ? ` from file ${badge}` : ""}. Alt and arrow keys move it.`}
      className={`group relative touch-none rounded-xl p-1.5 transition-colors duration-150 ${hidden ? "opacity-0" : ""} ${selected ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-sunken"}`}
    >
      <Thumb item={p} thumbnail={thumbnail} />
      <div className="mt-1.5 flex items-center justify-between px-0.5">
        <span className="tabular text-[0.74rem] font-medium text-mute">
          {n}
          {badge && <span className="ml-1.5 rounded bg-accent-soft px-1 text-[0.66rem] font-semibold text-accent">{badge}</span>}
        </span>
        <span className="flex gap-0.5 sm:opacity-0 sm:transition-opacity sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <button type="button" onClick={(e) => (e.stopPropagation(), actions.rotate(p.key))} aria-label={`Rotate page ${n}`} className="press rounded-md p-1 text-mute hover:bg-surface hover:text-ink">
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={(e) => (e.stopPropagation(), actions.remove(p.key))} aria-label={`Remove page ${n}`} className="press rounded-md p-1 text-mute hover:bg-surface hover:text-bad">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
    </m.li>
  );
});

interface DragState {
  key: string;
  pointerId: number;
  grabX: number;
  grabY: number;
  width: number;
  height: number;
}

function PageGrid({ pages, onChange, onGesture, selected, onToggle, thumbnail, sourceIndex }: Props) {
  const cards = useRef(new Map<string, HTMLElement>());
  const [drag, setDrag] = useState<DragState | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const pressed = useRef<{ key: string; x: number; y: number; pointerId: number; el: HTMLElement } | null>(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  const rotate = (key: string) => onChange(pages.map((p) => (p.key === key ? { ...p, rotate: (p.rotate + 90) % 360 } : p)));
  const remove = (key: string) => onChange(pages.filter((p) => p.key !== key));
  const move = (key: string, delta: number) => {
    const i = pages.findIndex((p) => p.key === key);
    const j = Math.max(0, Math.min(pages.length - 1, i + delta));
    if (i === j) return;
    const next = [...pages];
    next.splice(j, 0, next.splice(i, 1)[0]!);
    onChange(next);
  };

  const onPointerDown = (e: React.PointerEvent, key: string) => {
    if ((e.target as HTMLElement).closest("button") || e.button !== 0) return;
    pressed.current = { key, x: e.clientX, y: e.clientY, pointerId: e.pointerId, el: e.currentTarget as HTMLElement };
  };

  const onMove = useCallback(
    (e: PointerEvent) => {
      const p = pressed.current;
      if (!p || e.pointerId !== p.pointerId) return;
      if (!drag) {
        if (Math.hypot(e.clientX - p.x, e.clientY - p.y) < DRAG_THRESHOLD) return;
        const rect = p.el.getBoundingClientRect();
        onGesture();
        // the card stays where it was grabbed instead of snapping its centre to the pointer
        setDrag({ key: p.key, pointerId: p.pointerId, grabX: p.x - rect.left, grabY: p.y - rect.top, width: rect.width, height: rect.height });
        x.set(rect.left);
        y.set(rect.top);
        return;
      }
      x.set(e.clientX - drag.grabX);
      y.set(e.clientY - drag.grabY);
      for (const [key, el] of cards.current) {
        if (key === drag.key) continue;
        const r = el.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          const list = pagesRef.current;
          const from = list.findIndex((pg) => pg.key === drag.key);
          const to = list.findIndex((pg) => pg.key === key);
          if (from !== -1 && to !== -1 && from !== to) {
            const next = [...list];
            next.splice(to, 0, next.splice(from, 1)[0]!);
            onChange(next, false);
          }
          break;
        }
      }
    },
    [drag, onChange, onGesture, x, y],
  );

  const onUp = useCallback(
    (e: PointerEvent) => {
      const p = pressed.current;
      if (!p || e.pointerId !== p.pointerId) return;
      pressed.current = null;
      if (!drag) return;
      const slot = cards.current.get(drag.key)?.getBoundingClientRect();
      const finish = () => setDrag(null);
      if (!slot) return finish();
      // settle into the slot from wherever the finger let go
      void Promise.all([
        animate(x, slot.left, { type: "spring", bounce: 0.15, duration: 0.35 }),
        animate(y, slot.top, { type: "spring", bounce: 0.15, duration: 0.35 }),
      ]).then(finish);
    },
    [drag, x, y],
  );

  useEffect(() => {
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [onMove, onUp]);

  const live = useRef({ drag, onToggle, rotate, remove, move, onPointerDown });
  live.current = { drag, onToggle, rotate, remove, move, onPointerDown };
  // one object for the life of the grid, so a card rerenders only when its own page changes
  const actions = useMemo<Actions>(
    () => ({
      register: (key, el) => (el ? cards.current.set(key, el) : cards.current.delete(key)),
      down: (e, key) => live.current.onPointerDown(e, key),
      click: (key, shift) => !live.current.drag && live.current.onToggle(key, shift),
      toggle: (key, shift) => live.current.onToggle(key, shift),
      move: (key, d) => live.current.move(key, d),
      rotate: (key) => live.current.rotate(key),
      remove: (key) => live.current.remove(key),
    }),
    [],
  );

  const dragged = drag ? pages.find((p) => p.key === drag.key) : null;
  const multiSource = sourceIndex.size > 1;

  return (
    <>
      <ul className={`grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5 ${drag ? "cursor-grabbing select-none" : ""}`} aria-label="Pages, in output order">
        {pages.map((p, i) => (
          <Card
            key={p.key}
            item={p}
            n={i + 1}
            badge={multiSource && sourceIndex.has(p.src) ? sourceIndex.get(p.src)! + 1 : null}
            selected={selected.has(p.key)}
            hidden={drag?.key === p.key}
            thumbnail={thumbnail}
            actions={actions}
          />
        ))}
      </ul>
      {drag && dragged && createPortal(
        <m.div
          className="pointer-events-none fixed top-0 left-0 z-50 rounded-xl bg-surface p-1.5 shadow-[0_24px_48px_-12px_rgb(16_24_40/0.35)] ring-1 ring-line"
          style={{ x, y, width: drag.width }}
          initial={{ scale: 1 }}
          animate={{ scale: 1.05, rotate: -1.5 }}
          transition={{ type: "spring", bounce: 0, duration: 0.25 }}
        >
          <Thumb item={dragged} thumbnail={thumbnail} />
        </m.div>,
        document.body,
      )}
    </>
  );
}

export default memo(PageGrid);
