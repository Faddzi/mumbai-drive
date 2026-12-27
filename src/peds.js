import * as THREE from 'three';
import { enhance } from './gfx/enhance.js';

// Pedestrians who cross at zebra crossings near the player.
// They wait at the kerb for a gap, then walk across. Drivers (you and the AI) must stop for them.

const SHIRTS = [0xf2f2f2, 0x2d5c9e, 0xc23b22, 0xe6b422, 0x3f7f4f, 0x7a4a8c, 0xd98aa0, 0x222222, 0xe07b2a];
const LEGS = [0x22252b, 0x3a3f4a, 0x2e3e60, 0x6b5a45, 0xd9d4c8];
const SKIN = [0x8d5a3b, 0x6e432b, 0xa8734f, 0x5c3a24];

function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296); }

function buildPerson(r) {
  const g = new THREE.Group();
  const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });
  const pick = a => a[Math.floor(r() * a.length)];
  const legs = mat(pick(LEGS)), shirt = mat(pick(SHIRTS)), skin = enhance(mat(pick(SKIN)), { sss: [0.45, 0xff5a3a] }); // light through skin
  const legGeo = new THREE.BoxGeometry(0.13, 0.82, 0.14).translate(0, -0.41, 0);
  const l = new THREE.Mesh(legGeo, legs), rr = new THREE.Mesh(legGeo, legs);
  l.position.set(0.09, 0.84, 0); rr.position.set(-0.09, 0.84, 0);
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.6, 0.22), shirt); body.position.y = 1.15;
  const armGeo = new THREE.BoxGeometry(0.09, 0.58, 0.1).translate(0, -0.27, 0);
  const la = new THREE.Mesh(armGeo, shirt), ra = new THREE.Mesh(armGeo, shirt);
  la.position.set(0.24, 1.42, 0); ra.position.set(-0.24, 1.42, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), skin); head.position.y = 1.58;
  const hair = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x15110e)); hair.position.y = 1.6;
  g.add(l, rr, body, la, ra, head, hair);
  g.userData.limbs = [l, rr, la, ra];
  const s = 0.92 + r() * 0.14; g.scale.setScalar(s);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

export class Pedestrians {
  constructor(zebras, scene, max = 14) {
    this.zebras = zebras || []; this.scene = scene; this.list = [];
    const build = rng(4242);
    this.r = Math.random; // runtime choices (a plain LCG gives correlated picks)
    this.rate = 1; // spawn rate multiplier (rush hour is busier)
    for (let i = 0; i < max; i++) {
      const m = buildPerson(build); m.visible = false; scene.add(m);
      this.list.push({ mesh: m, active: false });
    }
    this.spawnT = 0;
    for (const z of this.zebras) z.busy = 0;
  }

  // which crossings are near (within r) of a point
  near(x, z, r) { return this.zebras.filter(zb => Math.abs(zb.x - x) < r && Math.abs(zb.z - z) < r && Math.hypot(zb.x - x, zb.z - z) < r); }

  // vehicles approaching a crossing fast and close: pedestrians wait for a gap
  gapOk(zb, movers, waited = 0) {
    // the longer people wait, the smaller the gap they will accept (this is Mumbai)
    const need = waited > 12 ? 1.2 : waited > 6 ? 2.5 : 4.5;
    for (const m of movers) {
      const dx = zb.x - m.x, dz = zb.z - m.z, d = Math.hypot(dx, dz);
      if (d < 4) return false;
      if (d > 35) continue;
      const fx = Math.sin(m.heading), fz = Math.cos(m.heading);
      const closing = (dx * fx + dz * fz) / d; // heading towards the crossing
      if (closing > 0.6 && m.speed > 4 && d / m.speed < need) return false;
    }
    return true;
  }

  spawn(zb) {
    const p = this.list.find(q => !q.active);
    if (!p) return;
    const side = this.r() < 0.5 ? 1 : -1, half = zb.width / 2 + 1.0;
    Object.assign(p, {
      active: true, zb, side, u: -side * half, end: side * half, half,
      along: (this.r() - 0.5) * 2.4, speed: 1.1 + this.r() * 0.5,
      wait: 0.5 + this.r() * 2, walking: false, hit: 0, phase: this.r() * 6,
    });
    zb.busy++;
    this.place(p);
    p.mesh.visible = true;
  }

