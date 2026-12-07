import * as Comlink from "comlink";
import { FileArchive, FileIcon, Folder, KeyRound, Plus, Share2, X } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { pools } from "@/engine";
import { categoryOf, extOf, stemOf } from "@/engine/formats";
import type { ArchiveEntry, ArchiveTarget } from "@/engine/workers/archive.worker";
import { bytes, download } from "@/lib/format";
import { canShare, shareFile } from "@/lib/share";
import StudioDropZone from "../StudioDropZone";
import Segmented from "../ui/Segmented";
import { useUtilityFiles } from "./useUtilityFiles";

const btn = "press flex h-9 items-center justify-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[0.82rem] font-medium text-ink-2 hover:border-faint hover:text-ink disabled:pointer-events-none disabled:opacity-40";
const primary = "press flex h-11 items-center justify-center gap-1.5 rounded-xl bg-accent px-4 text-[0.9rem] font-semibold text-accent-ink hover:opacity-90 disabled:opacity-50";

type View =
  | { mode: "empty" }
  | { mode: "open"; file: File; entries: ArchiveEntry[]; password: string | null; selected: Set<string> }
  | { mode: "locked"; file: File; wrong: boolean }
  | { mode: "pack"; files: { path: string; file: File }[] };

const isArchive = (name: string) => categoryOf(extOf(name)) === "archive";

