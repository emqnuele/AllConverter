import { AnimatePresence, m } from "motion/react";
import { BookmarkPlus, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Item, Slide } from "@/engine/mockup/types";
import { SPRING, reducedMotion, tweenItems, tweening } from "./motion";
import { angleRange, canTurnFully, deviceSlide, posesFor, samePose, useSavedAngles, wrap, type Pose } from "./previews";
import { Thumb } from "./Thumb";

const CARD = 48;

/**
 * A strip of the selected device's angles, docked under the stage like a lens carousel.
 * Picking one turns the device on the stage to it.
 */
export function AngleStrip({ slide, item, onMore }: { slide: Slide; item: Item; onMore(): void }) {
  const gid = useId();
  const list = useRef<HTMLUListElement>(null);
  const { list: saved, save, forget } = useSavedAngles();
  const full = canTurnFully(item.device);
  const range = angleRange(item.device);
  const builtIn = posesFor(item.device);
  // an angle saved before may equal a ready one; listing it twice would light two cards at once
  const own = saved.filter((s) => !builtIn.some((b) => samePose(s, b)));
  const poses: Pose[] = [...own, ...builtIn];
  const fit = (p: Pose) => ({ rx: p.rx, ry: full ? p.ry : Math.max(-range.ry, Math.min(range.ry, p.ry)), rotate: p.rotate });

  // the card picked last, so the ring moves at the click while the device is still turning
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [item.id]);
  const pickedPose = poses.find((p) => p.id === picked);
  const heading = pickedPose && (tweening() || samePose(item, fit(pickedPose))) ? pickedPose : undefined;
  const current = heading ?? poses.find((p) => samePose(item, p));

  const turnTo = (p: Pose) => {
    setPicked(p.id);
    tweenItems([{ id: item.id, to: fit(p) }]);
  };

  // a pick made elsewhere, such as the angle panel, still brings its card into view
  useEffect(() => {
    const el = list.current?.querySelector<HTMLElement>(`[data-pose="${current?.id ?? ""}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" });
  }, [current?.id]);

  // arrow keys walk the cards, as in any toolbar
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
    const cards = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-pose]") ?? [])];
    const at = cards.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? cards.length - 1 : at + (e.key === "ArrowRight" ? 1 : -1);
    const to = cards[Math.max(0, Math.min(cards.length - 1, next))];
    if (!to) return;
    e.preventDefault();
    to.focus();
  };

  const card = (p: Pose) => deviceSlide(slide, item, { ...fit(p), shadow: "none" }, { ratio: 1, size: 0.78 });
  const label = current?.label ?? `${Math.round(full ? wrap(item.ry) : item.ry)}°, ${Math.round(item.rx)}°`;

  return (
    <m.div
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 14, scale: 0.98, transition: { duration: 0.16 } }}
      transition={SPRING}
      className="material pointer-events-auto flex max-w-[min(100%,42rem)] items-center gap-1 rounded-[20px] p-1.5 shadow-[0_14px_40px_-14px_rgb(0_0_0/0.55)] ring-1 ring-line"
      role="toolbar"
      aria-label="Angles"
    >
      <div className="hidden w-[5.5rem] shrink-0 flex-col overflow-hidden px-2 sm:flex">
        <span className="text-[0.66rem] font-medium text-faint">Angle</span>
        {/* the label changes on every frame of a free turn; only a named angle gets the soft swap */}
        <span className="relative h-[1.15rem]">
          <AnimatePresence initial={false} mode="popLayout">
            <m.span
              key={current?.id ?? "free"}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={SPRING}
              className="absolute inset-x-0 truncate text-[0.76rem] font-semibold text-ink"
            >
              {label}
            </m.span>
          </AnimatePresence>
        </span>
      </div>
      {/* the padding leaves room for the ring, which sits outside the card and would be clipped by the scroller */}
      <ul ref={list} onKeyDown={onKey} className="scroll-fade scrollbar-none flex min-w-0 snap-x scroll-px-[5px] gap-1.5 overflow-x-auto p-[5px]">
        {poses.map((p, i) => {
          const on = p.id === current?.id;
          const mine = own.includes(p);
          return (
            <m.li
              key={p.id}
              className="snap-start"
              initial={{ opacity: 0, scale: 0.85 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ ...SPRING, delay: Math.min(i, 10) * 0.025 }}
            >
              <button
                type="button"
                data-pose={p.id}
                onClick={() => turnTo(p)}
                onContextMenu={mine ? (e) => (e.preventDefault(), forget(p.id)) : undefined}
                aria-pressed={on}
                aria-label={mine ? `Saved angle ${p.label}` : p.label}
                title={mine ? `${p.label}, saved. Right-click to remove it.` : p.label}
                className="press group relative block rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                style={{ width: CARD, height: CARD }}
              >
                <span className={`absolute inset-0 overflow-hidden rounded-[12px] transition-colors duration-200 ${on ? "bg-surface" : "bg-surface/45 group-hover:bg-surface"}`}>
                  <span className={`block transition-transform duration-300 ease-out ${on ? "scale-[1.06]" : "group-hover:scale-[1.04]"}`}>
                    <Thumb slide={card(p)} height={CARD} />
                  </span>
                </span>
                {mine && <span aria-hidden className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-accent" />}
                {on && <m.span layoutId={`${gid}-ring`} transition={SPRING} className="pointer-events-none absolute -inset-[3px] rounded-[15px] ring-2 ring-accent" />}
              </button>
            </m.li>
          );
        })}
      </ul>
      <span className="mx-0.5 h-8 w-px shrink-0 bg-line" />
      <button
        type="button"
        onClick={() => save({ rx: item.rx, ry: full ? wrap(item.ry) : item.ry, rotate: item.rotate })}
        disabled={Boolean(current)}
        title="Save this angle"
        aria-label="Save this angle"
        className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-ink-2 hover:bg-surface hover:text-ink disabled:opacity-30"
      >
        <BookmarkPlus className="h-4 w-4" />
      </button>
      <button type="button" onClick={onMore} title="Fine-tune the angle" aria-label="Fine-tune the angle" className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-ink-2 hover:bg-surface hover:text-ink">
        <SlidersHorizontal className="h-4 w-4" />
      </button>
    </m.div>
  );
}
