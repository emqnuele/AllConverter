import { Shuffle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SHADERS, defaultLook, paintShader, shaderDef, type ShaderDef, type ShaderLook } from "@/engine/shaderBackdrops";
import { Dial, Section } from "./image/ImagePanels";

// a swatch is drawn at this size and scaled by css; the shapes are soft, so it never looks blurry
const SIDE = 112;
// each swatch is caught a few seconds in, when every pattern has settled into its shape
export const STILL_AT = 4;

const PALETTES: [string, string, string][] = [
  ["#050b1a", "#2dd4bf", "#8b5cf6"],
  ["#1e1b4b", "#7c3aed", "#f0abfc"],
  ["#0b0f1f", "#fde68a", "#fb923c"],
  ["#ffd6a5", "#ff6b9a", "#7c5cff"],
  ["#022c22", "#34d399", "#fef08a"],
  ["#0f172a", "#38bdf8", "#f8fafc"],
  ["#2a0a12", "#f43f5e", "#fdba74"],
  ["#f1f5f9", "#94a3b8", "#0f172a"],
  ["#111827", "#9ca3af", "#f9fafb"],
  ["#1a0b2e", "#f472b6", "#fbbf24"],
];

const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A live preview of one background: still until pointed at or picked, so a dozen of them cost nothing while idle. */
function Swatch({ def, look, on, still, onPick }: { def: ShaderDef; look: ShaderLook; on: boolean; still: number | null; onPick(): void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
  const colors = look.colors.join();

  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (!c) return;
    // staggered, so opening the panel doesn't compile every shader in one frame
    const id = window.setTimeout(() => paintShader(c, def.id, { ...look, speed: 1 }, SIDE, SIDE, still ?? STILL_AT), SHADERS.indexOf(def) * 24);
    return () => window.clearTimeout(id);
  }, [def, colors, look.scale, still]);

  useEffect(() => {
    const c = ref.current?.getContext("2d");
    // a picture keeps one moment of the pattern, so its swatches stay as still as the result
    if (!c || !(hover || on) || still !== null || reducedMotion()) return;
    let raf = 0;
    const start = performance.now();
    const frame = (now: number) => {
      paintShader(c, def.id, { ...look, speed: Math.max(look.speed, 0.4) }, SIDE, SIDE, STILL_AT + (now - start) / 1000);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [def, hover, on, colors, look.scale, look.speed, still]);

  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      aria-label={def.label}
      title={def.label}
      onClick={onPick}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      className={`press relative aspect-square overflow-hidden rounded-lg ring-offset-2 ring-offset-surface ${on ? "ring-2 ring-accent" : "ring-1 ring-line hover:ring-faint"}`}
      style={{ background: `linear-gradient(135deg, ${look.colors.join(", ")})` }}
    >
      <canvas ref={ref} width={SIDE} height={SIDE} aria-hidden className="absolute inset-0 h-full w-full" />
    </button>
  );
}

function ColorWell({ label, value, onChange }: { label: string; value: string; onChange(v: string): void }) {
  return (
    <label className="press flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg bg-sunken px-2 py-1.5 text-[0.76rem] font-medium text-ink-2 hover:text-ink">
      <span className="relative h-5 w-5 shrink-0 overflow-hidden rounded-full ring-1 ring-black/10 ring-inset" style={{ background: value }}>
        <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`${label} colour`} />
      </span>
      <span className="truncate">{label}</span>
    </label>
  );
}

/**
 * The moving backgrounds and, once one is picked, its colours, pace and size.
 * `fill` is the current fill; `pick` makes `s:<id>` the fill with a look of its own.
 */
export function AnimatedBackgrounds({
  fill,
  look,
  pick,
  setLook,
  moment,
}: {
  fill: string;
  look: ShaderLook | undefined;
  pick(id: string, look: ShaderLook): void;
  setLook(patch: Partial<ShaderLook>, key: string): void;
  /** for a still picture: the moment of the motion that is kept, in place of a speed */
  moment?: { value: number; set(v: number): void };
}) {
  const current = fill.startsWith("s:") ? shaderDef(fill.slice(2)) : undefined;
  const active = current ? (look ?? defaultLook(current)) : undefined;
  const [palette, setPalette] = useState(0);

  return (
    <Section title={moment ? "Patterns" : "Animated"}>
      <div className="grid grid-cols-6 gap-1.5" role="radiogroup" aria-label={moment ? "Pattern" : "Animated background"}>
        {SHADERS.map((d) => (
          <Swatch key={d.id} def={d} look={current?.id === d.id && active ? active : defaultLook(d)} on={current?.id === d.id} still={moment ? (current?.id === d.id ? moment.value : STILL_AT) : null} onPick={() => pick(d.id, defaultLook(d, active?.speed ?? 1))} />
        ))}
      </div>
      {current && active && (
        <div className="space-y-2 pt-2">
          <div className="flex gap-1.5">
            {(["Base", "Light", "Accent"] as const).map((label, i) => (
              <ColorWell
                key={label}
                label={label}
                value={active.colors[i]!}
                onChange={(c) => {
                  const colors = [...active.colors] as ShaderLook["colors"];
                  colors[i] = c;
                  setLook({ colors }, `shader-color-${i}`);
                }}
              />
            ))}
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const next = (palette + 1) % PALETTES.length;
                setPalette(next);
                setLook({ colors: [...PALETTES[next]!] }, "shader-palette");
              }}
              className="press flex items-center gap-1.5 text-[0.76rem] font-medium text-accent hover:underline"
            >
              <Shuffle className="h-3.5 w-3.5" /> Try another palette
            </button>
            <button type="button" onClick={() => setLook({ colors: [...current.colors] }, "shader-palette")} className="press text-[0.76rem] font-medium text-mute hover:text-ink">
              Original colours
            </button>
          </div>
          {moment ? (
            <Dial label="Variation" min={0} max={60} step={0.1} value={moment.value} reset={STILL_AT} onChange={moment.set} />
          ) : (
            <Dial label="Speed" min={0} max={3} step={0.05} value={active.speed} reset={1} unit="×" onChange={(speed) => setLook({ speed }, "shader-speed")} />
          )}
          <Dial label="Size" min={0.4} max={2.5} step={0.05} value={active.scale} reset={1} unit="×" onChange={(scale) => setLook({ scale }, "shader-scale")} />
        </div>
      )}
    </Section>
  );
}
