// photo collages: a layout for any number of pictures, spacing and corners, each picture moved and zoomed in its cell
import { ArrowLeft, ArrowRight, ImagePlus, LayoutGrid, Plus, Replace, Shuffle, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ColorField, Row, Slider, Stack } from "../pdf/panels/ui";
import StudioDropZone from "../StudioDropZone";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { btn, canvasBlob, loadBitmap, MakerShell, SaveRow, Section } from "./maker";
import { useUtilityFiles } from "./useUtilityFiles";

interface Photo {
  id: string;
  name: string;
  bitmap: ImageBitmap;
  /** where the cell looks into the picture, 0 to 1 on each axis */
  fx: number;
  fy: number;
  /** 1 fills the cell exactly; more zooms in */
  zoom: number;
}

/** A cell as fractions of the inner area. */
export type Cell = [x: number, y: number, w: number, h: number];

export type LayoutId = "grid" | "columns" | "rows" | "feature-left" | "feature-top" | "mosaic";

export const LAYOUTS: { id: LayoutId; label: string }[] = [
  { id: "grid", label: "Grid" },
  { id: "feature-left", label: "Big left" },
  { id: "feature-top", label: "Big top" },
  { id: "mosaic", label: "Two rows" },
  { id: "columns", label: "Columns" },
  { id: "rows", label: "Rows" },
];

/** A row of n cells across a band, or a column down it. */
const band = (n: number, x: number, y: number, w: number, h: number, across: boolean): Cell[] =>
  Array.from({ length: n }, (_, i) => (across ? [x + (w * i) / n, y, w / n, h] : [x, y + (h * i) / n, w, h / n]));

/** The cells of a layout for n pictures; every layout works for any count. */
export function cellsFor(layout: LayoutId, n: number): Cell[] {
  if (n <= 1) return [[0, 0, 1, 1]];
  switch (layout) {
    case "columns":
      return band(n, 0, 0, 1, 1, true);
    case "rows":
      return band(n, 0, 0, 1, 1, false);
    case "feature-left": {
      const rest = n - 1;
      // the side column splits in two when it would hold more than three pictures
      const cols = rest > 3 ? 2 : 1;
      const big = cols === 2 ? 0.5 : 0.6;
      const cells: Cell[] = [[0, 0, big, 1]];
      const perCol = Math.ceil(rest / cols);
      for (let c = 0; c < cols; c++) {
        const count = Math.min(perCol, rest - c * perCol);
        const w = (1 - big) / cols;
        cells.push(...band(count, big + c * w, 0, w, 1, false));
      }
      return cells;
    }
    case "feature-top": {
      const rest = n - 1;
      const rows = rest > 3 ? 2 : 1;
      const big = rows === 2 ? 0.5 : 0.6;
      const cells: Cell[] = [[0, 0, 1, big]];
      const perRow = Math.ceil(rest / rows);
      for (let r = 0; r < rows; r++) {
        const count = Math.min(perRow, rest - r * perRow);
        const h = (1 - big) / rows;
        cells.push(...band(count, 0, big + r * h, 1, h, true));
      }
      return cells;
    }
    case "mosaic": {
      const top = Math.floor(n / 2);
      return [...band(top, 0, 0, 1, 0.5, true), ...band(n - top, 0, 0.5, 1, 0.5, true)];
    }
    default: {
      const cols = Math.ceil(Math.sqrt(n));
      const rows = Math.ceil(n / cols);
      const cells: Cell[] = [];
      for (let r = 0; r < rows; r++) {
        // the last row spreads its pictures across the whole width instead of leaving a hole
        const count = r === rows - 1 ? n - cols * (rows - 1) : cols;
        cells.push(...band(count, 0, r / rows, 1, 1 / rows, true));
      }
      return cells;
    }
  }
}

type Ratio = "1:1" | "4:5" | "9:16" | "16:9" | "3:2" | "2:3";
const RATIO: Record<Ratio, number> = { "1:1": 1, "4:5": 4 / 5, "9:16": 9 / 16, "16:9": 16 / 9, "3:2": 3 / 2, "2:3": 2 / 3 };

interface Look {
  layout: LayoutId;
  ratio: Ratio;
  /** gap between pictures, per mille of the shorter side */
  gap: number;
  /** outer border, per mille */
  margin: number;
  radius: number;
  bg: string;
  long: number;
  format: "jpg" | "png";
}

const LOOK: Look = { layout: "grid", ratio: "1:1", gap: 12, margin: 12, radius: 0, bg: "#ffffff", long: 2048, format: "jpg" };

