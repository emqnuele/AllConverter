import * as Comlink from "comlink";
import {
  AudioLines,
  Camera,
  Crop,
  Film,
  FolderOpen,
  ChevronLeft,
  Focus,
  History,
  Keyboard,
  Layers as LayersIcon,
  Move3d,
  Palette,
  Pause,
  Play,
  Redo2,
  Scissors,
  SkipBack,
  SkipForward,
  SunMedium,
  Video,
  X,
  Trash2,
  Type,
  Undo2,
  Volume2,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { AnimatePresence } from "motion/react";
import { useShallow } from "zustand/react/shallow";
import { pools } from "@/engine";
import { tabFolder } from "@/engine/opfs";
import { Composer, fxLabel, isNeutralLook, isNoMotion, layoutFor, type ComposeSpec } from "@/engine/videoCompose";
import { isFlatEq } from "@/engine/audioFx";
import { ensureFonts } from "@/engine/fonts";
import type { EditPlan } from "@/engine/workers/media.worker";
import { bytes, download } from "@/lib/format";
import { AUDIO_FORMATS, VIDEO_FORMATS, isEditableMedia, segId, spanOf, useVideoStudio, type VideoSettings, type VideoTool } from "@/state/videoStudio";
import { NO_STYLE } from "@/engine/videoSmart";
import { CloseButton, EditedDot, QuickStart, SaveButton, ZoomControls } from "../StudioBits";
import { ChoiceTiles, ExportButton, ExportDone, ExportError, ExportHeading, ExportPrimary, ExportProgress, Popover, type Choice } from "../StudioExport";
import { scrollArea, useStageZoom } from "../useStageZoom";
import Segmented from "../ui/Segmented";
import { Switch } from "../pdf/panels/ui";
import CropOverlay from "../image/CropOverlay";
import TextOverlay from "../image/TextOverlay";
import LayerOverlay from "../image/LayerOverlay";
import { newText } from "../image/ImagePanels";
import StudioDropZone from "../StudioDropZone";
import Timeline from "./Timeline";
import { AudioPanel, ClipSpeed, ColourPanel, CutPanel, FramePanel, HEIGHTS, MotionPanel, SpeedSection, TransitionsSection, VideoLayersPanel, VideoTextPanel, type FrameMode } from "./VideoPanels";
import { StylePanel, ZoomPanel } from "./SmartPanels";
import ZoomOverlay from "./ZoomOverlay";
import { EffectsPanel } from "./EffectsPanel";
import RecordDialog, { type LiveLook } from "./RecordDialog";
import { addZoom } from "./smart";
import { clock, createClock, type Clock } from "./time";
import NextSteps from "../NextSteps";
import { Deck } from "./deck";
import { MediaPanel } from "./MediaPanel";
import { newLayer } from "../image/LayersPanel";
import { isPlainTape } from "@/engine/videoReels";
import { canonical, extOf } from "@/engine/formats";
import { tapeLooks, usePoolLooks } from "./poolMedia";

interface RailItem {
  id: VideoTool;
  label: string;
  title: string;
  icon: LucideIcon;
  video: boolean;
}

/** grouped the way the work goes: the files and their timing, the screen-recording polish, the picture, then what goes on it */
const RAIL: RailItem[][] = [
  [
    { id: "media", label: "Media", title: "Media", icon: FolderOpen, video: false },
    { id: "cut", label: "Cut", title: "Cut and trim", icon: Scissors, video: false },
    { id: "audio", label: "Sound", title: "Sound", icon: Volume2, video: false },
  ],
  // what goes on top of the clips and between them, as in an editor's titles and transitions
  [
    { id: "text", label: "Text", title: "Text and graphics", icon: Type, video: true },
    { id: "motion", label: "Motion", title: "Camera move and fades", icon: Move3d, video: true },
  ],
  [
    { id: "frame", label: "Frame", title: "Crop, shape and size", icon: Crop, video: true },
    { id: "colour", label: "Colour", title: "Colour and effects", icon: SunMedium, video: true },
  ],
  [
    { id: "zoom", label: "Zoom", title: "Auto zoom and highlight", icon: Focus, video: true },
    { id: "style", label: "Style", title: "Background and card", icon: Palette, video: true },
  ],
];
const RAIL_FLAT = RAIL.flat();
/** an overlay's settings open from the timeline or the text panel, under the text tool, not as a tool of their own */
const OVERLAY: RailItem = { id: "layers", label: "Text", title: "Overlay", icon: LayersIcon, video: true };
/** the tools people open the editor for most, offered before there is a video */
const QUICK: VideoTool[] = ["cut", "zoom", "text", "frame", "colour", "audio"];

/** The tools that hold a change, so the rail can mark them. */
function editedTools(s: VideoSettings, duration: number): Set<VideoTool> {
  const on = new Set<VideoTool>();
  // clips that each run their file's whole length are not a cut
  const whole = s.segments.length === s.reels.length && s.reels.every((r) => s.segments.some((g) => g.start <= r.at + 0.05 && g.end >= Math.min(duration, r.at + r.dur) - 0.05));
  if (!whole) on.add("cut");
  if (s.speed !== 1 || s.segments.some((x) => x.speed && x.speed !== 1)) on.add("cut");
  if (s.mute || s.volume || s.fadeIn || s.fadeOut || s.denoise || !isFlatEq(s.eq)) on.add("audio");
  if (s.zooms.length || s.highlight.kind !== "none") on.add("zoom");
  if (JSON.stringify(s.style) !== JSON.stringify(NO_STYLE)) on.add("style");
  if (s.rotate || s.flipH || s.flipV || s.crop || s.aspect) on.add("frame");
  if (s.height !== null || s.fps !== null) on.add("frame");
  if (!isNeutralLook(s.look) || s.key.enabled) on.add("colour");
  if (s.effects.length) on.add("colour");
  if (s.texts.length) on.add("text");
  if (s.layers.length) on.add("text");
  if (s.dip.kind !== "none") on.add("cut");
  if (!isNoMotion(s.motion) || s.vfadeIn || s.vfadeOut) on.add("motion");
  return on;
}

const PREVIEW_SIDE = 1280;

/** a file of another shape sits inside the project's frame, as large as it fits, on black */
function drawFitted(ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, el: HTMLVideoElement, w: number, h: number) {
  const vw = el.videoWidth || w;
  const vh = el.videoHeight || h;
  const k = Math.min(w / vw, h / vh);
  const dw = vw * k;
  const dh = vh * k;
  if (Math.abs(dw - w) > 1 || Math.abs(dh - h) > 1) {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(el, (w - dw) / 2, (h - dh) / 2, dw, dh);
}
const barBtn = "press flex h-8 items-center justify-center gap-1.5 rounded-lg text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink disabled:pointer-events-none disabled:opacity-30";
const kbd = "rounded bg-sunken px-1 text-[0.66rem] font-semibold text-faint";
const isRange = (el: EventTarget | null) => el instanceof HTMLInputElement && el.type === "range";
const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) && !isRange(el);
// a select or colour well is chosen from a popup that moving focus would close
const popsUp = (el: Element) => el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === "color");

interface Output {
  blob: Blob;
  url: string;
  name: string;
  ext: string;
}

/** The text boxes for the moment under the playhead; it re-renders with the clock, not the whole editor. */
function LiveTexts({ playhead, onAdd }: { playhead: Clock; onAdd(x: number, y: number): void }) {
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const texts = useVideoStudio((st) => st.s.texts);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const set = useVideoStudio((st) => st.set);
  const shown = texts.filter((t) => t.id === selected || (now >= t.from && now < t.to));
  return (
    <TextOverlay
      texts={shown}
      selected={selected}
      onSelect={select}
      onAdd={onAdd}
      onChange={(next, key) => {
        const byId = new Map(next.map((t) => [t.id, t]));
        set((s) => ({ texts: s.texts.map((t) => ({ ...t, ...(byId.get(t.id) ?? {}) })) }), key);
      }}
    />
  );
}

