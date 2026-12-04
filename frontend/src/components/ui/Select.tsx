import { ChevronDown } from "lucide-react";
import type { SelectHTMLAttributes } from "react";

/** Native select for its mobile pickers, with the arrow drawn inside the padding instead of by the platform. */
export default function Select({ className = "", children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <select
        {...rest}
        className="h-8 w-full cursor-pointer appearance-none rounded-lg border border-line bg-surface pr-8 pl-2.5 text-[0.8rem] text-ink-2 transition-colors hover:border-faint"
      >
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-mute" />
    </span>
  );
}