  place(p) {
    const zb = p.zb, nx = zb.fz, nz = -zb.fx; // across the road
    p.x = zb.x + nx * p.u + zb.fx * p.along; p.z = zb.z + nz * p.u + zb.fz * p.along;
    p.mesh.position.set(p.x, 0.14, p.z);
    const dir = Math.sign(p.end - p.u) || 1;
    p.mesh.rotation.set(0, Math.atan2(nx * dir, nz * dir), 0);
  }

  // is anyone on (or stepping onto) this crossing?
  crossing(zb) { return this.list.some(p => p.active && p.zb === zb && p.walking && Math.abs(p.u) < zb.width / 2 + 0.3); }

  // obstacles for traffic: pedestrians on the road
  obstacles() {
    const out = [];
    for (const p of this.list) if (p.active && p.walking && Math.abs(p.u) < p.zb.width / 2 + 0.6) out.push({ x: p.x, z: p.z, len: 0.6, heading: 0 });
    return out;
  }

  update(dt, player, movers) {
    const near = this.near(player.x, player.z, 160);
    this.spawnT -= dt * this.rate;
    if (this.spawnT <= 0 && near.length) {
      this.spawnT = 1.2 + this.r() * 2.5;
      const zb = near[Math.floor(this.r() * near.length)];
      const d = Math.hypot(zb.x - player.x, zb.z - player.z);
      if (zb.busy < 3 && d > 12) { const n = this.r() < 0.35 ? 2 : 1; for (let i = 0; i < n; i++) this.spawn(zb); }
    }
    for (const p of this.list) {
      if (!p.active) continue;
      const zb = p.zb;
      if (Math.hypot(p.x - player.x, p.z - player.z) > 220) { this.retire(p); continue; }
      if (p.hit > 0) { // knocked down: lies on the road, then gets up and limps away
        p.hit -= dt;
        p.mesh.rotation.x = p.hit > 1 ? -Math.PI / 2 : 0;
        p.mesh.position.y = p.hit > 1 ? 0.3 : 0.14;
        if (p.hit <= 0) { p.walking = true; p.speed = 0.6; p.mesh.rotation.x = 0; }
        continue;
      }
      if (!p.walking) {
        p.wait -= dt;
        if (p.wait <= 0 && this.gapOk(zb, movers, -p.wait)) p.walking = true;
      } else {
        // don't walk into a vehicle stopped right in the way
        const dir = Math.sign(p.end - p.u);
        const nx = zb.fz * dir, nz = -zb.fx * dir;
        let blocked = false;
        for (const m of movers) {
          const dx = m.x - p.x, dz = m.z - p.z;
          const ahead = dx * nx + dz * nz, lat = Math.abs(dx * zb.fx + dz * zb.fz);
          if (ahead > 0 && ahead < 1.6 && lat < (m.len || 4) / 2 + 0.3) { blocked = true; break; }
        }
        if (!blocked) p.u += dir * p.speed * dt;
        p.phase += dt * p.speed * 5 * (blocked ? 0 : 1);
        const sw = Math.sin(p.phase) * 0.5;
        const [l, r, la, ra] = p.mesh.userData.limbs;
        l.rotation.x = sw; r.rotation.x = -sw; la.rotation.x = -sw * 0.8; ra.rotation.x = sw * 0.8;
        if ((p.end - p.u) * dir <= 0) { this.retire(p); continue; }
      }
      this.place(p);
    }
  }

  retire(p) {
    p.active = false; p.walking = false; p.mesh.visible = false; p.mesh.rotation.x = 0;
    if (p.zb) p.zb.busy = Math.max(0, p.zb.busy - 1);
  }

  // the player's car body hits a pedestrian? returns the person or null
  hitTest(x, z, fx, fz, len, wid, speed) {
    if (speed < 0.8) return null;
    for (const p of this.list) {
      if (!p.active || p.hit > 0) continue;
      const dx = p.x - x, dz = p.z - z;
      if (Math.abs(dx) > 5 || Math.abs(dz) > 5) continue;
      const a = dx * fx + dz * fz, l = dx * -fz + dz * fx;
      if (Math.abs(a) < len / 2 + 0.25 && Math.abs(l) < wid / 2 + 0.25) { p.hit = 4; return p; }
    }
    return null;
  }
}
