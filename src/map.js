import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import * as SF from './gfx/surfaces.js';
import { enhance } from './gfx/enhance.js';
import { SegIndex } from './spatial.js';

// Seeded random so the city looks the same every time.
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

function distToSeg(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + dx * t, cz = az + dz * t;
  return [Math.hypot(px - cx, pz - cz), cx, cz];
}

function pointInPoly(x, z, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Ribbon along a polyline at height y. UV: u = metres across, v = metres along.
function ribbon(pts, width, y, offset = 0) {
  const pos = [], uv = [], idx = [];
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], prev = pts[i - 1], next = pts[i + 1];
    let dx = 0, dz = 0;
    if (prev) { const l = Math.hypot(p[0] - prev[0], p[1] - prev[1]) || 1; dx += (p[0] - prev[0]) / l; dz += (p[1] - prev[1]) / l; }
    if (next) { const l = Math.hypot(next[0] - p[0], next[1] - p[1]) || 1; dx += (next[0] - p[0]) / l; dz += (next[1] - p[1]) / l; }
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const nx = -dz, nz = dx;
    if (prev) dist += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    const cx = p[0] + nx * offset, cz = p[1] + nz * offset;
    pos.push(cx + nx * width / 2, y, cz + nz * width / 2, cx - nx * width / 2, y, cz - nz * width / 2);
    uv.push(0, dist, width, dist);
    if (i > 0) { const a = (i - 1) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class CityMap {
  constructor(data, scene, { mobile = false, tier = 'high' } = {}) {
    this.data = data;
    this.tier = tier; this.texSize = tier === 'ultra' ? 1024 : tier === 'high' ? 512 : 256;
    this.roadMeshes = []; // road surfaces, hidden while the planar reflection is drawn
    this.walls = [];       // collision segments [ax, az, bx, bz]
    this.circles = [];     // collision circles [x, z, r]
    this.mats = {};
    this.lampSpots = [];   // [x, z] of each lamp head
    this.group = new THREE.Group();
    scene.add(this.group);
    this.mobile = mobile;
    // spatial indexes so lookups stay fast on the full city
    this.roadIndex = new SegIndex(50);
    data.ROADS.forEach(r => { for (let i = 1; i < r.pts.length; i++) this.roadIndex.add(r.pts[i - 1][0], r.pts[i - 1][1], r.pts[i][0], r.pts[i][1], r); });
    this.coastIndex = null;
    if (data.COAST && data.COAST.length) {
      this.coastIndex = new SegIndex(150);
      for (const c of data.COAST) for (let i = 1; i < c.length; i++) this.coastIndex.add(c[i - 1][0], c[i - 1][1], c[i][0], c[i][1], null);
    }
    this.buildGround();
    this.buildRoads();
    this.buildParks();
    this.buildBuildings(mobile);
    this.buildLandmarks();
    this.buildStreetDetails();
    this.buildBreakers();
    this.buildRoadblocks();
    this.buildBoundary();
    this.buildGrid();
  }

  buildGround() {
    if (this.coastIndex) return this.buildGroundAndSea();
    const b = this.data.BOUNDS;
    const W = b.maxX - b.minX + 1600, D = b.maxZ - b.minZ + 1600;
    const g = new THREE.PlaneGeometry(W, D);
    g.rotateX(-Math.PI / 2);
    const gs = SF.setRepeat(SF.ground(this.texSize), W / 6, D / 6);
    const m = new THREE.Mesh(g, this.groundMat(gs));
    m.position.set((b.minX + b.maxX) / 2, 0, (b.minZ + b.maxZ) / 2);
    m.receiveShadow = true;
    this.group.add(m);
  }

  // Merge geometries into one mesh per 500 m square, so far-away parts of the city can be skipped.
  chunked(geos, mat, setup, parent = this.group) {
    const S = 500, buckets = new Map();
    for (const g of geos) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      const c = g.boundingSphere.center, k = Math.floor(c.x / S) + ',' + Math.floor(c.z / S);
      let a = buckets.get(k); if (!a) buckets.set(k, a = []); a.push(g);
    }
    const out = [];
    for (const a of buckets.values()) {
      const m = new THREE.Mesh(mergeGeometries(a), mat);
      m.geometry.computeBoundingSphere();
      if (setup) setup(m);
      parent.add(m); out.push(m);
      (this.chunks = this.chunks || []).push(m);
    }
    return out;
  }

  // hide chunks that are well beyond the view distance
  cullChunks(x, z) {
    const R = this.viewDist + 250;
    for (const m of this.chunks || []) { const bs = m.geometry.boundingSphere; m.visible = Math.hypot(bs.center.x - x, bs.center.z - z) - bs.radius < R; }
  }

  groundMat(gs) {
    return enhance(new THREE.MeshStandardMaterial({ map: gs.map, normalMap: gs.normal, roughnessMap: gs.rough, roughness: 1 }), { macro: [0.015, 0.22], puddles: true });
  }

  buildGroundAndSea() {
    const b = this.data.BOUNDS, cell = 10, M = 1200;
    // water everywhere, a little below the land
    const wg = new THREE.PlaneGeometry(b.maxX - b.minX + 2 * M, b.maxZ - b.minZ + 2 * M); wg.rotateX(-Math.PI / 2);
    this.mats.water = new THREE.MeshStandardMaterial({ color: 0x2c5566, roughness: 0.15, metalness: 0.3 });
    const water = new THREE.Mesh(wg, this.mats.water); water.position.set((b.minX + b.maxX) / 2, -0.6, (b.minZ + b.maxZ) / 2); this.group.add(water);
    // land: rows of 10 m cells, merged into runs
    const pos = [], uv = [];
    const nx = Math.ceil((b.maxX - b.minX) / cell), nz = Math.ceil((b.maxZ - b.minZ) / cell);
    this.seaMask = new Uint8Array(nx * nz); this.maskN = [nx, nz, cell];
    for (let j = 0; j < nz; j++) {
      let run = -1;
      const z0 = b.minZ + j * cell, z1 = z0 + cell;
      for (let i = 0; i <= nx; i++) {
        const cxm = b.minX + (i + 0.5) * cell, czm = z0 + cell / 2;
        // docks and reclaimed land: anything close to a road is land even if the coastline test says sea
        const land = i < nx && (!this.inSea(cxm, czm) || this.roadDist(cxm, czm, 45) < 45);
        if (i < nx && !land) this.seaMask[j * nx + i] = 1;
        if (land && run < 0) run = i;
        if (!land && run >= 0) {
          const x0 = b.minX + run * cell, x1 = b.minX + i * cell;
          pos.push(x0, 0, z0, x0, 0, z1, x1, 0, z1, x0, 0, z0, x1, 0, z1, x1, 0, z0);
          uv.push(x0, z0, x0, z1, x1, z1, x0, z0, x1, z1, x1, z0);
          run = -1;
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv.map(v => v / 6), 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.groundMat(SF.ground(this.texSize)));
    m.receiveShadow = true; this.group.add(m);
    // sea wall along the coast so cars can't drive into the water
    // (split into short pieces, leaving gaps where a road runs over the coastline: piers, docks, causeways)
    for (const c of this.data.COAST) for (let i = 1; i < c.length; i++) {
      const [ax, az] = c[i - 1], [bx, bz] = c[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 15));
      for (let k = 0; k < n; k++) {
        const x0 = ax + (bx - ax) * k / n, z0 = az + (bz - az) * k / n, x1 = ax + (bx - ax) * (k + 1) / n, z1 = az + (bz - az) * (k + 1) / n;
        if (this.roadDist((x0 + x1) / 2, (z0 + z1) / 2, 14) < 14) continue;
        this.walls.push([x0, z0, x1, z1]);
      }
    }
  }

  seaAt(x, z) {
    if (!this.seaMask) return false;
    const b = this.data.BOUNDS, [nx, nz, cell] = this.maskN, i = Math.floor((x - b.minX) / cell), j = Math.floor((z - b.minZ) / cell);
    if (i < 0 || j < 0 || i >= nx || j >= nz) return true;
    return this.seaMask[j * nx + i] === 1;
  }

  buildRoads() {
    const asphalt = [], pave = [], kerbs = [], marks = [];
    for (const r of this.data.ROADS) {
      pave.push(ribbon(r.pts, r.width + 7, 0.1));
      kerbs.push(ribbon(r.pts, 0.35, 0.14, r.width / 2 + 0.17), ribbon(r.pts, 0.35, 0.14, -r.width / 2 - 0.17));
      asphalt.push(ribbon(r.pts, r.width, 0.12));
      if (!r.oneway && r.width >= 12) marks.push(ribbon(r.pts, 0.18, 0.13));
      if (r.width >= 16) for (const o of [-r.width / 4, r.width / 4]) marks.push(ribbon(r.pts, 0.14, 0.13, o));
    }
    const add = (geos, mat) => this.chunked(geos, mat, m => { m.receiveShadow = true; });
    // procedural surface maps (colour + normal + roughness/puddles), see gfx/surfaces.js
    const ps = SF.setRepeat(SF.pavement(this.texSize), 1 / 2, 1 / 2);
    this.mats.pave = enhance(new THREE.MeshStandardMaterial({ map: ps.map, normalMap: ps.normal, roughnessMap: ps.rough, roughness: 1, normalScale: new THREE.Vector2(0.8, 0.8), polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 }),
      { macro: [0.05, 0.12], puddles: true, reflect: true });
    this.roadMeshes.push(...add(pave, this.mats.pave));
    const as = SF.setRepeat(SF.asphalt(this.texSize), 1 / 9, 1 / 9);
    this.mats.asphalt = enhance(new THREE.MeshStandardMaterial({ map: as.map, normalMap: as.normal, roughnessMap: as.rough, roughness: 1, normalScale: new THREE.Vector2(0.7, 0.7), polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }),
      { macro: [0.03, 0.16], puddles: true, reflect: true });
    this.roadMeshes.push(...add(asphalt, this.mats.asphalt));
    const ks = SF.setRepeat(SF.kerb(this.texSize), 1, 1 / 2);
    this.roadMeshes.push(...add(kerbs, enhance(new THREE.MeshStandardMaterial({ map: ks.map, normalMap: ks.normal, roughnessMap: ks.rough, roughness: 1 }), { puddles: true })));
    const dt = TX.laneDash(); dt.repeat.set(1 / 0.18, 1 / 6);
    this.mats.marks = enhance(new THREE.MeshStandardMaterial({ map: dt, transparent: true, roughness: 0.7, alphaTest: 0.3, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), { puddles: true });
    this.roadMeshes.push(...add(marks, this.mats.marks));
  }

  // Zebra crossings near junctions, street lamps along main roads.
  buildStreetDetails() {
    const zebras = [], lamps = [], heads = [];
    this.zebras = []; // {x, z, fx, fz (along the road), width}
    const roads = this.data.ROADS;
    const pk = p => Math.round(p[0]) + ',' + Math.round(p[1]);
    const users = new Map();
    roads.forEach((r, ri) => { for (const q of r.pts) { const k = pk(q); let u = users.get(k); if (!u) users.set(k, u = new Set()); u.add(ri); } });
    const isJunction = (p) => users.get(pk(p)).size > 1;
    for (const r of roads) {
      if (r.width < 12) continue;
      for (let i = 0; i < r.pts.length; i++) {
        const p = r.pts[i];
        if (!isJunction(p, r)) continue;
        for (const j of [i - 1, i + 1]) {
          const q = r.pts[j]; if (!q) continue;
          const dx = q[0] - p[0], dz = q[1] - p[1], l = Math.hypot(dx, dz); if (l < 30) continue;
          const d = r.width / 2 + 8;
          const g = new THREE.PlaneGeometry(r.width - 1, 3.2);
          g.rotateX(-Math.PI / 2);
          g.rotateY(Math.atan2(dx, dz));
          g.translate(p[0] + dx / l * d, 0.135, p[1] + dz / l * d);
          zebras.push(g);
          this.zebras.push({ x: p[0] + dx / l * d, z: p[1] + dz / l * d, fx: dx / l, fz: dz / l, width: r.width, name: r.name });
        }
      }
    }
    if (zebras.length) {
      const zt = TX.zebra();
      this.chunked(zebras, new THREE.MeshStandardMaterial({ map: zt, transparent: true, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), m => { m.receiveShadow = true; });
    }
    for (const r of roads) {
      if (r.width < 14) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
        const len = Math.hypot(bx - ax, bz - az), fx = (bx - ax) / len, fz = (bz - az) / len, nx = -fz, nz = fx;
        for (let d = 22; d < len - 10; d += 34) {
          const side = (Math.floor(d / 34) % 2) ? -1 : 1;
          const off = r.width / 2 + 1.2;
          const x = ax + fx * d + nx * side * off, z = az + fz * d + nz * side * off;
          const pole = new THREE.CylinderGeometry(0.09, 0.13, 8, 6); pole.translate(x, 4, z); lamps.push(pole);
          const arm = new THREE.BoxGeometry(0.08, 0.08, 1.8); arm.rotateY(Math.atan2(-nx * side, -nz * side)); arm.translate(x - nx * side * 0.9, 7.9, z - nz * side * 0.9); lamps.push(arm);
          const hx = x - nx * side * 1.8, hz = z - nz * side * 1.8;
          const head = new THREE.BoxGeometry(0.6, 0.15, 0.35); head.translate(hx, 7.85, hz); heads.push(head);
          this.lampSpots.push([hx, hz]);
          this.circles.push([x, z, 0.2]);
        }
      }
    }
    if (lamps.length) {
      this.chunked(lamps.map(g => g.index ? g.toNonIndexed() : g), new THREE.MeshStandardMaterial({ color: 0x5a6068, roughness: 0.5, metalness: 0.6 }), m => { m.castShadow = true; });
      this.mats.lampHead = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: 0x000000, roughness: 0.3 });
      this.chunked(heads, this.mats.lampHead);
      // pools of light on the road under each lamp (only shown at night)
      const pools = this.lampSpots.map(([x, z]) => { const g = new THREE.PlaneGeometry(16, 16); g.rotateX(-Math.PI / 2); g.translate(x, 0.16, z); return g; });
      const poolMat = new THREE.MeshBasicMaterial({ map: TX.lightPool(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55 });
      this.lightPools = new THREE.Group(); this.lightPools.material = poolMat;
      this.chunked(pools, poolMat, m => { m.renderOrder = 2; }, this.lightPools);
      this.lightPools.visible = false;
      this.group.add(this.lightPools);
    }
  }

  onRoad(x, z, margin = 0) {
    let hit = null;
    this.roadIndex.near(x, z, 14 + margin, (ax, az, bx, bz, r) => {
      const [d] = distToSeg(x, z, ax, az, bx, bz);
      if (d < r.width / 2 + margin) { hit = r; return false; }
    });
    return hit;
  }

  // distance to the nearest road centre line (up to max)
  roadDist(x, z, max) {
    let best = max;
    this.roadIndex.near(x, z, max, (ax, az, bx, bz) => { const [d] = distToSeg(x, z, ax, az, bx, bz); if (d < best) best = d; });
    return best;
  }

  // Sea test from the OpenStreetMap coastline: coastline ways have land on the left, water on the right.
  inSea(x, z) {
    if (!this.coastIndex) return false;
    let best = 1e9, side = 0;
    for (const r of [200, 800, 2500]) {
      this.coastIndex.near(x, z, r, (ax, az, bx, bz) => {
        const [d, cx, cz, t] = distToSeg(x, z, ax, az, bx, bz);
        if (d < best - 1e-6) {
          best = d;
          const dx = bx - ax, dz = bz - az;
          // +x east, +z south: "right of travel" is (-dz, dx) in this frame
          let cr = (x - cx) * -dz + (z - cz) * dx;
          if (Math.abs(cr) < 1e-9) cr = (x - ax) * -dz + (z - az) * dx;
          side = cr;
        }
      });
      if (best < r) break;
    }
    return best < 1e9 && side > 0;
  }

  inPark(x, z) {
    for (const p of this.data.PARKS) {
      if (p.circle) { if (Math.hypot(x - p.circle[0], z - p.circle[1]) < p.circle[2]) return true; }
      else if (pointInPoly(x, z, p.pts)) return true;
    }
    return false;
  }

  buildParks() {
    const gs = SF.setRepeat(SF.grass(this.texSize), 1 / 8, 1 / 8);
    const grass = enhance(new THREE.MeshStandardMaterial({ map: gs.map, normalMap: gs.normal, roughnessMap: gs.rough, roughness: 1 }), { macro: [0.04, 0.25] });
    const trees = [];
    const rand = rng(7);
    for (const p of this.data.PARKS) {
      let g;
      if (p.circle) {
        g = new THREE.CircleGeometry(p.circle[2], 32); g.rotateX(-Math.PI / 2); g.translate(p.circle[0], 0.11, p.circle[1]);
        this.circles.push([p.circle[0], p.circle[1], p.circle[2] - 1]);
      } else {
        const s = new THREE.Shape(p.pts.map(([x, z]) => new THREE.Vector2(x, -z)));
        g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, 0.05, 0);
      }
      const pm = new THREE.Mesh(g, grass); pm.receiveShadow = true; this.group.add(pm);
      // trees around the edges / inside
      const bb = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
      for (let i = 0; i < 90; i++) {
        const x = bb.min.x + rand() * (bb.max.x - bb.min.x), z = bb.min.z + rand() * (bb.max.z - bb.min.z);
        if (!this.inPark(x, z) || this.onRoad(x, z, 4)) continue;
        if (!p.circle && rand() < 0.6) continue;
        trees.push([x, z, 5 + rand() * 5]);
      }
    }
    // trees along roads
    for (const r of this.data.ROADS) {
      if (r.width < 14) continue;
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i];
        const len = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (let d = 15; d < len - 15; d += 28) {
          const t = d / len, side = (Math.floor(d / 28) % 2) ? 1 : -1;
          const x = ax + (bx - ax) * t + nx * side * (r.width / 2 + 2.2), z = az + (bz - az) * t + nz * side * (r.width / 2 + 2.2);
          if (!this.onRoad(x, z, 0.5)) trees.push([x, z, 6 + rand() * 4]);
        }
      }
    }
    const trunkG = [], crownG = [];
    for (const [x, z, h] of trees) {
      const t = new THREE.CylinderGeometry(0.25, 0.35, h * 0.5, 5); t.translate(x, h * 0.25, z); trunkG.push(t);
      for (let k = 0; k < 4; k++) {
        const size = h * (0.55 + 0.12 * (k % 2));
        const a = k * 1.7, ox = Math.cos(a) * h * 0.12, oz = Math.sin(a) * h * 0.12, oy = h * (0.6 + 0.08 * (k % 3));
        for (const rot of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
          const c = new THREE.PlaneGeometry(size, size * 0.8); c.rotateY(rot + k); c.translate(x + ox, oy, z + oz); crownG.push(c);
        }
        const top = new THREE.PlaneGeometry(size * 0.9, size * 0.9); top.rotateX(-Math.PI / 2); top.rotateY(k); top.translate(x + ox, oy + size * 0.15, z + oz); crownG.push(top);
      }
      this.circles.push([x, z, 0.5]);
    }
    if (trunkG.length) {
      this.chunked(trunkG.map(g => g.index ? g.toNonIndexed() : g), enhance(new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.95 }), { macro: [0.8, 0.25] }), m => { m.castShadow = true; });
      // leaves glow when the sun shines through them (subsurface scattering)
      this.chunked(crownG.map(g => g.index ? g.toNonIndexed() : g), enhance(new THREE.MeshStandardMaterial({ map: TX.leaves(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 }), { sss: [0.9, 0xc8ff70], macro: [0.08, 0.2] }), m => { m.castShadow = true; });
    }
  }

  // Fill the blocks between roads with heritage-style buildings:
  // a shop floor, upper floors with windows and balconies, a cornice, and rooftop water tanks.
  buildBuildings(mobile) {
    const sf = TX.shopfront(3), fc = TX.facade(5);
    // roughness maps from the facade drawings: glass is glossy, plaster is matt
    this.mats.shop = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, map: sf.map, normalMap: sf.normal, emissiveMap: sf.emissive, roughnessMap: SF.roughFromCanvas(sf.map.image, 0.85, 0.15), roughness: 1, emissive: 0x000000 }),
      { macro: [0.06, 0.1], groundAO: 0.45 });
    this.mats.facade = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, map: fc.map, normalMap: fc.normal, emissiveMap: fc.emissive, roughnessMap: SF.roughFromCanvas(fc.map.image, 0.9, 0.12), roughness: 1, emissive: 0x000000 }),
      { macro: [0.04, 0.14], streaks: 0.35 });
    this.mats.trim = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), { macro: [0.1, 0.12], streaks: 0.25 });
    this.mats.roof = enhance(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }), { macro: [0.05, 0.25] });
    this.mats.tank = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.6 });
    // Buildings are made in 240 m tiles around the car and removed when far away,
    // so the whole of South Mumbai fits in a phone's memory.
    this.tileSize = 240; this.tiles = new Map(); this.tileWalls = new Set();
    this.viewDist = mobile ? 520 : 780;
  }

  // call every frame with the car position
  updateTiles(x, z, force = false) {
    if (force || Math.hypot(x - (this.cullAt || [1e9])[0], z - (this.cullAt || [0, 1e9])[1]) > 60) { this.cullAt = [x, z]; this.cullChunks(x, z); }
    const T = this.tileSize, R = this.viewDist, b = this.data.BOUNDS;
    const i0 = Math.floor((x - R) / T), i1 = Math.floor((x + R) / T), j0 = Math.floor((z - R) / T), j1 = Math.floor((z + R) / T);
    let made = 0;
    const want = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const cx = (i + 0.5) * T, cz = (j + 0.5) * T;
      if (cx < b.minX - T || cx > b.maxX + T || cz < b.minZ - T || cz > b.maxZ + T) continue;
      const d = Math.hypot(cx - x, cz - z);
      if (d < R + T * 0.7) want.push([d, i, j]);
    }
    want.sort((p, q) => p[0] - q[0]);
    for (const [, i, j] of want) {
      const k = i + ',' + j;
      if (this.tiles.has(k)) continue;
      if (made >= (force ? 999 : 1)) break;
      this.tiles.set(k, this.makeTile(i, j)); made++;
    }
    for (const [k, g] of this.tiles) {
      const [i, j] = k.split(',').map(Number);
      if (Math.hypot((i + 0.5) * T - x, (j + 0.5) * T - z) > R + T * 1.6) {
        this.group.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this.tiles.delete(k);
      }
    }
  }

  // Heritage-style buildings on the lots of one tile: a shop floor, upper floors with windows and balconies,
  // a cornice, and rooftop water tanks. Same seed per tile, so a tile looks the same every time.
  makeTile(ti, tj) {
    const T = this.tileSize, lot = 22, b = this.data.BOUNDS, rand = rng(1000003 * (ti + 5000) + (tj + 5000) * 7919);
    const shopG = [], upperG = [], trimG = [], roofG = [], tankG = [];
    const palette = [0xf0dca8, 0xe3c48c, 0xd6a874, 0xece6da, 0xc9b79a, 0xe8c9a8, 0xd4a986, 0xf2e3b8, 0xb9c4c6, 0xdcb7a4, 0xc8b28a, 0xe6d2b0];
    const ROOF = new THREE.Color(0x8c877d);
    const colorize = (g, col) => {
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([col.r, col.g, col.b], i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
    };
    const wallBox = (w, h, d, tileW, tileH, rows = 1, row = 0) => {
      const g = new THREE.BoxGeometry(w, h, d);
      const uv = g.attributes.uv, pos = g.attributes.position, nrm = g.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const nx = nrm.getX(i), ny = nrm.getY(i), nz = nrm.getZ(i);
        if (Math.abs(ny) > 0.5) { uv.setXY(i, 0.02, 0.02); continue; }
        const u = Math.abs(nx) > 0.5 ? -pos.getZ(i) * Math.sign(nx) : pos.getX(i) * Math.sign(nz);
        uv.setXY(i, (u + 100) / tileW, (row + Math.min(0.999, (pos.getY(i) + h / 2) / tileH)) / rows);
      }
      return g;
    };
    const key = ti + ',' + tj, addWalls = !this.tileWalls.has(key);
    const near = this.data.BUILD_NEAR || 1e9;
    for (let x = ti * T; x < (ti + 1) * T; x += lot) {
      for (let z = tj * T; z < (tj + 1) * T; z += lot) {
        const w = lot - 2 - rand() * 4, d = lot - 2 - rand() * 4;
        const r1 = rand(), r2 = rand(), r3 = rand(), r4 = rand(), r5 = rand(), r6 = rand(), r7 = rand();
        const cx = x + lot / 2, cz = z + lot / 2;
        if (cx < b.minX + 30 || cx > b.maxX - 20 || cz < b.minZ + 30 || cz > b.maxZ - 20) continue;
        let ok = true;
        for (const [ox, oz] of [[0, 0], [-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2], [0, -d / 2], [0, d / 2], [-w / 2, 0], [w / 2, 0]]) {
          if (this.onRoad(cx + ox, cz + oz, 4.2) || this.inPark(cx + ox, cz + oz) || this.seaAt(cx + ox, cz + oz)) { ok = false; break; }
        }
        if (!ok) continue;
        if (near < 1e9 && this.roadDist(cx, cz, near) >= near) continue;
        if (this.data.LANDMARKS.some(l => { const m = l.rot ? Math.max(l.w, l.d) : 0; return Math.abs(cx - l.x) < (m || l.w || 20) / 2 + 20 && Math.abs(cz - l.z) < (m || l.d || 20) / 2 + 20; })) continue;
        const floors = 3 + Math.floor(r1 * 3) + (r2 < 0.08 ? 6 : 0);
        const shopH = 4.5, upperH = floors * 3.5, h = shopH + upperH;
        const col = new THREE.Color(palette[Math.floor(r3 * palette.length)]);
        const g1 = wallBox(w, shopH, d, 14, shopH, 4, Math.floor(r4 * 4)); g1.translate(cx, shopH / 2, cz); shopG.push(colorize(g1, col.clone().multiplyScalar(0.92)));
        const g2 = wallBox(w - 0.3, upperH, d - 0.3, 14, 7); g2.translate(cx, shopH + upperH / 2, cz); upperG.push(colorize(g2, col));
        const ledge = new THREE.BoxGeometry(w + 0.8, 0.25, d + 0.8); ledge.translate(cx, shopH, cz); trimG.push(colorize(ledge, col.clone().multiplyScalar(0.85)));
        const corn = new THREE.BoxGeometry(w + 0.6, 0.5, d + 0.6); corn.translate(cx, h + 0.2, cz); trimG.push(colorize(corn, col.clone().multiplyScalar(0.8)));
        const roof = new THREE.BoxGeometry(w - 0.6, 0.1, d - 0.6); roof.translate(cx, h + 0.46, cz); roofG.push(colorize(roof, ROOF));
        const tanks = Math.floor(r5 * 3);
        for (let k = 0; k < tanks; k++) { const t = new THREE.CylinderGeometry(0.75, 0.75, 1.5, 10); t.translate(cx - w / 4 + k * 1.8, h + 1.2, cz + (r6 - 0.5) * d * 0.5); tankG.push(t); }
        if (r7 < 0.5) { const st = new THREE.BoxGeometry(3, 2.6, 3); st.translate(cx + w / 4, h + 1.7, cz - d / 4); roofG.push(colorize(st, col.clone().multiplyScalar(0.75))); }
        if (addWalls) {
          const hw = w / 2, hd = d / 2, c = [[cx - hw, cz - hd], [cx + hw, cz - hd], [cx + hw, cz + hd], [cx - hw, cz + hd]];
          for (let i = 0; i < 4; i++) this.addWall([...c[i], ...c[(i + 1) % 4]]);
        }
      }
    }
    this.tileWalls.add(key);
    const G = new THREE.Group();
    const mk = (geos, mat, shadow = true) => { if (!geos.length) return; const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = shadow; m.receiveShadow = true; G.add(m); };
    mk(shopG, this.mats.shop); mk(upperG, this.mats.facade); mk(trimG, this.mats.trim); mk(roofG, this.mats.roof, false);
    if (tankG.length) mk(tankG.map(g => g.index ? g.toNonIndexed() : g), this.mats.tank, false);
    this.group.add(G);
    return G;
  }

  buildLandmarks() {
    for (const l of this.data.LANDMARKS) {
      if (l.type === 'station') {
        const stone = new THREE.MeshStandardMaterial({ color: 0xc8a26f });
        const body = new THREE.Mesh(new THREE.BoxGeometry(l.w, l.h, l.d), stone);
        body.position.set(l.x, l.h / 2, l.z); this.group.add(body);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(16, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8a7a5a }));
        dome.position.set(l.x, l.h + 8, l.z); this.group.add(dome);
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(14, 16, 10, 8), stone);
        drum.position.set(l.x, l.h + 4, l.z); this.group.add(drum);
        for (const dx of [-110, -55, 55, 110]) {
          const t = new THREE.Mesh(new THREE.ConeGeometry(5, 14, 6), new THREE.MeshStandardMaterial({ color: 0x8a5a3a }));
          t.position.set(l.x + dx, l.h + 7, l.z); this.group.add(t);
        }
        const hw = l.w / 2, hd = l.d / 2;
        const c = [[l.x - hw, l.z - hd], [l.x + hw, l.z - hd], [l.x + hw, l.z + hd], [l.x - hw, l.z + hd]];
        for (let i = 0; i < 4; i++) this.walls.push([...c[i], ...c[(i + 1) % 4]]);
      } else if (l.type === 'fountain') {
        const base = new THREE.Mesh(new THREE.CylinderGeometry(l.r, l.r + 0.5, 1, 20), new THREE.MeshStandardMaterial({ color: 0xd7d0c0 }));
        base.position.set(l.x, 0.5, l.z); this.group.add(base);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 2, 6, 10), new THREE.MeshStandardMaterial({ color: 0xe9e4d8 }));
        col.position.set(l.x, 3.5, l.z); this.group.add(col);
        const fig = new THREE.Mesh(new THREE.ConeGeometry(0.8, 2.5, 8), new THREE.MeshStandardMaterial({ color: 0xf4f0e8 }));
        fig.position.set(l.x, 7.8, l.z); this.group.add(fig);
        this.circles.push([l.x, l.z, l.r + 0.5]);
      } else if (l.type === 'home') this.buildHome(l);
      else if (l.type === 'workshop') this.buildWorkshop(l);
      else if (l.type === 'statue') {
        const p = new THREE.Mesh(new THREE.BoxGeometry(3, 2.5, 3), new THREE.MeshStandardMaterial({ color: 0x999088 }));
        p.position.set(l.x, 1.25, l.z); this.group.add(p);
        const h = new THREE.Mesh(new THREE.BoxGeometry(1, 2.2, 2.6), new THREE.MeshStandardMaterial({ color: 0x222222 }));
        h.position.set(l.x, 3.6, l.z); this.group.add(h);
        this.circles.push([l.x, l.z, l.r]);
      }
    }
  }

  // painted parking bay with a word in it
  bayMark(x, z, heading, len, wid, word, color = '#ffd21f') {
    const c = document.createElement('canvas'); c.width = 128; c.height = 256; const g = c.getContext('2d');
    g.strokeStyle = color; g.lineWidth = 8; g.strokeRect(6, 6, 116, 244);
    g.fillStyle = color; g.font = 'bold 30px sans-serif'; g.textAlign = 'center';
    g.save(); g.translate(64, 128); g.rotate(-Math.PI / 2); g.fillText(word, 0, 10); g.restore();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wid, len), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.rotation.z = heading + Math.PI; m.position.set(x, 0.07, z); m.receiveShadow = true;
    this.group.add(m); return m;
  }

  sign(lines, bg, fg, w, h, x, y, z, rotY) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: TX.signTexture(lines, bg, fg), emissive: 0x222222, emissiveIntensity: 0.4 }));
    m.position.set(x, y, z); m.rotation.y = rotY; this.group.add(m); return m;
  }

  boxWalls(x0, z0, x1, z1, open) {
    const segs = { n: [x0, z0, x1, z0], s: [x0, z1, x1, z1], w: [x0, z0, x0, z1], e: [x1, z0, x1, z1] };
    for (const k in segs) if (k !== open) {
      let [ax, az, bx, bz] = segs[k];
      if (this.wallXf) { [ax, az] = this.wallXf(ax, az); [bx, bz] = this.wallXf(bx, bz); }
      this.walls.push([ax, az, bx, bz]);
    }
  }

  // Home: apartment block on stilts with ten parking slots underneath.
  // build a landmark in its own rotated frame (l.rot), walls transformed to world space
  inFrame(l, body) {
    const real = this.group, G = new THREE.Group(), th = l.rot || 0, c = Math.cos(th), sn = Math.sin(th);
    G.position.set(l.x, 0, l.z); G.rotation.y = th; real.add(G);
    this.group = G;
    this.wallXf = (x, z) => [l.x + x * c + z * sn, l.z - x * sn + z * c];
    body({ ...l, x: 0, z: 0 });
    this.group = real; this.wallXf = null;
  }

  buildHome(l) {
    this.inFrame(l, L => this.buildHomeBody(L));
    for (const s of this.data.HOME.slots) this.bayMark(s.x, s.z, s.heading, 5.6, 3.0, '', '#e8e8e8');
    const b = this.data.HOME.bay;
    this.bayMark(b.x, b.z, b.heading, 6.2, 2.8, 'HOME');
  }

  buildHomeBody(l) {
    const hw = l.w / 2, hd = l.d / 2, H0 = 3.4, floors = 5, H = H0 + floors * 3.3;
    const concrete = new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.9 });
    const wall = new THREE.MeshStandardMaterial({ color: 0xe8dcc4, roughness: 0.85, map: TX.facade(11).map });
    wall.map.repeat.set(l.w / 14, (H - H0) / 7);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(l.w, H - H0, l.d), wall);
    upper.position.set(l.x, H0 + (H - H0) / 2, l.z); upper.castShadow = upper.receiveShadow = true; this.group.add(upper);
    const slab = new THREE.Mesh(new THREE.BoxGeometry(l.w + 0.6, 0.4, l.d + 0.6), concrete); slab.position.set(l.x, H0, l.z); this.group.add(slab);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(l.w + 0.6, 0.5, l.d + 0.6), concrete); roof.position.set(l.x, H + 0.2, l.z); this.group.add(roof);
    // stilts
    for (let i = 0; i <= 4; i++) for (const zz of [-hd + 0.4, hd - 0.4]) {
      const x = l.x - hw + 0.4 + i * (l.w - 0.8) / 4;
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.6, H0, 0.6), concrete); p.position.set(x, H0 / 2, l.z + zz); p.castShadow = true; this.group.add(p);
    }
    // back and side walls of the parking (front towards the road is open)
    const low = new THREE.MeshStandardMaterial({ color: 0xbfb5a2, roughness: 0.95 });
    for (const [w, d, x, z] of [[0.3, l.d, l.x + hw, l.z], [l.w, 0.3, l.x, l.z - hd], [l.w, 0.3, l.x, l.z + hd]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, H0, d), low); m.position.set(x, H0 / 2, z); this.group.add(m);
    }
    this.boxWalls(l.x - hw, l.z - hd, l.x + hw, l.z + hd, 'w');
    // floor and slot lines
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.d), new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.95 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(l.x, 0.05, l.z); floor.receiveShadow = true; this.group.add(floor);
    this.sign([this.data.HOME.signTop || 'OVAL VIEW', this.data.HOME.signBottom || 'APARTMENTS'], '#1d3557', '#ffffff', 5, 2.5, l.x - hw - 0.35, H0 + 3.2, l.z + 5, -Math.PI / 2);
  }

  // Roadside garage: corrugated shed, open towards the street.
  buildWorkshop(l) {
    this.inFrame(l, L => this.buildWorkshopBody(L));
    const b = this.data.WORKSHOP.bay;
    this.bayMark(b.x, b.z, b.heading, 6.2, 2.8, 'SERVICE', '#ffffff');
  }

  buildWorkshopBody(l) {
    const hw = l.w / 2, hd = l.d / 2, H = 5;
    const tin = new THREE.MeshStandardMaterial({ color: 0x7d8c8f, roughness: 0.6, metalness: 0.5 });
    const brick = new THREE.MeshStandardMaterial({ color: 0xa8664a, roughness: 0.95 });
    for (const [w, d, x, z] of [[0.3, l.d, l.x - hw, l.z], [0.3, l.d, l.x + hw, l.z], [l.w, 0.3, l.x, l.z + hd]]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), brick); m.position.set(x, H / 2, z); m.castShadow = true; this.group.add(m);
    }
    const roof = new THREE.Mesh(new THREE.BoxGeometry(l.w + 1, 0.15, l.d + 1.5), tin); roof.position.set(l.x, H + 0.4, l.z - 0.5); roof.rotation.x = 0.06; roof.castShadow = true; this.group.add(roof);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.d), new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.position.set(l.x, 0.05, l.z); this.group.add(floor);
    // lift ramp, tyre stack, oil drums
    const ramp = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.3, 5), new THREE.MeshStandardMaterial({ color: 0x2c5aa0 })); ramp.position.set(l.x - 5, 0.15, l.z + 2); this.group.add(ramp);
    for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.12, 8, 16), new THREE.MeshStandardMaterial({ color: 0x151515 })); t.rotation.x = Math.PI / 2; t.position.set(l.x + 8, 0.14 + i * 0.24, l.z + 6); this.group.add(t); }
    for (let i = 0; i < 3; i++) { const d = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12), new THREE.MeshStandardMaterial({ color: [0xb22222, 0x1f5fa8, 0x2e7d32][i] })); d.position.set(l.x + 10 - i * 0.7, 0.45, l.z + 8.5); this.group.add(d); }
    this.boxWalls(l.x - hw, l.z - hd, l.x + hw, l.z + hd, 'n');
    this.sign(['FORT MOTOR WORKS', 'Repairs . Service', 'Denting-Painting'], '#b71c1c', '#ffffff', 8, 4, l.x, H - 0.6, l.z - hd - 0.3, Math.PI);
  }

  // Barricade + "BMC work in progress" board wherever a road leaves the map.
  // Speed breakers on narrower streets: yellow and black humps across the road.
  buildBreakers() {
    this.breakers = [];
    const geos = [], rand = rng(99);
    for (const r of this.data.ROADS) {
      if (r.width > 9) continue;
      let next = 60 + rand() * 120, run = 0; // distance along the whole road to the next hump
      for (let i = 1; i < r.pts.length; i++) {
        const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], len = Math.hypot(bx - ax, bz - az);
        const fx = (bx - ax) / len, fz = (bz - az) / len;
        while (next < run + len) {
          const d = next - run;
          next += 240 + rand() * 160;
          if (d < 20 || d > len - 20) continue; // keep clear of junctions and bends
          const x = ax + fx * d, z = az + fz * d;
          if (this.zebras.some(zb => Math.hypot(zb.x - x, zb.z - z) < 25)) continue;
          const g = new THREE.CylinderGeometry(1, 1, r.width, 10, 1, false, 0, Math.PI);
          g.rotateZ(Math.PI / 2); g.scale(1, 0.09, 0.9); g.rotateY(Math.atan2(fx, fz)); g.translate(x, 0.12, z);
          geos.push(g);
          this.breakers.push({ x, z, fx, fz, width: r.width });
        }
        run += len;
      }
    }
    if (geos.length) {
      // stripes alternate across the road (along the hump's length, the texture's v direction)
      const c = document.createElement('canvas'); c.width = 16; c.height = 64; const x = c.getContext('2d');
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#111' : '#f2c200'; x.fillRect(0, i * 8, 16, 8); }
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
      this.chunked(geos.map(g => g.index ? g.toNonIndexed() : g), new THREE.MeshStandardMaterial({ map: t, roughness: 0.8 }), m => { m.receiveShadow = true; });
    }
  }

  buildRoadblocks() {
    const b = this.data.BOUNDS, edge = 40;
    const tex = TX.signTexture(['BMC WORK IN PROGRESS', 'ROAD CLOSED', 'Kripya wapas jaiye']);
    const signMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    const stripe = new THREE.MeshStandardMaterial({ color: 0xe8e8e8 });
    const red = new THREE.MeshStandardMaterial({ color: 0xc8302a });
    this.roadblocks = [];
    for (const r of this.data.ROADS) {
      for (const [end, prev] of [[r.pts[0], r.pts[1]], [r.pts[r.pts.length - 1], r.pts[r.pts.length - 2]]]) {
        const out = end[0] < b.minX + edge || end[0] > b.maxX - edge || end[1] < b.minZ + edge || end[1] > b.maxZ - edge;
        if (!out) continue;
        const dx = end[0] - prev[0], dz = end[1] - prev[1], l = Math.hypot(dx, dz);
        const fx = dx / l, fz = dz / l;
        const px = end[0] - fx * 25, pz = end[1] - fz * 25; // barricade 25 m before the edge
        const ang = Math.atan2(fx, fz);
        const g = new THREE.Group(); g.position.set(px, 0, pz); g.rotation.y = ang;
        const width = r.width + 6;
        for (let k = -width / 2 + 1; k <= width / 2 - 1; k += 2.2) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(2, 0.9, 0.5), (Math.round(k) % 2) ? red : stripe);
          bar.position.set(k, 0.45, 0); g.add(bar);
        }
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), signMat);
        sign.position.set(0, 2.6, -0.3); sign.rotation.y = Math.PI; g.add(sign);
        const pole1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.5, 0.15), stripe); pole1.position.set(-2.8, 1.2, -0.2); g.add(pole1);
        const pole2 = pole1.clone(); pole2.position.x = 2.8; g.add(pole2);
        // constable
        const cop = new THREE.Group();
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 1.2, 8), new THREE.MeshStandardMaterial({ color: 0xd8cfa8 }));
        body.position.y = 1.15; cop.add(body);
        const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0x8a7f5a }));
        legs.position.y = 0.4; cop.add(legs);
        const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x8d5a3b }));
        head.position.y = 1.95; cop.add(head);
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.12, 10), new THREE.MeshStandardMaterial({ color: 0x1f3a7a }));
        cap.position.y = 2.12; cop.add(cap);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), body.material);
        arm.position.set(0.38, 1.7, 0); arm.rotation.z = 2.4; cop.add(arm);
        cop.position.set(width / 2 - 3, 0, -2); g.add(cop);
        this.roadblocks.push({ arm, t: Math.random() * 6 });
        this.group.add(g);
        // collision: a wall across the road
        const nx = -fz, nz = fx;
        this.walls.push([px + nx * width / 2, pz + nz * width / 2, px - nx * width / 2, pz - nz * width / 2]);
      }
    }
  }

  buildBoundary() {
    const b = this.data.BOUNDS;
    const c = [[b.minX, b.minZ], [b.maxX, b.minZ], [b.maxX, b.maxZ], [b.minX, b.maxZ]];
    for (let i = 0; i < 4; i++) this.walls.push([...c[i], ...c[(i + 1) % 4]]);
  }

  // spatial hash for collision lookups
  addWall(w) {
    const n = this.walls.length; this.walls.push(w);
    if (!this.grid) return;
    const i0 = Math.floor(Math.min(w[0], w[2]) / this.cell), i1 = Math.floor(Math.max(w[0], w[2]) / this.cell);
    const j0 = Math.floor(Math.min(w[1], w[3]) / this.cell), j1 = Math.floor(Math.max(w[1], w[3]) / this.cell);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = this.key(i, j); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(n); }
  }

  buildGrid() {
    this.circleIndex = new SegIndex(40);
    for (const c of this.circles) this.circleIndex.add(c[0] - c[2], c[1] - c[2], c[0] + c[2], c[1] + c[2], c);
    this.cell = 40; this.grid = new Map();
    const key = (i, j) => i * 100000 + j;
    this.walls.forEach((w, n) => {
      const i0 = Math.floor(Math.min(w[0], w[2]) / this.cell), i1 = Math.floor(Math.max(w[0], w[2]) / this.cell);
      const j0 = Math.floor(Math.min(w[1], w[3]) / this.cell), j1 = Math.floor(Math.max(w[1], w[3]) / this.cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = key(i, j); if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(n);
      }
    });
    this.key = key;
  }

  animate(dt) {
    for (const r of this.roadblocks) { r.t += dt; r.arm.rotation.z = 2.4 + Math.sin(r.t * 3) * 0.5; }
  }

  // Resolve collisions for a car (approximated by circles along its length).
  collideCar(car) {
    const [fx, fz] = car.forward;
    const L = car.spec.L || 3.5, W = car.spec.W || 1.48;
    const rad = W / 2 + 0.06, k = L / 2 - W / 2 - 0.05;
    for (const off of [-k, 0, k]) {
      const px = car.x + fx * off, pz = car.z + fz * off;
      const i = Math.floor(px / this.cell), j = Math.floor(pz / this.cell);
      const seen = new Set();
      for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
        const list = this.grid.get(this.key(i + di, j + dj)); if (!list) continue;
        for (const n of list) {
          if (seen.has(n)) continue; seen.add(n);
          const w = this.walls[n];
          const [d, cx, cz] = distToSeg(px, pz, w[0], w[1], w[2], w[3]);
          if (d < rad) {
            const nx = (px - cx) / (d || 1), nz = (pz - cz) / (d || 1);
            car.collide(nx, nz, rad - d);
          }
        }
      }
      const hitC = new Set();
      this.circleIndex.near(px, pz, rad + 1, (a1, a2, a3, a4, c) => {
        if (hitC.has(c)) return; hitC.add(c);
        const [cx, cz, r] = c, d = Math.hypot(px - cx, pz - cz);
        if (d < r + rad && d > 0.001) car.collide((px - cx) / d, (pz - cz) / d, r + rad - d);
      });
    }
  }
}
