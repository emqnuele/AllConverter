// The colour tools a photo editor's "develop" module has: tone curves, levels, a per-colour mixer and split toning.
// All of it runs on plain pixel arrays, so the page preview and the worker export share one implementation.

export type Pt = [number, number];

export interface Curves {
  /** control points in 0..1, sorted by x; master first, then one curve per channel */
  l: Pt[];
  r: Pt[];
  g: Pt[];
  b: Pt[];
}

export type CurveChannel = keyof Curves;

export interface Levels {
  /** input black and white points, 0 to 255 */
  black: number;
  white: number;
  /** midtone gamma, 0.2 to 3; above 1 brightens */
  gamma: number;
  /** output range, 0 to 255 */
  outBlack: number;
  outWhite: number;
}

export const BANDS = ["red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"] as const;
export type BandId = (typeof BANDS)[number];

/** hue of each band's centre, in degrees */
export const BAND_HUE: Record<BandId, number> = { red: 0, orange: 30, yellow: 60, green: 120, aqua: 180, blue: 225, purple: 270, magenta: 315 };
export const BAND_COLOR: Record<BandId, string> = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#22c55e",
  aqua: "#06b6d4",
  blue: "#3b82f6",
  purple: "#8b5cf6",
  magenta: "#ec4899",
};

export interface Band {
  /** -100 to 100: shifts the hue up to 30 degrees either way */
  h: number;
  /** -100 to 100 */
  s: number;
  /** -100 to 100 */
  l: number;
}

export interface Tint {
  /** degrees */
  hue: number;
  /** 0 to 100 */
  sat: number;
}

/** Colour grading with a tint for the dark, middle and bright parts of the picture. */
export interface Grade {
  shadows: Tint;
  mids: Tint;
  highs: Tint;
  /** -100 favours the shadows, 100 the highlights */
  balance: number;
}

export interface Develop {
  curves: Curves;
  levels: Levels;
  hsl: Record<BandId, Band>;
  grade: Grade;
}

const flat = (): Pt[] => [
  [0, 0],
  [1, 1],
];

export const NO_DEVELOP: Develop = {
  curves: { l: flat(), r: flat(), g: flat(), b: flat() },
  levels: { black: 0, white: 255, gamma: 1, outBlack: 0, outWhite: 255 },
  hsl: Object.fromEntries(BANDS.map((b) => [b, { h: 0, s: 0, l: 0 }])) as Record<BandId, Band>,
  grade: { shadows: { hue: 220, sat: 0 }, mids: { hue: 40, sat: 0 }, highs: { hue: 40, sat: 0 }, balance: 0 },
};

export const curveIsFlat = (p: Pt[]) => p.length === 2 && p[0]![0] === 0 && p[0]![1] === 0 && p[1]![0] === 1 && p[1]![1] === 1;

const levelsNeutral = (l: Levels) => l.black === 0 && l.white === 255 && l.gamma === 1 && l.outBlack === 0 && l.outWhite === 255;
const hslNeutral = (h: Develop["hsl"]) => BANDS.every((b) => !h[b].h && !h[b].s && !h[b].l);
const gradeNeutral = (g: Grade) => !g.shadows.sat && !g.mids.sat && !g.highs.sat;

export function developIsNeutral(d: Develop): boolean {
  return (
    curveIsFlat(d.curves.l) && curveIsFlat(d.curves.r) && curveIsFlat(d.curves.g) && curveIsFlat(d.curves.b) && levelsNeutral(d.levels) && hslNeutral(d.hsl) && gradeNeutral(d.grade)
  );
}

/**
 * A smooth curve through the control points that never overshoots between them (monotone cubic),
 * so dragging a point can't make a tone go backwards. Returns 256 output values in 0..1.
 */
