// the studio's motion: one spring for every ui change, and devices that glide to a new pose instead of jumping
import { canTurnFully } from "./previews";
import type { Item } from "@/engine/mockup/types";
import { useMockup } from "@/state/mockupStudio";

/** critically damped, no overshoot: settles like a well made drawer */
export const SPRING = { type: "spring", bounce: 0, duration: 0.38 } as const;
export const SPRING_SOFT = { type: "spring", bounce: 0.12, duration: 0.5 } as const;

export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Tweenable = "x" | "y" | "size" | "rx" | "ry" | "rotate";
const KEYS: Tweenable[] = ["x", "y", "size", "rx", "ry", "rotate"];

export interface PoseTarget {
  id: string;
  to: Partial<Pick<Item, Tweenable>>;
  /** fields that switch at once, such as a layout's shadow */
  set?: Partial<Item>;
}

let running = 0;

let heading = new Map<string, PoseTarget["to"]>();

/** true while devices glide to a pose */
export const tweening = () => running !== 0;

/** a device as it will be once its glide ends, so every picker marks the destination at once instead of losing it mid-turn */
export function aimOf<T extends Item>(item: T): T {
  const to = running ? heading.get(item.id) : undefined;
  return to ? { ...item, ...to } : item;
}

/** shortest way round for a device that can spin all the way */
function delta(from: number, to: number, wrap: boolean) {
  if (!wrap) return to - from;
  return ((((to - from + 180) % 360) + 360) % 360) - 180;
}

/**
 * Moves devices to new places and angles over a short spring.
 * The whole glide is one undo step.
 */
export function tweenItems(targets: PoseTarget[], ms = 560) {
  cancelAnimationFrame(running);
  running = 0;
  const st = useMockup.getState();
  const slide = st.slides.find((s) => s.id === st.active) ?? st.slides[0]!;
  const plan = targets
    .map((t) => {
      const it = slide.items.find((i) => i.id === t.id);
      if (!it) return null;
      const from: Record<string, number> = {};
      const by: Record<string, number> = {};
      for (const k of KEYS) {
        const v = t.to[k];
        if (v === undefined) continue;
        from[k] = it[k];
        by[k] = delta(it[k], v, (k === "ry" || k === "rotate") && canTurnFully(it.device));
      }
      return { id: t.id, from, by, set: t.set ?? {} };
    })
    .filter((p) => p !== null);
  if (!plan.length) return;
  heading = new Map(targets.map((t) => [t.id, t.to]));

  const key = `tween-${Date.now()}`;
  const write = (k: number) =>
    st.setSlide(
      (s) => ({
        items: s.items.map((it) => {
          const p = plan.find((q) => q.id === it.id);
          if (!p) return it;
          const next: Partial<Item> = { ...p.set };
          for (const f of Object.keys(p.from) as Tweenable[]) next[f] = p.from[f]! + p.by[f]! * k;
          return { ...it, ...next };
        }),
      }),
      key,
    );

  // a hidden page gets no frames, so it lands at once rather than stalling halfway
  if (reducedMotion() || ms <= 0 || document.hidden) return write(1);
  const t0 = performance.now();
  // 1 - (1 + wt)e^-wt is a spring with no overshoot, the curve apple uses for most moves
  const w = 9;
  const ease = (t: number) => (t >= 1 ? 1 : (1 - (1 + w * t) * Math.exp(-w * t)) / (1 - (1 + w) * Math.exp(-w)));
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    write(ease(t));
    running = t < 1 ? requestAnimationFrame(step) : 0;
  };
  running = requestAnimationFrame(step);
  // the starting frame, written at once, tells every picker where the device is heading without waiting a frame
  write(0);
}

// ---------- stage crossfade ----------

let fade: (() => void) | null = null;

export function registerCrossfade(f: (() => void) | null) {
  fade = f;
}

/** call right before a change of look, so the old picture melts into the new one */
export function crossfade() {
  fade?.();
}
