import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Stroke } from "@/engine/imageEdit";
import type { Pen } from "@/state/imageStudio";
import type { DrawTool } from "./ImagePanels";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
let seq = 0;

function bounds(s: Stroke) {
  let x0 = 1;
  let y0 = 1;
  let x1 = 0;
  let y1 = 0;
  for (const [x, y] of s.points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** The topmost mark under a point, in screen pixels so thin lines stay easy to grab. */
function hit(strokes: Stroke[], px: number, py: number, W: number, H: number): Stroke | null {
  const side = Math.min(W, H);
  for (let i = strokes.length - 1; i >= 0; i--) {
    const s = strokes[i]!;
    const pts = s.points.map(([x, y]) => [x * W, y * H] as const);
    const tol = Math.max(8, (s.width * side) / 2 + 4);
    if (s.kind === "rect" || s.kind === "ellipse") {
      const b = bounds(s);
      const inside = px >= b.x0 * W - tol && px <= b.x1 * W + tol && py >= b.y0 * H - tol && py <= b.y1 * H + tol;
      const nearEdge = Math.min(Math.abs(px - b.x0 * W), Math.abs(px - b.x1 * W), Math.abs(py - b.y0 * H), Math.abs(py - b.y1 * H)) < tol;
      if (inside && (s.fill || nearEdge || s.kind === "ellipse")) return s;
      continue;
    }
    if (pts.length === 1 && Math.hypot(px - pts[0]![0], py - pts[0]![1]) < tol) return s;
    for (let j = 1; j < pts.length; j++) if (segDist(px, py, pts[j - 1]![0], pts[j - 1]![1], pts[j]![0], pts[j]![1]) < tol) return s;
  }
  return null;
}

/** Shift keeps lines to 45 degree steps and boxes square, as in every drawing app. */
function constrain(kind: Stroke["kind"], a: [number, number], b: [number, number], W: number, H: number): [number, number] {
  const dx = (b[0] - a[0]) * W;
  const dy = (b[1] - a[1]) * H;
  if (kind === "line" || kind === "arrow") {
    const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
    const len = Math.hypot(dx, dy);
    return [clamp01(a[0] + (Math.cos(ang) * len) / W), clamp01(a[1] + (Math.sin(ang) * len) / H)];
  }
  const m = Math.max(Math.abs(dx), Math.abs(dy));
  return [clamp01(a[0] + (Math.sign(dx) * m) / W), clamp01(a[1] + (Math.sign(dy) * m) / H)];
}

/** The mark in progress, drawn as vector so it follows the pointer without re-rendering the picture. */
function Live({ s, W, H }: { s: Stroke; W: number; H: number }) {
  const side = Math.min(W, H);
  const lw = Math.max(1, s.width * side);
  const pts = s.points.map(([x, y]) => [x * W, y * H] as const);
  const a = pts[0]!;
  const b = pts[pts.length - 1]!;
  if (s.kind === "pen" || s.kind === "marker") {
    const marker = s.kind === "marker";
    return (
      <polyline
        points={pts.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke={s.color}
        strokeWidth={marker ? lw * 2.5 : lw}
        strokeLinecap={marker ? "square" : "round"}
        strokeLinejoin="round"
        opacity={marker ? 0.4 : 1}
        style={marker ? { mixBlendMode: "multiply" } : undefined}
      />
    );
  }
  if (s.kind === "line" || s.kind === "arrow") {
    const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const head = lw * 4.2;
    const end = s.kind === "arrow" ? [b[0] - Math.cos(ang) * head * 0.6, b[1] - Math.sin(ang) * head * 0.6] : b;
    return (
      <g>
        <line x1={a[0]} y1={a[1]} x2={end[0]} y2={end[1]} stroke={s.color} strokeWidth={lw} strokeLinecap="round" />
        {s.kind === "arrow" && (
          <polygon
            fill={s.color}
            points={`${b[0]},${b[1]} ${b[0] - Math.cos(ang - 0.45) * head},${b[1] - Math.sin(ang - 0.45) * head} ${b[0] - Math.cos(ang + 0.45) * head},${b[1] - Math.sin(ang + 0.45) * head}`}
          />
        )}
      </g>
    );
  }
  const x = Math.min(a[0], b[0]);
  const y = Math.min(a[1], b[1]);
  const w = Math.abs(b[0] - a[0]);
  const h = Math.abs(b[1] - a[1]);
  const paint = s.fill ? { fill: s.color } : { fill: "none", stroke: s.color, strokeWidth: lw };
  return s.kind === "rect" ? <rect x={x} y={y} width={w} height={h} rx={lw * 0.6} {...paint} /> : <ellipse cx={x + w / 2} cy={y + h / 2} rx={w / 2} ry={h / 2} {...paint} />;
}

export default function DrawOverlay({
  strokes,
  mode,
  pen,
  selected,
  onSelect,
  onChange,
}: {
  strokes: Stroke[];
  mode: DrawTool;
  pen: Pen;
  selected: string | null;
  onSelect(id: string | null): void;
  onChange(strokes: Stroke[], key?: string): void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 1, h: 1 });
  const [live, setLive] = useState<Stroke | null>(null);
  const drag = useRef<{ id: string; ox: number; oy: number; start: Stroke } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const point = (e: PointerEvent): [number, number] => {
    const bb = box.current!.getBoundingClientRect();
    return [clamp01((e.clientX - bb.left) / bb.width), clamp01((e.clientY - bb.top) / bb.height)];
  };

  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    box.current!.setPointerCapture(e.pointerId);
    const p = point(e);
    if (mode === "select") {
      const s = hit(strokes, p[0] * size.w, p[1] * size.h, size.w, size.h);
      onSelect(s?.id ?? null);
      if (s) drag.current = { id: s.id, ox: p[0], oy: p[1], start: s };
      return;
    }
    onSelect(null);
    setLive({ id: `s${Date.now().toString(36)}${++seq}`, kind: pen.kind, points: [p], color: pen.color, width: pen.width, fill: pen.fill });
  };

  const move = (e: PointerEvent) => {
    const p = point(e);
    const d = drag.current;
    if (d) {
      const dx = p[0] - d.ox;
      const dy = p[1] - d.oy;
      const moved = { ...d.start, points: d.start.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
      onChange(
        strokes.map((s) => (s.id === d.id ? moved : s)),
        `stroke-move-${d.id}`,
      );
      return;
    }
    if (!live) return;
    if (live.kind === "pen" || live.kind === "marker") {
      const last = live.points[live.points.length - 1]!;
      // points closer than a pixel or two add weight without adding shape
      if (Math.hypot((p[0] - last[0]) * size.w, (p[1] - last[1]) * size.h) < 1.5) return;
      setLive({ ...live, points: [...live.points, p] });
    } else {
      const a = live.points[0]!;
      setLive({ ...live, points: [a, e.shiftKey ? constrain(live.kind, a, p, size.w, size.h) : p] });
    }
  };

  const up = () => {
    drag.current = null;
    if (!live) return;
    const b = bounds(live);
    const tiny = (b.x1 - b.x0) * size.w < 3 && (b.y1 - b.y0) * size.h < 3;
    // a click with a shape tool draws nothing; a click with the pen leaves a dot
    if (!tiny || live.kind === "pen" || live.kind === "marker") onChange([...strokes, live]);
    setLive(null);
  };

  const sel = strokes.find((s) => s.id === selected);
  const sb = sel && bounds(sel);
  const pad = sel ? (sel.width * Math.min(size.w, size.h)) / 2 + 6 : 0;

  return (
    <div
      ref={box}
      className={`absolute inset-0 touch-none ${mode === "select" ? "cursor-default" : "cursor-crosshair"}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" viewBox={`0 0 ${size.w} ${size.h}`}>
        {live && <Live s={live} W={size.w} H={size.h} />}
        {sb && (
          <rect
            x={sb.x0 * size.w - pad}
            y={sb.y0 * size.h - pad}
            width={(sb.x1 - sb.x0) * size.w + pad * 2}
            height={(sb.y1 - sb.y0) * size.h + pad * 2}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            rx={4}
          />
        )}
      </svg>
    </div>
  );
}
