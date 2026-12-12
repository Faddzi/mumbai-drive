import * as THREE from 'three';
import { sampleAt } from './roadgraph.js';

// Small jobs offered on your phone. Each one pays only if you drive properly:
// smooth for passengers, gentle with fragile parcels, legal all the way.

const pick = (arr, r = Math.random) => arr[Math.floor(r() * arr.length)];
const PEOPLE = ['Mrs Desai from the 3rd floor', 'your cousin Zoya', 'Mr Fernandes the retired teacher', 'Aarav, a college student', 'Dr Kulkarni', 'a tourist couple from Pune', 'your neighbour Meera aunty'];
const PARCELS = ['a box of glass bangles', 'a wedding cake', 'a framed painting', 'a crate of Alphonso mangoes', 'a vintage radio', 'a stack of porcelain plates'];
const ERRANDS = ['pick up medicines from the chemist', 'collect a document from a lawyer', 'buy vada pav before the stall shuts', 'collect spectacles from the optician', 'drop a cheque at the bank'];
const COMPLAIN = ['"Arre, gently please!"', '"My tea spilled!"', '"Are we in a race?"', '"Bhai, slowly!"'];

export class Missions {
  constructor(graph, scene, data) {
    this.graph = graph; this.scene = scene; this.data = data;
    this.places = data.PLACES.map(p => this.snap(p));
    this.offers = []; this.active = null; this.events = []; this.route = null; this.routeT = 0;
    this.offerT = 0; this.obstacles = [];
    // marker: light column + ground ring
    const g = new THREE.Group();
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 40, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.y = 20; g.add(beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.4, 4, 40), new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.8, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.1; g.add(ring);
    g.visible = false; scene.add(g); this.marker = g; this.markerMats = [beam.material, ring.material];
    this.parkGroup = new THREE.Group(); scene.add(this.parkGroup);
  }

  // Put a place on the kerb side of the nearest road (left of the direction you'd usually arrive).
  snap(p) {
    const loc = this.graph.locate(p.x, p.z, 80) || this.graph.locate(p.x, p.z, 300);
    if (!loc) return { ...p };
    const s = sampleAt(loc.edge.pts, loc.edge.cum, loc.s);
    const side = loc.lateral >= 0 ? 1 : -1; // keep it on the side the point was on
    const off = Math.max(0, loc.edge.width / 2 - 2.2) * side;
    return { name: p.name, x: s.x - s.fz * off, z: s.z + s.fx * off, edge: loc.edge };
  }

  makeOffers(car, ctx) {
    const r = Math.random, offers = [];
    const far = (a, min) => { let b, n = 0; do { b = pick(this.places); n++; } while ((b === a || Math.hypot(b.x - a.x, b.z - a.z) < min) && n < 30); return b; };
    const types = ['lift', 'parcel', 'errand', 'parking', 'test'].sort(() => r() - 0.5);
    if (r() < 0.6 && types.indexOf('lift') > 2) types.unshift('lift'); // lifts are the most common job
    for (const t of types.slice(0, 3)) {
      const A = pick(this.places), B = far(A, 500);
      const d = Math.hypot(A.x - car.x, A.z - car.z) * 1.3 + Math.hypot(B.x - A.x, B.z - A.z) * 1.3;
      const bonus = (ctx.night ? 0.25 : 0) + (ctx.rain ? 0.35 : 0);
      if (t === 'lift') {
        const who = pick(PEOPLE);
        offers.push({ type: 'lift', title: `Give ${who} a lift`, desc: `Pick up at ${A.name}, drop at ${B.name}. Pays more for a smooth ride.`, stops: [A, B], pay: Math.round((180 + d * 0.32) * (1 + bonus) / 10) * 10, who });
      } else if (t === 'parcel') {
        const what = pick(PARCELS);
        offers.push({ type: 'parcel', title: `Deliver ${what}`, desc: `Collect at ${A.name}, deliver to ${B.name}. Fragile: no hard braking, no sharp turns, no bumps.`, stops: [A, B], pay: Math.round((250 + d * 0.38) * (1 + bonus) / 10) * 10, what });
      } else if (t === 'errand') {
        const job = pick(ERRANDS), dist = Math.hypot(A.x - car.x, A.z - car.z) * 1.4;
        const limit = Math.round(dist / (22 / 3.6) + 50);
        offers.push({ type: 'errand', title: job[0].toUpperCase() + job.slice(1), desc: `Get to ${A.name} within ${Math.floor(limit / 60)} min ${limit % 60} s. Speed limits still apply.`, stops: [A], pay: Math.round((200 + dist * 0.3) * (1 + bonus) / 10) * 10, limit });
      } else if (t === 'parking') {
        offers.push({ type: 'parking', title: 'Parallel parking practice', desc: 'Kala Ghoda: park between two cars on the left kerb, facing the traffic flow. Every bump costs ₹300.', stops: [this.parkingSpot(ctx.carLen)], pay: 450 });
      } else if (t === 'test') {
        const route = [A, far(A, 400)]; route.push(far(route[1], 400));
        offers.push({ type: 'test', title: 'RTO driving test practice', desc: `Drive ${route.map(p => p.name).join(' → ')}. Pass: no red lights, no wrong way, no crashes, at most 3 small faults.`, stops: route, pay: ctx.testPassed ? 700 : 2000 });
      }
    }
    this.offers = offers;
    this.offerT = 0;
  }

