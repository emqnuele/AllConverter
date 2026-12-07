import * as Comlink from "comlink";
import ShareButton from "../ShareButton";
import { ArrowLeft, ArrowLeftRight, Check, Cloud, Download, Lock, LockOpen, Plus, ShieldAlert, Undo2, X } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentType } from "react";
import { pools } from "@/engine";
import { convertOnServer } from "@/engine/server";
import { bytes, download, sizeDelta } from "@/lib/format";
import { pdfTool, type PdfToolId } from "@/seo/pdf";
import { useStore } from "@/state/store";
import EditorPanel from "./editor/EditorPanel";
import PageEditor from "./editor/PageEditor";
import { EditorContext, useEditorState } from "./editor/useEditor";
import PageGrid from "./PageGrid";
import PdfDropZone from "./PdfDropZone";
import { CompressPanel, ExtractImagesPanel, FillPanel, FlattenPanel, ImagesPanel, MetadataPanel, ProtectPanel, RepairPanel, UnlockPanel } from "./panels/DocPanels";
import { CropPanel, NupPanel, ResizePanel } from "./panels/LayoutPanels";
import { ExtractPanel, MergePanel, OrganizePanel, RemovePanel, RotatePanel, SplitPanel } from "./panels/OrganizePanels";
import { ComparePanel, ExcelPanel, OcrPanel, PptxPanel, ScanLauncher, ScanPanel, SummarizePanel, TranslatePanel } from "./panels/ReviewPanels";
import { NumbersPanel, WatermarkPanel } from "./panels/StampPanels";
import SelectionBar from "./SelectionBar";
import { EDITOR_TOOLS, StudioContext, TOOL_ICON, type Outcome, type RunHelpers, type StudioApi } from "./studio";
import ToolPicker, { ConvertPanel, isConversion, type StudioTool } from "./ToolPicker";
import { usePdfSources, type PageItem } from "./usePdfSources";

const spring = { type: "spring", bounce: 0, duration: 0.4 } as const;

// tools that open a page of their own have no panel
const PANELS: Partial<Record<PdfToolId, ComponentType>> = {
  merge: MergePanel,
  split: SplitPanel,
  organize: OrganizePanel,
  rotate: RotatePanel,
  remove: RemovePanel,
  extract: ExtractPanel,
  edit: () => <EditorPanel tool="edit" />,
  sign: () => <EditorPanel tool="sign" />,
  redact: () => <EditorPanel tool="redact" />,
  fill: FillPanel,
  watermark: WatermarkPanel,
  numbers: NumbersPanel,
  crop: CropPanel,
  resize: ResizePanel,
  nup: NupPanel,
  protect: ProtectPanel,
  unlock: UnlockPanel,
  metadata: MetadataPanel,
  compress: CompressPanel,
  repair: RepairPanel,
  flatten: FlattenPanel,
  images: ImagesPanel,
  "extract-images": ExtractImagesPanel,
  pptx: PptxPanel,
  excel: ExcelPanel,
  scan: ScanPanel,
  ocr: OcrPanel,
  compare: ComparePanel,
  summarize: SummarizePanel,
  translate: TranslatePanel,
};

type Shown = Outcome & { name: string };

/** Progress lives outside react state so a running job repaints only its bar, not the whole studio. */
function createMeter() {
  let value = 0;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(v: number) {
      value = v;
      subs.forEach((f) => f());
    },
    subscribe(f: () => void) {
      subs.add(f);
      return () => void subs.delete(f);
    },
  };
}
type Meter = ReturnType<typeof createMeter>;

function BusyBar({ label, meter }: { label: string; meter: Meter }) {
  const pct = useSyncExternalStore(meter.subscribe, meter.get, meter.get);
  return (
    <div className="relative mt-3 h-11 overflow-hidden rounded-xl bg-sunken" role="status">
      <m.div className="absolute inset-y-0 left-0 bg-accent/15" animate={{ width: `${pct * 100}%` }} transition={spring} />
      <p className="tabular relative flex h-full items-center justify-center text-[0.84rem] font-medium text-ink-2">
        {label} {Math.round(pct * 100)}%
      </p>
    </div>
  );
}

const typing = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