export function curveLut(points: Pt[]): Float32Array {
  const p = [...points].sort((a, b) => a[0] - b[0]);
  const out = new Float32Array(256);
  const n = p.length;
  if (n < 2) {
    for (let i = 0; i < 256; i++) out[i] = i / 255;
    return out;
  }
  const dx: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(Math.max(1e-6, p[i + 1]![0] - p[i]![0]));
    m.push((p[i + 1]![1] - p[i]![1]) / dx[i]!);
  }
  const t: number[] = [m[0]!];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1]! * m[i]! <= 0 ? 0 : (m[i - 1]! + m[i]!) / 2);
  t.push(m[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i]! / m[i]!;
    const b = t[i + 1]! / m[i]!;
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i]!;
      t[i + 1] = k * b * m[i]!;
    }
  }
  let seg = 0;
  for (let v = 0; v < 256; v++) {
    const x = v / 255;
    if (x <= p[0]![0]) {
      out[v] = p[0]![1];
      continue;
    }
    if (x >= p[n - 1]![0]) {
      out[v] = p[n - 1]![1];
      continue;
    }
    while (seg < n - 2 && x > p[seg + 1]![0]) seg++;
    const h = dx[seg]!;
    const u = (x - p[seg]![0]) / h;
    const u2 = u * u;
    const u3 = u2 * u;
    out[v] = (2 * u3 - 3 * u2 + 1) * p[seg]![1] + (u3 - 2 * u2 + u) * h * t[seg]! + (-2 * u3 + 3 * u2) * p[seg + 1]![1] + (u3 - u2) * h * t[seg + 1]!;
  }
  for (let i = 0; i < 256; i++) out[i] = Math.max(0, Math.min(1, out[i]!));
  return out;
}

function levelsLut(l: Levels): Float32Array {
  const out = new Float32Array(256);
  const span = Math.max(1, l.white - l.black);
  const inv = 1 / Math.max(0.05, l.gamma);
  for (let v = 0; v < 256; v++) {
    const x = Math.pow(Math.max(0, Math.min(1, (v - l.black) / span)), inv);
    out[v] = (l.outBlack + x * (l.outWhite - l.outBlack)) / 255;
  }
  return out;
}

/** Levels, then the master curve, then each channel's own curve: three tables folded into one per channel. */
export function toneTables(d: Develop): [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray] | null {
  const c = d.curves;
  const touched = !levelsNeutral(d.levels) || !curveIsFlat(c.l) || !curveIsFlat(c.r) || !curveIsFlat(c.g) || !curveIsFlat(c.b);
  if (!touched) return null;
  const lv = levelsLut(d.levels);
  const master = curveLut(c.l);
  const per = [curveLut(c.r), curveLut(c.g), curveLut(c.b)];
  return per.map((ch) => {
    const t = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const a = lv[v]!;
      const m = master[Math.round(a * 255)]!;
      t[v] = Math.round(ch[Math.round(m * 255)]! * 255);
    }
    return t;
  }) as [Uint8ClampedArray, Uint8ClampedArray, Uint8ClampedArray];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn;
  const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h *= 60;
  return [h, s, l];
}

function hue2rgb(p: number, q: number, t: number) {
  if (t < 0) t += 1;
  if (t > 1) t -= 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 1 / 2) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const k = ((h % 360) + 360) % 360 / 360;
  return [hue2rgb(p, q, k + 1 / 3) * 255, hue2rgb(p, q, k) * 255, hue2rgb(p, q, k - 1 / 3) * 255];
}

/** Weight of each band at a hue: a triangle 45 degrees wide each side, so neighbouring bands blend into each other. */
function bandWeights(h: number, out: Float32Array) {
  for (let i = 0; i < BANDS.length; i++) {
    let d = Math.abs(h - BAND_HUE[BANDS[i]!]);
    if (d > 180) d = 360 - d;
    out[i] = Math.max(0, 1 - d / 45);
  }
}

