import { AppWindow, Frame, LayoutTemplate, Laptop, Monitor, Smartphone, Tablet, Watch, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { TEMPLATES, type TemplateInfo } from "@/engine/mockup/templateList";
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
        <Templates />
      </div>
    </StudioDropZone>
  );
}

/** finished projects to fill with your own screenshots: pick one, pick its size, choose the files */
function Templates() {
  const input = useRef<HTMLInputElement>(null);
  const fromTemplate = useMockupLaunch((s) => s.fromTemplate);
  const [picked, setPicked] = useState<{ t: TemplateInfo; ratio: string } | null>(null);
  const [sizes, setSizes] = useState<Record<string, string>>({});

  return (
    <section className="mt-7" aria-labelledby="mockup-templates">
      <h2 id="mockup-templates" className="flex items-center justify-center gap-1.5 text-center text-[0.8rem] text-mute">
        <LayoutTemplate className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
        Or start from a template
      </h2>
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (picked && files.length) fromTemplate({ id: picked.t.id, ratio: picked.ratio, files: files.slice(0, picked.t.max) });
        }}
      />
      <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {TEMPLATES.map((t) => {
          const ratio = sizes[t.id] ?? t.sizes[0]!.ratio;
          return (
            <li key={t.id} className="flex flex-col rounded-2xl border border-line bg-surface p-3.5 text-left">
              <p className="text-[0.86rem] font-semibold text-ink">{t.label}</p>
              <p className="mt-0.5 mb-3 text-[0.76rem] leading-snug text-mute">{t.blurb}</p>
              {t.sizes.length > 1 && (
                <div role="radiogroup" aria-label={`${t.label} size`} className="mb-3 flex flex-wrap gap-1">
                  {t.sizes.map((z) => (
                    <button
                      key={z.ratio}
                      type="button"
                      role="radio"
                      aria-checked={ratio === z.ratio}
                      onClick={() => setSizes((s) => ({ ...s, [t.id]: z.ratio }))}
                      className={`press h-7 rounded-lg px-2.5 text-[0.72rem] font-medium ${ratio === z.ratio ? "bg-accent-soft text-ink" : "bg-sunken text-ink-2 hover:text-ink"}`}
                    >
                      {z.label}
                    </button>
                  ))}
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  setPicked({ t, ratio });
                  input.current?.click();
                }}
                className="press mt-auto h-9 rounded-xl bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90"
              >
                {t.max > 1 ? `Choose up to ${t.max} screenshots` : "Choose a screenshot"}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
