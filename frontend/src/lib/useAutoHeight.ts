import { useLayoutEffect, useRef, useState } from "react";

/**
 * Tracks the natural height of an inner element so its container can animate a real height.
 * Layout animations would scale the container instead, squashing its text mid-transition.
 */
export function useAutoHeight<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [height, setHeight] = useState<number | "auto">("auto");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const size = entry?.borderBoxSize?.[0]?.blockSize ?? el.offsetHeight;
      setHeight(Math.round(size));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, height] as const;
}
