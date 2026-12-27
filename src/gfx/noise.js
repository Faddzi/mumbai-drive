// Procedural noise, used two ways:
//  - in JavaScript, to paint tileable textures (colour, height, roughness) at load time;
//  - in GLSL, to vary surfaces across the city in world space, so repeating textures don't show a pattern.

// ---- JavaScript: tileable gradient (Perlin-style) noise ----
function hash(i, j, seed) {
  let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);

// noise in [-1, 1] that repeats every `period` units in x and y
export function perlin(x, y, period, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const g = (i, j, dx, dy) => {
    const a = hash(((i % period) + period) % period, ((j % period) + period) % period, seed) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = fade(xf), v = fade(yf);
  const n00 = g(xi, yi, xf, yf), n10 = g(xi + 1, yi, xf - 1, yf), n01 = g(xi, yi + 1, xf, yf - 1), n11 = g(xi + 1, yi + 1, xf - 1, yf - 1);
  return (n00 + (n10 - n00) * u + (n01 - n00) * v + (n00 - n10 - n01 + n11) * u * v) * 1.414;
}

// fractal noise: `oct` layers, each twice as fine. Tileable over [0, size) when base divides size.
export function fbm(x, y, base, oct = 4, seed = 0) {
  let sum = 0, amp = 0.5, f = 1, norm = 0;
  for (let o = 0; o < oct; o++) {
    sum += amp * perlin(x * base * f, y * base * f, base * f, seed + o * 17);
    norm += amp; amp *= 0.5; f *= 2;
  }
  return sum / norm;
}

// fill a w x h Float32Array with fbm in roughly [0, 1]
export function fbmField(w, h, base, oct, seed) {
  const out = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = 0.5 + 0.5 * fbm(i / w, j / h, base, oct, seed);
  return out;
}

// ---- GLSL: cheap value noise and fbm on world-space positions ----
export const GLSL_NOISE = /* glsl */`
float md_hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float md_vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(md_hash(i), md_hash(i + vec2(1.0, 0.0)), u.x), mix(md_hash(i + vec2(0.0, 1.0)), md_hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float md_fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 3; i++) { s += a * md_vnoise(p); p *= 2.03; a *= 0.5; } return s / 0.875; }
`;
