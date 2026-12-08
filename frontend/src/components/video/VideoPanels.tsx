import { Blend, ChevronDown, ChevronUp, Copy, Eye, EyeOff, FlipHorizontal2, FlipVertical2, Heart, ImagePlus, RotateCcw, RotateCw, Scissors, Square, Circle, Star, Trash2, Triangle, Wand2, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EQ_PRESETS } from "@/engine/audioFx";
import { BLEND_MODES, type BlendMode, type ShapeKind } from "@/engine/imageEdit";
import { ANIMS, Composer, LOOKS, NO_KEY, NO_LOOK, NO_MOTION, layoutFor, type Anim, type AnimKind, type DipKind, type Look, type Motion, type VideoLayer, type VideoText } from "@/engine/videoCompose";
import { spanOf, useVideoStudio } from "@/state/videoStudio";
import { byTape, reelAt, tapeTime } from "@/engine/videoReels";
import { canonical, extOf } from "@/engine/formats";
import { Dial, Section, TextEditor, chip, newText } from "../image/ImagePanels";
import { ColorField, Note, Row, Switch } from "../pdf/panels/ui";
import Select from "../ui/Select";
import { Effects, newLayer } from "../image/LayersPanel";
import { parseAny, toSrt, type Cue } from "@/engine/captions";
import { transcribe } from "@/engine/ai";
import { SmartCut } from "./SmartPanels";
import type { DenoiseStrength } from "@/engine/types";
import { clock } from "./time";

const iconBtn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";
const linkBtn = "press text-[0.76rem] font-medium text-accent hover:underline";
const kbd = "rounded bg-sunken px-1 text-[0.66rem] font-semibold text-faint";

