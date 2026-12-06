import { Wand2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { BAND_COLOR, BANDS, NO_DEVELOP, autoLevels, curveIsFlat, curveLut, developIsNeutral, nearestPoint, type BandId, type CurveChannel, type Develop, type Pt, type Tint } from "@/engine/develop";
import { histogram, RenderCache, renderEdit, type ImageEdit } from "@/engine/imageEdit";
import { useImageStudio } from "@/state/imageStudio";
import { Note } from "../pdf/panels/ui";
import { Dial, Section, useActive } from "./ImagePanels";
import type { Preview } from "./preview";

const linkBtn = "press text-[0.76rem] font-medium text-accent hover:underline";
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const CHANNELS: { id: CurveChannel; label: string; color: string }[] = [
  { id: "l", label: "RGB", color: "currentColor" },
  { id: "r", label: "Red", color: "#ef4444" },
  { id: "g", label: "Green", color: "#22c55e" },
  { id: "b", label: "Blue", color: "#3b82f6" },
];

/** The picture as it is just before the develop stage, small, for drawing a histogram behind the curve. */
function useTone(preview: Preview | null, edit: ImageEdit) {
  const [data, setData] = useState<ImageData | null>(null);
  const [small, setSmall] = useState<ImageBitmap | null>(null);
  useEffect(() => {
    if (!preview) return;
    let live = true;
    const k = 200 / Math.max(preview.bitmap.width, preview.bitmap.height);
    void createImageBitmap(preview.bitmap, { resizeWidth: Math.max(1, Math.round(preview.bitmap.width * k)), resizeHeight: Math.max(1, Math.round(preview.bitmap.height * k)) }).then((b) => (live ? setSmall(b) : b.close()));
    return () => void (live = false);
  }, [preview]);
  useEffect(() => () => small?.close(), [small]);
  const cache = useMemo(() => new RenderCache(), [small]);
  useEffect(() => {
    if (!small || !preview) return;
    const t = setTimeout(() => {
      // the develop stage itself is left out, so the histogram shows what the curve will act on
      const e: ImageEdit = { ...edit, develop: NO_DEVELOP };
      const c = renderEdit(small, small.width, small.height, e, { scale: small.width / preview.fullW, fullW: preview.fullW, fullH: preview.fullH, stage: "annotate", logo: null, cache });
      setData(c.getContext("2d")!.getImageData(0, 0, c.width, c.height));
    }, 80);
    return () => clearTimeout(t);
  }, [small, edit, preview, cache]);
  return data;
}

const SIZE = 200;

function CurveEditor({ points, color, onChange, hist }: { points: Pt[]; color: string; onChange(p: Pt[], key: string): void; hist: Uint32Array | null }) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const lut = useMemo(() => curveLut(points), [points]);
  const path = useMemo(() => Array.from({ length: 64 }, (_, i) => `${i ? "L" : "M"}${(i / 63) * SIZE},${SIZE - lut[Math.round((i / 63) * 255)]! * SIZE}`).join(" "), [lut]);
  const bars = useMemo(() => {
    if (!hist) return null;
    const peak = Math.max(1, ...hist);
    return Array.from(hist, (v, i) => `L${(i / 63) * SIZE},${SIZE - Math.sqrt(v / peak) * SIZE * 0.9}`).join(" ");
  }, [hist]);

  const at = (e: PointerEvent): Pt => {
    const r = svg.current!.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp(1 - (e.clientY - r.top) / r.height, 0, 1)];
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    svg.current!.setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    let i = nearestPoint(points, x, y, 0.07);
    if (i < 0) {
      const next = [...points, [x, y] as Pt].sort((a, b) => a[0] - b[0]);
      i = next.findIndex((p) => p[0] === x && p[1] === y);
      onChange(next, "curve-add");
    }
    drag.current = i;
  };
  const move = (e: PointerEvent) => {
    const i = drag.current;
    if (i === null) return;
    const [x, y] = at(e);
    const next = points.map((p) => [...p] as Pt);
    const last = next.length - 1;
    // the end points slide up and down only, and a point can't pass its neighbours
    const lo = i === 0 ? 0 : next[i - 1]![0] + 0.01;
    const hi = i === last ? 1 : next[i + 1]![0] - 0.01;
    next[i] = [i === 0 ? 0 : i === last ? 1 : clamp(x, lo, hi), y];
    onChange(next, "curve-drag");
  };
  const up = () => (drag.current = null);
  const remove = (e: PointerEvent | React.MouseEvent) => {
    const r = svg.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = 1 - (e.clientY - r.top) / r.height;
    const i = nearestPoint(points, x, y, 0.07);
    if (i > 0 && i < points.length - 1) onChange(points.filter((_, k) => k !== i), "curve-remove");
  };

  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      className="aspect-square w-full touch-none rounded-lg bg-sunken text-ink"
      role="application"
      aria-label="Tone curve. Click to add a point, drag to bend, double-click a point to remove it."
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={remove}
    >
      {[0.25, 0.5, 0.75].map((g) => (
        <g key={g} stroke="currentColor" strokeOpacity="0.1">
          <line x1={g * SIZE} x2={g * SIZE} y1="0" y2={SIZE} />
          <line y1={g * SIZE} y2={g * SIZE} x1="0" x2={SIZE} />
        </g>
      ))}
      {bars && <path d={`M0,${SIZE} ${bars} L${SIZE},${SIZE} Z`} fill="currentColor" opacity="0.12" />}
      <line x1="0" y1={SIZE} x2={SIZE} y2="0" stroke="currentColor" strokeOpacity="0.2" strokeDasharray="3 3" />
      <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      {points.map((p, i) => (
        <circle key={i} cx={p[0] * SIZE} cy={SIZE - p[1] * SIZE} r="5" fill="var(--color-surface)" stroke={color} strokeWidth="2" className="cursor-grab" />
      ))}
    </svg>
  );
}

