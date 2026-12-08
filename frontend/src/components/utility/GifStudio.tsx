// animated GIFs from a set of pictures: order the frames, pick the timing and the size, watch it play, save it
import { ArrowLeft, ArrowRight, Film, Images, Pause, Play, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bytes } from "@/lib/format";
import { ColorField, Row, Slider, Stack, Switch } from "../pdf/panels/ui";
import StudioDropZone from "../StudioDropZone";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { btn, loadBitmap, MakerShell, SaveRow, Section } from "./maker";
import { useUtilityFiles } from "./useUtilityFiles";

interface Frame {
  id: string;
  name: string;
  bitmap: ImageBitmap;
  thumb: string;
}

type Ratio = "first" | "1:1" | "4:5" | "16:9" | "9:16";
type Fit = "contain" | "cover";

interface Settings {
  delay: number;
  loop: "forever" | "once";
  boomerang: boolean;
  width: number;
  ratio: Ratio;
  fit: Fit;
  bg: string;
  colors: 256 | 128 | 64 | 32;
  crossfade: boolean;
}

const SETTINGS: Settings = { delay: 500, loop: "forever", boomerang: false, width: 480, ratio: "first", fit: "contain", bg: "#ffffff", colors: 256, crossfade: false };

const RATIOS: Record<Exclude<Ratio, "first">, number> = { "1:1": 1, "4:5": 4 / 5, "16:9": 16 / 9, "9:16": 9 / 16 };

export function gifSize(frames: { bitmap: { width: number; height: number } }[], s: Pick<Settings, "ratio" | "width">): [number, number] {
  const first = frames[0]?.bitmap;
  const r = s.ratio === "first" ? (first ? first.width / first.height : 1) : RATIOS[s.ratio];
  const w = Math.max(16, Math.round(s.width));
  return [w, Math.max(16, Math.round(w / r))];
}

function drawFrame(x: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, bm: ImageBitmap, w: number, h: number, s: Settings, alpha = 1) {
  x.globalAlpha = alpha;
  if (alpha === 1) {
    x.fillStyle = s.bg;
    x.fillRect(0, 0, w, h);
  }
  const k = s.fit === "cover" ? Math.max(w / bm.width, h / bm.height) : Math.min(w / bm.width, h / bm.height);
  const dw = bm.width * k;
  const dh = bm.height * k;
  if (alpha < 1) {
    // a crossfade step draws the next frame, background included, over the last one
    x.fillStyle = s.bg;
    x.fillRect(0, 0, w, h);
  }
  x.imageSmoothingQuality = "high";
  x.drawImage(bm, (w - dw) / 2, (h - dh) / 2, dw, dh);
  x.globalAlpha = 1;
}

/** The order frames play in, with the way back for a boomerang (ends not repeated). */
export function sequence<T>(frames: T[], boomerang: boolean): T[] {
  if (!boomerang || frames.length < 3) return frames;
  return [...frames, ...frames.slice(1, -1).reverse()];
}

const tick = () => new Promise((r) => setTimeout(r, 0));

