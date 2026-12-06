import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import type { Rect } from "@/engine/imageEdit";

type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const FULL: Rect = { x: 0, y: 0, w: 1, h: 1 };
const MIN = 0.02;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Keeps a rect inside the picture and, with a ratio, at that ratio; ratio is width over height in fractions. */
export function fitRect(r: Rect, ratio: number | null, anchor: Handle = "move"): Rect {
  let { x, y, w, h } = r;
  if (ratio) {
    // resizing from a side drives the other side; corners keep the larger change
    if (anchor === "n" || anchor === "s") w = h * ratio;
    else if (anchor === "e" || anchor === "w") h = w / ratio;
    else if (w / h > ratio) w = h * ratio;
    else h = w / ratio;
    if (w > 1) (w = 1), (h = 1 / ratio);
    if (h > 1) (h = 1), (w = ratio);
  }
  w = clamp(w, MIN, 1);
  h = clamp(h, MIN, 1);
  return { x: clamp(x, 0, 1 - w), y: clamp(y, 0, 1 - h), w, h };
}

/** The largest centred rect of a ratio, for a ratio picked before any dragging. */
export function centred(ratio: number): Rect {
  const w = ratio >= 1 ? 1 : ratio;
  const h = ratio >= 1 ? 1 / ratio : 1;
  const k = Math.min(1 / w, 1 / h);
  const W = w * k;
  const H = h * k;
  return { x: (1 - W) / 2, y: (1 - H) / 2, w: W, h: H };
}

const HANDLES: { id: Handle; cls: string; cursor: string }[] = [
  { id: "nw", cls: "-top-1.5 -left-1.5", cursor: "nwse-resize" },
  { id: "ne", cls: "-top-1.5 -right-1.5", cursor: "nesw-resize" },
  { id: "sw", cls: "-bottom-1.5 -left-1.5", cursor: "nesw-resize" },
  { id: "se", cls: "-right-1.5 -bottom-1.5", cursor: "nwse-resize" },
  { id: "n", cls: "-top-1 left-1/2 -translate-x-1/2", cursor: "ns-resize" },
  { id: "s", cls: "-bottom-1 left-1/2 -translate-x-1/2", cursor: "ns-resize" },
  { id: "w", cls: "top-1/2 -left-1 -translate-y-1/2", cursor: "ew-resize" },
  { id: "e", cls: "top-1/2 -right-1 -translate-y-1/2", cursor: "ew-resize" },
];

export default function CropOverlay({ rect, ratio, onChange }: { rect: Rect | null; ratio: number | null; onChange(r: Rect, key: string): void }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: Handle; start: Rect; px: number; py: number } | null>(null);
  const r = rect ?? FULL;

  const down = (handle: Handle) => (e: PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { handle, start: r, px: e.clientX, py: e.clientY };
  };

  const move = (e: PointerEvent) => {
    const d = drag.current;
    const el = box.current;
    if (!d || !el) return;
    const bb = el.getBoundingClientRect();
    const dx = (e.clientX - d.px) / bb.width;
    const dy = (e.clientY - d.py) / bb.height;
    const s = d.start;
    let n: Rect = { ...s };
    if (d.handle === "move") n = { ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) };
    else {
      const h = d.handle;
      let x0 = s.x;
      let y0 = s.y;
      let x1 = s.x + s.w;
      let y1 = s.y + s.h;
      if (h.includes("w")) x0 = clamp(x0 + dx, 0, x1 - MIN);
      if (h.includes("e")) x1 = clamp(x1 + dx, x0 + MIN, 1);
      if (h.includes("n")) y0 = clamp(y0 + dy, 0, y1 - MIN);
      if (h.includes("s")) y1 = clamp(y1 + dy, y0 + MIN, 1);
      n = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      if (ratio) {
        const fixed = fitRect(n, ratio, h);
        // grow away from the corner opposite the one being dragged
        n = {
          ...fixed,
          x: h.includes("w") ? x1 - fixed.w : h === "n" || h === "s" ? s.x + (s.w - fixed.w) / 2 : x0,
          y: h.includes("n") ? y1 - fixed.h : h === "e" || h === "w" ? s.y + (s.h - fixed.h) / 2 : y0,
        };
        n = fitRect(n, null);
      }
    }
    onChange(n, "crop-drag");
  };

  const up = () => (drag.current = null);

  const key = (e: KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.005;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    onChange({ ...r, x: clamp(r.x + d[0]!, 0, 1 - r.w), y: clamp(r.y + d[1]!, 0, 1 - r.h) }, "crop-key");
  };

  return (
    <div ref={box} className="absolute inset-0 touch-none overflow-hidden" onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Crop area, arrow keys move it"
        aria-valuetext={`${Math.round(r.w * 100)}% by ${Math.round(r.h * 100)}%`}
        onKeyDown={key}
        onPointerDown={down("move")}
        className="absolute cursor-move outline-none ring-1 ring-white/90 focus-visible:ring-2 focus-visible:ring-accent"
        style={{
          left: `${r.x * 100}%`,
          top: `${r.y * 100}%`,
          width: `${r.w * 100}%`,
          height: `${r.h * 100}%`,
          boxShadow: "0 0 0 9999px rgb(7 8 12 / 0.55)",
        }}
      >
        {/* thirds, the grid photographers frame with */}
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
          <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
          <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
          <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
        </div>
        {HANDLES.map((h) => (
          <span
            key={h.id}
            onPointerDown={down(h.id)}
            className={`absolute ${h.cls} ${h.id.length === 2 ? "h-3.5 w-3.5 rounded-[3px]" : h.id === "n" || h.id === "s" ? "h-2 w-7 rounded-full" : "h-7 w-2 rounded-full"} bg-white shadow-[0_1px_3px_rgb(0_0_0/0.5)]`}
            style={{ cursor: h.cursor }}
          />
        ))}
      </div>
    </div>
  );
}