/** Entrance, exit and a glide to a second position, for a text or a layer. */
function AnimSection({ anim, x, y, rotate, onChange }: { anim: Anim | undefined; x: number; y: number; rotate: number; onChange(a: Anim): void }) {
  const a = anim ?? {};
  const pick = (value: AnimKind | undefined, set: (k: AnimKind) => void, label: string) => (
    <Row label={label}>
      <Select value={value ?? "none"} onChange={(e) => set(e.target.value as AnimKind)} aria-label={label} className="w-44">
        {ANIMS.map((k) => (
          <option key={k.id} value={k.id}>
            {k.label}
          </option>
        ))}
      </Select>
    </Row>
  );
  const end = a.end;
  return (
    <Section title="Animation">
      {pick(a.in, (k) => onChange({ ...a, in: k }), "Enter")}
      {pick(a.out, (k) => onChange({ ...a, out: k }), "Exit")}
      <Dial label="Duration" min={0.1} max={2} step={0.1} value={a.len ?? 0.6} reset={0.6} unit="s" onChange={(v) => onChange({ ...a, len: v })} />
      <Switch label="Glide to another spot" checked={Boolean(end)} onChange={(on) => onChange({ ...a, end: on ? { x: Math.min(0.9, x + 0.15), y, scale: 1, rotate } : null })} />
      {end && (
        <>
          <Dial label="End across" min={0} max={100} value={Math.round(end.x * 100)} reset={50} unit="%" onChange={(v) => onChange({ ...a, end: { ...end, x: v / 100 } })} />
          <Dial label="End down" min={0} max={100} value={Math.round(end.y * 100)} reset={50} unit="%" onChange={(v) => onChange({ ...a, end: { ...end, y: v / 100 } })} />
          <Dial label="End size" min={10} max={300} value={Math.round(end.scale * 100)} reset={100} unit="%" onChange={(v) => onChange({ ...a, end: { ...end, scale: v / 100 } })} />
          <Dial label="End turn" min={-360} max={360} signed value={Math.round(end.rotate)} reset={0} unit="°" onChange={(v) => onChange({ ...a, end: { ...end, rotate: v } })} />
          <Note>The overlay travels from where you placed it to here over its whole time on screen.</Note>
        </>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ cut */

export function CutPanel({ now, duration, hasAudio }: { now: number; duration: number; hasAudio: boolean }) {
  const s = useVideoStudio((st) => st.s);
  const isVideo = useVideoStudio((st) => Boolean(st.info?.hasVideo));
  const pool = useVideoStudio((st) => st.pool);
  const moveClip = useVideoStudio((st) => st.moveClip);
  const [dragged, setDragged] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const nameOf = (start: number) => {
    const r = reelAt(s.reels, start);
    return pool.find((m) => m.id === r?.media)?.file.name ?? "";
  };
  const several = new Set(s.reels.map((r) => r.media)).size > 1;
  const set = useVideoStudio((st) => st.set);
  const split = useVideoStudio((st) => st.split);
  const removeSegment = useVideoStudio((st) => st.removeSegment);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const segs = [...s.segments].sort((a, b) => a.start - b.start);
  const span = spanOf(s);
  const canSplit = segs.some((g) => now > g.start + 0.05 && now < g.end - 0.05);
  // everything kept is one clip per reel, each running its full length
  const whole = byTape(s.reels).every((r) => segs.some((g) => g.start <= r.at + 0.001 && g.end >= r.at + r.dur - 0.001)) && segs.length === s.reels.length;
  return (
    <>
      <p className="tabular pt-1 text-[0.84rem] text-ink-2">
        Result <span className="font-semibold text-ink">{clock(span.duration)}</span> of {clock(duration, false)}
        {segs.length > 1 && `, ${segs.length} clips`}
      </p>
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={!canSplit} onClick={() => split(now)} className={`${iconBtn} disabled:opacity-40`} title="Split at the playhead (S)">
          <Scissors className="h-4 w-4" /> Split <kbd className={kbd}>S</kbd>
        </button>
        <button type="button" disabled={!selected || segs.length < 2 || !segs.some((g) => g.id === selected)} onClick={() => selected && removeSegment(selected)} className={`${iconBtn} disabled:opacity-40`} title="Delete the selected clip (Delete)">
          <Trash2 className="h-4 w-4" /> Delete
        </button>
      </div>
      {hasAudio && <SmartCut duration={duration} />}
      <Section title="Clips">
        <ul className="space-y-1" aria-label="Clips in play order">
          {segs.map((g, i) => (
            <li
              key={g.id}
              draggable={segs.length > 1}
              onDragStart={(e) => {
                setDragged(g.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", g.id);
              }}
              onDragOver={(e) => {
                if (!dragged) return;
                e.preventDefault();
                setOver(i);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged) moveClip(dragged, i);
                setDragged(null);
                setOver(null);
              }}
              onDragEnd={() => (setDragged(null), setOver(null))}
              className={`group flex items-center gap-1 rounded-lg ${over === i && dragged && dragged !== g.id ? "ring-2 ring-accent" : ""} ${dragged === g.id ? "opacity-50" : ""}`}
            >
              <button
                type="button"
                onClick={() => select(g.id)}
                title={segs.length > 1 ? "Drag to change the order" : undefined}
                className={`press tabular flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.78rem] ${segs.length > 1 ? "cursor-grab active:cursor-grabbing" : ""} ${selected === g.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}
              >
                <span className="w-12 shrink-0 font-medium">Clip {i + 1}</span>
                <span className="min-w-0 flex-1 truncate">{several ? nameOf(g.start) : `${clock(g.start)} – ${clock(g.end)}`}</span>
                <span className="shrink-0 text-faint">{clock(g.end - g.start)}</span>
              </button>
              {segs.length > 1 && (
                <span className="flex flex-col opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
                  <button type="button" disabled={i === 0} onClick={() => moveClip(g.id, i - 1)} aria-label={`Move clip ${i + 1} earlier`} className="press flex h-3.5 w-5 items-center justify-center text-mute hover:text-ink disabled:opacity-30">
                    <ChevronUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" disabled={i === segs.length - 1} onClick={() => moveClip(g.id, i + 1)} aria-label={`Move clip ${i + 1} later`} className="press flex h-3.5 w-5 items-center justify-center text-mute hover:text-ink disabled:opacity-30">
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {!whole && (
          <button type="button" onClick={() => set((st) => ({ segments: byTape(st.reels).map((r, k) => ({ id: k ? `${segs[0]?.id ?? "g0"}-${k}` : (segs[0]?.id ?? "g0"), start: r.at, end: r.at + r.dur })) }))} className={`${linkBtn} mt-2`}>
            Keep {s.reels.length > 1 ? "every clip whole" : `the whole ${isVideo ? "video" : "recording"}`}
          </button>
        )}
      </Section>
      <Note>
        Drag a clip's edges to trim it. Play to a moment and press <kbd className={kbd}>S</kbd> to split, then select the part you don't want and press <kbd className={kbd}>Delete</kbd>. <kbd className={kbd}>I</kbd> and{" "}
        <kbd className={kbd}>O</kbd> set where the clip under the playhead starts and ends. Drag clips in this list to change their order.
      </Note>
      {isVideo && segs.length === 1 && s.reels.length === 1 && (
        <Switch label="Fast cut" hint="No re-encoding, done in seconds, but the cut lands on the nearest key frame. Only when nothing else changes." checked={s.fast} onChange={(fast) => set({ fast })} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ frame */

const SHAPES: { label: string; value: number | null }[] = [
  { label: "Original", value: null },
  { label: "9:16", value: 9 / 16 },
  { label: "1:1", value: 1 },
  { label: "4:5", value: 4 / 5 },
  { label: "16:9", value: 16 / 9 },
  { label: "4:3", value: 4 / 3 },
];

export type FrameMode = "crop" | "fit";

export function FramePanel({ ratio, setRatio, mode, setMode, turnedRatio }: { ratio: number | null; setRatio(r: number | null): void; mode: FrameMode; setMode(m: FrameMode): void; turnedRatio: number }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const turn = (d: 90 | 270) => set({ rotate: ((s.rotate + d) % 360) as 0 | 90 | 180 | 270, crop: null });
  const centred = (r: number) => {
    // a frame of ratio r, as large as fits, in fractions of the turned picture
    const k = r / turnedRatio;
    return k < 1 ? { x: (1 - k) / 2, y: 0, w: k, h: 1 } : { x: 0, y: (1 - 1 / k) / 2, w: 1, h: 1 / k };
  };
  const pick = (r: number | null, m: FrameMode = mode) => {
    setRatio(r);
    if (!r) return set({ crop: null, aspect: null });
    if (m === "fit") set({ aspect: r, crop: null });
    else set({ aspect: null, crop: centred(r) });
  };
  return (
    <>
      <Section title="Rotate and flip">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => turn(270)} className={iconBtn}>
            <RotateCcw className="h-4 w-4" /> Left
          </button>
          <button type="button" onClick={() => turn(90)} className={iconBtn}>
            <RotateCw className="h-4 w-4" /> Right
          </button>
          <button type="button" aria-pressed={s.flipH} onClick={() => set({ flipH: !s.flipH, crop: null })} className={`${iconBtn} ${s.flipH ? "bg-accent-soft! text-accent!" : ""}`}>
            <FlipHorizontal2 className="h-4 w-4" /> Mirror
          </button>
          <button type="button" aria-pressed={s.flipV} onClick={() => set({ flipV: !s.flipV, crop: null })} className={`${iconBtn} ${s.flipV ? "bg-accent-soft! text-accent!" : ""}`}>
            <FlipVertical2 className="h-4 w-4" /> Upside down
          </button>
        </div>
      </Section>
      <Section title="Shape">
        <div className="grid grid-cols-3 gap-1.5">
          {SHAPES.map((r) => (
            <button key={r.label} type="button" onClick={() => pick(r.value)} className={chip(ratio === r.value)}>
              {r.label}
            </button>
          ))}
        </div>
        {ratio && (
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <button type="button" onClick={() => (setMode("crop"), pick(ratio, "crop"))} className={chip(mode === "crop")}>
              Crop to fill
            </button>
            <button type="button" onClick={() => (setMode("fit"), pick(ratio, "fit"))} className={chip(mode === "fit")}>
              Fit whole picture
            </button>
          </div>
        )}
        {s.aspect && (
          <div className="mt-2">
            <p className="mb-1 text-[0.76rem] text-mute">Background</p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["blur", "Blurred"],
                  ["black", "Black"],
                  ["white", "White"],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" onClick={() => set({ fill: v })} className={chip(s.fill === v)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Section>
      <Note>{s.aspect ? "The whole picture sits on a canvas of the new shape, for stories, Reels and Shorts." : "Drag the frame on the video, or its corners, to choose what to keep."}</Note>
      {(s.crop || s.aspect || s.rotate || s.flipH || s.flipV) && (
        <button type="button" onClick={() => (setRatio(null), set({ crop: null, aspect: null, rotate: 0, flipH: false, flipV: false }))} className={linkBtn}>
          Reset frame
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ resize */

const HEIGHTS = [2160, 1440, 1080, 720, 480, 360, 240];

export function ResizePanel({ outW, outH, fullH }: { outW: number; outH: number; fullH: number }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  return (
    <>
      <Section title="Resolution">
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={() => set({ height: null })} className={chip(!s.height)}>
            Original
          </button>
          {HEIGHTS.filter((h) => h < fullH).map((h) => (
            <button key={h} type="button" onClick={() => set({ height: h })} className={chip(s.height === h)}>
              {h >= 2160 ? "4K" : `${h}p`}
            </button>
          ))}
        </div>
        <p className="tabular mt-2 text-[0.76rem] text-mute">
          The result is {outW} × {outH} pixels.
        </p>
      </Section>
      <Section title="Frame rate">
        <div className="grid grid-cols-4 gap-1.5">
          {[null, 60, 30, 24].map((f) => (
            <button key={f ?? "o"} type="button" onClick={() => set({ fps: f })} className={chip(s.fps === f)}>
              {f ? `${f}` : "Same"}
            </button>
          ))}
        </div>
      </Section>
      <Note>Fewer pixels and frames make a much smaller file. 720p at 30 frames is plenty for phones and chats.</Note>
    </>
  );
}

/* ------------------------------------------------------------------ colour */

function useLookThumbs(frame: string | undefined) {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!frame) return;
    let live = true;
    const made: string[] = [];
    const img = new Image();
    img.src = frame;
    void img.decode().then(async () => {
      const w = 120;
      const h = Math.max(2, Math.round((img.naturalHeight / img.naturalWidth) * w));
      const out: Record<string, string> = {};
      for (const l of LOOKS) {
        const spec = { rotate: 0 as const, flipH: false, flipV: false, crop: null, aspect: null, fill: "black" as const, look: l.look, texts: [] };
        const c = new Composer(layoutFor(w, h, spec, null), spec, w, h).render((ctx, dw, dh) => ctx.drawImage(img, 0, 0, dw, dh), 0);
        const url = URL.createObjectURL(await c.convertToBlob({ type: "image/jpeg", quality: 0.8 }));
        made.push(url);
        out[l.id] = url;
      }
      if (live) setThumbs(out);
    }, () => {});
    return () => {
      live = false;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [frame]);
  return thumbs;
}

export function ColourPanel({ frame }: { frame: string | undefined }) {
  const look = useVideoStudio((st) => st.s.look);
  const set = useVideoStudio((st) => st.set);
  const thumbs = useLookThumbs(frame);
  const current = LOOKS.find((l) => JSON.stringify(l.look) === JSON.stringify(look))?.id;
  const dial = (k: keyof Look) => (v: number) => set((s) => ({ look: { ...s.look, [k]: v } }), `look-${k}`);
  return (
    <>
      <div className="grid grid-cols-3 gap-2 pt-1" role="radiogroup" aria-label="Look">
        {LOOKS.map((l) => (
          <button key={l.id} type="button" role="radio" aria-checked={current === l.id} onClick={() => set({ look: l.look })} className="press group text-center">
            <span className={`block aspect-video overflow-hidden rounded-lg bg-sunken ring-offset-2 ring-offset-surface ${current === l.id ? "ring-2 ring-accent" : "ring-1 ring-line group-hover:ring-faint"}`}>
              {thumbs[l.id] && <img src={thumbs[l.id]} alt="" className="h-full w-full object-cover" />}
            </span>
            <span className={`mt-1 block truncate text-[0.7rem] font-medium ${current === l.id ? "text-accent" : "text-mute"}`}>{l.label}</span>
          </button>
        ))}
      </div>
      <Section title="Light">
        <Dial label="Brightness" min={-100} max={100} value={look.brightness} onChange={dial("brightness")} signed />
        <Dial label="Contrast" min={-100} max={100} value={look.contrast} onChange={dial("contrast")} signed />
        <Dial label="Fade" min={0} max={100} value={look.fade} onChange={dial("fade")} />
      </Section>
      <Section title="Colour">
        <Dial label="Saturation" min={-100} max={100} value={look.saturation} onChange={dial("saturation")} signed />
        <Dial label="Warmth" min={-100} max={100} value={look.warmth} onChange={dial("warmth")} signed />
        <Dial label="Hue" min={-180} max={180} value={look.hue} onChange={dial("hue")} unit="°" signed />
      </Section>
      <Section title="Effects">
        <Dial label="Vignette" min={0} max={100} value={look.vignette} onChange={dial("vignette")} />
      </Section>
      <GreenScreen />
      <Note>The player shows exactly what the saved video gets. Double-click a slider to reset it.</Note>
      {current !== "none" && (
        <button type="button" onClick={() => set({ look: NO_LOOK })} className={linkBtn}>
          Reset colours
        </button>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ text */

export function VideoTextPanel({ now, duration }: { now: number; duration: number }) {
  const texts = useVideoStudio((st) => st.s.texts);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const picker = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  const file = useVideoStudio((st) => st.file);
  const hasAudio = useVideoStudio((st) => st.info?.hasAudio ?? true);
  const [listening, setListening] = useState<{ ctrl: AbortController; progress: number; stage: string } | null>(null);
  const [size, setSize] = useState<"tiny" | "base">("base");
  const addCues = (cues: Cue[]) =>
    set((st) => ({
      texts: [
        ...st.texts,
        ...cues
          .filter((c) => c.start < duration)
          .map((c) => ({
            ...newText(0.5, 0.86, { size: 0.055, text: c.text, box: "#000000b3", shadow: false, weight: 400 }),
            from: c.start,
            to: Math.min(duration, c.end),
          })),
      ],
    }));
  const importCaptions = async (f: File) => {
    const cues = parseAny(await f.text()).filter((c) => c.start < duration);
    if (!cues.length) {
      setNote("No captions found in that file. SRT, WebVTT, ASS and SBV work.");
      return;
    }
    addCues(cues);
    setNote(`Added ${cues.length} caption${cues.length > 1 ? "s" : ""}. Each is a text you can restyle or move on the timeline.`);
  };
  // whisper listens on the device and each line lands on the timeline as soon as it is heard
  const generate = async () => {
    if (!file || listening) return;
    const ctrl = new AbortController();
    setListening({ ctrl, progress: 0, stage: "starting" });
    setNote(null);
    let count = 0;
    try {
      const { pool, s: now } = useVideoStudio.getState();
      const used = pool.filter((m) => !m.error && now.reels.some((r) => r.media === m.id));
      let r: { language: string } = { language: "en" };
      for (const [i, m] of used.entries()) {
        // a cue heard in a file lands wherever that file's footage sits on the tape
        const place = (cue: Cue): Cue[] =>
          useVideoStudio.getState().s.reels.flatMap((rl) => {
            if (rl.media !== m.id) return [];
            const a = Math.max(cue.start, rl.from);
            const b = Math.min(cue.end, rl.from + rl.dur);
            return b - a > 0.05 ? [{ ...cue, start: tapeTime(rl, a), end: tapeTime(rl, b) }] : [];
          });
        r = await transcribe(
          m.file,
          canonical(extOf(m.file.name)),
          { size, language: "auto", translate: false },
          (p, stage) => setListening((l) => l && { ...l, progress: (i + p) / used.length, stage }),
          ctrl.signal,
          (cue) => {
            const placed = place(cue);
            count += placed.length;
            if (placed.length) addCues(placed);
          },
        );
      }
      setNote(count ? `Added ${count} caption${count > 1 ? "s" : ""} in ${new Intl.DisplayNames(["en"], { type: "language" }).of(r.language) ?? r.language}. Fix any word by selecting its text.` : "No speech was heard in this video.");
    } catch (e) {
      if (!ctrl.signal.aborted) setNote((e as Error).message || "The captions couldn't be made.");
      else if (count) setNote(`Stopped after ${count} caption${count > 1 ? "s" : ""}.`);
    } finally {
      setListening(null);
    }
  };
  const exportCaptions = () => {
    const url = URL.createObjectURL(new Blob([toSrt(texts.map((t) => ({ start: t.from, end: t.to, text: t.text })))], { type: "application/x-subrip" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "captions.srt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  return (
    <>
    <Section title="Captions">
      {listening ? (
        <div className="mb-2 flex items-center gap-2" role="status">
          <div className="relative h-8 flex-1 overflow-hidden rounded-lg bg-sunken">
            <div className="absolute inset-y-0 left-0 bg-accent/20 transition-[width] duration-300" style={{ width: `${Math.round(listening.progress * 100)}%` }} />
            <p className="tabular relative flex h-full items-center px-2.5 text-[0.76rem] text-ink-2">
              {Math.round(listening.progress * 100)}% {listening.stage}
            </p>
          </div>
          <button type="button" className={iconBtn} onClick={() => listening.ctrl.abort()}>
            Stop
          </button>
        </div>
      ) : (
        <div className="mb-2 flex gap-2">
          <button type="button" className={`${iconBtn} flex-1 disabled:opacity-40`} disabled={!file || !hasAudio} onClick={() => void generate()} data-testid="generate-captions">
            Generate captions
          </button>
          <Select value={size} onChange={(e) => setSize(e.target.value as "tiny" | "base")} aria-label="Speech model">
            <option value="tiny">Fast</option>
            <option value="base">Accurate</option>
          </Select>
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className={iconBtn} onClick={() => picker.current?.click()}>
          Import subtitles
        </button>
        <button type="button" className={`${iconBtn} disabled:opacity-40`} disabled={!texts.length} onClick={exportCaptions}>
          Export .srt
        </button>
      </div>
      <input ref={picker} type="file" accept=".srt,.vtt,.ass,.ssa,.sbv,text/vtt,application/x-subrip" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importCaptions(f); }} />
      {note && <Note>{note}</Note>}
    </Section>
    <TextEditor<VideoText>
      texts={texts}
      selected={selected}
      onSelect={select}
      onChange={(fn, key) => set((s) => ({ texts: fn(s.texts) }), key)}
      make={(patch) => ({ ...newText(0.5, 0.82, { size: 0.07, ...patch }), from: now, to: Math.min(duration, now + 3) })}
      hint="Click the video to add text at the playhead. Its bar on the timeline sets when it shows; drag the bar or its edges."
      extra={(t, setT) => (
        <>
        <AnimSection anim={t.anim} x={t.x} y={t.y} rotate={t.rotate} onChange={(anim) => setT({ anim }, "text-anim")} />
        <Section title="Timing">
          <div className="tabular flex items-center gap-2 text-[0.78rem] text-ink-2">
            <button type="button" onClick={() => setT({ from: Math.min(now, t.to - 0.1) }, "text-from")} className={`${chip(false)} flex-1`} title="Start at the playhead">
              From {clock(t.from)}
            </button>
            <button type="button" onClick={() => setT({ to: Math.max(now, t.from + 0.1) }, "text-to")} className={`${chip(false)} flex-1`} title="End at the playhead">
              To {clock(t.to)}
            </button>
          </div>
          <div className="mt-1.5 flex gap-1" role="group" aria-label="Show for">
            {[1, 2, 3, 5, 10].map((sec) => {
              const len = Math.min(sec, duration - t.from);
              return (
                <button key={sec} type="button" onClick={() => setT({ to: t.from + len }, "text-to")} className={`${chip(Math.abs(t.to - t.from - sec) < 0.01)} flex-1 px-0!`} title={`Show for ${sec} seconds`}>
                  {sec}s
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[0.74rem] text-faint">Click From or To to move that end to the playhead. Shown for {clock(t.to - t.from)}.</p>
          <button type="button" onClick={() => setT({ from: 0, to: duration })} className={`${linkBtn} mt-1`}>
            Show for the whole video
          </button>
        </Section>
        </>
      )}
    />
    <AddGraphics now={now} duration={duration} />
    <LayersLink />
    </>
  );
}

function LayersLink() {
  const n = useVideoStudio((st) => st.s.layers.length);
  const setTool = useVideoStudio((st) => st.setTool);
  if (!n) return null;
  return (
    <button type="button" onClick={() => setTool("layers")} className={`${linkBtn} -mt-2 px-4`}>
      Edit {n === 1 ? "the overlay" : `all ${n} overlays`}
    </button>
  );
}

/* ------------------------------------------------------------------ speed */

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 4, 8];

export function SpeedPanel() {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const span = spanOf(s);
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5 pt-1">
        {SPEEDS.map((v) => (
          <button key={v} type="button" onClick={() => set({ speed: v })} className={chip(s.speed === v)}>
            {v}×{v === 1 ? " normal" : ""}
          </button>
        ))}
      </div>
      <ClipSpeed />
      <p className="tabular mt-3 text-[0.84rem] text-ink-2">
        The result lasts <span className="font-semibold text-ink">{clock(span.duration)}</span>.
      </p>
      <Note>The sound speeds up or slows down with the picture and its pitch follows, like a tape. Mute it in Sound for a silent timelapse.</Note>
    </>
  );
}

/* ------------------------------------------------------------------ sound */

const DENOISE: { id: DenoiseStrength; label: string; hint: string }[] = [
  { id: "light", label: "Light", hint: "Takes the edge off; keeps some of the room" },
  { id: "balanced", label: "Balanced", hint: "Removes most noise, voices stay natural" },
  { id: "strong", label: "Strong", hint: "Silence between words; best for wind and loud noise" },
];

export function AudioPanel({ isVideo, audioOut, hasAudio }: { isVideo: boolean; audioOut: boolean; hasAudio: boolean }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const span = spanOf(s);
  const maxFade = Math.max(0.1, Math.min(10, span.duration / 2));
  if (!hasAudio) return <Note>This video has no sound track.</Note>;
  return (
    <>
      {isVideo && !audioOut && <Switch label="Mute" hint="Removes the sound track." checked={s.mute} onChange={(mute) => set({ mute })} />}
      <div className={s.mute && !audioOut ? "pointer-events-none opacity-40" : ""}>
        <Section title="Level">
          <Dial label="Volume" min={-20} max={20} step={0.5} value={s.volume} onChange={(volume) => set({ volume }, "volume")} unit=" dB" signed />
          <Dial label="Fade in" min={0} max={maxFade} step={0.1} value={Math.min(s.fadeIn, maxFade)} onChange={(fadeIn) => set({ fadeIn }, "fade-in")} unit=" s" />
          <Dial label="Fade out" min={0} max={maxFade} step={0.1} value={Math.min(s.fadeOut, maxFade)} onChange={(fadeOut) => set({ fadeOut }, "fade-out")} unit=" s" />
        </Section>
        <EqSection />
        <Section title="Clean up">
          <Switch label="Remove background noise" hint="An AI model filters out hum, fans, traffic and wind and keeps voices. It runs on your device when you save." checked={s.denoise} onChange={(denoise) => set({ denoise })} />
          {s.denoise && (
            <div className="mt-2 grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Noise removal strength">
              {DENOISE.map((d) => (
                <button key={d.id} type="button" role="radio" aria-checked={s.denoiseStrength === d.id} title={d.hint} onClick={() => set({ denoiseStrength: d.id })} className={chip(s.denoiseStrength === d.id)}>
                  {d.label}
                </button>
              ))}
            </div>
          )}
          {s.denoise && (
            <p className="mt-1 flex items-center gap-1.5 text-[0.74rem] text-faint">
              <Wand2 className="h-3.5 w-3.5" /> Applied on save; the preview plays the original sound.
            </p>
          )}
        </Section>
      </div>
      <Note>Press play to hear the level and fades. Loud peaks are softly limited, so they don't crackle.</Note>
    </>
  );
}

/* ------------------------------------------------------------------ green screen */

function GreenScreen() {
  const key = useVideoStudio((st) => st.s.key);
  const set = useVideoStudio((st) => st.set);
  const put = (patch: Partial<typeof key>, k?: string) => set((s) => ({ key: { ...s.key, ...patch } }), k ? `key-${k}` : undefined);
  return (
    <Section title="Green screen">
      <Switch label="Remove a colour" hint="Pick the backdrop colour and what to show instead. Put a picture or a gradient in Overlay below it to replace the scene." checked={key.enabled} onChange={(enabled) => put({ enabled })} />
      {key.enabled && (
        <>
          <Row label="Key colour">
            <ColorField label="Key colour" value={key.color} onChange={(color) => put({ color })} />
          </Row>
          <div className="flex gap-1.5 py-1">
            {[
              ["#00b140", "Green"],
              ["#0047bb", "Blue"],
            ].map(([c, l]) => (
              <button key={c} type="button" onClick={() => put({ color: c! })} className={chip(key.color === c)}>
                {l}
              </button>
            ))}
          </div>
          <Dial label="Tolerance" min={0} max={100} value={key.tolerance} reset={38} onChange={(v) => put({ tolerance: v }, "tol")} />
          <Dial label="Softness" min={0} max={100} value={key.softness} reset={22} onChange={(v) => put({ softness: v }, "soft")} />
          <Row label="Behind">
            <ColorField label="Backdrop" value={key.backdrop === "transparent" ? "#000000" : key.backdrop} onChange={(backdrop) => put({ backdrop })} />
          </Row>
          <button type="button" onClick={() => set({ key: NO_KEY })} className={`${linkBtn} mt-1`}>
            Reset
          </button>
        </>
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ overlays */

const SHAPE_BUTTONS: { id: ShapeKind; label: string; icon: LucideIcon }[] = [
  { id: "rect", label: "Rectangle", icon: Square },
  { id: "ellipse", label: "Ellipse", icon: Circle },
  { id: "triangle", label: "Triangle", icon: Triangle },
  { id: "star", label: "Star", icon: Star },
  { id: "heart", label: "Heart", icon: Heart },
];

/** Logos, gradients and shapes laid over the picture; adding one opens it for editing. */
export function AddGraphics({ now, duration }: { now: number; duration: number }) {
  const set = useVideoStudio((st) => st.set);
  const select = useVideoStudio((st) => st.select);
  const setTool = useVideoStudio((st) => st.setTool);
  const addAsset = useVideoStudio((st) => st.addAsset);
  const picker = useRef<HTMLInputElement>(null);
  const timing = () => ({ from: now, to: Math.min(duration, now + Math.max(2, duration / 4)) });
  const add = (l: VideoLayer) => {
    set((st) => ({ layers: [...st.layers, l] }));
    select(l.id);
    setTool("layers");
  };
  const addImage = async (file: File) => {
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      return;
    }
    const ratio = bmp.height / bmp.width;
    bmp.close();
    add({ ...newLayer({ kind: "image", name: file.name.replace(/\.[^.]+$/, "") || "Image", asset: addAsset(file), w: 0.3, ratio, x: 0.82, y: 0.15 }), ...timing() });
  };
  const btn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";
  return (
    <>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && void addImage(e.target.files[0]), (e.target.value = ""))} />
      <Section title="Graphics">
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={() => picker.current?.click()}>
            <ImagePlus className="h-4 w-4" /> Logo or image
          </button>
          <button type="button" className={btn} onClick={() => add({ ...newLayer({ kind: "gradient", name: "Gradient", w: 1, ratio: 9 / 16, blend: "soft-light", opacity: 70 }), ...timing() })}>
            <Blend className="h-4 w-4" /> Gradient
          </button>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-1">
          {SHAPE_BUTTONS.map((b) => (
            <button key={b.id} type="button" title={b.label} aria-label={`Add ${b.label.toLowerCase()}`} onClick={() => add({ ...newLayer({ name: b.label, shape: b.id, ratio: b.id === "rect" ? 0.5 : 1, w: 0.3 }), ...timing() })} className="press flex h-9 items-center justify-center rounded-lg bg-sunken text-ink-2 hover:text-ink">
              <b.icon className="h-4 w-4" />
            </button>
          ))}
        </div>
        <Note>Overlays show for a stretch of the video. Drag their bar on the timeline to time them, and drag them on the picture to place them.</Note>
      </Section>
    </>
  );
}

export function VideoLayersPanel({ now, duration }: { now: number; duration: number }) {
  const layers = useVideoStudio((st) => st.s.layers);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const cur = layers.find((l) => l.id === selected) ?? null;
  const update = (patch: Partial<VideoLayer>, key?: string) => cur && set((st) => ({ layers: st.layers.map((l) => (l.id === cur.id ? { ...l, ...patch } : l)) }), key ? `vlayer-${cur.id}-${key}` : undefined);
  const btn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";
  const add = (l: VideoLayer) => {
    set((st) => ({ layers: [...st.layers, l] }));
    select(l.id);
  };
  const move = (id: string, dir: -1 | 1) =>
    set((st) => {
      const i = st.layers.findIndex((l) => l.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= st.layers.length) return {};
      const next = [...st.layers];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return { layers: next };
    });
  return (
    <>
      <AddGraphics now={now} duration={duration} />
      <Section title={`Overlays${layers.length ? ` (${layers.length})` : ""}`}>
        {!layers.length ? (
          <Note>Nothing yet.</Note>
        ) : (
          <ul className="space-y-1">
            {[...layers].reverse().map((l) => {
              const on = l.id === selected;
              return (
                <li key={l.id} className={`flex items-center gap-1 rounded-lg px-1.5 py-1 ${on ? "bg-accent-soft ring-1 ring-accent/30" : "bg-sunken"}`}>
                  <button type="button" aria-label={l.visible ? "Hide" : "Show"} onClick={() => set((st) => ({ layers: st.layers.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)) }))} className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:text-ink">
                    {l.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-faint" />}
                  </button>
                  <button type="button" onClick={() => select(l.id)} className={`min-w-0 flex-1 truncate text-left text-[0.8rem] ${on ? "font-semibold text-accent" : "text-ink"}`}>
                    {l.name}
                    <span className="tabular ml-1.5 text-[0.7rem] font-normal text-faint">{clock(l.from)} to {clock(l.to)}</span>
                  </button>
                  <button type="button" aria-label="Bring forward" onClick={() => move(l.id, 1)} className="press px-1 text-[0.8rem] text-mute hover:text-ink">
                    ↑
                  </button>
                  <button type="button" aria-label="Send back" onClick={() => move(l.id, -1)} className="press px-1 text-[0.8rem] text-mute hover:text-ink">
                    ↓
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
      {cur && (
        <Section title={cur.name}>
          <div className="tabular mb-1 flex items-center gap-2 text-[0.78rem] text-ink-2">
            <button type="button" onClick={() => update({ from: Math.min(now, cur.to - 0.1) }, "from")} className={`${chip(false)} flex-1`} title="Start at the playhead">
              From {clock(cur.from)}
            </button>
            <button type="button" onClick={() => update({ to: Math.max(now, cur.from + 0.1) }, "to")} className={`${chip(false)} flex-1`} title="End at the playhead">
              To {clock(cur.to)}
            </button>
          </div>
          <button type="button" onClick={() => update({ from: 0, to: duration })} className={`${linkBtn} mb-1`}>
            Show for the whole video
          </button>
          <Row label="Blend">
            <Select value={cur.blend} onChange={(e) => update({ blend: e.target.value as BlendMode })} aria-label="Blend mode" className="w-40">
              {BLEND_MODES.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </Select>
          </Row>
          <Dial label="Opacity" min={0} max={100} value={cur.opacity} reset={100} unit="%" onChange={(v) => update({ opacity: v }, "op")} />
          <Dial label="Size" min={2} max={200} value={Math.round(cur.w * 100)} reset={30} unit="%" onChange={(v) => update({ w: v / 100 }, "w")} />
          <Dial label="Rotate" min={-180} max={180} signed value={Math.round(cur.rotate)} unit="°" onChange={(v) => update({ rotate: v }, "rot")} />
          <Dial label="Feather" min={0} max={100} value={cur.feather} onChange={(v) => update({ feather: v }, "feather")} />
          {cur.kind === "shape" && (
            <Row label="Fill">
              <ColorField label="Fill" value={cur.color} onChange={(color) => update({ color })} />
            </Row>
          )}
          {cur.kind === "gradient" && (
            <>
              <Row label="From">
                <ColorField label="From" value={cur.color} onChange={(color) => update({ color })} />
              </Row>
              <Row label="To">
                <ColorField label="To" value={cur.color2} onChange={(color2) => update({ color2 })} />
              </Row>
              <Dial label="Angle" min={0} max={360} value={cur.angle} reset={45} unit="°" onChange={(v) => update({ angle: v }, "angle")} />
            </>
          )}
          <Effects cur={cur} update={update} />
          <AnimSection anim={cur.anim} x={cur.x} y={cur.y} rotate={cur.rotate} onChange={(anim) => update({ anim }, "anim")} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={btn} onClick={() => add({ ...cur, id: newLayer().id, name: `${cur.name} copy`, x: Math.min(1, cur.x + 0.04), y: Math.min(1, cur.y + 0.04) })}>
              <Copy className="h-4 w-4" /> Duplicate
            </button>
            <button
              type="button"
              className={`${btn} text-bad hover:text-bad`}
              onClick={() => {
                set((st) => ({ layers: st.layers.filter((l) => l.id !== cur.id) }));
                select(null);
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        </Section>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ motion */

const MOTIONS: { label: string; m: Motion }[] = [
  { label: "None", m: NO_MOTION },
  { label: "Slow zoom in", m: { ...NO_MOTION, zoomTo: 1.25 } },
  { label: "Slow zoom out", m: { ...NO_MOTION, zoomFrom: 1.25 } },
  { label: "Pan right", m: { ...NO_MOTION, zoomFrom: 1.2, zoomTo: 1.2, panFromX: -1, panToX: 1 } },
  { label: "Pan left", m: { ...NO_MOTION, zoomFrom: 1.2, zoomTo: 1.2, panFromX: 1, panToX: -1 } },
  { label: "Push in, drift up", m: { ...NO_MOTION, zoomTo: 1.35, panFromY: 0.6, panToY: -0.4 } },
];

const DIPS: { id: DipKind; label: string; hint: string }[] = [
  { id: "none", label: "Hard cut", hint: "Straight from one clip to the next" },
  { id: "black", label: "Dip to black", hint: "Fades out and back in through black" },
  { id: "white", label: "Dip to white", hint: "Fades out and back in through white" },
  { id: "flash", label: "Flash cut", hint: "A burst of light on the cut" },
  { id: "wipe", label: "Wipe", hint: "A dark edge sweeps across, covering one clip and uncovering the next" },
  { id: "defocus", label: "Defocus", hint: "The picture blurs out of focus and back on the cut" },
  { id: "hitchcock", label: "Hitchcock", hint: "Tones give way one by one, from the highlights or from the shadows" },
];

/** sensible lengths when a transition is picked, so a flash stays a flash */
const DIP_LENGTH: Partial<Record<DipKind, number>> = { flash: 0.25, wipe: 0.8, defocus: 0.8, hitchcock: 1.2, black: 0.5, white: 0.5 };

export function MotionPanel({ clips }: { clips: number }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const m = s.motion;
  const on = (v: Partial<Motion>, k: string) => set((st) => ({ motion: { ...st.motion, ...v } }), `motion-${k}`);
  const current = MOTIONS.find((x) => JSON.stringify(x.m) === JSON.stringify(m))?.label;
  return (
    <>
      <Section title="Camera move">
        <div className="grid grid-cols-2 gap-1.5">
          {MOTIONS.map((x) => (
            <button key={x.label} type="button" onClick={() => set({ motion: x.m })} className={chip(current === x.label)}>
              {x.label}
            </button>
          ))}
        </div>
        <p className="mt-2 mb-0.5 text-[0.76rem] font-medium text-ink-2">Fine tune</p>
        <Dial label="Start zoom" min={1} max={3} step={0.01} value={m.zoomFrom} reset={1} unit="×" onChange={(v) => on({ zoomFrom: v }, "zf")} />
        <Dial label="End zoom" min={1} max={3} step={0.01} value={m.zoomTo} reset={1} unit="×" onChange={(v) => on({ zoomTo: v }, "zt")} />
        <Dial label="Start x" min={-1} max={1} step={0.05} signed value={m.panFromX} onChange={(v) => on({ panFromX: v }, "pfx")} />
        <Dial label="End x" min={-1} max={1} step={0.05} signed value={m.panToX} onChange={(v) => on({ panToX: v }, "ptx")} />
        <Dial label="Start y" min={-1} max={1} step={0.05} signed value={m.panFromY} onChange={(v) => on({ panFromY: v }, "pfy")} />
        <Dial label="End y" min={-1} max={1} step={0.05} signed value={m.panToY} onChange={(v) => on({ panToY: v }, "pty")} />
        <Note>The picture slowly zooms and slides over the whole video, easing in and out. Zoom is needed for a pan to have room to move.</Note>
      </Section>
      <Section title="Transitions">
        <div className="grid grid-cols-2 gap-1.5">
          {DIPS.map((d) => (
            <button key={d.id} type="button" title={d.hint} onClick={() => set({ dip: { ...s.dip, kind: d.id, length: DIP_LENGTH[d.id] ?? s.dip.length } })} className={chip(s.dip.kind === d.id)}>
              {d.label}
            </button>
          ))}
        </div>
        {s.dip.kind !== "none" && (
          <>
            <p className="mt-2 text-[0.74rem] text-faint">{DIPS.find((d) => d.id === s.dip.kind)?.hint}.</p>
            <Dial label="Length" min={s.dip.kind === "flash" ? 0.1 : 0.2} max={s.dip.kind === "flash" ? 1 : 3} step={0.05} value={s.dip.length} reset={DIP_LENGTH[s.dip.kind] ?? 0.5} unit=" s" onChange={(length) => set({ dip: { ...s.dip, length } }, "dip-len")} />
          </>
        )}
        {(s.dip.kind === "flash" || s.dip.kind === "defocus") && (
          <Dial label={s.dip.kind === "flash" ? "Brightness" : "Blur"} min={10} max={100} value={s.dip.strength ?? (s.dip.kind === "flash" ? 90 : 60)} reset={s.dip.kind === "flash" ? 90 : 60} unit="%" onChange={(strength) => set({ dip: { ...s.dip, strength } }, "dip-str")} />
        )}
        {s.dip.kind === "hitchcock" && (
          <div className="mt-1 grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Where it starts">
            {(
              [
                ["shadows", "From the shadows"],
                ["lights", "From the lights"],
              ] as const
            ).map(([v, label]) => (
              <button key={v} type="button" role="radio" aria-checked={(s.dip.from ?? "shadows") === v} onClick={() => set({ dip: { ...s.dip, from: v } })} className={chip((s.dip.from ?? "shadows") === v)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <Note>{clips > 1 ? `Applied at each of the ${clips - 1} cut${clips > 2 ? "s" : ""} between your clips. Press R by a cut to watch two seconds either side of it.` : "Split the video into clips on the Cut tab and the transition plays at every cut."}</Note>
      </Section>
      <Section title="Fade the picture">
        <Dial label="From black" min={0} max={5} step={0.1} value={s.vfadeIn} onChange={(v) => set({ vfadeIn: v }, "vfi")} unit=" s" />
        <Dial label="To black" min={0} max={5} step={0.1} value={s.vfadeOut} onChange={(v) => set({ vfadeOut: v }, "vfo")} unit=" s" />
      </Section>
    </>
  );
}

/* ------------------------------------------------------------------ equaliser */

export function EqSection() {
  const eq = useVideoStudio((st) => st.s.eq);
  const set = useVideoStudio((st) => st.set);
  const current = EQ_PRESETS.find((p) => p.eq.low === eq.low && p.eq.mid === eq.mid && p.eq.high === eq.high)?.id;
  const put = (patch: Partial<typeof eq>, k: string) => set((s) => ({ eq: { ...s.eq, ...patch } }), `eq-${k}`);
  return (
    <Section title="Equaliser">
      <div className="mb-1.5 grid grid-cols-3 gap-1.5">
        {EQ_PRESETS.map((p) => (
          <button key={p.id} type="button" onClick={() => set({ eq: p.eq })} className={chip(current === p.id)}>
            {p.label}
          </button>
        ))}
      </div>
      <Dial label="Bass" min={-12} max={12} step={0.5} signed value={eq.low} unit=" dB" onChange={(v) => put({ low: v }, "l")} />
      <Dial label="Voice" min={-12} max={12} step={0.5} signed value={eq.mid} unit=" dB" onChange={(v) => put({ mid: v }, "m")} />
      <Dial label="Treble" min={-12} max={12} step={0.5} signed value={eq.high} unit=" dB" onChange={(v) => put({ high: v }, "h")} />
      <p className="mt-1 text-[0.74rem] text-faint">You hear it as you play, and the saved file gets the same.</p>
    </Section>
  );
}

/* ------------------------------------------------------------------ clip speed */

export function ClipSpeed() {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const seg = s.segments.find((g) => g.id === selected);
  const choices = [0.25, 0.5, 1, 2, 4, 8];
  return (
    <Section title="This clip">
      {!seg ? (
        <Note>Select a clip on the timeline to give it its own speed: slow motion for one moment, fast forward through another.</Note>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-1.5">
            {choices.map((v) => (
              <button key={v} type="button" onClick={() => set((st) => ({ segments: st.segments.map((g) => (g.id === seg.id ? { ...g, speed: v === 1 ? undefined : v } : g)) }))} className={chip((seg.speed ?? 1) === v)}>
                {v}×
              </button>
            ))}
          </div>
          <Dial label="Custom" min={0.1} max={16} step={0.05} value={seg.speed ?? 1} reset={1} unit="×" onChange={(v) => set((st) => ({ segments: st.segments.map((g) => (g.id === seg.id ? { ...g, speed: v === 1 ? undefined : v } : g)) }), `seg-speed-${seg.id}`)} />
        </>
      )}
    </Section>
  );
}
