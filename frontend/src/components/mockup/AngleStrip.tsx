import { m } from "motion/react";
import { BookmarkPlus, SlidersHorizontal } from "lucide-react";
import { useId } from "react";
import type { Item, Slide } from "@/engine/mockup/types";
import { SPRING, tweenItems } from "./motion";
import { angleRange, canTurnFully, deviceSlide, posesFor, samePose, useSavedAngles, wrap, type Pose } from "./previews";
import { Thumb } from "./Thumb";

/**
 * A strip of the selected device's angles, docked under the stage like a lens carousel.
 * Picking one turns the device on the stage to it.
 */
export function AngleStrip({ slide, item, onMore }: { slide: Slide; item: Item; onMore(): void }) {
  const gid = useId();
  const { list: saved, save } = useSavedAngles();
  const full = canTurnFully(item.device);
  const range = angleRange(item.device);
  const poses: Pose[] = [...saved, ...posesFor(item.device)];
  const current = poses.find((p) => samePose(item, p));
  const card = (p: Pose) => deviceSlide(slide, item, { rx: p.rx, ry: p.ry, rotate: p.rotate, shadow: "none" }, { ratio: 1, size: 0.78 });
  const turnTo = (p: Pose) => tweenItems([{ id: item.id, to: { rx: p.rx, ry: full ? p.ry : Math.max(-range.ry, Math.min(range.ry, p.ry)), rotate: p.rotate } }]);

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
      <div className="hidden w-[5.5rem] shrink-0 flex-col px-2 sm:flex">
        <span className="text-[0.66rem] font-medium text-faint">Angle</span>
        <span className="truncate text-[0.76rem] font-semibold text-ink">{current?.label ?? `${Math.round(full ? wrap(item.ry) : item.ry)}°, ${Math.round(item.rx)}°`}</span>
      </div>
      <ul className="scroll-fade scrollbar-none flex min-w-0 snap-x gap-1 overflow-x-auto px-0.5 py-1">
        {poses.map((p) => {
          const on = samePose(item, p);
          return (
            <li key={p.id} className="snap-start">
              <button type="button" onClick={() => turnTo(p)} aria-pressed={on} title={p.label} className="press group relative block h-12 w-12 rounded-[12px]">
                <span className="absolute inset-0 overflow-hidden rounded-[12px] bg-surface/50 transition-[transform,background-color] duration-300 ease-[var(--ease-out-soft)] group-hover:-translate-y-0.5 group-hover:bg-surface">
                  <Thumb slide={card(p)} height={48} />
                </span>
                {on && <m.span layoutId={`${gid}-ring`} transition={SPRING} className="pointer-events-none absolute -inset-[2px] rounded-[14px] ring-2 ring-accent" />}
              </button>
            </li>
          );
        })}
      </ul>
      <span className="mx-0.5 h-8 w-px shrink-0 bg-line" />
      <button type="button" onClick={() => save({ rx: item.rx, ry: full ? wrap(item.ry) : item.ry, rotate: item.rotate })} disabled={Boolean(current)} title="Save this angle" aria-label="Save this angle" className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-ink-2 hover:bg-surface hover:text-ink disabled:opacity-30">
        <BookmarkPlus className="h-4 w-4" />
      </button>
      <button type="button" onClick={onMore} title="Fine-tune the angle" aria-label="Fine-tune the angle" className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] text-ink-2 hover:bg-surface hover:text-ink">
        <SlidersHorizontal className="h-4 w-4" />
      </button>
    </m.div>
  );
}
