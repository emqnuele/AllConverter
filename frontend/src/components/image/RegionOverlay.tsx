import { Droplets, Grid3x3, Square, X } from "lucide-react";
import { useRef, useState, type PointerEvent } from "react";
import type { Region } from "@/engine/imageEdit";

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const MODE_ICON = { blur: Droplets, pixelate: Grid3x3, fill: Square };

let seq = 0;

/** Drag on the picture to add a box; drag a box to move it, its corner to resize it. */
export default function RegionOverlay({ regions, mode, onChange }: { regions: Region[]; mode: Region["mode"]; onChange(r: Region[], key: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState<string | null>(null);
  const drag = useRef<{ kind: "new" | "move" | "size"; id: string; ox: number; oy: number; start: Region } | null>(null);

  const point = (e: PointerEvent) => {
    const bb = box.current!.getBoundingClientRect();
    return [clamp((e.clientX - bb.left) / bb.width, 0, 1), clamp((e.clientY - bb.top) / bb.height, 0, 1)] as const;
  };

  const startNew = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    box.current!.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    const r: Region = { id: `r${++seq}`, x, y, w: 0, h: 0, mode };
    drag.current = { kind: "new", id: r.id, ox: x, oy: y, start: r };
    setSel(r.id);
    onChange([...regions, r], `region-${r.id}`);
  };

  const startEdit = (r: Region, kind: "move" | "size") => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    box.current!.setPointerCapture(e.pointerId);
    const [x, y] = point(e);
    drag.current = { kind, id: r.id, ox: x, oy: y, start: r };
    setSel(r.id);
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [x, y] = point(e);
    const s = d.start;
    let n: Region;
    if (d.kind === "new") n = { ...s, x: Math.min(d.ox, x), y: Math.min(d.oy, y), w: Math.abs(x - d.ox), h: Math.abs(y - d.oy) };
    else if (d.kind === "move") n = { ...s, x: clamp(s.x + x - d.ox, 0, 1 - s.w), y: clamp(s.y + y - d.oy, 0, 1 - s.h) };
    else n = { ...s, w: clamp(s.w + x - d.ox, 0.01, 1 - s.x), h: clamp(s.h + y - d.oy, 0.01, 1 - s.y) };
    onChange(
      regions.map((r) => (r.id === d.id ? n : r)),
      `region-${d.id}`,
    );
  };

  const up = () => {
    const d = drag.current;
    drag.current = null;
    // a click without a drag leaves a box too small to mean anything
    if (d?.kind === "new") {
      const r = regions.find((x) => x.id === d.id);
      if (r && (r.w < 0.01 || r.h < 0.01)) onChange(regions.filter((x) => x.id !== d.id), `region-${d.id}`);
    }
  };

  return (
    <div ref={box} className="absolute inset-0 cursor-crosshair touch-none" onPointerDown={startNew} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      {regions.map((r) => {
        const Icon = MODE_ICON[r.mode];
        const on = sel === r.id;
        return (
          <div
            key={r.id}
            onPointerDown={startEdit(r, "move")}
            className={`group absolute cursor-move rounded-[3px] ${on ? "ring-2 ring-accent" : "ring-1 ring-white/90"} shadow-[0_0_0_1px_rgb(0_0_0/0.35)]`}
            style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
          >
            <span className="pointer-events-none absolute top-1 left-1 flex h-5 w-5 items-center justify-center rounded bg-black/55 text-white">
              <Icon className="h-3 w-3" />
            </span>
            <button
              type="button"
              aria-label="Remove this area"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => onChange(regions.filter((x) => x.id !== r.id), "region-remove")}
              className="press absolute -top-2.5 -right-2.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            >
              <X className="h-3 w-3" strokeWidth={2.5} />
            </button>
            <span onPointerDown={startEdit(r, "size")} className="absolute -right-1.5 -bottom-1.5 h-3.5 w-3.5 cursor-nwse-resize rounded-[3px] bg-white shadow-[0_1px_3px_rgb(0_0_0/0.5)]" />
          </div>
        );
      })}
    </div>
  );
}
