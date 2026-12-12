import * as THREE from 'three';
import { RoadGraph } from '../src/roadgraph.js';
import { Traffic } from '../src/traffic.js';
import * as F from '../src/data/fort.js';
const g = new RoadGraph(F.ROADS); const scene = new THREE.Scene();
const t = new Traffic(g, scene, 36, { x: 18, z: 330 });
const player = { x: 18, z: 330, heading: 0, speed: 0 };
let overl = 0, redRun = 0; const dist = new Map();
for (let i = 0; i < 60 * 180; i++) {
  const prev = t.list.map(v => [v.x, v.z]);
  g.update(1/60); t.update(1/60, player, (s, p) => g.lightFor(s, p));
  t.list.forEach((v, k) => dist.set(k, (dist.get(k) || 0) + Math.hypot(v.x - prev[k][0], v.z - prev[k][1])));
  if (i % 60 === 0) for (let a = 0; a < t.list.length; a++) for (let b = a + 1; b < t.list.length; b++) {
    const A = t.list[a], B = t.list[b]; if (Math.hypot(A.x - B.x, A.z - B.z) < 1.5) overl++;
  }
}
const d = [...dist.values()].map(x => Math.round(x));
console.log('vehicles', t.list.length, 'types', JSON.stringify(t.list.reduce((m, v) => (m[v.type] = (m[v.type] || 0) + 1, m), {})));
console.log('distance in 3 min (m):', d.join(','));
console.log('near-overlaps sampled:', overl);
console.log('stuck (<100m):', d.filter(x => x < 100).length);
