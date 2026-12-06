// moving backgrounds after the effects collected on react bits, each written again as one small fragment shader
import type { ShaderDef } from "./gl";

const P = (a: string, av: number, b: string, bv: number, c?: string, cv?: number, d?: string, dv?: number) =>
  [
    { label: a, value: av },
    { label: b, value: bv },
    ...(c ? [{ label: c, value: cv! }] : []),
    ...(d ? [{ label: d, value: dv! }] : []),
  ];

const def = (id: string, label: string, colors: string[], params: ShaderDef["params"], frag: string, res = 0.5): ShaderDef => ({ id, label, cat: "Motion", colors, params, res, frag });

// a cheap glyph: a 5x5 bitmap picked by a hash, enough to read as letters at a glance
const GLYPH = `
float glyph(vec2 cell, float id) {
  vec2 g = floor(cell * 5.0);
  if (g.x < 0.0 || g.y < 0.0 || g.x > 4.0 || g.y > 4.0) return 0.0;
  float bit = hash(vec2(id * 7.13, g.x * 3.1 + g.y * 11.7));
  float sym = g.x > 2.0 ? hash(vec2(id * 7.13, (4.0 - g.x) * 3.1 + g.y * 11.7)) : bit;
  return step(0.5, mix(bit, sym, 0.6));
}
`;

