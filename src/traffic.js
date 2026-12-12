import * as THREE from 'three';
import { sampleAt } from './roadgraph.js';

// AI traffic: cars, kaali-peeli taxis, BEST buses, motorbikes and delivery tempos.
// (No autorickshaws: they are not allowed to ply in South Mumbai.)
// They keep left, follow speed limits, stop at red lights and keep a gap to whatever is ahead.

const TYPES = {
  car: { len: 4.0, wid: 1.7, h: 1.45, speed: 0.95, accel: 2.2 },
  taxi: { len: 3.7, wid: 1.6, h: 1.55, speed: 0.9, accel: 1.8 },
  bus: { len: 11.5, wid: 2.5, h: 3.1, speed: 0.75, accel: 1.0 },
  bike: { len: 2.0, wid: 0.7, h: 1.3, speed: 1.0, accel: 3.0 },
  tempo: { len: 4.6, wid: 1.75, h: 2.3, speed: 0.75, accel: 1.4 },
};
const TEMPO_COLORS = [0xe8e8e8, 0x2f6fb5, 0x3c8a4a, 0xd8d2c0];
const CAR_COLORS = [0xf2f2f2, 0xd9d9d9, 0x2b2b2b, 0x9a9da3, 0x1e3f7a, 0x8a1c1c, 0x5a5f66, 0xe6e2d6, 0x30503a];

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

const shared = {};
function mats() {
  if (shared.glass) return shared;
  shared.glass = new THREE.MeshStandardMaterial({ color: 0x1a232b, roughness: 0.1, metalness: 0.3 });
  shared.dark = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.8 });
  shared.tyre = new THREE.CylinderGeometry(0.3, 0.3, 0.2, 12).rotateZ(Math.PI / 2);
  shared.taxiBody = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.4, metalness: 0.2 });
  shared.taxiTop = new THREE.MeshStandardMaterial({ color: 0xf2c200, roughness: 0.4 });
  shared.bus = new THREE.MeshStandardMaterial({ color: 0xb3201b, roughness: 0.5 });
  shared.busCream = new THREE.MeshStandardMaterial({ color: 0xe9dfc4, roughness: 0.6 });
  shared.rider = new THREE.MeshStandardMaterial({ color: 0x3b4a6b, roughness: 0.9 });
  shared.helmet = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.3 });
  shared.tail = new THREE.MeshStandardMaterial({ color: 0x5a0a0a, emissive: 0x300000 });
  shared.head = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0x222018 });
  return shared;
}

function box(w, h, d, m, x, y, z) { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); return b; }

