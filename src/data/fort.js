// Approximate Fort / Kala Ghoda / CST layout, laid out by hand from memory.
// Units: metres. Origin = Flora Fountain (Hutatma Chowk). +x = east, +z = south.
// This is a stand-in until the real OpenStreetMap data can be downloaded
// (tools/osm2game.mjs converts an Overpass export into this same shape).

export const BOUNDS = { minX: -720, maxX: 800, minZ: -1120, maxZ: 1280 };

function ring(cx, cz, r, n) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
  }
  return pts;
}

// width = carriageway width in metres. oneway = traffic only flows in point order.
export const ROADS = [
  { name: 'Dadabhai Naoroji Road', width: 18, pts: [[0, 0], [120, -300], [230, -650], [300, -950], [330, -1120]] },
  { name: 'Mahatma Gandhi Road', width: 16, pts: [[0, 0], [20, 300], [40, 560], [80, 850], [130, 1150], [150, 1280]] },
  { name: 'Veer Nariman Road', width: 20, pts: [[-720, -60], [-350, -30], [0, 0]] },
  { name: 'Veer Nariman Road', width: 16, pts: [[0, 0], [200, -20], [330, -40]] },
  { name: 'Horniman Circle', width: 12, oneway: true, pts: ring(420, -40, 90, 28) },
  { name: 'Shahid Bhagat Singh Road', width: 18, pts: [[720, 1280], [653, 820], [650, 800], [632, 620], [600, 300], [550, 0], [547, -43], [524, -340], [520, -400], [460, -640], [420, -800], [360, -1000], [330, -1120]] },
  { name: 'Mahapalika Marg', width: 18, pts: [[300, -950], [0, -900], [-300, -800], [-720, -690]] },
  { name: 'Kala Ghoda crossing', width: 12, pts: [[-380, 560], [40, 560], [400, 600], [632, 620]] },
  { name: 'Walchand Hirachand Marg', width: 14, pts: [[360, -1000], [600, -900], [800, -850]] },
  { name: 'Fort lane', width: 9, pts: [[120, -300], [330, -320], [524, -340]] },
  { name: 'Fort lane', width: 9, pts: [[230, -650], [460, -640]] },
  { name: 'Fort lane', width: 9, oneway: true, pts: [[20, 300], [300, 290], [600, 300]] },
  { name: 'Fort lane', width: 9, pts: [[510, -40], [547, -43], [800, -60]] },
  { name: 'Fort lane', width: 9, pts: [[80, 850], [380, 830], [653, 820]] },
  { name: 'Oval Maidan road', width: 14, pts: [[-380, 560], [-420, 1280]] },
  { name: 'Oval Maidan road', width: 14, pts: [[-350, -30], [-380, 560]] },
  { name: 'Mahapalika link', width: 12, pts: [[-300, -800], [-330, -450], [-350, -30]] },
];

// Open green spaces (no buildings): polygons as [x, z] lists.
export const PARKS = [
  { name: 'Azad Maidan', pts: [[-300, -770], [200, -860], [100, -320], [-310, -60]] },
  { name: 'Oval Maidan', pts: [[-700, 0], [-370, 10], [-400, 1260], [-700, 1260]] },
  { name: 'Horniman Circle Garden', circle: [420, -40, 82] },
];

export const LANDMARKS = [
  { type: 'station', name: 'Victoria Terminus style station (CST)', x: 210, z: -1060, w: 260, d: 70, h: 30 },
  { type: 'fountain', name: 'Flora Fountain', x: 0, z: 0, r: 7 },
  { type: 'statue', name: 'Kala Ghoda', x: 40, z: 560, r: 4 },
];

export const SPAWN = { x: 18, z: 330, heading: Math.atan2(-20, -300) }; // MG Road, left lane, facing north

// Home: a building on stilts by the Oval Maidan with parking for 10 cars underneath (a very Mumbai arrangement).
// You arrive and leave from the marked bay on the pavement in front.
const ovalHeading = Math.atan2(-30, 590); // Oval Maidan road, heading south
export const HOME = {
  name: 'Home: Oval View Apartments', x: -325, z: 250, w: 44, d: 20,
  bay: { x: -352.6, z: 250, heading: ovalHeading },
  // parked cars under the building, nose towards the road
  slots: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => ({ x: i < 5 ? -337 : -324, z: 243.4 + (i % 5) * 3.3, heading: -Math.PI / 2 })),
};
// A local garage: repairs and servicing.
export const WORKSHOP = { name: 'Fort Motor Works', x: 250, z: 612, w: 26, d: 20, bay: { x: 250, z: 592.6, heading: -Math.PI / 2 - 0.11 } };

LANDMARKS.push({ type: 'home', name: HOME.name, x: HOME.x, z: HOME.z, w: HOME.w, d: HOME.d });
LANDMARKS.push({ type: 'workshop', name: WORKSHOP.name, x: WORKSHOP.x, z: WORKSHOP.z, w: WORKSHOP.w, d: WORKSHOP.d });

// Named stops for missions (snapped to the nearest road at load).
export const PLACES = [
  { name: 'CST station', x: 200, z: -933 },
  { name: 'Flora Fountain', x: 6, z: 70 },
  { name: 'Kala Ghoda', x: 45, z: 640 },
  { name: 'Jehangir Art Gallery', x: 330, z: 592 },
  { name: 'Horniman Circle', x: 420, z: 50 },
  { name: 'BMC headquarters', x: -150, z: -862 },
  { name: 'Azad Maidan', x: -330, z: -450 },
  { name: 'Oval Maidan', x: -372, z: 420 },
  { name: 'Bombay House, Fort', x: 330, z: -320 },
  { name: 'Lion Gate', x: 600, z: 300 },
  { name: 'Ballard Estate', x: 600, z: -900 },
  { name: 'Regal Circle (towards Colaba)', x: 125, z: 1120 },
  { name: 'Churchgate side, Veer Nariman Road', x: -600, z: -50 },
  { name: 'Fort market lane', x: 300, z: 290 },
];

// Parallel parking practice spot on the Kala Ghoda street (left kerb, heading west).
export const PARKING_SPOT = { a: [40, 560], b: [400, 600], s: 110, kerb: 4.95 };
