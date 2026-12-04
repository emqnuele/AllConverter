import { Link2, Link2Off } from "lucide-react";
import { useEffect, useState } from "react";
import { pools } from "@/engine";
import type { Box, NupOptions } from "@/engine/workers/pdfedit";
import Select from "../../ui/Select";
import { MM, PAPER, useStudio } from "../studio";
import { turnBox } from "../usePdfSources";
import PagePreview from "./PagePreview";
import { Apply, Choice, Note, NumberField, Row, Scope, Switch, useScopePages, type ScopeValue } from "./ui";

type Side = "top" | "right" | "bottom" | "left";
const SIDES: Side[] = ["top", "right", "bottom", "left"];

export function CropPanel() {
  const s = useStudio();
  const [mode, setMode] = useState<"auto" | "margins">("auto");
  const [m, setM] = useState<Record<Side, number>>({ top: 10, right: 10, bottom: 10, left: 10 });
  const [linked, setLinked] = useState(true);
  const [padding, setPadding] = useState(4);
  const [scope, setScope] = useState<ScopeValue>("all");
  const scoped = useScopePages(scope);
  const indexes = scoped ?? s.ws.pages.map((_, i) => i);
  const preview = s.ws.pages[indexes[0] ?? 0];
  const [found, setFound] = useState<Box | null>(null);

  /** The share of the page auto crop keeps, padding included, or null for a blank page. */
  const autoBox = async (i: number): Promise<Box | null> => {
    const p = s.ws.pages[i]!;
    const [scan, size] = await Promise.all([s.ws.scan(p.src, p.page), s.ws.pageSize(p.src, p.page, p.rotate)]);
    if (!scan || scan.blank || !size) return null;
    const b = turnBox(scan.box, p.rotate);
    const px = (padding * MM) / size.w;
    const py = (padding * MM) / size.h;
    return { l: Math.max(0, b.l - px), t: Math.max(0, b.t - py), r: Math.min(1, b.r + px), b: Math.min(1, b.b + py) };
  };

  useEffect(() => {
    if (mode !== "auto" || indexes[0] === undefined) return;
    let live = true;
    void autoBox(indexes[0]).then((b) => live && setFound(b));
    return () => void (live = false);
  }, [mode, padding, preview?.key, preview?.rotate]);

  const setSide = (side: Side, v: number) => setM(linked ? { top: v, right: v, bottom: v, left: v } : { ...m, [side]: v });

  const apply = () =>
    s.run("Cropping", async ({ remote, progress }) => {
      const doc = await s.assemble();
      if (mode === "margins") {
        const margins = { top: m.top * MM, right: m.right * MM, bottom: m.bottom * MM, left: m.left * MM };
        return { kind: "pdf", blob: await pools.pdftools.run((api) => api.crop(doc, { mode: "margins", margins, pages: scoped }, remote)), note: "Pages cropped" };
      }
      const boxes: Record<number, Box> = {};
      for (const [n, i] of indexes.entries()) {
        const b = await autoBox(i);
        // only trim what is worth trimming, so pages that are already tight stay untouched
        if (b && (b.l > 0.01 || b.t > 0.01 || b.r < 0.99 || b.b < 0.99)) boxes[i] = b;
        progress(((n + 1) / indexes.length) * 0.6);
      }
      if (!Object.keys(boxes).length) throw new Error("There are no white margins to trim.");
      return { kind: "pdf", blob: await pools.pdftools.run((api) => api.crop(doc, { mode: "boxes", boxes }, remote)), note: `${Object.keys(boxes).length} pages trimmed` };
    });

  return (
    <>
      <PagePreview page={preview}>
        {(_, size) => {
          const box =
            mode === "auto"
              ? found
              : { l: (m.left * MM) / size.w, t: (m.top * MM) / size.h, r: 1 - (m.right * MM) / size.w, b: 1 - (m.bottom * MM) / size.h };
          if (!box) return null;
          return (
            <div
              className="absolute border border-accent shadow-[0_0_0_999px_rgb(16_24_40/0.35)] transition-all duration-200"
              style={{ left: `${box.l * 100}%`, top: `${box.t * 100}%`, width: `${(box.r - box.l) * 100}%`, height: `${(box.b - box.t) * 100}%` }}
            />
          );
        }}
      </PagePreview>
      <Row label="Crop">
        <Choice label="Crop mode" value={mode} onChange={setMode} options={[{ value: "auto", label: "Trim white space" }, { value: "margins", label: "Margins" }]} />
      </Row>
      {mode === "auto" ? (
        <>
          <Row label="Keep around content">
            <NumberField label="Space kept around content" value={padding} onChange={setPadding} min={0} max={40} suffix="mm" />
          </Row>
          <Note>Each page is trimmed to its own content, so pages can end up different sizes.</Note>
        </>
      ) : (
        <div className="py-1">
          <div className="flex items-center justify-between py-1">
            <p className="text-[0.82rem] font-medium text-ink-2">Cut from each side</p>
            <button type="button" onClick={() => setLinked(!linked)} aria-pressed={linked} className="press flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.74rem] text-mute hover:bg-sunken hover:text-ink">
              {linked ? <Link2 className="h-3.5 w-3.5" /> : <Link2Off className="h-3.5 w-3.5" />}
              {linked ? "Same on all sides" : "Each side"}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
            {SIDES.map((side) => (
              <label key={side} className="flex items-center justify-between gap-2 text-[0.78rem] text-mute capitalize">
                {side}
                <NumberField label={`${side} margin`} value={m[side]} onChange={(v) => setSide(side, v)} min={0} max={200} suffix="mm" />
              </label>
            ))}
          </div>
        </div>
      )}
      <Scope value={scope} onChange={setScope} />
      <Apply onClick={apply}>Crop pages</Apply>
    </>
  );
}