export default function PdfStudio({ dragging, inbox, onInboxTaken, initialTool }: { dragging: boolean; inbox: File[]; onInboxTaken(): void; initialTool: PdfToolId | null }) {
  const ws = usePdfSources();
  const editor = useEditorState();
  const allowServer = useStore((s) => s.allowServer);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [tool, setTool] = useState<StudioTool | null>(initialTool);
  const [busy, setBusy] = useState<string | null>(null);
  const meter = useMemo(createMeter, []);
  const [shown, setShown] = useState<Shown | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlockPw, setUnlockPw] = useState<Record<string, string>>({});
  const [scanning, setScanning] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const anchor = useRef<string | null>(null);

  useEffect(() => setTool(initialTool), [initialTool]);

  useEffect(() => {
    if (inbox.length) {
      void ws.add(inbox);
      onInboxTaken();
    }
  }, [inbox, ws.add, onInboxTaken]);

  const { sources, pages } = ws;
  const files = useMemo(() => sources.filter((s) => !s.hidden), [sources]);
  const sourceIndex = useMemo(() => new Map(files.map((s, i) => [s.id, i])), [files]);
  const baseName = files.length === 1 ? files[0]!.name.replace(/\.[^.]+$/, "") : "merged";
  const editing = tool !== null && tool !== "convert" && EDITOR_TOOLS.has(tool);

  // a selection that points at pages no longer there would make tools act on nothing
  useEffect(() => {
    const live = new Set(pages.map((p) => p.key));
    setSelected((sel) => ([...sel].every((k) => live.has(k)) ? sel : new Set([...sel].filter((k) => live.has(k)))));
  }, [pages]);

  const toggle = useCallback(
    (key: string, range: boolean) =>
      setSelected((sel) => {
        const next = new Set(sel);
        const from = anchor.current ? pages.findIndex((p) => p.key === anchor.current) : -1;
        if (range && from !== -1) {
          const to = pages.findIndex((p) => p.key === key);
          for (let i = Math.min(from, to); i <= Math.max(from, to); i++) next.add(pages[i]!.key);
        } else if (next.has(key)) next.delete(key);
        else next.add(key);
        anchor.current = key;
        return next;
      }),
    [pages],
  );

  const assemble: StudioApi["assemble"] = async (opts = {}) => {
    const list: PageItem[] = opts.subset ?? pages;
    const usable = sources.filter((s) => !s.locked && !s.error && s.pages > 0);
    const idx = new Map(usable.map((s, i) => [s.id, i]));
    const remote = opts.remote ?? Comlink.proxy(() => {});
    return pools.pdftools.run((api) =>
      api.assemble(
        usable.map((s) => s.blob),
        list.filter((p) => idx.has(p.src)).map((p) => ({ src: idx.get(p.src)!, page: p.page, rotate: p.rotate })),
        remote,
        { bookmarks: opts.bookmarks ? usable.map((s) => s.name.replace(/\.[^.]+$/, "")) : undefined },
      ),
    );
  };

  const run: StudioApi["run"] = async (label, fn) => {
    setError(null);
    setShown(null);
    setBusy(label);
    meter.set(0);
    const progress = (pct: number) => meter.set(Math.max(meter.get(), Math.min(1, pct)));
    const helpers: RunHelpers = { progress, remote: Comlink.proxy(progress), say: setBusy };
    try {
      const out = await fn(helpers);
      if (out?.kind === "pdf") {
        await ws.replaceAll(out.blob, `${baseName}.pdf`);
        setSelected(new Set());
        setShown({ ...out, name: `${baseName}.pdf` });
      } else if (out?.kind === "file") setShown(out);
    } catch (e) {
      const msg = (e as Error).message || "Something went wrong.";
      setError(/encrypted/i.test(msg) ? "This PDF has restrictions that stop it from being changed. Remove them with Unlock first." : msg);
    } finally {
      setBusy(null);
    }
  };

  const unlock = async (id: string, password: string) => {
    const src = sources.find((s) => s.id === id);
    if (!src) return;
    setError(null);
    if (!allowServer) return setError("Unlocking needs the server, which is turned off in settings.");
    setBusy("Unlocking");
    meter.set(0);
    try {
      const r = await convertOnServer(src.blob, src.name, "pdf", "unlock", { password }, meter.set);
      await ws.replaceSource(id, r.blob);
    } catch (e) {
      setError((e as Error).message.includes("password") ? "That password is not correct." : (e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  // consumers rerender only when something they can read changes, not on every studio render
  const api = useMemo<StudioApi>(
    () => ({
    ws,
    baseName,
    selected,
    setSelected,
    selectedIndexes: () => pages.flatMap((p, i) => (selected.has(p.key) ? [i] : [])),
    allowServer,
    busy: Boolean(busy),
    assemble,
    run,
    fail: setError,
    unlock,
    }),
    // run, assemble and unlock only read what is listed here, so they can be captured with it
    [ws, baseName, selected, allowServer, Boolean(busy)],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || !(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (k === "z") {
        e.preventDefault();
        if (e.shiftKey) ws.redo();
        else ws.undo();
      } else if (k === "y") {
        e.preventDefault();
        ws.redo();
      } else if (k === "a" && !editing && pages.length) {
        e.preventDefault();
        setSelected(new Set(pages.map((p) => p.key)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ws, pages, editing]);

  const pick = (id: StudioTool | null) => {
    setTool(id);
    setError(null);
    // the last result belongs to the tool that made it; the document keeps the change either way
    if (id) setShown(null);
    editor.setDraw(id === "redact" ? "redact" : "none");
    if (id && id !== "convert" && EDITOR_TOOLS.has(id)) {
      const first = selected.size ? api.selectedIndexes()[0]! : 0;
      editor.setPage(first);
    }
  };

  const empty = files.length === 0;
  const usable = pages.length > 0;
  const restricted = files.filter((s) => s.encrypted && !s.locked);
  const Panel = tool && tool !== "convert" ? (PANELS[tool] ?? null) : null;
  const meta = tool === "convert" ? { verb: "Convert", server: false } : tool ? pdfTool(tool) : null;
  const Icon = tool === "convert" ? ArrowLeftRight : tool ? TOOL_ICON[tool] : null;
  // a conversion opened from the convert list goes back to it
  const back = isConversion(tool) ? "convert" : null;
  const wide = "min(76rem, calc(100vw - 2rem))";

  return (
    <StudioContext.Provider value={api}>
      <EditorContext.Provider value={editor}>
        <input ref={fileInput} type="file" multiple accept="application/pdf,image/*" hidden onChange={(e) => (e.target.files && void ws.add([...e.target.files]), (e.target.value = ""))} />
        {empty ? (
          <>
            <PdfDropZone tool={tool === "convert" ? null : tool} dragging={dragging} onPick={() => (tool === "scan" ? setScanning(true) : fileInput.current?.click())} />
            <ScanLauncher open={scanning} onClose={() => setScanning(false)} />
          </>
        ) : (
          <section
            className={`surface overflow-clip rounded-[1.6rem] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
            style={{ width: wide, marginLeft: `calc((100% - ${wide}) / 2)` }}
          >
            <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
              <ul className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                {files.map((s, i) => (
                  <li key={s.id} className="flex max-w-[16rem] items-center gap-1.5 rounded-lg bg-sunken py-1 pr-1 pl-2.5 text-[0.76rem]">
                    {files.length > 1 && <span className="tabular font-semibold text-accent">{i + 1}</span>}
                    <span className="truncate text-ink-2" title={s.name}>
                      {s.name}
                    </span>
                    <span className="tabular shrink-0 text-faint">{s.locked ? "locked" : s.error ? "error" : s.pages ? `${s.pages}p` : "…"}</span>
                    <button type="button" onClick={() => ws.removeSource(s.id)} aria-label={`Remove ${s.name}`} className="press rounded p-0.5 text-faint hover:text-ink">
                      <X className="h-3 w-3" />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => fileInput.current?.click()} className="press flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium text-ink-2 hover:bg-sunken">
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
              <button
                type="button"
                onClick={() => {
                  ws.reset();
                  editor.clear();
                  setShown(null);
                  setError(null);
                  setSelected(new Set());
                }}
                className="press h-8 rounded-lg px-2.5 text-[0.8rem] font-medium text-mute hover:bg-sunken hover:text-ink"
              >
                Clear
              </button>
              {usable && (
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => run("Building PDF", async ({ remote }) => ({ kind: "file", blob: await assemble({ remote }), name: `${baseName}.pdf`, note: `${pages.length} pages` }))}
                  className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" /> {files.length > 1 ? "Merge and save" : "Save PDF"}
                </button>
              )}
            </div>

            {files.filter((s) => s.locked).map((s) => (
              <form key={s.id} onSubmit={(e) => (e.preventDefault(), void unlock(s.id, unlockPw[s.id] ?? ""))} className="flex flex-wrap items-center gap-2 border-b border-line bg-sunken/60 px-4 py-3 text-[0.84rem] sm:px-5">
                <Lock className="h-4 w-4 text-mute" />
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{s.name}</span> is password protected.
                </span>
                <input type="password" autoComplete="off" placeholder="Password" value={unlockPw[s.id] ?? ""} onChange={(e) => setUnlockPw((prev) => ({ ...prev, [s.id]: e.target.value }))} className="h-8 w-40 rounded-lg border border-line bg-surface px-2.5" aria-label={`Password for ${s.name}`} />
                <button type="submit" disabled={Boolean(busy)} className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 font-medium text-canvas disabled:opacity-40">
                  <LockOpen className="h-3.5 w-3.5" /> Unlock
                </button>
              </form>
            ))}
            {restricted.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-line bg-sunken/60 px-4 py-3 text-[0.84rem] sm:px-5">
                <ShieldAlert className="h-4 w-4 text-mute" />
                <span className="min-w-0 flex-1">
                  <span className="font-medium">{restricted[0]!.name}</span>
                  {restricted.length > 1 ? ` and ${restricted.length - 1} more have` : " has"} restrictions that stop tools from changing it.
                </span>
                {allowServer && (
                  <button type="button" disabled={Boolean(busy)} onClick={() => restricted.forEach((s) => void unlock(s.id, ""))} className="press flex h-8 items-center gap-1.5 rounded-lg bg-ink px-3 font-medium text-canvas disabled:opacity-40">
                    <LockOpen className="h-3.5 w-3.5" /> Remove restrictions
                  </button>
                )}
              </div>
            )}

            <div className="grid lg:grid-cols-[minmax(0,1fr)_21rem]">
              <div className="min-w-0 px-3 py-4 sm:px-5">
                {!usable ? (
                  <p className="py-16 text-center text-[0.88rem] text-mute">{files.some((s) => !s.pages && !s.locked && !s.error) ? "Opening…" : "No pages to show."}</p>
                ) : editing ? (
                  <PageEditor />
                ) : (
                  <>
                    <SelectionBar />
                    <PageGrid pages={pages} onChange={ws.setPages} onGesture={ws.checkpoint} selected={selected} onToggle={toggle} thumbnail={ws.thumbnail} sourceIndex={sourceIndex} />
                    <p className="mt-4 px-1 text-[0.74rem] text-faint">Drag to reorder. Click to select, shift-click for a range. Alt and arrow keys move the focused page.</p>
                  </>
                )}
              </div>

              <aside className="border-t border-line bg-canvas/40 px-4 py-4 lg:border-t-0 lg:border-l sm:px-5" aria-label="Tools">
                <div className="lg:sticky lg:top-4">
                  {meta && Icon && (Panel || tool === "convert") ? (
                    <>
                      <button type="button" onClick={() => pick(back)} className="press -ml-1.5 flex items-center gap-1 rounded-md px-1.5 py-1 text-[0.76rem] font-medium text-mute hover:bg-sunken hover:text-ink">
                        <ArrowLeft className="h-3.5 w-3.5" /> {back ? "Convert" : "All tools"}
                      </button>
                      <div className="mt-2 flex items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent">
                          <Icon className="h-[18px] w-[18px]" />
                        </span>
                        <h2 className="text-[1rem] font-semibold tracking-[-0.01em] text-ink">{meta.verb}</h2>
                        {meta.server && (
                          <span className="ml-auto flex items-center gap-1 rounded-md bg-sunken px-1.5 py-0.5 text-[0.7rem] font-medium text-mute" title="Runs on the server; files are deleted right after">
                            <Cloud className="h-3 w-3" /> Server
                          </span>
                        )}
                      </div>
                      <div className="mt-2">
                        {Panel ? <Panel key={tool} /> : <ConvertPanel onPick={pick} />}
                      </div>
                    </>
                  ) : (
                    <ToolPicker onPick={pick} />
                  )}

                  <AnimatePresence initial={false}>
                    {busy && (
                      <m.div key="busy" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={spring} className="overflow-hidden">
                        <BusyBar label={busy} meter={meter} />
                      </m.div>
                    )}
                  </AnimatePresence>

                  {error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-[0.8rem] text-bad" role="alert">{error}</p>}

                  <AnimatePresence initial={false}>
                    {shown && !busy && (
                      <m.div key={shown.note + shown.blob.size} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={spring} className="mt-3 rounded-xl border border-line bg-surface p-3">
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ok text-white">
                            <Check className="h-3 w-3" strokeWidth={3} />
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="text-[0.84rem] font-medium text-ink">{shown.note}</p>
                            <p className="tabular truncate text-[0.74rem] text-mute">
                              {shown.before ? `${bytes(shown.before)} to ` : ""}
                              {bytes(shown.blob.size)}
                              {shown.before && sizeDelta(shown.before, shown.blob.size) && <span className="ml-1.5 font-semibold text-ok">{sizeDelta(shown.before, shown.blob.size)}</span>}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex gap-2">
                          <ShareButton blob={shown.blob} name={shown.name} className="press flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line text-ink-2 hover:border-faint hover:text-ink" />
                          <button type="button" onClick={() => download(shown.blob, shown.name)} className="press flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-ink text-[0.82rem] font-medium text-canvas hover:opacity-90">
                            <Download className="h-3.5 w-3.5" /> Download
                          </button>
                          {shown.kind === "pdf" && (
                            <button
                              type="button"
                              onClick={() => {
                                ws.undo();
                                setShown(null);
                              }}
                              className="press flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-[0.82rem] font-medium text-ink-2 hover:border-faint"
                            >
                              <Undo2 className="h-3.5 w-3.5" /> Undo
                            </button>
                          )}
                        </div>
                        {shown.kind === "pdf" && <p className="mt-2 text-[0.72rem] text-faint">The pages now show the result. Pick another tool to keep going.</p>}
                      </m.div>
                    )}
                  </AnimatePresence>
                </div>
              </aside>
            </div>
          </section>
        )}
      </EditorContext.Provider>
    </StudioContext.Provider>
  );
}
