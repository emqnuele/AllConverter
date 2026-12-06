import { Copy, Trash2 } from "lucide-react";
import { FX_KINDS, PALETTES, fxLabel, type FxKind, type RangeEffect } from "@/engine/videoCompose";
import { segId, spanOf, useVideoStudio } from "@/state/videoStudio";
import { Dial, Section, chip } from "../image/ImagePanels";
import { Note, Switch } from "../pdf/panels/ui";
import { clock } from "./time";

const btn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";
const linkBtn = "press text-[0.76rem] font-medium text-accent hover:underline";

function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="flex h-3 w-full overflow-hidden rounded-sm">
      {colors.map((c) => (
        <span key={c} className="h-full flex-1" style={{ background: c }} />
      ))}
    </span>
  );
}

/** Looks that apply to a stretch of the video only, each a bar on the Effects lane of the timeline. */
export function EffectsPanel({ now, duration }: { now: number; duration: number }) {
  const s = useVideoStudio((st) => st.s);
  const set = useVideoStudio((st) => st.set);
  const selected = useVideoStudio((st) => st.selected);
  const select = useVideoStudio((st) => st.select);
  const effects = s.effects;
  const cur = effects.find((e) => e.id === selected) ?? null;
  const update = (patch: Partial<RangeEffect>, key?: string) => cur && set((st) => ({ effects: st.effects.map((e) => (e.id === cur.id ? { ...e, ...patch } : e)) }), key ? `fx-${cur.id}-${key}` : undefined);

  /** a new effect over the clip under the playhead, or a few seconds from it */
  const add = (kind: FxKind, palette?: string) => {
    const clip = spanOf(s).map.segments.find((g) => now >= g.start && now < g.end);
    const from = clip && clip.end - clip.start <= 12 ? clip.start : now;
    const to = clip && clip.end - clip.start <= 12 ? clip.end : Math.min(duration, now + 4);
    const fx: RangeEffect = { id: segId(), kind, from, to: Math.max(to, Math.min(duration, from + 0.5)), amount: FX_KINDS.find((k) => k.id === kind)!.amount, palette, dither: kind === "quantize" ? true : undefined };
    set((st) => ({ effects: [...st.effects, fx] }));
    select(fx.id);
  };

  return (
    <>
      <Section title="Palette">
        <div className="grid grid-cols-2 gap-1.5">
          {PALETTES.map((p) => (
            <button key={p.id} type="button" onClick={() => (cur?.kind === "quantize" ? update({ palette: p.id }) : add("quantize", p.id))} className={`${chip(cur?.kind === "quantize" && cur.palette === p.id)} flex flex-col items-stretch gap-1 text-left`}>
              <Swatches colors={p.colors} />
              <span className="truncate">{p.label}</span>
            </button>
          ))}
        </div>
        <Note>Every colour is pulled to the nearest one in the palette, with a fine dither for the shades in between.</Note>
      </Section>
      <Section title="Effects">
        <div className="grid grid-cols-2 gap-1.5">
          {FX_KINDS.filter((k) => k.id !== "quantize").map((k) => (
            <button key={k.id} type="button" onClick={() => (cur && cur.kind !== "quantize" ? update({ kind: k.id, amount: k.amount }) : add(k.id))} className={chip(cur?.kind === k.id)}>
              {k.label}
            </button>
          ))}
        </div>
      </Section>
      {cur ? (
        <Section title={fxLabel(cur)}>
          <div className="tabular mb-1 flex items-center gap-2 text-[0.78rem] text-ink-2">
            <button type="button" onClick={() => update({ from: Math.min(now, cur.to - 0.1) }, "from")} className={`${chip(false)} flex-1`} title="Start at the playhead">
              From {clock(cur.from)}
            </button>
            <button type="button" onClick={() => update({ to: Math.max(now, cur.from + 0.1) }, "to")} className={`${chip(false)} flex-1`} title="End at the playhead">
              To {clock(cur.to)}
            </button>
          </div>
          <button type="button" onClick={() => update({ from: 0, to: duration })} className={`${linkBtn} mb-1`}>
            Apply to the whole video
          </button>
          <Dial
            label={cur.kind === "pixelate" ? "Block size" : cur.kind === "blur" ? "Blur" : "Strength"}
            min={1}
            max={100}
            value={cur.amount}
            reset={FX_KINDS.find((k) => k.id === cur.kind)!.amount}
            unit={cur.kind === "pixelate" || cur.kind === "blur" ? "" : "%"}
            onChange={(v) => update({ amount: v }, "amount")}
          />
          {cur.kind === "quantize" && <Switch label="Dither" hint="Mixes palette colours in a fine pattern to suggest the shades in between." checked={cur.dither !== false} onChange={(dither) => update({ dither })} />}
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className={btn}
              onClick={() => {
                const len = cur.to - cur.from;
                const from = Math.min(cur.to, Math.max(0, duration - len));
                const copy = { ...cur, id: segId(), from, to: from + len };
                set((st) => ({ effects: [...st.effects, copy] }));
                select(copy.id);
              }}
            >
              <Copy className="h-4 w-4" /> Duplicate
            </button>
            <button
              type="button"
              className={`${btn} text-bad hover:text-bad`}
              onClick={() => {
                set((st) => ({ effects: st.effects.filter((e) => e.id !== cur.id) }));
                select(null);
              }}
            >
              <Trash2 className="h-4 w-4" /> Remove
            </button>
          </div>
        </Section>
      ) : (
        <Note>Pick an effect to put it on the clip under the playhead. Drag its bar on the Effects lane to choose when it applies; the footage underneath is never changed.</Note>
      )}
      {effects.length > 0 && (
        <Section title={`On the timeline (${effects.length})`}>
          <ul className="space-y-1">
            {[...effects]
              .sort((a, b) => a.from - b.from)
              .map((e) => (
                <li key={e.id}>
                  <button type="button" onClick={() => select(e.id)} className={`press tabular flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[0.78rem] ${selected === e.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2 hover:text-ink"}`}>
                    <span className="min-w-0 flex-1 truncate font-medium">{fxLabel(e)}</span>
                    <span className="text-faint">
                      {clock(e.from)} – {clock(e.to)}
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </Section>
      )}
    </>
  );
}