const PRESETS: { label: string; l: Pt[] }[] = [
  { label: "Linear", l: [[0, 0], [1, 1]] },
  { label: "Contrast", l: [[0, 0], [0.25, 0.18], [0.75, 0.83], [1, 1]] },
  { label: "Soft", l: [[0, 0.06], [0.3, 0.32], [0.7, 0.72], [1, 0.96]] },
  { label: "Lift", l: [[0, 0.1], [0.5, 0.55], [1, 1]] },
  { label: "Crush", l: [[0, 0], [0.22, 0.12], [1, 1]] },
  { label: "Invert", l: [[0, 1], [1, 0]] },
];

function set<K extends keyof Develop>(key: K, patch: Develop[K], k: string) {
  useImageStudio.getState().setShared((s) => ({ develop: { ...s.develop, [key]: patch } }), k);
}

function CurvesSection({ preview }: { preview: Preview | null }) {
  const { edit } = useActive();
  const [ch, setCh] = useState<CurveChannel>("l");
  const tone = useTone(preview, edit);
  const hist = useMemo(() => {
    if (!tone) return null;
    const h = histogram(tone);
    return ch === "r" ? h.r : ch === "g" ? h.g : ch === "b" ? h.b : h.l;
  }, [tone, ch]);
  const d = edit.develop;
  const color = CHANNELS.find((c) => c.id === ch)!.color;
  return (
    <Section
      title="Curves"
      action={
        !curveIsFlat(d.curves[ch]) && (
          <button type="button" className={linkBtn} onClick={() => set("curves", { ...d.curves, [ch]: [[0, 0], [1, 1]] }, "curve-reset")}>
            Reset
          </button>
        )
      }
    >
      <div className="mb-2 flex gap-1" role="radiogroup" aria-label="Channel">
        {CHANNELS.map((c) => (
          <button key={c.id} type="button" role="radio" aria-checked={ch === c.id} onClick={() => setCh(c.id)} className={`press flex-1 rounded-lg py-1 text-[0.74rem] font-medium ${ch === c.id ? "bg-accent-soft text-accent ring-1 ring-accent/30" : "bg-sunken text-ink-2 hover:text-ink"}`}>
            <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: c.color }} />
            {c.label}
          </button>
        ))}
      </div>
      <CurveEditor points={d.curves[ch]} color={color} hist={hist} onChange={(p, key) => set("curves", { ...d.curves, [ch]: p }, key)} />
      {ch === "l" && (
        <div className="mt-2 flex flex-wrap gap-1">
          {PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => set("curves", { ...d.curves, l: p.l }, "curve-preset")} className="press rounded-md bg-sunken px-2 py-1 text-[0.72rem] font-medium text-ink-2 hover:text-ink">
              {p.label}
            </button>
          ))}
        </div>
      )}
      <Note>Click the line to add a point, drag to bend it, double-click a point to remove it.</Note>
    </Section>
  );
}

