import { Camera, Check, ClipboardCopy, Clapperboard, Copy, Download, ImagePlus, LayoutTemplate, Paintbrush, Pause, Play, Plus, Ratio, Redo2, Smartphone, Sun, Trash2, Type, Undo2, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ensureFonts } from "@/engine/fonts";
import { getStudio3D } from "@/engine/mockup/device3d";
import { exportClip, exportSize, exportStill, renderStill, toBlob, type ClipFormat, type StillFormat } from "@/engine/mockup/export";
import { acceptsMedia, addMedia, getMedia, onMedia } from "@/engine/mockup/media";
import { renderSlide, type Placed } from "@/engine/mockup/render";
import type { Slide } from "@/engine/mockup/types";
import { bytes, download } from "@/lib/format";
import { zipBlobs } from "@/lib/zip";
import { activeSlide, useMockup, type MockupTool } from "@/state/mockupStudio";
import { Slider } from "../pdf/panels/ui";
import Select from "../ui/Select";
import { AnimatePanel, BackgroundPanel, CameraPanel, CanvasPanel, DevicePanel, LayoutPanel, ScenePanel, TextPanel } from "./MockupPanels";

interface RailItem {
  id: MockupTool;
  label: string;
  hint: string;
  icon: LucideIcon;
  key: string;
}

/** grouped the way a mockup is made: what is shown, where it sits, the world around it, then words and motion */
const RAIL: RailItem[][] = [
  [
    { id: "device", label: "Device", hint: "Device, screen, shadow and angle", icon: Smartphone, key: "d" },
    { id: "layout", label: "Layout", hint: "Ready arrangements for one or more devices", icon: LayoutTemplate, key: "l" },
  ],
  [
    { id: "background", label: "Backdrop", hint: "Studio looks, moving shaders, gradients and photos", icon: Paintbrush, key: "b" },
    { id: "scene", label: "Scene", hint: "Cast shadows, light, shapes and watermark", icon: Sun, key: "s" },
    { id: "canvas", label: "Size", hint: "Canvas size for every network and store", icon: Ratio, key: "c" },
    { id: "camera", label: "Camera", hint: "Zoom, pan and tilt the whole scene", icon: Camera, key: "k" },
  ],
  [
    { id: "text", label: "Text", hint: "Headlines, captions and badges", icon: Type, key: "t" },
    { id: "animate", label: "Animate", hint: "Camera moves, entrances and video export", icon: Clapperboard, key: "a" },
  ],
];
const RAIL_FLAT = RAIL.flat();
const TITLE: Record<MockupTool, string> = {
  device: "Device",
  layout: "Layout",
  background: "Backdrop",
  scene: "Scene",
  canvas: "Canvas size",
  camera: "Camera",
  text: "Text",
  animate: "Animate",
};

type OutFormat = StillFormat | ClipFormat;
const isClip = (f: OutFormat): f is ClipFormat => f === "mp4" || f === "webm" || f === "gif";
const EXT: Record<OutFormat, string> = { png: "png", jpeg: "jpg", webp: "webp", mp4: "mp4", webm: "webm", gif: "gif" };

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const barBtn = "press flex h-8 items-center justify-center gap-1.5 rounded-lg text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30";
// a preview never needs more pixels than a large screen shows
const PREVIEW_MAX = 2400;

function useExternal(sub: (f: () => void) => () => void) {
  const [n, setN] = useState(0);
  useEffect(() => sub(() => setN((x) => x + 1)), [sub]);
  return n;
}

const mediaSub = (f: () => void) => onMedia(f);
const modelSub = (f: () => void) => getStudio3D().onReady(f);

function hitTest(placed: Placed[], x: number, y: number): Placed | null {
  // texts sit above devices, and later things above earlier ones
  const order = [...placed.filter((p) => p.kind === "text").reverse(), ...placed.filter((p) => p.kind === "item").reverse()];
  for (const p of order) {
    const a = (-p.rot * Math.PI) / 180;
    const dx = x - p.cx;
    const dy = y - p.cy;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (Math.abs(lx) <= p.w / 2 && Math.abs(ly) <= p.h / 2) return p;
  }
  return null;
}

