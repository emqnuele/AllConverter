// soft studio looks in the spirit of mockup tools: blurred light, glass, ribbons and landscapes, each one a small shader
import type { ShaderDef } from "./gl";

// u_p.w is the variation: it moves the shapes so one look gives many backgrounds
const BLOBS = `
vec3 blobs(vec2 uv, float seed, float soft) {
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  vec3 col = u_c0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = vec2(hash1(seed + fi * 3.17) * a, hash1(seed + fi * 7.71 + 1.3));
    c += 0.07 * vec2(sin(u_time * 0.31 + fi * 2.1), cos(u_time * 0.27 + fi * 1.7));
    float r = (0.28 + 0.38 * hash1(seed + fi * 1.37)) * u_scale * (0.55 + soft);
    float d = length(p - c) / r;
    vec3 cc = i == 0 ? u_c1 : i == 1 ? u_c2 : i == 2 ? u_c3 : mix(u_c1, u_c3, 0.5);
    col = mix(col, cc, exp(-d * d * 1.6) * 0.92);
  }
  return col;
}
`;

export const STUDIO_SHADERS: ShaderDef[] = [
  {
    id: "radiant",
    label: "Radiant",
    cat: "Radiant",
    colors: ["#f4f1ee", "#7b6cf6", "#c2185b", "#ffb36b"],
    params: [
      { label: "Softness", value: 0.55 },
      { label: "Grain", value: 0.3 },
      { label: "Glow", value: 0.4 },
      { label: "Variation", value: 0.21 },
    ],
    res: 0.5,
    frag: `${BLOBS}
void main() {
  vec2 uv = uv01();
  vec3 col = blobs(uv, u_p.w * 37.0, u_p.x);
  col += u_p.z * 0.25 * exp(-length(uv - vec2(0.3, 0.75)) * 3.0);
  col += grain(gl_FragCoord.xy) * 0.09 * u_p.y;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "cosmic",
    label: "Cosmic",
    cat: "Cosmic",
    colors: ["#06060a", "#3b1d8f", "#d04ed6", "#f4f6ff"],
    params: [
      { label: "Spread", value: 0.5 },
      { label: "Grain", value: 0.35 },
      { label: "Angle", value: 0.12 },
      { label: "Variation", value: 0.3 },
    ],
    res: 0.5,
    frag: `void main() {
  vec2 uv = uv01();
  vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
  p = rot(u_p.z * TAU - 0.7) * p;
  float w = 0.12 * sin(p.x * 2.3 + u_time * 0.2 + u_p.w * 20.0) + 0.06 * sin(p.x * 5.1 - u_time * 0.13);
  float band = (p.y - w + 0.15) / (u_scale * (0.4 + u_p.x));
  float leak = smoothstep(1.4, -0.6, band);
  vec3 col = u_c0;
  col = mix(col, u_c1, smoothstep(0.0, 0.6, leak));
  col = mix(col, u_c2, smoothstep(0.45, 0.85, leak));
  col = mix(col, u_c3, smoothstep(0.82, 1.0, leak));
  col *= 1.0 - 0.35 * smoothstep(0.4, 1.2, length(uv - 0.5));
  col += grain(gl_FragCoord.xy) * 0.1 * u_p.y;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "mystic",
    label: "Mystic",
    cat: "Mystic",
    colors: ["#ece9f7", "#5a4fd8", "#e58ab8", "#2b2470"],
    params: [
      { label: "Rings", value: 0.35 },
      { label: "Blur", value: 0.55 },
      { label: "Height", value: 0.45 },
      { label: "Variation", value: 0.1 },
    ],
    res: 0.5,
    frag: `void main() {
  vec2 p = centered();
  p.x += (u_p.w - 0.5) * 0.6;
  p.y += 0.2 + u_p.z * 0.6;
  float r = length(p * vec2(0.85, 1.0)) / u_scale;
  float n = 2.0 + u_p.x * 6.0;
  float soft = 0.2 + u_p.y * 0.8;
  float bands = 0.5 + 0.5 * cos(r * TAU * n - u_time * 0.4);
  bands = smoothstep(0.5 - soft * 0.5, 0.5 + soft * 0.5, bands);
  float env = smoothstep(1.15, 0.35, r) * smoothstep(0.05, 0.3, r);
  vec3 col = u_c0;
  col = mix(col, u_c1, bands * env);
  col = mix(col, u_c2, (1.0 - bands) * env * smoothstep(0.3, 1.0, r) * 0.8);
  col = mix(col, u_c3, bands * env * smoothstep(0.7, 0.2, r) * 0.5);
  col += grain(gl_FragCoord.xy) * 0.05;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "fluted",
    label: "Fluted glass",
    cat: "Glass",
    colors: ["#0c1640", "#3d6bff", "#b8c7ff", "#ff7a59"],
    params: [
      { label: "Flutes", value: 0.35 },
      { label: "Refraction", value: 0.6 },
      { label: "Angle", value: 0.0 },
      { label: "Variation", value: 0.42 },
    ],
    res: 0.6,
    frag: `${BLOBS}
void main() {
  vec2 uv = uv01();
  float ang = u_p.z * PI;
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 q = rot(ang) * ((uv - 0.5) * vec2(u_res.x / u_res.y, 1.0));
  float n = mix(10.0, 70.0, u_p.x) / u_scale;
  float f = fract(q.x * n + 0.5);
  // each flute is a little cylinder: it bends what is behind it towards its own centre
  float bend = (f - 0.5) * u_p.y * 0.35;
  vec2 s = uv + dir * bend * vec2(1.0, u_res.x / u_res.y) * 0.5;
  vec3 col = blobs(s, u_p.w * 37.0, 0.6);
  col *= 0.86 + 0.22 * sin(f * PI);
  col += 0.22 * smoothstep(0.86, 1.0, f) * (0.4 + 0.6 * u_p.y);
  col -= 0.08 * smoothstep(0.12, 0.0, f);
  col += grain(gl_FragCoord.xy) * 0.035;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "ribbed",
    label: "Ribbed waves",
    cat: "Glass",
    colors: ["#0b1030", "#7a8cff", "#dfe6ff", "#1c2a8a"],
    params: [
      { label: "Ribs", value: 0.5 },
      { label: "Wave", value: 0.6 },
      { label: "Shine", value: 0.6 },
      { label: "Variation", value: 0.3 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 p = centered() / u_scale;
  float t = u_time * 0.2;
  float warp = sin(p.y * 2.2 + t + u_p.w * 9.0) * 0.35 * u_p.y + sin(p.y * 4.3 - t * 1.3) * 0.12 * u_p.y;
  float n = mix(14.0, 60.0, u_p.x);
  float x = (p.x + warp) * n;
  float f = fract(x);
  float rib = sin(f * PI);
  float band = 0.5 + 0.5 * sin((p.x + warp) * 2.0 + p.y * 1.4 + u_p.w * 5.0);
  vec3 col = mix(u_c0, u_c1, band);
  col = mix(col, u_c3, smoothstep(0.6, 1.0, 1.0 - band) * 0.6);
  col *= 0.6 + 0.5 * rib;
  col += u_c2 * pow(rib, 18.0) * u_p.z * 0.9;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "chevron-glass",
    label: "Chevron glass",
    cat: "Glass",
    colors: ["#3a0a00", "#ff7a1a", "#ffd56b", "#ff3d00"],
    params: [
      { label: "Steps", value: 0.4 },
      { label: "Depth", value: 0.6 },
      { label: "Angle", value: 0.25 },
      { label: "Variation", value: 0.5 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 p = centered() / u_scale;
  p = rot(u_p.z * PI) * p;
  float n = mix(5.0, 22.0, u_p.x);
  float v = abs(p.x) * 0.9 + p.y;
  float f = fract(v * n);
  float steps = floor(v * n);
  float g = 0.5 + 0.5 * sin(steps * 0.35 + u_p.w * 10.0 + u_time * 0.3 + p.x * 1.5);
  vec3 col = mix(u_c0, u_c1, g);
  col = mix(col, u_c2, smoothstep(0.55, 1.0, g) * 0.8);
  col = mix(col, u_c3, smoothstep(0.4, 0.0, g) * 0.5);
  col *= 0.55 + 0.6 * pow(f, 0.6 + u_p.y);
  col += 0.3 * smoothstep(0.9, 1.0, f) * u_p.y;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "mesh",
    label: "Mesh",
    cat: "Gradient",
    colors: ["#ffd1e8", "#8e7dff", "#5ee7df", "#fff3b0"],
    params: [
      { label: "Warp", value: 0.5 },
      { label: "Grain", value: 0.25 },
      { label: "Contrast", value: 0.5 },
      { label: "Variation", value: 0.6 },
    ],
    res: 0.5,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  float s = u_p.w * 41.0;
  p += u_p.x * 0.25 * vec2(fbm(p * 1.5 / u_scale + s + u_time * 0.05), fbm(p * 1.5 / u_scale - s - u_time * 0.04)) - u_p.x * 0.12;
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    vec2 c = vec2(hash1(s + fi * 5.3) * a, hash1(s + fi * 9.1 + 2.0));
    c += 0.08 * vec2(sin(u_time * 0.2 + fi * 1.9), cos(u_time * 0.17 + fi * 2.3));
    float d = length(p - c);
    float w = 1.0 / pow(d + 0.05, 2.0 + u_p.z * 3.0);
    vec3 cc = i == 0 ? u_c0 : i == 1 ? u_c1 : i == 2 ? u_c2 : u_c3;
    acc += cc * w;
    wsum += w;
  }
  vec3 col = acc / wsum;
  col += grain(gl_FragCoord.xy) * 0.1 * u_p.y;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "silk-ribbons",
    label: "Ribbons",
    cat: "Desktop",
    colors: ["#e9eefb", "#3b82f6", "#a855f7", "#0f1d4a"],
    params: [
      { label: "Ribbons", value: 0.5 },
      { label: "Curve", value: 0.55 },
      { label: "Shine", value: 0.6 },
      { label: "Variation", value: 0.2 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 uv = uv01();
  vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0) / u_scale;
  float t = u_time * 0.15 + u_p.w * 12.0;
  vec3 col = u_c0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi > 2.0 + u_p.x * 4.0) break;
    float y = -0.55 + fi * 0.2 + 0.28 * u_p.y * sin(p.x * (1.4 + fi * 0.25) + t + fi * 1.3) + 0.1 * sin(p.x * 3.1 - t * 0.7 + fi);
    float d = p.y - y;
    float body = smoothstep(0.0, -0.005, d) * smoothstep(-0.5, -0.02, d);
    float shade = exp(-abs(d) * 9.0);
    vec3 cc = mix(u_c1, u_c2, fract(fi * 0.37 + 0.2));
    cc = mix(cc, u_c3, smoothstep(-0.25, -0.6, d));
    col = mix(col, cc, body);
    col += shade * body * u_p.z * 0.45;
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "tahoe-waves",
    label: "Desktop waves",
    cat: "Desktop",
    colors: ["#0b1e46", "#2563eb", "#60a5fa", "#e0f2fe"],
    params: [
      { label: "Layers", value: 0.6 },
      { label: "Height", value: 0.5 },
      { label: "Light", value: 0.6 },
      { label: "Variation", value: 0.35 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y) / u_scale;
  float t = u_time * 0.1 + u_p.w * 20.0;
  vec3 col = mix(u_c3, u_c2, uv.y);
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    if (fi > 2.0 + u_p.x * 5.0) break;
    float h = 0.75 - fi * 0.11 * (0.6 + u_p.y);
    float y = h + 0.07 * sin(p.x * (2.0 + fi * 0.4) + t + fi * 2.1) + 0.04 * sin(p.x * 4.7 - t * 1.3 + fi);
    float d = p.y - y;
    float in_ = smoothstep(0.004, -0.004, d);
    vec3 cc = mix(u_c2, u_c0, fi / 6.0);
    cc = mix(cc, u_c1, 0.5 + 0.5 * sin(fi * 1.7 + u_p.w * 4.0));
    cc *= 1.0 + u_p.z * 0.6 * exp(d * 14.0);
    col = mix(col, cc, in_);
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "folds",
    label: "Paper folds",
    cat: "Abstract",
    colors: ["#f5efe6", "#d8c8b4", "#8f7b6a", "#fffaf2"],
    params: [
      { label: "Folds", value: 0.5 },
      { label: "Depth", value: 0.6 },
      { label: "Light", value: 0.5 },
      { label: "Variation", value: 0.15 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 p = centered() / u_scale;
  float s = u_p.w * 30.0;
  float h = 0.0;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi > 2.0 + u_p.x * 4.0) break;
    float an = hash1(s + fi * 3.3) * TAU;
    vec2 n = vec2(cos(an), sin(an));
    float off = (hash1(s + fi * 7.1) - 0.5) * 1.2;
    h += abs(dot(p, n) - off) * (0.5 + hash1(s + fi));
  }
  vec2 e = vec2(0.002, 0.0);
  float l = 0.5 + 0.5 * sin(h * 3.0);
  float facet = fract(h * 1.5);
  vec3 col = mix(u_c1, u_c0, l);
  col = mix(col, u_c2, (1.0 - l) * u_p.y * 0.6);
  col += (u_c3 - col) * smoothstep(0.85, 1.0, facet) * u_p.z;
  col += grain(gl_FragCoord.xy) * 0.03;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "liquid-marble",
    label: "Marble",
    cat: "Abstract",
    colors: ["#0d0d12", "#f3f0ea", "#c7a25a", "#5b5f6e"],
    params: [
      { label: "Veins", value: 0.5 },
      { label: "Flow", value: 0.6 },
      { label: "Gold", value: 0.4 },
      { label: "Variation", value: 0.2 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 p = centered() * 2.5 / u_scale + u_p.w * 13.0;
  float t = u_time * 0.08;
  vec2 q = vec2(fbm(p + t), fbm(p + vec2(5.2, 1.3) - t));
  vec2 r = vec2(fbm(p + 4.0 * q * u_p.y + vec2(1.7, 9.2)), fbm(p + 4.0 * q * u_p.y + vec2(8.3, 2.8)));
  float f = fbm(p + 4.0 * r);
  float vein = 1.0 - smoothstep(0.0, 0.05 + 0.1 * u_p.x, abs(sin(f * 12.0)));
  vec3 col = mix(u_c0, u_c1, smoothstep(0.2, 0.9, f));
  col = mix(col, u_c3, smoothstep(0.55, 0.8, length(q)) * 0.5);
  col = mix(col, u_c2, vein * u_p.z);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "blobs3d",
    label: "Lava blobs",
    cat: "Abstract",
    colors: ["#120a2a", "#ff4fb8", "#7c5cff", "#ffd36e"],
    params: [
      { label: "Blobs", value: 0.6 },
      { label: "Gloss", value: 0.6 },
      { label: "Size", value: 0.5 },
      { label: "Variation", value: 0.4 },
    ],
    res: 0.5,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * a, uv.y);
  float s = u_p.w * 23.0;
  float field = 0.0;
  vec3 tint = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    if (fi > 2.0 + u_p.x * 6.0) break;
    vec2 c = vec2(hash1(s + fi * 1.9) * a, hash1(s + fi * 4.7));
    c += 0.12 * vec2(sin(u_time * 0.4 + fi * 2.7), cos(u_time * 0.33 + fi * 1.3));
    float r = (0.06 + 0.1 * hash1(s + fi * 8.1)) * (0.5 + u_p.z) * u_scale;
    float v = r * r / dot(p - c, p - c);
    field += v;
    tint += v * (i == 0 || i == 3 || i == 6 ? u_c1 : i == 1 || i == 4 || i == 7 ? u_c2 : u_c3);
  }
  vec3 col = u_c0;
  float m = smoothstep(0.9, 1.1, field);
  vec3 body = tint / max(field, 0.001);
  float rim = smoothstep(1.0, 3.0, field);
  body *= 0.55 + 0.6 * rim;
  body += pow(rim, 6.0) * u_p.y * 0.6;
  col = mix(col, body, m);
  col += body * 0.25 * smoothstep(0.2, 0.9, field) * (1.0 - m);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "grainy",
    label: "Grainy gradient",
    cat: "Gradient",
    colors: ["#ff6a3d", "#ff2e93", "#6b2bff", "#1a1446"],
    params: [
      { label: "Angle", value: 0.38 },
      { label: "Grain", value: 0.6 },
      { label: "Bend", value: 0.4 },
      { label: "Variation", value: 0.0 },
    ],
    res: 1.0,
    still: true,
    frag: `void main() {
  vec2 uv = uv01();
  vec2 p = (uv - 0.5) * vec2(u_res.x / u_res.y, 1.0);
  float an = u_p.x * TAU;
  float t = dot(p, vec2(cos(an), sin(an))) / u_scale + 0.5;
  t += u_p.z * 0.25 * sin(p.y * 3.0 + u_p.w * 10.0 + u_time * 0.2);
  vec3 col = ramp4(t);
  col += (hash(gl_FragCoord.xy) - 0.5) * 0.22 * u_p.y;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "dunes",
    label: "Dunes",
    cat: "Earth",
    colors: ["#f6c58f", "#d9773f", "#7a3522", "#ffe9cf"],
    params: [
      { label: "Ridges", value: 0.5 },
      { label: "Sun", value: 0.6 },
      { label: "Haze", value: 0.5 },
      { label: "Variation", value: 0.3 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  float x = uv.x * a / u_scale;
  float s = u_p.w * 17.0;
  vec3 col = mix(u_c0, u_c3, smoothstep(0.4, 1.0, uv.y));
  col += vec3(1.0, 0.9, 0.7) * u_p.y * 0.5 * exp(-length((uv - vec2(0.7, 0.75)) * vec2(a, 1.0)) * 6.0);
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi > 1.0 + u_p.x * 5.0) break;
    float base = 0.55 - fi * 0.1;
    float y = base + 0.08 * sin(x * (1.5 + fi * 0.5) + s + fi * 1.9 + u_time * 0.03) + 0.04 * fbm(vec2(x * 2.0 + fi, s));
    float d = uv.y - y;
    float crest = sin(x * (1.5 + fi * 0.5) + s + fi * 1.9 + u_time * 0.03 + 1.2);
    vec3 sand = mix(u_c1, u_c2, fi / 6.0);
    sand = mix(sand, u_c0, 0.35 * smoothstep(0.0, 1.0, crest) );
    sand = mix(sand, u_c3, u_p.z * (1.0 - fi / 6.0) * 0.35);
    col = mix(col, sand, smoothstep(0.003, -0.003, d));
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "horizon",
    label: "Ocean horizon",
    cat: "Earth",
    colors: ["#0f1b3d", "#f97362", "#ffd29d", "#1d3f6e"],
    params: [
      { label: "Horizon", value: 0.45 },
      { label: "Sun", value: 0.7 },
      { label: "Waves", value: 0.5 },
      { label: "Variation", value: 0.5 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  float hz = 0.25 + u_p.x * 0.5;
  vec2 sun = vec2(0.2 + u_p.w * 0.6, hz + 0.08);
  vec3 sky = mix(u_c2, u_c1, smoothstep(hz, hz + 0.35, uv.y));
  sky = mix(sky, u_c0, smoothstep(hz + 0.25, 1.0, uv.y));
  float ds = length((uv - sun) * vec2(a, 1.0));
  sky += vec3(1.0, 0.85, 0.6) * (smoothstep(0.06, 0.05, ds) + 0.35 * exp(-ds * 8.0)) * u_p.y;
  vec3 col = sky;
  if (uv.y < hz) {
    float depth = (hz - uv.y) / hz;
    vec3 sea = mix(mix(u_c1, u_c3, 0.6), u_c3, depth);
    float w = noise(vec2(uv.x * a * 40.0 / (0.2 + depth), uv.y * 300.0 / (0.3 + depth) + u_time * 0.5));
    float path = exp(-abs(uv.x * a - sun.x * a) * (6.0 - depth * 4.0));
    sea += vec3(1.0, 0.8, 0.55) * path * smoothstep(0.55, 0.9, w) * u_p.y * u_p.z * 1.5;
    sea += (w - 0.5) * 0.06 * u_p.z;
    col = sea;
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "peaks",
    label: "Misty peaks",
    cat: "Earth",
    colors: ["#dfe7ef", "#8aa2b8", "#2f4257", "#ffd7b0"],
    params: [
      { label: "Ranges", value: 0.6 },
      { label: "Rough", value: 0.6 },
      { label: "Mist", value: 0.6 },
      { label: "Variation", value: 0.25 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  float x = uv.x * a / u_scale;
  float s = u_p.w * 29.0;
  vec3 col = mix(u_c3, u_c0, smoothstep(0.3, 0.9, uv.y));
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    if (fi > 1.0 + u_p.x * 5.0) break;
    float base = 0.62 - fi * 0.09;
    float y = base + 0.18 * (fbm(vec2(x * (1.2 + fi * 0.3) + s + fi * 4.0 + u_time * 0.01, fi)) - 0.5) * (0.5 + u_p.y);
    vec3 m = mix(u_c1, u_c2, fi / 5.0);
    m = mix(m, u_c0, u_p.z * 0.35 * (1.0 - fi / 6.0));
    float mist = smoothstep(y - 0.12, y, uv.y) * u_p.z * 0.4;
    col = mix(col, m, smoothstep(0.002, -0.002, uv.y - y));
    col = mix(col, u_c0, mist * step(uv.y, y));
  }
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "clouds",
    label: "Clouds",
    cat: "Earth",
    colors: ["#5f9de0", "#bfe0ff", "#ffffff", "#ffd9c2"],
    params: [
      { label: "Cover", value: 0.5 },
      { label: "Softness", value: 0.5 },
      { label: "Warmth", value: 0.3 },
      { label: "Variation", value: 0.4 },
    ],
    res: 0.5,
    frag: `void main() {
  vec2 uv = uv01();
  vec2 p = centered() * 2.0 / u_scale + vec2(u_time * 0.03, 0.0) + u_p.w * 11.0;
  vec3 sky = mix(u_c1, u_c0, uv.y);
  sky = mix(sky, u_c3, u_p.z * (1.0 - uv.y) * 0.6);
  float c = fbm(p + fbm(p * 0.6) * 0.8);
  float cover = smoothstep(0.75 - u_p.x * 0.5, 0.75 - u_p.x * 0.5 + 0.15 + u_p.y * 0.3, c);
  vec3 cloud = mix(u_c2 * 0.82, u_c2, smoothstep(0.4, 0.9, fbm(p * 2.0 + 3.0)));
  gl_FragColor = vec4(mix(sky, cloud, cover), 1.0);
}`,
  },
  {
    id: "nebula",
    label: "Nebula",
    cat: "Cosmic",
    colors: ["#05030d", "#5b21b6", "#ec4899", "#7dd3fc"],
    params: [
      { label: "Density", value: 0.6 },
      { label: "Stars", value: 0.5 },
      { label: "Glow", value: 0.6 },
      { label: "Variation", value: 0.3 },
    ],
    res: 0.6,
    frag: `void main() {
  vec2 p = centered() * 2.0 / u_scale + u_p.w * 9.0;
  float t = u_time * 0.03;
  float n = fbm(p + fbm(p * 1.7 + t) * 1.5);
  float m = fbm(p * 2.3 - t + 4.0);
  vec3 col = u_c0;
  col = mix(col, u_c1, smoothstep(0.35, 0.8, n) * u_p.x * 1.4);
  col = mix(col, u_c2, smoothstep(0.55, 0.9, n * m * 1.6) * u_p.z);
  col += u_c3 * pow(smoothstep(0.5, 1.0, m), 3.0) * 0.5 * u_p.z;
  vec2 g = gl_FragCoord.xy / 2.0;
  float st = hash(floor(g));
  col += vec3(1.0) * step(1.0 - u_p.y * 0.012, st) * (0.6 + 0.4 * sin(u_time * 2.0 + st * 50.0));
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "spotlight-floor",
    label: "Studio spotlight",
    cat: "Studio",
    colors: ["#111214", "#3a3c42", "#d7d9de", "#7c7f87"],
    params: [
      { label: "Spot", value: 0.55 },
      { label: "Floor", value: 0.45 },
      { label: "Grain", value: 0.3 },
      { label: "Position", value: 0.5 },
    ],
    res: 0.5,
    still: true,
    frag: `void main() {
  vec2 uv = uv01();
  float a = u_res.x / u_res.y;
  vec2 c = vec2(u_p.w * a, 0.62);
  float d = length((uv - vec2(u_p.w, 0.62)) * vec2(a, 1.6)) / (u_scale * (0.4 + u_p.x));
  vec3 col = mix(u_c0, u_c1, exp(-d * d * 1.5));
  col = mix(col, u_c2, exp(-d * d * 5.0) * 0.6);
  float floorY = 0.18 + u_p.y * 0.3;
  col = mix(col, mix(col, u_c3, 0.25), smoothstep(floorY + 0.01, floorY - 0.01, uv.y));
  col += grain(gl_FragCoord.xy) * 0.06 * u_p.z;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    id: "infinity-cove",
    label: "Infinity cove",
    cat: "Studio",
    colors: ["#f4f2ef", "#d9d4cc", "#b8b0a5", "#ffffff"],
    params: [
      { label: "Curve", value: 0.5 },
      { label: "Light", value: 0.6 },
      { label: "Grain", value: 0.25 },
      { label: "Horizon", value: 0.4 },
    ],
    res: 0.5,
    still: true,
    frag: `void main() {
  vec2 uv = uv01();
  float h = 0.2 + u_p.w * 0.4;
  float y = uv.y - h;
  float wall = smoothstep(-0.1 - u_p.x * 0.2, 0.25, y);
  vec3 col = mix(u_c2, u_c1, smoothstep(-0.5, 0.0, y));
  col = mix(col, u_c0, wall);
  float a = u_res.x / u_res.y;
  col = mix(col, u_c3, exp(-length((uv - vec2(0.5, h + 0.3)) * vec2(a * 0.6, 1.0)) * 2.5) * u_p.y * 0.6);
  col += grain(gl_FragCoord.xy) * 0.05 * u_p.z;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
];
