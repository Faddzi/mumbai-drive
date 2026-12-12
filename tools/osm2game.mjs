// Convert an Overpass API export (JSON, "out geom") of South Mumbai into the game's map module.
// Usage: node tools/osm2game.mjs <export.json> > src/data/mumbai.js
// Map data (c) OpenStreetMap contributors, ODbL.
import fs from 'fs';

const LAT0 = 18.93246, LON0 = 72.83167; // origin: Flora Fountain (Hutatma Chowk)
const KX = 111320 * Math.cos(LAT0 * Math.PI / 180), KZ = 110574;
const P = (lat, lon) => [+((lon - LON0) * KX).toFixed(1), +(-(lat - LAT0) * KZ).toFixed(1)];
// game area (pin codes 400001-400010, 400020, 400021 roughly): roads are cut here and end in BMC roadblocks
const BBOX = { s: 18.893, w: 72.806, n: 18.972, e: 72.850 };
const [bx0, bz1] = P(BBOX.s, BBOX.w), [bx1, bz0] = P(BBOX.n, BBOX.e);
const BOUNDS = { minX: Math.round(bx0), maxX: Math.round(bx1), minZ: Math.round(bz0), maxZ: Math.round(bz1) };

let raw = fs.readFileSync(process.argv[2], 'utf8');
if (!raw.trim().startsWith('{')) { const i = raw.indexOf('{'), j = raw.lastIndexOf('}'); raw = raw.slice(i, j + 1).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'); }
const osm = JSON.parse(raw);
const ways = osm.elements.filter(e => e.type === 'way' && e.geometry);

const WIDTH = { trunk: 20, primary: 16, secondary: 13, tertiary: 11, unclassified: 8, residential: 8, living_street: 6 };
const inside = ([x, z]) => x > BOUNDS.minX && x < BOUNDS.maxX && z > BOUNDS.minZ && z < BOUNDS.maxZ;

// ---- roads: split at shared nodes, cut at the boundary ----
const use = new Map();
const roadWays = ways.filter(w => w.tags && WIDTH[w.tags.highway] && w.tags.area !== 'yes');
for (const w of roadWays) for (const n of new Set(w.nodes)) use.set(n, (use.get(n) || 0) + 1);
const pieces = [];
for (const w of roadWays) {
  const t = w.tags, hw = t.highway;
  let oneway = ['yes', '1', 'true'].includes(t.oneway) || t.junction === 'roundabout';
  let pts = w.geometry.map(g => P(g.lat, g.lon)), ids = w.nodes.slice();
  if (t.oneway === '-1') { pts.reverse(); ids.reverse(); oneway = true; }
  const lanes = parseInt(t.lanes);
  let width = WIDTH[hw];
  if (lanes) width = Math.max(6, Math.min(24, lanes * (oneway ? 3.4 : 3.2) + (oneway ? 1.5 : 1)));
  else if (oneway && width > 12) width = Math.round(width * 0.62);
  const name = t.name || t['name:en'] || t.ref || (hw === 'residential' || hw === 'living_street' ? 'Lane' : 'Road');
  let cur = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    cur.push(pts[i]);
    if (i === pts.length - 1 || use.get(ids[i]) > 1) { pieces.push({ name, width, oneway, hw, pts: cur }); cur = [pts[i]]; }
  }
}
// cut at the boundary
function clip(r) {
  const out = []; let cur = null;
  const cross = (a, b) => { // point where segment a->b leaves/enters the box
    let t = 1;
    for (const [k, v] of [[0, BOUNDS.minX], [0, BOUNDS.maxX], [1, BOUNDS.minZ], [1, BOUNDS.maxZ]]) {
      const d = b[k] - a[k]; if (!d) continue; const tt = (v - a[k]) / d; if (tt > 0 && tt < t) { const o = 1 - k, y = a[o] + (b[o] - a[o]) * tt; if ((o === 0 ? y >= BOUNDS.minX && y <= BOUNDS.maxX : y >= BOUNDS.minZ && y <= BOUNDS.maxZ)) t = tt; }
    }
    return [+(a[0] + (b[0] - a[0]) * t).toFixed(1), +(a[1] + (b[1] - a[1]) * t).toFixed(1)];
  };
  for (let i = 0; i < r.pts.length; i++) {
    const p = r.pts[i], inn = inside(p);
    if (inn) { if (!cur) { cur = { ...r, pts: [] }; if (i > 0) cur.pts.push(cross(p, r.pts[i - 1])); } cur.pts.push(p); }
    else if (cur) { cur.pts.push(cross(r.pts[i - 1], p)); out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out.filter(o => o.pts.length >= 2);
}
let roads = pieces.flatMap(clip);
// simplify (Douglas-Peucker, 0.7 m), keeping end points
function dp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]]; let idx = 0, dmax = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
    const d = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / l; if (d > dmax) { dmax = d; idx = i; }
  }
  if (dmax <= eps) return [a, b];
  return [...dp(pts.slice(0, idx + 1), eps).slice(0, -1), ...dp(pts.slice(idx), eps)];
}
roads.forEach(r => { r.pts = dp(r.pts, 0.7); });
roads = roads.filter(r => { let l = 0; for (let i = 1; i < r.pts.length; i++) l += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return l > 2; });
// keep only the biggest connected network (drop islands like isolated private lanes)
{
  const key = p => Math.round(p[0] / 1.5) + ',' + Math.round(p[1] / 1.5);
  const par = new Map(); const f = k => { while (par.get(k) !== k) { par.set(k, par.get(par.get(k))); k = par.get(k); } return k; };
  const add = k => { if (!par.has(k)) par.set(k, k); };
  for (const r of roads) { const a = key(r.pts[0]), b = key(r.pts[r.pts.length - 1]); add(a); add(b); par.set(f(a), f(b)); }
  const size = new Map(); for (const r of roads) { const c = f(key(r.pts[0])); size.set(c, (size.get(c) || 0) + 1); }
  const big = [...size.entries()].sort((a, b) => b[1] - a[1])[0][0];
  roads = roads.filter(r => f(key(r.pts[0])) === big);
}

