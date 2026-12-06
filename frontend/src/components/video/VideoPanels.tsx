import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw, Scissors, Trash2, Wand2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Composer, LOOKS, NO_LOOK, layoutFor, type Look, type VideoText } from "@/engine/videoCompose";
import { spanOf, useVideoStudio } from "@/state/videoStudio";
import { Dial, Section, TextEditor, chip, newText } from "../image/ImagePanels";
import { Note, Switch } from "../pdf/panels/ui";
import { clock } from "./time";

const iconBtn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";
const linkBtn = "press text-[0.76rem] font-medium text-accent hover:underline";
const kbd = "rounded bg-sunken px-1 text-[0.66rem] font-semibold text-faint";

/* ------------------------------------------------------------------ cut */

export function CutPanel({ now, duration, isVideo }: { now: number; duration: number; isVideo: boolean }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const split = useVideoStudio((st) => st.split);
  const removeSegment = useVideoStudio((st) => st.removeSegment);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const segs = [...s.segments].sort((a, b) => a.start - b.start);
  const span = spanOf(s);
  const canSplit = segs.some((g) => now > g.start + 0.05 && now < g.end - 0.05);
  const whole = segs.length === 1 && segs[0]!.start <= 0.001 && segs[0]!.end >= duration - 0.001;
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
      <Section title="Clips">
        <ul className="space-y-1">
          {segs.map((g, i) => (
            <li key={g.id}>
              <button
                type="button"
                onClick={() => select(g.id)}
                className={`press tabular flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.78rem] ${selected === g.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}
              >
                <span className="w-12 font-medium">Clip {i + 1}</span>
                <span className="flex-1">
                  {clock(g.start)} – {clock(g.end)}
                </span>
                <span className="text-faint">{clock(g.end - g.start)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!whole && (
          <button type="button" onClick={() => set({ segments: [{ id: segs[0]?.id ?? "g0", start: 0, end: duration }] })} className={`${linkBtn} mt-2`}>
            Keep the whole {isVideo ? "video" : "recording"}
          </button>
        )}
      </Section>
      <Note>
        Drag a clip's edges to trim it. Play to a moment and press <kbd className={kbd}>S</kbd> to split, then select the part you don't want and press <kbd className={kbd}>Delete</kbd>. <kbd className={kbd}>I</kbd> and{" "}
        <kbd className={kbd}>O</kbd> set where the clip under the playhead starts and ends.
      </Note>
      {isVideo && segs.length === 1 && (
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
  return (
    <TextEditor<VideoText>
      texts={texts}
      selected={selected}
      onSelect={select}
      onChange={(fn, key) => set((s) => ({ texts: fn(s.texts) }), key)}
      make={(patch) => ({ ...newText(0.5, 0.82, { size: 0.07, ...patch }), from: now, to: Math.min(duration, now + 3) })}
      hint="Click the video to add text at the playhead. Its bar on the timeline sets when it shows; drag the bar or its edges."
      extra={(t, setT) => (
        <Section title="Timing">
          <div className="tabular flex items-center gap-2 text-[0.78rem] text-ink-2">
            <button type="button" onClick={() => setT({ from: Math.min(now, t.to - 0.1) }, "text-from")} className={`${chip(false)} flex-1`} title="Start at the playhead">
              From {clock(t.from)}
            </button>
            <button type="button" onClick={() => setT({ to: Math.max(now, t.from + 0.1) }, "text-to")} className={`${chip(false)} flex-1`} title="End at the playhead">
              To {clock(t.to)}
            </button>
          </div>
          <p className="mt-1.5 text-[0.74rem] text-faint">Click From or To to move that end to the playhead. Shown for {clock(t.to - t.from)}.</p>
          <button type="button" onClick={() => setT({ from: 0, to: duration })} className={`${linkBtn} mt-1`}>
            Show for the whole video
          </button>
        </Section>
      )}
    />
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
      <p className="tabular mt-3 text-[0.84rem] text-ink-2">
        The result lasts <span className="font-semibold text-ink">{clock(span.duration)}</span>.
      </p>
      <Note>The sound speeds up or slows down with the picture and its pitch follows, like a tape. Mute it in Sound for a silent timelapse.</Note>
    </>
  );
}

/* ------------------------------------------------------------------ sound */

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
        <Section title="Clean up">
          <Switch label="Remove background noise" hint="An AI model filters out hum, fans, traffic and wind and keeps voices. It runs on your device when you save." checked={s.denoise} onChange={(denoise) => set({ denoise })} />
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
