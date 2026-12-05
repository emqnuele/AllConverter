import { useLayoutEffect, useRef } from "react";

// close to the bounce-free springs used elsewhere, and a css transition retargets cleanly when interrupted
const TRANSITION = "height 420ms var(--ease-out-soft)";
// a resize this soon after the last one means something inside is animating its own height, frame by frame
const STREAM_MS = 80;

// a single change glides; while the content animates its own height the box takes it in the same frame, as a chasing animation lags and clips
export default function AutoHeight({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = outer.current;
    const content = inner.current;
    if (!box || !content) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let last = 0;
    let first = true;
    const settle = (e: TransitionEvent) => {
      // clipped only while it moves, so content that grew ahead of the box never spills over what follows
      if (e.target === box && e.propertyName === "height") box.style.overflow = "";
    };
    box.addEventListener("transitionend", settle);
    box.addEventListener("transitioncancel", settle);
    const ro = new ResizeObserver(([entry]) => {
      const size = Math.round(entry?.borderBoxSize?.[0]?.blockSize ?? content.offsetHeight);
      const now = performance.now();
      const instant = first || now - last < STREAM_MS || still.matches;
      last = now;
      first = false;
      // no transition would start, so no transitionend would ever lift the clip
      if (box.style.height === `${size}px`) return;
      if (instant) {
        box.style.transition = "none";
        box.style.overflow = "";
      } else {
        box.style.transition = TRANSITION;
        box.style.overflow = "hidden";
      }
      box.style.height = `${size}px`;
    });
    ro.observe(content);
    return () => {
      ro.disconnect();
      box.removeEventListener("transitionend", settle);
      box.removeEventListener("transitioncancel", settle);
    };
  }, []);
  return (
    <div ref={outer}>
      <div ref={inner} className="relative">
        {children}
      </div>
    </div>
  );
}
