// the row fades and slides first, then closes its gap, so the rows below and the panel's bottom move together instead of jumping
export const ROW_EXIT = {
  opacity: 0,
  x: -12,
  height: 0,
  transition: { opacity: { duration: 0.15 }, x: { duration: 0.15 }, height: { type: "spring", bounce: 0, duration: 0.3, delay: 0.08 } },
} as const;
