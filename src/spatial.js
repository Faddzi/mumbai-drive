// Uniform grid of line segments for fast "what is near this point" lookups on a big map.
export class SegIndex {
  constructor(cell = 60) { this.cell = cell; this.map = new Map(); }
  key(i, j) { return i * 73856093 ^ j * 19349663; }
  add(ax, az, bx, bz, ref) {
    const c = this.cell, pad = 0;
    const i0 = Math.floor((Math.min(ax, bx) - pad) / c), i1 = Math.floor((Math.max(ax, bx) + pad) / c);
    const j0 = Math.floor((Math.min(az, bz) - pad) / c), j1 = Math.floor((Math.max(az, bz) + pad) / c);
    const item = [ax, az, bx, bz, ref];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = this.key(i, j); let l = this.map.get(k); if (!l) this.map.set(k, l = []); l.push(item);
    }
  }
  // calls fn(ax, az, bx, bz, ref) for segments in cells within r of (x, z); may repeat a segment
  near(x, z, r, fn) {
    const c = this.cell, i0 = Math.floor((x - r) / c), i1 = Math.floor((x + r) / c), j0 = Math.floor((z - r) / c), j1 = Math.floor((z + r) / c);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const l = this.map.get(this.key(i, j)); if (!l) continue;
      for (const s of l) if (fn(s[0], s[1], s[2], s[3], s[4]) === false) return;
    }
  }
}
export function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cz = az + dz * t;
  return [Math.hypot(px - cx, pz - cz), cx, cz, t];
}
