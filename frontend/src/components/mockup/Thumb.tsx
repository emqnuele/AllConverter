import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ensureFonts } from "@/engine/fonts";
import { getStudio3D } from "@/engine/mockup/device3d";
import { onMedia } from "@/engine/mockup/media";
import { renderSlide } from "@/engine/mockup/render";
import type { Slide } from "@/engine/mockup/types";

interface Job {
  slide: Slide;
  w: number;
  h: number;
  done?(): void;
}

// one picture per frame at most, so a panel full of previews never stalls the stage
const queue = new Map<HTMLCanvasElement, Job>();
let raf = 0;

// a hidden page gets no animation frames, so previews still fill in on a timer
const nextFrame = (f: () => void) => (document.hidden ? (setTimeout(f, 16) as unknown as number) : requestAnimationFrame(f));

function pump() {
  raf = 0;
  const t0 = performance.now();
  for (const [c, j] of queue) {
    queue.delete(c);
    if (!c.isConnected) continue;
    if (c.width !== j.w || c.height !== j.h) {
      c.width = j.w;
      c.height = j.h;
    }
    renderSlide(c.getContext("2d")!, j.slide, j.w, j.h, { t: 0, quick: true });
    j.done?.();
    if (performance.now() - t0 > 10) break;
  }
  if (queue.size) raf = nextFrame(pump);
}

function enqueue(c: HTMLCanvasElement, j: Job) {
  queue.set(c, j);
  if (!raf) raf = nextFrame(pump);
}

let tick = 0;
const subs = new Set<() => void>();
const bump = () => {
  tick++;
  subs.forEach((f) => f());
};
let wired = false;
function subscribe(f: () => void) {
  if (!wired && typeof window !== "undefined") {
    wired = true;
    onMedia(bump);
    getStudio3D().onReady(bump);
    void ensureFonts().then(bump);
  }
  subs.add(f);
  return () => void subs.delete(f);
}

/** changes whenever a picture, a 3d model or a font arrives, so previews redraw with it */
export function useAssetTick() {
  return useSyncExternalStore(subscribe, () => tick, () => 0);
}

let seq = 0;

/** a still of the slide with no motion, so entrances and camera moves never blank a preview */
export function still(s: Slide, idPrefix: string): Slide {
  return {
    ...s,
    // own ids keep the previews from resizing the stage's scratch canvases on every draw
    items: s.items.map((i, n) => ({ ...i, id: `${idPrefix}${n}` })),
    anim: { ...s.anim, move: "none", keys: [], enter: {} },
  };
}

/**
 * A small rendered picture of a slide, drawn through the shared queue once it scrolls into view.
 * `height` is the drawn height in css pixels; the width follows the slide.
 */
export function Thumb({ slide, height = 90, className = "" }: { slide: Slide; height?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [prefix] = useState(() => `th${(seq++).toString(36)}-`);
  const [seen, setSeen] = useState(false);
  const assets = useAssetTick();
  const key = JSON.stringify(slide);
  const drawn = useRef<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const c = ref.current;
    if (!c || seen) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: "120px" });
    io.observe(c);
    return () => io.disconnect();
  }, [seen]);

  useEffect(() => {
    const c = ref.current;
    if (!c || !seen) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const h = Math.max(2, Math.round(height * dpr));
    const w = Math.max(2, Math.round((h * slide.w) / slide.h));
    const job = { slide: still(slide, prefix), w, h, done: () => setReady(true) };
    // the first picture comes at once, later ones trail an edit so a slider drag stays smooth
    if (drawn.current === null) {
      drawn.current = key;
      enqueue(c, job);
      return;
    }
    const t = setTimeout(() => {
      drawn.current = key;
      enqueue(c, job);
    }, 140);
    return () => clearTimeout(t);
  }, [key, assets, seen, height]);

  useEffect(() => () => void (ref.current && queue.delete(ref.current)), []);

  return <canvas ref={ref} className={`block h-full w-full transition-opacity duration-300 ease-out ${ready ? "opacity-100" : "opacity-0"} ${className}`} aria-hidden />;
}
