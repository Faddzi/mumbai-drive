import * as THREE from 'three';

// All textures are drawn in code, so the game needs no image downloads.

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c, repeat = true, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function noise(x, w, h, amount, seed, alpha = 1) {
  const r = rng(seed), img = x.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n; d[i + 3] = 255 * alpha;
  }
  x.putImageData(img, 0, 0);
}

export function asphalt() {
  const [c, x] = canvas(512, 512), r = rng(3);
  x.fillStyle = '#4d4b48'; x.fillRect(0, 0, 512, 512);
  // patches of newer and older tar
  for (let i = 0; i < 40; i++) {
    x.fillStyle = r() < 0.5 ? 'rgba(30,30,32,0.25)' : 'rgba(110,108,100,0.18)';
    x.beginPath(); x.ellipse(r() * 512, r() * 512, 20 + r() * 80, 10 + r() * 50, r() * 3, 0, 7); x.fill();
  }
  // oil stain down the middle of each lane
  const g = x.createLinearGradient(0, 0, 512, 0);
  g.addColorStop(0.2, 'rgba(0,0,0,0)'); g.addColorStop(0.25, 'rgba(20,20,20,0.18)'); g.addColorStop(0.3, 'rgba(0,0,0,0)');
  g.addColorStop(0.7, 'rgba(0,0,0,0)'); g.addColorStop(0.75, 'rgba(20,20,20,0.18)'); g.addColorStop(0.8, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  noise(x, 512, 512, 40, 11);
  // cracks
  x.strokeStyle = 'rgba(20,20,20,0.5)'; x.lineWidth = 1;
  for (let i = 0; i < 12; i++) {
    let px = r() * 512, py = r() * 512; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 6; k++) { px += (r() - 0.5) * 40; py += (r() - 0.5) * 40; x.lineTo(px, py); }
    x.stroke();
  }
  return tex(c);
}

// Mumbai-style interlocking paver blocks
export function pavement() {
  const [c, x] = canvas(256, 256), r = rng(5);
  x.fillStyle = '#7d7468'; x.fillRect(0, 0, 256, 256);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const shade = 120 + r() * 40;
    x.fillStyle = `rgb(${shade + 25},${shade + 2},${shade - 18})`;
    x.fillRect(i * 32 + 1 + (j % 2) * 16, j * 32 + 1, 30, 30);
  }
  noise(x, 256, 256, 30, 6);
  return tex(c);
}

// Black and yellow painted kerb stones
export function kerb() {
  const [c, x] = canvas(16, 128);
  for (let i = 0; i < 4; i++) { x.fillStyle = i % 2 ? '#1c1c1c' : '#e8c21c'; x.fillRect(0, i * 32, 16, 32); }
  noise(x, 16, 128, 30, 9);
  return tex(c);
}

export function zebra() {
  const [c, x] = canvas(256, 64);
  x.clearRect(0, 0, 256, 64);
  for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(240,240,235,0.92)'; x.fillRect(i * 32 + 4, 0, 20, 64); }
  return tex(c, false);
}

export function laneDash() {
  const [c, x] = canvas(16, 64);
  x.fillStyle = '#f0f0ea'; x.fillRect(5, 0, 6, 30);
  return tex(c);
}

export function ground() {
  const [c, x] = canvas(256, 256);
  x.fillStyle = '#6e6252'; x.fillRect(0, 0, 256, 256);
  noise(x, 256, 256, 35, 21);
  return tex(c);
}

export function grass() {
  const [c, x] = canvas(256, 256), r = rng(8);
  x.fillStyle = '#5f7f3e'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) { x.fillStyle = r() < 0.5 ? 'rgba(120,110,60,0.25)' : 'rgba(40,80,30,0.25)'; x.beginPath(); x.arc(r() * 256, r() * 256, 2 + r() * 10, 0, 7); x.fill(); }
  noise(x, 256, 256, 30, 4);
  return tex(c);
}

