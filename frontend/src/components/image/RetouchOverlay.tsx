import { useRef, useState, type PointerEvent } from "react";
import type { Retouch } from "@/engine/imageEdit";
import type { Brush } from "@/state/imageStudio";

let seq = 0;

/**
 * Paints retouch strokes over the picture. Alt-click sets the source point for the clone brush;
 * the circle follows the pointer at the brush's real size.
 */
export default function RetouchOverlay({
  retouch,
  brush,
  cloneFrom,
  frameW,
  frameH,
  onSource,
  onChange,
}: {
  retouch: Retouch[];
  brush: Brush;
  cloneFrom: [number, number] | null;
  frameW: number;
  frameH: number;
  onSource(p: [number, number]): void;
  onChange(list: Retouch[], key: string): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<Retouch | null>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const point = (e: PointerEvent): [number, number] => {
    const b = box.current!.getBoundingClientRect();
    return [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
  };
  // the brush is a fraction of the shorter side, the frame the overlay covers is not square
  const short = Math.min(frameW, frameH);
  const dia = brush.size * short;

  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-none touch-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const p = point(e);
        if (brush.kind === "clone" && (e.altKey || !cloneFrom)) {
          onSource(p);
          return;
        }
        box.current!.setPointerCapture(e.pointerId);
        const dx = brush.kind === "clone" && cloneFrom ? cloneFrom[0] - p[0] : 0;
        const dy = brush.kind === "clone" && cloneFrom ? cloneFrom[1] - p[1] : 0;
        live.current = { id: `rt${++seq}${Date.now().toString(36)}`, kind: brush.kind, points: [p], size: brush.size, hardness: brush.hardness, strength: brush.strength, dx, dy };
        onChange([...retouch, live.current], `retouch-${live.current?.id ?? "x"}`);
      }}
      onPointerMove={(e) => {
        const p = point(e);
        setHover(p);
        const cur = live.current;
        if (!cur) return;
        cur.points = [...cur.points, p];
        live.current = { ...cur };
        onChange([...retouch.filter((r) => r.id !== cur.id), live.current], `retouch-${live.current?.id ?? "x"}`);
      }}
      onPointerUp={() => (live.current = null)}
      onPointerCancel={() => (live.current = null)}
      onPointerLeave={() => setHover(null)}
    >
      {hover && (
        <span
          className="pointer-events-none absolute rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]"
          style={{ left: `${hover[0] * 100}%`, top: `${hover[1] * 100}%`, width: dia, height: dia, transform: "translate(-50%,-50%)" }}
        />
      )}
      {brush.kind === "clone" && cloneFrom && (
        <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-accent bg-white/40" style={{ left: `${cloneFrom[0] * 100}%`, top: `${cloneFrom[1] * 100}%` }} />
      )}
    </div>
  );
}