function LevelsSection({ preview }: { preview: Preview | null }) {
  const { edit } = useActive();
  const tone = useTone(preview, edit);
  const l = edit.develop.levels;
  const put = (patch: Partial<typeof l>, key: string) => set("levels", { ...l, ...patch }, key);
  const touched = l.black !== 0 || l.white !== 255 || l.gamma !== 1 || l.outBlack !== 0 || l.outWhite !== 255;
  return (
    <Section
      title="Levels"
      action={
        <span className="flex items-center gap-2">
          {touched && (
            <button type="button" className={linkBtn} onClick={() => set("levels", NO_DEVELOP.levels, "levels-reset")}>
              Reset
            </button>
          )}
          <button type="button" disabled={!tone} onClick={() => tone && set("levels", autoLevels(tone), "levels-auto")} className="press flex items-center gap-1 rounded-md bg-accent-soft px-2 py-1 text-[0.74rem] font-semibold text-accent disabled:opacity-40">
            <Wand2 className="h-3.5 w-3.5" /> Auto
          </button>
        </span>
      }
    >
      <Dial label="Black" min={0} max={250} value={l.black} onChange={(v) => put({ black: Math.min(v, l.white - 5) }, "lv-black")} />
      <Dial label="Midtones" min={0.2} max={3} step={0.01} value={l.gamma} reset={1} onChange={(v) => put({ gamma: v }, "lv-gamma")} />
      <Dial label="White" min={5} max={255} value={l.white} reset={255} onChange={(v) => put({ white: Math.max(v, l.black + 5) }, "lv-white")} />
      <Dial label="Out black" min={0} max={200} value={l.outBlack} onChange={(v) => put({ outBlack: Math.min(v, l.outWhite - 5) }, "lv-ob")} />
      <Dial label="Out white" min={50} max={255} value={l.outWhite} reset={255} onChange={(v) => put({ outWhite: Math.max(v, l.outBlack + 5) }, "lv-ow")} />
    </Section>
  );
}

