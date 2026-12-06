import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ensureFonts } from "@/engine/fonts";
import { textBounds, type TextLayer } from "@/engine/imageEdit";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

let measurer: CanvasRenderingContext2D | null = null;
function measure(font: string, line: string): number {
  measurer ??= document.createElement("canvas").getContext("2d");
  if (!measurer) return line.length * 10;
  measurer.font = font;
  return measurer.measureText(line).width;
}

/**
 * Selection boxes over the text layers drawn into the picture: click empty space to add text,
 * drag a layer to move it, drag its corner to resize, double-click to type.
 */
export default function TextOverlay({
  texts,
  selected,
  onSelect,
  onChange,
  onAdd,
}: {
  texts: TextLayer[];
  selected: string | null;
  onSelect(id: string | null): void;
  onChange(texts: TextLayer[], key: string): void;
  onAdd(x: number, y: number): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: string; kind: "move" | "size"; ox: number; oy: number; start: TextLayer; dist: number } | null>(null);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [, bump] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    // the boxes are measured with the real faces once they arrive
    void ensureFonts().then(() => bump((n) => n + 1));
    return () => ro.disconnect();
  }, []);

  const point = (e: PointerEvent) => {
    const bb = box.current!.getBoundingClientRect();
    return [(e.clientX - bb.left) / bb.width, (e.clientY - bb.top) / bb.height] as const;
  };

  const start = (t: TextLayer, kind: "move" | "size") => (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    box.current!.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    const dist = Math.hypot((x - t.x) * size.w, (y - t.y) * size.h);
    drag.current = { id: t.id, kind, ox: x, oy: y, start: t, dist: Math.max(1, dist) };
    onSelect(t.id);
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = point(e);
    const s = d.start;
    let n: TextLayer;
    if (d.kind === "move") {
      let nx = clamp(s.x + x - d.ox, 0, 1);
      let ny = clamp(s.y + y - d.oy, 0, 1);
      // snaps to the centre lines, the way design apps help line things up
      if (Math.abs(nx - 0.5) * size.w < 6) nx = 0.5;
      if (Math.abs(ny - 0.5) * size.h < 6) ny = 0.5;
      n = { ...s, x: nx, y: ny };
    } else {
      const dist = Math.hypot((x - s.x) * size.w, (y - s.y) * size.h);
      n = { ...s, size: clamp((s.size * dist) / d.dist, 0.01, 0.6) };
    }
    onChange(
      texts.map((t) => (t.id === d.id ? n : t)),
      `text-${d.kind}-${d.id}`,
    );
  };

  const up = () => (drag.current = null);

  return (
    <div
      ref={box}
      className="absolute inset-0 cursor-text touch-none"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        // keeps focus where it is, so the text box the click opens stays ready for typing
        e.preventDefault();
        const [x, y] = point(e);
        // the first click away from a layer only lets go of it
        if (selected) onSelect(null);
        else onAdd(clamp(x, 0.05, 0.95), clamp(y, 0.05, 0.95));
      }}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {texts.map((t) => {
        const b = textBounds(t, size.w, size.h, measure);
        const on = selected === t.id;
        return (
          <div
            key={t.id}
            onPointerDown={start(t, "move")}
            onDoubleClick={() => window.dispatchEvent(new Event("ac-edit-text"))}
            className={`absolute cursor-move rounded-[3px] ${on ? "outline-2 outline-accent" : "outline-1 outline-white/0 hover:outline-white/80"} outline-dashed`}
            style={{
              left: `${t.x * 100}%`,
              top: `${t.y * 100}%`,
              width: `${b.w * 100}%`,
              height: `${b.h * 100}%`,
              transform: `translate(-50%, -50%) rotate(${t.rotate}deg)`,
              boxShadow: on ? "0 0 0 1px rgb(0 0 0 / 0.35)" : undefined,
            }}
          >
            {on && <span onPointerDown={start(t, "size")} className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-full bg-white shadow-[0_0_0_2px_var(--color-accent),0_1px_3px_rgb(0_0_0/0.5)]" />}
          </div>
        );
      })}
    </div>
  );
}
