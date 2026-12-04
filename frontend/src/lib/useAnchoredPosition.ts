import { useLayoutEffect, useState, type RefObject } from "react";

export interface Anchored {
  /** set when placed below; above placements pin the bottom edge so short panels hug the trigger */
  top?: number;
  bottom?: number;
  left: number;
  maxHeight: number;
  placement: "below" | "above";
}

const GAP = 6;
const MARGIN = 12;

/**
 * Positions a floating panel next to its trigger in viewport coordinates, so it can live in a portal
 * and never be clipped by a scrolling or rounded ancestor.
 */
export function useAnchoredPosition(trigger: RefObject<HTMLElement | null>, open: boolean, width: number, preferredHeight: number) {
  const [pos, setPos] = useState<Anchored | null>(null);

  useLayoutEffect(() => {
    if (!open) return setPos(null);
    const update = () => {
      const el = trigger.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const below = vh - r.bottom - GAP - MARGIN;
      const above = r.top - GAP - MARGIN;
      // flip only when the panel would be cramped below and there is genuinely more room above
      const placement = below >= Math.min(preferredHeight, 220) || below >= above ? "below" : "above";
      const maxHeight = Math.max(120, Math.min(preferredHeight, placement === "below" ? below : above));
      const left = Math.min(Math.max(MARGIN, r.right - width), vw - width - MARGIN);
      setPos(
        placement === "below"
          ? { top: r.bottom + GAP, left, maxHeight, placement }
          : { bottom: vh - r.top + GAP, left, maxHeight, placement },
      );
    };
    update();
    window.addEventListener("resize", update);
    // capture catches scrolling inside any ancestor, not just the window
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, trigger, width, preferredHeight]);

  return pos;
}