export const MOTION_SHADERS: ShaderDef[] = [
  def("heatwave", "Heatwave", ["#1a0500", "#ff4d00", "#ffb000", "#fff3c4"], P("Heat", 0.6, "Ripple", 0.5, "Speed", 0.5), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  float t = u_time * (0.3 + u_p.z);
  p.x += sin(p.y * 18.0 + t * 3.0) * 0.012 * u_p.y + sin(p.y * 7.0 - t) * 0.02 * u_p.y;
  float f = fbm(vec2(p.x * 2.0, p.y * 3.0 - t * 0.6));
  float h = clamp(f * 1.3 * (0.6 + u_p.x) + (0.4 - uv.y) * 0.9, 0.0, 1.0);
  gl_FragColor = vec4(ramp4(h), 1.0);
}`),
  def("line-spiral", "Line Spiral", ["#05050a", "#7c3aed", "#22d3ee", "#ffffff"], P("Lines", 0.5, "Twist", 0.6, "Glow", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float a = atan(p.y, p.x);
  float n = 6.0 + u_p.x * 30.0;
  float s = sin(a * n + log(r + 0.001) * (4.0 + u_p.y * 16.0) - u_time * 2.0);
  float line = smoothstep(0.92 - u_p.z * 0.2, 1.0, s);
  vec3 col = u_c0 + mix(u_c1, u_c2, 0.5 + 0.5 * sin(a * 2.0 + u_time)) * line * smoothstep(0.0, 0.15, r) * exp(-r * 1.2);
  col += u_c3 * exp(-r * 10.0) * u_p.z;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("neon-glyphs", "Neon Glyphs", ["#020306", "#00ffa3", "#00b3ff", "#ff2bd6"], P("Size", 0.4, "Glow", 0.6, "Speed", 0.5), `${GLYPH}
void main() {
  vec2 px = gl_FragCoord.xy / (u_res.y * (0.02 + u_p.x * 0.05) * u_scale);
  vec2 id = floor(px);
  float col = id.x;
  float speed = 0.5 + hash(vec2(col, 1.0)) * 2.0;
  float rowShift = floor(u_time * speed * (0.5 + u_p.z * 2.0) + hash(vec2(col, 2.0)) * 50.0);
  float gid = hash(vec2(col, id.y + rowShift));
  float g = glyph(fract(px) * 1.25 - 0.1, floor(gid * 64.0));
  float trail = fract(-(id.y + rowShift) * 0.07 + hash(vec2(col, 3.0)));
  vec3 tint = mix(u_c1, u_c2, hash(vec2(col, 4.0)));
  tint = mix(tint, u_c3, step(0.92, hash(vec2(col, 5.0))));
  vec3 c = u_c0 + tint * g * pow(trail, 2.0) * (0.6 + u_p.y);
  gl_FragColor = vec4(c, 1.0);
}`, 1),
  def("holo-mosaic", "Holo Mosaic", ["#0b0b14", "#ff7ad9", "#7afcff", "#fff27a"], P("Tiles", 0.5, "Shimmer", 0.6, "Gap", 0.3), `void main() {
  vec2 p = centered() / u_scale;
  float n = 6.0 + u_p.x * 24.0;
  vec2 g = p * n;
  vec2 id = floor(g);
  vec2 f = fract(g);
  float h = hash(id);
  float ang = dot(id, vec2(0.12, 0.09)) + u_time * 0.6 + h * 2.0;
  vec3 holo = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + ang * 0.3 + p.x * 0.4));
  vec3 col = mix(u_c1, u_c2, holo.x);
  col = mix(col, u_c3, holo.y * 0.5);
  col *= 0.6 + 0.6 * pow(0.5 + 0.5 * sin(ang * 3.0 + f.x * 2.0), 3.0) * u_p.y;
  float gap = u_p.z * 0.15;
  float edge = step(gap, f.x) * step(gap, f.y) * step(f.x, 1.0 - gap) * step(f.y, 1.0 - gap);
  gl_FragColor = vec4(mix(u_c0, col, edge), 1.0);
}`, 1),
  def("gradient-ascii", "Gradient ASCII", ["#05060a", "#5b8cff", "#ff6bcb", "#ffffff"], P("Cell", 0.35, "Flow", 0.5, "Contrast", 0.6), `void main() {
  float cs = u_res.y * (0.012 + u_p.x * 0.03) * u_scale;
  vec2 cell = floor(gl_FragCoord.xy / cs);
  vec2 f = fract(gl_FragCoord.xy / cs);
  vec2 uv = cell * cs / u_res;
  float v = 0.5 + 0.5 * sin(uv.x * 4.0 + u_time * u_p.y * 2.0) * cos(uv.y * 3.0 - u_time * 0.5 * u_p.y);
  v = pow(v, 0.5 + u_p.z);
  float lvl = floor(v * 5.0);
  float m = 0.0;
  vec2 q = f - 0.5;
  if (lvl >= 1.0) m = max(m, step(length(q), 0.08));
  if (lvl >= 2.0) m = max(m, step(abs(q.y), 0.06) * step(abs(q.x), 0.3));
  if (lvl >= 3.0) m = max(m, step(abs(q.x), 0.06) * step(abs(q.y), 0.3));
  if (lvl >= 4.0) m = max(m, step(abs(abs(q.x) - abs(q.y)), 0.07) * step(length(q), 0.38));
  vec3 tint = mix(u_c1, u_c2, uv.x);
  tint = mix(tint, u_c3, smoothstep(0.85, 1.0, v));
  gl_FragColor = vec4(u_c0 + tint * m, 1.0);
}`, 1),
  def("flux-lines", "Flux Lines", ["#04040c", "#6366f1", "#f472b6", "#ffffff"], P("Lines", 0.6, "Flow", 0.5, "Glow", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float t = u_time * 0.3;
  float acc = 0.0;
  vec3 col = u_c0;
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    if (fi > 3.0 + u_p.x * 9.0) break;
    float y = (fi / 11.0 - 0.5) * 1.2 + 0.2 * sin(p.x * (1.5 + u_p.y * 2.0) + t + fi * 0.5) + 0.1 * fbm(vec2(p.x * 2.0 + fi, t));
    float d = abs(p.y - y);
    float l = 0.0015 / d * (0.4 + u_p.z * 1.4);
    col += mix(u_c1, u_c2, fi / 11.0) * l;
  }
  gl_FragColor = vec4(min(col, vec3(1.5)), 1.0);
}`, 0.75),
  def("pattern-waves", "Pattern Waves", ["#0a0a12", "#f5f5f7", "#7c3aed", "#0ea5e9"], P("Density", 0.5, "Amplitude", 0.5, "Thickness", 0.4), `void main() {
  vec2 p = centered() / u_scale;
  float n = 10.0 + u_p.x * 40.0;
  float w = sin(p.x * 3.0 + u_time) * 0.12 * u_p.y + sin(p.x * 7.0 - u_time * 0.7) * 0.04 * u_p.y;
  float v = fract((p.y + w) * n);
  float line = smoothstep(0.5 - u_p.z * 0.4, 0.5, v) - smoothstep(0.5, 0.5 + u_p.z * 0.4, v);
  vec3 tint = mix(u_c2, u_c3, 0.5 + 0.5 * sin(p.x * 2.0 + u_time * 0.5));
  gl_FragColor = vec4(mix(u_c0, mix(u_c1, tint, 0.6), line), 1.0);
}`, 1),
  def("micro-slats", "Micro Slats", ["#101018", "#2b2d42", "#8d99ae", "#edf2f4"], P("Slats", 0.6, "Wave", 0.5, "Light", 0.6), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  float n = 30.0 + u_p.x * 120.0;
  float id = floor(uv.x * n);
  float ph = sin(id * 0.15 + u_time * 1.2) * u_p.y + sin(id * 0.043 - u_time * 0.4) * u_p.y;
  float f = fract(uv.x * n);
  float tilt = 0.5 + 0.5 * sin(ph + p.y * 2.0);
  vec3 col = mix(u_c1, u_c2, tilt);
  col = mix(col, u_c3, pow(tilt, 6.0) * u_p.z);
  col *= 0.7 + 0.3 * sin(f * PI);
  col = mix(u_c0, col, smoothstep(0.0, 0.08, f) * smoothstep(1.0, 0.92, f));
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("shape-waves", "Shape Waves", ["#0b0d17", "#22d3ee", "#a78bfa", "#f472b6"], P("Grid", 0.4, "Wave", 0.6, "Shape", 0.3), `void main() {
  vec2 p = centered() / u_scale;
  float n = 8.0 + u_p.x * 30.0;
  vec2 g = p * n;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float w = sin(length(id) * 0.4 - u_time * 2.0) * u_p.y;
  float s = 0.15 + 0.25 * (0.5 + 0.5 * w);
  float d = u_p.z < 0.33 ? length(f) : u_p.z < 0.66 ? max(abs(f.x), abs(f.y)) : abs(f.x) + abs(f.y);
  float m = smoothstep(s, s - 0.04, d);
  vec3 tint = mix(u_c1, u_c2, 0.5 + 0.5 * w);
  tint = mix(tint, u_c3, smoothstep(0.3, 1.0, length(p)));
  gl_FragColor = vec4(mix(u_c0, tint, m), 1.0);
}`, 1),
  def("aero-shards", "Aero Shards", ["#0a1020", "#4f7cff", "#c7d2fe", "#ff8fb1"], P("Shards", 0.5, "Shine", 0.6, "Drift", 0.4), `void main() {
  vec2 p = centered() * (3.0 + u_p.x * 6.0) / u_scale;
  p += vec2(u_time * 0.1 * u_p.z, u_time * 0.05);
  vec2 i = floor(p);
  vec2 f = fract(p);
  float md = 9.0;
  float md2 = 9.0;
  vec2 mid = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = hash2(i + g);
    o = 0.5 + 0.45 * sin(u_time * 0.3 + TAU * o);
    vec2 r = g + o - f;
    float d = dot(r, r);
    if (d < md) { md2 = md; md = d; mid = i + g; } else if (d < md2) md2 = d;
  }
  float h = hash(mid);
  float edge = smoothstep(0.0, 0.06, sqrt(md2) - sqrt(md));
  vec3 col = mix(u_c1, u_c2, h);
  col = mix(col, u_c3, step(0.85, h) * 0.6);
  col *= 0.55 + 0.5 * h + 0.4 * (1.0 - edge) * u_p.y;
  gl_FragColor = vec4(mix(u_c0, col, 0.85), 1.0);
}`),
  def("ghost-fibers", "Ghost Fibers", ["#05060d", "#94a3b8", "#c4b5fd", "#ffffff"], P("Fibers", 0.6, "Softness", 0.6, "Drift", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 24; i++) {
    float fi = float(i);
    if (fi > 6.0 + u_p.x * 18.0) break;
    float h = hash1(fi * 3.7);
    float x = (h - 0.5) * 2.0 + 0.15 * sin(p.y * (1.0 + h * 3.0) + u_time * 0.4 * u_p.z + fi);
    float d = abs(p.x - x);
    float w = 0.002 + u_p.y * 0.01;
    float a = w / (d + w) * (0.3 + 0.7 * fbm(vec2(p.y * 2.0 + fi, u_time * 0.2)));
    col += mix(u_c1, u_c2, h) * a * 0.35;
  }
  col += u_c3 * 0.05 * smoothstep(1.0, 0.0, length(p));
  gl_FragColor = vec4(col, 1.0);
}`),
  def("crt-warp", "CRT Warp", ["#030806", "#16ff7a", "#0b3d1f", "#c8ffe0"], P("Curve", 0.5, "Scanlines", 0.6, "Flicker", 0.3), `void main() {
  vec2 uv = uv01() * 2.0 - 1.0;
  uv *= 1.0 + u_p.x * 0.25 * dot(uv.yx, uv.yx);
  vec2 q = uv * 0.5 + 0.5;
  float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
  float wave = sin(q.y * 6.0 - u_time * 2.0) * 0.5 + 0.5;
  float n = fbm(vec2(q.x * 6.0 / u_scale, q.y * 3.0 - u_time * 0.5));
  vec3 col = mix(u_c2, u_c1, n * wave);
  col += u_c3 * smoothstep(0.98, 1.0, sin(q.y * 3.0 + u_time * 3.0)) * 0.3;
  col *= 0.75 + 0.25 * sin(gl_FragCoord.y * (1.0 + u_p.y * 2.0)) * u_p.y + 0.25 * (1.0 - u_p.y);
  col *= 1.0 - u_p.z * 0.15 * hash(vec2(floor(u_time * 20.0), 1.0));
  col *= 1.0 - 0.5 * pow(length(uv) * 0.7, 3.0);
  gl_FragColor = vec4(mix(u_c0, col, inside), 1.0);
}`, 1),
  def("molten-metal", "Molten Metal", ["#0d0d10", "#8a8f99", "#f2f4f8", "#ff7a2f"], P("Flow", 0.5, "Shine", 0.7, "Heat", 0.3), `void main() {
  vec2 p = centered() * 2.0 / u_scale;
  float t = u_time * 0.2 * (0.3 + u_p.x);
  vec2 q = vec2(fbm(p + t), fbm(p - t + 3.0));
  float f = fbm(p + 2.5 * q);
  float e = 0.01;
  float fx = fbm(p + vec2(e, 0.0) + 2.5 * q) - f;
  float fy = fbm(p + vec2(0.0, e) + 2.5 * q) - f;
  vec3 n = normalize(vec3(-fx / e, -fy / e, 4.0));
  float spec = pow(max(dot(reflect(vec3(0.0, 0.0, -1.0), n), normalize(vec3(0.4, 0.6, 1.0))), 0.0), 20.0);
  vec3 col = mix(u_c0, u_c1, f);
  col += u_c2 * spec * u_p.y * 1.4;
  col = mix(col, u_c3, smoothstep(0.6, 0.85, f) * u_p.z);
  gl_FragColor = vec4(col, 1.0);
}`),
  def("gradient-waves", "Gradient Waves", ["#ff7eb3", "#7afcff", "#feff9c", "#7c5cff"], P("Waves", 0.5, "Speed", 0.5, "Softness", 0.5), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  float t = u_time * (0.2 + u_p.y);
  float w = 0.0;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    w += sin(p.x * (1.0 + fi * u_p.x * 1.5) + t * (0.5 + fi * 0.3) + fi * 1.7) * 0.25 / (fi + 1.0);
  }
  float v = uv.y + w * (0.3 + u_p.z * 0.6);
  gl_FragColor = vec4(ramp4(fract(v * 0.999)), 1.0);
}`),
  def("web-threads", "Web Threads", ["#04050a", "#e2e8f0", "#60a5fa", "#f472b6"], P("Threads", 0.6, "Sway", 0.5, "Glow", 0.4), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 16; i++) {
    float fi = float(i);
    if (fi > 4.0 + u_p.x * 12.0) break;
    float a = fi / 16.0 * PI + 0.2 * sin(u_time * 0.3 * u_p.y + fi);
    vec2 n = vec2(cos(a), sin(a));
    float off = 0.15 * sin(fi * 2.3 + u_time * 0.4 * u_p.y);
    float d = abs(dot(p, n) - off);
    col += mix(u_c1, mix(u_c2, u_c3, hash1(fi)), 0.6) * (0.0012 + u_p.z * 0.002) / (d + 0.001) * exp(-length(p) * 0.8);
  }
  gl_FragColor = vec4(min(col, vec3(1.4)), 1.0);
}`, 0.75),
  def("topography", "Topography", ["#0c1116", "#e2e8f0", "#14b8a6", "#1e293b"], P("Lines", 0.5, "Detail", 0.5, "Drift", 0.3), `void main() {
  vec2 p = centered() * (1.5 + u_p.y * 2.5) / u_scale + u_time * 0.02 * u_p.z;
  float h = fbm(p) + 0.5 * fbm(p * 2.0 + 7.0);
  float n = 10.0 + u_p.x * 30.0;
  float v = fract(h * n);
  float w = fwidthless(v);
  float line = smoothstep(0.0, 0.08, v) * smoothstep(0.16, 0.08, v);
  vec3 bg = mix(u_c0, u_c3, h);
  vec3 lc = mix(u_c1, u_c2, step(0.8, fract(h * n / 5.0)));
  gl_FragColor = vec4(mix(bg, lc, line * 0.8), 1.0);
}`.replace("float w = fwidthless(v);\n", ""), 1),
  def("light-tunnel", "Light Tunnel", ["#02020a", "#3b82f6", "#a855f7", "#ffffff"], P("Rings", 0.5, "Speed", 0.6, "Glow", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float a = atan(p.y, p.x);
  float z = 0.3 / (r + 0.02) + u_time * (0.5 + u_p.y * 3.0);
  float rings = smoothstep(0.85 - u_p.x * 0.3, 1.0, sin(z * TAU * 0.5));
  float spokes = 0.5 + 0.5 * sin(a * 12.0 + z);
  vec3 col = u_c0 + mix(u_c1, u_c2, 0.5 + 0.5 * sin(z * 0.5)) * rings * smoothstep(0.0, 0.3, r) * (0.6 + u_p.z);
  col += u_c3 * exp(-r * 8.0) * u_p.z;
  col += mix(u_c1, u_c2, spokes) * 0.08 * smoothstep(0.2, 0.8, r);
  gl_FragColor = vec4(col, 1.0);
}`),
  def("sliced-waves", "Sliced Waves", ["#0a0a0f", "#f97316", "#ec4899", "#8b5cf6"], P("Slices", 0.5, "Offset", 0.6, "Wave", 0.5), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  float n = 6.0 + u_p.x * 30.0;
  float id = floor(uv.y * n);
  float off = (hash1(id) - 0.5) * u_p.y * 0.6 + sin(u_time * 0.5 + id * 0.3) * 0.05;
  float v = 0.5 + 0.5 * sin((p.x + off) * (2.0 + u_p.z * 6.0) + u_time * 0.6 + id * 0.1);
  vec3 col = ramp(v);
  col = mix(col, u_c3, smoothstep(0.7, 1.0, v) * 0.5);
  col *= 0.85 + 0.15 * smoothstep(0.0, 0.1, fract(uv.y * n));
  gl_FragColor = vec4(mix(u_c0, col, 0.95), 1.0);
}`, 1),
  def("acid-squares", "Acid Squares", ["#000000", "#c6ff00", "#ff00e5", "#00e5ff"], P("Squares", 0.5, "Speed", 0.5, "Trip", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  float t = u_time * (0.3 + u_p.y);
  float d = max(abs(p.x), abs(p.y));
  float n = 6.0 + u_p.x * 20.0;
  float v = fract(d * n - t + 0.2 * sin(atan(p.y, p.x) * 4.0 + t) * u_p.z);
  float s = floor(d * n - t);
  vec3 col = mod(s, 3.0) < 1.0 ? u_c1 : mod(s, 3.0) < 2.0 ? u_c2 : u_c3;
  col *= smoothstep(0.0, 0.1, v) * smoothstep(1.0, 0.9, v);
  gl_FragColor = vec4(mix(u_c0, col, 0.9), 1.0);
}`, 1),
  def("scanner", "Scanner", ["#03060a", "#0ea5e9", "#e0f2fe", "#1e293b"], P("Grid", 0.5, "Speed", 0.5, "Beam", 0.5), `void main() {
  vec2 uv = uv01();
  vec2 g = gl_FragCoord.xy / (u_res.y * (0.02 + u_p.x * 0.06) * u_scale);
  float grid = max(smoothstep(0.96, 1.0, fract(g.x)), smoothstep(0.96, 1.0, fract(g.y)));
  float y = fract(u_time * (0.1 + u_p.y * 0.4));
  float d = uv.y - y;
  float beam = exp(-abs(d) * (30.0 - u_p.z * 20.0));
  float trail = smoothstep(0.0, -0.35, d) * step(d, 0.0) * smoothstep(-0.35, 0.0, d);
  vec3 col = u_c0 + u_c3 * grid * 0.6 + u_c1 * grid * trail * 1.5 + u_c2 * beam;
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("ferrofluid", "Ferrofluid", ["#050505", "#2a2a33", "#c0c4d6", "#7c3aed"], P("Spikes", 0.6, "Size", 0.5, "Shine", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float a = atan(p.y, p.x);
  float spikes = 6.0 + u_p.x * 30.0;
  float wob = 0.06 * sin(a * spikes + u_time * 2.0) * (0.5 + 0.5 * sin(a * 3.0 - u_time)) + 0.03 * fbm(vec2(a * 3.0, u_time));
  float R = 0.2 + u_p.y * 0.25 + wob * (0.5 + u_p.x);
  float inside = smoothstep(R + 0.005, R - 0.005, r);
  float nz = sqrt(max(0.0, 1.0 - pow(r / R, 2.0)));
  vec3 n = normalize(vec3(p / R, nz + 0.001));
  float spec = pow(max(dot(n, normalize(vec3(-0.4, 0.5, 0.8))), 0.0), 30.0);
  vec3 body = mix(u_c1, u_c0, nz) + u_c2 * spec * u_p.z * 1.5 + u_c3 * pow(1.0 - nz, 3.0) * 0.6;
  vec3 col = mix(u_c0 + u_c3 * 0.08 * exp(-r * 3.0), body, inside);
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("lightfall", "Lightfall", ["#04030a", "#60a5fa", "#c084fc", "#ffffff"], P("Streaks", 0.6, "Speed", 0.5, "Length", 0.5), `void main() {
  vec2 uv = uv01();
  float n = 30.0 + u_p.x * 120.0;
  float col_ = floor(uv.x * n);
  float h = hash1(col_ * 1.7);
  float sp = 0.3 + h * (0.5 + u_p.y * 2.0);
  float y = fract(uv.y + u_time * sp * 0.3 + h * 10.0);
  float len = 0.05 + u_p.z * 0.4;
  float streak = smoothstep(1.0 - len, 1.0, y) * smoothstep(1.0, 0.995, y);
  float on = step(0.6, hash1(col_ * 3.1));
  float fx = fract(uv.x * n);
  streak *= smoothstep(0.0, 0.4, fx) * smoothstep(1.0, 0.6, fx) * on;
  vec3 col = u_c0 + mix(u_c1, u_c2, h) * streak * 1.4 + u_c3 * streak * smoothstep(0.98, 1.0, y);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("liquid-ether", "Liquid Ether", ["#0a0218", "#5227ff", "#ff9ffc", "#b19eef"], P("Swirl", 0.6, "Speed", 0.5, "Detail", 0.5), `void main() {
  vec2 p = centered() * 2.0 / u_scale;
  float t = u_time * (0.1 + u_p.y * 0.5);
  for (int i = 1; i < 6; i++) {
    float fi = float(i);
    p += u_p.x * 0.6 / fi * vec2(sin(fi * p.y + t + fi * 1.1), cos(fi * p.x - t * 0.8 + fi));
  }
  float v = 0.5 + 0.5 * sin(p.x + p.y);
  float w = 0.5 + 0.5 * sin(p.x * (1.0 + u_p.z) - p.y);
  vec3 col = mix(u_c0, u_c1, v);
  col = mix(col, u_c2, smoothstep(0.6, 1.0, w) * 0.8);
  col = mix(col, u_c3, smoothstep(0.7, 1.0, v * w) * 0.6);
  gl_FragColor = vec4(col, 1.0);
}`),
  def("prism", "Prism", ["#020205", "#ff3b3b", "#3bff9d", "#3b6bff"], P("Spread", 0.5, "Glow", 0.6, "Rotation", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  p = rot(u_time * 0.1 * u_p.z) * p;
  float tri = max(abs(p.x) * 0.866 + p.y * 0.5, -p.y) - 0.18;
  float edge = exp(-abs(tri) * 60.0);
  vec3 col = u_c0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    vec2 d = normalize(vec2(1.0, (fi - 1.0) * 0.15 * (0.5 + u_p.x)));
    float y = p.y - (p.x - 0.1) * d.y / d.x;
    float beam = exp(-abs(y) * 30.0) * smoothstep(0.0, 0.2, p.x);
    vec3 c = i == 0 ? u_c1 : i == 1 ? u_c2 : u_c3;
    col += c * beam * u_p.y;
  }
  float inb = exp(-abs(p.y) * 60.0) * smoothstep(0.0, -0.1, p.x) * 0.7;
  col += vec3(1.0) * inb * u_p.y;
  col += vec3(0.6) * edge;
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("dark-veil", "Dark Veil", ["#000000", "#2a0a4a", "#7f5af0", "#1fb6ff"], P("Warp", 0.6, "Speed", 0.4, "Glow", 0.5), `void main() {
  vec2 p = centered() * 1.6 / u_scale;
  float t = u_time * (0.05 + u_p.y * 0.3);
  vec2 q = p;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    q = vec2(sin(q.y * 1.7 + t + fi), cos(q.x * 1.9 - t * 1.1 + fi)) * (0.6 + u_p.x) + p * 0.5;
  }
  float v = 0.5 + 0.5 * sin(q.x * 2.0 + q.y * 1.5);
  vec3 col = mix(u_c0, u_c1, v);
  col = mix(col, u_c2, pow(v, 3.0) * u_p.z);
  col += u_c3 * pow(1.0 - abs(q.x - q.y) * 0.5, 8.0) * 0.2 * u_p.z;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("light-pillar", "Light Pillar", ["#030208", "#7c3aed", "#38bdf8", "#ffffff"], P("Width", 0.4, "Glow", 0.6, "Twist", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float x = p.x + 0.08 * sin(p.y * 3.0 + u_time) * u_p.z;
  float w = 0.03 + u_p.x * 0.15;
  float core = exp(-pow(x / w, 2.0));
  float halo = exp(-abs(x) / (w * 4.0));
  float flow = 0.6 + 0.4 * fbm(vec2(x * 6.0, p.y * 2.0 - u_time * 0.8));
  vec3 col = u_c0 + mix(u_c1, u_c2, 0.5 + 0.5 * p.y) * halo * 0.6 * u_p.y * flow + u_c3 * core * u_p.y * flow;
  col *= smoothstep(1.2, 0.2, abs(p.y));
  gl_FragColor = vec4(col, 1.0);
}`),
  def("antigravity", "Antigravity", ["#05060c", "#a5b4fc", "#f0abfc", "#ffffff"], P("Particles", 0.6, "Rise", 0.5, "Size", 0.4), `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec3 col = u_c0;
  for (int i = 0; i < 60; i++) {
    float fi = float(i);
    if (fi > 10.0 + u_p.x * 50.0) break;
    float h = hash1(fi * 1.31);
    float h2 = hash1(fi * 7.77);
    float y = fract(h2 + u_time * (0.03 + 0.08 * h) * (0.3 + u_p.y * 2.0));
    vec2 c = vec2((h + 0.05 * sin(u_time + fi)) * a, y);
    float d = length(vec2(uv.x * a, uv.y) - c);
    float s = (0.002 + 0.008 * h2) * (0.5 + u_p.z * 1.5) * u_scale;
    col += mix(u_c1, u_c2, h) * smoothstep(s, 0.0, d) + u_c3 * s * 0.02 / (d + 0.001) * 0.3;
  }
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("silk", "Silk", ["#3b1d4a", "#7b5aa6", "#e8d5ff", "#1a0b2e"], P("Folds", 0.5, "Speed", 0.4, "Sheen", 0.6), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() * (2.0 + u_p.x * 4.0) / u_scale;
  float t = u_time * (0.1 + u_p.y * 0.6);
  float v = sin(p.x + sin(p.y * 1.3 + t) * 1.2 + t * 0.5) + sin(p.y * 0.7 - p.x * 0.5 + t * 0.7);
  v = 0.5 + 0.25 * v;
  float sheen = pow(v, 4.0) * u_p.z;
  vec3 col = mix(u_c3, u_c0, smoothstep(0.0, 0.4, v));
  col = mix(col, u_c1, smoothstep(0.3, 0.8, v));
  col += u_c2 * sheen;
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.04;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("floating-lines", "Floating Lines", ["#060612", "#e879f9", "#818cf8", "#22d3ee"], P("Lines", 0.5, "Amplitude", 0.5, "Glow", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    if (fi > 2.0 + u_p.x * 7.0) break;
    float y = (fi - 4.0) * 0.08 + 0.15 * u_p.y * sin(p.x * (1.2 + fi * 0.2) + u_time * (0.5 + fi * 0.1) + fi);
    float d = abs(p.y - y);
    vec3 c = mix(mix(u_c1, u_c2, fi / 8.0), u_c3, 0.5 + 0.5 * sin(p.x + fi));
    col += c * (0.003 + u_p.z * 0.006) / (d + 0.002);
  }
  gl_FragColor = vec4(min(col, vec3(1.3)), 1.0);
}`, 0.75),
  def("side-rays", "Side Rays", ["#030306", "#fef3c7", "#f59e0b", "#7c3aed"], P("Rays", 0.5, "Spread", 0.5, "Intensity", 0.6), `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 o = vec2(-0.1, 0.8);
  vec2 d = vec2(uv.x * a, uv.y) - vec2(o.x * a, o.y);
  float ang = atan(d.y, d.x);
  float r = length(d);
  float rays = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    rays += pow(0.5 + 0.5 * sin(ang * (8.0 + u_p.x * 30.0) * (1.0 + fi * 0.37) + u_time * 0.4 * (fi + 1.0) + fi), 6.0) * 0.4;
  }
  float fall = exp(-r * (2.5 - u_p.y * 1.8));
  vec3 col = u_c0 + mix(u_c1, u_c2, r * 0.6) * rays * fall * u_p.z * 1.6 + u_c3 * 0.15 * fall;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("light-rays", "Light Rays", ["#02040a", "#e0f2fe", "#93c5fd", "#1e3a8a"], P("Rays", 0.5, "Length", 0.6, "Intensity", 0.6), `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 d = vec2((uv.x - 0.5) * a, uv.y - 1.15);
  float ang = atan(d.x, -d.y);
  float r = length(d);
  float rays = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    rays += pow(0.5 + 0.5 * sin(ang * (6.0 + u_p.x * 20.0) * (1.0 + fi * 0.53) + u_time * 0.3 * (1.0 + fi * 0.5) + fi * 2.0), 4.0);
  }
  rays /= 3.0;
  float fall = exp(-r * (3.0 - u_p.y * 2.5)) * smoothstep(1.2, 0.2, abs(ang));
  vec3 col = mix(u_c0, u_c3, 0.25 * fall) + mix(u_c2, u_c1, fall) * rays * fall * u_p.z * 1.8;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("pixel-blast", "Pixel Blast", ["#05030f", "#b497cf", "#6d28d9", "#f0abfc"], P("Pixel", 0.4, "Density", 0.6, "Speed", 0.5), `void main() {
  float ps = u_res.y * (0.006 + u_p.x * 0.025);
  vec2 cell = floor(gl_FragCoord.xy / ps);
  vec2 uv = cell * ps / u_res.y;
  float v = fbm(uv * 3.0 / u_scale + vec2(u_time * 0.1 * (0.3 + u_p.z), -u_time * 0.07));
  float bayer = hash(cell);
  float on = step(bayer, smoothstep(0.35, 0.75, v) * (0.4 + u_p.y));
  vec2 f = fract(gl_FragCoord.xy / ps) - 0.5;
  float sq = step(max(abs(f.x), abs(f.y)), 0.4);
  vec3 tint = mix(u_c1, u_c2, v);
  tint = mix(tint, u_c3, step(0.95, bayer));
  gl_FragColor = vec4(mix(u_c0, tint, on * sq), 1.0);
}`, 1),
  def("color-bends", "Color Bends", ["#ff5c7a", "#8a5cff", "#00ffd1", "#ffd84d"], P("Bend", 0.6, "Speed", 0.5, "Bands", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float t = u_time * (0.1 + u_p.y * 0.6);
  p += u_p.x * 0.4 * vec2(sin(p.y * 3.0 + t), cos(p.x * 2.5 - t));
  float v = p.x * (1.0 + u_p.z * 3.0) + 0.3 * sin(p.y * 4.0 + t * 1.3);
  vec3 col = ramp4(fract(v * 0.5 + 0.5));
  col *= 0.75 + 0.25 * sin(v * PI * 2.0);
  gl_FragColor = vec4(col, 1.0);
}`),
  def("line-waves", "Line Waves", ["#000000", "#ffffff", "#9ca3af", "#38bdf8"], P("Lines", 0.6, "Wave", 0.5, "Weight", 0.3), `void main() {
  vec2 p = centered() / u_scale;
  float n = 20.0 + u_p.x * 60.0;
  float y = p.y + 0.12 * u_p.y * sin(p.x * 3.0 + u_time) * cos(p.x * 1.3 - u_time * 0.4) + 0.05 * fbm(vec2(p.x * 2.0, u_time * 0.2));
  float v = abs(fract(y * n) - 0.5);
  float line = smoothstep(0.05 + u_p.z * 0.2, 0.0, v);
  vec3 c = mix(u_c1, u_c3, smoothstep(-0.3, 0.6, p.x) * 0.5);
  gl_FragColor = vec4(mix(u_c0, c, line * smoothstep(0.9, 0.2, abs(p.x) * 0.8)), 1.0);
}`, 1),
  def("radar", "Radar", ["#010a05", "#22c55e", "#86efac", "#14532d"], P("Rings", 0.5, "Speed", 0.5, "Trail", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float a = atan(p.y, p.x);
  float n = 4.0 + u_p.x * 10.0;
  float rings = smoothstep(0.02, 0.0, abs(fract(r * n) - 0.5) - 0.48);
  float cross = smoothstep(0.003, 0.0, min(abs(p.x), abs(p.y)));
  float sweep = mod(a - u_time * (0.5 + u_p.y * 2.0), TAU) / TAU;
  float trail = pow(1.0 - sweep, 3.0 + (1.0 - u_p.z) * 20.0);
  float blip = step(0.997, hash(floor(p * 30.0))) * trail;
  vec3 col = u_c0 + u_c3 * (rings + cross) * 0.8 + u_c1 * trail * 0.7 + u_c2 * blip * 2.0;
  col *= smoothstep(0.5, 0.48, r);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("soft-aurora", "Soft Aurora", ["#0a0a1a", "#7cf4d4", "#a78bfa", "#f9a8d4"], P("Height", 0.5, "Softness", 0.6, "Speed", 0.4), `void main() {
  vec2 uv = uv01();
  float x = uv.x * u_res.x / u_res.y / u_scale;
  float t = u_time * (0.05 + u_p.z * 0.4);
  vec3 col = u_c0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float y = 0.4 + u_p.x * 0.3 + 0.1 * sin(x * (1.0 + fi * 0.5) + t * (1.0 + fi * 0.4) + fi * 2.0);
    float d = uv.y - y;
    float b = exp(-d * d / (0.01 + u_p.y * 0.06));
    vec3 c = i == 0 ? u_c1 : i == 1 ? u_c2 : u_c3;
    col += c * b * 0.55;
  }
  gl_FragColor = vec4(col, 1.0);
}`),
  def("magic-rings", "Magic Rings", ["#050510", "#ff2d95", "#7c3aed", "#00e5ff"], P("Rings", 0.5, "Glow", 0.6, "Wobble", 0.4), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi > 2.0 + u_p.x * 6.0) break;
    float a = atan(p.y, p.x);
    float R = 0.08 + fi * 0.05 + 0.01 * sin(a * 3.0 + u_time * (1.0 + fi * 0.2)) * (1.0 + u_p.z * 4.0);
    float d = abs(length(p) - R);
    vec3 c = mix(u_c1, mix(u_c2, u_c3, fi / 7.0), fract(fi * 0.37));
    col += c * (0.0015 + u_p.y * 0.003) / (d + 0.001) * (0.5 + 0.5 * sin(a + u_time * (0.5 + fi * 0.3)));
  }
  gl_FragColor = vec4(min(col, vec3(1.4)), 1.0);
}`, 0.75),
  def("aurora", "Aurora", ["#050b1a", "#3a29ff", "#ff94b4", "#ff3232"], P("Height", 0.5, "Amplitude", 0.6, "Blend", 0.5), `void main() {
  vec2 uv = uv01();
  float x = uv.x;
  float t = u_time * 0.25;
  vec3 stop = x < 0.5 ? mix(u_c1, u_c2, x * 2.0) : mix(u_c2, u_c3, x * 2.0 - 1.0);
  float h = (fbm(vec2(x * 2.0 / u_scale + t * 0.4, t * 0.25)) - 0.5) * u_p.y * 0.9;
  h = exp(h);
  float top = 0.35 + u_p.x * 0.5;
  float height = uv.y * 2.0 - h + 0.2 - (1.0 - top);
  float intensity = 0.6 * height;
  float mid = 0.2 + u_p.z * 0.4;
  float alpha = smoothstep(mid - 0.6, mid + 0.6, intensity);
  vec3 col = mix(u_c0, intensity * stop * 1.6, alpha);
  gl_FragColor = vec4(max(col, u_c0), 1.0);
}`),
  def("plasma", "Plasma", ["#ff6b35", "#7b2cbf", "#00b4d8", "#0d0221"], P("Scale", 0.5, "Speed", 0.5, "Contrast", 0.5), `void main() {
  vec2 p = centered() * (3.0 + u_p.x * 8.0) / u_scale;
  float t = u_time * (0.3 + u_p.y * 1.5);
  float v = sin(p.x + t) + sin((p.y + t) * 0.5) + sin((p.x + p.y + t) * 0.5);
  vec2 c = p + vec2(sin(t * 0.33), cos(t * 0.5)) * 3.0;
  v += sin(sqrt(dot(c, c) + 1.0) + t);
  v = v * 0.25 + 0.5;
  v = pow(v, 0.5 + u_p.z * 1.5);
  vec3 col = mix(u_c3, ramp(v), smoothstep(0.0, 0.3, v));
  gl_FragColor = vec4(col, 1.0);
}`),
  def("plasma-wave", "Plasma Wave", ["#04010f", "#ff00c8", "#00e1ff", "#fff700"], P("Waves", 0.5, "Speed", 0.5, "Glow", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi > 1.0 + u_p.x * 5.0) break;
    float y = 0.25 * sin(p.x * (2.0 + fi * 0.7) + u_time * (0.5 + u_p.y * 2.0) * (1.0 + fi * 0.2) + fi * 1.5);
    float d = abs(p.y - y);
    vec3 c = i == 0 || i == 3 ? u_c1 : i == 1 || i == 4 ? u_c2 : u_c3;
    col += c * (0.006 + u_p.z * 0.02) / (d + 0.01);
  }
  gl_FragColor = vec4(min(col * 0.6, vec3(1.3)), 1.0);
}`, 0.75),
  def("particles", "Particles", ["#000000", "#ffffff", "#93c5fd", "#c4b5fd"], P("Count", 0.6, "Depth", 0.6, "Speed", 0.4), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 70; i++) {
    float fi = float(i);
    if (fi > 10.0 + u_p.x * 60.0) break;
    vec3 q = vec3(hash1(fi * 1.1) - 0.5, hash1(fi * 2.3) - 0.5, hash1(fi * 3.7));
    float z = fract(q.z - u_time * 0.03 * (0.3 + u_p.z * 2.0));
    vec2 sp = rot(u_time * 0.05) * q.xy * 2.0 / (z * u_p.y * 2.0 + 0.3);
    float d = length(p - sp);
    float s = 0.004 * (1.0 - z) + 0.001;
    col += mix(u_c1, mix(u_c2, u_c3, hash1(fi)), 0.5) * smoothstep(s, 0.0, d) * (1.0 - z);
  }
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("gradient-blinds", "Gradient Blinds", ["#ff9ffc", "#5227ff", "#0b0420", "#7cf4ff"], P("Blinds", 0.5, "Angle", 0.4, "Shine", 0.6), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  vec2 r = rot((u_p.y - 0.5) * PI) * p;
  float n = 6.0 + u_p.x * 30.0;
  float f = fract(r.x * n);
  float g = 0.5 + 0.5 * sin(uv.x * 2.5 + uv.y * 1.5 + u_time * 0.4);
  vec3 col = mix(u_c0, u_c1, g);
  col = mix(col, u_c3, smoothstep(0.7, 1.0, 1.0 - g) * 0.5);
  col = mix(u_c2, col, 0.4 + 0.6 * f);
  col += u_p.z * 0.25 * smoothstep(0.85, 1.0, f);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("grainient", "Grainient", ["#ff9a8b", "#ff6a88", "#7c5cff", "#2b1055"], P("Warp", 0.5, "Grain", 0.6, "Speed", 0.4), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  float t = u_time * (0.05 + u_p.z * 0.4);
  vec2 w = vec2(fbm(p * 1.4 + t), fbm(p * 1.4 - t + 5.0));
  float v = uv.y * 0.6 + uv.x * 0.4 + (w.x - 0.5) * u_p.x * 1.2;
  vec3 col = ramp4(v);
  col += (hash(gl_FragCoord.xy + fract(u_time) * 0.0) - 0.5) * 0.25 * u_p.y;
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("grid-scan", "Grid Scan", ["#02020a", "#ff2bd6", "#2b5cff", "#ffffff"], P("Grid", 0.5, "Speed", 0.5, "Glow", 0.6), `void main() {
  vec2 uv = uv01();
  vec2 p = centered();
  float horizon = 0.1;
  float y = p.y - horizon;
  vec3 col = u_c0;
  if (y < 0.0) {
    float z = 0.3 / -y;
    vec2 g = vec2(p.x * z, z + u_time * (0.5 + u_p.y * 2.0)) * (1.0 + u_p.x * 2.0) / u_scale;
    vec2 f = abs(fract(g) - 0.5);
    float line = smoothstep(0.48, 0.5, max(f.x, f.y));
    float fade = smoothstep(8.0, 0.5, z);
    col += mix(u_c1, u_c2, fract(g.y * 0.1)) * line * fade;
    float scan = exp(-abs(fract(g.y * 0.08) - 0.5) * 30.0);
    col += u_c3 * scan * line * fade * u_p.z;
  }
  col += u_c1 * exp(-abs(y) * 30.0) * u_p.z * 0.8;
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("beams", "Beams", ["#000000", "#ffffff", "#9ca3af", "#6366f1"], P("Beams", 0.5, "Width", 0.4, "Speed", 0.4), `void main() {
  vec2 p = centered() / u_scale;
  p = rot(-0.5) * p;
  vec3 col = u_c0;
  float n = 6.0 + u_p.x * 18.0;
  float id = floor(p.x * n);
  float f = fract(p.x * n);
  float h = hash1(id);
  float flow = fbm(vec2(id, p.y * 2.0 - u_time * (0.2 + u_p.z) * (0.5 + h)));
  float beam = smoothstep(0.5 - u_p.y * 0.5, 0.5, f) * smoothstep(0.5 + u_p.y * 0.5, 0.5, f);
  col += mix(u_c2, u_c1, flow) * beam * flow * 0.9;
  col += u_c3 * beam * 0.08;
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("pixel-snow", "Pixel Snow", ["#050814", "#ffffff", "#a5b4fc", "#1e293b"], P("Flakes", 0.6, "Speed", 0.5, "Pixel", 0.4), `void main() {
  float ps = u_res.y * (0.004 + u_p.z * 0.012);
  vec2 cell = floor(gl_FragCoord.xy / ps);
  vec2 uv = cell * ps / u_res.y;
  vec3 col = mix(u_c0, u_c3, uv01().y * 0.0 + (1.0 - uv01().y) * 0.6);
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float sc = 20.0 + fl * 25.0;
    vec2 q = uv * sc;
    q.y += u_time * (1.0 + fl) * (0.5 + u_p.y * 2.0);
    q.x += sin(q.y * 0.3 + fl) * 0.5;
    vec2 id = floor(q);
    float h = hash(id + fl * 13.0);
    float on = step(1.0 - u_p.x * 0.12, h);
    col = mix(col, mix(u_c1, u_c2, fl / 2.0), on * (1.0 - fl * 0.25));
  }
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("lightning", "Lightning", ["#02030a", "#7c3aed", "#c4b5fd", "#ffffff"], P("Branches", 0.5, "Flash", 0.6, "Glow", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  float t = floor(u_time * 6.0);
  float flash = pow(fract(-u_time * 0.8), 4.0 + (1.0 - u_p.y) * 10.0);
  float x = 0.0;
  float amp = 0.25;
  float y = p.y * 2.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    x += (noise(vec2(y * pow(2.0, fi) * 1.5, t + fi * 10.0)) - 0.5) * amp;
    amp *= 0.55;
  }
  float d = abs(p.x - x);
  float bolt = 0.002 / (d + 0.002) * (0.5 + u_p.z);
  float br = 0.0;
  for (int b = 0; b < 3; b++) {
    float fb = float(b);
    if (fb > u_p.x * 3.0) break;
    float by = 0.3 - fb * 0.25;
    float bx = x + (p.y - by) * (hash1(fb + t) - 0.5) * 1.5 + (noise(vec2(p.y * 8.0, t + fb)) - 0.5) * 0.05;
    br += 0.001 / (abs(p.x - bx) + 0.002) * step(p.y, by) * smoothstep(by - 0.4, by, p.y);
  }
  vec3 col = u_c0 + u_c1 * flash * 0.25 + (u_c2 * 0.6 + u_c3 * 0.6) * (bolt + br) * (0.4 + flash);
  gl_FragColor = vec4(min(col, vec3(1.5)), 1.0);
}`, 0.75),
  def("prismatic-burst", "Prismatic Burst", ["#000000", "#ff3d77", "#3dffb9", "#3d8bff"], P("Rays", 0.5, "Spin", 0.4, "Glow", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float a = atan(p.y, p.x) + u_time * 0.1 * (u_p.y - 0.5) * 4.0;
  float n = 8.0 + u_p.x * 40.0;
  float rays = pow(0.5 + 0.5 * sin(a * n + hash1(floor(a * n / TAU)) * 6.0), 8.0);
  vec3 spec = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + a / TAU * 2.0 + r));
  vec3 tint = mix(u_c1, u_c2, spec.x);
  tint = mix(tint, u_c3, spec.z);
  vec3 col = u_c0 + tint * rays * exp(-r * 1.5) * (0.6 + u_p.z) + vec3(1.0) * exp(-r * 12.0) * u_p.z;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("galaxy", "Galaxy", ["#000006", "#ffffff", "#93c5fd", "#f0abfc"], P("Stars", 0.6, "Twinkle", 0.6, "Spiral", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int l = 0; l < 4; l++) {
    float fl = float(l);
    float sc = 20.0 + fl * 18.0;
    vec2 q = rot(u_time * 0.01 * (fl + 1.0) + length(p) * u_p.z * 2.0) * p * sc;
    vec2 id = floor(q);
    vec2 f = fract(q) - 0.5;
    float h = hash(id + fl * 7.0);
    if (h > 1.0 - u_p.x * 0.25) {
      vec2 o = hash2(id) - 0.5;
      float d = length(f - o * 0.6);
      float tw = 0.6 + 0.4 * sin(u_time * (1.0 + h * 4.0) * u_p.y * 3.0 + h * 40.0);
      vec3 sc2 = mix(u_c1, mix(u_c2, u_c3, hash(id + 3.0)), hash(id + 1.0));
      col += sc2 * smoothstep(0.08, 0.0, d) * tw;
      col += sc2 * 0.012 / (d + 0.02) * tw * 0.3;
    }
  }
  float arm = 0.5 + 0.5 * sin(atan(p.y, p.x) * 2.0 - length(p) * 8.0 + u_time * 0.1);
  col += mix(u_c2, u_c3, arm) * arm * exp(-length(p) * 3.0) * u_p.z * 0.35;
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("dither", "Dither", ["#000000", "#808080", "#ffffff", "#4a4a4a"], P("Wave", 0.5, "Pixel", 0.4, "Speed", 0.5), `float bayer4(vec2 p) {
  vec2 q = mod(floor(p), 4.0);
  float x = q.x; float y = q.y;
  float v = 0.0;
  if (y < 1.0) v = x < 1.0 ? 0.0 : x < 2.0 ? 8.0 : x < 3.0 ? 2.0 : 10.0;
  else if (y < 2.0) v = x < 1.0 ? 12.0 : x < 2.0 ? 4.0 : x < 3.0 ? 14.0 : 6.0;
  else if (y < 3.0) v = x < 1.0 ? 3.0 : x < 2.0 ? 11.0 : x < 3.0 ? 1.0 : 9.0;
  else v = x < 1.0 ? 15.0 : x < 2.0 ? 7.0 : x < 3.0 ? 13.0 : 5.0;
  return v / 16.0;
}
void main() {
  float ps = 1.0 + u_p.y * 6.0;
  vec2 cell = floor(gl_FragCoord.xy / ps);
  vec2 uv = cell * ps / u_res.y;
  float t = u_time * (0.2 + u_p.z);
  float v = fbm(uv * 3.0 / u_scale + vec2(t * 0.2, 0.0) + fbm(uv * 2.0 - t * 0.1) * u_p.x * 2.0);
  float d = step(bayer4(cell), v);
  vec3 col = mix(u_c0, mix(u_c1, u_c2, v), d);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("faulty-terminal", "Faulty Terminal", ["#020402", "#33ff66", "#0b3d1a", "#b3ffcc"], P("Cell", 0.4, "Glitch", 0.5, "Scanlines", 0.5), `${GLYPH}
void main() {
  float cs = u_res.y * (0.015 + u_p.x * 0.03) * u_scale;
  vec2 g = gl_FragCoord.xy / cs;
  float row = floor(g.y);
  float jitter = step(1.0 - u_p.y * 0.1, hash(vec2(row, floor(u_time * 8.0)))) * (hash(vec2(row, u_time)) - 0.5) * 6.0;
  g.x += jitter;
  vec2 id = floor(g);
  float gid = hash(id + floor(u_time * (0.5 + hash(id) * 3.0)));
  float on = glyph(fract(g) * 1.2 - 0.1, floor(gid * 64.0)) * step(0.25, hash(id + 9.0));
  float wave = 0.4 + 0.6 * smoothstep(-0.2, 1.0, sin(id.y * 0.2 - u_time * 2.0 + id.x * 0.05));
  vec3 col = u_c0 + mix(u_c2, u_c1, wave) * on;
  col += u_c3 * on * step(0.98, hash(id + floor(u_time * 4.0)));
  col *= 1.0 - u_p.z * 0.4 * step(0.5, fract(gl_FragCoord.y * 0.5));
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("ripple-grid", "Ripple Grid", ["#04040a", "#5227ff", "#ff9ffc", "#ffffff"], P("Grid", 0.5, "Ripple", 0.6, "Glow", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float rip = sin(r * 18.0 - u_time * 3.0) * 0.03 * u_p.y * exp(-r * 1.5);
  vec2 q = p + normalize(p + 0.0001) * rip;
  float n = 10.0 + u_p.x * 30.0;
  vec2 f = abs(fract(q * n) - 0.5);
  float line = smoothstep(0.46 - u_p.z * 0.06, 0.5, max(f.x, f.y));
  vec3 tint = mix(u_c1, u_c2, 0.5 + 0.5 * sin(r * 6.0 - u_time));
  vec3 col = u_c0 + tint * line * smoothstep(1.2, 0.0, r) + u_c3 * line * rip * 10.0;
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("dot-field", "Dot Field", ["#06060c", "#94a3b8", "#38bdf8", "#f472b6"], P("Dots", 0.5, "Wave", 0.6, "Size", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float n = 20.0 + u_p.x * 50.0;
  vec2 g = p * n;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float w = fbm(id * 0.08 + u_time * 0.2 * u_p.y);
  float s = (0.08 + 0.3 * w * u_p.z) ;
  float m = smoothstep(s, s - 0.05, length(f));
  vec3 tint = mix(u_c1, mix(u_c2, u_c3, w), smoothstep(0.4, 0.7, w));
  gl_FragColor = vec4(mix(u_c0, tint, m), 1.0);
}`, 1),
  def("dot-grid", "Dot Grid", ["#0b0b10", "#3f3f46", "#a78bfa", "#ffffff"], P("Spacing", 0.5, "Size", 0.4, "Pulse", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float n = 12.0 + u_p.x * 40.0;
  vec2 g = p * n;
  vec2 f = fract(g) - 0.5;
  vec2 id = floor(g);
  float d = length(id / n);
  float pulse = 0.5 + 0.5 * sin(d * 12.0 - u_time * 2.0);
  float s = 0.05 + u_p.y * 0.15 + pulse * 0.08 * u_p.z;
  float m = smoothstep(s, s - 0.04, length(f));
  vec3 tint = mix(u_c1, u_c2, pulse * u_p.z);
  tint = mix(tint, u_c3, step(0.97, pulse) * u_p.z);
  gl_FragColor = vec4(mix(u_c0, tint, m), 1.0);
}`, 1),
  def("threads", "Threads", ["#000000", "#ffffff", "#a1a1aa", "#60a5fa"], P("Threads", 0.6, "Amplitude", 0.5, "Distance", 0.5), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() / u_scale;
  vec3 col = u_c0;
  for (int i = 0; i < 40; i++) {
    float fi = float(i);
    if (fi > 8.0 + u_p.x * 32.0) break;
    float k = fi / 40.0;
    float y = (k - 0.5) * (0.2 + u_p.z * 0.8) + u_p.y * 0.25 * fbm(vec2(p.x * 1.5 + k * 3.0, u_time * 0.2 + k)) - u_p.y * 0.12;
    float d = abs(p.y - y);
    col += mix(u_c1, u_c3, k) * 0.0008 / (d + 0.0008) * smoothstep(1.0, 0.0, abs(p.x) * 0.7);
  }
  gl_FragColor = vec4(min(col, vec3(1.2)), 1.0);
}`, 0.75),
  def("hyperspeed", "Hyperspeed", ["#000002", "#ff2a6d", "#05d9e8", "#1b1b3a"], P("Lights", 0.6, "Speed", 0.6, "Glow", 0.5), `void main() {
  vec2 p = centered();
  float hz = 0.05;
  vec3 col = u_c0;
  float y = p.y - hz;
  if (y < 0.0) {
    float z = 0.25 / -y;
    float x = p.x * z;
    float road = step(abs(x), 1.2);
    col = mix(col, u_c3, road * smoothstep(20.0, 1.0, z) * 0.6);
    float lane = step(abs(fract(x * 1.25 + 0.5) - 0.5), 0.02) * step(0.5, fract(z * 0.5 + u_time * (1.0 + u_p.y * 4.0)));
    col += vec3(0.6) * lane * road * smoothstep(20.0, 1.0, z) * 0.5;
  }
  for (int i = 0; i < 30; i++) {
    float fi = float(i);
    if (fi > 6.0 + u_p.x * 24.0) break;
    float side = hash1(fi) < 0.5 ? -1.0 : 1.0;
    float lx = side * (0.3 + hash1(fi * 2.0) * 0.9);
    float lz = fract(hash1(fi * 3.0) - u_time * (0.2 + u_p.y * 0.8) * (side > 0.0 ? 1.0 : 0.6));
    float zz = 1.0 + lz * 20.0;
    float sy = hz - 0.25 / zz;
    float sx = lx / zz;
    float len = 0.3 / zz * (1.0 + u_p.y * 2.0);
    vec2 d = vec2((p.x - sx) * 20.0 * zz * 0.05, (p.y - sy) / len);
    float m = exp(-dot(d, d) * 2.0);
    col += (side > 0.0 ? u_c1 : u_c2) * m * (0.5 + u_p.z) * smoothstep(21.0, 2.0, zz);
  }
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("iridescence", "Iridescence", ["#ffffff", "#ff9ad5", "#9ad5ff", "#c7ff9a"], P("Bands", 0.5, "Speed", 0.4, "Amplitude", 0.6), `void main() {
  vec2 uv = uv01();
  vec2 p = centered() * (1.0 + u_p.x * 3.0) / u_scale;
  float t = u_time * (0.1 + u_p.y * 0.6);
  float d = -t * 0.5;
  float a = 0.0;
  for (float i = 0.0; i < 8.0; ++i) {
    a += cos(i - d - a * p.x);
    d += sin(p.y * i + a);
  }
  d += t * 0.5;
  vec3 c = vec3(cos(p.x * d) * 0.6 + 0.4, cos(p.y * a) * 0.6 + 0.4, cos(a + d) * 0.4 + 0.5);
  c = cos(c * cos(vec3(d, a, 2.5)) * 0.5 + 0.5) * u_p.z + (1.0 - u_p.z) * 0.6;
  vec3 col = u_c0 * 0.2 + u_c1 * c.x * 0.6 + u_c2 * c.y * 0.6 + u_c3 * c.z * 0.4;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("waves", "Waves", ["#0b0b12", "#e5e7eb", "#6b7280", "#38bdf8"], P("Lines", 0.6, "Waviness", 0.5, "Weight", 0.3), `void main() {
  vec2 p = centered() / u_scale;
  float n = 30.0 + u_p.x * 80.0;
  float wv = (fbm(vec2(p.x * 1.2, p.y * 0.8 + u_time * 0.1)) - 0.5) * 0.4 * u_p.y;
  float x = (p.x + wv) * n;
  float v = abs(fract(x) - 0.5);
  float line = smoothstep(0.05 + u_p.z * 0.2, 0.0, v);
  gl_FragColor = vec4(mix(u_c0, mix(u_c1, u_c3, smoothstep(0.2, 0.8, p.y + 0.5)), line * 0.85), 1.0);
}`, 1),
  def("magnet-lines", "Magnet Lines", ["#0a0a0f", "#ffffff", "#f97316", "#3b82f6"], P("Grid", 0.5, "Length", 0.5, "Pull", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  float n = 8.0 + u_p.x * 24.0;
  vec2 g = p * n;
  vec2 id = floor(g) + 0.5;
  vec2 f = g - id;
  vec2 target = vec2(sin(u_time * 0.5) * 0.3, cos(u_time * 0.4) * 0.2);
  vec2 dir = normalize(target - id / n + 0.0001);
  float ang = atan(dir.y, dir.x) * u_p.z + (1.0 - u_p.z) * 0.8;
  vec2 q = rot(-ang) * f;
  float len = 0.15 + u_p.y * 0.3;
  float m = smoothstep(0.06, 0.03, abs(q.y)) * step(abs(q.x), len);
  float dist = length(target - id / n);
  vec3 col = mix(u_c0, mix(u_c2, u_c3, smoothstep(0.0, 0.8, dist)), m);
  col = mix(col, u_c1, m * smoothstep(0.3, 0.0, dist) * 0.5);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("grid-distortion", "Grid Distortion", ["#08080c", "#f5f5f5", "#7c3aed", "#14b8a6"], P("Grid", 0.5, "Distort", 0.6, "Speed", 0.4), `void main() {
  vec2 p = centered() / u_scale;
  vec2 c = vec2(sin(u_time * 0.4 * (0.3 + u_p.z * 2.0)) * 0.3, cos(u_time * 0.3 * (0.3 + u_p.z * 2.0)) * 0.2);
  vec2 d = p - c;
  float r = length(d);
  vec2 q = p - d * u_p.y * 0.6 * exp(-r * r * 12.0);
  float n = 8.0 + u_p.x * 30.0;
  vec2 cell = floor(q * n);
  vec2 f = abs(fract(q * n) - 0.5);
  float line = smoothstep(0.47, 0.5, max(f.x, f.y));
  float chk = mod(cell.x + cell.y, 2.0);
  vec3 tile = mix(mix(u_c2, u_c3, chk), u_c0, 0.75);
  gl_FragColor = vec4(mix(tile, u_c1, line * 0.7), 1.0);
}`, 1),
  def("ballpit", "Ballpit", ["#0d0b14", "#ff4f8b", "#6c63ff", "#ffd166"], P("Balls", 0.6, "Size", 0.5, "Bounce", 0.5), `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  vec3 col = u_c0;
  float best = 1e9;
  for (int i = 0; i < 40; i++) {
    float fi = float(i);
    if (fi > 8.0 + u_p.x * 32.0) break;
    float h = hash1(fi * 2.1);
    float r = (0.04 + 0.07 * hash1(fi * 5.3)) * (0.5 + u_p.y) * u_scale;
    vec2 c = vec2(hash1(fi * 1.3) * a, fract(hash1(fi * 3.9) + sin(u_time * 0.5 + fi) * 0.02 * u_p.z));
    c.y = r + abs(sin(u_time * (0.5 + h) * u_p.z + fi)) * (0.6 * u_p.z) + hash1(fi * 7.7) * (1.0 - u_p.z) * 0.9;
    vec2 d = p - c;
    float dd = length(d);
    if (dd < r) {
      float z = sqrt(r * r - dd * dd) / r;
      if (-z < best) {
        best = -z;
        vec3 n = normalize(vec3(d / r, z));
        vec3 base = i - 3 * (i / 3) == 0 ? u_c1 : i - 3 * (i / 3) == 1 ? u_c2 : u_c3;
        float dif = max(dot(n, normalize(vec3(-0.4, 0.6, 0.7))), 0.0);
        float spec = pow(max(dot(reflect(vec3(0.0, 0.0, -1.0), n), normalize(vec3(-0.4, 0.6, 0.7))), 0.0), 40.0);
        col = base * (0.35 + 0.75 * dif) + spec * 0.7;
      }
    }
  }
  gl_FragColor = vec4(col, 1.0);
}`, 0.75),
  def("orb", "Orb", ["#030308", "#9c43fe", "#4cc2e9", "#101499"], P("Size", 0.5, "Glow", 0.6, "Turbulence", 0.5), `void main() {
  vec2 p = centered() / u_scale;
  float r = length(p);
  float a = atan(p.y, p.x);
  float R = 0.2 + u_p.x * 0.2;
  float n = fbm(vec2(a * 2.0 + u_time * 0.4, r * 4.0 - u_time * 0.6)) * u_p.z;
  float ring = exp(-abs(r - R - n * 0.08) * (40.0 - u_p.y * 25.0));
  vec3 tint = mix(u_c1, u_c2, 0.5 + 0.5 * sin(a + u_time));
  tint = mix(tint, u_c3, 0.5 + 0.5 * sin(a * 2.0 - u_time * 0.7));
  vec3 col = u_c0 + tint * ring * 1.2 + tint * exp(-r * 4.0) * 0.15 * u_p.y;
  col += tint * smoothstep(R, 0.0, r) * 0.05;
  gl_FragColor = vec4(col, 1.0);
}`),
  def("letter-glitch", "Letter Glitch", ["#000000", "#2b4539", "#61dca3", "#61b3dc"], P("Cell", 0.4, "Speed", 0.5, "Vignette", 0.6), `${GLYPH}
void main() {
  float cs = u_res.y * (0.014 + u_p.x * 0.03) * u_scale;
  vec2 g = gl_FragCoord.xy / cs;
  vec2 id = floor(g);
  float tick = floor(u_time * (2.0 + u_p.y * 10.0) + hash(id) * 10.0);
  float gid = hash(id + tick * 0.13);
  float on = glyph(fract(g) * 1.2 - 0.1, floor(gid * 64.0));
  float h = hash(id + tick);
  vec3 c = h < 0.33 ? u_c1 : h < 0.66 ? u_c2 : u_c3;
  vec2 uv = uv01();
  float vig = mix(1.0, smoothstep(0.9, 0.2, length(uv - 0.5)), u_p.z);
  gl_FragColor = vec4(mix(u_c0, c, on) * vig, 1.0);
}`, 1),
  def("grid-motion", "Grid Motion", ["#0b0b10", "#27272a", "#a78bfa", "#f472b6"], P("Rows", 0.5, "Speed", 0.5, "Round", 0.6), `void main() {
  vec2 p = centered() / u_scale;
  p = rot(-0.25) * p;
  float n = 3.0 + u_p.x * 6.0;
  float row = floor(p.y * n);
  float dir = mod(row, 2.0) < 1.0 ? 1.0 : -1.0;
  float x = p.x * n * 0.8 + dir * u_time * (0.2 + u_p.y) + hash1(row) * 5.0;
  vec2 f = vec2(fract(x), fract(p.y * n));
  vec2 q = abs(f - 0.5);
  float r = u_p.z * 0.2;
  float d = length(max(q - (0.42 - r), 0.0)) - r;
  float m = smoothstep(0.01, -0.01, d);
  float h = hash(vec2(floor(x), row));
  vec3 tile = mix(u_c1, mix(u_c2, u_c3, h), step(0.6, h));
  tile *= 0.8 + 0.4 * (1.0 - f.y);
  gl_FragColor = vec4(mix(u_c0, tile, m), 1.0);
}`, 1),
  def("shape-grid", "Shape Grid", ["#0a0a0a", "#262626", "#fafafa", "#f43f5e"], P("Grid", 0.5, "Hover", 0.6, "Shape", 0.2), `void main() {
  vec2 p = centered() / u_scale;
  float n = 8.0 + u_p.x * 30.0;
  vec2 g = p * n;
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  vec2 m = vec2(sin(u_time * 0.6) * 0.35, cos(u_time * 0.47) * 0.25);
  float near = exp(-length(id / n - m) * (12.0 - u_p.y * 8.0));
  float d = u_p.z < 0.33 ? max(abs(f.x), abs(f.y)) : u_p.z < 0.66 ? length(f) : abs(f.x) + abs(f.y);
  float edge = smoothstep(0.03, 0.0, abs(d - 0.46));
  vec3 col = mix(u_c0, u_c1, edge);
  col = mix(col, mix(u_c2, u_c3, near), near * step(d, 0.46) * 0.9);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
  def("liquid-chrome", "Liquid Chrome", ["#101014", "#cfd4dc", "#ffffff", "#5b6474"], P("Frequency", 0.5, "Amplitude", 0.6, "Speed", 0.4), `void main() {
  vec2 p = centered() * (1.0 + u_p.x * 3.0) / u_scale;
  float t = u_time * (0.2 + u_p.z);
  for (int i = 1; i < 8; i++) {
    float fi = float(i);
    p.x += u_p.y * 0.6 / fi * sin(fi * 3.0 * p.y + t + fi * 0.3);
    p.y += u_p.y * 0.6 / fi * cos(fi * 3.0 * p.x + t + fi * 0.3);
  }
  float v = 0.5 + 0.5 * sin(p.x * 2.0 + p.y * 2.0);
  float w = pow(abs(sin(p.x + p.y)), 0.5);
  vec3 col = mix(u_c0, u_c1, v);
  col = mix(col, u_c2, pow(v, 8.0));
  col = mix(col, u_c3, (1.0 - w) * 0.4);
  gl_FragColor = vec4(col, 1.0);
}`),
  def("balatro", "Balatro", ["#de443b", "#006bb4", "#162325", "#ffffff"], P("Spin", 0.5, "Contrast", 0.5, "Pixel", 0.3), `void main() {
  float ps = 1.0 + u_p.z * 8.0;
  vec2 fc = floor(gl_FragCoord.xy / ps) * ps;
  vec2 uv = (fc - 0.5 * u_res) / length(u_res) / u_scale;
  float r = length(uv);
  float spin = u_time * 0.2 * (0.3 + u_p.x * 2.0);
  float ang = atan(uv.y, uv.x) + spin - 20.0 * u_p.x * r;
  uv = vec2(r * cos(ang), r * sin(ang)) * 30.0;
  vec2 uv2 = vec2(uv.x + uv.y);
  float sp = u_time * 1.4;
  for (int i = 0; i < 5; i++) {
    uv2 += sin(max(uv.x, uv.y)) + uv;
    uv += 0.5 * vec2(cos(5.1123314 + 0.353 * uv2.y + sp * 0.131121), sin(uv2.x - 0.113 * sp));
    uv -= 1.0 * cos(uv.x + uv.y) - 1.0 * sin(uv.x * 0.711 - uv.y);
  }
  float cmod = (0.25 * (1.0 + u_p.y * 2.0) + 0.5 * 0.2);
  float pr = min(2.0, max(0.0, length(uv) * 0.035 * cmod));
  float c1p = max(0.0, 1.0 - cmod * abs(1.0 - pr));
  float c2p = max(0.0, 1.0 - cmod * abs(pr));
  float c3p = 1.0 - min(1.0, c1p + c2p);
  vec3 col = (0.3 / (1.0 + u_p.y * 2.0)) * u_c0 + (1.0 - 0.3 / (1.0 + u_p.y * 2.0)) * (u_c0 * c1p + u_c1 * c2p + u_c2 * c3p);
  gl_FragColor = vec4(col, 1.0);
}`, 1),
];