// Upper-floor facade: 4 bays x 2 storeys per tile (tile = 14 m wide, 7 m tall).
// White base so vertex colours tint the walls; windows stay dark.
export function facade(seed = 1) {
  const [c, x] = canvas(512, 256), r = rng(seed);
  const [ec, ex] = canvas(512, 256), er = rng(seed + 99);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, 512, 256);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 512, 256);
  noise(x, 512, 256, 18, seed + 1);
  for (let row = 0; row < 2; row++) {
    const y0 = row * 128;
    // floor band / cornice line
    x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, y0 + 120, 512, 8);
    x.fillStyle = 'rgba(255,255,255,0.6)'; x.fillRect(0, y0 + 118, 512, 3);
    for (let b = 0; b < 4; b++) {
      const x0 = b * 128 + 26, w = 76, h = 78, wy = y0 + 22;
      // window surround
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(x0 - 6, wy - 6, w + 12, h + 14);
      // glass with sky reflection gradient
      const g = x.createLinearGradient(0, wy, 0, wy + h);
      g.addColorStop(0, '#5b6b7c'); g.addColorStop(1, '#1d2530');
      x.fillStyle = g; x.fillRect(x0, wy, w, h);
      // lit window at night (warm tube light or yellow bulb), some with curtains
      const lit = er();
      if (lit < 0.45) {
        ex.fillStyle = lit < 0.15 ? '#cfe3ff' : lit < 0.35 ? '#ffc977' : '#ff9e5a';
        ex.globalAlpha = 0.55 + er() * 0.45; ex.fillRect(x0, wy, w, h); ex.globalAlpha = 1;
        ex.fillStyle = '#000'; ex.fillRect(x0 + w / 2 - 2, wy, 4, h); ex.fillRect(x0, wy + h * 0.35, w, 3);
      }
      // wooden frame and mullions
      x.fillStyle = '#e9e4da'; x.fillRect(x0 + w / 2 - 2, wy, 4, h); x.fillRect(x0, wy + h * 0.35, w, 3);
      // some shutters open / closed, some with curtains
      const k = r();
      if (k < 0.25) { x.fillStyle = '#5d7a6a'; x.fillRect(x0, wy, w, h); x.fillStyle = 'rgba(0,0,0,0.25)'; for (let s = 0; s < h; s += 6) x.fillRect(x0, wy + s, w, 2); }
      else if (k < 0.5) { x.fillStyle = ['#c9a14a', '#b5523b', '#e8e0c8'][Math.floor(r() * 3)]; x.globalAlpha = 0.7; x.fillRect(x0 + 2, wy + 2, w / 2 - 4, h - 4); x.globalAlpha = 1; }
      // sill
      x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(x0 - 8, wy + h + 2, w + 16, 6);
      // balcony railing on some bays
      if (r() < 0.3) { x.fillStyle = 'rgba(30,30,30,0.85)'; x.fillRect(x0 - 10, wy + h - 30, w + 20, 3); for (let s = 0; s < w + 20; s += 7) x.fillRect(x0 - 10 + s, wy + h - 30, 2, 34); }
      // window AC unit
      if (r() < 0.18) { x.fillStyle = '#d8d8d4'; x.fillRect(x0 + w - 28, wy + h - 20, 26, 18); x.fillStyle = '#888'; for (let s = 0; s < 18; s += 3) x.fillRect(x0 + w - 26, wy + h - 18 + s, 22, 1); }
    }
  }
  // monsoon streaks from the cornices
  for (let i = 0; i < 30; i++) {
    const sx = r() * 512, len = 20 + r() * 90, sy = r() * 256;
    const g = x.createLinearGradient(0, sy, 0, sy + len);
    g.addColorStop(0, 'rgba(40,40,30,0.25)'); g.addColorStop(1, 'rgba(40,40,30,0)');
    x.fillStyle = g; x.fillRect(sx, sy, 3 + r() * 6, len);
  }
  return { map: tex(c), emissive: tex(ec), normal: normalFrom(c, 3) };
}

