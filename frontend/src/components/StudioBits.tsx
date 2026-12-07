import { Sparkles, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";

const chip = "press inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[0.8rem] font-medium transition-colors";

/** The tools people open an editor for most, offered before there is a file, and a made-up file to try it with. */
export function QuickStart<T extends string>({
  items,
  active,
  onPick,
  sample,
  onSample,
  making = false,
}: {
  items: { id: T; label: string; hint: string; icon: LucideIcon }[];
  active: T;
  onPick(id: T): void;
  sample: string;
  onSample(): void;
  making?: boolean;
}) {
  return (
    <>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-1.5" aria-label="Start with a tool">
        <span className="mr-1 text-[0.78rem] text-faint">Start with</span>
        {items.map((r) => (
          <button key={r.id} type="button" onClick={() => onPick(r.id)} title={r.hint} className={`${chip} ${active === r.id ? "border-accent bg-accent-soft text-accent" : "border-line text-ink-2 hover:bg-sunken hover:text-ink"}`}>
            <r.icon className="h-3.5 w-3.5" /> {r.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex justify-center">
        <button type="button" onClick={onSample} disabled={making} aria-busy={making} className="press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[0.8rem] font-medium text-accent hover:bg-accent-soft disabled:opacity-60">
          <Sparkles className={`h-3.5 w-3.5 ${making ? "animate-spin" : ""}`} /> {making ? "Making the sample…" : sample}
        </button>
      </div>
    </>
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
      title={dirty ? "Close the file; your edits are thrown away" : "Close the file"}
      className={`${className} ${asking ? "bg-bad-soft text-bad! hover:bg-bad-soft" : "text-mute"}`}
    >
      {asking ? "Discard edits?" : "Close"}
    </button>
  );
}

/** The small mark on a rail button whose tool holds a change. */
export function EditedDot({ on }: { on: boolean }) {
  if (!on) return null;
  return <span aria-hidden className="absolute top-1.5 right-2.5 h-1.5 w-1.5 rounded-full bg-accent ring-2 ring-surface" />;
}