export function collageSize(look: Pick<Look, "ratio" | "long">): [number, number] {
  const r = RATIO[look.ratio];
  return r >= 1 ? [look.long, Math.round(look.long / r)] : [Math.round(look.long * r), look.long];
}

/** Pixel boxes of the cells on a canvas of the given size, gaps and margin applied. */
export function cellBoxes(look: Look, n: number, W: number, H: number): { x: number; y: number; w: number; h: number }[] {
  const short = Math.min(W, H);
  const m = (look.margin / 1000) * short;
  const g = (look.gap / 1000) * short;
  const iw = W - 2 * m;
  const ih = H - 2 * m;
  return cellsFor(look.layout, n).map(([cx, cy, cw, ch]) => {
    // half a gap is taken from each side that touches another cell
    const left = cx > 1e-6 ? g / 2 : 0;
    const right = cx + cw < 1 - 1e-6 ? g / 2 : 0;
    const top = cy > 1e-6 ? g / 2 : 0;
    const bottom = cy + ch < 1 - 1e-6 ? g / 2 : 0;
    return { x: m + cx * iw + left, y: m + cy * ih + top, w: cw * iw - left - right, h: ch * ih - top - bottom };
  });
}

function drawCollage(x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, W: number, H: number, look: Look, photos: Photo[], selected: string | null) {
  x.clearRect(0, 0, W, H);
  if (!(look.format === "png" && look.bg === "transparent")) {
    x.fillStyle = look.bg === "transparent" ? "#fff" : look.bg;
    x.fillRect(0, 0, W, H);
  }
  const boxes = cellBoxes(look, photos.length, W, H);
  const short = Math.min(W, H);
  photos.forEach((p, i) => {
    const b = boxes[i];
    if (!b || b.w < 1 || b.h < 1) return;
    const bm = p.bitmap;
    const k = Math.max(b.w / bm.width, b.h / bm.height) * p.zoom;
    const dw = bm.width * k;
    const dh = bm.height * k;
    const dx = b.x - (dw - b.w) * p.fx;
    const dy = b.y - (dh - b.h) * p.fy;
    x.save();
    x.beginPath();
    x.roundRect(b.x, b.y, b.w, b.h, (look.radius / 100) * short * 0.1);
    x.clip();
    x.imageSmoothingQuality = "high";
    x.drawImage(bm, dx, dy, dw, dh);
    x.restore();
    if (p.id === selected) {
      x.save();
      x.strokeStyle = "#2563eb";
      x.lineWidth = Math.max(2, short / 250);
      x.setLineDash([x.lineWidth * 3, x.lineWidth * 2]);
      x.strokeRect(b.x + x.lineWidth / 2, b.y + x.lineWidth / 2, b.w - x.lineWidth, b.h - x.lineWidth);
      x.restore();
    }
  });
}