// ---- parks and coastline ----
const PARKS = [];
for (const w of ways) {
  const t = w.tags || {};
  if (!(t.leisure === 'park' || t.leisure === 'garden' || t.leisure === 'recreation_ground' || t.landuse === 'recreation_ground')) continue;
  const g0 = w.geometry[0], g1 = w.geometry[w.geometry.length - 1];
  if (!g0 || g0.lat !== g1.lat || g0.lon !== g1.lon) continue;
  const pts = dp(w.geometry.slice(0, -1).map(g => P(g.lat, g.lon)), 1.5); // open ring: DP collapses a closed one
  if (!pts.some(inside)) continue;
  let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  if (Math.abs(a / 2) < 1500) continue; // skip tiny gardens
  PARKS.push({ name: t.name || 'Garden', pts });
}
const COAST = ways.filter(w => w.tags && w.tags.natural === 'coastline').map(w => dp(w.geometry.map(g => P(g.lat, g.lon)), 2));

// ---- named places (snapped to roads in the game) ----
const PL = [
  ['CST station', 18.9401, 72.8352], ['Flora Fountain', 18.9330, 72.8318], ['Kala Ghoda', 18.9283, 72.8320], ['Gateway of India', 18.9220, 72.8347],
  ['Churchgate station', 18.9353, 72.8274], ['Marine Drive', 18.9440, 72.8231], ['Nariman Point', 18.9256, 72.8242], ['Horniman Circle', 18.9322, 72.8354],
  ['Crawford Market', 18.9474, 72.8343], ['Regal Circle', 18.9256, 72.8325], ['Colaba Causeway', 18.9155, 72.8263], ['Hanging Gardens, Malabar Hill', 18.9565, 72.8053],
  ['Mumbai Central station', 18.9690, 72.8195], ['Girgaon Chowpatty', 18.9544, 72.8150], ['Wankhede Stadium', 18.9389, 72.8258], ['Mantralaya', 18.9268, 72.8236],
  ['Azad Maidan', 18.9385, 72.8317], ['Ballard Estate', 18.9390, 72.8400], ['Cuffe Parade', 18.9140, 72.8210], ['Metro Cinema', 18.9434, 72.8285],
  ['Opera House', 18.9555, 72.8175], ['Afghan Church, Colaba', 18.9046, 72.8162], ['Jehangir Art Gallery', 18.9270, 72.8317], ['Bombay Hospital', 18.9405, 72.8290],
];
const PLACES = PL.map(([name, lat, lon]) => { const [x, z] = P(lat, lon); return { name, x, z }; }).filter(p => inside([p.x, p.z]));

