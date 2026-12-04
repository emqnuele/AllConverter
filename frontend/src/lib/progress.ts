/**
 * Progress events arrive far faster than frames and on their own message channel, so they are coalesced
 * per animation frame, and anything arriving after the job settled is dropped.
 */
export function frameProgress(apply: (p: number, stage: string) => void) {
  let pending: { p: number; s: string } | null = null;
  let raf = 0;
  let settled = false;
  return {
    push(p: number, s: string) {
      if (settled) return;
      pending = { p, s };
      if (!raf)
        raf = requestAnimationFrame(() => {
          raf = 0;
          if (pending && !settled) apply(pending.p, pending.s);
        });
    },
    settle() {
      settled = true;
      cancelAnimationFrame(raf);
    },
  };
}
