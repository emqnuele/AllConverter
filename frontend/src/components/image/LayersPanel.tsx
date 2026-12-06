import { ArrowDown, ArrowUp, Circle, Copy, Eye, EyeOff, Heart, ImagePlus, Square, Star, Trash2, Triangle, Blend, type LucideIcon } from "lucide-react";
import { useRef } from "react";
import { BLEND_MODES, type BlendMode, type Layer, type ShapeKind } from "@/engine/imageEdit";
import { useImageStudio } from "@/state/imageStudio";
import Select from "../ui/Select";
import { ColorField, Note, Row, Switch } from "../pdf/panels/ui";
import { Dial, Section, useActive } from "./ImagePanels";

let layerSeq = 0;

export function newLayer(patch: Partial<Layer> = {}): Layer {
  return {
    id: `l${++layerSeq}${Date.now().toString(36)}`,
    name: "Layer",
    kind: "shape",
    visible: true,
    asset: null,
    x: 0.5,
    y: 0.5,
    w: 0.4,
    ratio: 1,
    rotate: 0,
    flipH: false,
    opacity: 100,
    blend: "normal",
    shape: "rect",
    color: "#3b82f6",
    color2: "#ec4899",
    angle: 45,
    radius: 0,
    feather: 0,
    shadow: false,
    stroke: null,
    strokeWidth: 4,
    ...patch,
  };
}

const SHAPES: { id: ShapeKind; label: string; icon: LucideIcon }[] = [
  { id: "rect", label: "Rectangle", icon: Square },
  { id: "ellipse", label: "Ellipse", icon: Circle },
  { id: "triangle", label: "Triangle", icon: Triangle },
  { id: "star", label: "Star", icon: Star },
  { id: "heart", label: "Heart", icon: Heart },
];

/** Shadow, glow and a flat colour over the layer's shape; shared by the photo and video editors. */
export function Effects({ cur, update }: { cur: Layer; update: (patch: Partial<Layer>, key?: string) => void }) {
  return (
    <>
      <Switch label="Drop shadow" checked={cur.shadow} onChange={(v) => update({ shadow: v })} />
      {cur.shadow && (
        <>
          <Dial label="Shadow blur" min={0} max={100} value={cur.shadowBlur ?? 50} reset={50} onChange={(v) => update({ shadowBlur: v }, "sh-b")} />
          <Dial label="Distance" min={0} max={100} value={cur.shadowDistance ?? 50} reset={50} onChange={(v) => update({ shadowDistance: v }, "sh-d")} />
          <Dial label="Light angle" min={0} max={360} value={cur.shadowAngle ?? 90} reset={90} unit="°" onChange={(v) => update({ shadowAngle: v }, "sh-a")} />
          <Dial label="Shadow strength" min={0} max={100} value={cur.shadowOpacity ?? 50} reset={50} unit="%" onChange={(v) => update({ shadowOpacity: v }, "sh-o")} />
        </>
      )}
      <Switch label="Glow" checked={Boolean(cur.glow)} onChange={(on) => update({ glow: on ? "#fde68a" : null })} />
      {cur.glow && (
        <>
          <Row label="Glow colour">
            <ColorField label="Glow" value={cur.glow} onChange={(c) => update({ glow: c })} />
          </Row>
          <Dial label="Glow size" min={5} max={100} value={cur.glowSize ?? 50} reset={50} onChange={(v) => update({ glowSize: v }, "gl-s")} />
        </>
      )}
      <Switch label="Flat colour" checked={Boolean(cur.tint)} onChange={(on) => update({ tint: on ? "#ffffff" : null })} />
      {cur.tint && (
        <Row label="Colour">
          <ColorField label="Flat colour" value={cur.tint} onChange={(c) => update({ tint: c })} />
        </Row>
      )}
    </>
  );
}

const btn = "press flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-sunken text-[0.78rem] font-medium text-ink-2 hover:text-ink";

