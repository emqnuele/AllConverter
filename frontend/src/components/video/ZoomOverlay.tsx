import { useRef, useSyncExternalStore, type PointerEvent } from "react";
import { framedPoint } from "@/engine/videoCompose";
import { trackAt } from "@/engine/videoSmart";
import { useVideoStudio } from "@/state/videoStudio";
import type { Clock } from "./time";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The part of the picture a zoom shows, as a box over the whole frame: drag it, or click elsewhere,
 * to hold that spot. A zoom that follows the action shows where the camera is at the playhead.
 */
export default function ZoomOverlay({ playhead, box, source }: { playhead: Clock; box: { x: number; y: number; w: number; h: number }; source: { w: number; h: number } }) {
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const s = useVideoStudio((st) => st.s);
  const selected = useVideoStudio((st) => st.selected);
  const track = useVideoStudio((st) => st.track);
  const set = useVideoStudio((st) => st.set);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const z = s.zooms.find((x) => x.id === selected);
  if (!z) return null;

  const half = 0.5 / Math.max(1, z.scale);
  let [cx, cy] = [z.x, z.y];
  if (z.follow && track) [cx, cy] = framedPoint(s, source.w, source.h, trackAt(track, now).cx, trackAt(track, now).cy);
  cx = clamp(cx, half, 1 - half);
  cy = clamp(cy, half, 1 - half);
  const w = box.w * half * 2;
  const h = box.h * half * 2;

  const at = (e: PointerEvent) => {
    const bb = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [(e.clientX - bb.left) / bb.width, (e.clientY - bb.top) / bb.height] as const;
  };
  const place = (x: number, y: number) =>
    set((st) => ({ zooms: st.zooms.map((q) => (q.id === z.id ? { ...q, follow: false, x: clamp(x, half, 1 - half), y: clamp(y, half, 1 - half) } : q)) }), `zoom-${z.id}-spot`);

  return (
    <div
      className="absolute cursor-crosshair touch-none overflow-hidden"
      style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
      aria-label="Zoom window: drag to choose what the zoom shows"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        const [x, y] = at(e);
        const inside = Math.abs(x - cx) < half && Math.abs(y - cy) < half;
        // grabbing the box keeps its offset; a click elsewhere centres it there
        drag.current = inside ? { dx: cx - x, dy: cy - y } : { dx: 0, dy: 0 };
        if (!inside) place(x, y);
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const [x, y] = at(e);
        place(x + drag.current.dx, y + drag.current.dy);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      <div
        className={`pointer-events-none absolute rounded-md border-2 ${z.follow ? "border-dashed border-white/90" : "border-white"} shadow-[0_0_0_9999px_rgb(0_0_0/0.45)]`}
        style={{ left: (cx - half) * box.w, top: (cy - half) * box.h, width: w, height: h }}
      >
        <span className="absolute top-1 left-1 rounded-md bg-ink/85 px-1.5 py-0.5 text-[0.68rem] font-semibold whitespace-nowrap text-canvas">
          {z.scale}× {z.follow ? "following, drag to hold a spot" : "drag to move"}
        </span>
      </div>
    </div>
  );
}
