import { useRef, useState, type PointerEvent } from "react";
import type { Layer, MaskStroke } from "@/engine/imageEdit";

/** Paints on the selected layer's mask: points are stored in the layer's own box, so turning or moving the layer later keeps the mask with it. */
export default function MaskOverlay({
  layer,
  brush,
  frameW,
  frameH,
  onChange,
}: {
  layer: Layer;
  brush: { mode: "hide" | "reveal"; size: number; hardness: number };
  frameW: number;
  frameH: number;
  onChange(strokes: MaskStroke[], key: string): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const live = useRef<MaskStroke | null>(null);
  const base = useRef<MaskStroke[]>([]);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const strokes = layer.mask?.strokes ?? [];
  const wPx = layer.w * frameW;
  const hPx = wPx * layer.ratio;
  const toLocal = (e: PointerEvent): [number, number] => {
    const b = box.current!.getBoundingClientRect();
    const dx = (e.clientX - b.left) / b.width - layer.x;
    const dy = (e.clientY - b.top) / b.height - layer.y;
    const px = dx * frameW;
    const py = dy * frameH;
    const t = (layer.rotate * Math.PI) / 180;
    const a = px * Math.cos(t) + py * Math.sin(t);
    const c = -px * Math.sin(t) + py * Math.cos(t);
    return [a / wPx + 0.5, c / hPx + 0.5];
  };
  const dia = brush.size * Math.min(wPx, hPx);
  const keyOf = () => `mask-${layer.id}-${base.current.length}`;
  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-none touch-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        box.current!.setPointerCapture(e.pointerId);
        base.current = strokes;
        live.current = { mode: brush.mode, points: [toLocal(e)], size: brush.size, hardness: brush.hardness };
        onChange([...base.current, live.current], keyOf());
      }}
      onPointerMove={(e) => {
        const r = box.current!.getBoundingClientRect();
        setHover([(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]);
        const cur = live.current;
        if (!cur) return;
        cur.points = [...cur.points, toLocal(e)];
        live.current = { ...cur };
        onChange([...base.current, live.current], keyOf());
      }}
      onPointerUp={() => (live.current = null)}
      onPointerCancel={() => (live.current = null)}
      onPointerLeave={() => setHover(null)}
    >
      <div className="pointer-events-none absolute outline-1 outline-dashed outline-accent" style={{ left: `${layer.x * 100}%`, top: `${layer.y * 100}%`, width: wPx, height: hPx, transform: `translate(-50%, -50%) rotate(${layer.rotate}deg)` }} />
      {hover && <span className="pointer-events-none absolute rounded-full border border-white shadow-[0_0_0_1px_rgb(0_0_0/0.6)]" style={{ left: `${hover[0] * 100}%`, top: `${hover[1] * 100}%`, width: dia, height: dia, transform: "translate(-50%,-50%)" }} />}
    </div>
  );
}
