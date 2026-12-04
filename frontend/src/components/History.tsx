import { Clock, Cloud } from "lucide-react";
import { ago } from "@/lib/format";
import { useStore } from "@/state/store";

export default function History() {
  const history = useStore((s) => s.history);
  const clearHistory = useStore((s) => s.clearHistory);
  if (!history.length) return null;
  return (
    <section className="mt-6" aria-label="Recent conversions">
      <div className="mb-2 flex items-center justify-between px-1 text-[0.8rem] text-mute">
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          Recent conversions
        </span>
        <button type="button" onClick={clearHistory} className="press rounded-md px-1 hover:text-ink">
          Clear
        </button>
      </div>
      <ul className="surface divide-y divide-line overflow-hidden rounded-xl shadow-none!">
        {history.slice(0, 5).map((h) => (
          <li key={`${h.at}-${h.name}`} className="flex items-center gap-3 px-3.5 py-2.5 text-[0.82rem]">
            <span className="w-12 shrink-0 rounded-md bg-accent-soft py-0.5 text-center text-[0.68rem] font-semibold text-accent">{h.target.toUpperCase()}</span>
            <span className="min-w-0 flex-1 truncate text-ink-2">{h.name}</span>
            {h.engine === "server" && <Cloud className="h-3.5 w-3.5 text-faint" aria-label="converted on the server" />}
            <span className="tabular shrink-0 text-[0.74rem] text-faint">{ago(h.at)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
