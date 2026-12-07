import { ChevronDown, Download, Eraser, FileArchive, Film, Images, Mic, Repeat, FileText, Smartphone, type LucideIcon } from "lucide-react";
import { AnimatePresence, m } from "motion/react";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { canonical, categoryOf, extOf } from "@/engine/formats";
import { navigate } from "@/lib/router";
import { useAi } from "@/state/ai";
import { useCompress } from "@/state/compress";
import { isStudioImage, useImageStudio } from "@/state/imageStudio";
import { usePdfInbox } from "@/state/inbox";
import { useMockupLaunch } from "@/state/mockupLaunch";
import { useStore } from "@/state/store";
import ShareButton from "./ShareButton";
import { isEditableMedia, useVideoStudio } from "@/state/videoStudio";

export type StepFrom = "convert" | "compress" | "ai" | "image" | "video" | "mockup";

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
  if (from !== "mockup" && (kind === "video" || (kind === "image" && isStudioImage(name))))
    out.push({
      id: "mockup",
      label: "Put it on a device",
      icon: Smartphone,
      go: (f) => (useMockupLaunch.getState().launch(null, [f]), navigate("/mockup")),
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

/**
 * A menu that hands a finished file to another tool, so one job can follow another without saving in between.
 * Given onSave it is the second half of a split Save button, so the arrow reads as more ways to finish.
 */
export default function NextSteps({ blob, name, from, onSave }: { blob: Blob; name: string; from: StepFrom; onSave?(): void }) {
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

  const save = onSave && (
    <button
      type="button"
      onClick={onSave}
      className={`press flex h-8 items-center gap-1.5 bg-ink px-3 text-[0.8rem] font-medium text-canvas hover:opacity-90 ${steps.length ? "rounded-l-lg pr-2.5" : "rounded-lg"}`}
    >
      <Download className="h-3.5 w-3.5" />
      Save
    </button>
  );
  const share = <ShareButton blob={blob} name={name} onSave={onSave} />;
  if (!steps.length)
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        {share}
        {save}
      </div>
    );
  const moveFocus = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]")];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    const to = e.key === "ArrowDown" ? at + 1 : e.key === "ArrowUp" ? at - 1 : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
    if (e.key === "Tab") setOpen(null);
    if (to === null) return;
    e.preventDefault();
    items[(to + items.length) % items.length]?.focus();
  };
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = (box.current ?? e.currentTarget).getBoundingClientRect();
    setOpen((v) => (v ? null : { top: r.bottom + 6, right: window.innerWidth - r.right }));
  };
  const trigger = {
    type: "button" as const,
    onClick: toggle,
    "aria-haspopup": "menu" as const,
    "aria-expanded": Boolean(open),
    "aria-controls": open ? menuId : undefined,
    "aria-label": `Open ${name} in another tool`,
    title: "Open in another tool",
  };
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {share}
      <div ref={box} className="relative flex shrink-0">
      {save ? (
        <>
          {save}
          <button {...trigger} className={`press flex h-8 w-7 items-center justify-center rounded-r-lg border-l border-canvas/25 bg-ink text-canvas hover:opacity-90 ${open ? "opacity-90" : ""}`}>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
          </button>
        </>
      ) : (
        <button {...trigger} className={`press flex h-8 items-center gap-1 rounded-lg px-2 text-[0.8rem] font-medium hover:bg-sunken hover:text-ink ${open ? "bg-sunken text-ink" : "text-accent"}`}>
          Open in
          <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
        </button>
      )}
      {createPortal(
        <AnimatePresence>
          {open && (
            <m.div
              ref={menu}
              id={menuId}
              role="menu"
              aria-label="Open in another tool"
              onKeyDown={moveFocus}
              style={{ top: open.top, right: open.right, transformOrigin: "top right" }}
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0, transition: { type: "spring", bounce: 0.1, duration: 0.3 } }}
              exit={{ opacity: 0, scale: 0.97, y: -2, transition: { duration: 0.12, ease: "easeIn" } }}
              className="surface fixed z-50 w-60 max-w-[calc(100vw-1rem)] rounded-xl p-1 shadow-[0_12px_32px_-8px_rgb(0_0_0/0.35)]"
            >
              <p className="px-2.5 pt-1.5 pb-1 text-[0.72rem] text-faint">Keep working on this file</p>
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
                  className="press flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[0.82rem] text-ink-2 outline-none transition-colors duration-150 hover:bg-sunken hover:text-ink focus-visible:bg-sunken focus-visible:text-ink"
                >
                  <s.icon className="h-4 w-4 shrink-0 text-mute" />
                  {s.label}
                </button>
              ))}
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
      </div>
    </div>
  );
}
