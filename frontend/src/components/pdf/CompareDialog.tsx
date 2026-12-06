import { ChevronLeft, ChevronRight, Download, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { diffParagraphs, type DiffResult } from "@/engine/diff";
import { closePdf, openPdf, pdfParagraphs, renderPage } from "@/engine/pdf";
import { download } from "@/lib/format";
import Segmented from "../ui/Segmented";

interface Side {
  name: string;
  blob: Blob;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** A self-contained page with the redline, to keep or send. */
function report(a: Side, b: Side, d: DiffResult): string {
  const body = d.pieces.map((p) => (p.op === "same" ? esc(p.text) : `<${p.op === "add" ? "ins" : "del"}>${esc(p.text)}</${p.op === "add" ? "ins" : "del"}>`)).join("");
  return `<!doctype html><meta charset="utf-8"><title>Comparison of ${esc(a.name)} and ${esc(b.name)}</title>
<style>body{font:15px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#1f2937}pre{white-space:pre-wrap;font:inherit}ins{background:#dcfce7;color:#166534;text-decoration:none}del{background:#fee2e2;color:#991b1b}h1{font-size:1.2rem}p.m{color:#6b7280}</style>
<h1>${esc(a.name)} → ${esc(b.name)}</h1><p class="m">${d.added} words added, ${d.removed} removed. Made with AllConverter, in the browser.</p><pre>${body}</pre>`;
}

function TextDiff({ diff }: { diff: DiffResult }) {
  const changes = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(-1);
  const marks = useMemo(() => diff.pieces.filter((p) => p.op !== "same").length, [diff]);
  const jump = (dir: 1 | -1) => {
    const els = changes.current?.querySelectorAll<HTMLElement>("ins,del");
    if (!els?.length) return;
    const next = (at + dir + els.length) % els.length;
    setAt(next);
    els[next]!.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 pb-2 text-[0.8rem]">
        <span className="rounded-md bg-ok/12 px-1.5 py-0.5 font-medium text-ok">+{diff.added} words</span>
        <span className="rounded-md bg-bad-soft px-1.5 py-0.5 font-medium text-bad">−{diff.removed} words</span>
        {marks > 0 && (
          <span className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => jump(-1)} aria-label="Previous change" className="press rounded-md p-1 text-mute hover:bg-sunken hover:text-ink">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="tabular text-faint">{at < 0 ? marks : `${at + 1} / ${marks}`} changes</span>
            <button type="button" onClick={() => jump(1)} aria-label="Next change" className="press rounded-md p-1 text-mute hover:bg-sunken hover:text-ink">
              <ChevronRight className="h-4 w-4" />
            </button>
          </span>
        )}
      </div>
      <div ref={changes} className="diff min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-surface p-4 text-[0.88rem] leading-relaxed whitespace-pre-wrap text-ink-2">
        {!marks && <p className="mb-3 rounded-lg bg-sunken px-3 py-2 text-[0.82rem] text-mute">The text of both versions is the same. Switch to Pages to look for changes in pictures and layout.</p>}
        {diff.pieces.map((p, i) => (p.op === "same" ? <span key={i}>{p.text}</span> : p.op === "add" ? <ins key={i}>{p.text}</ins> : <del key={i}>{p.text}</del>))}
      </div>
    </div>
  );
}

/** Both versions drawn on top of each other: ink only in the old one shows red, only in the new one blue. */
function PageDiff({ a, b }: { a: Side; b: Side }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState(1);
  const [count, setCount] = useState(0);
  const [changed, setChanged] = useState<number | null>(null);
  const docs = useRef<{ a: Awaited<ReturnType<typeof openPdf>>; b: Awaited<ReturnType<typeof openPdf>> } | null>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([openPdf(a.blob), openPdf(b.blob)]).then(([da, db]) => {
      if (!live) return void (closePdf(da), closePdf(db));
      docs.current = { a: da, b: db };
      setCount(Math.max(da.numPages, db.numPages));
    });
    return () => {
      live = false;
      if (docs.current) void closePdf(docs.current.a), void closePdf(docs.current.b);
      docs.current = null;
    };
  }, [a, b]);

  useEffect(() => {
    const d = docs.current;
    if (!d || !count) return;
    let live = true;
    void (async () => {
      const side = 1100;
      const ca = page <= d.a.numPages ? await renderPage(d.a, page, 110, side) : null;
      const cb = page <= d.b.numPages ? await renderPage(d.b, page, 110, side) : null;
      if (!live) return;
      const w = Math.max(ca?.width ?? 0, cb?.width ?? 0);
      const h = Math.max(ca?.height ?? 0, cb?.height ?? 0);
      const read = (c: typeof ca) => {
        const t = new OffscreenCanvas(w, h);
        const x = t.getContext("2d")!;
        x.fillStyle = "#fff";
        x.fillRect(0, 0, w, h);
        if (c) x.drawImage(c, 0, 0, w, h);
        return x.getImageData(0, 0, w, h).data;
      };
      const pa = read(ca);
      const pb = read(cb);
      const out = ref.current!;
      out.width = w;
      out.height = h;
      const ctx = out.getContext("2d")!;
      const img = ctx.createImageData(w, h);
      const o = img.data;
      let diff = 0;
      for (let i = 0; i < o.length; i += 4) {
        const la = (pa[i]! * 0.3 + pa[i + 1]! * 0.59 + pa[i + 2]! * 0.11) / 255;
        const lb = (pb[i]! * 0.3 + pb[i + 1]! * 0.59 + pb[i + 2]! * 0.11) / 255;
        const delta = lb - la;
        if (Math.abs(delta) > 0.18) {
          diff++;
          // darker in the old one means something was removed, darker in the new one means added
          if (delta > 0) (o[i] = 220), (o[i + 1] = 38), (o[i + 2] = 38);
          else (o[i] = 37), (o[i + 1] = 99), (o[i + 2] = 235);
        } else {
          // unchanged ink is shown faded, so the changes stand out
          const v = 255 - (255 - Math.min(pa[i]!, pb[i]!)) * 0.28;
          o[i] = o[i + 1] = o[i + 2] = v;
        }
        o[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      setChanged(diff / (w * h));
    })();
    return () => void (live = false);
  }, [page, count]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 pb-2 text-[0.8rem]">
        <span className="flex items-center gap-1.5 text-mute">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#dc2626]" /> Only in {a.name}
        </span>
        <span className="flex items-center gap-1.5 text-mute">
          <span className="h-2.5 w-2.5 rounded-sm bg-[#2563eb]" /> Only in {b.name}
        </span>
        <span className="ml-auto flex items-center gap-1">
          {changed !== null && <span className="mr-2 text-faint">{changed < 0.0005 ? "No visible change" : `${(changed * 100).toFixed(1)}% of the page changed`}</span>}
          <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page" className="press rounded-md p-1 text-mute hover:bg-sunken hover:text-ink disabled:opacity-30">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="tabular text-faint">
            {page} / {count || "…"}
          </span>
          <button type="button" disabled={page >= count} onClick={() => setPage(page + 1)} aria-label="Next page" className="press rounded-md p-1 text-mute hover:bg-sunken hover:text-ink disabled:opacity-30">
            <ChevronRight className="h-4 w-4" />
          </button>
        </span>
      </div>
      <div className="flex min-h-0 flex-1 items-start justify-center overflow-auto rounded-xl border border-line bg-sunken/60 p-3">
        <canvas ref={ref} className="max-w-full rounded-md bg-white shadow-[0_8px_24px_-8px_rgb(0_0_0/0.3)]" />
      </div>
    </div>
  );
}

export default function CompareDialog({ a, b, onClose }: { a: Side; b: Side; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<"text" | "pages">("text");
  const [diff, setDiff] = useState<DiffResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    let live = true;
    void Promise.all([pdfParagraphs(a.blob), pdfParagraphs(b.blob)])
      .then(([pa, pb]) => {
        if (!live) return;
        const flat = (x: string[][]) => x.flat().filter((s) => s.trim());
        const ta = flat(pa);
        const tb = flat(pb);
        if (!ta.length && !tb.length) setView("pages");
        setDiff(diffParagraphs(ta, tb));
      })
      .catch((e: Error) => live && setError(e.message));
    return () => void (live = false);
  }, [a, b]);

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Compare PDFs" className="sheet h-[min(48rem,calc(100dvh-1.5rem))] w-[min(64rem,calc(100vw-1.5rem))] rounded-2xl">
      <div className="popover flex h-full flex-col overflow-hidden rounded-2xl">
        <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <h2 className="min-w-0 truncate text-[0.95rem] font-semibold text-ink">
            <span className="text-bad">{a.name}</span> <span className="text-faint">→</span> <span className="text-accent">{b.name}</span>
          </h2>
          <span className="ml-auto flex items-center gap-2">
            <Segmented value={view} onChange={(v) => setView(v as "text" | "pages")} options={[{ value: "text", label: "Text" }, { value: "pages", label: "Pages" }]} />
            {diff && (
              <button type="button" onClick={() => download(new Blob([report(a, b, diff)], { type: "text/html" }), "comparison.html")} className="press flex h-8 items-center gap-1.5 rounded-lg border border-line px-2.5 text-[0.78rem] font-medium text-ink-2 hover:border-faint">
                <Download className="h-3.5 w-3.5" /> Report
              </button>
            )}
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="press rounded-lg p-1.5 text-mute hover:bg-sunken hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </span>
        </header>
        <div className="min-h-0 flex-1 p-4">
          {error ? <p className="text-[0.86rem] text-bad">{error}</p> : view === "pages" ? <PageDiff a={a} b={b} /> : diff ? <TextDiff diff={diff} /> : <p className="py-16 text-center text-[0.86rem] text-mute">Reading both versions…</p>}
        </div>
      </div>
    </dialog>
  );
}