function hasVideo(s: Slide) {
  return s.items.some((i) => getMedia(i.media)?.kind === "video") || (s.bg.kind === "image" && getMedia(s.bg.image)?.kind === "video");
}

export default function MockupStudio({ dragging }: { dragging: boolean }) {
  const slides = useMockup((s) => s.slides);
  const slide = useMockup((s) => activeSlide(s));
  const tool = useMockup((s) => s.tool);
  const setTool = useMockup((s) => s.setTool);
  const selected = useMockup((s) => s.selected);
  const select = useMockup((s) => s.select);
  const setItem = useMockup((s) => s.setItem);
  const setText = useMockup((s) => s.setText);
  const setSlide = useMockup((s) => s.setSlide);
  const placeMedia = useMockup((s) => s.placeMedia);
  const undo = useMockup((s) => s.undo);
  const redo = useMockup((s) => s.redo);
  const canUndo = useMockup((s) => s.past.length > 0);
  const canRedo = useMockup((s) => s.future.length > 0);
  const time = useMockup((s) => s.time);
  const setTime = useMockup((s) => s.setTime);
  const playing = useMockup((s) => s.playing);
  const setPlaying = useMockup((s) => s.setPlaying);
  const removeSelected = useMockup((s) => s.removeSelected);
  const duplicateSelected = useMockup((s) => s.duplicateSelected);
  const addSlide = useMockup((s) => s.addSlide);
  const removeSlide = useMockup((s) => s.removeSlide);
  const setActive = useMockup((s) => s.setActive);
  const reset = useMockup((s) => s.reset);

  const mediaTick = useExternal(mediaSub);
  const modelTick = useExternal(modelSub);
  const [fontsReady, setFontsReady] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const screenInput = useRef<HTMLInputElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const inverse = useRef<DOMMatrix>(new DOMMatrix());
  const [dragKind, setDragKind] = useState<null | "move" | "scale" | "rotate">(null);
  const [format, setFormat] = useState<OutFormat>("png");
  const [scale, setScale] = useState(2);
  const [allSlides, setAllSlides] = useState(false);
  const [busy, setBusy] = useState<{ label: string; p: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ blob: Blob; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => void ensureFonts().then(() => setFontsReady(true)), []);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitK = box ? Math.max(0.01, Math.min((box.w - 48) / slide.w, (box.h - 48) / slide.h)) : 0;
  const cssW = slide.w * fitK;
  const cssH = slide.h * fitK;
  const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const pxK = Math.min(dpr, PREVIEW_MAX / Math.max(cssW, cssH, 1));
  const W = Math.max(2, Math.round(cssW * pxK));
  const H = Math.max(2, Math.round(cssH * pxK));

  const draw = useCallback(
    (t: number, live: boolean, quick: boolean) => {
      const c = view.current;
      if (!c || W < 4) return null;
      if (c.width !== W || c.height !== H) {
        c.width = W;
        c.height = H;
      }
      const r = renderSlide(c.getContext("2d")!, activeSlide(useMockup.getState()), W, H, { t, live, quick });
      inverse.current = r.inverse;
      return r.placed;
    },
    [W, H],
  );

  // a still redraw whenever anything it shows changes
  useEffect(() => {
    if (playing) return;
    const p = draw(time, false, dragKind !== null);
    if (p) setPlaced(p);
  }, [draw, slide, time, playing, mediaTick, modelTick, fontsReady, dragKind]);

  // playback runs the clip in a loop; clips on screens play along with it
  useEffect(() => {
    if (!playing) return;
    const dur = slide.anim.duration;
    const vids = [...new Set(slide.items.map((i) => getMedia(i.media)).filter((m) => m?.el instanceof HTMLVideoElement))].map((m) => m!.el as HTMLVideoElement);
    vids.forEach((v) => void v.play().catch(() => {}));
    let raf = 0;
    const t0 = performance.now() - time * 1000;
    let lastSync = 0;
    const tick = (now: number) => {
      const t = ((now - t0) / 1000) % dur;
      draw(t, true, false);
      if (now - lastSync > 120) {
        lastSync = now;
        setTime(t);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      vids.forEach((v) => v.pause());
    };
  }, [playing, draw, slide]);

  // a paused clip shows the frame under the playhead
  useEffect(() => {
    if (playing) return;
    for (const i of slide.items) {
      const m = getMedia(i.media);
      if (m?.el instanceof HTMLVideoElement && m.duration) {
        const v = m.el;
        const want = time % m.duration;
        if (Math.abs(v.currentTime - want) > 0.04) {
          v.currentTime = want;
          v.addEventListener("seeked", () => draw(time, false, false), { once: true });
        }
      }
    }
  }, [time, playing, slide, draw]);

  const importFiles = useCallback(
    async (files: File[], to: "screen" | "bg" = "screen") => {
      setError(null);
      for (const f of files.filter(acceptsMedia)) {
        try {
          const m = await addMedia(f);
          if (to === "bg") setSlide((s) => ({ bg: { ...s.bg, kind: "image", image: m.id } }));
          else placeMedia(m.id);
        } catch (e) {
          setError((e as Error).message);
        }
      }
    },
    [placeMedia, setSlide],
  );

  // files dropped anywhere on the page arrive through the app, which hands them here
  useEffect(() => {
    const onDrop = (e: Event) => void importFiles((e as CustomEvent<File[]>).detail);
    window.addEventListener("ac-mockup-files", onDrop);
    const onPaste = (e: ClipboardEvent) => {
      if (typing(e.target)) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) {
        e.preventDefault();
        void importFiles(files);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("ac-mockup-files", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [importFiles]);

  const toCanvas = (e: { clientX: number; clientY: number }) => {
    const r = view.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  const startDrag = (e: ReactPointerEvent, kind: "move" | "scale" | "rotate", target: Placed) => {
    e.preventDefault();
    e.stopPropagation();
    const st = useMockup.getState();
    const s = activeSlide(st);
    const it = s.items.find((i) => i.id === target.id);
    const tx = s.texts.find((t) => t.id === target.id);
    if (!it && !tx) return;
    const p0 = toCanvas(e);
    // a device lives under the camera, a text above it
    const local = (p: { x: number; y: number }) => (it ? inverse.current.transformPoint(new DOMPoint(p.x, p.y)) : new DOMPoint(p.x, p.y));
    const l0 = local(p0);
    const d0 = Math.hypot(p0.x - target.cx, p0.y - target.cy);
    const a0 = Math.atan2(p0.y - target.cy, p0.x - target.cx);
    const orig = it ? { x: it.x, y: it.y, size: it.size, rot: it.rotate } : { x: tx!.x, y: tx!.y, size: tx!.size, rot: tx!.rotate };
    const key = `${kind}-${target.id}-${Date.now()}`;
    setDragKind(kind);
    const move = (ev: PointerEvent) => {
      const p = toCanvas(ev);
      let patch: Record<string, number>;
      if (kind === "move") {
        const l = local(p);
        let x = orig.x + (l.x - l0.x) / W;
        let y = orig.y + (l.y - l0.y) / H;
        // the centre lines pull a little, so a device lands exactly in the middle
        if (!ev.altKey) {
          if (Math.abs(x - 0.5) < 0.012) x = 0.5;
          if (Math.abs(y - 0.5) < 0.012) y = 0.5;
        }
        patch = { x, y };
      } else if (kind === "scale") {
        const k = Math.hypot(p.x - target.cx, p.y - target.cy) / Math.max(1, d0);
        patch = { size: Math.max(0.02, orig.size * k) };
      } else {
        let r = orig.rot + ((Math.atan2(p.y - target.cy, p.x - target.cx) - a0) * 180) / Math.PI;
        r = ((r + 540) % 360) - 180;
        if (ev.shiftKey) r = Math.round(r / 15) * 15;
        patch = { rotate: r };
      }
      if (it) setItem(it.id, patch, key);
      else setText(tx!.id, patch, key);
    };
    const up = () => {
      setDragKind(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const onStageDown = (e: ReactPointerEvent) => {
    if (e.button !== 0 || !view.current) return;
    const p = toCanvas(e);
    const hit = hitTest(placed, p.x, p.y);
    if (!hit) return select(null);
    select(hit.id);
    if (hit.kind === "text" && tool !== "text" && tool !== "animate") setTool("text");
    if (hit.kind === "item" && tool === "text") setTool("device");
    startDrag(e, "move", hit);
  };

  const onStageDouble = (e: React.MouseEvent) => {
    const p = toCanvas(e);
    const hit = hitTest(placed, p.x, p.y);
    if (hit?.kind === "item") screenInput.current?.click();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      const st = useMockup.getState();
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && k === "y") {
        e.preventDefault();
        redo();
      } else if (mod && k === "d") {
        e.preventDefault();
        duplicateSelected();
      } else if (mod) {
        return;
      } else if (e.key === " " && !e.repeat) {
        e.preventDefault();
        setPlaying(!st.playing);
      } else if ((e.key === "Delete" || e.key === "Backspace") && st.selected) {
        e.preventDefault();
        removeSelected();
      } else if (e.key === "Escape") select(null);
      else if (e.key.startsWith("Arrow") && st.selected) {
        e.preventDefault();
        const step = e.shiftKey ? 0.02 : 0.003;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        const s = activeSlide(st);
        if (s.items.some((i) => i.id === st.selected)) setItem(st.selected, (i) => ({ x: i.x + dx, y: i.y + dy }), `nudge-${st.selected}`);
        else setText(st.selected, (t) => ({ x: t.x + dx, y: t.y + dy }), `nudge-${st.selected}`);
      } else if (!e.repeat && !e.altKey) {
        const r = RAIL_FLAT.find((x) => x.key === k);
        if (r) setTool(r.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, duplicateSelected, removeSelected, select, setItem, setText, setPlaying, setTool]);

  // a change makes a shown result stale
  useEffect(() => setDone(null), [slides, format, scale]);

  const animated = slide.anim.move !== "none" || slide.anim.keys.length > 1 || Object.values(slide.anim.enter).some((e) => e.kind !== "none") || slide.anim.scroll || hasVideo(slide);
  const [ew, eh] = exportSize(slide, scale);
  const stem = (i: number) => `mockup${slides.length > 1 ? `-${i + 1}` : ""}`;

  const save = async () => {
    setError(null);
    setDone(null);
    const list = allSlides && slides.length > 1 ? slides : [slide];
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      const files: { name: string; blob: Blob }[] = [];
      for (const [n, s] of list.entries()) {
        const i = slides.indexOf(s);
        const label = list.length > 1 ? `Slide ${n + 1} of ${list.length}` : isClip(format) ? "Rendering video" : "Rendering";
        setBusy({ label, p: n / list.length });
        const blob = isClip(format)
          ? await exportClip(s, { format, scale, fps: s.anim.fps, signal: ctrl.signal, onProgress: (p) => setBusy({ label, p: (n + p) / list.length }) })
          : await exportStill(s, format, scale);
        files.push({ name: `${stem(i)}.${EXT[format]}`, blob });
      }
      const out = files.length === 1 ? files[0]! : { name: "mockups.zip", blob: await zipBlobs(files) };
      download(out.blob, out.name);
      setDone(out);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message || "The export did not finish.");
    } finally {
      setBusy(null);
      abort.current = null;
    }
  };

  const copy = async () => {
    setError(null);
    try {
      // the clipboard holds a promise, so safari keeps the click's permission while the picture renders
      await navigator.clipboard.write([new ClipboardItem({ "image/png": renderStill(slide, Math.min(scale, 2)).then((c) => toBlob(c, "png")) })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("Your browser did not allow copying the image. Save it instead.");
    }
  };

  const selPlaced = placed.find((p) => p.id === selected);
  const k = cssW / W;
  const wide = "min(110rem, calc(100vw - 2rem))";
  const emptyScreens = slide.items.length > 0 && slide.items.every((i) => !i.media);
  const railItem = RAIL_FLAT.find((r) => r.id === tool)!;

  return (
    <section
      className={`surface flex flex-col overflow-clip rounded-[1.6rem] lg:h-[max(40rem,calc(100dvh-6.5rem))] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
      style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}
      aria-label="Mockup studio"
    >
      <input ref={screenInput} type="file" accept="image/*,video/*,.heic,.heif" multiple hidden onChange={(e) => (e.target.files && void importFiles([...e.target.files]), (e.target.value = ""))} />
      <input ref={bgInput} type="file" accept="image/*,video/*,.heic,.heif" hidden onChange={(e) => (e.target.files && void importFiles([...e.target.files], "bg"), (e.target.value = ""))} />
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-line px-3 py-2 sm:px-4">
        <p className="min-w-0 flex-1 truncate text-[0.82rem] font-medium text-ink-2">
          {slides.length > 1 && (
            <span className="tabular mr-1.5 text-faint">
              {slides.indexOf(slide) + 1}/{slides.length}
            </span>
          )}
          <span className="text-ink">Mockup</span>
          <span className="tabular ml-2 text-faint">
            {slide.w} × {slide.h}
          </span>
        </p>
        <div className="flex items-center">
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={`${barBtn} w-8`}>
            <Undo2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className={`${barBtn} w-8`}>
            <Redo2 className="h-4 w-4" />
          </button>
          <span className="mx-1.5 h-5 w-px bg-line" />
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"} title="Play the clip (Space)" className={`${barBtn} px-2.5 ${playing ? "bg-accent-soft text-accent" : ""}`}>
            {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{playing ? "Pause" : "Play"}</span>
          </button>
          <span className="mx-1.5 h-5 w-px bg-line" />
          <button type="button" onClick={() => screenInput.current?.click()} className={`${barBtn} px-2.5`}>
            <ImagePlus className="h-3.5 w-3.5" /> Add media
          </button>
          <button type="button" onClick={reset} className={`${barBtn} px-2.5 text-mute`}>
            Start over
          </button>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-rows-[auto_auto_auto] lg:grid-cols-[4.75rem_minmax(0,1fr)_22rem] lg:grid-rows-1">
        <nav aria-label="Tools" className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line p-2 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
          {RAIL.map((group, g) => (
            <div key={g} className={`flex gap-1 lg:flex-col ${g ? "border-l border-line pl-1 lg:mt-1 lg:border-t lg:border-l-0 lg:pt-1.5 lg:pl-0" : ""}`}>
              {group.map((r) => {
                const on = r.id === tool;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setTool(r.id)}
                    aria-pressed={on}
                    title={`${r.hint} (${r.key.toUpperCase()})`}
                    className={`press flex w-[3.75rem] shrink-0 flex-col items-center gap-1 rounded-xl py-2 text-[0.66rem] font-medium transition-colors ${on ? "bg-accent-soft text-accent" : "text-mute hover:bg-sunken hover:text-ink"}`}
                  >
                    <r.icon className="h-[18px] w-[18px]" strokeWidth={on ? 2.1 : 1.8} />
                    {r.label}
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div className="studio-stage relative h-[min(62vh,34rem)] min-h-0 lg:h-auto lg:flex-1">
            <div ref={viewport} className="absolute inset-0 flex items-center justify-center overflow-hidden">
              <div
                className={`checker relative shrink-0 shadow-[0_10px_40px_-12px_rgb(0_0_0/0.45)] ${dragKind === "move" ? "cursor-grabbing" : "cursor-default"}`}
                style={{ width: cssW || undefined, height: cssH || undefined }}
                onPointerDown={onStageDown}
                onDoubleClick={onStageDouble}
              >
                <canvas ref={view} className="block h-full w-full" role="img" aria-label="Mockup preview" />
                {selPlaced && !playing && (
                  <div
                    className="pointer-events-none absolute rounded-[3px] outline-[1.5px] outline-accent outline-dashed"
                    style={{ left: (selPlaced.cx - selPlaced.w / 2) * k, top: (selPlaced.cy - selPlaced.h / 2) * k, width: selPlaced.w * k, height: selPlaced.h * k, transform: `rotate(${selPlaced.rot}deg)` }}
                  >
                    <span
                      role="slider"
                      aria-label="Resize"
                      aria-valuenow={0}
                      onPointerDown={(e) => startDrag(e, "scale", selPlaced)}
                      className="pointer-events-auto absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-accent bg-surface shadow"
                    />
                    <span
                      role="slider"
                      aria-label="Rotate"
                      aria-valuenow={0}
                      onPointerDown={(e) => startDrag(e, "rotate", selPlaced)}
                      className="pointer-events-auto absolute -top-7 left-1/2 h-4 w-4 -translate-x-1/2 cursor-grab rounded-full border-2 border-accent bg-surface shadow"
                    />
                  </div>
                )}
              </div>
            </div>
            {emptyScreens && !busy && (
              <button
                type="button"
                onClick={() => screenInput.current?.click()}
                className="press absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-surface/90 px-4 py-2 text-[0.8rem] font-medium text-ink shadow-[0_6px_24px_-8px_rgb(0_0_0/0.4)] ring-1 ring-line backdrop-blur"
              >
                <ImagePlus className="h-4 w-4 text-accent" />
                Drop a screenshot or video, paste one, or click to choose
              </button>
            )}
          </div>

          {(tool === "animate" || playing || animated) && <Timeline />}

          <ul className="scrollbar-none flex gap-2 overflow-x-auto border-t border-line px-3 py-2.5" aria-label="Slides">
            {slides.map((s, i) => (
              <li key={s.id} className="group relative shrink-0">
                <button
                  type="button"
                  onClick={() => setActive(s.id)}
                  aria-current={s.id === slide.id}
                  aria-label={`Slide ${i + 1}`}
                  className={`press block h-14 overflow-hidden rounded-lg bg-sunken ring-offset-2 ring-offset-surface ${s.id === slide.id ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-faint"}`}
                  style={{ width: Math.round((56 * s.w) / s.h) }}
                >
                  <SlideThumb slide={s} tick={mediaTick + modelTick + (fontsReady ? 1 : 0)} />
                </button>
                {slides.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSlide(s.id)}
                    aria-label={`Remove slide ${i + 1}`}
                    className="press absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                  >
                    <Trash2 className="h-2.5 w-2.5" strokeWidth={2.5} />
                  </button>
                )}
              </li>
            ))}
            <li className="flex shrink-0 gap-1.5">
              <button type="button" onClick={() => addSlide(false)} title="New slide with the same backdrop" aria-label="New slide" className="press flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-line text-faint hover:border-faint hover:text-ink">
                <Plus className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => addSlide(true)} title="Duplicate this slide" aria-label="Duplicate slide" className="press flex h-14 w-14 items-center justify-center rounded-lg border border-dashed border-line text-faint hover:border-faint hover:text-ink">
                <Copy className="h-4 w-4" />
              </button>
            </li>
          </ul>
        </div>

        <aside className="flex min-h-0 flex-col border-t border-line bg-canvas/40 lg:border-t-0 lg:border-l" aria-label={railItem.label}>
          <div className="flex items-baseline gap-2 px-4 pt-4 pb-1">
            <h2 className="text-[0.98rem] font-semibold tracking-[-0.01em] text-ink">{TITLE[tool]}</h2>
            <kbd className="ml-auto rounded bg-sunken px-1.5 text-[0.66rem] font-semibold text-faint">{railItem.key.toUpperCase()}</kbd>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {tool === "device" && <DevicePanel onPick={() => screenInput.current?.click()} />}
            {tool === "layout" && <LayoutPanel />}
            {tool === "background" && <BackgroundPanel onPickImage={() => bgInput.current?.click()} />}
            {tool === "scene" && <ScenePanel />}
            {tool === "canvas" && <CanvasPanel />}
            {tool === "camera" && <CameraPanel />}
            {tool === "text" && <TextPanel />}
            {tool === "animate" && <AnimatePanel />}
          </div>

          <div className="border-t border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <Select value={format} onChange={(e) => setFormat(e.target.value as OutFormat)} aria-label="Format" className="flex-1">
                <optgroup label="Image">
                  <option value="png">PNG</option>
                  <option value="jpeg">JPG</option>
                  <option value="webp">WebP</option>
                </optgroup>
                <optgroup label="Video">
                  <option value="mp4">MP4</option>
                  <option value="webm">WebM</option>
                  <option value="gif">GIF</option>
                </optgroup>
              </Select>
              <Select value={String(scale)} onChange={(e) => setScale(Number(e.target.value))} aria-label="Size" className="flex-1">
                {[0.5, 1, 2, 3, 4].map((s) => {
                  const [w, h] = exportSize(slide, s);
                  return (
                    <option key={s} value={s}>
                      {s}× ({w} × {h})
                    </option>
                  );
                })}
              </Select>
            </div>
            {slides.length > 1 && (
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-[0.78rem] text-ink-2">
                <input type="checkbox" checked={allSlides} onChange={(e) => setAllSlides(e.target.checked)} className="accent-[var(--color-accent)]" />
                Every slide, in a ZIP
              </label>
            )}
            <p className="tabular mt-1.5 text-[0.74rem] text-faint">
              {ew} × {eh} px{isClip(format) ? `, ${slide.anim.duration} s at ${format === "gif" ? Math.min(25, slide.anim.fps) : slide.anim.fps} fps` : ""}
              {isClip(format) && !animated && ". Nothing moves yet: pick a camera move or entrance in Animate."}
            </p>
            <div className="mt-2.5 flex gap-2">
              {busy ? (
                <button type="button" onClick={() => abort.current?.abort()} className="press relative flex h-11 flex-1 items-center justify-center overflow-hidden rounded-xl bg-sunken text-[0.86rem] font-medium text-ink-2">
                  <span className="absolute inset-y-0 left-0 bg-accent/20 transition-[width] duration-200" style={{ width: `${busy.p * 100}%` }} />
                  <span className="tabular relative">
                    {busy.label} {Math.round(busy.p * 100)}%, stop
                  </span>
                </button>
              ) : (
                <button type="button" onClick={() => void save()} className="press flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-[0.9rem] font-semibold text-accent-ink transition-opacity hover:opacity-90">
                  <Download className="h-4 w-4" />
                  {isClip(format) ? "Save video" : allSlides && slides.length > 1 ? `Save ${slides.length} images` : "Save image"}
                </button>
              )}
              <button type="button" onClick={() => void copy()} disabled={Boolean(busy)} aria-label="Copy to clipboard" title="Copy as PNG, to paste anywhere" className="press flex h-11 w-11 items-center justify-center rounded-xl bg-sunken text-ink-2 hover:text-ink disabled:opacity-40">
                {copied ? <Check className="h-4 w-4 text-ok" /> : <ClipboardCopy className="h-4 w-4" />}
              </button>
            </div>
            {error && (
              <p className="mt-2 rounded-lg bg-bad-soft px-3 py-2 text-[0.78rem] text-bad" role="alert">
                {error}
              </p>
            )}
            {done && !busy && (
              <div className="tabular mt-2 flex items-center gap-1.5 text-[0.76rem] text-ink-2" role="status">
                <Check className="h-3.5 w-3.5 text-ok" strokeWidth={3} />
                <span className="min-w-0 flex-1 truncate">
                  Saved {done.name}, {bytes(done.blob.size)}
                </span>
                <button type="button" onClick={() => download(done.blob, done.name)} className="press shrink-0 font-medium text-accent hover:underline">
                  Again
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}

function Timeline() {
  const slide = useMockup((s) => activeSlide(s));
  const time = useMockup((s) => s.time);
  const setTime = useMockup((s) => s.setTime);
  const playing = useMockup((s) => s.playing);
  const setPlaying = useMockup((s) => s.setPlaying);
  return (
    <div className="flex items-center gap-3 border-t border-line px-3 py-2">
      <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"} className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent text-accent-ink">
        {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="ml-0.5 h-3.5 w-3.5" />}
      </button>
      <div className="min-w-0 flex-1">
        <Slider label="Playhead" min={0} max={slide.anim.duration} step={1 / slide.anim.fps} value={Math.min(time, slide.anim.duration)} onChange={(v) => (setPlaying(false), setTime(v))} format={(v) => `${v.toFixed(1)} s`} />
      </div>
    </div>
  );
}

function SlideThumb({ slide, tick }: { slide: Slide; tick: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const key = useMemo(() => JSON.stringify(slide), [slide]);
  useEffect(() => {
    // thumbnails trail the edit a little, so dragging stays smooth
    const t = setTimeout(() => {
      const c = ref.current;
      if (!c) return;
      const h = 112;
      const w = Math.max(2, Math.round((h * slide.w) / slide.h));
      c.width = w;
      c.height = h;
      renderSlide(c.getContext("2d")!, slide, w, h, { t: 0, quick: true });
    }, 350);
    return () => clearTimeout(t);
  }, [key, tick]);
  return <canvas ref={ref} className="block h-full w-full" aria-hidden />;
}

