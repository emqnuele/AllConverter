import { useRef, useState, type PointerEvent } from "react";
import type { Selection } from "@/engine/imageEdit";
import type { Wand } from "@/state/imageStudio";

let seq = 0;

/** A click picks the area of similar colour under it and applies the wand's edit there. */
export default function WandOverlay({ selects, wand, onChange }: { selects: Selection[]; wand: Wand; onChange(list: Selection[], key: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const point = (e: PointerEvent): [number, number] => {
    const b = box.current!.getBoundingClientRect();
    return [Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)), Math.max(0, Math.min(1, (e.clientY - b.top) / b.height))];
  };
  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const id = `sel${++seq}${Date.now().toString(36)}`;
        onChange([...selects, { id, seed: point(e), ...wand }], `wand-${id}`);
      }}
      onPointerMove={(e) => setHover(point(e))}
      onPointerLeave={() => setHover(null)}
    >
      {hover && <span className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgb(0_0_0/0.7)]" style={{ left: `${hover[0] * 100}%`, top: `${hover[1] * 100}%` }} />}
    </div>
  );
}