// ---- home on Marine Drive and the workshop in Fort ----
function nearestSeg(x, z, filter) {
  let best = null;
  for (const r of roads) { if (filter && !filter(r)) continue; for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
    const cx = ax + dx * t, cz = az + dz * t, d = Math.hypot(x - cx, z - cz);
    if (!best || d < best.d) { const l = Math.sqrt(l2); best = { d, r, cx, cz, fx: dx / l, fz: dz / l }; }
  } }
  return best;
}
// put a building on the left kerb of a road segment (left of the travel direction), facing the road.
// Tries road segments near the point until the building is clear of every other road (so it never lands
// in the median of a dual carriageway) and passes the extra check (e.g. "on the land side").
function siteOnLeft(lat, lon, filter, depth, extra = () => true) {
  const [x, z] = P(lat, lon);
  const cands = [];
  for (const r of roads) { if (!filter(r)) continue; for (let i = 1; i < r.pts.length; i++) {
    const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
    if (l2 < 60 * 60) continue; // need a long straight piece
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = Math.max(0.3, Math.min(0.7, t));
    const cx = ax + dx * t, cz = az + dz * t, d = Math.hypot(x - cx, z - cz), l = Math.sqrt(l2);
    if (d < 800) cands.push({ d, r, cx, cz, fx: dx / l, fz: dz / l });
  } }
  cands.sort((p, q) => p.d - q.d);
  const clear = (px, pz, rad, self) => { const n = nearestSeg(px, pz, r => r !== self); return !n || n.d > rad + n.r.width / 2; };
  let first = null;
  for (const s of cands) for (const flip of s.r.oneway ? [1] : [1, -1]) {
    const fx = s.fx * flip, fz = s.fz * flip, Lx = fz, Lz = -fx;
    const bayOff = s.r.width / 2 + 3.2;
    const bay = { x: +(s.cx + Lx * bayOff).toFixed(1), z: +(s.cz + Lz * bayOff).toFixed(1), heading: +Math.atan2(fx, fz).toFixed(4) };
    const c = { x: +(s.cx + Lx * (bayOff + 4 + depth / 2)).toFixed(1), z: +(s.cz + Lz * (bayOff + 4 + depth / 2)).toFixed(1) };
    const site = { s, bay, c, toRoad: [-Lx, -Lz], along: [fx, fz] };
    first = first || site;
    if (clear(c.x, c.z, depth / 2 + 6, s.r) && clear(bay.x, bay.z, 2, s.r) && extra(site)) return site;
  }
  console.error('warning: no clear site near', lat, lon);
  return first;
}
const mdFilter = r => /Marine Drive|Netaji Subhash/i.test(r.name);
// Marine Drive: the sea is to the west, so the flats must be on the east (land) side
const home = siteOnLeft(18.9447, 72.8236, roads.some(mdFilter) ? mdFilter : r => r.width >= 12, 44, site => site.toRoad[0] < -0.5);
// home's open (local -x) side faces the road: rot = atan2(rz, -rx)
const hrot = +Math.atan2(home.toRoad[1], -home.toRoad[0]).toFixed(4);
const HOME = {
  name: 'Home: Sea View Apartments, Marine Drive', signTop: 'SEA VIEW', signBottom: 'APARTMENTS',
  x: home.c.x, z: home.c.z, w: 20, d: 44, rot: hrot, bay: home.bay,
};
// slots: two rows of five under the building (local frame: x towards the back, z along), nose towards the road
{
  const c = Math.cos(hrot), sn = Math.sin(hrot), w2 = (lx, lz) => [+(HOME.x + lx * c + lz * sn).toFixed(2), +(HOME.z - lx * sn + lz * c).toFixed(2)];
  HOME.slots = [];
  for (let i = 0; i < 10; i++) { const [x, z] = w2(i < 5 ? -4.5 : 4.5, -6.6 + (i % 5) * 3.3); HOME.slots.push({ x, z, heading: +Math.atan2(home.toRoad[0], home.toRoad[1]).toFixed(4) }); }
}
// workshop: rot so local -z faces the road: rot = atan2(-rx, -rz)
const ws = siteOnLeft(18.9297, 72.8331, r => r.width <= 13 && !r.oneway, 20);
const WORKSHOP = { name: 'Fort Motor Works', x: ws.c.x, z: ws.c.z, w: 26, d: 20, rot: +Math.atan2(-ws.toRoad[0], -ws.toRoad[1]).toFixed(4), bay: ws.bay };
// parallel parking practice: a quiet two-way street near Kala Ghoda
const pk = nearestSeg(...P(18.9276, 72.8306), r => !r.oneway && r.width >= 8 && r.width <= 13 && Math.hypot(r.pts[r.pts.length - 1][0] - r.pts[0][0], r.pts[r.pts.length - 1][1] - r.pts[0][1]) > 70);
const PARKING_SPOT = { a: [+(pk.cx - pk.fx * 30).toFixed(1), +(pk.cz - pk.fz * 30).toFixed(1)], b: [+(pk.cx + pk.fx * 30).toFixed(1), +(pk.cz + pk.fz * 30).toFixed(1)], s: 30, kerb: +(pk.r.width / 2 - 1.05).toFixed(2) };