  parkingSpot(carLen = 3.5) {
    const P = this.data.PARKING_SPOT, [ax, az] = P.a, [bx, bz] = P.b;
    const l = Math.hypot(bx - ax, bz - az), fx = (bx - ax) / l, fz = (bz - az) / l;
    const lx = fz, lz = -fx; // left of travel
    const x = ax + fx * P.s + lx * P.kerb, z = az + fz * P.s + lz * P.kerb;
    return { name: 'Kala Ghoda parking spot', x, z, heading: Math.atan2(fx, fz), fx, fz, lx, lz, len: carLen + 2.4, parking: true };
  }

  accept(i, car) {
    const o = this.offers[i]; if (!o) return;
    this.active = { ...o, stage: 0, t: 0, still: 0, faults: [], harsh: 0, bumps: 0, broken: false, prevV: car.v };
    this.offers.splice(i, 1);
    if (o.type === 'parking') this.placeParkedCars(o.stops[0], car);
    this.say(`Job accepted: ${o.title}. Follow the yellow line on the map.`, true);
    this.routeT = 99;
  }

  cancel(reason = 'Job cancelled.') { this.say(reason, false); this.end(); }
  end() { this.active = null; this.marker.visible = false; this.route = null; this.clearParked(); }

  say(text, good, money = 0) { this.events.push({ text, good, money }); }

  placeParkedCars(spot, car) {
    this.clearParked();
    const make = this.makeParked;
    for (const k of [-1, 1]) {
      const x = spot.x + spot.fx * k * (spot.len / 2 + 2.1), z = spot.z + spot.fz * k * (spot.len / 2 + 2.1);
      const m = make ? make(k) : null;
      if (m) { m.position.set(x, 0, z); m.rotation.y = spot.heading; this.parkGroup.add(m); }
      this.obstacles.push({ x, z, heading: spot.heading, len: 4.0, wid: 1.75 });
    }
  }
  clearParked() { this.parkGroup.clear(); this.obstacles = []; }

