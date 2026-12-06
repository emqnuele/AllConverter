// A three band equaliser made of biquad filters (RBJ cookbook), run over blocks of planar samples.

export interface Eq {
  /** decibels, -12 to 12 */
  low: number;
  mid: number;
  high: number;
}

export const FLAT_EQ: Eq = { low: 0, mid: 0, high: 0 };
export const isFlatEq = (e: Eq) => !e.low && !e.mid && !e.high;

export const EQ_PRESETS: { id: string; label: string; eq: Eq }[] = [
  { id: "flat", label: "Flat", eq: FLAT_EQ },
  { id: "voice", label: "Voice", eq: { low: -4, mid: 3, high: 2 } },
  { id: "bass", label: "Bass boost", eq: { low: 7, mid: 0, high: -1 } },
  { id: "bright", label: "Bright", eq: { low: -1, mid: 0, high: 6 } },
  { id: "warm", label: "Warm", eq: { low: 3, mid: 0, high: -4 } },
  { id: "phone", label: "Phone", eq: { low: -12, mid: 6, high: -8 } },
];

interface Coef {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

function shelf(kind: "low" | "high", rate: number, hz: number, gainDb: number): Coef {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * hz) / rate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / 2 * Math.SQRT2;
  const tsa = 2 * Math.sqrt(A) * alpha;
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (kind === "low") {
    b0 = A * (A + 1 - (A - 1) * cos + tsa);
    b1 = 2 * A * (A - 1 - (A + 1) * cos);
    b2 = A * (A + 1 - (A - 1) * cos - tsa);
    a0 = A + 1 + (A - 1) * cos + tsa;
    a1 = -2 * (A - 1 + (A + 1) * cos);
    a2 = A + 1 + (A - 1) * cos - tsa;
  } else {
    b0 = A * (A + 1 + (A - 1) * cos + tsa);
    b1 = -2 * A * (A - 1 + (A + 1) * cos);
    b2 = A * (A + 1 + (A - 1) * cos - tsa);
    a0 = A + 1 - (A - 1) * cos + tsa;
    a1 = 2 * (A - 1 - (A + 1) * cos);
    a2 = A + 1 - (A - 1) * cos - tsa;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

function peak(rate: number, hz: number, q: number, gainDb: number): Coef {
  const A = Math.pow(10, gainDb / 40);
  const w = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  const a0 = 1 + alpha / A;
  return { b0: (1 + alpha * A) / a0, b1: (-2 * cos) / a0, b2: (1 - alpha * A) / a0, a1: (-2 * cos) / a0, a2: (1 - alpha / A) / a0 };
}

/** One filter chain per channel, keeping its memory between blocks so there is no click at the joins. */
export class EqFilter {
  private rate = 0;
  private coefs: Coef[] = [];
  private state: Float64Array[] = [];

  constructor(private readonly eq: Eq) {}

  private setup(rate: number, channels: number) {
    this.rate = rate;
    const list: Coef[] = [];
    if (this.eq.low) list.push(shelf("low", rate, 120, this.eq.low));
    if (this.eq.mid) list.push(peak(rate, 1800, 0.7, this.eq.mid));
    if (this.eq.high) list.push(shelf("high", rate, 6500, this.eq.high));
    this.coefs = list;
    // x1 x2 y1 y2 per stage per channel
    this.state = Array.from({ length: channels }, () => new Float64Array(list.length * 4));
  }

  /** Filters one planar block in place. */
  process(data: Float32Array, frames: number, channels: number, rate: number) {
    if (rate !== this.rate || this.state.length !== channels) this.setup(rate, channels);
    for (let c = 0; c < channels; c++) {
      const st = this.state[c]!;
      const off = c * frames;
      for (let s = 0; s < this.coefs.length; s++) {
        const k = this.coefs[s]!;
        let x1 = st[s * 4]!;
        let x2 = st[s * 4 + 1]!;
        let y1 = st[s * 4 + 2]!;
        let y2 = st[s * 4 + 3]!;
        for (let i = 0; i < frames; i++) {
          const x = data[off + i]!;
          const y = k.b0 * x + k.b1 * x1 + k.b2 * x2 - k.a1 * y1 - k.a2 * y2;
          x2 = x1;
          x1 = x;
          y2 = y1;
          y1 = y;
          data[off + i] = y;
        }
        st[s * 4] = x1;
        st[s * 4 + 1] = x2;
        st[s * 4 + 2] = y1;
        st[s * 4 + 3] = y2;
      }
    }
  }
}
