import { AnimatePresence, m } from "motion/react";
import { CloseButton, SaveButton, ZoomControls } from "../StudioBits";
import { useStageZoom } from "../useStageZoom";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ClipboardCopy,
  Clapperboard,
  Copy,
  Download,
  Film,
  Image as ImageIcon,
  ImagePlus,
  LayoutTemplate,
  Paintbrush,
  Pause,
  Play,
  Plus,
  Redo2,
  Rotate3d,
  Smartphone,
  Sun,
  Trash2,
  Type,
  Undo2,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { ensureFonts } from "@/engine/fonts";
import { DEFAULT_BG, RATIOS, ratioOf } from "@/engine/mockup/defaults";
import { buildTemplate } from "@/engine/mockup/templates";
import { dropProject } from "@/engine/projects";
import { getStudio3D, modelDef } from "@/engine/mockup/device3d";
import { exportClip, exportShow, exportSize, exportStill, renderStill, toBlob, type ClipFormat, type StillFormat } from "@/engine/mockup/export";
import { frameDef } from "@/engine/mockup/frames";
import { acceptsMedia, addMedia, getMedia, onMedia, type Media } from "@/engine/mockup/media";
import { renderSlide, type Placed } from "@/engine/mockup/render";
import { renderShow, showPlan } from "@/engine/mockup/show";
import type { Slide } from "@/engine/mockup/types";
import { bytes, download } from "@/lib/format";
import { navigate } from "@/lib/router";
import { zipBlobs } from "@/lib/zip";
import { useMockupLaunch } from "@/state/mockupLaunch";
import { activeSlide, restoreMockup, useMockup, type MockupTool } from "@/state/mockupStudio";
import { useVideoStudio } from "@/state/videoStudio";
import NextSteps from "../NextSteps";
import { AngleStrip } from "./AngleStrip";
import { Popover, Rail, type ToolDef } from "./kit";
import { BackdropTab, DeviceTab, SceneTab, TextTab } from "./LeftPanels";
import { SPRING, reducedMotion, registerCrossfade } from "./motion";
import { angleRange, canTurnFully, wrap } from "./previews";
import { MotionTab } from "./MotionPanel";
import { AngleTab, LayoutTab } from "./RightPanels";
import { Thumb } from "./Thumb";
import { Timeline } from "./Timeline";

/** grouped the way a mockup is made: the thing itself, the world around it, then the story it tells */
const GROUPS: { label: string; tools: ToolDef<MockupTool>[] }[] = [
  {
    label: "Object",
    tools: [
      { id: "device", label: "Device", blurb: "The device, its screen and finish", icon: Smartphone, key: "d" },
      { id: "angle", label: "Angle", blurb: "Turn it in 3D or pick a ready angle", icon: Rotate3d, key: "a" },
      { id: "layout", label: "Layout", blurb: "Where the devices sit and how big", icon: LayoutTemplate, key: "l" },
    ],
  },
  {
    label: "World",
    tools: [
      { id: "backdrop", label: "Backdrop", blurb: "Studio light, motion, colour or a photo", icon: Paintbrush, key: "b" },
      { id: "scene", label: "Scene", blurb: "Light, cast shadows, shapes and a watermark", icon: Sun, key: "s" },
    ],
  },
  {
    label: "Story",
    tools: [
      { id: "text", label: "Text", blurb: "Headlines, captions and badges", icon: Type, key: "t" },
      { id: "motion", label: "Motion", blurb: "Framing, camera moves and entrances", icon: Clapperboard, key: "m" },
    ],
  },
];
const TOOLS = GROUPS.flatMap((g) => g.tools);
const ORDER = TOOLS.map((t) => t.id);

type OutFormat = StillFormat | ClipFormat;
const isClip = (f: OutFormat): f is ClipFormat => f === "mp4" || f === "webm" || f === "gif";
const EXT: Record<OutFormat, string> = { png: "png", jpeg: "jpg", webp: "webp", mp4: "mp4", webm: "webm", gif: "gif" };
const FORMATS: { id: OutFormat; label: string; video: boolean }[] = [
  { id: "png", label: "PNG", video: false },
  { id: "jpeg", label: "JPG", video: false },
  { id: "webp", label: "WebP", video: false },
  { id: "mp4", label: "MP4", video: true },
  { id: "webm", label: "WebM", video: true },
  { id: "gif", label: "GIF", video: true },
];

const SHAPE_NAME: Record<string, string> = { sphere: "Sphere", torus: "Torus", cube: "Cube", pill: "Pill", blob: "Blob", cone: "Cone", star: "Star", ring: "Ring", capsule: "Capsule", wave: "Wave" };
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
const barBtn = "press flex h-8 items-center justify-center gap-1.5 rounded-lg text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30";
const toolBtn = "press flex h-8 w-8 items-center justify-center rounded-lg text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30";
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
  // the order things are drawn in, top first: texts, shapes in front, devices, shapes behind
  const layer = (f: (p: Placed) => boolean) => placed.filter(f).reverse();
  const order = [...layer((p) => p.kind === "text"), ...layer((p) => p.kind === "shape" && Boolean(p.front)), ...layer((p) => p.kind === "item"), ...layer((p) => p.kind === "shape" && !p.front)];
  for (const p of order) {
    const a = (-p.rot * Math.PI) / 180;
    const dx = x - p.cx;
    const dy = y - p.cy;
    const lx = dx * Math.cos(a) - dy * Math.sin(a);
    const ly = dx * Math.sin(a) + dy * Math.cos(a);
    if (p.round) {
      const d = Math.hypot(lx, ly) / (p.w / 2);
      if (d <= 1 && d >= (p.hole ?? 0)) return p;
      continue;
    }
    if (Math.abs(lx) <= p.w / 2 && Math.abs(ly) <= p.h / 2) return p;
  }
  return null;
}

function hasVideo(s: Slide) {
  return s.items.some((i) => getMedia(i.media)?.kind === "video") || (s.bg.kind === "image" && getMedia(s.bg.image)?.kind === "video");
}

