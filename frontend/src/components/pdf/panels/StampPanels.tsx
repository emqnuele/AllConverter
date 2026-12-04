import { ImagePlus, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { pools } from "@/engine";
import type { FontId, NumberingOptions, WatermarkOptions } from "@/engine/workers/pdfedit";
import { labelCorner, stampCentres, type Anchor, type Corner } from "@/engine/workers/stampLayout";
import Select from "../../ui/Select";
import { MM, useStudio } from "../studio";
import { imageForPdf, pickImage, type PdfImage } from "./images";
import PagePreview from "./PagePreview";
import { Apply, Choice, ColorField, NumberField, PositionPicker, Row, Scope, Slider, Stack, Switch, inputClass, useScopePages, type ScopeValue } from "./ui";

export const CSS_FONT: Record<FontId, string> = { sans: "Helvetica, Arial, sans-serif", serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' };
const LINE = 1.2;

let probe: CanvasRenderingContext2D | null = null;
/** Width and height of a text block in points, measured the way the worker draws it. */
export function measureText(text: string, font: FontId, bold: boolean, size: number) {
  probe ??= document.createElement("canvas").getContext("2d");
  probe!.font = `${bold ? "bold " : ""}${size}px ${CSS_FONT[font]}`;
  const lines = text.split("\n");
  return { w: Math.max(...lines.map((l) => probe!.measureText(l).width)), h: lines.length * LINE * size };
}

function FontPicker({ font, onFont, bold, onBold }: { font: FontId; onFont(f: FontId): void; bold?: boolean; onBold?(b: boolean): void }) {
  return (
    <div className="flex items-center gap-1.5">
      <Select value={font} onChange={(e) => onFont(e.target.value as FontId)} aria-label="Font" className="w-28">
        <option value="sans">Helvetica</option>
        <option value="serif">Times</option>
        <option value="mono">Courier</option>
      </Select>
      {onBold && (
        <button
          type="button"
          aria-pressed={bold}
          onClick={() => onBold(!bold)}
          className={`press h-8 w-8 rounded-lg border text-[0.84rem] font-bold ${bold ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-ink-2 hover:border-faint"}`}
          aria-label="Bold"
        >
          B
        </button>
      )}
    </div>
  );
}

const ALL_ANCHORS: readonly Anchor[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];
const CORNERS: readonly Corner[] = ["tl", "tc", "tr", "bl", "bc", "br"];

export function WatermarkPanel() {
  const s = useStudio();
  const [o, setO] = useState({
    kind: "text" as "text" | "image",
    text: "CONFIDENTIAL",
    font: "sans" as FontId,
    bold: true,
    size: 64,
    color: "#dc2626",
    scale: 0.4,
    opacity: 0.25,
    angle: 45,
    position: "mc" as Anchor,
    tile: false,
    layer: "over" as "over" | "under",
  });
  const [image, setImage] = useState<PdfImage | null>(null);
  const [scope, setScope] = useState<ScopeValue>("all");
  const pages = useScopePages(scope);
  const set = (p: Partial<typeof o>) => setO((v) => ({ ...v, ...p }));
  const previewPage = s.ws.pages[pages?.[0] ?? 0];
  const box = useMemo(() => measureText(o.text || "DRAFT", o.font, o.bold, o.size), [o.text, o.font, o.bold, o.size]);
  useEffect(() => () => void (image && URL.revokeObjectURL(image.url)), [image]);

  const apply = () =>
    s.run("Adding watermark", async ({ remote }) => {
      const doc = await s.assemble();
      const opts: WatermarkOptions = { ...o, image: image ? { data: image.data, type: image.type } : undefined, pages };
      return { kind: "pdf", blob: await pools.pdftools.run((api) => api.watermark(doc, opts, remote)), note: "Watermark added" };
    });

  return (
    <>
      <PagePreview page={previewPage}>
        {(k, size) => {
          const w = o.kind === "image" && image ? size.w * o.scale : box.w;
          const h = o.kind === "image" && image ? (w * image.height) / image.width : box.h;
          return stampCentres(size.w, size.h, w, h, o.angle, o.position, o.tile).map(([cx, cy], i) => (
            <div
              key={i}
              className="absolute whitespace-pre"
              style={{
                left: cx * k,
                top: cy * k,
                width: w * k,
                height: h * k,
                transform: `translate(-50%, -50%) rotate(${-o.angle}deg)`,
                opacity: o.opacity,
                mixBlendMode: o.layer === "under" ? "multiply" : undefined,
              }}
            >
              {o.kind === "image" && image ? (
                <img src={image.url} alt="" className="h-full w-full" />
              ) : (
                <span style={{ font: `${o.bold ? "bold " : ""}${o.size * k}px/${LINE} ${CSS_FONT[o.font]}`, color: o.color }}>{o.text || "DRAFT"}</span>
              )}
            </div>
          ));
        }}
      </PagePreview>
      <Row label="Stamp">
        <Choice label="Watermark type" value={o.kind} onChange={(kind) => set({ kind })} options={[{ value: "text", label: "Text" }, { value: "image", label: "Image" }]} />
      </Row>
      {o.kind === "text" ? (
        <>
          <Stack label="Text">
            <textarea value={o.text} onChange={(e) => set({ text: e.target.value })} rows={2} maxLength={120} className={`${inputClass} h-auto resize-none py-1.5`} aria-label="Watermark text" />
          </Stack>
          <Row label="Font">
            <FontPicker font={o.font} onFont={(font) => set({ font })} bold={o.bold} onBold={(bold) => set({ bold })} />
          </Row>
          <Stack label="Size">
            <Slider label="Text size" min={12} max={160} value={o.size} onChange={(size) => set({ size })} format={(v) => `${v} pt`} />
          </Stack>
          <Stack label="Colour">
            <ColorField label="Watermark colour" value={o.color} onChange={(color) => set({ color })} />
          </Stack>
        </>
      ) : (
        <>
          <Stack label="Image" hint="A logo with a transparent background works best.">
            {image ? (
              <div className="flex items-center gap-2 rounded-lg border border-line bg-surface p-1.5">
                <img src={image.url} alt="" className="checker h-10 w-10 rounded object-contain" />
                <span className="tabular min-w-0 flex-1 truncate text-[0.78rem] text-mute">
                  {image.width} × {image.height}
                </span>
                <button type="button" onClick={() => setImage(null)} aria-label="Remove image" className="press rounded-md p-1.5 text-faint hover:bg-sunken hover:text-ink">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  const f = await pickImage();
                  if (f) setImage(await imageForPdf(f).catch(() => (s.fail("That image could not be read."), null)));
                }}
                className="press flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-dashed border-line text-[0.82rem] font-medium text-ink-2 hover:border-faint"
              >
                <ImagePlus className="h-4 w-4" /> Choose image
              </button>
            )}
          </Stack>
          <Stack label="Width">
            <Slider label="Image width" min={0.05} max={1} step={0.01} value={o.scale} onChange={(scale) => set({ scale })} format={(v) => `${Math.round(v * 100)}%`} />
          </Stack>
        </>
      )}
      <Stack label="Opacity">
        <Slider label="Opacity" min={0.05} max={1} step={0.05} value={o.opacity} onChange={(opacity) => set({ opacity })} format={(v) => `${Math.round(v * 100)}%`} />
      </Stack>
      <Stack label="Angle">
        <Slider label="Angle" min={-90} max={90} step={5} value={o.angle} onChange={(angle) => set({ angle })} format={(v) => `${v}°`} />
      </Stack>
      <div className="flex items-start justify-between gap-3 py-2">
        <div>
          <p className="text-[0.82rem] font-medium text-ink-2">Position</p>
          <div className="mt-2 space-y-1">
            <Switch label="Repeat across page" checked={o.tile} onChange={(tile) => set({ tile })} />
          </div>
        </div>
        <div className={o.tile ? "pointer-events-none opacity-40" : ""}>
          <PositionPicker value={o.position} onChange={(position) => set({ position })} allowed={ALL_ANCHORS} />
        </div>
      </div>
      <Row label="Layer" hint={o.layer === "under" ? "Hidden by photos and filled backgrounds." : undefined}>
        <Choice label="Layer" value={o.layer} onChange={(layer) => set({ layer })} options={[{ value: "over", label: "Over" }, { value: "under", label: "Behind" }]} />
      </Row>
      <Scope value={scope} onChange={setScope} />
      <Apply onClick={apply} disabled={o.kind === "image" ? !image : !o.text.trim()}>
        Add watermark
      </Apply>
    </>
  );
}