export function LayersPanel() {
  const { id, edit } = useActive();
  const selected = useImageStudio((s) => s.selected);
  const select = useImageStudio((s) => s.select);
  const setPer = useImageStudio((s) => s.setPer);
  const addAsset = useImageStudio((s) => s.addAsset);
  const picker = useRef<HTMLInputElement>(null);
  const layers = edit.layers;
  const cur = layers.find((l) => l.id === selected) ?? null;

  const update = (patch: Partial<Layer>, key?: string) => {
    if (!id || !cur) return;
    setPer(id, (p) => ({ layers: p.layers.map((l) => (l.id === cur.id ? { ...l, ...patch } : l)) }), key ? `layer-${cur.id}-${key}` : undefined);
  };
  const add = (l: Layer) => {
    if (!id) return;
    setPer(id, (p) => ({ layers: [...p.layers, l] }));
    select(l.id);
  };
  const move = (lid: string, dir: -1 | 1) => {
    if (!id) return;
    setPer(id, (p) => {
      const i = p.layers.findIndex((l) => l.id === lid);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= p.layers.length) return {};
      const next = [...p.layers];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return { layers: next };
    });
  };
  const remove = (lid: string) => {
    if (!id) return;
    setPer(id, (p) => ({ layers: p.layers.filter((l) => l.id !== lid) }));
    if (selected === lid) select(null);
  };
  const duplicate = (l: Layer) => add({ ...l, id: newLayer().id, name: `${l.name} copy`, x: Math.min(1, l.x + 0.04), y: Math.min(1, l.y + 0.04) });

  const addImage = async (file: File) => {
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(file);
    } catch {
      return;
    }
    const key = addAsset(file);
    const ratio = bmp.height / bmp.width;
    bmp.close();
    add(newLayer({ kind: "image", name: file.name.replace(/\.[^.]+$/, "") || "Image", asset: key, w: 0.5, ratio }));
  };

  return (
    <>
      <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => (e.target.files?.[0] && void addImage(e.target.files[0]), (e.target.value = ""))} />
      <Section title="Add">
        <div className="flex gap-2">
          <button type="button" className={btn} onClick={() => picker.current?.click()}>
            <ImagePlus className="h-4 w-4" /> Image
          </button>
          <button type="button" className={btn} onClick={() => add(newLayer({ kind: "gradient", name: "Gradient", w: 1, ratio: 0.5625, blend: "soft-light", opacity: 80 }))}>
            <Blend className="h-4 w-4" /> Gradient
          </button>
        </div>
        <div className="mt-2 grid grid-cols-5 gap-1">
          {SHAPES.map((s) => (
            <button key={s.id} type="button" title={s.label} aria-label={`Add ${s.label.toLowerCase()}`} onClick={() => add(newLayer({ name: s.label, shape: s.id, ratio: s.id === "rect" ? 0.6 : 1, w: 0.35 }))} className="press flex h-9 items-center justify-center rounded-lg bg-sunken text-ink-2 hover:text-ink">
              <s.icon className="h-4 w-4" />
            </button>
          ))}
        </div>
        <Note>Layers sit above the photo and stay editable: move, scale, turn and blend them. Drop in a texture or light leak and set it to Screen or Overlay.</Note>
      </Section>

      <Section title={`Layers${layers.length ? ` (${layers.length})` : ""}`}>
        {!layers.length ? (
          <Note>Nothing yet. Add an image, a shape or a gradient.</Note>
        ) : (
          <ul className="space-y-1" aria-label="Layers">
            {[...layers].reverse().map((l) => {
              const on = l.id === selected;
              return (
                <li key={l.id} className={`flex items-center gap-1 rounded-lg px-1.5 py-1 ${on ? "bg-accent-soft ring-1 ring-accent/30" : "bg-sunken"}`}>
                  <button type="button" aria-label={l.visible ? "Hide layer" : "Show layer"} onClick={() => id && setPer(id, (p) => ({ layers: p.layers.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)) }))} className="press flex h-7 w-7 items-center justify-center rounded-md text-ink-2 hover:text-ink">
                    {l.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-faint" />}
                  </button>
                  <button type="button" onClick={() => select(l.id)} className={`min-w-0 flex-1 truncate text-left text-[0.8rem] ${on ? "font-semibold text-accent" : "text-ink"} ${l.visible ? "" : "opacity-50"}`}>
                    {l.name}
                    <span className="ml-1.5 text-[0.7rem] font-normal text-faint">{l.blend !== "normal" ? l.blend : ""}</span>
                  </button>
                  <button type="button" aria-label="Move up" onClick={() => move(l.id, 1)} className="press flex h-7 w-6 items-center justify-center text-mute hover:text-ink">
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button type="button" aria-label="Move down" onClick={() => move(l.id, -1)} className="press flex h-7 w-6 items-center justify-center text-mute hover:text-ink">
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {cur && (
        <Section title={cur.name}>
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
          <Dial label="Size" min={2} max={200} value={Math.round(cur.w * 100)} reset={40} unit="%" onChange={(v) => update({ w: v / 100 }, "w")} />
          <Dial label="Rotate" min={-180} max={180} signed value={Math.round(cur.rotate)} onChange={(v) => update({ rotate: v }, "rot")} unit="°" />
          <Dial label="Feather" min={0} max={100} value={cur.feather} onChange={(v) => update({ feather: v }, "feather")} />
          {cur.kind === "shape" && (
            <>
              <div className="mt-1 grid grid-cols-5 gap-1" role="radiogroup" aria-label="Shape">
                {SHAPES.map((s) => (
                  <button key={s.id} type="button" role="radio" aria-checked={cur.shape === s.id} aria-label={s.label} onClick={() => update({ shape: s.id })} className={`press flex h-8 items-center justify-center rounded-lg ${cur.shape === s.id ? "bg-accent-soft text-accent" : "bg-sunken text-ink-2"}`}>
                    <s.icon className="h-4 w-4" />
                  </button>
                ))}
              </div>
              <Row label="Fill">
                <ColorField label="Fill" value={cur.color === "transparent" ? "#ffffff" : cur.color} onChange={(c) => update({ color: c })} />
              </Row>
              {cur.shape === "rect" && <Dial label="Corners" min={0} max={50} value={cur.radius} onChange={(v) => update({ radius: v }, "radius")} />}
              <Switch label="Outline" checked={Boolean(cur.stroke)} onChange={(on) => update({ stroke: on ? "#ffffff" : null })} />
              {cur.stroke && (
                <>
                  <Row label="Colour">
                    <ColorField label="Outline" value={cur.stroke} onChange={(c) => update({ stroke: c })} />
                  </Row>
                  <Dial label="Thickness" min={1} max={30} value={cur.strokeWidth} reset={4} onChange={(v) => update({ strokeWidth: v }, "sw")} />
                </>
              )}
            </>
          )}
          {cur.kind === "gradient" && (
            <>
              <Row label="From">
                <ColorField label="From" value={cur.color} onChange={(c) => update({ color: c })} />
              </Row>
              <Row label="To">
                <ColorField label="To" value={cur.color2} onChange={(c) => update({ color2: c })} />
              </Row>
              <Dial label="Angle" min={0} max={360} value={cur.angle} reset={45} unit="°" onChange={(v) => update({ angle: v }, "angle")} />
              <Dial label="Height" min={5} max={200} value={Math.round(cur.ratio * 100)} reset={56} unit="%" onChange={(v) => update({ ratio: v / 100 }, "ratio")} />
            </>
          )}
          {cur.kind === "image" && <Switch label="Flip horizontally" checked={cur.flipH} onChange={(v) => update({ flipH: v })} />}
          <Effects cur={cur} update={update} />
          <div className="mt-2 flex gap-2">
            <button type="button" className={btn} onClick={() => duplicate(cur)}>
              <Copy className="h-4 w-4" /> Duplicate
            </button>
            <button type="button" className={`${btn} text-bad hover:text-bad`} onClick={() => remove(cur.id)}>
              <Trash2 className="h-4 w-4" /> Delete
            </button>
          </div>
        </Section>
      )}
    </>
  );
}
