import { RoadGraph } from '../src/roadgraph.js';
import { Rules } from '../src/rules.js';
import * as F from '../src/data/fort.js';
const g = new RoadGraph(F.ROADS); const r = new Rules(g, {});
const sig = g.signals[0];
const mk = (x,z,h,v)=>({x,z,heading:h,v,get speedKmh(){return Math.abs(this.v)*3.6},get forward(){return [Math.sin(this.heading),Math.cos(this.heading)]}});
// drive north on MG Road through Flora Fountain on red
let c = mk(3.5, 80, Math.atan2(-20,-300), 10); sig.t = 30;
for (let i=0;i<200;i++){ c.x += Math.sin(c.heading)*c.v*0.05; c.z += Math.cos(c.heading)*c.v*0.05; r.update(0.05, c, {indicator:null}); }
console.log(r.stats, r.events.map(e=>e.text));
// wait at red, then go on green
r.events=[]; c = mk(3, 26, Math.atan2(-20,-300), 0); sig.t = 30;
for (let i=0;i<60;i++){ r.update(0.05,c,{indicator:null}); }
sig.t = 0; c.v = 6; for (let i=0;i<120;i++){ c.x += Math.sin(c.heading)*c.v*0.05; c.z += Math.cos(c.heading)*c.v*0.05; r.update(0.05, c, {indicator:null}); }
console.log(r.events.map(e=>e.text));
// speeding on DN road
r.events=[]; c = mk(150,-400, Math.atan2(110,-350), 22); for (let i=0;i<80;i++){ r.update(0.05,c,{indicator:null}); }
console.log(r.events.map(e=>e.text));
// wrong way on Horniman ring
r.events=[]; const ring = g.edges.find(e=>e.name==='Horniman Circle'); const p=ring.pts[5], q=ring.pts[4];
c = mk(p[0],p[1], Math.atan2(q[0]-p[0], q[1]-p[1]), 6); for (let i=0;i<40;i++){ r.update(0.05,c,{indicator:null}); }
console.log(r.events.map(e=>e.text));