type DragKind = "move" | "scale" | "rotate" | "orbit";

type Draw = (t: number, live: boolean, quick: boolean) => Placed[] | null;

/** Keeps the canvas in step with the playhead; it alone re-renders as the clip plays, not the whole studio. */
function Playback(props: {
  draw: Draw;
  slide: Slide;
  slides: Slide[];
  showOn: boolean;
  duration: number;
  mediaTick: number;
  modelTick: number;
  fontsReady: boolean;
  dragKind: DragKind | null;
  onPlaced(p: Placed[]): void;
}) {
  const { draw, slide, slides, showOn, duration, mediaTick, modelTick, fontsReady, dragKind, onPlaced } = props;
  const time = useMockup((s) => s.time);
  const setTime = useMockup((s) => s.setTime);
  const playing = useMockup((s) => s.playing);

  // a still redraw whenever anything it shows changes
  useEffect(() => {
    if (playing) return;
    const p = draw(time, false, dragKind !== null);
    if (p) onPlaced(p);
  }, [draw, slide, slides, showOn, time, playing, mediaTick, modelTick, fontsReady, dragKind]);

  // playback runs the clip in a loop; clips on screens play along with it
  useEffect(() => {
    if (!playing) return;
    const vids = [...new Set(slide.items.map((i) => getMedia(i.media)).filter((m) => m?.el instanceof HTMLVideoElement))].map((m) => m!.el as HTMLVideoElement);
    vids.forEach((v) => void v.play().catch(() => {}));
    let raf = 0;
    const t0 = performance.now() - time * 1000;
    let lastSync = 0;
    const tick = (now: number) => {
      const t = ((now - t0) / 1000) % duration;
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
  }, [playing, draw, slide, slides, showOn]);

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

  return null;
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
  const setShape = useMockup((s) => s.setShape);
  const setSlide = useMockup((s) => s.setSlide);
  const placeMedia = useMockup((s) => s.placeMedia);
  const undo = useMockup((s) => s.undo);
  const redo = useMockup((s) => s.redo);
  const canUndo = useMockup((s) => s.past.length > 0);
  const canRedo = useMockup((s) => s.future.length > 0);
  const playing = useMockup((s) => s.playing);
  const setPlaying = useMockup((s) => s.setPlaying);
  const removeSelected = useMockup((s) => s.removeSelected);
  const duplicateSelected = useMockup((s) => s.duplicateSelected);
  const restack = useMockup((s) => s.restack);
  const addSlide = useMockup((s) => s.addSlide);
  const removeSlide = useMockup((s) => s.removeSlide);
  const showOn = useMockup((s) => s.show && s.slides.length > 1);
  const setActive = useMockup((s) => s.setActive);
  const reset = useMockup((s) => s.reset);
  const closeLaunch = useMockupLaunch((s) => s.close);
  // a fresh start goes back to the landing, where a device or a use is picked
  const startOver = () => {
    reset();
    // the landing reopens a saved project, so the old one has to be gone before it shows
    void dropProject("mockup").finally(() => {
      closeLaunch();
      window.scrollTo({ top: 0 });
    });
  };

  const mediaTick = useExternal(mediaSub);
  const modelTick = useExternal(modelSub);
  const [fontsReady, setFontsReady] = useState(false);
  const view = useRef<HTMLCanvasElement>(null);
  const ghost = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const screenInput = useRef<HTMLInputElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [placed, setPlaced] = useState<Placed[]>([]);
  const inverse = useRef<DOMMatrix>(new DOMMatrix());
  const [dragKind, setDragKind] = useState<DragKind | null>(null);
  const [format, setFormat] = useState<OutFormat>("png");
  const [scale, setScale] = useState(2);
  const [allSlides, setAllSlides] = useState(false);
  // several slides saved as video become one clip unless asked for separate files
  const [joined, setJoined] = useState(true);
  const [sending, setSending] = useState<number | null>(null);
  const [busy, setBusy] = useState<{ label: string; p: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ blob: Blob; name: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [sizeOpen, setSizeOpen] = useState(false);
  const exportBtn = useRef<HTMLButtonElement>(null);
  const sizeBtn = useRef<HTMLButtonElement>(null);
  const abort = useRef<AbortController | null>(null);

  // the inspector slides the way the rail moved, so the change reads as travel
  const prevTool = useRef(tool);
  const dir = ORDER.indexOf(tool) >= ORDER.indexOf(prevTool.current) ? 1 : -1;
  useEffect(() => void (prevTool.current = tool), [tool]);

  useEffect(() => {
    registerCrossfade(() => {
      const v = view.current;
      const g = ghost.current;
      if (!v || !g || reducedMotion()) return;
      g.width = v.width;
      g.height = v.height;
      g.getContext("2d")!.drawImage(v, 0, 0);
      g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: "cubic-bezier(0.22,1,0.36,1)" });
    });
    return () => registerCrossfade(null);
  }, []);

  useEffect(() => void ensureFonts().then(() => setFontsReady(true)), []);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // room is kept above for the selection toolbar and below for the orbit handle; the angle strip has its own padding
  // the show is framed like its first slide, as the one-video export is
  const frame = showOn ? slides[0]! : slide;
  const plan = showOn ? showPlan(slides) : null;
  // the bottom 84 pixels of the viewport are kept for the angle strip
  const fitK = box ? Math.max(0.01, Math.min((box.w - 64) / frame.w, (box.h - 84 - 110) / frame.h)) : 0;
  // below the desktop layout the stage is as tall as the canvas needs at full width, so a wide one leaves no empty band
  const fitH = box ? `${Math.max(256, Math.round(((box.w - 64) * frame.h) / frame.w + 110 + 84))}px` : undefined;
  const stageZoom = useStageZoom(viewport, { fitPct: fitK || 1, maxPct: 4, resetKey: frame.w / frame.h });
  const cssW = frame.w * fitK * stageZoom.zoom;
  const cssH = frame.h * fitK * stageZoom.zoom;
  const dpr = typeof window !== "undefined" ? Math.min(2, window.devicePixelRatio || 1) : 1;
  // zoomed in, the canvas gets more pixels so detail stays sharp, up to a cap that keeps playback smooth
  const pxK = Math.min(dpr, (PREVIEW_MAX * Math.min(1.6, Math.max(1, stageZoom.zoom))) / Math.max(cssW, cssH, 1));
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
      const st = useMockup.getState();
      if (st.show && st.slides.length > 1) {
        renderShow(c.getContext("2d")!, showPlan(st.slides).spans, W, H, t, { live, quick });
        return [];
      }
      const r = renderSlide(c.getContext("2d")!, activeSlide(st), W, H, { t, live, quick });
      inverse.current = r.inverse;
      return r.placed;
    },
    [W, H],
  );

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

  // the landing, or another tool, hands over a set-up and files before this code has loaded
  useEffect(() => {
    const { resume, preset } = useMockupLaunch.getState();
    const template = useMockupLaunch.getState().takeTemplate();
    if (template) {
      void (async () => {
        const media: Media[] = [];
        for (const f of template.files.filter(acceptsMedia)) {
          try {
            media.push(await addMedia(f));
          } catch (e) {
            setError((e as Error).message);
          }
        }
        useMockup.getState().applyTemplate(buildTemplate(template.id, template.ratio, media, DEFAULT_BG));
      })();
      return;
    }
    if (!resume) return useMockup.getState().applyPreset(preset);
    void restoreMockup().then((ok) => ok || useMockup.getState().applyPreset(preset));
  }, []);
  const launched = useMockupLaunch((s) => s.files);
  useEffect(() => {
    if (launched.length) void importFiles(useMockupLaunch.getState().take());
  }, [launched, importFiles]);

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

  const startDrag = (e: ReactPointerEvent, kind: DragKind, target: Placed) => {
    e.preventDefault();
    e.stopPropagation();
    const st = useMockup.getState();
    const s = activeSlide(st);
    const it = s.items.find((i) => i.id === target.id);
    const tx = s.texts.find((t) => t.id === target.id);
    const sh = s.fx.shapes.find((x) => x.id === target.id);
    if (!it && !tx && !sh) return;
    const p0 = toCanvas(e);
    const c0 = { x: e.clientX, y: e.clientY };
    // devices and shapes live under the camera, a text above it
    const local = (p: { x: number; y: number }) => (it || sh ? inverse.current.transformPoint(new DOMPoint(p.x, p.y)) : new DOMPoint(p.x, p.y));
    const l0 = local(p0);
    const d0 = Math.hypot(p0.x - target.cx, p0.y - target.cy);
    const a0 = Math.atan2(p0.y - target.cy, p0.x - target.cx);
    const orig = it ? { x: it.x, y: it.y, size: it.size, rot: it.rotate, rx: it.rx, ry: it.ry } : sh ? { x: sh.x, y: sh.y, size: sh.size, rot: sh.rotate, rx: 0, ry: 0 } : { x: tx!.x, y: tx!.y, size: tx!.size, rot: tx!.rotate, rx: 0, ry: 0 };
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
      } else if (kind === "orbit" && it) {
        // half a degree per screen pixel turns a phone round in a comfortable sweep
        const range = angleRange(it.device);
        let ry = orig.ry + (ev.clientX - c0.x) * 0.5;
        let rx = orig.rx + (ev.clientY - c0.y) * 0.5;
        if (ev.shiftKey) {
          ry = Math.round(ry / 15) * 15;
          rx = Math.round(rx / 15) * 15;
        }
        ry = canTurnFully(it.device) ? wrap(ry) : Math.max(-range.ry, Math.min(range.ry, ry));
        rx = Math.max(-range.rx, Math.min(range.rx, rx));
        patch = { rx, ry };
      } else {
        let r = orig.rot + ((Math.atan2(p.y - target.cy, p.x - target.cx) - a0) * 180) / Math.PI;
        r = ((r + 540) % 360) - 180;
        if (ev.shiftKey) r = Math.round(r / 15) * 15;
        patch = { rotate: r };
      }
      if (it) setItem(it.id, patch, key);
      else if (sh) setShape(sh.id, patch, key);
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
    if (hit.kind === "text") setTool("text");
    if (hit.kind === "shape") setTool("scene");
    if (hit.kind === "item" && (tool === "text" || tool === "scene")) setTool("device");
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
        else if (s.fx.shapes.some((x) => x.id === st.selected)) setShape(st.selected, (x) => ({ x: x.x + dx, y: x.y + dy }), `nudge-${st.selected}`);
        else setText(st.selected, (t) => ({ x: t.x + dx, y: t.y + dy }), `nudge-${st.selected}`);
      } else if (!e.repeat && !e.altKey) {
        const t = TOOLS.find((x) => x.key === k);
        if (t) setTool(t.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, duplicateSelected, removeSelected, select, setItem, setText, setShape, setPlaying, setTool]);

  // a change makes a shown result stale
  useEffect(() => setDone(null), [slides, format, scale]);

  const animated = slide.anim.move !== "none" || slide.anim.keys.length > 1 || slide.anim.focus.length > 0 || Object.values(slide.anim.act).some((a) => a !== "none") || Object.values(slide.anim.enter).some((e) => e.kind !== "none") || slide.anim.scroll || hasVideo(slide);
  // the stores take only their exact pixel sizes, so a store canvas is never scaled on the way out
  const storeSize = ratioOf(slide.ratio)?.group === "App stores" ? ratioOf(slide.ratio)! : null;
  const outScale = storeSize ? 1 : scale;
  const [ew, eh] = exportSize(slide, outScale);
  const joinedShow = isClip(format) && allSlides && joined && slides.length > 1;
  const base = storeSize ? slugify(storeSize.label) : "mockup";
  // numbered first so the files upload in slide order, then the headline so each is easy to find
  const stem = (i: number) => {
    if (slides.length < 2) return base;
    const words = slugify(slides[i]?.texts[0]?.text ?? "").split("-").slice(0, 6).join("-");
    return `${base}-${String(i + 1).padStart(2, "0")}${words ? `-${words}` : ""}`;
  };

  // a set made for a store goes out whole unless the visitor says otherwise
  const storeSet = Boolean(storeSize) && slides.length > 1;
  useEffect(() => {
    if (storeSet) setAllSlides(true);
  }, [storeSet]);

  const save = async () => {
    setError(null);
    setDone(null);
    const list = allSlides && slides.length > 1 ? slides : [slide];
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      if (isClip(format) && list.length > 1 && joined) {
        const label = `All ${list.length} slides`;
        setBusy({ label, p: 0 });
        const blob = await exportShow(list, { format, scale: outScale, fps: Math.max(...list.map((s) => s.anim.fps)), signal: ctrl.signal, onProgress: (p) => setBusy({ label, p }) });
        const out = { name: `presentation.${EXT[format]}`, blob };
        download(out.blob, out.name);
        setDone(out);
        return;
      }
      const files: { name: string; blob: Blob }[] = [];
      for (const [n, s] of list.entries()) {
        const i = slides.indexOf(s);
        const label = list.length > 1 ? `Slide ${n + 1} of ${list.length}` : isClip(format) ? "Rendering video" : "Rendering";
        setBusy({ label, p: n / list.length });
        const blob = isClip(format)
          ? await exportClip(s, { format, scale: outScale, fps: s.anim.fps, signal: ctrl.signal, onProgress: (p) => setBusy({ label, p: (n + p) / list.length }) })
          : await exportStill(s, format, outScale);
        files.push({ name: `${stem(i)}.${EXT[format]}`, blob });
      }
      const out = files.length === 1 ? files[0]! : { name: `${storeSize ? base : "mockups"}.zip`, blob: await zipBlobs(files) };
      download(out.blob, out.name);
      setDone(out);
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message || "The export did not finish.");
    } finally {
      setBusy(null);
      abort.current = null;
    }
  };

  // the clip goes over as an mp4 the video editor opens like any dropped file
  const sendToVideo = async () => {
    setError(null);
    const list = showOn ? slides : [slide];
    const first = list[0]!;
    // full hd is plenty for an edit and keeps the render quick
    const k = Math.max(0.5, Math.min(2, 1920 / Math.max(first.w, first.h)));
    const ctrl = new AbortController();
    abort.current = ctrl;
    setPlaying(false);
    setSending(0);
    try {
      const o = { format: "mp4" as const, scale: k, fps: Math.max(...list.map((s) => s.anim.fps)), signal: ctrl.signal, onProgress: (p: number) => setSending(p) };
      const blob = list.length > 1 ? await exportShow(list, o) : await exportClip(first, o);
      useVideoStudio.getState().load(new File([blob], list.length > 1 ? "presentation.mp4" : "mockup.mp4", { type: "video/mp4" }));
      navigate("/video");
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message || "The video could not be made.");
    } finally {
      setSending(null);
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
  const selItem = slide.items.find((i) => i.id === selected);
  const selText = slide.texts.find((t) => t.id === selected);
  const selShape = slide.fx.shapes.find((x) => x.id === selected);
  const k = cssW / W;
  const wide = "min(118rem, calc(100vw - 2rem))";
  const emptyScreens = slide.items.length > 0 && slide.items.every((i) => !i.media);
  const ratioDef = RATIOS.find((r) => r.id === slide.ratio);
  // plain ratios read best as numbers, named sizes by their name
  const ratioLabel = ratioDef ? (ratioDef.group === "Basic" ? ratioDef.id : ratioDef.label) : `${slide.w}×${slide.h}`;
  const selName = selItem ? (modelDef(selItem.device)?.label ?? frameDef(selItem.device)?.label ?? "Device") : selText ? "Text" : selShape ? SHAPE_NAME[selShape.kind] : "";
  const toolDef = TOOLS.find((t) => t.id === tool)!;
  const showStrip = Boolean(selItem) && !playing && !showOn && dragKind === null;

  return (
    <section
      className={`surface flex flex-col overflow-clip rounded-[1.6rem] lg:h-[max(42rem,calc(100dvh-6.5rem))] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
      style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}
      aria-label="Mockup studio"
    >
      <Playback
        draw={draw}
        slide={slide}
        slides={slides}
        showOn={showOn}
        duration={plan ? plan.duration : slide.anim.duration}
        mediaTick={mediaTick}
        modelTick={modelTick}
        fontsReady={fontsReady}
        dragKind={dragKind}
        onPlaced={setPlaced}
      />
      <input ref={screenInput} type="file" accept="image/*,video/*,.heic,.heif" multiple hidden onChange={(e) => (e.target.files && void importFiles([...e.target.files]), (e.target.value = ""))} />
      <input ref={bgInput} type="file" accept="image/*,video/*,.heic,.heif" hidden onChange={(e) => (e.target.files && void importFiles([...e.target.files], "bg"), (e.target.value = ""))} />

      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-line px-3 py-2 sm:px-4 lg:grid-cols-[1fr_auto_1fr]">
        <div className="scrollbar-none flex min-w-0 items-center gap-0.5 max-sm:overflow-x-auto sm:gap-1">
          {/* a saved project reopens on every visit, so a phone needs this way out too */}
          <CloseButton dirty={canUndo} onClose={startOver} className={barBtn} />
          <span className="mx-1 hidden h-5 w-px shrink-0 bg-line sm:block" />
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={`${barBtn} w-8`}>
            <Undo2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className={`${barBtn} w-8`}>
            <Redo2 className="h-4 w-4" />
          </button>
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
          {/* phones pinch to zoom, and the bar needs the room for export */}
          <span className="hidden sm:contents">
            <ZoomControls zoom={stageZoom} className={barBtn} compact />
          </span>
          <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
          <button type="button" onClick={() => screenInput.current?.click()} aria-label="Add media" className={`${barBtn} w-8 sm:w-auto sm:px-2.5`}>
            <ImagePlus className="h-4 w-4" /> <span className="hidden sm:inline">Add media</span>
          </button>
        </div>

        {/* the slides sit in the middle of the bar, like pages in a document */}
        <div className="order-last col-span-2 flex min-w-0 items-center justify-center gap-1 lg:order-none lg:col-span-1">
          <ul className="scrollbar-none flex min-w-0 items-center gap-1.5 overflow-x-auto rounded-[14px] bg-sunken p-1" aria-label="Slides">
            <AnimatePresence initial={false}>
              {slides.map((s, i) => (
                <m.li key={s.id} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }} transition={SPRING} className="group relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setActive(s.id)}
                    aria-current={s.id === slide.id}
                    aria-label={`Slide ${i + 1}`}
                    className="press relative block h-8 overflow-hidden rounded-[9px] bg-surface"
                    style={{ width: Math.round((32 * s.w) / s.h) }}
                  >
                    <Thumb slide={s} height={32} />
                  </button>
                  {s.id === slide.id && <m.span layoutId="mockup-slide" transition={SPRING} className="pointer-events-none absolute -inset-[2px] rounded-[11px] ring-2 ring-accent" />}
                  {slides.length > 1 && (
                    <button type="button" onClick={() => removeSlide(s.id)} aria-label={`Remove slide ${i + 1}`} className="press absolute -top-1.5 -right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-ink text-canvas opacity-0 shadow transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100">
                      <Trash2 className="h-2 w-2" strokeWidth={2.5} />
                    </button>
                  )}
                </m.li>
              ))}
            </AnimatePresence>
            <li className="flex shrink-0 gap-0.5">
              <button type="button" onClick={() => addSlide(false)} title="New slide with the same backdrop" aria-label="New slide" className="press flex h-8 w-8 items-center justify-center rounded-[9px] text-mute hover:bg-surface hover:text-ink">
                <Plus className="h-4 w-4" />
              </button>
              <button type="button" onClick={() => addSlide(true)} title="Duplicate this slide" aria-label="Duplicate slide" className="press flex h-8 w-8 items-center justify-center rounded-[9px] text-mute hover:bg-surface hover:text-ink">
                <Copy className="h-3.5 w-3.5" />
              </button>
            </li>
          </ul>
        </div>

        <div className="flex items-center justify-end gap-0.5 sm:gap-1.5">
          <button ref={sizeBtn} type="button" onClick={() => setSizeOpen(!sizeOpen)} aria-expanded={sizeOpen} className={`${barBtn} min-w-8 gap-2 sm:px-2.5 ${sizeOpen ? "bg-sunken text-ink" : ""}`} title="Canvas size">
            <m.span layout transition={SPRING} className="block rounded-[3px] border-[1.5px] border-current" style={{ width: slide.w >= slide.h ? 16 : (16 * slide.w) / slide.h, height: slide.w >= slide.h ? (16 * slide.h) / slide.w : 16 }} />
            <span className="tabular hidden max-w-[7rem] truncate sm:inline">{ratioLabel}</span>
          </button>
          <Popover open={sizeOpen} onClose={() => setSizeOpen(false)} anchor={sizeBtn} place="below" className="w-[min(24rem,calc(100vw-1.5rem))]">
            <SizePicker onDone={() => setSizeOpen(false)} />
          </Popover>
          <button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? "Pause" : "Play"} title="Play the clip (Space)" className={`${barBtn} w-8 xl:w-auto xl:px-2.5 ${playing ? "bg-accent-soft text-accent" : ""}`}>
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            <span className="hidden xl:inline">{playing ? "Pause" : "Play"}</span>
          </button>
          <SaveButton kind="mockup" className={barBtn} />
          <button
            ref={exportBtn}
            type="button"
            onClick={() => setExportOpen(!exportOpen)}
            aria-expanded={exportOpen}
            className="press relative flex h-9 items-center gap-2 overflow-hidden rounded-[12px] bg-accent px-3 text-[0.84rem] font-semibold sm:px-4 text-accent-ink shadow-[0_6px_18px_-8px_var(--color-accent)] transition-opacity hover:opacity-90"
          >
            {busy && <m.span className="absolute inset-y-0 left-0 bg-white/25" animate={{ width: `${busy.p * 100}%` }} transition={SPRING} />}
            <AnimatePresence mode="popLayout" initial={false}>
              <m.span key={done && !busy ? "done" : "dl"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={SPRING} className="relative flex">
                {done && !busy ? <Check className="h-4 w-4" strokeWidth={2.6} /> : <Download className="h-4 w-4" />}
              </m.span>
            </AnimatePresence>
            <span className="tabular relative">{busy ? `${Math.round(busy.p * 100)}%` : "Export"}</span>
          </button>
          <Popover open={exportOpen} onClose={() => setExportOpen(false)} anchor={exportBtn} place="below" className="w-[min(21rem,calc(100vw-1.5rem))] overflow-y-auto! p-3.5">
            <ExportBody />
          </Popover>
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_auto_auto] lg:grid-cols-[auto_minmax(0,1fr)_22rem] lg:grid-rows-1">
        <div className="order-2 border-t border-line lg:order-none lg:border-t-0 lg:border-r">
          <Rail groups={GROUPS} value={tool} onChange={setTool} />
        </div>

        <div className="order-1 flex min-h-0 min-w-0 flex-col lg:order-none">
          <div className="studio-stage relative h-[min(60vh,var(--fit-h,30rem))] min-h-0 sm:h-[min(70vh,var(--fit-h,38rem))] lg:h-auto lg:flex-1" style={{ "--fit-h": fitH } as CSSProperties}>
            <div ref={stageZoom.ref} onPointerDownCapture={stageZoom.onPointerDownCapture} className={`absolute inset-0 ${stageZoom.viewportClass}`} style={stageZoom.viewportStyle}>
              <div
                data-pan-surface
                className="flex min-h-full min-w-full items-center justify-center pb-[84px]"
                style={stageZoom.zoomed ? { width: Math.max(cssW + 64, box?.w ?? 0), height: Math.max(cssH + 110 + 84, box?.h ?? 0) } : undefined}
              >
              <div
                className={`checker relative shrink-0 shadow-[0_18px_50px_-18px_rgb(0_0_0/0.55)] ${dragKind === "move" ? "cursor-grabbing" : "cursor-default"}`}
                style={{ width: cssW || undefined, height: cssH || undefined }}
                onPointerDown={onStageDown}
                onDoubleClick={onStageDouble}
              >
                <canvas ref={view} className="block h-full w-full" role="img" aria-label="Mockup preview" />
                <canvas ref={ghost} className="pointer-events-none absolute inset-0 h-full w-full opacity-0" aria-hidden />
                <AnimatePresence>
                  {selPlaced && !playing && !showOn && (
                    <m.div
                      key={selPlaced.id}
                      initial={{ opacity: 0, scale: 1.04 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, transition: { duration: 0.12 } }}
                      transition={SPRING}
                      className="pointer-events-none absolute rounded-[4px] outline-[1.5px] outline-accent outline-dashed"
                      style={{ left: (selPlaced.cx - selPlaced.w / 2) * k, top: (selPlaced.cy - selPlaced.h / 2) * k, width: selPlaced.w * k, height: selPlaced.h * k, rotate: selPlaced.rot }}
                    >
                      <span role="slider" aria-label="Resize" aria-valuenow={0} title="Drag to resize" onPointerDown={(e) => startDrag(e, "scale", selPlaced)} className="pointer-events-auto absolute -right-2 -bottom-2 h-4 w-4 cursor-nwse-resize rounded-full border-2 border-accent bg-surface shadow transition-transform hover:scale-125" />
                      <span role="slider" aria-label="Rotate" aria-valuenow={0} title="Drag to roll, Shift snaps" onPointerDown={(e) => startDrag(e, "rotate", selPlaced)} className="pointer-events-auto absolute -top-2 -right-2 h-4 w-4 cursor-grab rounded-full border-2 border-accent bg-surface shadow transition-transform hover:scale-125" />
                      {selItem && (
                        <span
                          role="slider"
                          aria-label="Turn in 3D"
                          aria-valuenow={Math.round(selItem.ry)}
                          title="Drag to turn the device in 3D, Shift snaps"
                          onPointerDown={(e) => startDrag(e, "orbit", selPlaced)}
                          className={`pointer-events-auto absolute -bottom-[40px] left-1/2 flex h-8 w-8 -translate-x-1/2 items-center justify-center rounded-full bg-accent text-accent-ink shadow-[0_6px_16px_-6px_var(--color-accent)] ring-[3px] ring-surface transition-transform hover:scale-110 ${dragKind === "orbit" ? "scale-110 cursor-grabbing" : "cursor-grab"}`}
                        >
                          <Rotate3d className="h-4 w-4" />
                        </span>
                      )}
                    </m.div>
                  )}
                </AnimatePresence>
              </div>
              </div>
            </div>

            <AnimatePresence>
              {selected && (selItem || selText || selShape) && !playing && !showOn && (
                <m.div
                  key="toolbar"
                  initial={{ opacity: 0, y: -10, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -8, scale: 0.97, transition: { duration: 0.14 } }}
                  transition={SPRING}
                  className="material absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-[14px] p-1 shadow-[0_10px_30px_-12px_rgb(0_0_0/0.5)] ring-1 ring-line"
                  role="toolbar"
                  aria-label={`${selName} actions`}
                >
                  <AnimatePresence mode="popLayout" initial={false}>
                    <m.span key={selName} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={SPRING} className="max-w-[10rem] truncate px-2.5 text-[0.74rem] font-semibold text-ink">
                      {selName}
                    </m.span>
                  </AnimatePresence>
                  {selItem && (
                    <button type="button" onClick={() => screenInput.current?.click()} className={toolBtn} title="Replace the screen" aria-label="Replace the screen">
                      <ImagePlus className="h-4 w-4" />
                    </button>
                  )}
                  {selShape && (
                    <>
                      {selShape.colors.map((c, i) => (
                        <label key={i} className="press relative mx-0.5 h-6 w-6 cursor-pointer rounded-full ring-2 ring-surface shadow-[0_0_0_1px_var(--color-line)]" style={{ background: c }} title={i ? "Shade colour" : "Main colour"}>
                          <input type="color" value={c} onChange={(e) => setShape(selShape.id, (x) => ({ colors: (i ? [x.colors[0], e.target.value] : [e.target.value, x.colors[1]]) as [string, string] }), `shc${i}-${selShape.id}`)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={i ? "Shade colour" : "Main colour"} />
                        </label>
                      ))}
                      <button type="button" onClick={() => setShape(selShape.id, (x) => ({ front: !x.front }))} className={`${toolBtn} w-auto gap-1 px-2 text-[0.72rem] font-medium`} title={selShape.front ? "Send behind the devices" : "Bring in front of the devices"}>
                        {selShape.front ? <ArrowDown className="h-4 w-4" /> : <ArrowUp className="h-4 w-4" />}
                        {selShape.front ? "Behind" : "In front"}
                      </button>
                    </>
                  )}
                  <button type="button" onClick={duplicateSelected} className={toolBtn} title="Duplicate (Ctrl D)" aria-label="Duplicate">
                    <Copy className="h-4 w-4" />
                  </button>
                  {selItem && (
                    <>
                      <button type="button" onClick={() => restack(1)} disabled={slide.items[slide.items.length - 1]?.id === selItem.id} className={toolBtn} title="Bring forward" aria-label="Bring forward">
                        <ArrowUp className="h-4 w-4" />
                      </button>
                      <button type="button" onClick={() => restack(-1)} disabled={slide.items[0]?.id === selItem.id} className={toolBtn} title="Send backward" aria-label="Send backward">
                        <ArrowDown className="h-4 w-4" />
                      </button>
                    </>
                  )}
                  <button type="button" onClick={removeSelected} className={`${toolBtn} hover:text-bad`} title="Delete" aria-label="Delete">
                    <Trash2 className="h-4 w-4" />
                  </button>
                </m.div>
              )}
            </AnimatePresence>

            <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2">
              <AnimatePresence>
                {emptyScreens && !busy && (
                  <m.button
                    key="hint"
                    type="button"
                    onClick={() => screenInput.current?.click()}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8, transition: { duration: 0.14 } }}
                    transition={SPRING}
                    className="press material pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-[0.8rem] font-medium whitespace-nowrap text-ink shadow-[0_6px_24px_-8px_rgb(0_0_0/0.4)] ring-1 ring-line"
                  >
                    <ImagePlus className="h-4 w-4 text-accent" />
                    Drop, paste or choose a screenshot
                  </m.button>
                )}
              </AnimatePresence>
              <AnimatePresence>{showStrip && selItem && <AngleStrip key="strip" slide={slide} item={selItem} onMore={() => setTool("angle")} />}</AnimatePresence>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {(tool === "motion" || playing || animated || showOn) && (
              <m.div key="timeline" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="overflow-hidden">
                <Timeline />
              </m.div>
            )}
          </AnimatePresence>
          <AnimatePresence>
            {error && (
              <m.p key="err" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="overflow-hidden border-t border-line bg-bad-soft px-4 py-2 text-[0.78rem] text-bad" role="alert">
                {error}
              </m.p>
            )}
          </AnimatePresence>
        </div>

        <aside className="order-3 flex min-h-0 flex-col border-t border-line lg:order-none lg:border-t-0 lg:border-l" aria-label={toolDef.label}>
          <div className="flex items-center gap-3 border-b border-line px-4 py-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[1rem] leading-tight font-semibold tracking-[-0.015em] text-ink">{toolDef.label}</h2>
              <p className="truncate text-[0.74rem] text-mute">{toolDef.blurb}</p>
            </div>
            <kbd className="rounded-md bg-sunken px-1.5 py-0.5 text-[0.66rem] font-semibold text-faint">{toolDef.key.toUpperCase()}</kbd>
          </div>
          <m.div layoutScroll className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <m.div
                key={tool}
                custom={dir}
                variants={{
                  in: (d: number) => ({ opacity: 0, y: d * 6 }),
                  on: { opacity: 1, y: 0 },
                  out: { opacity: 0, transition: { duration: 0.1 } },
                }}
                initial="in"
                animate="on"
                exit="out"
                transition={SPRING}
              >
                {tool === "device" && <DeviceTab onPick={() => screenInput.current?.click()} />}
                {tool === "angle" && <AngleTab />}
                {tool === "layout" && <LayoutTab />}
                {tool === "backdrop" && <BackdropTab onPickImage={() => bgInput.current?.click()} />}
                {tool === "scene" && <SceneTab />}
                {tool === "text" && <TextTab />}
                {tool === "motion" && <MotionTab onVideo={() => void sendToVideo()} sending={sending} />}
              </m.div>
            </AnimatePresence>
          </m.div>
        </aside>
      </div>
    </section>
  );

  function ExportBody() {
    return (
      <>
        <p className="pb-2 text-[0.76rem] font-semibold text-ink">Format</p>
        <div className="grid grid-cols-3 gap-1.5">
          {FORMATS.map((f) => {
            const on = format === f.id;
            const Icon = f.video ? Film : ImageIcon;
            return (
              <button key={f.id} type="button" onClick={() => setFormat(f.id)} aria-pressed={on} className={`press relative flex h-12 flex-col items-center justify-center gap-0.5 rounded-[11px] text-[0.72rem] font-semibold transition-colors ${on ? "text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}>
                {on && <m.span layoutId="mockup-format" transition={SPRING} className="absolute inset-0 rounded-[11px] bg-accent-soft ring-1 ring-accent" />}
                <Icon className="relative h-3.5 w-3.5" strokeWidth={1.9} />
                <span className="relative">{f.label}</span>
              </button>
            );
          })}
        </div>
        <p className="pt-3.5 pb-2 text-[0.76rem] font-semibold text-ink">Size</p>
        {storeSize ? (
          <p className="rounded-[11px] bg-sunken px-3 py-2 text-[0.74rem] leading-snug text-ink-2">
            Exactly <span className="tabular font-semibold text-ink">{ew}×{eh}</span> pixels, as {storeSize.label} requires.
          </p>
        ) : (
        <div className="grid grid-cols-4 gap-1.5">
          {[1, 2, 3, 4].map((s) => {
            const [w, h] = exportSize(slide, s);
            const on = scale === s;
            return (
              <button key={s} type="button" onClick={() => setScale(s)} aria-pressed={on} className={`press relative flex flex-col items-center rounded-[11px] py-1.5 transition-colors ${on ? "text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}>
                {on && <m.span layoutId="mockup-scale" transition={SPRING} className="absolute inset-0 rounded-[11px] bg-accent-soft ring-1 ring-accent" />}
                <span className="relative text-[0.82rem] font-semibold">{s}×</span>
                <span className="tabular relative text-[0.6rem] opacity-70">
                  {w}×{h}
                </span>
              </button>
            );
          })}
        </div>
        )}
        {slides.length > 1 && (
          <label className="mt-3 flex cursor-pointer items-center gap-2 text-[0.78rem] text-ink-2">
            <input type="checkbox" checked={allSlides} onChange={(e) => setAllSlides(e.target.checked)} className="accent-[var(--color-accent)]" />
            All {slides.length} slides
          </label>
        )}
        <AnimatePresence initial={false}>
          {slides.length > 1 && allSlides && isClip(format) && (
            <m.div key="joined" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={SPRING} className="overflow-hidden">
              <div role="radiogroup" aria-label="How the slides are saved" className="mt-2 grid grid-cols-2 gap-1 rounded-[11px] bg-sunken p-1 text-[0.72rem] font-medium">
                {[
                  { on: joined, label: "One video", v: true },
                  { on: !joined, label: "Separate files", v: false },
                ].map((o) => (
                  <button key={o.label} type="button" role="radio" aria-checked={o.on} onClick={() => setJoined(o.v)} className={`press relative h-7 rounded-[8px] transition-colors ${o.on ? "text-ink" : "text-mute hover:text-ink"}`}>
                    {o.on && <m.span layoutId="mockup-joined" transition={SPRING} className="absolute inset-0 rounded-[8px] bg-surface shadow-sm" />}
                    <span className="relative">{o.label}</span>
                  </button>
                ))}
              </div>
              <p className="pt-1.5 text-[0.7rem] leading-snug text-faint">{joined ? "Back to back, with each slide's transition from Motion." : "One file per slide, in a ZIP."}</p>
            </m.div>
          )}
        </AnimatePresence>
        <p className="tabular pt-2.5 text-[0.72rem] text-faint">
          {joinedShow ? `${exportSize(slides[0]!, scale).join(" × ")} px, ${showPlan(slides).duration.toFixed(1)} s` : `${ew} × ${eh} px${isClip(format) ? `, ${slide.anim.duration} s at ${format === "gif" ? Math.min(25, slide.anim.fps) : slide.anim.fps} fps` : ""}`}
        </p>
        {isClip(format) && !animated && <p className="pt-1 text-[0.72rem] text-mute">Nothing moves yet. Pick a camera move in Motion.</p>}
        <div className="mt-3 flex gap-2">
          {busy ? (
            <button type="button" onClick={() => abort.current?.abort()} className="press relative flex h-10 flex-1 items-center justify-center overflow-hidden rounded-[12px] bg-sunken text-[0.84rem] font-medium text-ink-2">
              <m.span className="absolute inset-y-0 left-0 bg-accent/20" animate={{ width: `${busy.p * 100}%` }} transition={SPRING} />
              <span className="tabular relative">
                {busy.label} {Math.round(busy.p * 100)}%, stop
              </span>
            </button>
          ) : (
            <button type="button" onClick={() => void save()} className="press flex h-10 flex-1 items-center justify-center gap-2 rounded-[12px] bg-accent text-[0.86rem] font-semibold text-accent-ink transition-opacity hover:opacity-90">
              <Download className="h-4 w-4" />
              {joinedShow ? "Save one video" : isClip(format) ? "Save video" : allSlides && slides.length > 1 ? `Save ${slides.length} images` : "Save image"}
            </button>
          )}
          <button type="button" onClick={() => void copy()} disabled={Boolean(busy)} aria-label="Copy to clipboard" title="Copy as PNG, to paste anywhere" className="press flex h-10 w-10 items-center justify-center rounded-[12px] bg-sunken text-ink-2 hover:text-ink disabled:opacity-40">
            <AnimatePresence mode="popLayout" initial={false}>
              <m.span key={copied ? "y" : "n"} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.5, opacity: 0 }} transition={SPRING} className="flex">
                {copied ? <Check className="h-4 w-4 text-ok" /> : <ClipboardCopy className="h-4 w-4" />}
              </m.span>
            </AnimatePresence>
          </button>
        </div>
        <AnimatePresence>
          {done && !busy && (
            <m.div key="done" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={SPRING} className="tabular flex items-center gap-1.5 overflow-hidden pt-2 text-[0.74rem] text-ink-2" role="status">
              <Check className="h-3.5 w-3.5 text-ok" strokeWidth={3} />
              <span className="min-w-0 flex-1 truncate">
                Saved {done.name}, {bytes(done.blob.size)}
              </span>
              <button type="button" onClick={() => download(done.blob, done.name)} className="press shrink-0 font-medium text-accent hover:underline">
                Again
              </button>
              <NextSteps blob={done.blob} name={done.name} from="mockup" />
            </m.div>
          )}
        </AnimatePresence>
      </>
    );
  }
}

function SizePicker({ onDone }: { onDone(): void }) {
  const slide = useMockup((s) => activeSlide(s));
  const setRatio = useMockup((s) => s.setRatio);
  const groups = [...new Set(RATIOS.map((r) => r.group))];
  const field = "tabular h-8 w-full rounded-lg border border-line bg-surface px-2.5 text-[0.8rem] text-ink hover:border-faint focus:border-accent";
  return (
    <div className="flex max-h-[30rem] min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b border-line p-3">
        <input type="number" className={field} value={slide.w} min={64} max={8192} onChange={(e) => setRatio("custom", Math.max(64, Math.min(8192, Number(e.target.value) || slide.w)), slide.h)} aria-label="Width" />
        <span className="text-faint">×</span>
        <input type="number" className={field} value={slide.h} min={64} max={8192} onChange={(e) => setRatio("custom", slide.w, Math.max(64, Math.min(8192, Number(e.target.value) || slide.h)))} aria-label="Height" />
        <button type="button" onClick={() => setRatio("custom", slide.h, slide.w)} className="press shrink-0 rounded-lg bg-sunken px-2.5 py-1.5 text-[0.74rem] font-medium text-ink-2 hover:text-ink" title="Swap width and height">
          Swap
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {groups.map((g) => (
          <div key={g} className="pb-3 last:pb-0">
            <p className="pb-1.5 text-[0.72rem] font-semibold text-ink-2">{g}</p>
            <div className="grid grid-cols-3 gap-1.5">
              {RATIOS.filter((r) => r.group === g).map((r) => {
                const on = slide.ratio === r.id;
                const a = r.w / r.h;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setRatio(r.id);
                      onDone();
                    }}
                    aria-pressed={on}
                    title={`${r.label}, ${r.w} × ${r.h}`}
                    className={`press flex flex-col items-center gap-1.5 rounded-[10px] px-1 pt-2.5 pb-1.5 ${on ? "bg-accent-soft text-accent ring-1 ring-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}
                  >
                    <span className="flex h-7 items-center justify-center">
                      <span className="block rounded-[3px] border-[1.5px] border-current" style={{ width: a >= 1 ? 28 : 28 * a, height: a >= 1 ? 28 / a : 28 }} />
                    </span>
                    <span className="w-full truncate text-center text-[0.66rem] font-medium">{r.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}


const slugify = (t: string) =>
  t
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