export default function ArchiveStudio({ dragging }: { dragging: boolean }) {
  const [view, setView] = useState<View>({ mode: "empty" });
  const [busy, setBusy] = useState<{ progress: number; stage: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [target, setTarget] = useState<ArchiveTarget>("zip");
  const [made, setMade] = useState<{ blob: Blob; name: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const list = useCallback(async (file: File, pw: string | null) => {
    setBusy({ progress: 0, stage: "reading" });
    setError(null);
    try {
      const r = await pools.archive.run((api) => api.list(file, pw));
      const files = r.entries.filter((e) => !e.dir);
      // an encrypted archive often lists its names freely and only refuses the contents, so it is asked for up front
      if (r.encrypted && !pw) return setView({ mode: "locked", file, wrong: false });
      if (!files.length) return setError("This archive holds no files.");
      setView({ mode: "open", file, entries: files, password: pw, selected: new Set() });
    } catch (e) {
      const msg = (e as Error).message || "";
      if (/password/i.test(msg)) setView({ mode: "locked", file, wrong: !!pw });
      else setError(msg || "This archive couldn't be opened.");
    } finally {
      setBusy(null);
    }
  }, []);

  const take = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      setMade(null);
      setError(null);
      // one archive opens it; anything else is packed into a new one
      if (files.length === 1 && isArchive(files[0]!.name) && view.mode !== "pack") {
        setPassword("");
        void list(files[0]!, null);
        return;
      }
      setView((v) => {
        const before = v.mode === "pack" ? v.files : [];
        const fresh = files.map((file) => ({ path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name, file }));
        const seen = new Set(before.map((f) => f.path));
        return { mode: "pack", files: [...before, ...fresh.filter((f) => !seen.has(f.path))] };
      });
    },
    [list, view.mode],
  );
  useUtilityFiles(take);

  const extract = async (paths: string[] | null, asZip: boolean) => {
    if (view.mode !== "open") return;
    setBusy({ progress: 0, stage: "extracting" });
    setError(null);
    try {
      const out = await pools.archive.run((api) => api.extract(view.file, view.password, paths, Comlink.proxy((progress: number, stage: string) => setBusy({ progress, stage }))));
      if (out.length === 1 && !asZip) {
        download(out[0]!.blob, out[0]!.path.split("/").pop()!);
        return;
      }
      setBusy({ progress: 0.95, stage: "packing" });
      const { zipBlobs } = await import("@/lib/zip");
      const zip = await zipBlobs(out.map((f) => ({ name: f.path, blob: f.blob })));
      download(zip, `${stemOf(view.file.name)}.zip`);
    } catch (e) {
      const msg = (e as Error).message || "";
      if (/password/i.test(msg)) setView({ mode: "locked", file: view.file, wrong: !!view.password });
      else setError(msg || "The files couldn't be extracted.");
    } finally {
      setBusy(null);
    }
  };

  const pack = async () => {
    if (view.mode !== "pack" || !view.files.length) return;
    setBusy({ progress: 0, stage: "packing" });
    setError(null);
    try {
      const blob = await pools.archive.run((api) =>
        api.create(
          view.files.map((f) => ({ path: f.path, data: f.file })),
          target,
          Comlink.proxy((progress: number, stage: string) => setBusy({ progress, stage })),
        ),
      );
      const first = view.files[0]!.path.split("/")[0]!;
      const base = view.files.length === 1 ? stemOf(first) : view.files.every((f) => f.path.startsWith(first + "/")) ? first : "archive";
      const name = `${base}.${target === "tgz" ? "tar.gz" : target}`;
      setMade({ blob, name });
      download(blob, name);
    } catch (e) {
      setError((e as Error).message || "The archive couldn't be made.");
    } finally {
      setBusy(null);
    }
  };

  const tree = useMemo(() => {
    if (view.mode !== "open") return [];
    return view.entries.slice().sort((a, b) => a.path.localeCompare(b.path));
  }, [view]);

  const close = () => {
    setView({ mode: "empty" });
    setError(null);
    setMade(null);
  };

  const input = (
    <input
      ref={picker}
      type="file"
      multiple
      className="hidden"
      onChange={(e) => {
        const files = [...(e.target.files ?? [])].filter((f) => !f.name.startsWith("."));
        e.target.value = "";
        take(files);
      }}
    />
  );

  if (view.mode === "empty") {
    return (
      <>
        {input}
        <StudioDropZone icon={FileArchive} title="Drop an archive to open, or files to pack" dragging={dragging} onPick={() => picker.current?.click()}>
          {busy && <p className="mt-4 text-center text-[0.86rem] text-mute" role="status">Reading the archive…</p>}
          {error && <p className="mt-4 text-center text-[0.86rem] text-bad" role="alert">{error}</p>}
        </StudioDropZone>
      </>
    );
  }

  const header = (title: string, sub: string) => (
    <div className="flex items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-sunken text-ink-2">
        <FileArchive className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.92rem] font-semibold text-ink">{title}</p>
        <p className="tabular text-[0.78rem] text-mute" data-testid="archive-summary">{sub}</p>
      </div>
      <button type="button" className={btn} onClick={close} aria-label="Close">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );

  const status = (
    <>
      {busy && (
        <div className="relative mx-4 my-3 h-9 overflow-hidden rounded-lg bg-sunken sm:mx-5" role="status">
          <div className="absolute inset-y-0 left-0 bg-accent/20 transition-[width] duration-300" style={{ width: `${Math.round(busy.progress * 100)}%` }} />
          <p className="tabular relative flex h-full items-center px-3 text-[0.8rem] text-ink-2">
            {Math.round(busy.progress * 100)}% {busy.stage}
          </p>
        </div>
      )}
      {error && <p className="px-4 py-2.5 text-[0.86rem] text-bad sm:px-5" role="alert">{error}</p>}
    </>
  );

  if (view.mode === "locked") {
    return (
      <div className="surface mx-auto max-w-[40rem] overflow-hidden rounded-[1.6rem]">
        {input}
        {header(view.file.name, bytes(view.file.size))}
        <form
          className="space-y-3 p-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (password) void list(view.file, password);
          }}
        >
          <p className="flex items-center gap-2 text-[0.92rem] text-ink">
            <KeyRound className="h-4 w-4 text-mute" />
            {view.wrong ? "That password didn't open it. Try again." : "This archive is protected with a password."}
          </p>
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            aria-label="Archive password"
            className="h-11 w-full rounded-xl border border-line bg-surface px-3 text-[0.95rem]"
            data-testid="archive-password"
          />
          <button type="submit" className={`${primary} w-full`} disabled={!password || !!busy}>
            Open
          </button>
          <p className="text-[0.76rem] text-faint">The password is used on this device only, to decrypt the files.</p>
        </form>
        {status}
      </div>
    );
  }

  if (view.mode === "open") {
    const total = view.entries.reduce((n, e) => n + e.size, 0);
    const sel = view.selected;
    const toggle = (p: string) => {
      const next = new Set(sel);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      setView({ ...view, selected: next });
    };
    return (
      <div className="surface mx-auto max-w-[52rem] overflow-hidden rounded-[1.6rem]" data-testid="archive-open">
        {input}
        {header(view.file.name, `${view.entries.length} file${view.entries.length === 1 ? "" : "s"}, ${bytes(total)} unpacked`)}
        <ul className="max-h-[min(56vh,34rem)] divide-y divide-line overflow-y-auto" aria-label="Files in the archive">
          {tree.map((e) => {
            const parts = e.path.split("/");
            const name = parts.pop()!;
            return (
              <li key={e.path}>
                <label className="flex cursor-pointer items-center gap-3 px-4 py-2 hover:bg-sunken/60 sm:px-5">
                  <input type="checkbox" checked={sel.has(e.path)} onChange={() => toggle(e.path)} className="h-4 w-4 accent-[var(--color-accent)]" aria-label={`Select ${e.path}`} />
                  <FileIcon className="h-4 w-4 shrink-0 text-faint" />
                  <span className="min-w-0 flex-1 truncate text-[0.86rem] text-ink" title={e.path}>
                    {parts.length > 0 && (
                      <span className="text-faint">
                        <Folder className="mr-1 -mt-0.5 inline h-3 w-3" />
                        {parts.join("/")}/
                      </span>
                    )}
                    {name}
                  </span>
                  <span className="tabular shrink-0 text-[0.76rem] text-mute">{bytes(e.size)}</span>
                  <button
                    type="button"
                    className="press rounded-md px-2 py-1 text-[0.76rem] font-medium text-accent hover:bg-accent-soft"
                    onClick={(ev) => {
                      ev.preventDefault();
                      void extract([e.path], false);
                    }}
                    disabled={!!busy}
                  >
                    Save
                  </button>
                </label>
              </li>
            );
          })}
        </ul>
        {status}
        <div className="grid gap-2 border-t border-line bg-canvas/40 p-4 sm:grid-cols-2 sm:p-5">
          <button type="button" className={btn + " h-11!"} disabled={!sel.size || !!busy} onClick={() => void extract([...sel], sel.size > 1)} data-testid="archive-save-selected">
            Save {sel.size || ""} selected
          </button>
          <button type="button" className={primary} disabled={!!busy} onClick={() => void extract(null, true)} data-testid="archive-save-all">
            Save everything as ZIP
          </button>
        </div>
      </div>
    );
  }

  const total = view.files.reduce((n, f) => n + f.file.size, 0);
  const sharable = made ? canShare(made.blob, made.name) : false;
  return (
    <div className="surface mx-auto max-w-[46rem] overflow-hidden rounded-[1.6rem]" data-testid="archive-pack">
      {input}
      {header("New archive", `${view.files.length} file${view.files.length === 1 ? "" : "s"}, ${bytes(total)}`)}
      <ul className="max-h-[min(46vh,28rem)] divide-y divide-line overflow-y-auto">
        {view.files.map((f) => (
          <li key={f.path} className="flex items-center gap-3 px-4 py-2 sm:px-5">
            <FileIcon className="h-4 w-4 shrink-0 text-faint" />
            <span className="min-w-0 flex-1 truncate text-[0.86rem] text-ink">{f.path}</span>
            <span className="tabular text-[0.76rem] text-mute">{bytes(f.file.size)}</span>
            <button
              type="button"
              className="press flex h-7 w-7 items-center justify-center rounded-md text-faint hover:bg-sunken hover:text-ink"
              onClick={() => setView({ mode: "pack", files: view.files.filter((x) => x !== f) })}
              aria-label={`Remove ${f.path}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      {status}
      <div className="space-y-3 border-t border-line bg-canvas/40 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3">
          <Segmented
            value={target}
            onChange={(v) => setTarget(v as ArchiveTarget)}
            options={[
              { value: "zip", label: "ZIP" },
              { value: "tgz", label: "TAR.GZ" },
              { value: "tar", label: "TAR" },
            ]}
          />
          <button type="button" className={btn} onClick={() => picker.current?.click()}>
            <Plus className="h-3.5 w-3.5" />
            Add files
          </button>
        </div>
        <div className={`grid gap-2 ${sharable ? "grid-cols-[1fr_auto]" : ""}`}>
          <button type="button" className={primary} disabled={!view.files.length || !!busy} onClick={() => void pack()} data-testid="archive-pack-button">
            Pack {view.files.length} file{view.files.length === 1 ? "" : "s"} as {target === "tgz" ? "TAR.GZ" : target.toUpperCase()}
          </button>
          {sharable && made && (
            <button type="button" className={btn + " h-11!"} onClick={() => void shareFile(made.blob, made.name, () => download(made.blob, made.name))} aria-label="Share the archive">
              <Share2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
