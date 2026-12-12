import * as THREE from 'three';
import { blobShadow } from './textures.js';

// Body shapes: side profile (z forward, y up) at the style's native length, which points form the
// glasshouse (cowl, roof front, roof rear, rear-glass base), and where the lights and bumpers sit.
const STYLES = {
  hatch: { L: 3.5, prof: [[1.72, 0.32], [1.76, 0.58], [1.7, 0.74], [1.45, 0.84], [0.72, 0.93], [0.18, 1.4], [-1.18, 1.43], [-1.6, 1.12], [-1.72, 0.72], [-1.74, 0.34]], gi: [4, 5, 6, 7], head: [0.76, 0.34, 0.14], tail: [0.86, 0.22, 0.2], bumpY: 0.42, plate: [0.45, 0.62], sill: 0.38 },
  sedan: { L: 4.45, prof: [[2.2, 0.34], [2.24, 0.6], [2.14, 0.78], [1.3, 0.9], [0.78, 0.96], [0.02, 1.45], [-1.02, 1.46], [-1.68, 1.02], [-2.18, 0.98], [-2.23, 0.62], [-2.2, 0.34]], gi: [4, 5, 6, 7], head: [0.76, 0.4, 0.12], tail: [0.86, 0.3, 0.12], bumpY: 0.42, plate: [0.45, 0.66], sill: 0.4 },
  classic: { L: 3.95, prof: [[1.96, 0.38], [1.99, 0.66], [1.95, 0.82], [1.15, 0.88], [0.75, 0.9], [0.45, 1.46], [-0.95, 1.48], [-1.25, 0.98], [-1.95, 0.92], [-1.99, 0.66], [-1.96, 0.38]], gi: [4, 5, 6, 7], head: [0.72, 0.2, 0.2], round: true, tail: [0.78, 0.1, 0.22], bumpY: 0.46, plate: [0.5, 0.62], chrome: true, sill: 0.42 },
  suv: { L: 4.45, prof: [[2.2, 0.5], [2.24, 0.95], [2.15, 1.12], [1.2, 1.22], [0.8, 1.25], [0.2, 1.88], [-2.0, 1.9], [-2.2, 1.6], [-2.24, 0.95], [-2.2, 0.5]], gi: [4, 5, 6, 7], head: [1.04, 0.36, 0.18], tail: [1.25, 0.14, 0.36], bumpY: 0.62, plate: [0.72, 0.9], sill: 0.58 },
  coupe: { L: 4.52, prof: [[2.24, 0.3], [2.27, 0.55], [2.0, 0.72], [1.0, 0.8], [0.55, 0.84], [-0.15, 1.28], [-0.7, 1.29], [-1.9, 0.95], [-2.24, 0.86], [-2.27, 0.5], [-2.24, 0.3]], gi: [4, 5, 6, 7], head: [0.7, 0.2, 0.16], round: true, headZ: 1.96, tail: [0.82, 0.7, 0.06], bumpY: 0.36, plate: [0.42, 0.5], sill: 0.34 },
  super: { L: 4.52, prof: [[2.26, 0.26], [2.3, 0.48], [1.7, 0.74], [0.9, 0.84], [0.35, 1.15], [-0.5, 1.17], [-1.4, 1.0], [-2.2, 0.95], [-2.28, 0.8], [-2.26, 0.3]], gi: [3, 4, 5, 6], head: [0.56, 0.34, 0.06], headZ: 1.9, tail: [0.84, 0.5, 0.06], bumpY: 0.32, plate: [0.36, 0.5], sill: 0.3 },
};

