import * as THREE from 'three';
import { fbmField, perlin } from './noise.js';

// Road, pavement and ground materials painted from procedural noise at load time:
// a colour map, a normal map (from a height field) and a roughness map for each.
// The roughness map's red channel also holds a "puddle" mask: low spots that fill with water in the rain.
// Texture size follows the graphics level: 256 px on Low, 512 on High, 1024 on Ultra.

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function toTexture(w, h, fill, srgb) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), img = x.createImageData(w, h);
  fill(img.data);
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// normal map from a tileable height field (strength: how bumpy)
function normalMap(hgt, w, h, strength) {
  return toTexture(w, h, d => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const H = (a, b) => hgt[((b + h) % h) * w + ((a + w) % w)];
      const dx = (H(i + 1, j) - H(i - 1, j)) * strength, dy = (H(i, j + 1) - H(i, j - 1)) * strength;
      const l = Math.hypot(dx, dy, 1), k = (j * w + i) * 4;
      d[k] = (-dx / l * 0.5 + 0.5) * 255; d[k + 1] = (dy / l * 0.5 + 0.5) * 255; d[k + 2] = (1 / l * 0.5 + 0.5) * 255; d[k + 3] = 255;
    }
  }, false);
}

// rough: roughness 0..1 (green channel, as three.js reads it); puddle: 0..1 (red channel)
function roughMap(rough, puddle, w, h) {
  return toTexture(w, h, d => {
    for (let k = 0; k < w * h; k++) { d[k * 4] = puddle[k] * 255; d[k * 4 + 1] = rough[k] * 255; d[k * 4 + 2] = 0; d[k * 4 + 3] = 255; }
  }, false);
}

function colourMap(rgb, w, h) {
  return toTexture(w, h, d => { for (let k = 0; k < w * h; k++) { d[k * 4] = rgb[k * 3]; d[k * 4 + 1] = rgb[k * 3 + 1]; d[k * 4 + 2] = rgb[k * 3 + 2]; d[k * 4 + 3] = 255; } }, true);
}

// fine grain: independent random per pixel (stones in the tar)
function grain(w, h, seed) { const r = rng(seed), out = new Float32Array(w * h); for (let k = 0; k < out.length; k++) out[k] = r(); return out; }

// thin dark cracks drawn as random walks into a height field
function cracks(hgt, w, h, n, seed, depth = 0.5) {
  const r = rng(seed), mask = new Float32Array(w * h);
  for (let c = 0; c < n; c++) {
    let x = r() * w, y = r() * h, a = r() * Math.PI * 2;
    const len = (0.15 + r() * 0.35) * w;
    for (let s = 0; s < len; s++) {
      a += (r() - 0.5) * 0.6; x += Math.cos(a); y += Math.sin(a);
      const i = ((Math.floor(x) % w) + w) % w, j = ((Math.floor(y) % h) + h) % h, k = j * w + i;
      hgt[k] -= depth; mask[k] = 1;
      if (r() < 0.03) { // branch
        let bx = x, by = y, ba = a + (r() < 0.5 ? 1 : -1) * (0.6 + r());
        for (let t = 0; t < 12 + r() * 20; t++) { ba += (r() - 0.5) * 0.5; bx += Math.cos(ba); by += Math.sin(ba); const bi = ((Math.floor(bx) % w) + w) % w, bj = ((Math.floor(by) % h) + h) % h; hgt[bj * w + bi] -= depth * 0.7; mask[bj * w + bi] = 0.7; }
      }
    }
  }
  return mask;
}

