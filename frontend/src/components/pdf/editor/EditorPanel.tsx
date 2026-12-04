import { CalendarDays, Check, Eraser, Highlighter, ImagePlus, Plus, Search, Signature, Square, SquareDashedMousePointer, Trash2, Type, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { pools } from "@/engine";
import { canvasBlob, closePdf, openPdf, renderPage } from "@/engine/pdf";
import type { EditItem, FontId } from "@/engine/workers/pdfedit";
import Select from "../../ui/Select";
import { imageForPdf, pickImage, type PdfImage } from "../panels/images";
import { Apply, ColorField, Note, NumberField, Row, Stack, inputClass } from "../panels/ui";
import { useStudio } from "../studio";
import { textBox } from "./PageEditor";
import SignatureDialog, { signatureFromUrl, useSavedSignatures } from "./SignatureDialog";
import { useEditor, type DrawMode, type EditorItem, type ItemBody } from "./useEditor";

function Tile({ icon: Icon, label, onClick, active }: { icon: typeof Type; label: string; onClick(): void; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`press flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[0.74rem] font-medium transition-colors ${active ? "border-accent bg-accent-soft text-accent" : "border-line bg-surface text-ink-2 hover:border-faint"}`}
    >
      <Icon className="h-4 w-4" />
      {label}
    </button>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="py-2">
      <p className="pb-2 text-[0.82rem] font-medium text-ink-2">{title}</p>
      {children}
    </div>
  );
}

const dataUrl = (blob: Blob) => new Promise<string>((res) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.readAsDataURL(blob);
});

/** Where a redaction box lands for every match of `query` on one page, as shares of the visible page. */
async function findOnPage(doc: NonNullable<ReturnType<ReturnType<typeof useStudio>["ws"]["docOf"]>>, pageNo: number, rotate: number, query: string) {
  const page = await doc.getPage(pageNo + 1);
  const vp = page.getViewport({ scale: 1, rotation: (page.rotate + rotate) % 360 });
  const content = await page.getTextContent();
  const q = query.toLowerCase();
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  for (const item of content.items) {
    if (!("str" in item) || !item.str) continue;
    const text = item.str.toLowerCase();
    const [a, b, c, d, e, f] = item.transform as number[];
    const run = Math.hypot(a!, b!) || 1;
    const dir = [a! / run, b! / run];
    const up = [-dir[1]!, dir[0]!];
    const height = Math.hypot(c!, d!) || item.height || run;
    for (let at = text.indexOf(q); at !== -1; at = text.indexOf(q, at + q.length)) {
      // characters are assumed evenly wide; good enough for a box that gets padded anyway
      const s0 = (item.width * at) / text.length;
      const s1 = (item.width * (at + q.length)) / text.length;
      const corners = [
        [s0, -0.25],
        [s1, -0.25],
        [s0, 0.95],
        [s1, 0.95],
      ].map(([along, rise]) => vp.convertToViewportPoint(e! + dir[0]! * along! + up[0]! * rise! * height, f! + dir[1]! * along! + up[1]! * rise! * height) as [number, number]);
      const xs = corners.map((p) => p[0]);
      const ys = corners.map((p) => p[1]);
      const pad = 1.5;
      const x = (Math.min(...xs) - pad) / vp.width;
      const y = (Math.min(...ys) - pad) / vp.height;
      boxes.push({ x, y, w: (Math.max(...xs) + pad) / vp.width - x, h: (Math.max(...ys) + pad) / vp.height - y });
    }
  }
  page.cleanup();
  return { boxes, w: vp.width, h: vp.height };
}

