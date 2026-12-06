import { ShieldCheck, type LucideIcon } from "lucide-react";

// kept out of the code-split studios, so the prerendered page already shows the drop zone the studio opens with
export default function StudioDropZone({
  icon: Icon,
  title,
  note = "Everything stays on your device. Nothing is uploaded.",
  dragging,
  onPick,
  children,
}: {
  icon: LucideIcon;
  title: string;
  note?: string;
  dragging: boolean;
  onPick?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-[56rem]">
      <button
        type="button"
        onClick={onPick}
        className={`surface group flex w-full flex-col items-center rounded-[1.6rem] px-6 py-16 text-center transition-[border-color,box-shadow] ${dragging ? "border-accent! shadow-[0_0_0_4px_var(--color-accent-soft)]!" : ""}`}
      >
        <span className={`flex h-20 w-20 items-center justify-center rounded-[22px] transition-[background-color,color,transform] duration-300 group-hover:scale-[1.04] ${dragging ? "scale-[1.06] bg-accent text-accent-ink" : "bg-sunken text-ink-2"}`}>
          <Icon className="h-7 w-7" strokeWidth={1.75} />
        </span>
        <span className="mt-7 text-[1.05rem] font-semibold tracking-[-0.01em]">{title}</span>
        <span className="mt-1.5 text-[0.88rem] text-mute">
          <span className="pointer-fine:hidden">or browse your files</span>
          <span className="hidden pointer-fine:inline">or click to browse, or paste</span>
        </span>
      </button>
      {children}
      <p className="mx-auto mt-6 max-w-[19rem] text-center text-[0.78rem] text-balance text-faint sm:max-w-none">
        <ShieldCheck className="mr-1.5 -mt-0.5 inline h-3.5 w-3.5 align-middle" />
        {note}
      </p>
    </div>
  );
}
