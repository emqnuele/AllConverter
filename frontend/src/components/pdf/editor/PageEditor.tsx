import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { m } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { CSS_FONT, measureText } from "../panels/StampPanels";
import { useStudio } from "../studio";
import type { PageItem } from "../usePdfSources";
import { useEditor, type EditorItem } from "./useEditor";

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const MIN = 0.012;

type Gesture =
  | { kind: "move"; id: string; sx: number; sy: number; x: number; y: number }
  | { kind: "resize"; id: string; sx: number; sy: number; w: number; h: number; size?: number }
  | { kind: "draw"; sx: number; sy: number; x: number; y: number };

/** The text box's size as shares of the page, from the text itself. */
export function textBox(t: Pick<Extract<EditorItem, { kind: "text" }>, "text" | "font" | "bold" | "size" | "pw" | "ph">) {
  const m = measureText(t.text || " ", t.font, t.bold, t.size);
  return { w: m.w / t.pw, h: m.h / t.ph };
}

function ItemView({ it, scale, editing, onText }: { it: EditorItem; scale: number; editing: boolean; onText(text: string): void }) {
  switch (it.kind) {
    case "text": {
      const style = { font: `${it.bold ? "bold " : ""}${it.size * scale}px/1.2 ${CSS_FONT[it.font]}`, color: it.color };
      return editing ? (
        <textarea
          autoFocus
          value={it.text}
          onChange={(e) => onText(e.target.value)}
          onPointerDown={(e) => e.stopPropagation()}
          spellCheck={false}
          className="absolute inset-0 m-0 h-full w-[calc(100%+1em)] resize-none overflow-hidden border-0 bg-transparent p-0 whitespace-pre outline-none"
          style={style}
          aria-label="Text"
        />
      ) : (
        <div className="absolute inset-0 whitespace-pre" style={style}>
          {it.text}
        </div>
      );
    }
    case "image":
      return <img src={it.image.url} alt="" draggable={false} className="absolute inset-0 h-full w-full" />;
    case "rect":
      return (
        <div
          className="absolute inset-0"
          style={{ background: it.fill ?? undefined, opacity: it.opacity, border: it.stroke ? `${Math.max(1.5, Math.min(it.w * it.pw, it.h * it.ph) * 0.04 * scale)}px solid ${it.stroke}` : undefined, mixBlendMode: it.role === "highlight" ? "multiply" : undefined }}
        />
      );
    case "check":
      return (
        <svg viewBox="0 0 24 24" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMinYMin meet">
          <path d="M2 13 L5.5 9.5 L9.5 13.5 L18.5 4.5 L22 8 L9.5 20.5 Z" fill={it.color} />
        </svg>
      );
    case "redact":
      return <div className="absolute inset-0 bg-[repeating-linear-gradient(135deg,#000_0_6px,#1f2430_6px_12px)] opacity-90 outline-1 outline-white/60" />;
  }
}