/** Applies the whole develop stack to the pixels in place. */
export function developPixels(img: ImageData, d: Develop) {
  const tables = toneTables(d);
  const useHsl = !hslNeutral(d.hsl);
  const g = d.grade;
  const useGrade = !gradeNeutral(g);
  if (!tables && !useHsl && !useGrade) return;
  const px = img.data;
  const w = new Float32Array(BANDS.length);
  const bands = BANDS.map((b) => d.hsl[b]);
  const rgbTint = (t: Tint) => hslToRgb(t.hue, 1, 0.5);
  const tints = useGrade ? [rgbTint(g.shadows), rgbTint(g.mids), rgbTint(g.highs)] : [];
  // the balance slides the point where shadows give way to highlights
  const mid = 0.5 - (g.balance / 100) * 0.25;
  for (let i = 0; i < px.length; i += 4) {
    let r = px[i]!;
    let gr = px[i + 1]!;
    let b = px[i + 2]!;
    if (tables) {
      r = tables[0][r]!;
      gr = tables[1][gr]!;
      b = tables[2][b]!;
    }
    if (useHsl) {
      const [h, s, l] = rgbToHsl(r, gr, b);
      if (s > 0.01) {
        bandWeights(h, w);
        let dh = 0;
        let ds = 0;
        let dl = 0;
        let tw = 0;
        for (let k = 0; k < w.length; k++) {
          const wk = w[k]!;
          if (!wk) continue;
          const band = bands[k]!;
          dh += band.h * wk;
          ds += band.s * wk;
          dl += band.l * wk;
          tw += wk;
        }
        if (tw > 0) {
          // colour that is barely coloured moves less, so a grey sky doesn't suddenly tint
          const k = tw > 1 ? 1 / tw : 1;
          const strength = Math.min(1, s * 3);
          const nh = h + (dh * k * 0.3) * strength;
          const ns = Math.max(0, Math.min(1, s * (1 + (ds * k) / 100)));
          const nl = Math.max(0, Math.min(1, l + ((dl * k) / 100) * 0.4 * (1 - Math.abs(2 * l - 1))));
          [r, gr, b] = hslToRgb(nh, ns, nl);
        }
      }
    }
    if (useGrade) {
      const l = (0.2126 * r + 0.7152 * gr + 0.0722 * b) / 255;
      // three overlapping bumps over the tonal range
      const sh = Math.max(0, 1 - l / Math.max(0.05, mid)) ** 1.4;
      const hi = Math.max(0, (l - mid) / Math.max(0.05, 1 - mid)) ** 1.4;
      const md = Math.max(0, 1 - sh - hi);
      const parts = [
        [sh, g.shadows.sat, tints[0]!],
        [md, g.mids.sat, tints[1]!],
        [hi, g.highs.sat, tints[2]!],
      ] as const;
      for (const [wt, sat, [tr, tg, tb]] of parts) {
        if (!sat || wt <= 0) continue;
        // a soft-light style push toward the tint that keeps the tone it started with
        const a = (sat / 100) * wt * 0.55;
        r += (tr - 128) * a;
        gr += (tg - 128) * a;
        b += (tb - 128) * a;
      }
    }
    px[i] = r;
    px[i + 1] = gr;
    px[i + 2] = b;
  }
}

/** Where a click lands on a curve: an existing point close by, or the place for a new one. */
export function nearestPoint(points: Pt[], x: number, y: number, radius: number): number {
  let best = -1;
  let bd = radius;
  points.forEach((p, i) => {
    const d = Math.hypot(p[0] - x, p[1] - y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/** Percentile of the luminance histogram, as 0..255, for the auto levels button. */
export function autoLevels(img: ImageData): Levels {
  const hist = new Uint32Array(256);
  const d = img.data;
  let total = 0;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3]! < 8) continue;
    hist[Math.round(0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!)]!++;
    total++;
  }
  const at = (q: number) => {
    let acc = 0;
    for (let i = 0; i < 256; i++) {
      acc += hist[i]!;
      if (acc >= total * q) return i;
    }
    return 255;
  };
  const black = Math.min(at(0.005), 120);
  const white = Math.max(at(0.995), 135);
  // a gamma that lands the median on middle grey
  const med = (at(0.5) - black) / Math.max(1, white - black);
  const gamma = med > 0.02 && med < 0.98 ? Math.max(0.5, Math.min(2, Math.log(med) / Math.log(0.5))) : 1;
  return { black, white, gamma: Math.round(gamma * 100) / 100, outBlack: 0, outWhite: 255 };
}
