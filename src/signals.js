import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Traffic light poles on the left kerb at each stop line, plus white stop lines.
export class SignalView {
  constructor(graph, scene) {
    this.graph = graph; this.heads = [];
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.4 });
    const boxMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
    const stopLines = [];
    const bulb = new THREE.SphereGeometry(0.13, 12, 8);
    for (const sig of graph.signals) {
      const n = sig.node;
      for (const ap of sig.approaches) {
        const [dx, dz] = ap.dir;           // pointing away from the node, back toward approaching traffic
        const w = ap.edge.width;
        // traffic approaching travels in direction (-dx,-dz); its left side is (−dz, dx)·(−1)… compute explicitly:
        const fx = -dx, fz = -dz;          // travel direction toward the node
        const lx = fz, lz = -fx;           // left of travel direction
        const sx = n.x + dx * ap.stopDist, sz = n.z + dz * ap.stopDist;
        // stop line across the left half of the road
        const g = new THREE.PlaneGeometry(w / 2 - 0.3, 0.45);
        g.rotateX(-Math.PI / 2); g.rotateY(Math.atan2(fx, fz));
        g.translate(sx + lx * (w / 4), 0.14, sz + lz * (w / 4));
        stopLines.push(g);
        // pole on the left kerb, lights facing the approaching drivers
        const px = sx + lx * (w / 2 + 0.9), pz = sz + lz * (w / 2 + 0.9);
        const grp = new THREE.Group(); grp.position.set(px, 0, pz); grp.rotation.y = Math.atan2(-fx, -fz);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.4, 8), poleMat); pole.position.y = 1.7; grp.add(pole);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.15, 0.3), boxMat); head.position.y = 3.6; grp.add(head);
        const lights = {};
        [['red', 0xff2a1a, 3.95], ['amber', 0xffa000, 3.6], ['green', 0x18e070, 3.25]].forEach(([k, col, y]) => {
          const m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: col, emissiveIntensity: 0 });
          const b = new THREE.Mesh(bulb, m); b.position.set(0, y, 0.16); grp.add(b); lights[k] = m;
        });
        grp.traverse(o => { if (o.isMesh) o.castShadow = true; });
        scene.add(grp);
        this.heads.push({ sig, ap, lights });
      }
    }
    if (stopLines.length) {
      const m = new THREE.Mesh(mergeGeometries(stopLines), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      m.receiveShadow = true; scene.add(m);
    }
  }

  update() {
    for (const h of this.heads) {
      const state = this.graph.lightFor(h.sig, h.ap.phase);
      for (const k of ['red', 'amber', 'green']) h.lights[k].emissiveIntensity = k === state ? 4 : 0.02;
    }
  }
}
