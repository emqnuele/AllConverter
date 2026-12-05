import { AnimatePresence, m } from "motion/react";

const SPRING = { type: "spring", bounce: 0, duration: 0.35 } as const;

// height rather than a layout animation, which would squash the text while it moves
export default function Reveal({ show, children, className }: { show: boolean; children: React.ReactNode; className?: string }) {
  return (
    <AnimatePresence initial={false}>
      {show && (
        <m.div
          key="reveal"
          // clipped only while it moves, so focus rings and menus inside are not cut off once it is open
          initial={{ height: 0, opacity: 0, overflow: "hidden" }}
          animate={{ height: "auto", opacity: 1, transitionEnd: { overflow: "visible" } }}
          exit={{ height: 0, opacity: 0, overflow: "hidden" }}
          transition={SPRING}
          className={className}
        >
          {children}
        </m.div>
      )}
    </AnimatePresence>
  );
}
