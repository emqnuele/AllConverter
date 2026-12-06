import { useCallback, useLayoutEffect, useRef, useState } from "react";

export interface PillBox {
  x: number;
  y: number;
  width: number;
  height: number;
  /** jump without animating: first paint and resizes, not a new choice */
  snap: boolean;
}

// measured inside the group, so a group pushed around by other content never sets its highlight moving, as layoutId does
export function usePill<T extends HTMLElement>(active: string, selector: string) {
  const group = useRef<T>(null);
  const [box, setBox] = useState<PillBox | null>(null);

  const measure = useCallback(
    (snap: boolean) => {
      const g = group.current;
      const el = g?.querySelector<HTMLElement>(selector);
      if (!g || !el) return setBox(null);
      // rects keep the fractions that offsets round away, which left stretched pills a pixel off
      const r = el.getBoundingClientRect();
      const o = g.getBoundingClientRect();
      const next = { x: r.left - o.left - g.clientLeft + g.scrollLeft, y: r.top - o.top - g.clientTop + g.scrollTop, width: r.width, height: r.height };
      setBox((prev) => (prev && prev.x === next.x && prev.y === next.y && prev.width === next.width && prev.height === next.height ? prev : { ...next, snap: snap || !prev }));
    },
    [selector],
  );

  useLayoutEffect(() => measure(false), [active, measure]);

  useLayoutEffect(() => {
    const el = group.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure(true));
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, [measure]);

  return [group, box] as const;
}