function buildVehicle(type, color) {
  const M = mats(), g = new THREE.Group(), T = TYPES[type];
  const wheel = (x, z, r = 1) => { const w = new THREE.Mesh(M.tyre, M.dark); w.scale.setScalar(r); w.position.set(x, 0.3 * r, z); g.add(w); };
  if (type === 'bus') {
    g.add(box(T.wid, 1.2, T.len, M.bus, 0, 0.95, 0));
    g.add(box(T.wid - 0.02, 0.9, T.len - 0.4, M.glass, 0, 2.0, 0));
    g.add(box(T.wid, 0.5, T.len, M.busCream, 0, 2.7, 0));
    g.add(box(T.wid - 0.3, 0.1, T.len - 0.5, M.bus, 0, 3.0, 0));
    for (const z of [3.8, -3.8]) { wheel(1.1, z, 1.6); wheel(-1.1, z, 1.6); }
  } else if (type === 'bike') {
    g.add(box(0.25, 0.4, 1.7, new THREE.MeshStandardMaterial({ color, roughness: 0.4 }), 0, 0.65, 0));
    wheel(0, 0.7, 1); wheel(0, -0.7, 1);
    g.add(box(0.4, 0.6, 0.3, M.rider, 0, 1.15, -0.1));
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), M.helmet); h.position.set(0, 1.6, 0); g.add(h);
  } else if (type === 'tempo') {
    // small delivery truck: cab in front, tall cargo box behind
    const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.2 });
    const cargo = new THREE.MeshStandardMaterial({ color: 0xcfc7b0, roughness: 0.8 });
    g.add(box(T.wid, 1.05, 1.5, paint, 0, 1.0, T.len / 2 - 0.75));
    g.add(box(T.wid - 0.1, 0.5, 0.05, M.glass, 0, 1.3, T.len / 2 + 0.01));
    g.add(box(T.wid + 0.06, 1.7, T.len - 1.6, cargo, 0, 1.35, -0.75));
    g.add(box(T.wid, 0.25, T.len, M.dark, 0, 0.4, 0));
    for (const z of [T.len * 0.33, -T.len * 0.3]) { wheel(T.wid / 2 - 0.15, z); wheel(-T.wid / 2 + 0.15, z); }
  } else {
    const paint = type === 'taxi' ? M.taxiBody : new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.4 });
    g.add(box(T.wid, 0.6, T.len, paint, 0, 0.6, 0));
    g.add(box(T.wid - 0.12, 0.55, T.len * 0.52, M.glass, 0, 1.15, -0.1));
    g.add(box(T.wid - 0.1, 0.06, T.len * 0.48, type === 'taxi' ? M.taxiTop : paint, 0, 1.44, -0.1));
    if (type === 'taxi') g.add(box(T.wid + 0.02, 0.1, T.len, M.taxiTop, 0, 0.88, 0));
    for (const z of [T.len * 0.33, -T.len * 0.33]) { wheel(T.wid / 2 - 0.12, z); wheel(-T.wid / 2 + 0.12, z); }
  }
  for (const sx of type === 'bike' ? [0] : [-T.wid / 2 + 0.25, T.wid / 2 - 0.25]) {
    g.add(box(0.25, 0.12, 0.05, M.tail, sx, type === 'bus' ? 1.0 : 0.75, -T.len / 2 - 0.01));
    g.add(box(0.25, 0.12, 0.05, M.head, sx, type === 'bus' ? 1.0 : 0.7, T.len / 2 + 0.01));
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export class Traffic {
  constructor(graph, scene, count, avoid) {
    this.graph = graph; this.list = []; this.scene = scene;
    const r = rng(77);
    this.r = r;
    // on a big map, keep traffic within ~600 m of the player and move far-away vehicles back near them
    const near = graph.edgesNear ? graph.edgesNear(avoid.x, avoid.z, 600).filter(e => e.len > 40) : [];
    const mainEdges = near.length > 10 ? near : graph.edges.filter(e => e.len > 40);
    let tries = 0;
    while (this.list.length < count && tries++ < 2000) {
      const e = mainEdges[Math.floor(r() * mainEdges.length)];
      const k = r();
      const type = k < 0.12 && e.width >= 14 ? 'bus' : k < 0.4 ? 'taxi' : k < 0.58 ? 'bike' : k < 0.68 ? 'tempo' : 'car';
      const dir = e.oneway ? 1 : (r() < 0.5 ? 1 : -1);
      const s = 10 + r() * (e.len - 20);
      const v = { type, T: TYPES[type], edge: e, dir, s, v: 0, cruise: TYPES[type].speed * (0.85 + r() * 0.2),
        lane: e.oneway ? -(e.width / 2 - 2.2) + (r() < 0.3 ? 3.2 : 0) : -(e.width / 4 + (type === 'bike' ? 0.8 : 0)), mesh: null, x: 0, z: 0, heading: 0, init: false };
      this.place(v);
      if (Math.hypot(v.x - avoid.x, v.z - avoid.z) < 40) continue;
      if (this.list.some(o => Math.hypot(o.x - v.x, o.z - v.z) < 14)) continue;
      const cols = type === 'tempo' ? TEMPO_COLORS : CAR_COLORS;
      v.mesh = buildVehicle(type, cols[Math.floor(r() * cols.length)]);
      scene.add(v.mesh);
      this.list.push(v);
    }
    this.all = this.list.slice();
    this.honks = []; // vehicles that honked this frame: {x, z, type}
  }

  // how many vehicles are on the road (rush hour uses all of them)
  setActive(n) {
    n = Math.min(n, this.all.length);
    this.all.forEach((v, i) => { v.mesh.visible = i < n; });
    this.list = this.all.slice(0, n);
  }

  // speed breakers: store their position along each edge so drivers slow down for them
  addBreakers(breakers) {
    for (const b of breakers) {
      const loc = this.graph.locate(b.x, b.z, 8);
      if (!loc) continue;
      const e = loc.edge; (e.breakers = e.breakers || []).push(loc.s ?? loc.t * e.len);
    }
  }

  // world position from edge/s/dir/lane
  place(v) {
    const e = v.edge;
    const p = sampleAt(e.pts, e.cum, v.dir > 0 ? v.s : e.len - v.s);
    const fx = p.fx * v.dir, fz = p.fz * v.dir;
    // right vector of travel direction is (-fz, fx); lane is negative (left side)
    v.tx = p.x - fz * v.lane; v.tz = p.z + fx * v.lane;
    v.th = Math.atan2(fx, fz);
    if (!v.init) { v.x = v.tx; v.z = v.tz; v.heading = v.th; v.init = true; }
  }

  endNode(v) { return v.dir > 0 ? v.edge.b : v.edge.a; }

  // move a vehicle that is far from the player onto a road 250-550 m from them, out of sight
  recycle(v, player) {
    const cands = this.graph.edgesNear(player.x, player.z, 550).filter(e => e.len > 40);
    for (let k = 0; k < 8 && cands.length; k++) {
      const e = cands[Math.floor(this.r() * cands.length)];
      const s = 10 + this.r() * (e.len - 20);
      const dir = e.oneway ? 1 : (this.r() < 0.5 ? 1 : -1);
      const old = { edge: v.edge, s: v.s, dir: v.dir, init: v.init };
      Object.assign(v, { edge: e, s, dir, v: 0, init: false });
      v.lane = e.oneway ? -(e.width / 2 - 2.2) : -(e.width / 4 + (v.type === 'bike' ? 0.8 : 0));
      if (v.lane < -e.width / 2 + 1) v.lane = -e.width / 2 + 1.2;
      this.place(v);
      const d = Math.hypot(v.x - player.x, v.z - player.z);
      if (d > 250 && d < 600 && !this.list.some(o => o !== v && Math.hypot(o.x - v.x, o.z - v.z) < 14)) return;
      Object.assign(v, old); this.place(v);
    }
  }

  update(dt, player, lightFor, obstacles = [], rush = false) {
    const g = this.graph;
    this.honks.length = 0;
    this.recycleT = (this.recycleT || 0) + dt;
    if (this.recycleT > 0.5 && g.edgesNear) {
      this.recycleT = 0;
      for (const v of this.list) if (Math.hypot(v.x - player.x, v.z - player.z) > 750) { this.recycle(v, player); break; }
    }
    for (const v of this.list) {
      const e = v.edge, rem = e.len - v.s;
      let vmax = (e.limit / 3.6) * v.cruise;
      const node = this.endNode(v);
      // traffic signal ahead
      if (node.signal) {
        const ap = node.signal.approaches.find(a => a.edge === e && a.end === (v.dir > 0 ? 1 : 0));
        if (ap) {
          const light = lightFor(node.signal, ap.phase);
          const toLine = rem - ap.stopDist;
          const canStop = toLine > (v.v * v.v) / (2 * 4) + 1;
          if ((light === 'red' || (light === 'amber' && canStop)) && toLine > -1) {
            vmax = Math.min(vmax, Math.sqrt(Math.max(0, 2 * 3.5 * (toLine - 1.5))));
          }
        }
      } else if (node.degree >= 3 && rem < 18) vmax = Math.min(vmax, 7);
      // speed breakers ahead on this road: slow to a crawl
      if (e.breakers) for (const bs of e.breakers) {
        const ahead = (v.dir > 0 ? bs : e.len - bs) - v.s;
        if (ahead > -2 && ahead < 30) vmax = Math.min(vmax, 3 + Math.max(0, ahead) * 0.45);
      }
      // keep a gap to anything ahead (other vehicles and the player)
      const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
      const check = (ox, oz, oLen, oHeading, isPlayer) => {
        const dx = ox - v.x, dz = oz - v.z;
        const ahead = dx * fx + dz * fz;
        if (ahead <= 0 || ahead > 45) return;
        const lat = Math.abs(dx * -fz + dz * fx);
        if (isPlayer !== null && lat > (v.type === 'bike' ? 1.4 : 2.0)) return;
        if (isPlayer === false && Math.cos(oHeading - v.heading) < -0.2) return; // oncoming
        if (isPlayer === null && lat > 1.6 + v.T.wid / 2) return;
        const gap = ahead - (v.T.len + oLen) / 2;
        vmax = Math.min(vmax, Math.max(0, (gap - 2.5) * 0.9));
        if (isPlayer && gap < 6 && player.speed < 1) v.honk = (v.honk || 0) + dt;
        if (isPlayer) v.behindPlayer = true;
      };
      v.behindPlayer = false;
      for (const o of this.list) if (o !== v) check(o.x, o.z, o.T.len, o.heading, false);
      for (const o of obstacles) check(o.x, o.z, o.len, o.heading, null);
      check(player.x, player.z, player.len || 3.5, player.heading, true);
      if (!v.behindPlayer && v.honk > 0) v.honk = Math.max(0, v.honk - dt);
      // stuck behind you for a few seconds: they honk (and in rush hour Mumbai, they honk anyway)
      if (v.honk > (rush ? 1.5 : 3)) { v.honk = rush ? -2 : -4; this.honks.push({ x: v.x, z: v.z, type: v.type, atPlayer: true }); }
      else if (v.honk < 0) v.honk = Math.min(0, v.honk + dt);

      const acc = vmax > v.v ? v.T.accel : 6;
      v.v += Math.max(-acc * dt, Math.min(acc * dt, vmax - v.v));
      if (v.v < 0) v.v = 0;
      v.s += v.v * dt;
      if (v.s >= e.len) this.nextEdge(v);
      this.place(v);
      // smooth across junction corners
      const k = 1 - Math.exp(-dt * 6);
      v.x += (v.tx - v.x) * k; v.z += (v.tz - v.z) * k;
      let dh = v.th - v.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
      v.heading += dh * k;
      v.mesh.position.set(v.x, 0.12, v.z); v.mesh.rotation.y = v.heading;
    }
  }

  nextEdge(v) {
    const node = this.endNode(v), over = v.s - v.edge.len;
    const options = node.edges.filter(({ edge, end }) => edge !== v.edge && !(edge.oneway && end === 1) && edge.len > 15);
    let pick;
    if (options.length) pick = options[Math.floor(Math.random() * options.length)];
    else pick = { edge: v.edge, end: v.dir > 0 ? 1 : 0 }; // dead end (roadblock): turn around
    if (v.type === 'bus' && pick.edge.width < 14 && options.some(o => o.edge.width >= 14)) pick = options.find(o => o.edge.width >= 14);
    v.edge = pick.edge; v.dir = pick.end === 0 ? 1 : -1; v.s = Math.max(0, over);
    const e = v.edge;
    v.lane = e.oneway ? -(e.width / 2 - 2.2) : -(e.width / 4 + (v.type === 'bike' ? 0.8 : 0));
    if (v.lane < -e.width / 2 + 1) v.lane = -e.width / 2 + 1.2;
  }

  // circles for collision with the player car
  circles(v) {
    const fx = Math.sin(v.heading), fz = Math.cos(v.heading);
    const n = v.type === 'bus' ? 4 : v.type === 'bike' ? 1 : 2, r = v.type === 'bike' ? 0.6 : v.T.wid / 2;
    const out = [];
    for (let i = 0; i < n; i++) {
      const off = n === 1 ? 0 : (i / (n - 1) - 0.5) * (v.T.len - v.T.wid);
      out.push([v.x + fx * off, v.z + fz * off, r]);
    }
    return out;
  }
}
