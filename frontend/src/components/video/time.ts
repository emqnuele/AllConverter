export function clock(t: number, precise = true): string {
  if (!Number.isFinite(t)) return "0:00";
  const h = Math.floor(t / 3600);
  const mm = Math.floor((t % 3600) / 60);
  const ss = t % 60;
  const sec = precise ? ss.toFixed(1).padStart(4, "0") : String(Math.floor(ss)).padStart(2, "0");
  return h ? `${h}:${String(mm).padStart(2, "0")}:${sec}` : `${mm}:${sec}`;
}

/** A value outside React state, for the playhead: it changes every frame and only a few nodes read it. */
export function createClock() {
  let value = 0;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(v: number) {
      if (v === value) return;
      value = v;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
export type Clock = ReturnType<typeof createClock>;