// Car body built facing +z, right-hand drive. spec: entry from cars.js.
export function buildCarModel(spec = { style: 'hatch', L: 3.5, W: 1.48, wheelRadius: 0.27, wheelbase: 2.36 }, color = 0xd23b2f, plateText = 'MH 01 AB 1234') {
  const root = new THREE.Group();
  const st = STYLES[spec.style] || STYLES.hatch;
  const kz = (spec.L || st.L) / st.L, ky = spec.Hs || 1;
  const P = st.prof.map(([z, y]) => [z * kz, y * ky]);
  const [cowl, rf, rr, rwb] = st.gi.map(i => P[i]);
  const front = Math.max(...P.map(p => p[0])), back = Math.min(...P.map(p => p[0]));
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: 0.35, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x0e1418, metalness: 0.1, roughness: 0.05, transparent: true, opacity: 0.78, envMapIntensity: 1.5, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7 });
  const chrome = new THREE.MeshStandardMaterial({ color: 0xe0e0e0, metalness: 1, roughness: 0.2 });
  const W = spec.W || 1.48;

  // cut wheel arches into the bottom edge of the side profile so the wheels show
  const R = spec.wheelRadius || 0.27, hb = (spec.wheelbase || 2.36) / 2, mid = (front + back) / 2;
  const heightAt = z => { let best = 0; for (let i = 1; i < P.length; i++) { const [z0, y0] = P[i - 1], [z1, y1] = P[i]; if ((z - z0) * (z - z1) <= 0 && z0 !== z1) best = Math.max(best, y0 + (y1 - y0) * (z - z0) / (z1 - z0)); } return best; };
  const outline = P.slice();
  const yb = Math.min(P[0][1], P[P.length - 1][1]);
  for (const zc of [mid - hb, mid + hb]) {
    const ra = Math.min(R + 0.07, heightAt(zc) - 0.06 - R);
    if (ra <= 0.05) continue;
    const al = Math.asin(Math.max(-1, Math.min(1, (yb - R) / ra)));
    for (let k = 0; k <= 10; k++) { const th = Math.PI - al - (Math.PI - 2 * al) * k / 10; outline.push([zc + ra * Math.cos(th), R + ra * Math.sin(th)]); }
  }
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  const bodyG = new THREE.ExtrudeGeometry(shape, { depth: W - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 4, curveSegments: 4 });
  bodyG.rotateY(-Math.PI / 2); bodyG.translate((W - 0.16) / 2, 0, 0);
  bodyG.userData.orig = bodyG.attributes.position.array.slice();
  const body = new THREE.Mesh(bodyG, paint); root.add(body);
  const sill = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.14, (front - back) * 0.66), dark); sill.position.set(0, st.sill, -0.02); root.add(sill);

  // Glass: side windows follow the glasshouse; windscreen and rear window are planes between profile points
  const belt = cowl[1] + 0.04;
  const winShape = new THREE.Shape([[cowl[0] - 0.06, belt], [rf[0] - 0.02, rf[1] - 0.04], [rr[0] + 0.06, rr[1] - 0.05], [rwb[0] + 0.1, rwb[1] - 0.04], [rwb[0] + 0.1, belt]].map(([z, y]) => new THREE.Vector2(z, y)));
  const side = [];
  for (const sx of [1, -1]) {
    const g = new THREE.ShapeGeometry(winShape); g.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(g, glass); m.position.x = sx * (W / 2 + 0.005); root.add(m); side.push(m);
    const bz = (rf[0] + rr[0]) / 2 + (st.gi[0] === 3 ? 0 : -0.2);
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.02, (rf[1] - belt) * 0.9, 0.09), dark); p.position.set(sx * (W / 2 + 0.01), (rf[1] + belt) / 2, bz); root.add(p);
  }
  const pane = (a, b, rear) => {
    const dz = a[0] - b[0], dy = b[1] - a[1], len = Math.hypot(dz, dy);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.14, len * 0.94), glass);
    m.position.set(0, (a[1] + b[1]) / 2 + 0.01, (a[0] + b[0]) / 2 + (rear ? -0.02 : 0.02));
    const ang = Math.atan2(Math.abs(dy), Math.abs(dz));
    if (rear) { m.rotation.x = Math.PI / 2 - ang; m.rotation.y = Math.PI; } else m.rotation.x = -(Math.PI / 2 - ang);
    root.add(m); return m;
  };
  const ws = pane(cowl, rf, false);
  const rw = pane(rwb, rr, true);
  const grille = new THREE.Mesh(new THREE.BoxGeometry(W * 0.47, 0.12, 0.04), st.chrome ? chrome : dark); grille.position.set(0, st.head[0] - 0.12, front + 0.04); root.add(grille);
  const mirrors = [];
  for (const sx of [1, -1]) {
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.08), paint); mir.position.set(sx * (W / 2 + 0.09), belt + 0.05, cowl[0] - 0.17); root.add(mir); mirrors.push(mir);
    const h = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.14), chrome); h.position.set(sx * (W / 2 + 0.07), belt - 0.07, (cowl[0] + rwb[0]) / 2 + 0.2); root.add(h);
  }

  // headlights and tail lights
  const [hy, hw, hh] = st.head, headZ = st.headZ ? st.headZ * kz : front;
  const headMeshes = [];
  for (const sx of [-1, 1]) {
    const geo = st.round ? new THREE.CylinderGeometry(hh * 0.6, hh * 0.6, 0.05, 16).rotateX(Math.PI / 2) : new THREE.BoxGeometry(hw, hh, 0.05);
    const hl = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ color: 0xfff6e0, emissive: 0x443d30, roughness: 0.05, metalness: 0.2 }));
    hl.position.set(sx * (W / 2 - hw / 2 - 0.08), hy, headZ); hl.rotation.x = st.round ? 0 : -0.3; root.add(hl);
    (root.userData.headMats = root.userData.headMats || []).push(hl.material); headMeshes.push(hl);
    const [ty, tw2, th] = st.tail;
    const tl = new THREE.Mesh(new THREE.BoxGeometry(tw2, th, 0.05), new THREE.MeshStandardMaterial({ color: 0x7a0c0c, emissive: 0x000000, roughness: 0.2 }));
    tl.position.set(sx * (W / 2 - tw2 / 2 - 0.06), ty, back - 0.03); root.add(tl);
    root.userData[sx < 0 ? 'tailR' : 'tailL'] = tl;
  }
  const bumpMat = st.chrome ? chrome : dark;
  const bump = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.2, 0.14), bumpMat);
  bump.position.set(0, st.bumpY, front + 0.02); root.add(bump);
  const bumpR = bump.clone(); bumpR.position.z = back - 0.04; root.add(bumpR);
  // number plate (Maharashtra style, white with black text)
  const pc = document.createElement('canvas'); pc.width = 256; pc.height = 64;
  const px = pc.getContext('2d'); px.fillStyle = '#fff'; px.fillRect(0, 0, 256, 64);
  px.fillStyle = '#111'; px.font = 'bold 40px monospace'; px.textAlign = 'center'; px.fillText(plateText, 128, 46);
  const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
  const plateMat = new THREE.MeshStandardMaterial({ map: pt, roughness: 0.4 });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.13), plateMat);
  plate.position.set(0, st.plate[1], back - 0.09); plate.rotation.y = Math.PI; root.add(plate);
  const plateF = plate.clone(); plateF.position.set(0, st.plate[0], front + 0.1); plateF.rotation.y = 0; root.add(plateF);
  root.userData.dims = { front, back, W, belt, cowl, rf, style: spec.style };
  root.userData.damageParts = { body, bump, bumpR, headMeshes, mirrors, ws, wsBase: glass, bumpBase: [bump.position.clone(), bumpR.position.clone()] };

  // indicators
  const indMat = () => new THREE.MeshStandardMaterial({ color: 0x664400, emissive: 0x000000 });
  const ind = { left: [], right: [] };
  for (const [sx, zz, yy] of [[1, front - 0.02, st.head[0] - 0.02], [1, back + 0.0, st.tail[0] - 0.12], [-1, front - 0.02, st.head[0] - 0.02], [-1, back + 0.0, st.tail[0] - 0.12]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.07), indMat());
    m.position.set(sx * (W / 2 - 0.07), yy, zz); root.add(m);
    // car faces +z, so +x is the car's left side
    (sx > 0 ? ind.left : ind.right).push(m);
  }
  // side repeaters on the front wings, seen from the chase camera and by other drivers
  for (const sx of [1, -1]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.1), indMat());
    m.position.set(sx * (W / 2 + 0.005), st.sill + 0.28, mid + hb + R + 0.2); root.add(m);
    (sx > 0 ? ind.left : ind.right).push(m);
  }
  root.userData.indicators = ind;

  // wheels
  const tw = 0.17 + (R - 0.27) * 0.8 + (W - 1.48) * 0.2;
  const wheelGeo = new THREE.CylinderGeometry(R, R, tw, 20); wheelGeo.rotateZ(Math.PI / 2);
  const wheels = [], wx = W / 2 - 0.06 - tw / 2;
  for (const [sx, sz, isFront] of [[wx, mid + hb, true], [-wx, mid + hb, true], [wx, mid - hb, false], [-wx, mid - hb, false]]) {
    const pivot = new THREE.Group(); pivot.position.set(sx, R, sz);
    const w = new THREE.Mesh(wheelGeo, new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 })); pivot.add(w);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(R * 0.67, R * 0.67, tw + 0.01, 16).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x9a9da2, metalness: 0.8, roughness: 0.35 })); w.add(hub);
    for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(tw + 0.02, 0.03, R * 0.22), dark); sp.rotation.x = k * Math.PI / 4; w.add(sp); }
    root.add(pivot); wheels.push({ pivot, w, front: isFront });
  }
  root.userData.wheels = wheels;
  // wheel arches (black plastic) so the wheels sit inside the body
  for (const [sx, sz] of [[W / 2, mid + hb], [-W / 2, mid + hb], [W / 2, mid - hb], [-W / 2, mid - hb]]) {
    const arch = new THREE.Mesh(new THREE.TorusGeometry(R + 0.09, 0.05, 6, 16, Math.PI), dark);
    arch.rotation.y = Math.PI / 2; arch.position.set(sx, R + 0.03, sz); root.add(arch);
  }
  // soft contact shadow so the car sits on the road
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(W + 0.6, front - back + 0.8), new THREE.MeshBasicMaterial({ map: blobShadow(), transparent: true, depthWrite: false, opacity: 0.85 }));
  blob.rotation.x = -Math.PI / 2; blob.position.y = 0.17; blob.renderOrder = 1; root.add(blob);
  root.userData.blob = blob;
  root.userData.paint = paint; root.userData.glass = glass;

  // ---- cockpit (only visible in the driver's view) ----
  // Kept light for phones: a handful of simple shapes and one small canvas for the gauges.
  const cockpit = new THREE.Group();
  const dashMat = new THREE.MeshLambertMaterial({ color: 0x26282c });
  const trimMat = new THREE.MeshLambertMaterial({ color: 0x5f594f });
  const pillarMat = new THREE.MeshLambertMaterial({ color: 0x6b665d });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1c1c1f, roughness: 0.55 });
  const cw = W - 0.14, cz = cowl[0];
  const dash = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.1, 0.5), dashMat);
  dash.position.set(0, belt - 0.01, cz - 0.22); cockpit.add(dash);
  const lip = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, cw, 12).rotateZ(Math.PI / 2), dashMat);
  lip.position.set(0, belt - 0.03, cz - 0.47); cockpit.add(lip);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.24, 0.05), trimMat);
  lower.position.set(0, belt - 0.2, cz - 0.49); cockpit.add(lower);
  // A-pillars: slim, right at the edges of the windscreen
  const pl = Math.hypot(cowl[0] - rf[0], rf[1] - cowl[1]);
  const pillarL = new THREE.Mesh(new THREE.BoxGeometry(0.035, pl, 0.05), pillarMat);
  pillarL.position.set(cw / 2 + 0.03, (cowl[1] + rf[1]) / 2, (cowl[0] + rf[0]) / 2); pillarL.rotation.x = -Math.atan2(cowl[0] - rf[0], rf[1] - cowl[1]); cockpit.add(pillarL);
  const pillarR = pillarL.clone(); pillarR.position.x = -(cw / 2 + 0.03); cockpit.add(pillarR);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(cw, 0.05, Math.max(0.6, rf[0] - rr[0])), new THREE.MeshLambertMaterial({ color: 0xb8b2a6 }));
  roof.position.set(0, (rf[1] + rr[1]) / 2 + 0.17 - 0.05 * (ky), (rf[0] + rr[0]) / 2); cockpit.add(roof);
  // steering wheel on the RIGHT (car's -x side)
  const drvX = -(W / 2 - 0.38);
  // instrument binnacle with lit dials and the two green indicator arrows
  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 14, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2), dashMat);
  hood.scale.set(1, 0.45, 1); hood.position.set(drvX, belt + 0.02, cz - 0.3); cockpit.add(hood);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.11), new THREE.MeshBasicMaterial({ map: gaugeTexture() }));
  face.rotation.set(-0.25, Math.PI, 0); face.position.set(drvX, belt + 0.075, cz - 0.38); cockpit.add(face);
  const arrowGeo = new THREE.CircleGeometry(0.014, 3);
  const dashInd = {};
  for (const [side, sx, rot] of [['left', 1, Math.PI / 2], ['right', -1, -Math.PI / 2]]) {
    const m = new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: 0x14301c }));
    // face the driver: after the PI turn about y, +x on screen is the car's -x (right) side
    m.rotation.set(-0.25, Math.PI, rot); m.position.set(drvX + sx * 0.035, belt + 0.12, cz - 0.385); cockpit.add(m);
    dashInd[side] = m;
  }
  const wheelGroup = new THREE.Group(); wheelGroup.position.set(drvX, belt + 0.0, cz - 0.46); wheelGroup.rotation.x = -0.42;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.185, 0.024, 10, 32), wheelMat); wheelGroup.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.05, 16).rotateX(Math.PI / 2), wheelMat); wheelGroup.add(hub);
  const badge = new THREE.Mesh(new THREE.CircleGeometry(0.018, 12), chrome); badge.position.z = -0.027; badge.rotation.y = Math.PI; wheelGroup.add(badge);
  for (const a of [0, Math.PI, -Math.PI / 2]) {
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.015), wheelMat);
    sp.position.set(Math.cos(a) * 0.12, Math.sin(a) * 0.12, 0); sp.rotation.z = a; wheelGroup.add(sp);
  }
  cockpit.add(wheelGroup);
  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.26, 10), dashMat);
  column.rotation.x = Math.PI / 2 - 0.42; column.position.set(drvX, belt - 0.06, cz - 0.34); cockpit.add(column);
  // indicator stalk on the right of the column: flicks up for right, down for left (RHD cars)
  const stalk = new THREE.Group(); stalk.position.set(drvX - 0.05, belt - 0.05, cz - 0.38);
  const stalkBar = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.14, 6).rotateZ(Math.PI / 2), wheelMat); stalkBar.position.x = -0.07; stalk.add(stalkBar);
  cockpit.add(stalk);
  // gear lever on the driver's left (car's centre)
  const lever = new THREE.Group(); lever.position.set(-0.02, belt - 0.19, cz - 0.57);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.015, 0.25, 6), dark); stick.position.y = 0.12; lever.add(stick);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), dark); knob.position.y = 0.25; lever.add(knob);
  cockpit.add(lever);
  // rear-view mirror
  const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.055, 0.02), dark);
  mirror.position.set(0, rf[1] + 0.0, rf[0] + 0.24); cockpit.add(mirror);
  const glassM = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 0.04), new THREE.MeshBasicMaterial({ color: 0x8c9aa3 }));
  glassM.rotation.y = Math.PI; glassM.position.set(0, rf[1] + 0.0, rf[0] + 0.229); cockpit.add(glassM);
  root.userData.dashInd = dashInd; root.userData.stalk = stalk;
  root.userData.eye = { x: drvX, y: belt + 0.31, z: cz - 0.86 };
  cockpit.visible = false;
  root.add(cockpit);
  root.userData.cockpit = cockpit;
  root.userData.steeringWheel = wheelGroup;
  root.userData.lever = lever;
  root.userData.exterior = [body, ws, rw, ...side, grille, bump];
  // from the driver's seat the bonnet stays visible (its outer faces point up); only the glass is hidden
  root.userData.cockpitHide = [ws, rw, ...side];
  root.userData.spec = spec;
  // lamps, grille, plates and indicators move with a crumpled nose or tail
  const fr = [], rr2 = [];
  root.traverse(o => { if (!o.isMesh || o === body || o === bump || o === bumpR || o.parent !== root) return; if (o.position.z > front - 0.45) fr.push([o, o.position.z]); else if (o.position.z < back + 0.45) rr2.push([o, o.position.z]); });
  root.userData.damageParts.ends = { fr, rr: rr2 };
  return root;
}

