// one webgl context for the whole studio: it paints the backgrounds and turns flat devices in perspective
import { hexRgb } from "./color";

export interface ShaderParam {
  label: string;
  value: number;
}

export interface ShaderDef {
  id: string;
  label: string;
  cat: string;
  colors: string[];
  params: ShaderParam[];
  /** fraction of the output the shader is drawn at; soft ones look the same smaller */
  res: number;
  frag: string;
  /** a still look that has nothing to animate */
  still?: boolean;
}

export interface ShaderLook {
  colors: string[];
  params: number[];
  speed: number;
  scale: number;
}

export const PRELUDE = `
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
uniform vec3 u_c3;
uniform vec4 u_p;
#define PI 3.14159265
#define TAU 6.2831853
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash1(float n) { return fract(sin(n) * 43758.5453); }
vec2 hash2(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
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
vec3 ramp4(float t) { t = clamp(t, 0.0, 1.0) * 3.0; return t < 1.0 ? mix(u_c0, u_c1, t) : t < 2.0 ? mix(u_c1, u_c2, t - 1.0) : mix(u_c2, u_c3, t - 2.0); }
vec2 uv01() { return gl_FragCoord.xy / u_res; }
vec2 centered() { return (gl_FragCoord.xy - 0.5 * u_res) / u_res.y; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float grain(vec2 p) { return hash(p + fract(u_time * 0.0)) - 0.5; }
vec3 hsv(float h, float s, float v) { vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
`;

const VERT_FULL = `attribute vec4 a_pos; attribute vec2 a_uv; varying vec2 v_uv; void main() { v_uv = a_uv; gl_Position = a_pos; }`;

const FRAG_WARP = `
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec4 u_tint;
uniform float u_alpha;
void main() {
  vec4 c = texture2D(u_tex, v_uv);
  // the tint keeps the texture's coverage but replaces its colour, for the slab's sides
  vec3 rgb = mix(c.rgb, u_tint.rgb * c.a, u_tint.a);
  gl_FragColor = vec4(rgb, c.a) * u_alpha;
}`;

interface Program {
  prog: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
}

type GL = WebGLRenderingContext | WebGL2RenderingContext;

/** a corner after projection: pixel position and the perspective divisor */
export type Corner = [number, number, number];

export interface WarpLayer {
  /** top-left, top-right, bottom-right, bottom-left in output pixels */
  corners: [Corner, Corner, Corner, Corner];
  /** [r,g,b,amount] — amount 1 paints the silhouette in that colour */
  tint?: [number, number, number, number];
  alpha?: number;
}

class Gpu {
  readonly canvas: OffscreenCanvas | HTMLCanvasElement;
  readonly gl: GL;
  readonly v2: boolean;
  private readonly programs = new Map<string, Program | null>();
  private readonly buf: WebGLBuffer;
  private readonly tex: WebGLTexture;
  private readonly aniso: number;
  readonly maxTex: number;

