// Road network: junction nodes, edges between them, speed limits and traffic signals.

import { SegIndex } from './spatial.js';
const pkey = p => Math.round(p[0] / 1.5) + ',' + Math.round(p[1] / 1.5);

function polyLength(pts) { let l = 0; for (let i = 1; i < pts.length; i++) l += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return l; }

// Point and direction at distance s along a polyline.
export function sampleAt(pts, cum, s) {
  s = Math.max(0, Math.min(cum[cum.length - 1], s));
  let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
  const t = (s - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
  const a = pts[i - 1], b = pts[i];
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return { x: a[0] + dx * t, z: a[1] + dz * t, fx: dx / l, fz: dz / l };
}

export class RoadGraph {
  constructor(roads) {
    this.nodes = [];  // {x, z, edges: [{edge, end: 0|1}], signal}
    this.edges = [];  // {pts, cum, len, width, oneway, name, limit, a, b}
    // points are matched on a 1.5 m grid (hash), so this stays fast with thousands of roads
    const byKey = new Map();
    const nodeAt = (p) => {
      const k = pkey(p);
      let n = byKey.get(k);
      if (!n) { n = { id: this.nodes.length, x: p[0], z: p[1], edges: [] }; this.nodes.push(n); byKey.set(k, n); }
      return n;
    };
    // a point is a junction if another road passes through it
    const users = new Map();
    roads.forEach((r, ri) => { for (const q of r.pts) { const k = pkey(q); let u = users.get(k); if (!u) users.set(k, u = new Set()); u.add(ri); } });
    const isJunction = (p, self) => users.get(pkey(p)).size > 1;
    for (const r of roads) {
      let cur = [r.pts[0]];
      let start = nodeAt(r.pts[0]);
      for (let i = 1; i < r.pts.length; i++) {
        cur.push(r.pts[i]);
        const last = i === r.pts.length - 1;
        if (last || isJunction(r.pts[i], r)) {
          const end = nodeAt(r.pts[i]);
          this.addEdge(cur, r, start, end);
          cur = [r.pts[i]]; start = end;
        }
      }
    }
    for (const n of this.nodes) n.degree = n.edges.length;
    this.index = new SegIndex(60);
    for (const e of this.edges) for (let i = 1; i < e.pts.length; i++) this.index.add(e.pts[i - 1][0], e.pts[i - 1][1], e.pts[i][0], e.pts[i][1], [e, i]);
    this.buildSignals();
  }

  addEdge(pts, r, a, b) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const e = { id: this.edges.length, pts: pts.slice(), cum, len: cum[cum.length - 1], width: r.width, oneway: !!r.oneway, name: r.name,
      limit: r.width >= 16 ? 50 : r.width >= 12 ? 40 : 25, a, b };
    if (e.len < 1) return;
    this.edges.push(e);
    a.edges.push({ edge: e, end: 0 });
    b.edges.push({ edge: e, end: 1 });
  }

  // Direction of travel leaving node n along edge e (unit vector).
  leaveDir(n, e) {
    const fromA = e.a === n;
    const s = sampleAt(e.pts, e.cum, fromA ? 2 : e.len - 2);
    return fromA ? [s.fx, s.fz] : [-s.fx, -s.fz];
  }

  // Signals at busy junctions: 3+ roads meeting, none of them a one-way ring.
  buildSignals() {
    this.signals = [];
    for (const n of this.nodes) {
      if (n.edges.length < 3) continue;
      if (n.edges.some(({ edge }) => edge.oneway && edge.name.includes('Circle'))) continue;
      if (!n.edges.some(({ edge }) => edge.width >= 14)) continue;
      // approaches = edges that can drive INTO this node
      const approaches = [];
      for (const { edge, end } of n.edges) {
        if (edge.oneway && end === 0) continue; // one-way leaving this node
        const [dx, dz] = this.leaveDir(n, edge); // pointing away from node
        approaches.push({ edge, end, dir: [dx, dz], angle: Math.atan2(dx, dz) });
      }
      if (approaches.length < 2) continue;
      // two phases: approaches roughly in line with the first one, and the rest
      const ref = approaches[0].dir;
      for (const ap of approaches) ap.phase = Math.abs(ap.dir[0] * ref[0] + ap.dir[1] * ref[1]) > 0.7 ? 0 : 1;
      if (!approaches.some(a => a.phase === 1)) approaches.forEach((a, i) => (a.phase = i % 2));
      const maxW = Math.max(...n.edges.map(({ edge }) => edge.width));
      for (const ap of approaches) ap.stopDist = maxW / 2 + 11; // stop line distance from node centre
      const sig = { node: n, approaches, t: Math.random() * 46 };
      n.signal = sig;
      this.signals.push(sig);
    }
  }

  // Cycle: phase 0 green 20 s, amber 3 s, all red 2 s, phase 1 green 18 s, amber 3 s, all red 2 s (48 s total)
  update(dt) { for (const s of this.signals) s.t = (s.t + dt) % 48; }

  lightFor(sig, phase) {
    const t = sig.t;
    if (phase === 0) return t < 20 ? 'green' : t < 23 ? 'amber' : 'red';
    if (t < 25) return 'red';
    return t < 43 ? 'green' : t < 46 ? 'amber' : 'red';
  }

  // Closest edge to a point: {edge, s, lateral (+ = right of edge direction), dist, dir}
  locate(x, z, maxDist = 30) {
    let best = null;
    this.index.near(x, z, maxDist, (ax, az, bx, bz, [e, i]) => {
      {
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        let t = ((x - ax) * dx + (z - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
        const cx = ax + dx * t, cz = az + dz * t, d = Math.hypot(x - cx, z - cz);
        if (d < maxDist && (!best || d < best.dist)) {
          const l = Math.sqrt(l2), fx = dx / l, fz = dz / l;
          // right-hand side of direction (fx,fz) is (-fz, fx)
          const lateral = (x - cx) * -fz + (z - cz) * fx;
          best = { edge: e, s: e.cum[i - 1] + t * l, lateral, dist: d, dir: [fx, fz] };
        }
      }
    });
    return best;
  }

  // edges with any part between rMin and rMax of (x, z)
  edgesNear(x, z, rMax) {
    const out = new Set();
    this.index.near(x, z, rMax, (ax, az, bx, bz, [e]) => { out.add(e); });
    return [...out];
  }
}
