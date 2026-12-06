import { FastForward, ImagePlus, Plus, Scissors, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { framedPoint } from "@/engine/videoCompose";
import { BACKDROPS, NO_HIGHLIGHT, NO_STYLE, autoThreshold, autoZooms, backdropCss, quietParts, withoutQuiet, type FrameStyle, type HighlightKind, type Zoom } from "@/engine/videoSmart";
import { segId, useVideoStudio } from "@/state/videoStudio";
import { Dial, Section, chip } from "../image/ImagePanels";
import { ColorField, Note, Row, Switch } from "../pdf/panels/ui";
import { AnimatedBackgrounds } from "../ShaderBackgrounds";
import Segmented from "../ui/Segmented";
import { addZoom, analyseActivity, analyseLevels, rememberScale, useAnalysis } from "./smart";
import { clock } from "./time";

const bigBtn = "press flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent text-[0.86rem] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40";
const iconBtn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink disabled:opacity-40";
const linkBtn = "press text-[0.76rem] font-medium text-accent hover:underline";
const kbd = "rounded bg-sunken px-1 text-[0.66rem] font-semibold text-faint";

function Progress({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="relative mt-2 h-9 overflow-hidden rounded-xl bg-sunken" role="status">
      <div className={`absolute inset-y-0 left-0 bg-accent/15 transition-[width] duration-200 ${value === null ? "w-full animate-pulse" : ""}`} style={value === null ? undefined : { width: `${value * 100}%` }} />
      <p className="tabular relative flex h-full items-center justify-center text-[0.78rem] font-medium text-ink-2">
        {label}
        {value !== null && ` ${Math.round(value * 100)}%`}
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ zoom */

const HIGHLIGHTS: { id: HighlightKind; label: string }[] = [
  { id: "none", label: "None" },
  { id: "halo", label: "Glow" },
  { id: "ring", label: "Ring" },
  { id: "spotlight", label: "Spotlight" },
];

export function ZoomPanel({ now, duration, source }: { now: number; duration: number; source: { w: number; h: number } }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const track = useVideoStudio((st) => st.track);
  const progress = useAnalysis((a) => a.activity);
  const [amount, setAmount] = useState(2);
  const [note, setNote] = useState<string | null>(null);
  const zooms = [...s.zooms].sort((a, b) => a.from - b.from);
  const cur = zooms.find((z) => z.id === selected) ?? null;
  const update = (patch: Partial<Zoom>, key?: string) => cur && set((st) => ({ zooms: st.zooms.map((z) => (z.id === cur.id ? { ...z, ...patch } : z)) }), key ? `zoom-${cur.id}-${key}` : undefined);
  const hasAuto = s.zooms.some((z) => z.auto);

  const auto = async () => {
    setNote(null);
    const tr = await analyseActivity();
    if (!tr) return setNote("This browser couldn't read the frames of this video.");
    const st = useVideoStudio.getState().s;
    const made = autoZooms(tr, amount, duration, (x, y) => framedPoint(st, source.w, source.h, x, y));
    const manual = st.zooms.filter((z) => !z.auto);
    const fresh = made.filter((m) => !manual.some((z) => m.from < z.to && m.to > z.from)).map((m) => ({ ...m, id: segId() }));
    if (!fresh.length) {
      setNote(
        tr.busy > 0.4
          ? "Most of the picture changes all the time here, as in gameplay or camera footage, so there is no one spot to zoom on. Auto zoom is made for screen recordings; you can still add zooms by hand."
          : "Nothing stayed in one area long enough to zoom on. Add zooms by hand: play to a moment and press Z.",
      );
      return;
    }
    set({ zooms: [...manual, ...fresh] });
    setNote(`Added ${fresh.length} zoom${fresh.length > 1 ? "s" : ""}. Each is a bar on the timeline you can move, stretch or delete.`);
  };

  const pickHighlight = (kind: HighlightKind) => {
    set((st) => ({ highlight: { ...st.highlight, kind } }));
    if (kind !== "none") void analyseActivity();
  };

  return (
    <>
      <p className="pt-1 text-[0.8rem] leading-relaxed text-mute">Zoom in where things happen, the way screen recorders do. It works best on recordings of a screen.</p>
      <Section title="Auto zoom">
        <Dial label="Up to" min={1.25} max={3} step={0.05} value={amount} reset={2} unit="×" onChange={setAmount} />
        <button type="button" disabled={progress !== null} onClick={() => void auto()} className={`${bigBtn} mt-2`}>
          <Sparkles className="h-4 w-4" /> {hasAuto ? "Find the action again" : "Zoom on the action"}
        </button>
        {progress !== null && <Progress value={progress} label="Watching the video…" />}
        {note && <Note>{note}</Note>}
        {hasAuto && progress === null && (
          <button type="button" onClick={() => set((st) => ({ zooms: st.zooms.filter((z) => !z.auto) }))} className={`${linkBtn} mt-1`}>
            Remove the automatic zooms
          </button>
        )}
      </Section>

      <Section title={`Zooms${zooms.length ? ` (${zooms.length})` : ""}`}>
        <button type="button" onClick={() => addZoom(now, duration)} className={`${iconBtn} w-full`}>
          <Plus className="h-4 w-4" /> Zoom at the playhead <kbd className={kbd}>Z</kbd>
        </button>
        {zooms.length > 0 && (
          <ul className="mt-2 space-y-1">
            {zooms.map((z, i) => (
              <li key={z.id}>
                <button
                  type="button"
                  onClick={() => select(z.id)}
                  className={`press tabular flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.78rem] ${selected === z.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}
                >
                  <span className="w-14 font-medium">Zoom {i + 1}</span>
                  <span className="flex-1">
                    {clock(z.from)} – {clock(z.to)}
                  </span>
                  <span className="text-faint">
                    {z.scale}× {z.follow ? "follow" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {cur && (
        <Section title="This zoom">
          <Dial
            label="Amount"
            min={1.1}
            max={4}
            step={0.05}
            value={cur.scale}
            reset={2}
            unit="×"
            onChange={(v) => {
              rememberScale(v);
              update({ scale: v }, "scale");
            }}
          />
          <div className="py-1.5">
            <Segmented
              full
              value={cur.follow ? "follow" : "fixed"}
              onChange={(v) => {
                update({ follow: v === "follow" });
                if (v === "follow") void analyseActivity();
              }}
              options={[
                { value: "follow", label: "Follow the action" },
                { value: "fixed", label: "Hold a spot" },
              ]}
            />
          </div>
          <Note>{cur.follow ? (track ? "The camera glides after whatever moves, usually the pointer." : "Looking for the action first…") : "Pause and drag the box on the video to choose what it shows."}</Note>
          <div className="tabular mt-1 flex items-center gap-2 text-[0.78rem] text-ink-2">
            <button type="button" onClick={() => update({ from: Math.min(now, cur.to - 0.3) }, "from")} className={`${chip(false)} flex-1`} title="Start at the playhead">
              From {clock(cur.from)}
            </button>
            <button type="button" onClick={() => update({ to: Math.max(now, cur.from + 0.3) }, "to")} className={`${chip(false)} flex-1`} title="End at the playhead">
              To {clock(cur.to)}
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              set((st) => ({ zooms: st.zooms.filter((z) => z.id !== cur.id) }));
              select(null);
            }}
            className={`${iconBtn} mt-2 w-full text-bad hover:text-bad`}
          >
            <Trash2 className="h-4 w-4" /> Delete zoom
          </button>
        </Section>
      )}

      <Section title="Feel">
        <Dial label="Ease" min={0.2} max={1.5} step={0.05} value={s.zoomEase} reset={0.7} unit=" s" onChange={(v) => set({ zoomEase: v }, "zoom-ease")} />
        <Switch label="Motion blur" hint="Smears the picture a little while the camera moves fast, like a real lens." checked={s.zoomBlur} onChange={(zoomBlur) => set({ zoomBlur })} />
      </Section>

      <Section title="Highlight the action">
        <div className="grid grid-cols-4 gap-1.5">
          {HIGHLIGHTS.map((h) => (
            <button key={h.id} type="button" onClick={() => pickHighlight(h.id)} className={chip(s.highlight.kind === h.id)}>
              {h.label}
            </button>
          ))}
        </div>
        {s.highlight.kind !== "none" && (
          <>
            <Dial label="Size" min={10} max={100} value={s.highlight.size} reset={NO_HIGHLIGHT.size} onChange={(size) => set((st) => ({ highlight: { ...st.highlight, size } }), "hl-size")} />
            {s.highlight.kind !== "spotlight" && (
              <Row label="Colour">
                <ColorField label="Highlight colour" value={s.highlight.color} onChange={(color) => set((st) => ({ highlight: { ...st.highlight, color } }))} />
              </Row>
            )}
            <Note>It sits on the area that changes, usually the pointer or the text being typed, and fades away when nothing moves.</Note>
          </>
        )}
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ style */

const CARD: FrameStyle = { padding: 6, radius: 35, shadow: 55 };
const SHAPES: { label: string; value: number | null }[] = [
  { label: "Same", value: null },
  { label: "16:9", value: 16 / 9 },
  { label: "9:16", value: 9 / 16 },
  { label: "1:1", value: 1 },
  { label: "4:5", value: 4 / 5 },
];

export function StylePanel() {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const addAsset = useVideoStudio((st) => st.addAsset);
  const assets = useVideoStudio((st) => st.assets);
  const picker = useRef<HTMLInputElement>(null);
  const [wallpaper, setWallpaper] = useState<string | null>(null);
  const shown = s.style.padding > 0 || Boolean(s.aspect);
  const imageKey = s.fill.startsWith("i:") ? s.fill.slice(2) : null;

  useEffect(() => {
    const b = imageKey ? assets[imageKey] : undefined;
    if (!b) return setWallpaper(null);
    const u = URL.createObjectURL(b);
    setWallpaper(u);
    return () => URL.revokeObjectURL(u);
  }, [imageKey, assets]);

  /** a background alone shows nothing on a full frame, so the first pick also makes room for it */
  const pickFill = (fill: typeof s.fill) => set((st) => ({ fill, style: st.style.padding || st.aspect ? st.style : CARD }));
  const put = (patch: Partial<FrameStyle>, key: string) => set((st) => ({ style: { ...st.style, ...patch, padding: patch.padding ?? (st.style.padding || st.aspect ? st.style.padding : CARD.padding) } }), `style-${key}`);
  const swatch = (on: boolean) => `press aspect-square rounded-lg ring-offset-2 ring-offset-surface ${on ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-faint"}`;

  return (
    <>
      <p className="pt-1 text-[0.8rem] leading-relaxed text-mute">Set the video on a background as a card with rounded corners and a soft shadow.</p>
      <AnimatedBackgrounds
        fill={s.fill}
        look={s.shader}
        pick={(id, shader) => set((st) => ({ fill: `s:${id}`, shader, style: st.style.padding || st.aspect ? st.style : CARD }))}
        setLook={(patch, key) => set((st) => ({ shader: { ...st.shader, ...patch } }), key)}
      />
      <Section title="Background">
        <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label="Background">
          {BACKDROPS.map((b) => (
            <button key={b.id} type="button" role="radio" aria-checked={s.fill === `g:${b.id}`} aria-label={b.label} title={b.label} onClick={() => pickFill(`g:${b.id}`)} className={swatch(s.fill === `g:${b.id}`)} style={{ background: backdropCss(b) }} />
          ))}
          <button type="button" role="radio" aria-checked={s.fill === "blur"} aria-label="Blurred video" title="Blurred video" onClick={() => pickFill("blur")} className={`${swatch(s.fill === "blur")} bg-[linear-gradient(135deg,#6b7280,#1f2937)] blur-[0.5px]`} />
          <button type="button" role="radio" aria-checked={s.fill === "black"} aria-label="Black" title="Black" onClick={() => pickFill("black")} className={`${swatch(s.fill === "black")} bg-black`} />
          <button type="button" role="radio" aria-checked={s.fill === "white"} aria-label="White" title="White" onClick={() => pickFill("white")} className={`${swatch(s.fill === "white")} bg-white`} />
          <button
            type="button"
            role="radio"
            aria-checked={Boolean(imageKey)}
            aria-label="Your picture"
            title="Your picture"
            onClick={() => picker.current?.click()}
            className={`${swatch(Boolean(imageKey))} flex items-center justify-center bg-sunken bg-cover bg-center text-ink-2`}
            style={wallpaper ? { backgroundImage: `url(${wallpaper})` } : undefined}
          >
            {!wallpaper && <ImagePlus className="h-4 w-4" />}
          </button>
        </div>
        <input
          ref={picker}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) pickFill(`i:${addAsset(f)}`);
          }}
        />
        <Row label="Colour">
          <ColorField label="Background colour" value={s.fill.startsWith("#") ? s.fill : "#000000"} onChange={(c) => pickFill(c as `#${string}`)} />
        </Row>
      </Section>
      <Section title="Card">
        <Dial label="Padding" min={0} max={20} step={0.5} value={s.style.padding} reset={CARD.padding} unit="%" onChange={(padding) => put({ padding }, "pad")} />
        <Dial label="Corners" min={0} max={100} value={s.style.radius} reset={CARD.radius} onChange={(radius) => put({ radius }, "radius")} />
        <Dial label="Shadow" min={0} max={100} value={s.style.shadow} reset={CARD.shadow} onChange={(shadow) => put({ shadow }, "shadow")} />
        {!shown && <Note>Add padding or pick a shape below to see the background.</Note>}
      </Section>
      <Section title="Shape">
        <div className="grid grid-cols-5 gap-1.5">
          {SHAPES.map((r) => (
            <button key={r.label} type="button" onClick={() => set({ aspect: r.value, crop: null })} className={chip(s.aspect === r.value)}>
              {r.label}
            </button>
          ))}
        </div>
        <Note>A new shape fits the whole card inside it, for Reels, Shorts and posts.</Note>
      </Section>
      {(shown || s.fill !== "blur") && (
        <button type="button" onClick={() => set({ style: NO_STYLE, fill: "blur", aspect: null })} className={linkBtn}>
          Reset style
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ pauses */

/** Finds the pauses in the sound and cuts them away or plays them fast, like a jump cut edit. */
export function SmartCut({ duration }: { duration: number }) {
  const levels = useVideoStudio((st) => st.levels);
  const segments = useVideoStudio((st) => st.s.segments);
  const set = useVideoStudio((st) => st.set);
  const setAnalysis = useVideoStudio((st) => st.setAnalysis);
  const busy = useAnalysis((a) => a.levels);
  const [threshold, setThreshold] = useState<number | null>(null);
  const [min, setMin] = useState(0.7);
  const [tried, setTried] = useState(false);
  const thr = threshold ?? (levels ? autoThreshold(levels) : -40);
  // only the pauses inside clips that still play at their own pace are worth acting on
  const plain = useMemo(() => segments.filter((g) => (g.speed ?? 1) <= 1), [segments]);
  const parts = useMemo(() => {
    if (!levels) return [];
    return quietParts(levels, thr, min, 0.15, duration).flatMap(([a, b]) =>
      plain.flatMap((g) => {
        const s = Math.max(a, g.start);
        const e = Math.min(b, g.end);
        return e - s > 0.1 ? [[s, e] as [number, number]] : [];
      }),
    );
  }, [levels, thr, min, duration, plain]);
  const total = parts.reduce((t, [a, b]) => t + b - a, 0);

  useEffect(() => {
    setAnalysis({ marks: parts });
  }, [parts]);
  useEffect(() => () => setAnalysis({ marks: [] }), []);

  const apply = (speed: number | null) => {
    set((st) => {
      const fast = st.segments.filter((g) => (g.speed ?? 1) > 1);
      return { segments: [...withoutQuiet(st.segments.filter((g) => (g.speed ?? 1) <= 1), parts, speed, segId), ...fast] };
    });
  };

  return (
    <Section title="Smart cut">
      {!levels ? (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setTried(true);
              void analyseLevels();
            }}
            className={`${iconBtn} w-full`}
          >
            <Sparkles className="h-4 w-4" /> Find the pauses
          </button>
          {busy && <Progress value={null} label="Listening…" />}
          {tried && !busy && <Note tone="bad">This browser couldn't read the sound of this file.</Note>}
          <Note>Removes the silences between sentences, the way talking-head and tutorial videos are edited.</Note>
        </>
      ) : (
        <>
          <p className="tabular text-[0.8rem] text-ink-2">
            {parts.length ? (
              <>
                <span className="font-semibold text-ink">{parts.length}</span> pause{parts.length > 1 ? "s" : ""}, {clock(total)} in all, hatched on the timeline.
              </>
            ) : (
              "No pauses left at these settings."
            )}
          </p>
          <Dial label="Quieter than" min={-70} max={-10} value={thr} reset={autoThreshold(levels)} unit=" dB" signed onChange={setThreshold} />
          <Dial label="Longer than" min={0.3} max={3} step={0.1} value={min} reset={0.7} unit=" s" onChange={setMin} />
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={!parts.length} onClick={() => apply(null)} className={iconBtn}>
              <Scissors className="h-4 w-4" /> Cut them
            </button>
            <button type="button" disabled={!parts.length} onClick={() => apply(4)} className={iconBtn}>
              <FastForward className="h-4 w-4" /> Speed up 4×
            </button>
          </div>
          <Note>Each pause becomes its own clip, so you can undo, or bring back one by dragging an edge.</Note>
        </>
      )}
    </Section>
  );
}