export function asphalt(size) {
  const w = size, h = size, N = w * h;
  const low = fbmField(w, h, 3, 4, 101);          // large patches of newer and older tar
  const mid = fbmField(w, h, 12, 3, 202);         // wear and stains
  const stones = grain(w, h, 303);
  const hgt = new Float32Array(N);
  for (let k = 0; k < N; k++) hgt[k] = stones[k] * 0.45 + mid[k] * 0.6;
  const crack = cracks(hgt, w, h, Math.round(size / 40), 404);
  const puddleBase = fbmField(w, h, 2, 3, 505);
  const rgb = new Uint8ClampedArray(N * 3), rough = new Float32Array(N), puddle = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const patch = smooth(0.42, 0.62, low[k]);       // 1 = fresh dark tar
    let g = 78 - patch * 22 + (mid[k] - 0.5) * 26;
    const st = stones[k];
    if (st > 0.86) g += (st - 0.86) * 260;          // light aggregate stones
    else if (st < 0.08) g -= 14;
    g -= crack[k] * 30;
    const warm = (low[k] - 0.5) * 6;
    rgb[k * 3] = g + 2 + warm; rgb[k * 3 + 1] = g + warm * 0.5; rgb[k * 3 + 2] = g - 3;
    rough[k] = clamp01(0.92 - patch * 0.14 - smooth(0.6, 0.9, mid[k]) * 0.12 + crack[k] * 0.05);
    puddle[k] = smooth(0.58, 0.72, puddleBase[k]) * (1 - crack[k] * 0.5);
    hgt[k] -= puddle[k] * 0.4; // puddles sit in dips
  }
  return { map: colourMap(rgb, w, h), normal: normalMap(hgt, w, h, size / 128), rough: roughMap(rough, puddle, w, h) };
}

// Mumbai-style interlocking paver blocks, slightly uneven, with dark gaps
export function pavement(size) {
  const w = size, h = size, N = w * h, cells = 8, cs = w / cells, r = rng(55);
  const tint = [], tilt = [];
  for (let k = 0; k < cells * cells * 2; k++) { tint.push(r()); tilt.push([(r() - 0.5) * 0.3, (r() - 0.5) * 0.3]); }
  const dirt = fbmField(w, h, 4, 4, 66), speck = grain(w, h, 77), puddleBase = fbmField(w, h, 2, 3, 88);
  const rgb = new Uint8ClampedArray(N * 3), hgt = new Float32Array(N), rough = new Float32Array(N), puddle = new Float32Array(N);
  const gap = Math.max(1, cs * 0.06);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, row = Math.floor(j / cs), off = (row % 2) * cs / 2;
    const ci = Math.floor(((i + off) % w) / cs), u = ((i + off) % cs) / cs, v = (j % cs) / cs;
    const edge = Math.min(u, 1 - u, v, 1 - v) * cs;
    const inGap = edge < gap, bevel = smooth(gap, gap * 2.5, edge);
    const id = row * cells + ci, t = tint[id % tint.length], [tx, ty] = tilt[id % tilt.length];
    let base = 150 + t * 40 + (dirt[k] - 0.5) * 50 + (speck[k] - 0.5) * 18;
    if (inGap) base = 70 + dirt[k] * 30;
    rgb[k * 3] = base + 22; rgb[k * 3 + 1] = base + 2; rgb[k * 3 + 2] = base - 20;
    hgt[k] = inGap ? 0 : 0.6 * bevel + tx * u + ty * v + speck[k] * 0.08;
    rough[k] = inGap ? 1 : clamp01(0.88 - dirt[k] * 0.1);
    puddle[k] = smooth(0.6, 0.75, puddleBase[k]);
  }
  return { map: colourMap(rgb, w, h), normal: normalMap(hgt, w, h, size / 96), rough: roughMap(rough, puddle, w, h) };
}