export default function PageEditor() {
  const s = useStudio();
  const ed = useEditor();
  const { pages } = s.ws;
  const index = Math.min(ed.page, pages.length - 1);
  const page: PageItem | undefined = pages[index];
  const wrap = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const [ghost, setGhost] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!page) return;
    let live = true;
    let made: string | null = null;
    setUrl(null);
    void (async () => {
      const dims = await s.ws.pageSize(page.src, page.page, page.rotate);
      if (!dims || !live) return;
      setSize(dims);
      const side = Math.min(2400, Math.ceil(Math.max(900, (wrap.current?.clientWidth ?? 800) * Math.min(2, devicePixelRatio)) * Math.max(1, dims.h / dims.w)));
      const canvas = await s.ws.render(page.src, page.page, page.rotate, side);
      if (!canvas || !("convertToBlob" in canvas) || !live) return;
      made = URL.createObjectURL(await canvas.convertToBlob({ type: "image/webp", quality: 0.9 }));
      if (live) setUrl(made);
      else URL.revokeObjectURL(made);
    })();
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [page?.key, page?.rotate, s.ws.pageSize, s.ws.render]);

  if (!page) return null;
  const maxH = typeof window === "undefined" ? 900 : window.innerHeight * 0.74;
  const W = size ? Math.min(width, maxH * (size.w / size.h)) : width;
  const H = size ? W * (size.h / size.w) : W * 1.414;
  const scale = size ? W / size.w : 1;
  const here = ed.items.filter((it) => it.key === page.key);

  const point = (e: PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    const id = target.closest<HTMLElement>("[data-item]")?.dataset.item;
    const p = point(e);
    if (target.closest("[data-handle]") && id) {
      const it = ed.items.find((x) => x.id === id)!;
      gesture.current = { kind: "resize", id, sx: p.x, sy: p.y, w: it.w, h: it.h, size: it.kind === "text" ? it.size : undefined };
    } else if (id) {
      const it = ed.items.find((x) => x.id === id)!;
      ed.setActive(id);
      if (ed.editing !== id) ed.setEditing(null);
      gesture.current = { kind: "move", id, sx: p.x, sy: p.y, x: it.x, y: it.y };
    } else {
      ed.setActive(null);
      ed.setEditing(null);
      if (ed.draw === "none") return;
      gesture.current = { kind: "draw", sx: p.x, sy: p.y, x: p.x, y: p.y };
    }
    stage.current!.setPointerCapture(e.pointerId);
    stage.current!.focus({ preventScroll: true });
  };

  const move = (e: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current;
    if (!g) return;
    const p = point(e);
    if (g.kind === "move") {
      const it = ed.items.find((x) => x.id === g.id)!;
      ed.update(g.id, { x: clamp(g.x + p.x - g.sx, 0, 1 - it.w), y: clamp(g.y + p.y - g.sy, 0, 1 - it.h) });
    } else if (g.kind === "resize") {
      const it = ed.items.find((x) => x.id === g.id)!;
      const w = clamp(g.w + p.x - g.sx, MIN, 1 - it.x);
      if (it.kind === "text") {
        const k = w / g.w;
        const next = { ...it, size: clamp(g.size! * k, 4, 200) };
        ed.update(g.id, { size: next.size, ...textBox(next) });
      } else if (it.kind === "image" || it.kind === "check") ed.update(g.id, { w, h: Math.min(1 - it.y, (w * g.h) / g.w) });
      else ed.update(g.id, { w, h: clamp(g.h + p.y - g.sy, MIN, 1 - it.y) });
    } else {
      g.x = p.x;
      g.y = p.y;
      setGhost({ x: Math.min(g.sx, p.x), y: Math.min(g.sy, p.y), w: Math.abs(p.x - g.sx), h: Math.abs(p.y - g.sy) });
    }
  };

  const up = () => {
    const g = gesture.current;
    gesture.current = null;
    if (g?.kind !== "draw" || !size) return;
    setGhost(null);
    const box = { x: Math.min(g.sx, g.x), y: Math.min(g.sy, g.y), w: Math.abs(g.x - g.sx), h: Math.abs(g.y - g.sy) };
    if (box.w < MIN || box.h < MIN) return;
    const base = { key: page.key, rotate: page.rotate, pw: size.w, ph: size.h, ...box };
    if (ed.draw === "redact") ed.add({ ...base, kind: "redact" });
    else if (ed.draw === "highlight") ed.add({ ...base, kind: "rect", role: "highlight", fill: "#fde047", stroke: null, opacity: 0.45 });
    else if (ed.draw === "whiteout") ed.add({ ...base, kind: "rect", role: "whiteout", fill: "#ffffff", stroke: null, opacity: 1 });
    else ed.add({ ...base, kind: "rect", role: "box", fill: null, stroke: "#dc2626", opacity: 1 });
  };

  const keys = (e: KeyboardEvent) => {
    const it = ed.items.find((x) => x.id === ed.active);
    if (!it || ed.editing) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      ed.remove(it.id);
    } else if (e.key === "Escape") ed.setActive(null);
    else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const step = e.shiftKey ? 0.02 : 0.004;
      const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
      const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
      ed.update(it.id, { x: clamp(it.x + dx, 0, 1 - it.w), y: clamp(it.y + dy, 0, 1 - it.h) });
    } else if (e.key === "Enter" && it.kind === "text") {
      e.preventDefault();
      ed.setEditing(it.id);
    }
  };

  const go = (i: number) => {
    ed.setPage(clamp(i, 0, pages.length - 1));
    ed.setActive(null);
    ed.setEditing(null);
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-center gap-2">
        <button type="button" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous page" className="press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken disabled:opacity-30">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="tabular min-w-[7rem] text-center text-[0.82rem] font-medium text-ink-2">
          Page {index + 1} of {pages.length}
        </span>
        <button type="button" onClick={() => go(index + 1)} disabled={index === pages.length - 1} aria-label="Next page" className="press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken disabled:opacity-30">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div ref={wrap} className="w-full">
        <div
          ref={stage}
          tabIndex={0}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={keys}
          aria-label={`Page ${index + 1}. Drag items to move them; Delete removes the selected one.`}
          className={`relative mx-auto touch-none overflow-hidden rounded-[3px] bg-white shadow-[0_2px_12px_rgb(16_24_40/0.18)] ring-1 ring-black/5 outline-none select-none focus-visible:ring-2 focus-visible:ring-accent ${ed.draw !== "none" ? "cursor-crosshair" : ""}`}
          style={{ width: W || "100%", height: H || undefined }}
        >
          {url ? <img src={url} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" /> : <div className="absolute inset-0 animate-pulse bg-sunken" />}
          {here.map((it) => {
            const on = ed.active === it.id;
            const stale = it.rotate !== page.rotate;
            return (
              <div
                key={it.id}
                data-item={it.id}
                onDoubleClick={() => it.kind === "text" && ed.setEditing(it.id)}
                className={`absolute ${ed.editing === it.id ? "cursor-text" : "cursor-move"} ${stale ? "opacity-40" : ""}`}
                style={{ left: `${it.x * 100}%`, top: `${it.y * 100}%`, width: `${it.w * 100}%`, height: `${it.h * 100}%` }}
              >
                <ItemView
                  it={it}
                  scale={scale}
                  editing={ed.editing === it.id}
                  onText={(text) => it.kind === "text" && ed.update(it.id, { text, ...textBox({ ...it, text }) })}
                />
                {on && (
                  <>
                    <div className="pointer-events-none absolute -inset-1 rounded-[3px] ring-2 ring-accent" />
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => ed.remove(it.id)}
                      aria-label="Remove"
                      className="press absolute -top-3.5 -right-3.5 flex h-6 w-6 items-center justify-center rounded-full bg-ink text-canvas shadow"
                    >
                      <X className="h-3 w-3" />
                    </button>
                    <span data-handle className="absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-white bg-accent shadow" />
                  </>
                )}
              </div>
            );
          })}
          {ghost && (
            <div
              className={`pointer-events-none absolute ${ed.draw === "redact" ? "bg-black/80" : ed.draw === "highlight" ? "bg-yellow-300/50" : ed.draw === "whiteout" ? "bg-white ring-1 ring-line" : "ring-2 ring-red-600"}`}
              style={{ left: `${ghost.x * 100}%`, top: `${ghost.y * 100}%`, width: `${ghost.w * 100}%`, height: `${ghost.h * 100}%` }}
            />
          )}
        </div>
      </div>

      <PageStrip index={index} onPick={go} />
    </div>
  );
}