export default function CollageStudio({ dragging }: { dragging: boolean }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [look, setLook] = useState<Look>(LOOK);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const replacer = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; fx: number; fy: number; box: { w: number; h: number }; moved: boolean } | null>(null);
  const style = (p: Partial<Look>) => setLook((cur) => ({ ...cur, ...p }));
  const sel = photos.find((p) => p.id === selected) ?? null;
  const selIndex = sel ? photos.indexOf(sel) : -1;

  const add = useCallback(async (files: File[]) => {
    const pics = files.filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|bmp|svg|heic)$/i.test(f.name));
    if (!pics.length) return;
    setError(null);
    const fresh: Photo[] = [];
    for (const file of pics.slice(0, 16)) {
      try {
        fresh.push({ id: crypto.randomUUID(), name: file.name, bitmap: await loadBitmap(file), fx: 0.5, fy: 0.5, zoom: 1 });
      } catch {
        setError(`${file.name} could not be opened.`);
      }
    }
    setPhotos((cur) => [...cur, ...fresh].slice(0, 16));
  }, []);
  useUtilityFiles(useCallback((files: File[]) => void add(files), [add]));

  // the preview is drawn at screen size; the export draws the same scene at full size
  const [PW, PH] = useMemo(() => {
    const [w, h] = collageSize(look);
    const k = 1200 / Math.max(w, h);
    return [Math.round(w * k), Math.round(h * k)];
  }, [look]);
  useEffect(() => {
    const c = canvas.current;
    if (!c) return;
    drawCollage(c.getContext("2d")!, PW, PH, look, photos, selected);
  }, [photos, look, selected, PW, PH]);

  // the wheel zooms the selected photo; listened to directly so the page doesn't scroll at the same time
  useEffect(() => {
    const c = canvas.current;
    if (!c || !selected) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      setPhotos((cur) => cur.map((p) => (p.id === selected ? { ...p, zoom: Math.max(1, Math.min(4, p.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08))) } : p)));
    };
    c.addEventListener("wheel", wheel, { passive: false });
    return () => c.removeEventListener("wheel", wheel);
  }, [selected, photos.length]);

  const update = (id: string, p: Partial<Photo>) => setPhotos((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const move = (from: number, to: number) => {
    if (to < 0 || to >= photos.length) return;
    setPhotos((cur) => {
      const next = cur.slice();
      const [p] = next.splice(from, 1);
      next.splice(to, 0, p!);
      return next;
    });
  };

  /** the cell under a point of the preview, in canvas pixels */
  const hit = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget;
    const r = c.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * PW;
    const py = ((e.clientY - r.top) / r.height) * PH;
    const boxes = cellBoxes(look, photos.length, PW, PH);
    const i = boxes.findIndex((b) => px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h);
    return i >= 0 ? { photo: photos[i]!, box: boxes[i]!, scale: PW / r.width } : null;
  };

  const make = async () => {
    const [W, H] = collageSize(look);
    const c = new OffscreenCanvas(W, H);
    drawCollage(c.getContext("2d")!, W, H, look, photos, null);
    return canvasBlob(c, look.format === "png" ? "image/png" : "image/jpeg", 0.92);
  };

  const inputs = (
    <>
      <input
        ref={picker}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void add(files);
        }}
      />
      <input
        ref={replacer}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file || !sel) return;
          try {
            const bitmap = await loadBitmap(file);
            sel.bitmap.close();
            update(sel.id, { bitmap, name: file.name, fx: 0.5, fy: 0.5, zoom: 1 });
          } catch {
            setError(`${file.name} could not be opened.`);
          }
        }}
      />
    </>
  );

  if (!photos.length)
    return (
      <>
        {inputs}
        <StudioDropZone icon={LayoutGrid} title="Drop the photos for your collage" dragging={dragging} onPick={() => picker.current?.click()}>
          {error && <p className="mt-4 text-center text-[0.86rem] text-bad" role="alert">{error}</p>}
        </StudioDropZone>
      </>
    );

  const [W, H] = collageSize(look);
  const preview = (
    <div className="flex w-full flex-col items-center gap-3">
      <canvas
        ref={canvas}
        width={PW}
        height={PH}
        role="img"
        aria-label="Preview of the collage"
        className="max-h-[30rem] max-w-full cursor-grab touch-none rounded-lg shadow-[0_10px_40px_-12px_rgb(0_0_0/0.3)] active:cursor-grabbing"
        style={{ aspectRatio: `${PW} / ${PH}` }}
        onPointerDown={(e) => {
          const h = hit(e);
          if (!h) return setSelected(null);
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { id: h.photo.id, x: e.clientX, y: e.clientY, fx: h.photo.fx, fy: h.photo.fy, box: { w: h.box.w / h.scale, h: h.box.h / h.scale }, moved: false };
          setSelected(h.photo.id);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const p = photos.find((x) => x.id === d.id);
          if (!p) return;
          // dragging moves the picture under the cell; how far it can go depends on how much is hidden
          const k = Math.max(d.box.w / p.bitmap.width, d.box.h / p.bitmap.height) * p.zoom;
          const spareX = p.bitmap.width * k - d.box.w;
          const spareY = p.bitmap.height * k - d.box.h;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (Math.abs(dx) + Math.abs(dy) > 2) d.moved = true;
          update(d.id, {
            fx: spareX > 0.5 ? Math.max(0, Math.min(1, d.fx - dx / spareX)) : p.fx,
            fy: spareY > 0.5 ? Math.max(0, Math.min(1, d.fy - dy / spareY)) : p.fy,
          });
        }}
        onPointerUp={() => (drag.current = null)}
      />
      <p className="tabular text-[0.76rem] text-faint">
        {photos.length} photo{photos.length === 1 ? "" : "s"}, {W} × {H} px. Drag a photo to move it in its frame.
      </p>
    </div>
  );

  return (
    <>
      {inputs}
      <MakerShell
        label="Collage maker"
        preview={preview}
        footer={
          <>
            <div className="mb-2.5 flex items-center gap-2">
              <Segmented value={look.format} onChange={(v) => style({ format: v as Look["format"] })} options={[{ value: "jpg", label: "JPG" }, { value: "png", label: "PNG" }]} />
              <Select value={String(look.long)} onChange={(e) => style({ long: Number(e.target.value) })} aria-label="Size" className="ml-auto w-32">
                <option value={1080}>1080 px</option>
                <option value={2048}>2048 px</option>
                <option value={4096}>4096 px</option>
              </Select>
            </div>
            <SaveRow make={make} label="Save collage" name={`collage.${look.format}`} />
          </>
        }
      >
        <Section title="Layout">
          <div className="grid grid-cols-3 gap-1.5 py-1.5" role="radiogroup" aria-label="Layout">
            {LAYOUTS.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={look.layout === l.id}
                onClick={() => style({ layout: l.id })}
                className={`press flex flex-col items-center gap-1.5 rounded-lg p-2 text-[0.7rem] font-medium ring-1 transition-colors ${look.layout === l.id ? "bg-accent-soft text-accent ring-accent" : "text-mute ring-line hover:text-ink hover:ring-faint"}`}
              >
                <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden>
                  {cellsFor(l.id, Math.max(2, photos.length)).map(([x, y, w, h], i) => (
                    <rect key={i} x={x * 40 + 1} y={y * 40 + 1} width={Math.max(0, w * 40 - 2)} height={Math.max(0, h * 40 - 2)} rx={1.5} fill="currentColor" opacity={i === 0 ? 0.55 : 0.3} />
                  ))}
                </svg>
                {l.label}
              </button>
            ))}
          </div>
          <Row label="Shape">
            <Select value={look.ratio} onChange={(e) => style({ ratio: e.target.value as Ratio })} aria-label="Shape" className="w-40">
              <option value="1:1">Square</option>
              <option value="4:5">Portrait 4:5</option>
              <option value="9:16">Story 9:16</option>
              <option value="2:3">Print 2:3</option>
              <option value="3:2">Landscape 3:2</option>
              <option value="16:9">Wide 16:9</option>
            </Select>
          </Row>
          <button
            type="button"
            className={`${btn} my-1.5 w-full`}
            onClick={() => setPhotos((cur) => cur.map((p) => ({ p, k: Math.random() })).sort((a, b) => a.k - b.k).map((x) => x.p))}
          >
            <Shuffle className="h-3.5 w-3.5" /> Shuffle the photos
          </button>
        </Section>
        <Section title="Look">
          <Stack label="Spacing">
            <Slider label="Spacing" min={0} max={60} value={look.gap} onChange={(v) => style({ gap: v })} format={(v) => `${v / 10}%`} />
          </Stack>
          <Stack label="Border">
            <Slider label="Border" min={0} max={80} value={look.margin} onChange={(v) => style({ margin: v })} format={(v) => `${v / 10}%`} />
          </Stack>
          <Stack label="Corners">
            <Slider label="Corners" min={0} max={100} value={look.radius} onChange={(v) => style({ radius: v })} format={(v) => `${v}%`} />
          </Stack>
          <Stack label="Background">
            <ColorField value={look.bg} onChange={(v) => style({ bg: v })} label="Background colour" />
          </Stack>
        </Section>
        <Section title={sel ? `Photo ${selIndex + 1}` : "Photos"}>
          {sel ? (
            <>
              <p className="truncate pb-1 text-[0.78rem] text-mute">{sel.name}</p>
              <Stack label="Zoom">
                <Slider label="Zoom" min={100} max={400} value={Math.round(sel.zoom * 100)} onChange={(v) => update(sel.id, { zoom: v / 100 })} format={(v) => `${v}%`} />
              </Stack>
              <div className="grid grid-cols-2 gap-2 py-1.5">
                <button type="button" className={btn} onClick={() => move(selIndex, selIndex - 1)} disabled={selIndex <= 0}>
                  <ArrowLeft className="h-3.5 w-3.5" /> Earlier
                </button>
                <button type="button" className={btn} onClick={() => move(selIndex, selIndex + 1)} disabled={selIndex >= photos.length - 1}>
                  Later <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button type="button" className={btn} onClick={() => replacer.current?.click()}>
                  <Replace className="h-3.5 w-3.5" /> Replace
                </button>
                <button
                  type="button"
                  className={`${btn} hover:text-bad`}
                  onClick={() => {
                    sel.bitmap.close();
                    setPhotos((cur) => cur.filter((p) => p.id !== sel.id));
                    setSelected(null);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            </>
          ) : (
            <p className="py-1.5 text-[0.78rem] text-mute">Click a photo in the collage to zoom it, move it to another place, replace or remove it.</p>
          )}
          <button type="button" className={`${btn} my-1.5 w-full`} onClick={() => picker.current?.click()} disabled={photos.length >= 16}>
            {photos.length >= 16 ? <ImagePlus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {photos.length >= 16 ? "Up to 16 photos" : "Add photos"}
          </button>
          {error && <p className="pb-1 text-[0.78rem] text-bad" role="alert">{error}</p>}
        </Section>
      </MakerShell>
    </>
  );
}