function MixerSection() {
  const { edit } = useActive();
  const [band, setBand] = useState<BandId>("red");
  const b = edit.develop.hsl[band];
  const put = (patch: Partial<typeof b>, key: string) => set("hsl", { ...edit.develop.hsl, [band]: { ...b, ...patch } }, `hsl-${band}-${key}`);
  const touched = BANDS.some((x) => edit.develop.hsl[x].h || edit.develop.hsl[x].s || edit.develop.hsl[x].l);
  return (
    <Section
      title="Colour mixer"
      action={
        touched && (
          <button type="button" className={linkBtn} onClick={() => set("hsl", NO_DEVELOP.hsl, "hsl-reset")}>
            Reset
          </button>
        )
      }
    >
      <div className="mb-2 flex justify-between" role="radiogroup" aria-label="Colour">
        {BANDS.map((x) => {
          const used = edit.develop.hsl[x].h || edit.develop.hsl[x].s || edit.develop.hsl[x].l;
          return (
            <button key={x} type="button" role="radio" aria-checked={band === x} aria-label={x} title={x} onClick={() => setBand(x)} className={`press relative h-7 w-7 rounded-full ring-offset-2 ring-offset-surface ${band === x ? "ring-2 ring-accent" : "ring-1 ring-black/10"}`} style={{ background: BAND_COLOR[x] }}>
              {used ? <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-ink ring-2 ring-surface" /> : null}
            </button>
          );
        })}
      </div>
      <Dial label="Hue" min={-100} max={100} signed value={b.h} onChange={(v) => put({ h: v }, "h")} />
      <Dial label="Saturation" min={-100} max={100} signed value={b.s} onChange={(v) => put({ s: v }, "s")} />
      <Dial label="Luminance" min={-100} max={100} signed value={b.l} onChange={(v) => put({ l: v }, "l")} />
    </Section>
  );
}

function Wheel({ label, tint, onChange }: { label: string; tint: Tint; onChange(t: Tint, key: string): void }) {
  const el = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const pick = (e: PointerEvent) => {
    const r = el.current!.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    const hue = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
    onChange({ hue: Math.round(hue), sat: Math.round(clamp(Math.hypot(x, y) * 2, 0, 1) * 100) }, `grade-${label}`);
  };
  const a = (tint.hue * Math.PI) / 180;
  const r = (tint.sat / 100) * 0.5;
  return (
    <div className="text-center">
      <div
        ref={el}
        role="slider"
        aria-label={`${label} tint`}
        aria-valuetext={`hue ${tint.hue}, strength ${tint.sat}`}
        tabIndex={0}
        className="relative mx-auto aspect-square w-full max-w-[5.2rem] touch-none rounded-full ring-1 ring-black/10"
        style={{ background: "radial-gradient(circle, rgb(128 128 128), rgb(128 128 128 / 0) 70%), conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragging.current = true;
          pick(e);
        }}
        onPointerMove={(e) => dragging.current && pick(e)}
        onPointerUp={() => (dragging.current = false)}
        onDoubleClick={() => onChange({ ...tint, sat: 0 }, `grade-${label}`)}
      >
        <span className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ring-1 ring-black/40" style={{ left: `${(0.5 + Math.cos(a) * r) * 100}%`, top: `${(0.5 + Math.sin(a) * r) * 100}%` }} />
      </div>
      <p className="mt-1 text-[0.72rem] font-medium text-ink-2">{label}</p>
    </div>
  );
}

function GradeSection() {
  const { edit } = useActive();
  const g = edit.develop.grade;
  const put = (patch: Partial<typeof g>, key: string) => set("grade", { ...g, ...patch }, key);
  const touched = g.shadows.sat || g.mids.sat || g.highs.sat || g.balance;
  return (
    <Section
      title="Colour grading"
      action={
        touched ? (
          <button type="button" className={linkBtn} onClick={() => set("grade", NO_DEVELOP.grade, "grade-reset")}>
            Reset
          </button>
        ) : null
      }
    >
      <div className="grid grid-cols-3 gap-2 py-1">
        <Wheel label="Shadows" tint={g.shadows} onChange={(t, k) => put({ shadows: t }, k)} />
        <Wheel label="Midtones" tint={g.mids} onChange={(t, k) => put({ mids: t }, k)} />
        <Wheel label="Highlights" tint={g.highs} onChange={(t, k) => put({ highs: t }, k)} />
      </div>
      <Dial label="Balance" min={-100} max={100} signed value={g.balance} onChange={(v) => put({ balance: v }, "grade-balance")} />
      <Note>Pick a colour for each tonal range; the further from the centre, the stronger. Teal shadows with orange highlights gives the film look.</Note>
    </Section>
  );
}

export function DevelopPanel({ preview }: { preview: Preview | null }) {
  const { edit } = useActive();
  const n = useImageStudio((s) => s.images.length);
  const setShared = useImageStudio((s) => s.setShared);
  return (
    <>
      <CurvesSection preview={preview} />
      <LevelsSection preview={preview} />
      <MixerSection />
      <GradeSection />
      <div className="flex items-center justify-between">
        <Note>{n > 1 ? `Applies to all ${n} images.` : "Changes are live; undo with Ctrl/⌘ Z."}</Note>
        {!developIsNeutral(edit.develop) && (
          <button type="button" onClick={() => setShared({ develop: NO_DEVELOP })} className={linkBtn}>
            Reset all
          </button>
        )}
      </div>
    </>
  );
}
