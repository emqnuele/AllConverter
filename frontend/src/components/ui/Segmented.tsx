import { m } from "motion/react";
import { usePill } from "@/lib/usePill";

interface Props {
  value: string;
  onChange(v: string): void;
  options: { value: string; label: string }[];
  /** stretch to the row on phones */
  full?: boolean;
}

const SPRING = { type: "spring", bounce: 0, duration: 0.3 } as const;
const PILL = "rounded-md bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.1)]";

export default function Segmented({ value, onChange, options, full }: Props) {
  const [group, pill] = usePill<HTMLDivElement>(value, "[aria-checked=true]");
  return (
    <div ref={group} role="radiogroup" className={`relative flex rounded-lg bg-sunken p-0.5 ${full ? "w-full sm:w-auto" : ""}`}>
      {pill && (
        <m.span
          aria-hidden
          className={`pointer-events-none absolute top-0 left-0 ${PILL}`}
          initial={false}
          animate={{ x: pill.x, y: pill.y, width: pill.width, height: pill.height }}
          transition={pill.snap ? { duration: 0 } : SPRING}
        />
      )}
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`press relative rounded-md px-2.5 py-1 text-[0.76rem] font-medium ${full ? "flex-1 sm:flex-none" : ""} ${o.value === value ? "text-ink" : "text-mute hover:text-ink-2"}`}
        >
          {/* until the group is measured, and in the prerendered page, the highlight sits in the button itself */}
          {o.value === value && !pill && <span className={`absolute inset-0 ${PILL}`} />}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