  // ctx: { events (rules), crashes [impact], night, rain, handbrake, paused }
  update(dt, car, ctx) {
    this.offerT += dt;
    const a = this.active;
    if (!a) return;
    a.t += dt;
    const stop = a.stops[a.stage];
    this.marker.visible = true; this.marker.position.set(stop.x, 0, stop.z);
    const pulse = 0.5 + 0.5 * Math.sin(a.t * 4);
    this.markerMats[0].opacity = 0.14 + 0.12 * pulse;
    // route guidance
    this.routeT += dt;
    if (this.routeT > 1.5) { this.routeT = 0; this.route = this.findRoute(car.x, car.z, stop.x, stop.z); }
    const dist = Math.hypot(stop.x - car.x, stop.z - car.z);
    a.dist = dist;

    // comfort: hard acceleration / braking / cornering
    const along = (car.v - a.prevV) / Math.max(dt, 1e-3); a.prevV = car.v;
    const lat = Math.abs(car.v * car.yawRate);
    const carrying = (a.type === 'lift' || a.type === 'parcel') && a.stage === 1;
    const limit = a.type === 'parcel' ? 3.4 : 4.2;
    a.harshCool = (a.harshCool || 0) - dt;
    if (carrying && a.harshCool <= 0 && (Math.abs(along) > limit * 1.15 || lat > limit)) {
      a.harsh++; a.harshCool = 2.5;
      if (a.type === 'lift') this.say(`${a.who.split(' ').slice(-1)[0] === 'Pune' ? 'Passengers' : 'Passenger'}: ${pick(COMPLAIN)} (-15% pay)`, false);
      else this.say(`The parcel slid around! (-20% pay)`, false);
    }
    for (const imp of ctx.crashes) {
      if (a.type === 'parcel' && a.stage === 1 && imp > 2) { a.broken = true; this.say(`Crash: ${a.what} is broken. Delivery failed.`, false); return this.end(); }
      if (a.type === 'lift' && a.stage === 1 && imp > 4) a.harsh += 2;
      if (a.type === 'test' && imp > 1.5) { this.say('Test failed: you hit something. Practise and try again.', false); return this.end(); }
      if (a.type === 'parking') { a.bumps++; this.say('Bumped a parked car: paid the owner ₹300 for the scratch.', false, -300); }
    }
    for (const ev of ctx.events) {
      if (ev.good) continue;
      a.faults.push(ev.kind || 'other');
      if (a.type === 'test' && ['red', 'wrongway'].includes(ev.kind)) { this.say(`Test failed: ${ev.kind === 'red' ? 'you jumped a red light' : 'wrong way on a one-way'}.`, false); return this.end(); }
    }
    if (a.type === 'errand' && a.t > a.limit && !a.late) { a.late = true; this.say('Too late: they have closed. You will only get 30% for trying.', false); }

    // arrival
    if (a.type === 'parking') return this.updateParking(dt, car, ctx, stop);
    const slow = car.speedKmh < 2.5;
    if (dist < 9 && slow) a.still += dt; else a.still = 0;
    if (a.still > 1.2) {
      a.still = 0;
      if (a.type === 'lift' && a.stage === 0) { a.stage = 1; this.say(`${a.who[0].toUpperCase() + a.who.slice(1)} got in. Drive smoothly to ${a.stops[1].name}.`, true); this.routeT = 99; return; }
      if (a.type === 'parcel' && a.stage === 0) { a.stage = 1; this.say(`Parcel loaded. Gently now, to ${a.stops[1].name}.`, true); this.routeT = 99; return; }
      if (a.type === 'test' && a.stage < a.stops.length - 1) { a.stage++; this.say(`Checkpoint ${a.stage} of ${a.stops.length - 1}. Next: ${a.stops[a.stage].name}.`, true); this.routeT = 99; return; }
      this.finish(car);
    }
  }

