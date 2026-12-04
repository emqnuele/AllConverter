import * as Comlink from "comlink";
import { Download, FileStack, Hash, ImageDown, Lock, LockOpen, Minimize2, Plus, Scissors, Stamp, Upload, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pools } from "@/engine";
import { convertOnServer } from "@/engine/server";
import { bytes, download, sizeDelta } from "@/lib/format";
import { useAutoHeight } from "@/lib/useAutoHeight";
import { useStore } from "@/state/store";
import PageGrid from "./PageGrid";
import { usePdfSources, type PageItem } from "./usePdfSources";

type Tool = "split" | "compress" | "protect" | "watermark" | "number" | "images";

interface Output {
  blob: Blob;
  name: string;
  before?: number;
}

const spring = { type: "spring", bounce: 0, duration: 0.4 } as const;

function ToolButton({ icon: Icon, label, onClick, active, server }: { icon: typeof Lock; label: string; onClick(): void; active?: boolean; server?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      title={server ? `${label} runs on the server` : label}
      className={`press flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-[0.8rem] font-medium ${active ? "bg-ink text-canvas" : "text-ink-2 hover:bg-sunken"}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </button>
  );
}

export default function PdfStudio({ dragging, inbox, onInboxTaken }: { dragging: boolean; inbox: File[]; onInboxTaken(): void }) {
  const { sources, pages, setPages, add, register, removeSource, reset, thumbnail } = usePdfSources();
  const allowServer = useStore((s) => s.allowServer);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tool, setTool] = useState<Tool | null>(null);
  const [busy, setBusy] = useState<{ label: string; pct: number } | null>(null);
  const [output, setOutput] = useState<Output | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ password: "", watermark: "CONFIDENTIAL", every: 1, level: "balanced" as "light" | "balanced" | "strong", numberFormat: "n / total" as "n" | "n / total" | "Page n of total" });
  const [unlockPw, setUnlockPw] = useState<Record<string, string>>({});
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (inbox.length) {
      void add(inbox);
      onInboxTaken();
    }
  }, [inbox, add, onInboxTaken]);

  const sourceIndex = useMemo(() => new Map(sources.map((s, i) => [s.id, i])), [sources]);
  const baseName = sources.length === 1 ? sources[0]!.name.replace(/\.[^.]+$/, "") : "merged";
  const toggle = useCallback((key: string) => setSelected((s) => {
    const n = new Set(s);
    if (n.has(key)) n.delete(key);
    else n.add(key);
    return n;
  }), []);

  const progress = Comlink.proxy((pct: number) => setBusy((b) => (b ? { ...b, pct } : b)));

  const assemble = async (subset?: PageItem[]): Promise<Blob> => {
    const list = subset ?? pages;
    const order = sources.filter((s) => !s.locked && !s.error);
    const idx = new Map(order.map((s, i) => [s.id, i]));
    return pools.pdftools.run((api) =>
      api.assemble(
        order.map((s) => s.blob),
        list.map((p) => ({ src: idx.get(p.src)!, page: p.page, rotate: p.rotate })),
        progress,
      ),
    );
  };

  const run = async (label: string, fn: () => Promise<Output>) => {
    setError(null);
    setOutput(null);
    setBusy({ label, pct: 0 });
    try {
      setOutput(await fn());
    } catch (e) {
      setError((e as Error).message || "Something went wrong.");
    } finally {
      setBusy(null);
    }
  };

  const save = () => run("Building PDF", async () => ({ blob: await assemble(), name: `${baseName}.pdf`, before: sources.reduce((n, s) => n + s.blob.size, 0) }));

  const extract = () =>
    run("Extracting pages", async () => ({ blob: await assemble(pages.filter((p) => selected.has(p.key))), name: `${baseName}-selection.pdf` }));

  const applyTool = async () => {
    if (!tool) return;
    const serverOp = (op: string, label: string, opts: Record<string, unknown>) =>
      run(label, async () => {
        const doc = await assemble();
        const r = await convertOnServer(doc, `${baseName}.pdf`, "pdf", op, opts, (p) => setBusy((b) => (b ? { ...b, pct: p } : b)));
        return { blob: r.blob, name: `${baseName}${op === "compress" ? "-compressed" : op === "protect" ? "-protected" : ""}.pdf`, before: doc.size };
      });
    switch (tool) {
      case "compress":
        return run("Compressing", async () => {
          const doc = await assemble();
          const { compress } = await import("@/engine/compress");
          const level = ({ light: "high", balanced: "balanced", strong: "small" } as const)[form.level];
          const r = await compress({
            file: new File([doc], `${baseName}.pdf`, { type: "application/pdf" }),
            settings: { mode: "level", level, target: 0, imageFormat: "same" },
            allowServer,
            progress: (p) => setBusy((b) => (b ? { ...b, pct: p } : b)),
            signal: new AbortController().signal,
          });
          return { blob: r.blob, name: `${baseName}-compressed.pdf`, before: doc.size };
        });
      case "protect":
        if (!form.password) return setError("Enter a password to protect the PDF.");
        return serverOp("protect", "Encrypting", { new_password: form.password });
      case "watermark":
        return run("Stamping", async () => {
          const doc = await assemble();
          return { blob: await pools.pdftools.run((api) => api.watermark(doc, { text: form.watermark || "DRAFT", opacity: 0.18, size: 56, diagonal: true }, progress)), name: `${baseName}-watermarked.pdf` };
        });
      case "number":
        return run("Numbering pages", async () => {
          const doc = await assemble();
          return { blob: await pools.pdftools.run((api) => api.number(doc, { position: "bottom-center", format: form.numberFormat, start: 1 }, progress)), name: `${baseName}-numbered.pdf` };
        });
      case "split":
        return run("Splitting", async () => {
          const doc = await assemble();
          const groups: number[][] = [];
          for (let i = 0; i < pages.length; i += form.every) groups.push(Array.from({ length: Math.min(form.every, pages.length - i) }, (_, k) => i + k));
          const parts = await pools.pdftools.run((api) => api.split(doc, groups, progress));
          const { zipBlobs } = await import("@/lib/zip");
          const width = String(groups.length).length;
          const zip = await zipBlobs(parts.map((blob, i) => ({ name: `${baseName}-part-${String(i + 1).padStart(width, "0")}.pdf`, blob })));
          return { blob: zip, name: `${baseName}-split.zip` };
        });
      case "images":
        return run("Rendering pages", async () => {
          const doc = await assemble();
          const { convertPdf } = await import("@/engine/pdf");
          const r = await convertPdf(doc, `${baseName}.pdf`, "png", { dpi: 150 }, (p) => setBusy((b) => (b ? { ...b, pct: p } : b)));
          return { blob: r.blob, name: `${baseName}.${r.ext ?? "png"}` };
        });
    }
  };

  const unlock = async (id: string) => {
    const src = sources.find((s) => s.id === id);
    if (!src) return;
    const password = unlockPw[id] ?? "";
    setError(null);
    if (!allowServer) {
      // without the server the password still lets us view and render pages, but not rebuild the file
      return setError("Unlocking needs the server, which is turned off in settings.");
    }
    setBusy({ label: "Unlocking", pct: 0 });
    try {
      const r = await convertOnServer(src.blob, src.name, "pdf", "unlock", { password }, (p) => setBusy((b) => (b ? { ...b, pct: p } : b)));
      await register(id, r.blob);
    } catch (e) {
      setError((e as Error).message.includes("password") ? "That password is not correct." : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const empty = sources.length === 0;
  const [body, bodyHeight] = useAutoHeight<HTMLDivElement>();
  const usable = pages.length > 0;

  return (
    <div className="mx-auto max-w-[56rem]">
      <input ref={fileInput} type="file" multiple accept="application/pdf,image/*" hidden onChange={(e) => (e.target.files && void add([...e.target.files]), (e.target.value = ""))} />
      <section className={`surface overflow-hidden rounded-[1.6rem] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}>
        <m.div initial={false} animate={{ height: bodyHeight }} transition={spring}>
          <div ref={body} className="relative">
            <AnimatePresence mode="popLayout" initial={false}>
              {empty ? (
                <m.button
                  key="empty"
                  type="button"
                  onClick={() => fileInput.current?.click()}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="group flex w-full flex-col items-center px-6 py-16 text-center"
                >
                  <span className={`flex h-20 w-20 items-center justify-center rounded-[22px] transition-colors ${dragging ? "bg-accent text-accent-ink" : "bg-sunken text-ink-2"}`}>
                    <FileStack className="h-7 w-7" strokeWidth={1.75} />
                  </span>
                  <span className="mt-7 text-[1.05rem] font-semibold tracking-[-0.01em]">Drop PDFs or images here</span>
                  <span className="mt-1.5 text-[0.88rem] text-mute">or click to browse</span>
                </m.button>
              ) : (
                <m.div key="studio" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                  <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
                    <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                      {sources.map((s, i) => (
                        <li key={s.id} className="flex max-w-[14rem] items-center gap-1.5 rounded-lg bg-sunken py-1 pr-1 pl-2.5 text-[0.76rem]">
                          {sources.length > 1 && <span className="tabular font-semibold text-accent">{i + 1}</span>}
                          <span className="truncate text-ink-2" title={s.name}>{s.name}</span>
                          <span className="tabular shrink-0 text-faint">{s.locked ? "locked" : s.error ? "error" : `${s.pages}p`}</span>
                          <button type="button" onClick={() => removeSource(s.id)} aria-label={`Remove ${s.name}`} className="press rounded p-0.5 text-faint hover:text-ink">
                            <X className="h-3 w-3" />
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button type="button" onClick={() => fileInput.current?.click()} className="press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken">
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                    <button type="button" onClick={() => { reset(); setOutput(null); setSelected(new Set()); }} className="press h-8 rounded-lg px-2.5 text-[0.8rem] font-medium text-mute hover:bg-sunken hover:text-ink">
                      Clear
                    </button>
                  </div>
    
                  {sources.filter((s) => s.locked).map((s) => (
                    <form key={s.id} onSubmit={(e) => (e.preventDefault(), void unlock(s.id))} className="flex flex-wrap items-center gap-2 border-b border-line bg-sunken/60 px-4 py-3 text-[0.84rem] sm:px-5">
                      <Lock className="h-4 w-4 text-mute" />
                      <span className="min-w-0 flex-1 truncate">
                        <span className="font-medium">{s.name}</span> is password protected.
                      </span>
                      <input type="password" autoComplete="off" placeholder="Password" value={unlockPw[s.id] ?? ""} onChange={(e) => setUnlockPw((prev) => ({ ...prev, [s.id]: e.target.value }))} className="h-8 w-40 rounded-lg border border-line bg-surface px-2.5" aria-label={`Password for ${s.name}`} />
                      <button type="submit" className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 font-medium text-canvas">
                        <LockOpen className="h-3.5 w-3.5" /> Unlock
                      </button>
                    </form>
                  ))}
    
                  <div className="px-3 py-4 sm:px-4">
                    {usable ? (
                      <PageGrid pages={pages} onChange={setPages} selected={selected} onToggle={toggle} thumbnail={thumbnail} sourceIndex={sourceIndex} />
                    ) : (
                      <p className="py-10 text-center text-[0.88rem] text-mute">No pages yet.</p>
                    )}
                  </div>
    
                  {usable && (
                    <div className="space-y-3 border-t border-line bg-canvas/40 px-4 py-4 sm:px-5">
                      <div className="scrollbar-none scroll-fade -mx-1 flex gap-1 overflow-x-auto px-1">
                        <ToolButton icon={Scissors} label="Split" active={tool === "split"} onClick={() => setTool(tool === "split" ? null : "split")} />
                        <ToolButton icon={Minimize2} label="Compress" active={tool === "compress"} onClick={() => setTool(tool === "compress" ? null : "compress")} />
                        <ToolButton icon={Lock} label="Protect" server active={tool === "protect"} onClick={() => setTool(tool === "protect" ? null : "protect")} />
                        <ToolButton icon={Stamp} label="Watermark" active={tool === "watermark"} onClick={() => setTool(tool === "watermark" ? null : "watermark")} />
                        <ToolButton icon={Hash} label="Page numbers" active={tool === "number"} onClick={() => setTool(tool === "number" ? null : "number")} />
                        <ToolButton icon={ImageDown} label="To images" active={tool === "images"} onClick={() => setTool(tool === "images" ? null : "images")} />
                      </div>
    
                      <AnimatePresence initial={false} mode="wait">
                        {tool && (
                          <m.div key={tool} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring} className="overflow-hidden">
                            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-sunken px-3.5 py-3 text-[0.84rem]">
                              {tool === "split" && (
                                <label className="flex items-center gap-2">
                                  Every
                                  <input type="number" min={1} max={pages.length} value={form.every} onChange={(e) => setForm({ ...form, every: Math.max(1, Number(e.target.value) || 1) })} className="tabular h-8 w-16 rounded-lg border border-line bg-surface px-2" />
                                  page{form.every === 1 ? "" : "s"}, into {Math.ceil(pages.length / form.every)} files
                                </label>
                              )}
                              {tool === "compress" && (
                                <span className="flex items-center gap-2">
                                  Strength
                                  {(["light", "balanced", "strong"] as const).map((l) => (
                                    <button key={l} type="button" onClick={() => setForm({ ...form, level: l })} aria-pressed={form.level === l} className={`press rounded-md px-2.5 py-1 capitalize ${form.level === l ? "bg-surface font-medium text-ink shadow-sm" : "text-mute"}`}>
                                      {l}
                                    </button>
                                  ))}
                                </span>
                              )}
                              {tool === "protect" && (
                                <input type="password" autoComplete="new-password" placeholder="New password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="h-8 w-48 rounded-lg border border-line bg-surface px-2.5" aria-label="New password" />
                              )}
                              {tool === "watermark" && (
                                <input value={form.watermark} onChange={(e) => setForm({ ...form, watermark: e.target.value })} maxLength={60} className="h-8 w-56 rounded-lg border border-line bg-surface px-2.5" aria-label="Watermark text" />
                              )}
                              {tool === "number" && (
                                <span className="flex items-center gap-2">
                                  Style
                                  {(["n", "n / total", "Page n of total"] as const).map((f) => (
                                    <button key={f} type="button" onClick={() => setForm({ ...form, numberFormat: f })} aria-pressed={form.numberFormat === f} className={`press rounded-md px-2.5 py-1 ${form.numberFormat === f ? "bg-surface font-medium text-ink shadow-sm" : "text-mute"}`}>
                                      {f.replace("total", String(pages.length)).replace("n", "1")}
                                    </button>
                                  ))}
                                </span>
                              )}
                              {tool === "images" && <span className="text-mute">Every page as a PNG at 150 dpi, in one ZIP.</span>}
                              {tool === "protect" && !allowServer && <span className="text-bad">Needs the server, which is turned off.</span>}
                              <button type="button" onClick={() => void applyTool()} disabled={Boolean(busy) || (tool === "protect" && !allowServer)} className="press ml-auto h-8 rounded-lg bg-ink px-3.5 font-medium text-canvas disabled:opacity-40">
                                Apply
                              </button>
                            </div>
                          </m.div>
                        )}
                      </AnimatePresence>
    
                      {error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-[0.82rem] text-bad">{error}</p>}
    
                      <AnimatePresence initial={false}>
                        {output && !busy && (
                          <m.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3.5 py-2.5">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[0.86rem] font-medium">{output.name}</p>
                              <p className="tabular text-[0.76rem] text-mute">
                                {output.before ? `${bytes(output.before)} to ` : ""}
                                {bytes(output.blob.size)}
                                {output.before && sizeDelta(output.before, output.blob.size) && <span className="ml-2 font-medium text-ok">{sizeDelta(output.before, output.blob.size)}</span>}
                              </p>
                            </div>
                            <button type="button" onClick={() => download(output.blob, output.name)} className="press flex h-9 items-center gap-1.5 rounded-lg bg-ink px-3.5 text-[0.82rem] font-medium text-canvas">
                              <Download className="h-3.5 w-3.5" /> Save
                            </button>
                          </m.div>
                        )}
                      </AnimatePresence>
    
                      <div className="flex gap-2">
                        {busy ? (
                          <div className="relative h-12 flex-1 overflow-hidden rounded-xl bg-sunken" role="status">
                            <m.div className="absolute inset-y-0 left-0 bg-accent/15" animate={{ width: `${busy.pct * 100}%` }} transition={spring} />
                            <p className="tabular relative flex h-full items-center justify-center text-[0.9rem] font-medium text-ink-2">
                              {busy.label} {Math.round(busy.pct * 100)}%
                            </p>
                          </div>
                        ) : (
                          <>
                            <button type="button" onClick={save} className="press h-12 flex-1 rounded-xl bg-accent text-[0.95rem] font-semibold text-accent-ink hover:opacity-90">
                              {sources.length > 1 ? `Merge into one PDF` : "Save PDF"}
                            </button>
                            {selected.size > 0 && (
                              <button type="button" onClick={extract} className="press h-12 rounded-xl border border-line bg-surface px-4 text-[0.88rem] font-medium text-ink-2 hover:border-faint">
                                Extract {selected.size} page{selected.size === 1 ? "" : "s"}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                      <p className="px-1 text-[0.74rem] text-faint">Drag pages to reorder. Click to select. Alt and arrow keys move the focused page.</p>
                    </div>
                  )}
                </m.div>
              )}
            </AnimatePresence>
          </div>
        </m.div>
      </section>
      {empty && (
        <p className="mt-6 flex items-center justify-center gap-1.5 text-[0.78rem] text-faint">
          <Upload className="h-3.5 w-3.5" /> Compress and password tools use the server; everything else stays on your device.
        </p>
      )}
    </div>
  );
}
