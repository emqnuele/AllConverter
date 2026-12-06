// moving backgrounds drawn on the gpu, one shared webgl canvas per thread, used by the player, the export worker and the swatches

export interface ShaderLook {
  /** base, light and accent, as #rrggbb */
  colors: [string, string, string];
  /** 0 holds the picture still, 1 is the designed pace */
  speed: number;
  /** how large the shapes are, 1 as designed */
  scale: number;
}

export interface ShaderDef {
  id: string;
  label: string;
  colors: [string, string, string];
  /** fraction of the output size the shader is drawn at; soft ones look the same at half size for a quarter of the work */
  res: number;
  frag: string;
}

const PRELUDE = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_res;
uniform float u_time;
uniform float u_scale;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0; float a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6);
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; }
  return v;
}
vec3 ramp(float t) { t = clamp(t, 0.0, 1.0); return t < 0.5 ? mix(u_c0, u_c1, t * 2.0) : mix(u_c1, u_c2, t * 2.0 - 1.0); }
vec2 centered() { return (gl_FragCoord.xy - 0.5 * u_res) / u_res.y; }
`;

export const SHADERS: ShaderDef[] = [
  {
    id: "aurora",
    label: "Northern lights",
    colors: ["#050b1a", "#2dd4bf", "#8b5cf6"],
    res: 0.5,
    frag: `void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float x = uv.x * u_res.x / u_res.y / u_scale;
  float t = u_time * 0.25;
  vec3 col = u_c0 * (0.55 + 0.45 * uv.y);
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float edge = 0.6 - 0.11 * fi + 0.08 * sin(x * 1.3 + t * 1.7 + fi * 2.1) + 0.14 * (fbm(vec2(x * 0.9 + t * 0.6, fi * 3.7)) - 0.5);
    float d = uv.y - edge;
    // curtains end sharply at the bottom and fade as they rise
    float body = d > 0.0 ? exp(-d * 4.5) : exp(-d * d * 900.0);
    float streak = 0.5 + 0.5 * noise(vec2(x * 16.0 + fi * 7.0, t * 2.0));
    vec3 tint = mix(u_c1, u_c2, clamp(fi * 0.5 + 0.25 * sin(x * 1.1 + t), 0.0, 1.0));
    col += tint * body * streak * 0.6;
  }
  col *= 1.0 - 0.35 * length(uv - 0.5);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "silk",
    label: "Silk",
    colors: ["#1e1b4b", "#7c3aed", "#f0abfc"],
    res: 0.5,
    frag: `void main() {
  vec2 p = centered() * 2.0 / u_scale;
  float t = u_time * 0.4;
  p += vec2(sin(p.y * 1.3 + t) * 0.4, cos(p.x * 1.1 - t * 0.8) * 0.4);
  float f = 0.5 + 0.5 * sin(p.x * 2.2 + sin(p.y * 1.7 + t) * 1.5 + t);
  float sheen = pow(0.5 + 0.5 * sin((p.x + p.y) * 3.0 + f * 4.0 + t * 1.3), 6.0);
  vec3 col = mix(u_c0, u_c1, smoothstep(0.1, 0.9, f));
  col += u_c2 * sheen * 0.55;
  col *= 0.85 + 0.15 * f;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "mesh",
    label: "Mesh",
    colors: ["#ffd6a5", "#ff6b9a", "#7c5cff"],
    res: 0.5,
    frag: `void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time * 0.3;
  vec2 q = uv + 0.08 * vec2(fbm(uv * 3.0 / u_scale + t), fbm(uv * 3.0 / u_scale - t + 7.0));
  vec3 cs[4];
  cs[0] = u_c0; cs[1] = u_c1; cs[2] = u_c2; cs[3] = mix(u_c0, u_c2, 0.5);
  vec3 sum = vec3(0.0); float wsum = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = 0.5 + 0.38 * vec2(sin(t * (0.7 + fi * 0.13) + fi * 1.9), cos(t * (0.6 + fi * 0.17) + fi * 2.7));
    float w = exp(-dot(q - c, q - c) * 5.0 / (u_scale * u_scale));
    sum += cs[i] * w; wsum += w;
  }
  vec3 col = sum / max(wsum, 1e-4);
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.025;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "plasma",
    label: "Plasma",
    colors: ["#0f172a", "#ec4899", "#facc15"],
    res: 0.5,
    frag: `void main() {
  vec2 p = centered() * 3.0 / u_scale;
  float t = u_time * 0.6;
  float v = sin(p.x + t) + sin((p.y + t) * 0.8) + sin((p.x + p.y + t) * 0.7);
  v += sin(length(p + 2.0 * vec2(sin(t * 0.5), cos(t * 0.4))) * 1.5);
  v = 0.5 + 0.5 * sin(v * 1.2);
  gl_FragColor = vec4(ramp(v), 1.0);
}`,
  },
  {
    id: "marble",
    label: "Marble",
    colors: ["#111827", "#9ca3af", "#f9fafb"],
    res: 0.5,
    frag: `void main() {
  vec2 p = centered() * 2.0 / u_scale;
  float t = u_time * 0.15;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t * 0.8));
  vec2 r = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) + t * 0.7), fbm(p + 3.0 * q + vec2(8.3, 2.8) - t * 0.7));
  float f = fbm(p + 3.0 * r);
  // veins along the warped field, like polished stone
  float s = 0.5 + 0.5 * sin(f * 14.0 + length(r) * 6.0 + t * 5.0);
  vec3 col = mix(u_c0, u_c1, smoothstep(0.15, 0.85, s));
  col = mix(col, u_c2, smoothstep(0.8, 1.0, s));
  col *= 0.8 + 0.4 * f;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "waves",
    label: "Waves",
    colors: ["#0b1020", "#38bdf8", "#f472b6"],
    res: 1,
    frag: `void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time * 0.5;
  vec3 col = u_c0;
  float px = 1.2 / u_res.y;
  for (int i = 0; i < 10; i++) {
    float fi = float(i);
    float y = 0.5 + (fi - 4.5) * 0.028 + 0.22 * sin(uv.x * 3.0 / u_scale + t * (0.6 + fi * 0.07) + fi * 0.6) * (0.6 + 0.4 * sin(t * 0.3 + fi));
    float d = abs(uv.y - y);
    float line = exp(-d * d / (px * px));
    float glow = exp(-d * 70.0) * 0.12;
    col += mix(u_c1, u_c2, fi / 9.0) * (line * 0.9 + glow);
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "dots",
    label: "Dot grid",
    colors: ["#0c1222", "#22d3ee", "#a3e635"],
    res: 1,
    frag: `void main() {
  float cells = 26.0 / u_scale;
  vec2 g = gl_FragCoord.xy / u_res.y * cells;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float t = u_time;
  vec2 mid = vec2(0.5 * u_res.x / u_res.y, 0.5) * cells;
  float wave = 0.5 + 0.5 * sin(length(id - mid) * 0.45 - t * 2.0);
  float n = noise(id * 0.15 + t * 0.25);
  float r = mix(0.06, 0.4, wave * (0.4 + 0.6 * n));
  float aa = cells / u_res.y * 1.5;
  float dotMask = 1.0 - smoothstep(r - aa, r, length(f));
  gl_FragColor = vec4(mix(u_c0, mix(u_c1, u_c2, n), dotMask), 1.0);
}`,
  },
  {
    id: "rays",
    label: "Light rays",
    colors: ["#0b0f1f", "#fde68a", "#fb923c"],
    res: 0.5,
    frag: `void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time * 0.4;
  vec2 o = vec2(0.5 + 0.12 * sin(t * 0.5), 1.15);
  vec2 d = (uv - o) * vec2(u_res.x / u_res.y, 1.0);
  float a = atan(d.x, -d.y);
  float r = length(d);
  float beams = 0.5 * noise(vec2(a * 10.0 / u_scale, t)) + 0.5 * noise(vec2(a * 23.0 / u_scale + 3.0, -t * 0.8));
  beams = pow(beams, 2.0) * 1.7;
  vec3 col = u_c0 + mix(u_c1, u_c2, uv.x) * beams * exp(-r * 1.3) + u_c1 * exp(-r * 4.0) * 0.35;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "galaxy",
    label: "Galaxy",
    colors: ["#02030a", "#6d28d9", "#0ea5e9"],
    res: 1,
    frag: `void main() {
  vec2 p = centered() / u_scale;
  float t = u_time;
  float neb = fbm(p * 1.5 + vec2(t * 0.02, -t * 0.015) + fbm(p * 2.0 + t * 0.02));
  vec3 col = u_c0 + u_c1 * pow(neb, 2.5) * 1.3 + u_c2 * pow(fbm(p * 2.5 - t * 0.02 + 5.0), 3.0) * 1.1;
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 g = p * (14.0 + fk * 12.0) + vec2(t * 0.03 * (fk + 1.0), 0.0);
    vec2 id = floor(g);
    vec2 f = fract(g);
    float h = hash(id + fk * 13.0);
    vec2 at = vec2(hash(id + 1.0), hash(id + 2.0)) * 0.8 + 0.1;
    float tw = 0.6 + 0.4 * sin(t * (1.0 + h * 4.0) + h * 40.0);
    float size = (0.05 - fk * 0.012) * (1.0 + 30.0 / u_res.y * (14.0 + fk * 12.0));
    col += vec3(1.0) * step(0.9, h) * tw * smoothstep(size, 0.0, length(f - at));
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "orb",
    label: "Orb",
    colors: ["#05060f", "#60a5fa", "#e879f9"],
    res: 0.5,
    frag: `void main() {
  vec2 p = centered() / u_scale;
  float t = u_time * 0.5;
  float r = length(p);
  float a = atan(p.y, p.x);
  float n = fbm(vec2(cos(a), sin(a)) * 1.5 + vec2(t * 0.4, -t * 0.3));
  float radius = 0.3 + 0.07 * (n - 0.5);
  float glow = 0.02 / (abs(r - radius) + 0.012);
  vec3 tint = mix(u_c1, u_c2, 0.5 + 0.5 * sin(a * 2.0 + t));
  vec3 col = u_c0 + tint * min(glow, 1.6) * 0.7 + mix(u_c1, u_c2, n) * exp(-r * 3.0) * 0.35 * n;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "grain",
    label: "Grainy gradient",
    colors: ["#f97316", "#db2777", "#4f46e5"],
    res: 1,
    frag: `void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float t = u_time * 0.15;
  vec2 q = uv + 0.18 * vec2(fbm(uv * 2.0 / u_scale + t), fbm(uv * 2.0 / u_scale - t + 4.0));
  float v = smoothstep(0.0, 1.0, q.x * 0.55 + q.y * 0.45 + 0.15 * sin(t * 2.0));
  // the grain stays put, so it reads as paper rather than noise and costs the encoder little
  vec3 col = ramp(v) + (hash(gl_FragCoord.xy) - 0.5) * 0.1;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "grid",
    label: "Retro grid",
    colors: ["#1a0b2e", "#f472b6", "#fbbf24"],
    res: 1,
    frag: `void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  float ar = u_res.x / u_res.y;
  float horizon = 0.42;
  float t = u_time * 0.6;
  vec3 col = mix(u_c0, mix(u_c0, u_c2, 0.25), smoothstep(horizon, 1.0, uv.y));
  vec2 s = vec2((uv.x - 0.5) * ar, uv.y - horizon - 0.2);
  float sun = length(s);
  if (sun < 0.17) {
    float cut = s.y < 0.0 ? step(0.5, fract(s.y * 28.0)) : 1.0;
    col = mix(col, mix(u_c1, u_c2, smoothstep(-0.17, 0.17, s.y)), cut);
  }
  col += u_c1 * exp(-max(sun - 0.17, 0.0) * 12.0) * 0.25;
  if (uv.y < horizon) {
    float depth = horizon - uv.y;
    float z = 0.12 / depth;
    vec2 g = vec2((uv.x - 0.5) * ar * z * 2.0, z + t) / u_scale;
    vec2 e = abs(fract(g) - 0.5);
    float w = 0.04 * z;
    float line = max(1.0 - smoothstep(0.0, w, 0.5 - e.x), 1.0 - smoothstep(0.0, w, 0.5 - e.y));
    float fade = smoothstep(0.0, 0.25, depth);
    col = mix(u_c0 * 0.6, u_c1, line * fade) + u_c1 * exp(-depth * 30.0) * 0.4;
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
];

export const shaderDef = (id: string) => SHADERS.find((s) => s.id === id);
export const defaultLook = (def: ShaderDef, speed = 1): ShaderLook => ({ colors: [...def.colors], speed, scale: 1 });

const VERT = `attribute vec2 a; void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.replace("#", "").padEnd(6, "0").slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

interface Program {
  prog: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
}

/** One webgl canvas and its compiled shaders; a page or worker holds a single one, since browsers cap live contexts. */
class Painter {
  private readonly programs = new Map<string, Program | null>();

  private constructor(
    readonly canvas: OffscreenCanvas,
    private readonly gl: WebGLRenderingContext,
  ) {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  }

  static open(): Painter | null {
    if (typeof OffscreenCanvas === "undefined") return null;
    const canvas = new OffscreenCanvas(2, 2);
    // the frame is copied into a 2d canvas right after drawing, which needs the buffer kept
    const gl = canvas.getContext("webgl", { preserveDrawingBuffer: true, antialias: false, alpha: false, premultipliedAlpha: false }) as WebGLRenderingContext | null;
    return gl ? new Painter(canvas, gl) : null;
  }

  private program(def: ShaderDef): Program | null {
    if (this.programs.has(def.id)) return this.programs.get(def.id)!;
    const gl = this.gl;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, PRELUDE + def.frag);
    let out: Program | null = null;
    if (vs && fs) {
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, "a");
      gl.linkProgram(prog);
      if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        out = { prog, loc: Object.fromEntries(["u_res", "u_time", "u_scale", "u_c0", "u_c1", "u_c2"].map((n) => [n, gl.getUniformLocation(prog, n)])) };
      }
    }
    this.programs.set(def.id, out);
    return out;
  }

  draw(def: ShaderDef, look: ShaderLook, w: number, h: number, time: number): OffscreenCanvas | null {
    const gl = this.gl;
    if (gl.isContextLost()) return null;
    const p = this.program(def);
    if (!p) return null;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    gl.viewport(0, 0, w, h);
    gl.useProgram(p.prog);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(p.loc.u_res!, w, h);
    gl.uniform1f(p.loc.u_time!, time * look.speed);
    gl.uniform1f(p.loc.u_scale!, Math.max(0.2, look.scale));
    look.colors.forEach((c, i) => gl.uniform3fv(p.loc[`u_c${i}`]!, rgb(c)));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}

let painter: Painter | null | undefined;

/** Draws a moving background into a 2d canvas at a moment in seconds; without webgl it falls back to a still gradient of its colours. */
export function paintShader(o: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D, id: string, look: ShaderLook, w: number, h: number, time: number) {
  const def = shaderDef(id);
  if (painter === undefined) painter = Painter.open();
  if (def && painter) {
    // the gpu canvas is capped, so a 4k export draws the background a little softer rather than failing
    const k = Math.min(def.res, 2048 / Math.max(w, h));
    const frame = painter.draw(def, look, Math.max(2, Math.round(w * k)), Math.max(2, Math.round(h * k)), time);
    if (frame) {
      o.drawImage(frame, 0, 0, w, h);
      return;
    }
  }
  const g = o.createLinearGradient(0, 0, w, h);
  look.colors.forEach((c, i) => g.addColorStop(i / 2, c));
  o.fillStyle = g;
  o.fillRect(0, 0, w, h);
}

export const shaderCss = (look: ShaderLook) => `linear-gradient(135deg, ${look.colors.join(", ")})`;