  private constructor(canvas: OffscreenCanvas | HTMLCanvasElement, gl: GL, v2: boolean) {
    this.canvas = canvas;
    this.gl = gl;
    this.v2 = v2;
    this.buf = gl.createBuffer()!;
    this.tex = gl.createTexture()!;
    const ext = gl.getExtension("EXT_texture_filter_anisotropic");
    this.aniso = ext ? Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) : 0;
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  }

  static open(): Gpu | null {
    const canvas: OffscreenCanvas | HTMLCanvasElement | null =
      typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(2, 2) : typeof document !== "undefined" ? document.createElement("canvas") : null;
    if (!canvas) return null;
    const attrs: WebGLContextAttributes = { preserveDrawingBuffer: true, antialias: true, alpha: true, premultipliedAlpha: true };
    const gl2 = canvas.getContext("webgl2", attrs) as WebGL2RenderingContext | null;
    if (gl2) return new Gpu(canvas, gl2, true);
    const gl1 = canvas.getContext("webgl", attrs) as WebGLRenderingContext | null;
    return gl1 ? new Gpu(canvas, gl1, false) : null;
  }

  lost() {
    return this.gl.isContextLost();
  }

  private compile(key: string, frag: string): Program | null {
    if (this.programs.has(key)) return this.programs.get(key)!;
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        if (import.meta.env.DEV) console.warn(`shader ${key}:`, gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT_FULL);
    const fs = sh(gl.FRAGMENT_SHADER, frag);
    let out: Program | null = null;
    if (vs && fs) {
      const prog = gl.createProgram()!;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.bindAttribLocation(prog, 0, "a_pos");
      gl.bindAttribLocation(prog, 1, "a_uv");
      gl.linkProgram(prog);
      if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const names = ["u_res", "u_time", "u_scale", "u_c0", "u_c1", "u_c2", "u_c3", "u_p", "u_tex", "u_tint", "u_alpha"];
        out = { prog, loc: Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(prog, n)])) };
      }
    }
    this.programs.set(key, out);
    return out;
  }

  private size(w: number, h: number) {
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, w, h);
  }

  private quad(data: Float32Array) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 24, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 16);
  }

  shader(def: ShaderDef, look: ShaderLook, w: number, h: number, time: number) {
    const p = this.compile(`s:${def.id}`, PRELUDE + def.frag);
    if (!p) return null;
    const gl = this.gl;
    this.size(w, h);
    gl.disable(gl.BLEND);
    gl.useProgram(p.prog);
    this.quad(new Float32Array([-1, -1, 0, 1, 0, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 1, 1]));
    gl.uniform2f(p.loc.u_res!, w, h);
    gl.uniform1f(p.loc.u_time!, time * look.speed);
    gl.uniform1f(p.loc.u_scale!, Math.max(0.15, look.scale));
    for (let i = 0; i < 4; i++) {
      const c = look.colors[i] ?? look.colors[look.colors.length - 1] ?? "#000000";
      const [r, g, b] = hexRgb(c);
      gl.uniform3f(p.loc[`u_c${i}`]!, r / 255, g / 255, b / 255);
    }
    const pv = [0, 1, 2, 3].map((i) => look.params[i] ?? def.params[i]?.value ?? 0.5);
    gl.uniform4f(p.loc.u_p!, pv[0]!, pv[1]!, pv[2]!, pv[3]!);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return this.canvas;
  }

  /** Draws `src` as one or more quads in perspective onto a transparent canvas of `w` by `h`. */
  warp(src: TexImageSource, layers: WarpLayer[], w: number, h: number) {
    const p = this.compile("warp", FRAG_WARP);
    if (!p) return null;
    const gl = this.gl;
    this.size(w, h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(p.prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (this.v2) {
      // mipmaps keep a big flat device crisp when it is shrunk and turned away
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, 0x84fe, this.aniso);
    } else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.uniform1i(p.loc.u_tex!, 0);
    for (const l of layers) {
      const v: number[] = [];
      const uv = [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ];
      const order = [l.corners[0], l.corners[1], l.corners[3], l.corners[2]];
      order.forEach(([x, y, q], i) => {
        // dividing by q in the clip coordinates is what makes the texture follow the perspective
        v.push(((x / w) * 2 - 1) * q, (1 - (y / h) * 2) * q, 0, q, uv[i]![0]!, uv[i]![1]!);
      });
      this.quad(new Float32Array(v));
      const t = l.tint ?? [0, 0, 0, 0];
      gl.uniform4f(p.loc.u_tint!, t[0], t[1], t[2], t[3]);
      gl.uniform1f(p.loc.u_alpha!, l.alpha ?? 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    return this.canvas;
  }
}

let gpu: Gpu | null | undefined;

export function getGpu(): Gpu | null {
  if (gpu && gpu.lost()) gpu = undefined;
  if (gpu === undefined) gpu = Gpu.open();
  return gpu;
}