export default function GifStudio({ dragging }: { dragging: boolean }) {
  const [frames, setFrames] = useState<Frame[]>([]);
  const [s, setS] = useState<Settings>(SETTINGS);
  const [playing, setPlaying] = useState(true);
  const [at, setAt] = useState(0);
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<{ size: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dragFrom = useRef<number | null>(null);
  const set = (p: Partial<Settings>) => {
    setS((cur) => ({ ...cur, ...p }));
    setMade(null);
  };

  const add = useCallback(async (files: File[]) => {
    const pics = files.filter((f) => f.type.startsWith("image/") || /\.(png|jpe?g|webp|gif|avif|bmp|svg)$/i.test(f.name));
    if (!pics.length) return;
    setError(null);
    // files picked together come in name order, which is how numbered frames are meant to play
    pics.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const fresh: Frame[] = [];
    for (const file of pics) {
      try {
        const bitmap = await loadBitmap(file);
        const t = document.createElement("canvas");
        const k = 96 / Math.max(bitmap.width, bitmap.height);
        t.width = Math.max(1, Math.round(bitmap.width * k));
        t.height = Math.max(1, Math.round(bitmap.height * k));
        t.getContext("2d")!.drawImage(bitmap, 0, 0, t.width, t.height);
        fresh.push({ id: crypto.randomUUID(), name: file.name, bitmap, thumb: t.toDataURL("image/jpeg", 0.8) });
      } catch {
        setError(`${file.name} could not be opened.`);
      }
    }
    setFrames((cur) => [...cur, ...fresh]);
    setMade(null);
  }, []);
  useUtilityFiles(useCallback((files: File[]) => void add(files), [add]));

  const order = useMemo(() => sequence(frames, s.boomerang), [frames, s.boomerang]);
  const [W, H] = gifSize(frames, s);

  // the preview plays the frames as they will be saved, at the chosen speed
  useEffect(() => {
    const c = canvas.current;
    if (!c || !order.length) return;
    const x = c.getContext("2d")!;
    const show = (i: number) => {
      const f = order[i % order.length];
      if (f) drawFrame(x, f.bitmap, c.width, c.height, s);
    };
    show(at);
    if (!playing) return;
    const id = setInterval(() => setAt((i) => (i + 1) % order.length), Math.max(20, s.delay));
    return () => clearInterval(id);
  }, [order, s, playing, at, W, H]);

  const move = (from: number, to: number) => {
    if (to < 0 || to >= frames.length || from === to) return;
    setFrames((cur) => {
      const next = cur.slice();
      const [f] = next.splice(from, 1);
      next.splice(to, 0, f!);
      return next;
    });
    setMade(null);
  };
  const remove = (i: number) => {
    setFrames((cur) => {
      cur[i]?.bitmap.close();
      return cur.filter((_, k) => k !== i);
    });
    setAt(0);
    setMade(null);
  };

  const make = async (): Promise<Blob> => {
    if (!order.length) throw new Error("Add pictures first.");
    const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
    const gif = GIFEncoder();
    const c = new OffscreenCanvas(W, H);
    const x = c.getContext("2d", { willReadFrequently: true })!;
    // a crossfade adds three in-between frames, sharing the delay with the picture they lead into
    const steps = s.crossfade && order.length > 1 ? 3 : 0;
    const total = order.length * (1 + steps);
    let n = 0;
    setProgress(0);
    try {
      for (let i = 0; i < order.length; i++) {
        const cur = order[i]!;
        const next = order[(i + 1) % order.length]!;
        const hold = steps ? Math.max(20, s.delay - steps * 60) : s.delay;
        const draws: { alpha: number; frame: Frame; delay: number }[] = [{ alpha: 1, frame: cur, delay: hold }];
        for (let k = 1; k <= steps; k++) draws.push({ alpha: k / (steps + 1), frame: next, delay: 60 });
        for (const d of draws) {
          if (d.alpha === 1) drawFrame(x, d.frame.bitmap, W, H, s);
          else {
            drawFrame(x, cur.bitmap, W, H, s);
            drawFrame(x, d.frame.bitmap, W, H, s, d.alpha);
          }
          const { data } = x.getImageData(0, 0, W, H);
          const palette = quantize(data, s.colors, { format: "rgb565" });
          const index = applyPalette(data, palette, "rgb565");
          // gif delays are in hundredths of a second; gifenc takes milliseconds
          gif.writeFrame(index, W, H, { palette, delay: Math.round(d.delay / 10) * 10, repeat: s.loop === "forever" ? 0 : -1 });
          setProgress(++n / total);
          await tick();
        }
      }
      gif.finish();
      const blob = new Blob([gif.bytes() as Uint8Array<ArrayBuffer>], { type: "image/gif" });
      setMade({ size: blob.size });
      return blob;
    } finally {
      setProgress(null);
    }
  };

  const input = (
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
  );

  if (!frames.length)
    return (
      <>
        {input}
        <StudioDropZone icon={Images} title="Drop the pictures to animate" dragging={dragging} onPick={() => picker.current?.click()}>
          {error && <p className="mt-4 text-center text-[0.86rem] text-bad" role="alert">{error}</p>}
        </StudioDropZone>
      </>
    );

  const seconds = ((order.length * s.delay) / 1000).toFixed(1);
  const preview = (
    <div className="flex w-full flex-col items-center gap-3">
      <canvas ref={canvas} width={W} height={H} role="img" aria-label="Preview of the GIF" className="max-h-[26rem] max-w-full rounded-xl bg-white shadow-[0_10px_40px_-12px_rgb(0_0_0/0.3)]" style={{ aspectRatio: `${W} / ${H}` }} />
      <div className="flex items-center gap-3">
        <button type="button" className={`${btn} h-9 w-9 px-0`} onClick={() => setPlaying((p) => !p)} aria-label={playing ? "Pause" : "Play"}>
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <p className="tabular text-[0.78rem] text-mute">
          Frame {(at % order.length) + 1} of {order.length}, {seconds} s, {W} × {H} px
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {input}
      <MakerShell
        label="GIF maker"
        preview={preview}
        footer={
          <>
            {progress !== null && (
              <div className="relative mb-2.5 h-8 overflow-hidden rounded-lg bg-sunken" role="status">
                <div className="absolute inset-y-0 left-0 bg-accent/20 transition-[width]" style={{ width: `${Math.round(progress * 100)}%` }} />
                <p className="tabular relative flex h-full items-center px-3 text-[0.78rem] text-ink-2">{Math.round(progress * 100)}% making the GIF</p>
              </div>
            )}
            <SaveRow make={make} label="Save GIF" name="animation.gif" disabled={progress !== null} />
            {made && <p className="tabular mt-2 text-[0.76rem] text-mute" role="status">Saved, {bytes(made.size)}. Fewer colours or a smaller width make it lighter.</p>}
          </>
        }
      >
        <Section title="Timing">
          <Stack label="Each frame">
            <Slider label="Frame duration" min={40} max={3000} step={20} value={s.delay} onChange={(v) => set({ delay: v })} format={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)} s` : `${v} ms`)} />
          </Stack>
          <Row label="Plays">
            <Segmented value={s.loop} onChange={(v) => set({ loop: v as Settings["loop"] })} options={[{ value: "forever", label: "On repeat" }, { value: "once", label: "Once" }]} />
          </Row>
          <Switch label="Boomerang" hint="Plays forward, then back" checked={s.boomerang} onChange={(v) => set({ boomerang: v })} />
          <Switch label="Crossfade" hint="Blends each picture into the next" checked={s.crossfade} onChange={(v) => set({ crossfade: v })} />
        </Section>
        <Section title="Size">
          <Row label="Shape">
            <Select value={s.ratio} onChange={(e) => set({ ratio: e.target.value as Ratio })} aria-label="Shape" className="w-36">
              <option value="first">Like the first</option>
              <option value="1:1">Square</option>
              <option value="4:5">Portrait 4:5</option>
              <option value="9:16">Story 9:16</option>
              <option value="16:9">Wide 16:9</option>
            </Select>
          </Row>
          <Row label="Width">
            <Select value={String(s.width)} onChange={(e) => set({ width: Number(e.target.value) })} aria-label="Width" className="w-36">
              {[240, 320, 480, 640, 800, 1080].map((w) => (
                <option key={w} value={w}>
                  {w} px
                </option>
              ))}
            </Select>
          </Row>
          <Row label="Pictures">
            <Segmented value={s.fit} onChange={(v) => set({ fit: v as Fit })} options={[{ value: "contain", label: "Fit" }, { value: "cover", label: "Fill" }]} />
          </Row>
          {s.fit === "contain" && (
            <Stack label="Background">
              <ColorField value={s.bg} onChange={(v) => set({ bg: v })} label="Background colour" />
            </Stack>
          )}
          <Row label="Colours" hint="Fewer colours, smaller file">
            <Select value={String(s.colors)} onChange={(e) => set({ colors: Number(e.target.value) as Settings["colors"] })} aria-label="Colours" className="w-28">
              {[256, 128, 64, 32].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </Row>
        </Section>
      </MakerShell>

      <section aria-label="Frames" className="surface mx-auto max-w-[64rem] rounded-[1.6rem] p-3">
        <div className="mb-2 flex items-center gap-2 px-1">
          <Film className="h-4 w-4 text-mute" />
          <h2 className="text-[0.86rem] font-semibold text-ink">
            {frames.length} frame{frames.length === 1 ? "" : "s"}
          </h2>
          <p className="hidden text-[0.76rem] text-faint sm:block">Drag to reorder</p>
          <button type="button" className={`${btn} ml-auto`} onClick={() => picker.current?.click()}>
            <Plus className="h-3.5 w-3.5" /> Add pictures
          </button>
        </div>
        {error && <p className="px-1 pb-2 text-[0.8rem] text-bad" role="alert">{error}</p>}
        <ol className="scrollbar-none flex gap-2 overflow-x-auto p-1">
          {frames.map((f, i) => (
            <li
              key={f.id}
              draggable
              onDragStart={(e) => {
                dragFrom.current = i;
                e.dataTransfer.effectAllowed = "move";
                // a frame dragged in the strip is not a file dropped on the page
                e.dataTransfer.setData("text/x-ac-frame", String(i));
              }}
              onDragOver={(e) => dragFrom.current !== null && e.preventDefault()}
              onDrop={(e) => {
                if (dragFrom.current === null) return;
                e.preventDefault();
                e.stopPropagation();
                move(dragFrom.current, i);
                dragFrom.current = null;
              }}
              onDragEnd={() => (dragFrom.current = null)}
              className={`group relative shrink-0 cursor-grab rounded-xl p-1 ring-1 transition-colors active:cursor-grabbing ${order[at % order.length]?.id === f.id ? "bg-accent-soft ring-accent" : "ring-line hover:ring-faint"}`}
            >
              <button type="button" onClick={() => (setPlaying(false), setAt(i))} className="block" aria-label={`Show frame ${i + 1}, ${f.name}`}>
                <img src={f.thumb} alt="" className="h-20 w-20 rounded-lg bg-sunken object-contain" draggable={false} />
              </button>
              <span className="tabular absolute top-1.5 left-1.5 rounded bg-black/60 px-1 text-[0.66rem] font-medium text-white">{i + 1}</span>
              <div className="mt-1 flex justify-between gap-0.5 opacity-70 group-hover:opacity-100">
                <button type="button" className="press rounded p-1 text-mute hover:bg-sunken hover:text-ink disabled:opacity-30" onClick={() => move(i, i - 1)} disabled={i === 0} aria-label={`Move frame ${i + 1} earlier`}>
                  <ArrowLeft className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="press rounded p-1 text-mute hover:bg-sunken hover:text-bad" onClick={() => remove(i)} aria-label={`Remove frame ${i + 1}`}>
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
                <button type="button" className="press rounded p-1 text-mute hover:bg-sunken hover:text-ink disabled:opacity-30" onClick={() => move(i, i + 1)} disabled={i === frames.length - 1} aria-label={`Move frame ${i + 1} later`}>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