// Packed earth with pebbles, for open ground
export function ground(size) {
  const w = size, h = size, N = w * h;
  const a = fbmField(w, h, 4, 5, 9), b = fbmField(w, h, 16, 3, 10), s = grain(w, h, 11);
  const rgb = new Uint8ClampedArray(N * 3), hgt = new Float32Array(N), rough = new Float32Array(N), puddle = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const g = 92 + (a[k] - 0.5) * 50 + (b[k] - 0.5) * 24, peb = s[k] > 0.93 ? 25 : 0;
    rgb[k * 3] = g + 18 + peb; rgb[k * 3 + 1] = g + 6 + peb; rgb[k * 3 + 2] = g - 10 + peb;
    hgt[k] = a[k] * 0.6 + b[k] * 0.4 + (s[k] > 0.93 ? 0.4 : 0);
    rough[k] = 0.97; puddle[k] = smooth(0.62, 0.78, a[k]);
  }
  return { map: colourMap(rgb, w, h), normal: normalMap(hgt, w, h, size / 64), rough: roughMap(rough, puddle, w, h) };
}

// Maidan grass: patches of green and dry, fine blades
export function grass(size) {
  const w = size, h = size, N = w * h;
  const a = fbmField(w, h, 3, 4, 12), b = fbmField(w, h, 24, 2, 13), s = grain(w, h, 14);
  const rgb = new Uint8ClampedArray(N * 3), hgt = new Float32Array(N), rough = new Float32Array(N), puddle = new Float32Array(N);
  for (let k = 0; k < N; k++) {
    const dry = smooth(0.5, 0.7, a[k]), bl = (s[k] - 0.5) * 30 + (b[k] - 0.5) * 30;
    rgb[k * 3] = 78 + dry * 60 + bl * 0.6; rgb[k * 3 + 1] = 112 + dry * 20 + bl; rgb[k * 3 + 2] = 48 + dry * 10 + bl * 0.3;
    hgt[k] = s[k] * 0.5 + b[k] * 0.5; rough[k] = 0.95; puddle[k] = 0;
  }
  return { map: colourMap(rgb, w, h), normal: normalMap(hgt, w, h, size / 80), rough: roughMap(rough, puddle, w, h) };
}

// Black and yellow painted kerb stones, chipped
export function kerb(size) {
  const w = Math.max(16, size / 16), h = Math.max(128, size / 2), N = w * h;
  const d = fbmField(w, h, 4, 3, 15), s = grain(w, h, 16);
  const rgb = new Uint8ClampedArray(N * 3), hgt = new Float32Array(N), rough = new Float32Array(N), puddle = new Float32Array(N);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, yellow = Math.floor(j / (h / 4)) % 2 === 0, chip = s[k] > 0.97 || d[k] > 0.72;
    let c = yellow ? [228, 190, 30] : [30, 30, 30];
    if (chip) c = [150, 145, 135];
    const dirt = (d[k] - 0.5) * 40;
    rgb[k * 3] = c[0] + dirt; rgb[k * 3 + 1] = c[1] + dirt; rgb[k * 3 + 2] = c[2] + dirt * 0.5;
    const seam = (j % (h / 4)) < 1;
    hgt[k] = seam ? 0 : 0.5 + d[k] * 0.3 - (chip ? 0.3 : 0); rough[k] = chip ? 0.95 : 0.7; puddle[k] = 0;
  }
  return { map: colourMap(rgb, w, h), normal: normalMap(hgt, w, h, 3), rough: roughMap(rough, puddle, w, h) };
}

// roughness map from an existing colour canvas: dark parts (window glass) are glossy, walls are rough
export function roughFromCanvas(canvas, wall = 0.88, dark = 0.18) {
  const w = canvas.width, h = canvas.height, sd = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const rough = new Float32Array(w * h), puddle = new Float32Array(w * h);
  for (let k = 0; k < w * h; k++) { const L = (sd[k * 4] * 0.3 + sd[k * 4 + 1] * 0.59 + sd[k * 4 + 2] * 0.11) / 255; rough[k] = dark + (wall - dark) * smooth(0.18, 0.45, L); }
  return roughMap(rough, puddle, w, h);
}

// same repeat on every map of a set (each map has its own UV transform in three.js)
export function setRepeat(set, x, y) { for (const k of ['map', 'normal', 'rough']) if (set[k]) set[k].repeat.set(x, y); return set; }
export { perlin };
