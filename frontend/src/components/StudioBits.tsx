import { Cloud, CloudAlert, CloudCheck, CloudUpload, Minus, Plus, X, type LucideIcon } from "lucide-react";
import { onSaveStatus, saveNow, saveStatus, type ProjectKind, type SaveStatus } from "@/engine/projects";
import type { StageZoom } from "./useStageZoom";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const chip = "press inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[0.8rem] font-medium transition-colors";

/** The tools people open an editor for most, offered before there is a file. */
export function QuickStart<T extends string>({
  items,
  active,
  onPick,
}: {
  items: { id: T; label: string; hint: string; icon: LucideIcon }[];
  active: T;
  onPick(id: T): void;
}) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5" aria-label="Start with a tool">
      <span className="mr-1 text-[0.78rem] text-faint">Start with</span>
      {items.map((r) => (
        <button key={r.id} type="button" onClick={() => onPick(r.id)} title={r.hint} className={`${chip} ${active === r.id ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:bg-sunken hover:text-ink"}`}>
          <r.icon className="h-3.5 w-3.5" /> {r.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Closes the editor; with edits in it, the first click only asks, so a slip does not throw the work away.
 * The question goes away on its own after a few seconds.
 */
export function CloseButton({ dirty, onClose, className }: { dirty: boolean; onClose(): void; className: string }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return;
    const t = setTimeout(() => setAsking(false), 3500);
    return () => clearTimeout(t);
  }, [asking]);
  return (
    <button
      type="button"
      onClick={() => (dirty && !asking ? setAsking(true) : (setAsking(false), onClose()))}
      aria-label={asking ? "Discard edits?" : "Close"}
      title={dirty ? "Close and start again; your edits are thrown away" : "Close and start again"}
      className={`${className} px-2.5 ${asking ? "bg-bad-soft text-bad! hover:bg-bad-soft" : "text-mute"}`}
    >
      {!asking && <X className="h-4 w-4" />}
      <span className={asking ? "" : "max-sm:hidden"}>{asking ? "Discard edits?" : "Close"}</span>
    </button>
  );
}

/** The small mark on a rail button whose tool holds a change. */
export function EditedDot({ on }: { on: boolean }) {
  if (!on) return null;
  return <span aria-hidden className="absolute top-1.5 right-2.5 h-1.5 w-1.5 rounded-full bg-accent ring-2 ring-surface" />;
}

/** Zoom out, the size shown (fit or real pixels on a click), zoom in: the same three buttons in every editor. */
export function ZoomControls({ zoom, className, compact = false }: { zoom: StageZoom; className: string; compact?: boolean }) {
  return (
    <>
      <button type="button" onClick={() => zoom.zoomTo(zoom.zoom / 1.25)} aria-label="Zoom out" title="Zoom out (Ctrl −)" className={`${className} w-8 max-sm:hidden`}>
        <Minus className="h-4 w-4" />
      </button>
      <button
        type="button"
        onClick={zoom.toggle}
        title={zoom.zoomed || Math.abs(zoom.zoom - 1) > 0.01 ? "Fit to screen (Ctrl 0)" : "Show at 100%"}
        className={`${className} tabular ${compact ? "w-12" : "w-14"}`}
      >
        {Math.round(zoom.pct * 100)}%
      </button>
      <button type="button" onClick={() => zoom.zoomTo(zoom.zoom * 1.25)} aria-label="Zoom in" title="Zoom in (Ctrl +)" className={`${className} w-8 max-sm:hidden`}>
        <Plus className="h-4 w-4" />
      </button>
    </>
  );
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

/** where the work stands, and a save on demand on top of the autosave, for when one wants to be sure */
export function SaveButton({ kind, className }: { kind: ProjectKind; className: string }) {
  const status = useSyncExternalStore(onSaveStatus, () => saveStatus(kind), () => "saved" as SaveStatus);
  const [flash, setFlash] = useState(false);
  const shortcut = isMac ? "⌘S" : "Ctrl+S";

  const save = () =>
    void saveNow(kind).then((ok) => {
      if (!ok) return;
      setFlash(true);
      window.setTimeout(() => setFlash(false), 1400);
    });
  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "s") return;
      // the browser's own "save page" would download the html, which is never what is meant here
      e.preventDefault();
      if (!e.repeat) saveRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const busy = status === "pending" || status === "saving";
  const label = status === "failed" ? "Not saved" : busy ? "Saving…" : "Saved";
  const Icon = status === "failed" ? CloudAlert : busy ? CloudUpload : flash ? CloudCheck : Cloud;
  return (
    <button
      type="button"
      onClick={save}
      aria-label={status === "failed" ? `Not saved, try again (${shortcut})` : `${label} in this browser, save now (${shortcut})`}
      title={status === "failed" ? `The work could not be saved in this browser. Try again (${shortcut})` : `Your work is kept in this browser and saved as you go. Save now (${shortcut})`}
      className={`${className} px-2.5 ${status === "failed" ? "text-bad!" : flash ? "text-accent!" : ""}`}
    >
      <Icon className={`h-4 w-4 ${busy ? "motion-safe:animate-pulse" : ""}`} />
      <span className="max-sm:hidden" aria-live="polite">
        {label}
      </span>
    </button>
  );
}