const LANDMARKS = [
  { type: 'station', name: 'CST', ...(([x, z]) => ({ x, z }))(P(18.9402, 72.8356)), w: 200, d: 60, h: 30 },
  { type: 'fountain', name: 'Flora Fountain', x: 0, z: 0, r: 7 },
  { type: 'home', name: HOME.name, x: HOME.x, z: HOME.z, w: HOME.w, d: HOME.d, rot: HOME.rot },
  { type: 'workshop', name: WORKSHOP.name, x: WORKSHOP.x, z: WORKSHOP.z, w: WORKSHOP.w, d: WORKSHOP.d, rot: WORKSHOP.rot },
];

const out = `// South Mumbai from OpenStreetMap (generated by tools/osm2game.mjs, do not edit by hand).
// Map data (c) OpenStreetMap contributors, available under the Open Database Licence (ODbL).
// Units: metres. Origin = Flora Fountain. +x = east, +z = south.
export const SOURCE = 'osm';
export const BUILD_NEAR = 70;
export const BOUNDS = ${JSON.stringify(BOUNDS)};
export const ROADS = ${JSON.stringify(roads.map(r => ({ name: r.name, width: r.width, ...(r.oneway ? { oneway: true } : {}), pts: r.pts })))};
export const PARKS = ${JSON.stringify(PARKS)};
export const COAST = ${JSON.stringify(COAST)};
export const HOME = ${JSON.stringify(HOME)};
export const WORKSHOP = ${JSON.stringify(WORKSHOP)};
export const LANDMARKS = ${JSON.stringify(LANDMARKS)};
export const PLACES = ${JSON.stringify(PLACES)};
export const PARKING_SPOT = ${JSON.stringify(PARKING_SPOT)};
export const SPAWN = HOME.bay;
`;
process.stdout.write(out);
console.error(`roads ${roads.length} (from ${roadWays.length} ways), km ${(roads.reduce((a, r) => { for (let i = 1; i < r.pts.length; i++) a += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]); return a; }, 0) / 1000).toFixed(1)}, parks ${PARKS.length}, coast ways ${COAST.length}, places ${PLACES.length}, bounds ${JSON.stringify(BOUNDS)}, home road ${home.s.r.name}, workshop road ${ws.s.r.name}, parking road ${pk.r.name}`);
