// pure placement maths shared by the pdf worker and the live previews, so both put stamps in the same spot

export type Anchor = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br";

/**
 * Centres for a w by h block turned `angle` degrees counter-clockwise on a page of pw by ph points,
 * as the reader sees it: one anchored spot, or a staggered grid that covers the page.
 */
export function stampCentres(pw: number, ph: number, w: number, h: number, angle: number, position: Anchor, tile: boolean): [number, number][] {
  const a = (angle * Math.PI) / 180;
  // the turned block's footprint, to keep it inside the page when anchored to an edge
  const fw = Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * h;
  const fh = Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * h;
  if (!tile) {
    const pad = Math.min(pw, ph) * 0.05;
    const col = position[1] === "l" ? pad + fw / 2 : position[1] === "r" ? pw - pad - fw / 2 : pw / 2;
    const row = position[0] === "t" ? pad + fh / 2 : position[0] === "b" ? ph - pad - fh / 2 : ph / 2;
    return [[col, row]];
  }
  const out: [number, number][] = [];
  const sx = fw + Math.max(48, w * 0.35);
  const sy = fh + Math.max(48, h * 2);
  for (let cy = sy / 2, row = 0; cy - fh / 2 < ph; cy += sy, row++) for (let cx = row % 2 ? sx / 2 : 0; cx - fw / 2 < pw; cx += sx) out.push([cx, cy]);
  return out;
}

export type Corner = "tl" | "tc" | "tr" | "bl" | "bc" | "br";

/** Top left corner of a w by h label placed `margin` points in from a page edge. */
export function labelCorner(pw: number, ph: number, w: number, h: number, position: Corner, margin: number): [number, number] {
  const x = position[1] === "l" ? margin : position[1] === "r" ? pw - margin - w : (pw - w) / 2;
  const y = position[0] === "t" ? margin : ph - margin - h;
  return [x, y];
}
