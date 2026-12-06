import { useEffect, useRef } from "react";
import { drawBackground } from "@/engine/mockup/render";
import type { Background } from "@/engine/mockup/types";

/** A small live picture of a background, drawn only once it scrolls into view. */
export function Swatch({ bg, className = "" }: { bg: Background; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = JSON.stringify(bg);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    let done = false;
    const draw = () => {
      if (done) return;
      done = true;
      const r = c.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.max(2, Math.round(r.width * dpr));
      c.height = Math.max(2, Math.round(r.height * dpr));
      drawBackground(c.getContext("2d")!, bg, c.width, c.height, { t: 0 });
    };
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (draw(), io.disconnect()), { rootMargin: "200px" });
    io.observe(c);
    return () => io.disconnect();
  }, [key]);
  return <canvas ref={ref} className={`block h-full w-full ${className}`} aria-hidden />;
}
