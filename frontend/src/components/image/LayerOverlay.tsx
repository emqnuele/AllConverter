import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Layer } from "@/engine/imageEdit";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Selection boxes over the layers: drag to move, the corner to scale, the knob above to turn.
 * Clicking empty space lets go of the layer.
 */
export default function LayerOverlay({ layers, selected, onSelect, onChange }: { layers: Layer[]; selected: string | null; onSelect(id: string | null): void; onChange(layers: Layer[], key: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; kind: "move" | "size" | "turn"; ox: number; oy: number; start: Layer; dist: number; angle: number } | null>(null);
  const [size, setSize] = useState({ w: 1, h: 1 });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const point = (e: PointerEvent) => {
    const bb = box.current!.getBoundingClientRect();
    return [(e.clientX - bb.left) / bb.width, (e.clientY - bb.top) / bb.height] as const;
  };

  const start = (l: Layer, kind: "move" | "size" | "turn") => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    box.current!.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    const dx = (x - l.x) * size.w;
    const dy = (y - l.y) * size.h;
    drag.current = { id: l.id, kind, ox: x, oy: y, start: l, dist: Math.max(1, Math.hypot(dx, dy)), angle: Math.atan2(dy, dx) };
    onSelect(l.id);
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = point(e);
    const s = d.start;
    let n: Layer;
    if (d.kind === "move") {
      let nx = clamp(s.x + x - d.ox, -0.2, 1.2);
      let ny = clamp(s.y + y - d.oy, -0.2, 1.2);
      // snaps to the centre lines and the edges' halves, like a design app
      if (Math.abs(nx - 0.5) * size.w < 6) nx = 0.5;
      if (Math.abs(ny - 0.5) * size.h < 6) ny = 0.5;
      n = { ...s, x: nx, y: ny };
    } else if (d.kind === "size") {
      const dist = Math.hypot((x - s.x) * size.w, (y - s.y) * size.h);
      n = { ...s, w: clamp((s.w * dist) / d.dist, 0.02, 3) };
    } else {
      const a = Math.atan2((y - s.y) * size.h, (x - s.x) * size.w);
      let deg = s.rotate + ((a - d.angle) * 180) / Math.PI;
      deg = ((((deg + 180) % 360) + 360) % 360) - 180;
      // quarter turns and 15 degree steps pull the angle in when it is close
      const step = Math.round(deg / 15) * 15;
      if (Math.abs(deg - step) < 3) deg = step;
      n = { ...s, rotate: Math.round(deg * 10) / 10 };
    }
    onChange(
      layers.map((l) => (l.id === d.id ? n : l)),
      `layer-${d.kind}-${d.id}`,
    );
  };
  const up = () => (drag.current = null);

  return (
    <div ref={box} className="absolute inset-0 touch-none" onPointerDown={() => selected && onSelect(null)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {layers.map((l) => {
        if (!l.visible) return null;
        const on = selected === l.id;
        const wPct = l.w * 100;
        const hPct = ((l.w * l.ratio * size.w) / size.h) * 100;
        return (
          <div
            key={l.id}
            onPointerDown={start(l, "move")}
            className={`absolute cursor-move ${on ? "outline-2 outline-accent" : "outline-1 outline-white/0 hover:outline-white/70"} outline-dashed`}
            style={{ left: `${l.x * 100}%`, top: `${l.y * 100}%`, width: `${wPct}%`, height: `${hPct}%`, transform: `translate(-50%, -50%) rotate(${l.rotate}deg)`, boxShadow: on ? "0 0 0 1px rgb(0 0 0 / 0.35)" : undefined }}
          >
            {on && (
              <>
                <span onPointerDown={start(l, "size")} className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full bg-white shadow-[0_0_0_2px_var(--color-accent),0_1px_3px_rgb(0_0_0/0.5)]" />
                <span className="pointer-events-none absolute -top-5 left-1/2 h-5 w-px -translate-x-1/2 bg-accent" />
                <span onPointerDown={start(l, "turn")} className="absolute -top-7 left-1/2 h-3.5 w-3.5 -translate-x-1/2 cursor-grab rounded-full bg-white shadow-[0_0_0_2px_var(--color-accent),0_1px_3px_rgb(0_0_0/0.5)]" title="Turn" />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