/** The overlays showing at the playhead, with handles; it re-renders with the clock, not the whole editor. */
function LiveLayers({ playhead }: { playhead: Clock }) {
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const layers = useVideoStudio((st) => st.s.layers);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const set = useVideoStudio((st) => st.set);
  const shown = layers.filter((l) => l.id === selected || (now >= l.from && now < l.to));
  return (
    <LayerOverlay
      layers={shown}
      selected={selected}
      onSelect={select}
      onChange={(next, key) => {
        const byId = new Map(next.map((l) => [l.id, l]));
        set((s) => ({ layers: s.layers.map((l) => ({ ...l, ...(byId.get(l.id) ?? {}) })) }), key);
      }}
    />
  );
}

function Clockface({ playhead, total, toOut }: { playhead: Clock; total: number; toOut(t: number): number | null }) {
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const out = toOut(now);
  return (
    <span className="tabular text-[0.82rem] font-medium text-ink-2">
      <span className="text-ink">{clock(out ?? 0)}</span>
      <span className="text-faint"> / {clock(total)}</span>
      {out === null && <span className="ml-2 text-[0.72rem] text-faint">cut away</span>}
    </span>
  );
}

const RATES = [1, 1.5, 2];

/** The playhead a few times a second, not every frame, so readouts follow it without re-rendering the whole editor. */
function useCoarseNow(playhead: Clock, media: RefObject<Deck | null>) {
  const [now, setNow] = useState(playhead.get);
  useEffect(() => {
    let last = -1;
    return playhead.subscribe(() => {
      const t = playhead.get();
      if (Math.abs(t - last) > 0.08 || media.current?.paused) {
        last = t;
        setNow(t);
      }
    });
  }, [playhead]);
  return now;
}

function AtPlayhead({ playhead, media, children }: { playhead: Clock; media: RefObject<Deck | null>; children(now: number): ReactNode }) {
  return children(useCoarseNow(playhead, media));
}

function SplitButton({ playhead, media }: { playhead: Clock; media: RefObject<Deck | null> }) {
  const now = useCoarseNow(playhead, media);
  const segments = useVideoStudio((st) => st.s.segments);
  const split = useVideoStudio((st) => st.split);
  const canSplit = segments.some((g) => now > g.start + 0.05 && now < g.end - 0.05);
  return (
    <button type="button" disabled={!canSplit} onClick={() => split(playhead.get())} title="Split at the playhead (S)" className={`${barBtn} px-2`}>
      <Scissors className="h-3.5 w-3.5" /> Split <kbd className={kbd}>S</kbd>
    </button>
  );
}