  updateParking(dt, car, ctx, spot) {
    const a = this.active;
    const dx = car.x - spot.x, dz = car.z - spot.z;
    const alongErr = Math.abs(dx * spot.fx + dz * spot.fz), latErr = Math.abs(dx * spot.lx + dz * spot.lz);
    let hErr = Math.abs(((car.heading - spot.heading + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI);
    a.parkInfo = { alongErr, latErr, hErr };
    const parked = car.speedKmh < 0.5 && (ctx.handbrake || car.autoMode === 'P' || !car.running);
    const inBay = alongErr < spot.len / 2 - ctx.carLen / 2 + 0.35 && latErr < 0.75 && hErr < 0.21;
    if (parked && inBay) { a.still += dt; if (a.still > 1) this.finish(car); }
    else a.still = 0;
  }

  finish(car) {
    const a = this.active;
    let pay = a.pay, notes = [];
    if (a.type === 'lift' && a.harsh) { pay *= Math.max(0.2, 1 - 0.15 * a.harsh); notes.push(`${a.harsh} uncomfortable moment${a.harsh > 1 ? 's' : ''}`); }
    if (a.type === 'parcel' && a.harsh) { pay *= Math.max(0.1, 1 - 0.2 * a.harsh); notes.push(`parcel jolted ${a.harsh} time${a.harsh > 1 ? 's' : ''}`); }
    const minor = a.faults.length;
    if (a.type !== 'test' && minor) { pay *= Math.max(0.3, 1 - 0.1 * minor); notes.push(`${minor} traffic fault${minor > 1 ? 's' : ''}`); }
    if (a.type === 'errand' && a.late) pay *= 0.3;
    if (a.type === 'parking') { const pi = a.parkInfo; notes.push(`${pi.latErr.toFixed(2)} m from the kerb line, ${(pi.hErr * 57.3).toFixed(0)}° angle`); if (a.bumps) notes.push(`${a.bumps} bump${a.bumps > 1 ? 's' : ''}`); }
    if (a.type === 'test') {
      if (minor > 3) { this.say(`Test failed: ${minor} faults (${[...new Set(a.faults)].join(', ')}). Allowed: 3.`, false); return this.end(); }
      this.passedTest = true;
      notes.push(minor ? `${minor} minor fault${minor > 1 ? 's' : ''}` : 'no faults');
    }
    pay = Math.round(pay / 10) * 10;
    const what = a.type === 'test' ? 'Test passed!' : a.type === 'parking' ? 'Parked!' : 'Job done!';
    this.say(`${what} ${notes.length ? '(' + notes.join(', ') + ')' : 'Perfect.'}`, true, pay);
    this.completed = (this.completed || 0) + 1;
    this.end();
  }

  // Shortest legal route over the road graph (respects one-ways). Returns a list of [x, z].
  findRoute(x0, z0, x1, z1) {
    const G = this.graph, start = G.locate(x0, z0, 60), goal = G.locate(x1, z1, 60);
    if (!start || !goal) return null;
    if (start.edge === goal.edge) return [[x0, z0], [x1, z1]];
    const N = G.nodes.length, dist = new Array(N).fill(Infinity), prev = new Array(N).fill(null), done = new Array(N).fill(false);
    const e0 = start.edge;
    if (!e0.oneway || true) { dist[e0.b.id] = e0.len - start.s; prev[e0.b.id] = { start: true, edge: e0, fromS: start.s, toEnd: 1 }; }
    if (!e0.oneway) { const c = start.s; if (c < dist[e0.a.id]) { dist[e0.a.id] = c; prev[e0.a.id] = { start: true, edge: e0, fromS: start.s, toEnd: 0 }; } }
    for (;;) {
      let u = -1, best = Infinity;
      for (let i = 0; i < N; i++) if (!done[i] && dist[i] < best) { best = dist[i]; u = i; }
      if (u < 0) break;
      done[u] = true;
      const n = G.nodes[u];
      for (const { edge, end } of n.edges) {
        if (end === 1 && edge.oneway) continue; // can't drive b->a on a one-way
        const other = end === 0 ? edge.b : edge.a;
        const nd = dist[u] + edge.len;
        if (nd < dist[other.id]) { dist[other.id] = nd; prev[other.id] = { node: n, edge, forward: end === 0 }; }
      }
    }
    // finish on the goal edge
    const ge = goal.edge;
    const cands = [];
    if (isFinite(dist[ge.a.id])) cands.push({ node: ge.a, cost: dist[ge.a.id] + goal.s, fromA: true });
    if (isFinite(dist[ge.b.id]) && !ge.oneway) cands.push({ node: ge.b, cost: dist[ge.b.id] + ge.len - goal.s, fromA: false });
    if (!cands.length) return null;
    cands.sort((p, q) => p.cost - q.cost);
    const c = cands[0];
    const pts = [];
    const along = (edge, s0, s1) => { const n = 12; for (let i = 0; i <= n; i++) { const p = sampleAt(edge.pts, edge.cum, s0 + (s1 - s0) * i / n); pts.push([p.x, p.z]); } };
    // walk back
    const chain = [];
    let node = c.node;
    while (prev[node.id] && !prev[node.id].start) { chain.unshift(prev[node.id]); node = prev[node.id].node; }
    const st = prev[node.id];
    pts.push([x0, z0]);
    if (st) along(st.edge, st.fromS, st.toEnd ? st.edge.len : 0);
    for (const step of chain) { if (step.forward) pts.push(...step.edge.pts); else pts.push(...step.edge.pts.slice().reverse()); }
    along(ge, c.fromA ? 0 : ge.len, goal.s);
    pts.push([x1, z1]);
    this.routeLen = c.cost;
    return pts;
  }
}