// Ground floor shops: rolling shutters, signboards, arcades. Tile = 14 m wide, 4.5 m tall.
const SHOPS = ['SHARMA STORES', 'NEW IRANI CAFE', 'FORT BOOK DEPOT', 'JAI MEDICAL', 'ZEROX & PRINTS', 'SAI TAILORS', 'CHAI POINT', 'VISION OPTICIANS', 'MOBILE REPAIR', 'BOMBAY SWEETS', 'TRAVEL AGENT', 'PATEL HARDWARE', 'KHAU GALLI', 'SHAH TEXTILES', 'PAN & COLD DRINKS', 'STATIONERY MART'];
// Atlas of 4 rows, each a different street of shops (v = row / 4).
export function shopfront(seed = 1) {
  const [c, x] = canvas(512, 640), r = rng(seed * 7 + 3);
  const [ec, ex] = canvas(512, 640); ex.fillStyle = '#000'; ex.fillRect(0, 0, 512, 640);
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 512, 640);
  noise(x, 512, 640, 20, seed);
  for (let row = 0; row < 4; row++) for (let b = 0; b < 2; b++) {
    x.save(); x.translate(0, row * 160); ex.save(); ex.translate(0, row * 160);
    const x0 = b * 256 + 10, w = 236;
    const colors = ['#c0392b', '#1f5fa8', '#1d7a46', '#e0a020', '#7b2d8b', '#d35400'];
    const signCol = colors[Math.floor(r() * colors.length)];
    x.fillStyle = signCol; x.fillRect(x0, 8, w, 34);
    ex.fillStyle = signCol; ex.globalAlpha = 0.8; ex.fillRect(x0, 8, w, 34); ex.globalAlpha = 1;
    x.fillStyle = '#fff'; x.font = 'bold 22px sans-serif'; x.textAlign = 'center';
    x.fillText(SHOPS[Math.floor(r() * SHOPS.length)], x0 + w / 2, 33);
    if (r() < 0.45) {
      // shutter down
      x.fillStyle = '#9a9a96'; x.fillRect(x0, 46, w, 112);
      x.fillStyle = 'rgba(0,0,0,0.25)'; for (let s = 0; s < 112; s += 5) x.fillRect(x0, 46 + s, w, 1.5);
    } else {
      // open shop: dark interior with shelves and goods
      x.fillStyle = '#2a2420'; x.fillRect(x0, 46, w, 112);
      ex.fillStyle = '#a08050'; ex.fillRect(x0, 46, w, 112);
      for (let s = 0; s < 3; s++) {
        x.fillStyle = '#6b5236'; x.fillRect(x0 + 6, 60 + s * 32, w - 12, 3);
        for (let k = 0; k < 14; k++) { x.fillStyle = `hsl(${r() * 360},50%,${40 + r() * 25}%)`; x.fillRect(x0 + 10 + k * 16, 44 + s * 32, 10, 14); }
      }
      x.fillStyle = '#ffe9b0'; x.globalAlpha = 0.5; x.fillRect(x0 + w / 2 - 30, 46, 60, 4); x.globalAlpha = 1;
    }
    x.restore(); ex.restore();
  }
  return { map: tex(c), emissive: tex(ec), normal: normalFrom(c, 2) };
}

export function signTexture(lines, bg = '#f2c200', fg = '#111') {
  const [c, x] = canvas(512, 256);
  x.fillStyle = bg; x.fillRect(0, 0, 512, 256);
  x.strokeStyle = fg; x.lineWidth = 10; x.strokeRect(8, 8, 496, 240);
  x.fillStyle = fg; x.textAlign = 'center'; x.font = 'bold 50px sans-serif';
  lines.forEach((l, i) => x.fillText(l, 256, 80 + i * 64));
  return tex(c, false);
}

export function lightPool() {
  const [c, x] = canvas(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,214,150,0.9)'); g.addColorStop(0.4, 'rgba(255,190,120,0.35)'); g.addColorStop(1, 'rgba(255,170,100,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return tex(c, false);
}

// Normal map from a canvas: brighter pixels are treated as higher (walls), darker as recessed (windows).
export function normalFrom(src, strength = 2.5) {
  const w = src.width, h = src.height;
  const sd = src.getContext('2d').getImageData(0, 0, w, h).data;
  const [c, x] = canvas(w, h), out = x.createImageData(w, h), od = out.data;
  const L = (i, j) => { i = (i + w) % w; j = (j + h) % h; const k = (j * w + i) * 4; return (sd[k] * 0.3 + sd[k + 1] * 0.59 + sd[k + 2] * 0.11) / 255; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (L(i + 1, j) - L(i - 1, j)) * strength, dy = (L(i, j + 1) - L(i, j - 1)) * strength;
    let nx = -dx, ny = dy, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const k = (j * w + i) * 4;
    od[k] = (nx * 0.5 + 0.5) * 255; od[k + 1] = (ny * 0.5 + 0.5) * 255; od[k + 2] = (nz * 0.5 + 0.5) * 255; od[k + 3] = 255;
  }
  x.putImageData(out, 0, 0);
  return tex(c, true, false);
}

// Leaf cluster for tree crowns (transparent background).
export function leaves() {
  const [c, x] = canvas(256, 256), r = rng(17);
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 118;
    const px = 128 + Math.cos(a) * d, py = 128 + Math.sin(a) * d * 0.9;
    const g = 70 + r() * 70;
    x.fillStyle = `rgb(${30 + r() * 30},${g},${25 + r() * 25})`;
    x.beginPath(); x.ellipse(px, py, 4 + r() * 5, 2 + r() * 3, r() * 3, 0, 7); x.fill();
  }
  return tex(c, false);
}

export function blobShadow() {
  const [c, x] = canvas(128, 256);
  const g = x.createRadialGradient(64, 128, 10, 64, 128, 120);
  g.addColorStop(0, 'rgba(0,0,0,0.75)'); g.addColorStop(0.55, 'rgba(0,0,0,0.45)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.save(); x.scale(1, 1); x.fillRect(0, 0, 128, 256); x.restore();
  return tex(c, false);
}
