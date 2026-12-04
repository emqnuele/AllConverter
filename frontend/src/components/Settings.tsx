import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef } from "react";
import { useStore } from "@/state/store";
import Toggle from "./ui/Toggle";

export default function Settings({ open, onClose }: { open: boolean; onClose(): void }) {
  const allowServer = useStore((s) => s.allowServer);
  const setAllowServer = useStore((s) => s.setAllowServer);
  const capsState = useStore((s) => s.capsState);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="dialog"
          aria-label="Processing settings"
          initial={{ opacity: 0, scale: 0.96, y: -4, filter: "blur(4px)" }}
          animate={{ opacity: 1, scale: 1, y: 0, filter: "blur(0px)" }}
          exit={{ opacity: 0, scale: 0.96, y: -4, filter: "blur(4px)" }}
          transition={{ type: "spring", bounce: 0, duration: 0.28 }}
          style={{ transformOrigin: "top right" }}
          className="popover absolute top-11 right-0 z-50 w-[19rem] rounded-2xl p-4 text-sm"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="font-medium text-ink">Use the server when needed</p>
              <p className="mt-1 text-[0.8rem] leading-snug text-mute">
                Most conversions run on this device. A few formats, like Word to PDF, need the server. Turn this off and no file ever leaves your device.
              </p>
            </div>
            <Toggle checked={allowServer} onChange={setAllowServer} label="Use the server when needed" />
          </div>
          {capsState === "offline" && (
            <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-[0.8rem] text-bad">The server is unreachable right now, so only on-device conversions are available.</p>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
