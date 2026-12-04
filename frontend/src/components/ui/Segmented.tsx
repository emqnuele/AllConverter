import { motion } from "motion/react";
import { useId } from "react";

interface Props {
  value: string;
  onChange(v: string): void;
  options: { value: string; label: string }[];
}

export default function Segmented({ value, onChange, options }: Props) {
  const id = useId();
  return (
    <div role="radiogroup" className="flex rounded-lg bg-sunken p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          onClick={() => onChange(o.value)}
          className={`press relative rounded-md px-2.5 py-1 text-[0.76rem] font-medium ${o.value === value ? "text-ink" : "text-mute hover:text-ink-2"}`}
        >
          {o.value === value && (
            <motion.span layoutId={`seg-${id}`} className="absolute inset-0 rounded-md bg-surface shadow-[0_1px_2px_rgb(16_24_40/0.1)]" transition={{ type: "spring", bounce: 0, duration: 0.3 }} />
          )}
          <span className="relative">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