/** Every edit under the playhead, named; a click opens it to change or remove it. */
function ActiveEdits({ playhead }: { playhead: Clock }) {
  const now = useSyncExternalStore(playhead.subscribe, playhead.get, playhead.get);
  const s = useVideoStudio((st) => st.s);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const setTool = useVideoStudio((st) => st.setTool);
  const set = useVideoStudio((st) => st.set);
  const inside = <T extends { from: number; to: number }>(x: T) => now >= x.from && now < x.to;
  const items: { id: string; label: string; tool: VideoTool; remove(): void }[] = [
    ...s.effects.filter(inside).map((e) => ({ id: e.id, label: fxLabel(e), tool: "colour" as const, remove: () => set((st) => ({ effects: st.effects.filter((x) => x.id !== e.id) })) })),
    ...s.zooms.filter(inside).map((z) => ({ id: z.id, label: `Zoom ${z.scale}×`, tool: "zoom" as const, remove: () => set((st) => ({ zooms: st.zooms.filter((x) => x.id !== z.id) })) })),
    ...s.texts.filter(inside).map((t) => ({ id: t.id, label: `“${(t.text || "Text").slice(0, 18)}${t.text.length > 18 ? "…" : ""}”`, tool: "text" as const, remove: () => set((st) => ({ texts: st.texts.filter((x) => x.id !== t.id) })) })),
    ...s.layers.filter(inside).map((l) => ({ id: l.id, label: l.name, tool: "layers" as const, remove: () => set((st) => ({ layers: st.layers.filter((x) => x.id !== l.id) })) })),
  ];
  const clip = s.segments.find((g) => now >= g.start && now < g.end && g.speed && g.speed !== 1);
  if (!items.length && !clip) return null;
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-wrap gap-1.5" aria-label="Edits at the playhead">
      {clip && (
        <button type="button" onClick={() => (select(clip.id), setTool("cut"))} className="press pointer-events-auto rounded-full bg-black/65 px-2.5 py-1 text-[0.72rem] font-semibold text-white backdrop-blur hover:bg-black/80">
          Speed {clip.speed}×
        </button>
      )}
      {items.map((it) => (
        <span key={it.id} className={`pointer-events-auto flex items-center overflow-hidden rounded-full text-[0.72rem] font-semibold backdrop-blur ${selected === it.id ? "bg-accent text-accent-ink" : "bg-black/65 text-white"}`}>
          <button type="button" onClick={() => (select(it.id), setTool(it.tool))} title="Open it to change it" className="press max-w-48 truncate py-1 pr-1.5 pl-2.5 hover:underline">
            {it.label}
          </button>
          <button
            type="button"
            onClick={() => {
              it.remove();
              if (selected === it.id) select(null);
            }}
            aria-label={`Remove ${it.label}`}
            title="Remove"
            className="press flex h-6 w-6 items-center justify-center opacity-70 hover:opacity-100"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

const KEYS: [string, string][] = [
  ["Space", "Play or pause"],
  ["R", "Review 2 s either side, or double-click play"],
  ["< >", "Slower or faster preview"],
  ["J  K  L", "Back 2 s, pause, play"],
  ["← →", "One frame, with Shift one second"],
  ["↑ ↓", "Previous or next edit"],
  ["S", "Split at the playhead"],
  ["I  O", "Clip starts or ends here"],
  ["Z", "Zoom in at the playhead"],
  ["Delete", "Remove the selection"],
  ["Ctrl C  V", "Copy and paste at the playhead"],
  ["Ctrl Z", "Undo, with Shift redo"],
  ["1 – 0", "Switch tools"],
  ["N", "Snapping on or off"],
  ["+ −", "Zoom the timeline, or Ctrl scroll"],
];

function Shortcuts({ onClose }: { onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const away = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    window.addEventListener("pointerdown", away);
    return () => window.removeEventListener("pointerdown", away);
  }, [onClose]);
  return (
    <div ref={ref} role="dialog" aria-label="Keyboard shortcuts" className="surface absolute right-0 bottom-full z-50 mb-2 w-72 rounded-xl p-3 shadow-xl">
      <ul className="space-y-1">
        {KEYS.map(([k, label]) => (
          <li key={k} className="flex items-center justify-between gap-3 text-[0.76rem] text-ink-2">
            <span>{label}</span>
            <kbd className="rounded bg-sunken px-1.5 py-0.5 text-[0.68rem] font-semibold whitespace-nowrap text-ink">{k}</kbd>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function VideoStudio({ dragging }: { dragging: boolean }) {
  const { file, pool, stem, info, error, tool, s, selected } = useVideoStudio(useShallow((st) => ({ file: st.file, pool: st.pool, stem: st.stem, info: st.info, error: st.error, tool: st.tool, s: st.s, selected: st.selected })));
  const load = useVideoStudio((st) => st.load);
  const addMedia = useVideoStudio((st) => st.addMedia);
  const setError = useVideoStudio((st) => st.setError);
  const clear = useVideoStudio((st) => st.clear);
  const setTool = useVideoStudio((st) => st.setTool);
  const set = useVideoStudio((st) => st.set);
  const undo = useVideoStudio((st) => st.undo);
  const redo = useVideoStudio((st) => st.redo);
  const split = useVideoStudio((st) => st.split);
  const removeSegment = useVideoStudio((st) => st.removeSegment);
  const select = useVideoStudio((st) => st.select);
  const canUndo = useVideoStudio((st) => st.past.length > 0);
  const canRedo = useVideoStudio((st) => st.future.length > 0);
  const fileInput = useRef<HTMLInputElement>(null);
  const media = useRef<Deck | null>(null);
  const deckHost = useRef<HTMLDivElement>(null);
  const [deck, setDeck] = useState<Deck | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLElement>(null);
  const audioGraph = useRef<{ ctx: AudioContext; gain: GainNode; low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode } | null>(null);
  /** a review of the moments around a point: where to stop, on the edited timeline, and where to come back to */
  const review = useRef<{ stopOut: number; back: number } | null>(null);
  const pendingLook = useRef<{ look: LiveLook; clip: string } | null>(null);
  /** players whose sound already goes through the page's level and equaliser */
  const routed = useRef(new WeakSet<HTMLVideoElement>());
  const [rate, setRate] = useState(1);
  const rateRef = useRef(rate);
  rateRef.current = rate;
  const [recording, setRecording] = useState(false);
  const dirty = useRef(true);
  const [playing, setPlaying] = useState(false);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const [frameMode, setFrameMode] = useState<FrameMode>("fit");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<Output | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const exportBtn = useRef<HTMLButtonElement>(null);
  const [keys, setKeys] = useState(false);
  const playhead = useMemo(createClock, []);
  const assets = useVideoStudio((st) => st.assets);
  const [assetBitmaps, setAssetBitmaps] = useState<Record<string, ImageBitmap>>({});
  const settingsRef = useRef(s);
  settingsRef.current = s;

  const looks = usePoolLooks(pool);
  const { frames, peaks } = useMemo(() => tapeLooks(s.reels, pool, looks), [s.reels, pool, looks]);

  // a new project starts at its beginning, with nothing saved yet
  useEffect(() => {
    setOut(null);
    playhead.set(0);
  }, [file]);

  // the player is made once its hidden home is on the page, and follows the pool and the reels from then on
  useLayoutEffect(() => {
    const host = deckHost.current;
    if (!host) return;
    const d = new Deck(host);
    d.onChange = () => (dirty.current = true);
    d.onPlayState = setPlaying;
    d.onElement = (el) => connectSound(el);
    media.current = d;
    setDeck(d);
    return () => {
      d.dispose();
      media.current = null;
      setDeck(null);
      void audioGraph.current?.ctx.close();
      audioGraph.current = null;
      routed.current = new WeakSet();
    };
  }, [Boolean(file)]);
  useEffect(() => void deck?.setMedia(Object.fromEntries(Object.entries(looks).map(([id, l]) => [id, l.url]))), [deck, looks]);
  useEffect(() => void deck?.setReels(s.reels), [deck, s.reels]);

  // a look recorded with the camera is applied once its clip is on the timeline
  useEffect(() => {
    const pending = pendingLook.current;
    if (!pending || !info) return;
    const clip = s.segments.find((g) => g.id === pending.clip) ?? (pending.clip === "first" ? s.segments[0] : undefined);
    if (!clip) return;
    pendingLook.current = null;
    if (info.hasVideo) useVideoStudio.getState().set((st) => ({ effects: [...st.effects, { id: segId(), from: clip.start, to: clip.end, ...pending.look }] }));
  }, [info, s.segments]);

  useEffect(() => {
    let live = true;
    void Promise.all(Object.entries(assets).map(([k, b]) => createImageBitmap(b).then((bm) => [k, bm] as const, () => null))).then((list) => {
      const made = list.filter((x): x is readonly [string, ImageBitmap] => x !== null);
      if (!live) return made.forEach(([, b]) => b.close());
      setAssetBitmaps(Object.fromEntries(made));
      dirty.current = true;
    });
    return () => void (live = false);
  }, [assets]);

  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  // a change makes the saved copy stale
  useEffect(() => setOut(null), [s]);
  useEffect(() => void ensureFonts().then(() => (dirty.current = true)), []);

  const isVideo = Boolean(info?.hasVideo);
  const vw = info?.width ?? 16;
  const vh = info?.height ?? 9;
  const span = spanOf(s);
  // while framing with a crop, the whole picture shows so the frame can be dragged over it
  const uncropped = tool === "frame" && !s.aspect;
  const track = useVideoStudio((st) => st.track);
  // while a zoom is being placed the whole frame shows, with the zoom's window drawn over it
  const placing = tool === "zoom" && !playing && s.zooms.some((z) => z.id === selected);
  const spec = useMemo<ComposeSpec>(
    () => ({
      rotate: s.rotate,
      flipH: s.flipH,
      flipV: s.flipV,
      crop: uncropped ? null : s.crop,
      aspect: uncropped ? null : s.aspect,
      fill: s.fill,
      shader: s.shader,
      look: s.look,
      texts: uncropped ? [] : s.texts,
      layers: uncropped ? [] : s.layers.filter((l) => l.visible),
      assets: assetBitmaps,
      motion: tool === "frame" ? undefined : s.motion,
      key: s.key,
      dip: s.dip,
      effects: uncropped ? [] : s.effects,
      cuts: spanOf(s).map.offsets.slice(1),
      total: spanOf(s).duration,
      fadeIn: s.vfadeIn || undefined,
      fadeOut: s.vfadeOut || undefined,
      style: uncropped ? undefined : s.style,
      zooms: uncropped || placing ? [] : s.zooms,
      zoomEase: s.zoomEase,
      zoomBlur: s.zoomBlur,
      track,
      highlight: uncropped ? undefined : s.highlight,
    }),
    [s.rotate, s.flipH, s.flipV, s.crop, s.aspect, s.fill, s.shader, s.look, s.texts, s.layers, assetBitmaps, s.motion, s.key, s.dip, s.effects, s.segments, s.speed, s.vfadeIn, s.vfadeOut, s.style, s.zooms, s.zoomEase, s.zoomBlur, s.highlight, track, placing, uncropped, tool],
  );
  const pk = Math.min(1, PREVIEW_SIDE / Math.max(vw, vh));
  const pw = Math.max(2, Math.round(vw * pk));
  const ph = Math.max(2, Math.round(vh * pk));
  const composer = useMemo(() => new Composer(layoutFor(pw, ph, spec, null), spec, pw, ph), [spec, pw, ph]);
  const layout = useMemo(() => layoutFor(pw, ph, spec, null), [spec, pw, ph]);
  const fitK = box ? Math.max(0.01, Math.min((box.w - 32) / layout.outW, (box.h - 32) / layout.outH)) : 0;
  const stageZoom = useStageZoom(viewport, { fitPct: fitK || 1, maxPct: 4, resetKey: file });
  const fit = fitK * stageZoom.zoom;
  useEffect(() => void (dirty.current = true), [composer]);

  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [Boolean(file)]);

  // one loop follows the player: the playhead, skipping what was cut, the sound level, and the picture
  useEffect(() => {
    const el = media.current;
    if (!el) return;
    let raf = 0;
    const tick = () => {
      el.tick();
      const st = settingsRef.current;
      const m = spanOf(st).map;
      const t = el.currentTime;
      if (!el.paused && m.segments.length) {
        const inside = m.segments.find((g) => t >= g.start && t < g.end - 0.02);
        if (!inside) {
          const next = m.segments.find((g) => g.start > t);
          if (next) el.currentTime = next.start;
          else {
            el.pause();
            el.currentTime = m.segments[0]!.start;
          }
        }
      }
      const r = review.current;
      if (r && !el.paused && (m.toOut(el.currentTime) ?? Infinity) >= r.stopOut - 0.01) {
        review.current = null;
        el.pause();
        el.currentTime = r.back;
      }
      playhead.set(el.currentTime);
      el.playbackRate = Math.min(16, Math.max(0.0625, m.speedAt(el.currentTime) * rateRef.current));
      // a quicker review is easier on the ear at its own pitch; at 1× the pitch follows the export's speed
      const keepPitch = rateRef.current !== 1;
      el.preservesPitch = keepPitch;
      const g = audioGraph.current;
      if (g) {
        if (g.low.gain.value !== st.eq.low) g.low.gain.value = st.eq.low;
        if (g.mid.gain.value !== st.eq.mid) g.mid.gain.value = st.eq.mid;
        if (g.high.gain.value !== st.eq.high) g.high.gain.value = st.eq.high;
        const o = m.toOut(el.currentTime) ?? 0;
        let v = st.mute ? 0 : Math.pow(10, st.volume / 20);
        if (st.fadeIn > 0 && o < st.fadeIn) v *= Math.pow(Math.max(0, o) / st.fadeIn, 2);
        const left = m.duration - o;
        if (st.fadeOut > 0 && left < st.fadeOut) v *= Math.pow(Math.max(0, left) / st.fadeOut, 2);
        g.gain.gain.value = v;
      }
      if ((dirty.current || !el.paused) && el.readyState >= 2 && view.current) {
        dirty.current = false;
        draw();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [deck, composer]);

  function draw() {
    const deck = media.current;
    const el = deck?.element;
    const c = view.current;
    if (!deck || !el || !c) return;
    const frame = composer.render((ctx, w, h) => drawFitted(ctx, el, w, h), deck.currentTime, spanOf(settingsRef.current).map.toOut(el.currentTime) ?? 0);
    if (c.width !== frame.width || c.height !== frame.height) {
      c.width = frame.width;
      c.height = frame.height;
    }
    c.getContext("2d")!.drawImage(frame, 0, 0);
  }

  /** Starts playback from where the playhead is; it never pauses. */
  /** routes a player's sound through the level and equaliser, once the page has made them */
  function connectSound(el: HTMLVideoElement) {
    const g = audioGraph.current;
    if (!g || routed.current.has(el)) return;
    try {
      g.ctx.createMediaElementSource(el).connect(g.low);
      routed.current.add(el);
    } catch {
      // a player that cannot be routed still plays, just without the preview's level
    }
  }

  const start = async () => {
    const el = media.current;
    if (!el) return;
    // the level and equaliser preview need the sound routed through nodes the page controls
    if (!audioGraph.current) {
      try {
        const ctx = new AudioContext();
        // the same bands as the export's equaliser
        const low = new BiquadFilterNode(ctx, { type: "lowshelf", frequency: 120 });
        const mid = new BiquadFilterNode(ctx, { type: "peaking", frequency: 1800, Q: 0.7 });
        const high = new BiquadFilterNode(ctx, { type: "highshelf", frequency: 6500 });
        const gain = ctx.createGain();
        low.connect(mid).connect(high).connect(gain).connect(ctx.destination);
        audioGraph.current = { ctx, gain, low, mid, high };
      } catch {
        audioGraph.current = null;
      }
    }
    for (const p of deckHost.current?.querySelectorAll("video") ?? []) connectSound(p);
    await audioGraph.current?.ctx.resume();
    const segs = spanOf(settingsRef.current).map.segments;
    const t = el.currentTime;
    const inside = segs.some((g) => t >= g.start && t < g.end - 0.05);
    if (!inside) el.currentTime = (segs.find((g) => g.start > t) ?? segs[0])?.start ?? 0;
    if (el.paused) await el.play().catch(() => {});
  };

  const play = async () => {
    const el = media.current;
    if (!el) return;
    review.current = null;
    if (!el.paused) return el.pause();
    await start();
  };

  /** Plays the two seconds before the playhead and the two after it, then comes back, to judge a cut or a transition. */
  const reviewAround = (around = playhead.get()) => {
    const el = media.current;
    if (!el) return;
    const m = spanOf(settingsRef.current).map;
    const kept = m.segments;
    if (!kept.length) return;
    // a point that was cut away is judged from the next kept moment
    const anchor = m.toOut(around) ?? m.toOut((kept.find((g) => g.start > around) ?? kept[0]!).start) ?? 0;
    review.current = { stopOut: Math.min(m.duration, anchor + 2), back: around };
    el.currentTime = m.toSrc(Math.max(0, anchor - 2));
    playhead.set(el.currentTime);
    void start();
  };

  const seek = (t: number) => {
    const el = media.current;
    if (el) el.currentTime = t;
    playhead.set(t);
  };

  /** The clip under the playhead, or the selected one. */
  const clipAt = (t: number) => s.segments.find((g) => g.id === selected) ?? s.segments.find((g) => t >= g.start && t <= g.end);
  /** where anything changes: the clips' ends and the start and end of every text, overlay, zoom and effect */
  const edges = () => {
    const timed = [...s.texts, ...s.layers, ...s.zooms, ...s.effects].flatMap((x) => [x.from, x.to]).filter((t) => t >= span.start - 1e-3 && t <= span.end + 1e-3);
    return [...new Set([...span.map.segments.flatMap((g) => [g.start, g.end]), ...timed].map((t) => Math.round(t * 1000) / 1000))].sort((a, b) => a - b);
  };

  const setEdge = (k: "start" | "end") => {
    const t = playhead.get();
    const sorted = span.map.segments;
    const g = clipAt(t);
    if (!g) return;
    const i = sorted.findIndex((x) => x.id === g.id);
    const v = k === "start" ? Math.max(sorted[i - 1]?.end ?? 0, Math.min(t, g.end - 0.1)) : Math.min(sorted[i + 1]?.start ?? info!.duration, Math.max(t, g.start + 0.1));
    set((st) => ({ segments: st.segments.map((x) => (x.id === g.id ? { ...x, [k]: v } : x)) }));
  };

  const removeSelected = () => {
    if (!selected) return;
    if (s.texts.some((t) => t.id === selected)) set((st) => ({ texts: st.texts.filter((t) => t.id !== selected) }));
    else if (s.layers.some((l) => l.id === selected)) set((st) => ({ layers: st.layers.filter((l) => l.id !== selected) }));
    else if (s.zooms.some((z) => z.id === selected)) set((st) => ({ zooms: st.zooms.filter((z) => z.id !== selected) }));
    else if (s.effects.some((e) => e.id === selected)) set((st) => ({ effects: st.effects.filter((e) => e.id !== selected) }));
    else return removeSegment(selected);
    select(null);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!file || !info || typing(e.target) || document.querySelector("dialog[open]")) return;
      if (isRange(e.target) && /^(Arrow|Home|End|Page)/.test(e.key)) return;
      const k = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;
      if (mod && k === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && k === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && k === "k") {
        e.preventDefault();
        split(playhead.get());
        return;
      }
      if (mod && k === "c" && !window.getSelection()?.toString()) {
        if (useVideoStudio.getState().copy()) e.preventDefault();
        return;
      }
      if (mod && k === "v") {
        const clip = useVideoStudio.getState().clipboard;
        if (clip && useVideoStudio.getState().paste(playhead.get(), info.duration)) {
          e.preventDefault();
          setTool(clip.kind === "texts" ? "text" : clip.kind === "effects" ? "colour" : clip.kind === "zooms" ? "zoom" : "layers");
        }
        return;
      }
      if (mod || e.altKey) return;
      // the focus may have just moved off the button this event was aimed at
      const inButton = document.activeElement?.closest("button");
      if (e.key === " " && !inButton) {
        e.preventDefault();
        void play();
      } else if (k === "k") media.current?.pause();
      else if (k === "l") void play();
      else if (k === "j") seek(Math.max(0, playhead.get() - 2));
      else if (k === "s") split(playhead.get());
      else if (k === "r") reviewAround();
      else if (k === "n") useVideoStudio.getState().setSnap(!useVideoStudio.getState().snap);
      else if (e.key === "<" || e.key === ">") setRate((r) => RATES[Math.max(0, Math.min(RATES.length - 1, RATES.indexOf(r) + (e.key === ">" ? 1 : -1)))]!);
      else if (e.key === "+" || e.key === "=" || e.key === "-") window.dispatchEvent(new CustomEvent("ac-timeline-zoom", { detail: e.key === "-" ? 0.5 : 2 }));
      else if (k === "z" && isVideo) addZoom(playhead.get(), info.duration);
      else if (e.key === "?") setKeys((v) => !v);
      else if (k === "i") setEdge("start");
      else if (k === "o") setEdge("end");
      else if (e.key === "Delete" || e.key === "Backspace") {
        if (selected) {
          e.preventDefault();
          removeSelected();
        }
      } else if (e.key === "Escape") select(null);
      else if (e.key === "Home") seek(span.start);
      else if (e.key === "End") seek(span.end);
      else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const t = playhead.get();
        const list = edges();
        const target = e.key === "ArrowUp" ? [...list].reverse().find((x) => x < t - 0.01) : list.find((x) => x > t + 0.01);
        if (target !== undefined) seek(target);
      } else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && !inButton) {
        // a frame at a time, or a second with shift
        e.preventDefault();
        media.current?.pause();
        seek(Math.max(0, Math.min(info.duration, playhead.get() + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30))));
      } else if (/^[0-9]$/.test(e.key)) {
        const r = rail[(Number(e.key) + 9) % 10];
        if (r) setTool(r.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // whatever opened the editor would otherwise keep focus and take the first space
  useEffect(() => {
    const el = root.current;
    if (!el || el.contains(document.activeElement) || typing(document.activeElement)) return;
    el.focus({ preventScroll: true });
  }, [file]);

  // a mouse click leaves focus on the control, which would then swallow the shortcuts
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: (() => void) | undefined;
    const handBack = (picked: boolean) => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || active === el || !el.contains(active)) return;
      if (active.closest("[data-keep-focus]") || (popsUp(active) && !picked)) return;
      if (typing(active) && !popsUp(active)) return;
      el.focus({ preventScroll: true });
    };
    // moving focus while the release is still being dispatched can leave a drag stuck
    const later = (picked: boolean) => {
      clearTimeout(timer);
      pending = undefined;
      // reached with tab: the keyboard user keeps the focus; asked now, as any key press turns focus-visible on
      if (document.activeElement?.matches(":focus-visible")) return;
      pending = () => {
        clearTimeout(timer);
        pending = undefined;
        handBack(picked);
      };
      timer = setTimeout(pending);
    };
    // a shortcut pressed right after a click can arrive before the timer
    const onKeyDown = () => pending?.();
    const onPointerUp = (e: PointerEvent) => e.pointerType === "mouse" && later(false);
    const onChange = (e: Event) => e.target instanceof Element && popsUp(e.target) && later(true);
    document.addEventListener("pointerup", onPointerUp, true);
    document.addEventListener("keydown", onKeyDown, true);
    el.addEventListener("change", onChange);
    return () => {
      document.removeEventListener("pointerup", onPointerUp, true);
      document.removeEventListener("keydown", onKeyDown, true);
      el.removeEventListener("change", onChange);
      clearTimeout(timer);
    };
  }, [file]);

  const composeFor = (always = false): ComposeSpec | null => {
    const layers = s.layers.filter((l) => l.visible);
    const smart = s.zooms.length > 0 || s.style.padding > 0 || (s.highlight.kind !== "none" && Boolean(track));
    const moved = smart || s.rotate || s.flipH || s.flipV || s.crop || s.aspect || !isNeutralLook(s.look) || s.texts.length || layers.length || !isNoMotion(s.motion) || s.key.enabled || s.dip.kind !== "none" || s.effects.length || s.vfadeIn || s.vfadeOut;
    // several files are always drawn into one frame, so they need the picture built even when nothing else changed
    return moved || always
      ? { rotate: s.rotate, flipH: s.flipH, flipV: s.flipV, crop: s.crop, aspect: s.aspect, fill: s.fill, shader: s.shader, look: s.look, texts: s.texts, layers, motion: s.motion, key: s.key, dip: s.dip, effects: s.effects, style: s.style, zooms: s.zooms, zoomEase: s.zoomEase, zoomBlur: s.zoomBlur, track, highlight: s.highlight }
      : null;
  };

  const joinInput = useRef<HTMLInputElement>(null);
  /** Puts a picture from the pool on the graphics track, starting at a moment. */
  const placePicture = async (asset: string, from: number) => {
    const st = useVideoStudio.getState();
    const f = st.assets[asset];
    if (!f) return;
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(f);
    } catch {
      return;
    }
    const ratio = bmp.height / bmp.width;
    bmp.close();
    const total = st.info?.duration ?? 0;
    const name = f instanceof File ? f.name.replace(/\.[^.]+$/, "") || "Image" : "Image";
    const l = { ...newLayer({ kind: "image", name, asset, w: 0.3, ratio, x: 0.82, y: 0.15 }), from, to: Math.min(total, from + Math.max(2, Math.min(5, total / 4))) };
    st.set((x) => ({ layers: [...x.layers, l] }));
    st.select(l.id);
    st.setTool("layers");
  };
  /** Files brought in: videos and sounds join the pool, pictures go over the video. */
  const bring = async (files: File[], at?: number, t?: number) => {
    const pictures = files.filter((f) => f.type.startsWith("image/"));
    const media = files.filter((f) => isEditableMedia(f.name));
    if (media.length) {
      if (at === undefined) setTool("media");
      await addMedia(media, at);
    }
    // pictures wait in the pool like any media, unless they were dropped straight on the timeline
    const keys = pictures.map((f) => useVideoStudio.getState().addAsset(f));
    if (t !== undefined && isVideo) for (const k of keys) await placePicture(k, t);
    else if (keys.length && !media.length) setTool("media");
  };
  const bringRef = useRef(bring);
  bringRef.current = bring;
  useEffect(() => {
    const on = (e: Event) => void bringRef.current((e as CustomEvent<File[]>).detail);
    window.addEventListener("ac-video-files", on);
    return () => window.removeEventListener("ac-video-files", on);
  }, []);

  /** Brings more files in and puts them after the last clip, as clips of their own; nothing is encoded. */
  const join = async (extra: File[], look: LiveLook | null = null) => {
    if (!extra.length) return;
    setError(null);
    const clips = await addMedia(extra, "end");
    if (look && clips[0]) pendingLook.current = { look, clip: clips[0] };
  };

  const save = async () => {
    if (!file || !info) return;
    setBusy(true);
    setProgress(0);
    setError(null);
    setOut(null);
    const plan: EditPlan = {
      segments: span.map.segments.map((g) => ({ start: g.start, end: g.end, speed: g.speed })),
      speed: s.speed,
      assets: Object.fromEntries(
        [...s.layers.filter((l) => l.visible && l.asset).map((l) => l.asset!), ...(s.fill.startsWith("i:") ? [s.fill.slice(2)] : [])].flatMap((k) => {
          const b = useVideoStudio.getState().assets[k];
          return b ? [[k, b] as const] : [];
        }),
      ),
      vfadeIn: s.vfadeIn,
      vfadeOut: s.vfadeOut,
      eq: isFlatEq(s.eq) ? undefined : s.eq,
      compose: isVideo ? composeFor() : null,
      height: s.height,
      fps: s.fps,
      mute: s.mute,
      volume: s.volume,
      fadeIn: s.fadeIn,
      fadeOut: s.fadeOut,
      denoise: s.denoise,
      denoiseStrength: s.denoiseStrength,
      format: s.format,
      tier: s.tier,
      fast: s.fast,
    };
    try {
      const onProgress = Comlink.proxy((p: number) => setProgress(p));
      const used = new Set(s.reels.map((r) => r.media));
      const plain = pool.find((m) => m.id === s.reels[0]?.media);
      // one file in its own order keeps the path that can copy untouched video without re-encoding it
      const r =
        isPlainTape(s.reels) && plain
          ? await pools.media.run((api) => api.edit(plain.file, canonical(extOf(plain.file.name)), plan, onProgress, tabFolder()))
          : await pools.media.run((api) =>
              api.editTape(
                Object.fromEntries(pool.filter((m) => used.has(m.id)).map((m) => [m.id, m.file])),
                { ...plan, compose: isVideo ? composeFor(true) : null, reels: s.reels, frame: isVideo && info.width && info.height ? { w: info.width, h: info.height } : null },
                onProgress,
                tabFolder(),
              ),
            );
      const name = `${stem}-edited.${r.ext}`;
      setOut({ blob: r.blob, url: URL.createObjectURL(r.blob), name, ext: r.ext });
      download(r.blob, name);
    } catch (e) {
      const msg = (e as Error).message || "";
      setError(/browser|codec|demux|read/i.test(msg) ? "This browser can't encode this combination. Try MP4 or WebM, or another browser." : msg || "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  /** The frame under the playhead at full resolution, with every change applied. */
  const snapshot = async () => {
    const deck = media.current;
    const el = deck?.element;
    if (!deck || !el || !info?.width || !info.height) return;
    const full: ComposeSpec = { ...spec, crop: s.crop, aspect: s.aspect, texts: s.texts, layers: s.layers.filter((l) => l.visible), motion: s.motion, style: s.style, zooms: s.zooms, highlight: s.highlight };
    const c = new Composer(layoutFor(info.width, info.height, full, null), full, info.width, info.height).render((ctx, w, h) => drawFitted(ctx, el, w, h), deck.currentTime, span.map.toOut(deck.currentTime) ?? 0);
    const blob = await c.convertToBlob({ type: "image/png" });
    download(blob, `${stem}-${clock(deck.currentTime).replace(/[:.]/g, "-")}.png`);
  };

  const recorded = (rec: File, append: boolean, look: LiveLook | null) => {
    setRecording(false);
    if (append && file) return void join([rec], look);
    if (look) pendingLook.current = { look, clip: "first" };
    load(rec);
  };
  const recorder = <RecordDialog open={recording} canAppend={Boolean(file && isVideo)} onClose={() => setRecording(false)} onDone={recorded} />;

  const joinPicker = <input ref={joinInput} type="file" multiple accept="video/*,audio/*,image/*,.mkv,.mov,.m4a,.flac,.opus" hidden onChange={(e) => (e.target.files && void bring([...e.target.files]), (e.target.value = ""))} />;

  const pickFiles = (
    <input ref={fileInput} type="file" accept="video/*,audio/*,.mkv,.mov,.m4a,.flac,.opus" hidden onChange={(e) => (e.target.files?.[0] && isEditableMedia(e.target.files[0].name) && load(e.target.files[0]), (e.target.value = ""))} />
  );

  if (!file)
    return (
      <>
        {pickFiles}
        {recorder}
        <StudioDropZone icon={Film} title="Drop a video or a recording" note="Everything stays on your device. Long videos are fine." dragging={dragging} onPick={() => fileInput.current?.click()}>
          <QuickStart
            items={QUICK.map((q) => {
              const r = RAIL_FLAT.find((x) => x.id === q)!;
              return { id: q, label: r.label, hint: r.title, icon: r.icon };
            })}
            active={tool}
            onPick={(q) => (setTool(q), fileInput.current?.click())}
          />
          <div className="mt-1 flex justify-center">
            <button type="button" onClick={() => setRecording(true)} className="press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken hover:text-ink">
              <Video className="h-3.5 w-3.5" /> Record with your camera
            </button>
          </div>
          {error && <p className="mt-2 text-center text-[0.8rem] text-bad" role="alert">{error}</p>}
        </StudioDropZone>
      </>
    );

  const groups = RAIL.map((g) => g.filter((r) => isVideo || !r.video)).filter((g) => g.length);
  const rail = groups.flat();
  const edited = info ? editedTools(s, info.duration) : new Set<VideoTool>();
  const panelItem = tool === "layers" && isVideo ? OVERLAY : (rail.find((r) => r.id === tool) ?? rail.find((r) => r.id === "cut")!);
  const railItem = panelItem === OVERLAY ? rail.find((r) => r.id === "text")! : panelItem;
  const audioOut = AUDIO_FORMATS.includes(s.format);
  const final = layoutFor(vw, vh, { rotate: s.rotate, crop: s.crop, aspect: s.aspect }, s.height);
  const turned = s.rotate === 90 || s.rotate === 270;
  const turnedRatio = turned ? vh / vw : vw / vh;
  const cssW = Math.max(1, layout.outW * fit);
  const cssH = Math.max(1, layout.outH * fit);
  const wide = "min(100rem, calc(100vw - 2rem))";
  const selectedClip = s.segments.find((g) => g.id === selected);

  return (
    <section
      ref={root}
      tabIndex={-1}
      className={`surface flex flex-col overflow-clip outline-none rounded-[1.6rem] lg:h-[max(40rem,calc(100dvh-6.5rem))] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
      style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}
      aria-label="Video editor"
    >
      {pickFiles}
      {joinPicker}
      {recorder}
      <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 border-b border-line px-3 py-2 sm:px-4 lg:grid-cols-[1fr_auto_1fr]">
        <div className="scrollbar-none flex min-w-0 items-center gap-0.5 max-sm:overflow-x-auto sm:gap-1">
          <CloseButton dirty={canUndo} onClose={clear} className={barBtn} />
          <span className="mx-1 hidden h-5 w-px shrink-0 bg-line sm:block" />
          <button type="button" onClick={undo} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={`${barBtn} w-8`}>
            <Undo2 className="h-4 w-4" />
          </button>
          <button type="button" onClick={redo} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)" className={`${barBtn} w-8`}>
            <Redo2 className="h-4 w-4" />
          </button>
          {isVideo && (
            <>
              <span className="mx-1 hidden h-5 w-px bg-line sm:block" />
              {/* phones pinch to zoom, and the bar needs the room for close */}
          <span className="hidden sm:contents">
            <ZoomControls zoom={stageZoom} className={barBtn} compact />
          </span>
            </>
          )}
        </div>

        <p className="order-last col-span-2 min-w-0 truncate text-center text-[0.82rem] font-medium text-ink lg:order-none lg:col-span-1 lg:max-w-[28rem]">
          {file.name}
          {info && (
            <span className="tabular ml-2 font-normal text-faint">
              {clock(info.duration, false)}
              {info.width ? `, ${info.width} × ${info.height}` : ""}, {bytes(file.size)}
            </span>
          )}
        </p>

        <div className="flex items-center justify-end gap-0.5 sm:gap-1.5">
          {info && (
            <>
              <SaveButton kind="video" className={barBtn} />
              <ExportButton ref={exportBtn} open={exportOpen} onClick={() => setExportOpen(!exportOpen)} progress={busy ? progress : null} done={Boolean(out)} />
              <Popover open={exportOpen} onClose={() => setExportOpen(false)} anchor={exportBtn} place="below" className="w-[min(21rem,calc(100vw-1.5rem))] overflow-y-auto! p-3.5">
                {exportBody()}
              </Popover>
            </>
          )}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[4.75rem_minmax(0,1fr)_21rem]">
        <nav aria-label="Tools" className="scrollbar-none flex gap-1 overflow-x-auto border-b border-line p-2 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0">
          {groups.map((group, gi) => (
            <div key={gi} className={`flex gap-1 lg:flex-col ${gi ? "border-l border-line pl-1 lg:mt-1 lg:border-t lg:border-l-0 lg:pt-1.5 lg:pl-0" : ""}`}>
              {group.map((r) => {
                const on = r.id === railItem.id;
                const n = rail.indexOf(r) + 1;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setTool(r.id)}
                    aria-pressed={on}
                    title={`${r.title}${n <= 10 ? ` (${n % 10})` : ""}${edited.has(r.id) ? ", changed" : ""}`}
                    disabled={!info}
                    className={`press relative flex w-[3.75rem] shrink-0 flex-col items-center gap-1 rounded-xl py-2 text-[0.66rem] font-medium transition-colors disabled:opacity-40 lg:py-1.5 ${on ? "bg-accent-soft text-accent" : "text-mute hover:bg-sunken hover:text-ink"}`}
                  >
                    <r.icon className="h-[18px] w-[18px]" strokeWidth={on ? 2.1 : 1.8} />
                    {r.label}
                    <EditedDot on={edited.has(r.id)} />
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="flex min-h-0 min-w-0 flex-col">
          <div ref={stage} className={`studio-stage relative flex min-h-0 items-center justify-center ${isVideo || !info ? "h-[min(56vh,32rem)] lg:h-auto lg:flex-1" : "h-44"}`}>
            <div ref={deckHost} className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0" aria-hidden />
            {isVideo && (
              <div ref={stageZoom.ref} onPointerDownCapture={stageZoom.onPointerDownCapture} className={`absolute inset-0 ${stageZoom.viewportClass}`} style={stageZoom.viewportStyle}>
              <div data-pan-surface className="flex min-h-full min-w-full items-center justify-center p-4" style={scrollArea(cssW, cssH, box, 32)}>
              <div className="relative shrink-0 shadow-[0_10px_40px_-12px_rgb(0_0_0/0.5)]" style={{ width: cssW, height: cssH }}>
                <canvas ref={view} className="block h-full w-full bg-black" aria-label="Preview of the edited video" role="img" onClick={() => tool !== "text" && void play()} />
                {uncropped && (
                  <CropOverlay
                    rect={s.crop}
                    ratio={ratio && frameMode === "crop" ? ratio / turnedRatio : null}
                    onChange={(crop, key) => set({ crop }, key)}
                  />
                )}
                {tool === "layers" && <LiveLayers playhead={playhead} />}
                {placing && <ZoomOverlay playhead={playhead} box={{ x: layout.dst.x * fit, y: layout.dst.y * fit, w: layout.dst.w * fit, h: layout.dst.h * fit }} source={{ w: vw, h: vh }} />}
                {tool === "text" && !uncropped && (
                  <LiveTexts
                    playhead={playhead}
                    onAdd={(x, y) => {
                      const t = { ...newText(x, y, { size: 0.07 }), from: playhead.get(), to: Math.min(info!.duration, playhead.get() + 3) };
                      set((st) => ({ texts: [...st.texts, t] }));
                      select(t.id);
                      window.dispatchEvent(new Event("ac-edit-text"));
                    }}
                  />
                )}
              </div>
              </div>
              </div>
            )}
            {!isVideo && info && (
              <div className="flex flex-col items-center gap-2 text-ink-2">
                <AudioLines className="h-8 w-8 text-faint" />
                <Clockface playhead={playhead} total={span.duration} toOut={span.map.toOut} />
              </div>
            )}
            {info && <ActiveEdits playhead={playhead} />}
            {error && !info && <p className="absolute inset-x-6 text-center text-[0.88rem] text-ink-2">{error}</p>}
          </div>

          {info && (
            <div className="border-t border-line pt-2 pb-3">
              <div className="mb-1.5 flex flex-wrap items-center gap-1 px-4">
                <button type="button" onClick={() => seek(edges().reverse().find((x) => x < playhead.get() - 0.01) ?? 0)} aria-label="Previous edit" title="Previous edit: a cut, or where a text, overlay, zoom or effect starts or ends (Up)" className={`${barBtn} w-8`}>
                  <SkipBack className="h-4 w-4" />
                </button>
                <button type="button" onClick={(e) => (e.detail === 2 ? reviewAround() : e.detail < 2 && void play())} aria-label={playing ? "Pause" : "Play"} title="Play or pause (Space); double-click to review 2 s either side (R)" className="press flex h-9 w-9 items-center justify-center rounded-full bg-ink text-canvas hover:opacity-90">
                  {playing ? <Pause className="h-4 w-4" fill="currentColor" /> : <Play className="ml-0.5 h-4 w-4" fill="currentColor" />}
                </button>
                <button type="button" onClick={() => seek(edges().find((x) => x > playhead.get() + 0.01) ?? span.end)} aria-label="Next edit" title="Next edit (Down)" className={`${barBtn} w-8`}>
                  <SkipForward className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => reviewAround()} aria-label="Review around the playhead" title="Play 2 s before and 2 s after the playhead, then come back (R)" className={`${barBtn} w-8`}>
                  <History className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRate((r) => RATES[(RATES.indexOf(r) + 1) % RATES.length]!)}
                  aria-label={`Preview speed ${rate}×`}
                  title="Preview speed while editing; the saved video is not affected (< >)"
                  className={`${barBtn} tabular w-11 ${rate !== 1 ? "bg-accent-soft text-accent!" : ""}`}
                >
                  {rate}×
                </button>
                <span className="ml-2">
                  <Clockface playhead={playhead} total={span.duration} toOut={span.map.toOut} />
                </span>
                <span className="mx-2 h-5 w-px bg-line" />
                <SplitButton playhead={playhead} media={media} />
                <button type="button" disabled={!selected || (Boolean(selectedClip) && s.segments.length < 2)} onClick={removeSelected} title="Delete the selected clip or text (Delete)" className={`${barBtn} px-2`}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
                {isVideo && (
                  <button type="button" onClick={() => addZoom(playhead.get(), info.duration)} title="Zoom in at the playhead (Z)" className={`${barBtn} px-2`}>
                    <Focus className="h-3.5 w-3.5" /> Zoom <kbd className={kbd}>Z</kbd>
                  </button>
                )}
                <div className="relative ml-auto">
                  <button type="button" onClick={() => setKeys((v) => !v)} aria-expanded={keys} title="Keyboard shortcuts (?)" className={`${barBtn} px-2`}>
                    <Keyboard className="h-4 w-4" /> <span className="hidden xl:inline">Shortcuts</span>
                  </button>
                  {keys && <Shortcuts onClose={() => setKeys(false)} />}
                </div>
              </div>
              <Timeline duration={info.duration} frames={frames} peaks={peaks} playhead={playhead} onSeek={seek} isVideo={isVideo} onFiles={(f, at, t) => void bring(f, at, t)} onPicture={(k, t) => void placePicture(k, t)} />
            </div>
          )}
        </div>

        <aside className="flex min-h-0 flex-col border-t border-line bg-canvas/40 lg:border-t-0 lg:border-l" aria-label={panelItem.title}>
          <h2 className="flex items-center gap-2 px-4 pt-4 pb-1 text-[0.98rem] font-semibold tracking-[-0.01em] text-ink">
            {panelItem === OVERLAY && (
              <button type="button" onClick={() => setTool("text")} aria-label="Back to text and graphics" title="Back to text and graphics" className="press -ml-1 flex h-6 w-6 items-center justify-center rounded-md text-mute hover:bg-sunken hover:text-ink">
                <ChevronLeft className="h-4 w-4" />
              </button>
            )}
            {panelItem.title}
          </h2>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            {!info ? (
              <p className="animate-pulse pt-2 text-[0.84rem] text-mute">{error ? "" : "Reading the file…"}</p>
            ) : (
              <>
                {panelItem.id === "media" && <MediaPanel looks={looks} onAdd={() => joinInput.current?.click()} onRecord={() => setRecording(true)} onPicture={(k) => void placePicture(k, playhead.get())} busy={busy} />}
                {panelItem.id === "cut" && <CutPanel duration={info.duration} hasAudio={info.hasAudio} />}
                {panelItem.id === "cut" && (
                  <>
                    <ClipSpeed />
                    {isVideo && <TransitionsSection clips={s.segments.length} />}
                    {s.segments.length > 1 && <SpeedSection />}
                  </>
                )}
                {panelItem.id === "zoom" && <AtPlayhead playhead={playhead} media={media}>{(now) => <ZoomPanel now={now} duration={info.duration} source={{ w: vw, h: vh }} />}</AtPlayhead>}
                {panelItem.id === "style" && <StylePanel />}
                {panelItem.id === "frame" && <FramePanel ratio={s.aspect ?? ratio} setRatio={setRatio} mode={s.aspect ? "fit" : frameMode} setMode={setFrameMode} turnedRatio={turnedRatio} />}
                {panelItem.id === "colour" && <ColourPanel frame={frames[Math.floor(frames.length / 3)]} />}
                {panelItem.id === "colour" && <AtPlayhead playhead={playhead} media={media}>{(now) => <EffectsPanel now={now} duration={info.duration} />}</AtPlayhead>}
                {panelItem.id === "text" && <AtPlayhead playhead={playhead} media={media}>{(now) => <VideoTextPanel now={now} duration={info.duration} />}</AtPlayhead>}
                {panelItem.id === "layers" && <AtPlayhead playhead={playhead} media={media}>{(now) => <VideoLayersPanel now={now} duration={info.duration} />}</AtPlayhead>}
                {panelItem.id === "motion" && <MotionPanel />}
                {panelItem.id === "audio" && <AudioPanel isVideo={isVideo} audioOut={audioOut} hasAudio={info.hasAudio} />}
              </>
            )}
          </div>

        </aside>
      </div>
    </section>
  );

  // called, not rendered as a component, so the panel keeps its state while the editor draws again
  function exportBody() {
    if (!file || !info) return null;
    const lossless = s.format === "wav" || s.format === "flac" || s.format === "gif";
    const VIDEO_SUB: Record<string, string> = { mp4: "Plays anywhere", webm: "For the web", mov: "Apple apps", mkv: "Keeps it all", gif: "No sound" };
    const audio: Choice<string>[] = AUDIO_FORMATS.map((f) => ({ id: f, label: f.toUpperCase() }));
    return (
      <>
        {isVideo && (
          <>
            <ExportHeading first>Video</ExportHeading>
            <ChoiceTiles layoutId="video-format" options={VIDEO_FORMATS.map((f) => ({ id: f, label: f.toUpperCase(), sub: VIDEO_SUB[f] }))} value={s.format} onChange={(f) => set({ format: f })} />
          </>
        )}
        <ExportHeading first={!isVideo}>{isVideo ? "Sound only" : "Format"}</ExportHeading>
        <ChoiceTiles layoutId="video-format" options={audio} value={s.format} onChange={(f) => set({ format: f })} cols={4} small />
        {!lossless && (
          <div className="flex items-center gap-2 pt-3.5">
            <span className="text-[0.76rem] font-semibold text-ink">Quality</span>
            <span className="ml-auto">
              <Segmented value={s.tier} onChange={(v) => set({ tier: v as typeof s.tier })} options={[{ value: "high", label: "High" }, { value: "balanced", label: "Balanced" }, { value: "small", label: "Small" }]} />
            </span>
          </div>
        )}
        {isVideo && !audioOut && s.segments.length === 1 && s.reels.length === 1 && s.format !== "gif" && (
          <div className="pt-2">
            <Switch label="Fast save" hint="No re-encoding when only the ends are trimmed; the cut lands on a key frame." checked={s.fast} onChange={(fast) => set({ fast })} />
          </div>
        )}
        {isVideo && !audioOut && s.format !== "gif" && (
          <>
            <div className="flex items-center gap-2 pt-3.5">
              <span className="text-[0.76rem] font-semibold text-ink">Size</span>
              <select aria-label="Resolution" value={s.height ?? ""} onChange={(e) => set({ height: e.target.value ? Number(e.target.value) : null })} className="ml-auto h-8 rounded-lg bg-sunken px-2 text-[0.76rem] font-medium text-ink-2">
                <option value="">Original</option>
                {HEIGHTS.filter((h) => h < layoutFor(vw, vh, { rotate: s.rotate, crop: s.crop, aspect: s.aspect }, null).outH).map((h) => (
                  <option key={h} value={h}>
                    {h >= 2160 ? "4K" : `${h}p`}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 pt-2">
              <span className="text-[0.76rem] font-semibold text-ink">Frame rate</span>
              <span className="ml-auto">
                <Segmented value={String(s.fps ?? "same")} onChange={(v) => set({ fps: v === "same" ? null : Number(v) })} options={[{ value: "same", label: "Same" }, { value: "60", label: "60" }, { value: "30", label: "30" }, { value: "24", label: "24" }]} />
              </span>
            </div>
          </>
        )}
        <p className="tabular pt-2.5 text-[0.72rem] text-faint">
          {clock(span.duration)}
          {isVideo && !audioOut ? `, ${final.outW} × ${final.outH}` : ""}
          {s.speed !== 1 ? `, ${s.speed}×` : ""}
          {s.mute && !audioOut ? ", no sound" : ""}
          {s.format === "gif" ? ", first 60 s, no sound" : ""}
        </p>
        <ExportPrimary label={`Save ${audioOut ? "audio" : s.format === "gif" ? "GIF" : "video"}`} onClick={() => void save()} busy={busy} disabled={busy || !s.format} />
        {busy && <ExportProgress label="Encoding" progress={progress} />}
        {error && <ExportError>{error}</ExportError>}
        <AnimatePresence initial={false}>
          {out && !busy && (
            <ExportDone key="done" onAgain={() => download(out.blob, out.name)} extra={<NextSteps blob={out.blob} name={out.name} from="video" />}>
              Saved, {bytes(file.size)} to {bytes(out.blob.size)}
            </ExportDone>
          )}
        </AnimatePresence>
        {out && !busy && (
          // the saved file itself, to check it
          out.ext === "gif" ? (
            <img src={out.url} alt="Preview of the GIF" className="mt-2 max-h-40 w-full rounded-[11px] object-contain" />
          ) : AUDIO_FORMATS.includes(out.ext) ? (
            <audio src={out.url} controls className="mt-2 w-full" />
          ) : (
            <video src={out.url} controls playsInline className="mt-2 max-h-40 w-full rounded-[11px] bg-black" />
          )
        )}
        {isVideo && (
          <div className="mt-3.5 border-t border-line pt-3">
            <button type="button" onClick={() => void snapshot()} className="press flex h-9 w-full items-center justify-center gap-2 rounded-[11px] bg-sunken text-[0.8rem] font-medium text-ink-2 hover:text-ink">
              <Camera className="h-4 w-4" /> Save this frame as a picture
            </button>
            <p className="pt-1.5 text-center text-[0.7rem] text-faint">The frame under the playhead, as a full size PNG.</p>
          </div>
        )}
      </>
    );
  }
}