function Properties({ it }: { it: EditorItem }) {
  const ed = useEditor();
  const set = (patch: Partial<EditorItem>) => ed.update(it.id, patch);
  return (
    <div className="mt-2 rounded-xl border border-line bg-canvas/50 px-3 py-1">
      {it.kind === "text" && (
        <>
          <Stack label="Text">
            <textarea value={it.text} onChange={(e) => set({ text: e.target.value, ...textBox({ ...it, text: e.target.value }) })} rows={2} className={`${inputClass} h-auto resize-y py-1.5`} aria-label="Text" />
          </Stack>
          <Row label="Font">
            <div className="flex items-center gap-1.5">
              <Select value={it.font} onChange={(e) => set({ font: e.target.value as FontId, ...textBox({ ...it, font: e.target.value as FontId }) })} aria-label="Font" className="w-28">
                <option value="sans">Helvetica</option>
                <option value="serif">Times</option>
                <option value="mono">Courier</option>
              </Select>
              <button
                type="button"
                aria-pressed={it.bold}
                aria-label="Bold"
                onClick={() => set({ bold: !it.bold, ...textBox({ ...it, bold: !it.bold }) })}
                className={`press h-8 w-8 rounded-lg border text-[0.84rem] font-bold ${it.bold ? "border-ink bg-ink text-canvas" : "border-line bg-surface text-ink-2"}`}
              >
                B
              </button>
            </div>
          </Row>
          <Row label="Size">
            <NumberField label="Text size" value={Math.round(it.size * 10) / 10} onChange={(size) => set({ size, ...textBox({ ...it, size }) })} min={4} max={200} suffix="pt" />
          </Row>
          <Stack label="Colour">
            <ColorField label="Text colour" value={it.color} onChange={(color) => set({ color })} />
          </Stack>
        </>
      )}
      {it.kind === "rect" && it.role !== "whiteout" && (
        <Stack label="Colour">
          <ColorField label="Colour" value={(it.role === "box" ? it.stroke : it.fill) ?? "#000000"} onChange={(c) => set(it.role === "box" ? { stroke: c } : { fill: c })} />
        </Stack>
      )}
      {it.kind === "check" && (
        <Stack label="Colour">
          <ColorField label="Colour" value={it.color} onChange={(color) => set({ color })} />
        </Stack>
      )}
      <button type="button" onClick={() => ed.remove(it.id)} className="press my-2 flex items-center gap-1.5 text-[0.8rem] font-medium text-bad hover:underline">
        <Trash2 className="h-3.5 w-3.5" /> Remove
      </button>
    </div>
  );
}