const TEMPLATES = ["{n}", "{n} / {total}", "Page {n}", "Page {n} of {total}", "- {n} -"];

export function NumbersPanel() {
  const s = useStudio();
  const [o, setO] = useState({ template: "{n} / {total}", position: "bc" as Corner, size: 10, color: "#111827", font: "sans" as FontId, start: 1, margin: 10 });
  const [custom, setCustom] = useState(false);
  const [skipFirst, setSkipFirst] = useState(false);
  const [scope, setScope] = useState<ScopeValue>("all");
  const scoped = useScopePages(scope);
  const set = (p: Partial<typeof o>) => setO((v) => ({ ...v, ...p }));
  const total = s.ws.pages.length;
  const pages = (scoped ?? s.ws.pages.map((_, i) => i)).filter((i) => !skipFirst || i !== 0);
  const sample = o.template.replaceAll("{n}", String(o.start)).replaceAll("{total}", String(pages.length + o.start - 1));
  const preview = s.ws.pages[pages[0] ?? 0];

  const apply = () =>
    s.run("Numbering pages", async ({ remote }) => {
      const doc = await s.assemble();
      const opts: NumberingOptions = { ...o, margin: o.margin * MM, pages };
      return { kind: "pdf", blob: await pools.pdftools.run((api) => api.number(doc, opts, remote)), note: "Page numbers added" };
    });

  return (
    <>
      <PagePreview page={preview}>
        {(k, size) => {
          const m = measureText(sample, o.font, false, o.size);
          const [x, y] = labelCorner(size.w, size.h, m.w, m.h, o.position, o.margin * MM);
          return (
            <span className="absolute whitespace-pre" style={{ left: x * k, top: y * k, font: `${o.size * k}px/${LINE} ${CSS_FONT[o.font]}`, color: o.color }}>
              {sample}
            </span>
          );
        }}
      </PagePreview>
      <div className="flex items-start justify-between gap-3 py-2">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="text-[0.82rem] font-medium text-ink-2">Style</p>
          <Select
            value={custom ? "custom" : o.template}
            onChange={(e) => (e.target.value === "custom" ? setCustom(true) : (setCustom(false), set({ template: e.target.value })))}
            aria-label="Number style"
            className="w-full"
          >
            {TEMPLATES.map((t) => (
              <option key={t} value={t}>
                {t.replaceAll("{n}", "1").replaceAll("{total}", String(total))}
              </option>
            ))}
            <option value="custom">Your own wording</option>
          </Select>
        </div>
        <PositionPicker value={o.position} onChange={(position) => set({ position })} allowed={CORNERS} />
      </div>
      {custom && (
        <Stack label="Wording" hint="{n} is the page number, {total} the page count.">
          <input value={o.template} onChange={(e) => set({ template: e.target.value })} maxLength={80} className={inputClass} aria-label="Number wording" />
        </Stack>
      )}
      <Row label="Font">
        <FontPicker font={o.font} onFont={(font) => set({ font })} />
      </Row>
      <Row label="Size">
        <NumberField label="Size" value={o.size} onChange={(size) => set({ size })} min={6} max={48} suffix="pt" />
      </Row>
      <Row label="Distance from edge">
        <NumberField label="Distance from edge" value={o.margin} onChange={(margin) => set({ margin })} min={2} max={60} suffix="mm" />
      </Row>
      <Row label="First number">
        <NumberField label="First number" value={o.start} onChange={(start) => set({ start: Math.round(start) })} min={0} max={99999} />
      </Row>
      <Stack label="Colour">
        <ColorField label="Number colour" value={o.color} onChange={(color) => set({ color })} />
      </Stack>
      <Scope value={scope} onChange={setScope} />
      <Switch label="Skip the first page" hint="For a cover page." checked={skipFirst} onChange={setSkipFirst} />
      <Apply onClick={apply} disabled={!o.template.includes("{n}") || !pages.length}>
        Add page numbers
      </Apply>
    </>
  );
}
