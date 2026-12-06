import { ChevronDown, Eraser, FileArchive, Film, Images, Mic, Repeat, FileText, type LucideIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { canonical, categoryOf, extOf } from "@/engine/formats";
import { navigate } from "@/lib/router";
import { useAi } from "@/state/ai";
import { useCompress } from "@/state/compress";
import { isStudioImage, useImageStudio } from "@/state/imageStudio";
import { usePdfInbox } from "@/state/inbox";
import { useStore } from "@/state/store";
import { isEditableMedia, useVideoStudio } from "@/state/videoStudio";

export type StepFrom = "convert" | "compress" | "ai" | "image" | "video";

interface Step {
  id: string;
  label: string;
  icon: LucideIcon;
  go(file: File): void;
}

/** What a finished file can go on to, by its kind; the tool it came from is left out. */
function stepsFor(name: string, from: StepFrom): Step[] {
  const ext = canonical(extOf(name));
  const kind = categoryOf(ext);
  const out: Step[] = [];
  // an archive or an unknown file has nothing to open it in
  if (kind === "unknown") return out;
  if (isStudioImage(name) && from !== "image")
    out.push({
      id: "image",
      label: "Edit in the image editor",
      icon: Images,
      go: (f) => (useImageStudio.getState().add([f]), navigate("/image")),
    });
  if (isEditableMedia(name) && from !== "video")
    out.push({
      id: "video",
      label: kind === "audio" ? "Edit in the audio editor" : "Edit in the video editor",
      icon: Film,
      go: (f) => (useVideoStudio.getState().load(f), navigate("/video")),
    });
  if (ext === "pdf")
    out.push({
      id: "pdf",
      label: "Edit in the PDF tools",
      icon: FileText,
      go: (f) => (usePdfInbox.getState().put([f]), navigate("/pdf")),
    });
  if (from !== "ai" && kind === "image" && isStudioImage(name))
    out.push({
      id: "cutout",
      label: "Remove the background",
      icon: Eraser,
      go: (f) => (useAi.getState().addFiles([f]), navigate("/ai/remove-background")),
    });
  if (from !== "ai" && (kind === "audio" || kind === "video"))
    out.push({
      id: "denoise",
      label: "Remove the noise",
      icon: Mic,
      go: (f) => (useAi.getState().addFiles([f]), navigate(kind === "audio" ? "/ai/remove-background-noise" : "/ai/remove-noise-from-video")),
    });
  if (from !== "compress")
    out.push({
      id: "compress",
      label: "Make it smaller",
      icon: FileArchive,
      go: (f) => (useCompress.getState().addFiles([f]), navigate("/compress")),
    });
  if (from !== "convert")
    out.push({
      id: "convert",
      label: "Convert to another format",
      icon: Repeat,
      go: (f) => (useStore.getState().addFiles([f]), navigate("/")),
    });
  return out;
}

/** A menu that hands a finished file to another tool, so one job can follow another without saving in between. */
export default function NextSteps({ blob, name, from }: { blob: Blob; name: string; from: StepFrom }) {
  // where the menu sits on screen; it lives outside the row, whose list clips anything that sticks out
  const [open, setOpen] = useState<{ top: number; right: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const steps = stepsFor(name, from);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !menu.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    const close = () => setOpen(null);
    menu.current?.querySelector("button")?.focus({ preventScroll: true });
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  if (!steps.length) return null;
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setOpen((v) => (v ? null : { top: r.bottom + 6, right: window.innerWidth - r.right }));
        }}
        aria-haspopup="menu"
        aria-expanded={Boolean(open)}
        aria-controls={open ? menuId : undefined}
        aria-label={`Open ${name} in another tool`}
        title="Open in another tool"
        className={`press flex h-8 items-center gap-1 rounded-lg px-2 text-[0.8rem] font-medium hover:bg-sunken hover:text-ink ${open ? "bg-sunken text-ink" : "text-ink-2"}`}
      >
        <span className="hidden sm:inline">Next</span>
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            id={menuId}
            role="menu"
            aria-label="Open in another tool"
            style={{ top: open.top, right: open.right }}
            className="surface fixed z-50 w-60 rounded-xl p-1 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.35)]"
          >
            {steps.map((s) => (
              <button
                key={s.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(null);
                  s.go(
                    new File([blob], name, {
                      type: blob.type,
                      lastModified: Date.now(),
                    }),
                  );
                }}
                className="press flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.82rem] text-ink-2 hover:bg-sunken hover:text-ink"
              >
                <s.icon className="h-4 w-4 shrink-0 text-mute" />
                {s.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