export default function EditorPanel({ tool }: { tool: "edit" | "sign" | "redact" }) {
  const s = useStudio();
  const ed = useEditor();
  const saved = useSavedSignatures();
  const [dialog, setDialog] = useState<null | "signature" | "initials">(null);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const page = s.ws.pages[Math.min(ed.page, s.ws.pages.length - 1)];
  const active = ed.items.find((x) => x.id === ed.active);
  const valid = ed.items.filter((it) => s.ws.pages.some((p) => p.key === it.key && p.rotate === it.rotate));
  const redactions = valid.filter((it) => it.kind === "redact").length;

  /** Drops an item in the middle of the page on screen, sized as a share of the page width. */
  const place = async (body: ItemBody, width: number, aspect: number, edit = false) => {
    if (!page) return;
    const size = await s.ws.pageSize(page.src, page.page, page.rotate);
    if (!size) return;
    ed.setDraw("none");
    const w = Math.min(0.9, width);
    const h = Math.min(0.9, (w * size.w * aspect) / size.h);
    const base = { key: page.key, rotate: page.rotate, pw: size.w, ph: size.h, x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    if (body.kind === "text") {
      const box = textBox({ ...body, pw: size.w, ph: size.h });
      return ed.add({ ...base, ...body, ...box, x: (1 - box.w) / 2, y: (1 - box.h) / 2 }, edit);
    }
    return ed.add({ ...base, ...body }, edit);
  };

  const placeImage = (img: PdfImage, width: number, signature = false) => place({ kind: "image", image: img, signature }, width, img.height / img.width);
  const toggleDraw = (mode: DrawMode) => ed.setDraw(ed.draw === mode ? "none" : mode);

  const findAndMark = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    setSearching(true);
    let found = 0;
    for (const p of s.ws.pages) {
      const doc = s.ws.docOf(p.src);
      if (!doc) continue;
      const r = await findOnPage(doc, p.page, p.rotate, q).catch(() => null);
      for (const b of r?.boxes ?? []) {
        ed.add({ kind: "redact", key: p.key, rotate: p.rotate, pw: r!.w, ph: r!.h, ...b });
        found++;
      }
    }
    ed.setActive(null);
    setSearching(false);
    if (!found) s.fail(`"${q}" was not found. Scanned pages have no text to search; draw boxes over them instead.`);
  };

  const apply = () =>
    s.run(tool === "redact" ? "Redacting" : "Applying changes", async ({ remote, progress }) => {
      const pages = s.ws.pages;
      const index = new Map(pages.map((p, i) => [p.key, i]));
      let doc = await s.assemble();
      const vector: EditItem[] = valid.flatMap((it): EditItem[] => {
        const g = { page: index.get(it.key)!, x: it.x, y: it.y, w: it.w, h: it.h };
        if (it.kind === "text") return it.text.trim() ? [{ ...g, kind: "text", text: it.text, font: it.font, bold: it.bold, size: it.size / it.pw, color: it.color }] : [];
        if (it.kind === "image") return [{ ...g, kind: "image", image: { data: it.image.data, type: it.image.type } }];
        if (it.kind === "rect") return [{ ...g, kind: "rect", fill: it.fill, stroke: it.stroke, opacity: it.opacity }];
        if (it.kind === "check") return [{ ...g, kind: "check", color: it.color }];
        return [];
      });
      if (vector.length) doc = await pools.pdftools.run((api) => api.edit(doc, vector, remote));
      const boxes = new Map<number, EditorItem[]>();
      for (const it of valid) if (it.kind === "redact") boxes.set(index.get(it.key)!, [...(boxes.get(index.get(it.key)!) ?? []), it]);
      if (boxes.size) {
        const pdf = await openPdf(doc);
        const jobs: { index: number; jpg: Blob }[] = [];
        try {
          for (const [i, list] of boxes) {
            const canvas = await renderPage(pdf, i + 1, 200);
            const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
            ctx.fillStyle = "#000";
            for (const b of list) ctx.fillRect(b.x * canvas.width, b.y * canvas.height, b.w * canvas.width, b.h * canvas.height);
            jobs.push({ index: i, jpg: await canvasBlob(canvas, "image/jpeg", 0.9) });
            progress(jobs.length / boxes.size / 2);
          }
        } finally {
          await closePdf(pdf);
        }
        doc = await pools.pdftools.run((api) => api.rasterize(doc, jobs, remote));
      }
      ed.clear();
      return { kind: "pdf", blob: doc, note: tool === "redact" ? `${redactions} area${redactions === 1 ? "" : "s"} redacted` : tool === "sign" ? "Signed" : "Changes applied" };
    });

  const today = new Date().toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
  const text = (t: string, size = 14, edit = true) => place({ kind: "text", text: t, font: "sans", bold: false, size, color: "#111827" }, 0, 0, edit);

  return (
    <>
      {tool === "sign" && (
        <>
          <Group title="Your signature">
            <div className="grid grid-cols-2 gap-2">
              {saved.list.map((sig) => (
                <div key={sig.id} className="group relative">
                  <button
                    type="button"
                    onClick={async () => placeImage(await signatureFromUrl(sig.url), 0.26, true)}
                    className="press flex h-16 w-full items-center justify-center rounded-xl border border-line bg-white p-2 hover:border-accent"
                    aria-label="Place this signature"
                  >
                    <img src={sig.url} alt="" className="max-h-full max-w-full" />
                  </button>
                  <button
                    type="button"
                    onClick={() => saved.forget(sig.id)}
                    aria-label="Forget this signature"
                    className="press absolute -top-1.5 -right-1.5 hidden h-5 w-5 items-center justify-center rounded-full bg-ink text-canvas group-hover:flex group-focus-within:flex"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => setDialog("signature")}
                className="press flex h-16 items-center justify-center gap-1.5 rounded-xl border border-dashed border-line text-[0.8rem] font-medium text-ink-2 hover:border-faint"
              >
                <Plus className="h-4 w-4" /> New signature
              </button>
            </div>
          </Group>
          <Group title="Add">
            <div className="grid grid-cols-3 gap-2">
              <Tile icon={Signature} label="Initials" onClick={() => setDialog("initials")} />
              <Tile icon={CalendarDays} label="Date" onClick={() => void text(today, 12, false)} />
              <Tile icon={Type} label="Text" onClick={() => void text("Name")} />
              <Tile icon={Check} label="Check" onClick={() => void place({ kind: "check", color: "#111827" }, 0.035, 1)} />
              <Tile icon={ImagePlus} label="Stamp" onClick={async () => {
                const f = await pickImage();
                const img = f && (await imageForPdf(f).catch(() => null));
                if (img) void placeImage(img, 0.22);
                else if (f) s.fail("That image could not be read.");
              }} />
              <Tile icon={Eraser} label="White-out" active={ed.draw === "whiteout"} onClick={() => toggleDraw("whiteout")} />
            </div>
          </Group>
        </>
      )}

      {tool === "edit" && (
        <Group title="Add to the page">
          <div className="grid grid-cols-3 gap-2">
            <Tile icon={Type} label="Text" onClick={() => void text("Text")} />
            <Tile icon={ImagePlus} label="Image" onClick={async () => {
              const f = await pickImage();
              const img = f && (await imageForPdf(f).catch(() => null));
              if (img) void placeImage(img, 0.35);
              else if (f) s.fail("That image could not be read.");
            }} />
            <Tile icon={Signature} label="Signature" onClick={() => setDialog("signature")} />
            <Tile icon={Square} label="Box" active={ed.draw === "box"} onClick={() => toggleDraw("box")} />
            <Tile icon={Highlighter} label="Highlight" active={ed.draw === "highlight"} onClick={() => toggleDraw("highlight")} />
            <Tile icon={Eraser} label="White-out" active={ed.draw === "whiteout"} onClick={() => toggleDraw("whiteout")} />
            <Tile icon={Check} label="Check" onClick={() => void place({ kind: "check", color: "#111827" }, 0.035, 1)} />
            <Tile icon={CalendarDays} label="Date" onClick={() => void text(today, 12, false)} />
          </div>
        </Group>
      )}

      {tool === "redact" && (
        <>
          <Group title="Mark what to remove">
            <Tile icon={SquareDashedMousePointer} label={ed.draw === "redact" ? "Drag on the page to cover an area" : "Draw redaction boxes"} active={ed.draw === "redact"} onClick={() => toggleDraw("redact")} />
          </Group>
          <Stack label="Find and redact" hint="Marks every match on every page. Works on text, not on scans.">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void findAndMark();
              }}
              className="flex gap-1.5"
            >
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="A name, email or number" className={inputClass} aria-label="Text to redact" />
              <button type="submit" disabled={searching || query.trim().length < 2} aria-label="Find" className="press flex h-8 w-9 shrink-0 items-center justify-center rounded-lg bg-ink text-canvas disabled:opacity-40">
                <Search className="h-3.5 w-3.5" />
              </button>
            </form>
          </Stack>
          {redactions > 0 && (
            <div className="flex items-center justify-between py-1.5 text-[0.8rem]">
              <span className="text-mute">
                {redactions} area{redactions === 1 ? "" : "s"} marked
              </span>
              <button type="button" onClick={() => ed.setItems((xs) => xs.filter((x) => x.kind !== "redact"))} className="press font-medium text-mute hover:text-ink">
                Clear all
              </button>
            </div>
          )}
          <Note>Redacted pages are flattened into images with the boxes burned in, so the hidden text can't be copied or recovered. Their other text stops being selectable.</Note>
        </>
      )}

      {ed.draw !== "none" && tool !== "redact" && <Note>Drag on the page to draw. Click the tool again to stop.</Note>}
      {active && <Properties it={active} />}
      {!active && valid.length > 0 && tool !== "redact" && <Note>Drag items to move them, pull the corner dot to resize, double-click text to edit it.</Note>}
      {valid.length < ed.items.length && <Note tone="bad">Some items sit on pages that were rotated after you placed them and will be skipped.</Note>}

      <Apply onClick={apply} disabled={!valid.length}>
        {tool === "redact" ? (redactions ? `Redact ${redactions} area${redactions === 1 ? "" : "s"}` : "Redact") : tool === "sign" ? "Sign PDF" : valid.length ? `Apply ${valid.length} change${valid.length === 1 ? "" : "s"}` : "Apply changes"}
      </Apply>

      <SignatureDialog
        open={dialog !== null}
        title={dialog === "initials" ? "Your initials" : "Your signature"}
        initial=""
        onClose={() => setDialog(null)}
        onDone={async (img, remember) => {
          setDialog(null);
          if (remember) saved.save(await dataUrl(img.data));
          void placeImage(img, dialog === "initials" ? 0.1 : 0.26, true);
        }}
      />
    </>
  );
}
