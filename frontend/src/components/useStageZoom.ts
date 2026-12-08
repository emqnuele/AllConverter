import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

const MIN_ZOOM = 0.2;

const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

export interface StageZoom {
  /** 1 is the fitted size; the stage multiplies its fitted css size by this */
  zoom: number;
  /** the share of the picture's real pixels shown per css pixel, for the readout */
  pct: number;
  zoomed: boolean;
  /** zooms to a factor of the fitted size, keeping the point under `at` (client coordinates) where it was */
  zoomTo(z: number, at?: { x: number; y: number }): void;
  fit(): void;
  /** fit when zoomed, the real pixels when fitted */
  toggle(): void;
  panning: boolean;
  /** space held, where space pans */
  grabbing: boolean;
  /** on the scrolling viewport */
  onPointerDownCapture(e: ReactPointerEvent): void;
  /** the ref for the scrolling viewport: the listeners attach once it mounts, which can be after the editor */
  ref(el: HTMLDivElement | null): void;
  /** classes and style for the scrolling viewport */
  viewportClass: string;
  viewportStyle: { touchAction: "none" | "pan-y" };
}

/** stage zoom by css size inside a scrolling viewport, not a transform, so overlays that measure themselves keep working */
export function useStageZoom(
  viewport: RefObject<HTMLDivElement | null>,
  { fitPct, maxPct = 8, panWithSpace = false, resetKey }: { fitPct: number; maxPct?: number; panWithSpace?: boolean; resetKey?: unknown },
): StageZoom {
  const [zoom, setZoom] = useState(1);
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [panning, setPanning] = useState(false);
  const [spaceDown, setSpaceDown] = useState(false);
  const anchor = useRef<{ fx: number; fy: number; mx: number; my: number } | null>(null);
  const maxZoom = Math.max(1, maxPct / Math.max(1e-6, fitPct));
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  const zoomTo = (z: number, at?: { x: number; y: number }) => {
    const el = viewport.current;
    const next = Math.min(maxZoom, Math.max(MIN_ZOOM, z));
    if (el) {
      const bb = el.getBoundingClientRect();
      const mx = at ? at.x - bb.left : bb.width / 2;
      const my = at ? at.y - bb.top : bb.height / 2;
      // the point of the stage under the pointer, kept there once the stage has its new size
      anchor.current = { fx: (el.scrollLeft + mx) / el.scrollWidth, fy: (el.scrollTop + my) / el.scrollHeight, mx, my };
    }
    zoomRef.current = next;
    setZoom(next);
  };
  const zoomToRef = useRef(zoomTo);
  zoomToRef.current = zoomTo;

  useLayoutEffect(() => {
    const el = viewport.current;
    const a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    el.scrollLeft = a.fx * el.scrollWidth - a.mx;
    el.scrollTop = a.fy * el.scrollHeight - a.my;
  }, [zoom, viewport]);

  useEffect(() => {
    setZoom(1);
    zoomRef.current = 1;
  }, [resetKey]);

  // the wheel listener has to be active to stop the page from zooming; react's onWheel is passive
  useEffect(() => {
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoomToRef.current(zoomRef.current * Math.exp(-e.deltaY * 0.01), { x: e.clientX, y: e.clientY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [el]);

  // two fingers on a touch screen: their spread zooms, their middle pans
  useEffect(() => {
    if (!el) return;
    const touches = new Map<number, { x: number; y: number }>();
    let start: { d: number; zoom: number; mid: { x: number; y: number }; sl: number; st: number } | null = null;
    const pair = () => {
      const [a, b] = [...touches.values()];
      return { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), mid: { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 } };
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "touch") return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        const p = pair();
        start = { d: Math.max(1, p.d), zoom: zoomRef.current, mid: p.mid, sl: el.scrollLeft, st: el.scrollTop };
        // the second finger turns a stroke or a drag into a pinch
        e.stopPropagation();
      }
    };
    const move = (e: PointerEvent) => {
      if (!touches.has(e.pointerId)) return;
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (!start || touches.size !== 2) return;
      e.preventDefault();
      const p = pair();
      el.scrollLeft = start.sl - (p.mid.x - start.mid.x);
      el.scrollTop = start.st - (p.mid.y - start.mid.y);
      const next = start.zoom * (p.d / start.d);
      if (Math.abs(next - zoomRef.current) > 0.01) zoomToRef.current(next, p.mid);
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) start = null;
    };
    el.addEventListener("pointerdown", down, { capture: true });
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      el.removeEventListener("pointerdown", down, { capture: true });
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [el]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && (e.key === "=" || e.key === "+")) {
        e.preventDefault();
        zoomToRef.current(zoomRef.current * 1.25);
      } else if (mod && e.key === "-") {
        e.preventDefault();
        zoomToRef.current(zoomRef.current / 1.25);
      } else if (mod && e.key === "0") {
        e.preventDefault();
        zoomToRef.current(1);
      } else if (panWithSpace && !mod && e.key === " " && !e.repeat) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const onUp = (e: KeyboardEvent) => e.key === " " && setSpaceDown(false);
    const onBlur = () => setSpaceDown(false);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [panWithSpace]);

  const zoomed = zoom > 1.001;

  const onPointerDownCapture = (e: ReactPointerEvent) => {
    if (e.pointerType === "touch") return;
    const margin = e.target === e.currentTarget || (e.target as HTMLElement).dataset.panSurface !== undefined;
    if (!zoomed || !(e.button === 1 || (spaceDown && e.button === 0) || (margin && e.button === 0))) return;
    e.preventDefault();
    e.stopPropagation();
    const el = viewport.current!;
    const sx = e.clientX + el.scrollLeft;
    const sy = e.clientY + el.scrollTop;
    setPanning(true);
    const move = (ev: PointerEvent) => {
      el.scrollLeft = sx - ev.clientX;
      el.scrollTop = sy - ev.clientY;
    };
    const up = () => {
      setPanning(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  return {
    ref: (node: HTMLDivElement | null) => {
      (viewport as { current: HTMLDivElement | null }).current = node;
      setEl(node);
    },
    zoom,
    pct: fitPct * zoom,
    zoomed,
    zoomTo,
    fit: () => zoomTo(1),
    toggle: () => (Math.abs(zoom - 1) < 0.01 ? zoomTo(1 / fitPct) : zoomTo(1)),
    panning,
    grabbing: spaceDown && zoomed,
    onPointerDownCapture,
    viewportClass: `${zoomed ? "overflow-auto" : "overflow-hidden"} ${panning ? "cursor-grabbing" : spaceDown && zoomed ? "cursor-grab" : ""}`,
    viewportStyle: { touchAction: zoomed ? "none" : "pan-y" },
  };
}

/** The size the stage's inner wrapper needs so a zoomed stage scrolls with its margin on every side. */
export function scrollArea(cssW: number, cssH: number, box: { w: number; h: number } | null, pad: number): { width?: number; height?: number } {
  return {
    width: box && cssW + pad > box.w ? cssW + pad : undefined,
    height: box && cssH + pad > box.h ? cssH + pad : undefined,
  };
}