function PaperRow({ paper, onPaper }: { paper: string; onPaper(p: string): void }) {
  return (
    <Row label="Paper">
      <Select value={paper} onChange={(e) => onPaper(e.target.value)} aria-label="Paper size" className="w-28">
        {Object.entries(PAPER).map(([k, p]) => (
          <option key={k} value={k}>
            {p.label}
          </option>
        ))}
      </Select>
    </Row>
  );
}

type Orientation = "auto" | "portrait" | "landscape";
const ORIENTATIONS = [
  { value: "auto" as Orientation, label: "Auto" },
  { value: "portrait" as Orientation, label: "Portrait" },
  { value: "landscape" as Orientation, label: "Landscape" },
];

export function ResizePanel() {
  const s = useStudio();
  const [paper, setPaper] = useState("a4");
  const [orientation, setOrientation] = useState<Orientation>("auto");
  const [margin, setMargin] = useState(0);
  const [scope, setScope] = useState<ScopeValue>("all");
  const pages = useScopePages(scope);
  return (
    <>
      <PaperRow paper={paper} onPaper={setPaper} />
      <Row label="Direction">
        <Choice label="Page direction" value={orientation} onChange={setOrientation} options={ORIENTATIONS} />
      </Row>
      <Row label="Margin">
        <NumberField label="Margin" value={margin} onChange={setMargin} min={0} max={50} suffix="mm" />
      </Row>
      <Scope value={scope} onChange={setScope} />
      <Note>Pages are scaled to fit and centred. Links and form fields on resized pages are not kept.</Note>
      <Apply
        onClick={() =>
          s.run("Resizing pages", async ({ remote }) => {
            const doc = await s.assemble();
            const blob = await pools.pdftools.run((api) => api.resize(doc, { size: PAPER[paper]!.size, orientation, margin: margin * MM, pages }, remote));
            return { kind: "pdf", blob, note: `Pages fitted to ${PAPER[paper]!.label}` };
          })
        }
      >
        Resize to {PAPER[paper]!.label}
      </Apply>
    </>
  );
}

export function NupPanel() {
  const s = useStudio();
  const [o, setO] = useState({ perSheet: 2 as NupOptions["perSheet"], paper: "a4", orientation: "auto" as Orientation, order: "row" as NupOptions["order"], border: false, margin: 8 });
  const set = (p: Partial<typeof o>) => setO((v) => ({ ...v, ...p }));
  const sheets = Math.ceil(s.ws.pages.length / o.perSheet);
  return (
    <>
      <Row label="Pages per sheet">
        <Choice
          label="Pages per sheet"
          value={String(o.perSheet)}
          onChange={(v) => set({ perSheet: Number(v) as NupOptions["perSheet"] })}
          options={["2", "4", "6", "9", "16"].map((v) => ({ value: v, label: v }))}
        />
      </Row>
      <PaperRow paper={o.paper} onPaper={(paper) => set({ paper })} />
      <Row label="Direction">
        <Choice label="Sheet direction" value={o.orientation} onChange={(orientation) => set({ orientation })} options={ORIENTATIONS} />
      </Row>
      <Row label="Order">
        <Choice label="Page order" value={o.order} onChange={(order) => set({ order })} options={[{ value: "row", label: "Across" }, { value: "column", label: "Down" }]} />
      </Row>
      <Row label="Margin">
        <NumberField label="Margin" value={o.margin} onChange={(margin) => set({ margin })} min={0} max={40} suffix="mm" />
      </Row>
      <Switch label="Thin border around pages" checked={o.border} onChange={(border) => set({ border })} />
      <Note>
        {s.ws.pages.length} pages on {sheets} sheet{sheets === 1 ? "" : "s"}.
      </Note>
      <Apply
        onClick={() =>
          s.run("Arranging pages", async ({ remote }) => {
            const doc = await s.assemble();
            const opts: NupOptions = { perSheet: o.perSheet, size: PAPER[o.paper]!.size, orientation: o.orientation, margin: o.margin * MM, gap: (o.margin * MM) / 2, border: o.border, order: o.order };
            return { kind: "pdf", blob: await pools.pdftools.run((api) => api.nup(doc, opts, remote)), note: `${o.perSheet} pages per sheet` };
          })
        }
      >
        Arrange {o.perSheet} per sheet
      </Apply>
    </>
  );
}