// H-pattern lever positions for animation (x = across, z = fore/aft)
const LEVER = { 0: [0, 0], 1: [0.05, 0.06], 2: [0.05, -0.06], 3: [0, 0.06], 4: [0, -0.06], 5: [-0.05, 0.06], 6: [-0.05, -0.06], [-1]: [-0.08, -0.06] };

export function updateCarModel(model, car, t, lights) {
  model.position.set(car.x, 0, car.z);
  model.rotation.y = car.heading;
  for (const wh of model.userData.wheels) {
    wh.w.rotation.x = car.wheelSpin;
    if (wh.front) wh.pivot.rotation.y = car.steerAngle;
  }
  model.userData.steeringWheel.rotation.z = -car.steerAngle * 7; // 7:1 steering ratio, CCW for a left turn
  const [lx, lz] = LEVER[car.transmission === 'auto' ? 0 : car.gear] || [0, 0];
  model.userData.lever.rotation.set(lz * 4, 0, -lx * 4);
  const blink = lights.blink ?? Math.floor(t * 3) % 2 === 0;
  for (const side of ['left', 'right']) {
    const on = (lights.indicator === side || lights.hazard) && blink;
    for (const m of model.userData.indicators[side]) { m.material.color.setHex(on ? 0xffb020 : 0x664400); m.material.emissive.setHex(on ? 0xff9000 : 0x000000); m.material.emissiveIntensity = on ? 2.2 : 0; }
    if (model.userData.dashInd) model.userData.dashInd[side].material.color.setHex(on ? 0x3dff6e : 0x14301c);
  }
  // stalk: right indicator = up, left = down (right-hand drive)
  if (model.userData.stalk) model.userData.stalk.rotation.z = lights.indicator === 'right' ? -0.22 : lights.indicator === 'left' ? 0.22 : 0;
  for (const k of ['tailL', 'tailR']) model.userData[k].material.emissive.setHex(lights.brake ? 0xff1010 : 0x200000);
}

