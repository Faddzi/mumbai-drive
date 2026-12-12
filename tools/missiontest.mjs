import * as THREE from 'three';
import * as FORT from '../src/data/fort.js';
import { RoadGraph } from '../src/roadgraph.js';
import { Missions } from '../src/missions.js';
const graph = new RoadGraph(FORT.ROADS);
const M = new Missions(graph, new THREE.Scene(), FORT);
console.log('places', M.places.map(p => `${p.name}@${p.x.toFixed(0)},${p.z.toFixed(0)}`).join(' | '));
const car = { x: FORT.HOME.bay.x, z: FORT.HOME.bay.z, v: 0, yawRate: 0, heading: 0, get speedKmh() { return Math.abs(this.v) * 3.6; }, autoMode: 'N', running: true };
const ctx = { events: [], crashes: [], handbrake: true, carLen: 3.5 };
let routesOk = 0, routesBad = [];
for (const a of M.places) for (const b of M.places) { if (a === b) continue; const r = M.findRoute(a.x, a.z, b.x, b.z); if (r && r.length > 1) routesOk++; else routesBad.push(a.name + '->' + b.name); }
console.log('routes ok', routesOk, 'bad', routesBad.length, routesBad.slice(0, 5));
for (const type of ['lift', 'parcel', 'errand', 'parking', 'test']) {
  let tries = 0; do { M.makeOffers(car, { night: false, rain: false, carLen: 3.5 }); tries++; } while (!M.offers.some(o => o.type === type) && tries < 50);
  const i = M.offers.findIndex(o => o.type === type);
  M.accept(i, car); M.events.length = 0;
  let paid = null, steps = 0;
  while (M.active && steps < 10) {
    const a = M.active, st = a.stops[a.stage];
    car.x = st.x; car.z = st.z; car.v = 0; car.heading = st.heading ?? 0;
    for (let k = 0; k < 40; k++) M.update(0.05, car, ctx);
    steps++;
  }
  const pay = M.events.filter(e => e.money).map(e => e.money);
  console.log(type.padEnd(8), 'finished', !M.active, 'pay', pay.join(','), '|', M.events.map(e => e.text).slice(-1)[0]);
}
// harsh driving lowers lift pay
M.makeOffers(car, {}); let tries = 0; while (!M.offers.some(o => o.type === 'lift') && tries++ < 50) M.makeOffers(car, {});
M.accept(M.offers.findIndex(o => o.type === 'lift'), car); M.events.length = 0;
let a = M.active; car.x = a.stops[0].x; car.z = a.stops[0].z; car.v = 0; for (let k = 0; k < 40; k++) M.update(0.05, car, ctx);
car.x = 0; car.z = 0; car.v = 10; M.update(0.05, car, ctx); car.v = 0; M.update(0.05, car, ctx); // 200 m/s^2 stop
for (let k = 0; k < 80; k++) M.update(0.05, car, ctx);
car.v = 12; M.update(0.05, car, ctx); car.v = 0; M.update(0.05, car, ctx);
a = M.active; car.x = a.stops[1].x; car.z = a.stops[1].z; for (let k = 0; k < 40; k++) M.update(0.05, car, ctx);
console.log('harsh lift', M.events.map(e => e.text + (e.money ? ' ' + e.money : '')).join(' / '));