function StripThumb({ item, active, marked, n, onPick }: { item: PageItem; active: boolean; marked: boolean; n: number; onPick(): void }) {
  const { ws } = useStudio();
  const [url, setUrl] = useState<string | null>(null);
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    let live = true;
    void ws.thumbnail(item.src, item.page, 160).then((u) => live && setUrl(u));
    return () => void (live = false);
  }, [item.src, item.page, ws.thumbnail]);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
  }, [active]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onPick}
      aria-label={`Page ${n}`}
      aria-current={active}
      className={`press relative flex h-20 w-16 shrink-0 items-center justify-center rounded-lg p-1 ${active ? "bg-accent-soft ring-2 ring-accent" : "hover:bg-sunken"}`}
    >
      {url ? (
        <m.img src={url} alt="" animate={{ rotate: item.rotate, scale: item.rotate % 180 ? 0.72 : 1 }} transition={{ duration: 0 }} className="max-h-full max-w-full rounded-[2px] bg-white shadow-sm ring-1 ring-black/5" />
      ) : (
        <span className="h-full w-full animate-pulse rounded bg-line/60" />
      )}
      <span className="tabular absolute bottom-0.5 left-1 text-[0.62rem] font-medium text-mute">{n}</span>
      {marked && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-accent ring-2 ring-surface" aria-label="has changes" />}
    </button>
  );
}

function PageStrip({ index, onPick }: { index: number; onPick(i: number): void }) {
  const { ws } = useStudio();
  const ed = useEditor();
  if (ws.pages.length < 2) return null;
  const marked = new Set(ed.items.map((it) => it.key));
  return (
    <div className="scrollbar-none -mx-1 mt-4 flex gap-1.5 overflow-x-auto px-1 py-1">
      {ws.pages.map((p, i) => (
        <StripThumb key={p.key} item={p} n={i + 1} active={i === index} marked={marked.has(p.key)} onPick={() => onPick(i)} />
      ))}
    </div>
  );
}
