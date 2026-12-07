import { AppWindow, Frame, Laptop, Monitor, Smartphone, Tablet, Watch, type LucideIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { findMockupPage, type MockupPage } from "@/seo/mockup";
import { useMockupLaunch } from "@/state/mockupLaunch";
import { hasProject } from "@/engine/projects";
import StudioDropZone from "../StudioDropZone";

const STARTS: { slug: string; label: string; icon: LucideIcon }[] = [
  { slug: "iphone-mockup", label: "iPhone", icon: Smartphone },
  { slug: "ipad-mockup", label: "iPad", icon: Tablet },
  { slug: "macbook-mockup", label: "MacBook", icon: Laptop },
  { slug: "monitor-mockup", label: "Monitor", icon: Monitor },
  { slug: "apple-watch-mockup", label: "Watch", icon: Watch },
  { slug: "browser-mockup", label: "Browser", icon: AppWindow },
  { slug: "screenshot-beautifier", label: "Screenshot", icon: Frame },
];

const ACCEPT = "image/*,video/*,.heic,.heif";

/** the mockup page before anything is open: drop a picture, or pick the device to start from */
export default function MockupStart({ page, dragging }: { page: MockupPage | null; dragging: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const launch = useMockupLaunch((s) => s.launch);
  const preset = page?.preset ?? null;

  // work saved before the last reload opens again instead of the empty start
  useEffect(() => {
    void hasProject("mockup").then((has) => has && useMockupLaunch.getState().reopen());
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])];
      if (!files.length) return;
      e.preventDefault();
      launch(preset, files);
    };
    window.addEventListener("paste", onPaste);
    // the studio is a large download; fetching it while the visitor reads makes opening it instant
    const warm = window.setTimeout(() => void import("./MockupStudio"), 1200);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.clearTimeout(warm);
    };
  }, [launch, preset]);

  return (
    <StudioDropZone icon={Smartphone} title="Drop a screenshot or a screen recording" note="Everything is drawn on your device. Nothing is uploaded." dragging={dragging} onPick={() => input.current?.click()}>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) launch(preset, files);
        }}
      />
      <div className="mt-6" data-controls>
        <p className="text-center text-[0.8rem] text-mute">{page?.group === "Uses" ? "Or pick the device" : "Or start with an empty device"}</p>
        <ul className="mt-3 grid grid-cols-4 gap-1.5 sm:grid-cols-7" aria-label="Start with a device">
          {STARTS.map((s) => {
            const current = page?.slug === s.slug;
            const device = findMockupPage(s.slug)!.preset;
            const Icon = s.icon;
            return (
              <li key={s.slug}>
                <button
                  type="button"
                  aria-current={current || undefined}
                  // on a use page the device changes and the rest of the set-up stays
                  onClick={() => launch(page?.group === "Uses" ? { ...page.preset, devices: device.devices, pose: device.pose ?? page.preset.pose, ratio: page.preset.ratioFor?.[device.devices[0]!] ?? page.preset.ratio } : device)}
                  className={`press group flex w-full flex-col items-center gap-2 rounded-2xl border px-2 pt-4 pb-3 text-[0.78rem] font-medium transition-[transform,box-shadow,background-color,color] duration-200 ease-out ${
                    current ? "border-accent bg-accent-soft text-ink" : "border-line bg-surface text-ink-2 hover:text-ink hover:shadow-[0_8px_20px_-12px_rgb(16_24_40/0.28)]"
                  }`}
                >
                  <Icon className={`h-5 w-5 transition-colors duration-200 ${current ? "text-accent" : "text-mute group-hover:text-accent"}`} strokeWidth={1.75} />
                  {s.label}
                </button>
              </li>
            );
          })}
        </ul>
        {page?.group === "Uses" && (
          <div className="mt-3 flex justify-center">
            <button type="button" onClick={() => launch(preset)} className="press flex h-10 items-center gap-2 rounded-xl bg-sunken px-4 text-[0.84rem] font-medium text-ink-2 hover:text-ink">
              Start without a screenshot
            </button>
          </div>
        )}
      </div>
    </StudioDropZone>
  );
}
