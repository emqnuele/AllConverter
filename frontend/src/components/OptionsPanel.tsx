import { useStore } from "@/state/store";
import Toggle from "./ui/Toggle";
import Select from "./ui/Select";
import Segmented from "./ui/Segmented";
import { defaultOcrLangs, OCR_LANGS } from "@/engine/ocr";

export function Field({ label, hint, children, stack }: { label: string; hint?: string; children: React.ReactNode; stack?: boolean }) {
  return (
    <div className={`flex justify-between gap-4 py-2.5 ${stack ? "flex-col gap-2 sm:flex-row sm:items-center sm:gap-4" : "items-center"}`}>
      <div className="min-w-0">
        <p className="text-[0.84rem] font-medium text-ink-2">{label}</p>
        {hint && <p className="text-[0.74rem] text-faint">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function qualityLabel(q: number) {
  return q >= 95 ? "Maximum" : q >= 85 ? "High" : q >= 70 ? "Balanced" : "Small file";
}

export default function OptionsPanel({ kinds, targets }: { kinds: Set<string>; targets: Set<string> }) {
  const options = useStore((s) => s.options);
  const setOptions = useStore((s) => s.setOptions);
  const img = options.image;
  const media = options.media;
  const doc = options.document;
  const lossy = [...targets].some((t) => ["jpg", "webp", "avif"].includes(t));
  const vector = targets.has("svg") && kinds.has("image");
  // a picture traced into shapes has none of the raster settings
  const raster = [...targets].some((t) => t !== "svg" && t !== "txt");
  // pictures read into text by tesseract on the device
  const ocr = targets.has("txt") && kinds.has("image");
  const ocrLangs = doc.lang ? doc.lang.split("+") : defaultOcrLangs();
  const pdfRender = kinds.has("pdf") && [...targets].some((t) => ["png", "jpg", "webp", "pptx"].includes(t));
  // slides and spreadsheets always take the whole document
  const pdfAny = kinds.has("pdf") && [...targets].some((t) => !["pptx", "xlsx"].includes(t));
  const video = kinds.has("video") && [...targets].some((t) => ["mp4", "webm", "mov", "mkv", "gif"].includes(t));
  const av = kinds.has("video") || kinds.has("audio");

  return (
    <div className="divide-y divide-line">
      {ocr && (
        <Field label="Languages in the pictures" hint="Pick up to three; the right ones read far better. Each is downloaded once, about 2 MB." stack>
          <div className="flex max-w-[26rem] flex-wrap gap-1.5 sm:justify-end" role="group" aria-label="Text languages">
            {OCR_LANGS.map((l) => {
              const on = ocrLangs.includes(l.code);
              return (
                <button
                  key={l.code}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    const next = on ? (ocrLangs.length > 1 ? ocrLangs.filter((c) => c !== l.code) : ocrLangs) : [...ocrLangs, l.code].slice(-3);
                    setOptions("document", { lang: next.join("+") });
                  }}
                  className={`press rounded-lg border px-2 py-0.5 text-[0.74rem] font-medium ${on ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:border-faint"}`}
                >
                  {l.name}
                </button>
              );
            })}
          </div>
        </Field>
      )}
      {vector && (
        <>
          <Field label="Trace as" hint={img.vector_mode === "bw" ? "Logos, line art and scans" : img.vector_mode === "pixel" ? "Keeps every pixel square" : "Photos, illustrations and icons"} stack>
            <Segmented
              full
              value={img.vector_mode ?? "color"}
              onChange={(v) => setOptions("image", { vector_mode: v as "color" | "bw" | "pixel" })}
              options={[
                { value: "color", label: "Colour" },
                { value: "bw", label: "Black and white" },
                { value: "pixel", label: "Pixel art" },
              ]}
            />
          </Field>
          <Field label="Detail" hint={img.vector_detail === "low" ? "Fewer shapes, smaller file" : img.vector_detail === "high" ? "Closest to the picture, larger file" : "Balanced"} stack>
            <Segmented
              full
              value={img.vector_detail ?? "medium"}
              onChange={(v) => setOptions("image", { vector_detail: v as "low" | "medium" | "high" })}
              options={[
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ]}
            />
          </Field>
        </>
      )}
      {kinds.has("image") && raster && (
        <>
          {lossy && (
            <Field label="Quality" hint={qualityLabel(img.quality ?? 82)}>
              <input
                type="range"
                min={40}
                max={100}
                value={img.quality ?? 82}
                onChange={(e) => setOptions("image", { quality: Number(e.target.value) })}
                aria-label="Image quality"
                className="w-36 accent-[var(--color-accent)]"
              />
            </Field>
          )}
          <Field label="Longest side">
            <Select
              value={img.max_side ?? ""}
              onChange={(e) => setOptions("image", { max_side: e.target.value ? Number(e.target.value) : undefined })}
            >
              <option value="">Original</option>
              {[3840, 2560, 1920, 1280, 800, 512].map((s) => (
                <option key={s} value={s}>
                  {s}px
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Rotate">
            <Segmented
              value={String(img.rotate ?? 0)}
              onChange={(v) => setOptions("image", { rotate: Number(v) as 0 | 90 | 180 | 270 })}
              options={[
                { value: "0", label: "0°" },
                { value: "90", label: "90°" },
                { value: "180", label: "180°" },
                { value: "270", label: "270°" },
              ]}
            />
          </Field>
          <Field label="Black and white">
            <Toggle checked={Boolean(img.grayscale)} onChange={(v) => setOptions("image", { grayscale: v })} label="Black and white" />
          </Field>
        </>
      )}

      {av && (
        <Field label="Quality" hint={media.tier === "small" ? "Smaller files" : media.tier === "high" ? "Larger files" : "Keeps streams untouched when it can"} stack>
          <Segmented
            full
            value={media.tier ?? "balanced"}
            onChange={(v) => setOptions("media", { tier: v as "high" | "balanced" | "small" })}
            options={[
              { value: "small", label: "Small" },
              { value: "balanced", label: "Balanced" },
              { value: "high", label: "High" },
            ]}
          />
        </Field>
      )}
      {video && (
        <>
          <Field label="Resolution">
            <Select
              value={media.height ?? ""}
              onChange={(e) => setOptions("media", { height: e.target.value ? Number(e.target.value) : undefined })}
            >
              <option value="">Original</option>
              {[2160, 1440, 1080, 720, 480, 360].map((h) => (
                <option key={h} value={h}>
                  {h}p
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Remove audio">
            <Toggle checked={Boolean(media.mute)} onChange={(v) => setOptions("media", { mute: v })} label="Remove audio" />
          </Field>
        </>
      )}
      {av && (
        <Field label="Trim" hint="Seconds; leave empty to keep everything">
          <div className="flex items-center gap-1.5 text-[0.8rem] text-mute">
            <input
              type="number"
              min={0}
              step="0.1"
              placeholder="start"
              value={media.trim_start ?? ""}
              onChange={(e) => setOptions("media", { trim_start: e.target.value === "" ? undefined : Number(e.target.value) })}
              className="tabular h-8 w-[4.5rem] rounded-lg border border-line bg-surface px-2"
              aria-label="Trim start in seconds"
            />
            to
            <input
              type="number"
              min={0}
              step="0.1"
              placeholder="end"
              value={media.trim_end ?? ""}
              onChange={(e) => setOptions("media", { trim_end: e.target.value === "" ? undefined : Number(e.target.value) })}
              className="tabular h-8 w-[4.5rem] rounded-lg border border-line bg-surface px-2"
              aria-label="Trim end in seconds"
            />
          </div>
        </Field>
      )}

      {pdfAny && (
        <Field label="Pages" hint="For example 1-3, 7. Empty means all.">
          <input
            value={doc.pages ?? ""}
            onChange={(e) => setOptions("document", { pages: e.target.value.replace(/[^\d,\- ]/g, "") || undefined })}
            placeholder="All pages"
            className="h-8 w-32 rounded-lg border border-line bg-surface px-2 text-[0.8rem]"
            aria-label="Page selection"
          />
        </Field>
      )}
      {pdfRender && (
        <Field label="Image resolution">
          <Segmented
            value={String(doc.dpi ?? 150)}
            onChange={(v) => setOptions("document", { dpi: Number(v) })}
            options={[
              { value: "72", label: "Screen" },
              { value: "150", label: "Standard" },
              { value: "300", label: "Print" },
            ]}
          />
        </Field>
      )}
      {[...targets].includes("pdf") && !kinds.has("image") && (
        <Field label="Paper">
          <Segmented
            value={doc.paper_size ?? "a4"}
            onChange={(v) => setOptions("document", { paper_size: v as "a4" | "letter" })}
            options={[
              { value: "a4", label: "A4" },
              { value: "letter", label: "Letter" },
            ]}
          />
        </Field>
      )}
    </div>
  );
}