// Show crash damage on the body: crumpled nose/tail, dented sides, hanging bumpers, broken lamps, scuffed paint.
export function applyDamageLook(model, dmg = {}) {
  const P = model.userData.damageParts, d = model.userData.dims;
  if (!P) return;
  const g = P.body.geometry, orig = g.userData.orig, pos = g.attributes.position.array;
  const f = Math.min(1, Math.max(dmg.frontBumper || 0, dmg.bonnet || 0)), r = Math.min(1, Math.max(dmg.rearBumper || 0, dmg.boot || 0));
  const sl = Math.min(1, dmg.leftDoors || 0), sr = Math.min(1, dmg.rightDoors || 0);
  const len = d.front - d.back, W = d.W;
  for (let i = 0; i < pos.length; i += 3) {
    let x = orig[i], y = orig[i + 1], z = orig[i + 2];
    const tf = (z - (d.front - 0.8)) / 0.8, tr = ((d.back + 0.8) - z) / 0.8;
    if (tf > 0) { z -= tf * tf * 0.32 * f; y -= tf * 0.06 * f * Math.sin(x * 9); }
    if (tr > 0) { z += tr * tr * 0.28 * r; }
    const mid = Math.max(0, 1 - Math.abs(z - (d.front + d.back) / 2) / (len * 0.35));
    if (x > W / 2 - 0.25) x -= mid * 0.12 * sl * (1 - Math.abs(y - 0.8));
    if (x < -(W / 2 - 0.25)) x += mid * 0.12 * sr * (1 - Math.abs(y - 0.8));
    pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
  }
  g.attributes.position.needsUpdate = true; g.computeVertexNormals();
  const [bf, br] = P.bumpBase;
  // a badly hit bumper hangs down on one side
  const hangF = (dmg.frontBumper || 0) > 0.5 ? 0.1 : 0, hangR = (dmg.rearBumper || 0) > 0.5 ? 0.1 : 0;
  P.bump.position.set(bf.x, bf.y - 0.05 * Math.min(1, dmg.frontBumper || 0) - hangF * W / 2, bf.z - 0.3 * f);
  P.bump.rotation.z = hangF;
  P.bumpR.position.set(br.x, br.y - 0.05 * Math.min(1, dmg.rearBumper || 0) - hangR * W / 2, br.z + 0.26 * r);
  P.bumpR.rotation.z = -hangR;
  for (const [o, z0] of P.ends.fr) o.position.z = z0 - 0.32 * f;
  for (const [o, z0] of P.ends.rr) o.position.z = z0 + 0.28 * r;
  const lampsBroken = (dmg.headlights || 0) > 0.5;
  P.headMeshes.forEach((m, i) => { m.visible = !(lampsBroken && i === 0) && !((dmg.headlights || 0) > 0.9); });
  P.mirrors.forEach((m, i) => { m.visible = (i === 0 ? sl : sr) < 0.5 && (dmg.mirrors || 0) < 0.8; });
  const total = Object.values(dmg).reduce((a, b) => a + b, 0);
  const paint = model.userData.paint;
  paint.roughness = 0.35 + Math.min(0.4, total * 0.08); paint.clearcoat = Math.max(0.2, 1 - total * 0.2);
  P.ws.material = (dmg.windscreen || 0) > 0.4 ? crackedGlass(P.wsBase) : P.wsBase;
}

let cracked = null;
function crackedGlass(base) {
  if (cracked) return cracked;
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = 'rgba(20,28,34,0.85)'; x.fillRect(0, 0, 256, 256);
  x.strokeStyle = 'rgba(235,240,245,0.85)'; x.lineWidth = 1.5;
  for (let k = 0; k < 22; k++) { const a = Math.random() * 7; x.beginPath(); x.moveTo(90, 120); let px = 90, py = 120; for (let s = 0; s < 6; s++) { px += Math.cos(a + (Math.random() - 0.5)) * 22; py += Math.sin(a + (Math.random() - 0.5)) * 22; x.lineTo(px, py); } x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  cracked = base.clone(); cracked.map = t; cracked.opacity = 0.9;
  return cracked;
}

// Small lit gauge face for the cockpit binnacle: speedo and rev counter (static, the HUD shows live values).
let gaugeTex = null;
function gaugeTexture() {
  if (gaugeTex) return gaugeTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 84; const x = c.getContext('2d');
  x.fillStyle = '#0b0d10'; x.fillRect(0, 0, 256, 84);
  for (const cx of [64, 192]) {
    x.strokeStyle = '#d8e6f0'; x.lineWidth = 2; x.beginPath(); x.arc(cx, 46, 34, Math.PI * 0.8, Math.PI * 2.2); x.stroke();
    for (let k = 0; k <= 8; k++) { const a = Math.PI * 0.8 + k * Math.PI * 1.4 / 8; x.beginPath(); x.moveTo(cx + Math.cos(a) * 28, 46 + Math.sin(a) * 28); x.lineTo(cx + Math.cos(a) * 34, 46 + Math.sin(a) * 34); x.stroke(); }
    x.strokeStyle = '#ff7a2a'; x.lineWidth = 3; x.beginPath(); x.moveTo(cx, 46); x.lineTo(cx - 22, 58); x.stroke();
  }
  x.fillStyle = '#9fb3c2'; x.font = 'bold 10px sans-serif'; x.textAlign = 'center'; x.fillText('km/h', 64, 76); x.fillText('x1000', 192, 76);
  gaugeTex = new THREE.CanvasTexture(c); gaugeTex.colorSpace = THREE.SRGBColorSpace;
  return gaugeTex;
}
