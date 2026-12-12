import * as THREE from 'three';
import { buildCarModel, applyDamageLook } from '../src/carModel.js';
import { CARS, CAR_ORDER } from '../src/cars.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(1400, 700); document.body.appendChild(r.domElement);
r.toneMapping = THREE.ACESFilmicToneMapping;
const s = new THREE.Scene(); s.background = new THREE.Color(0xbcc6cf);
s.add(new THREE.HemisphereLight(0xffffff, 0x666655, 1.5)); const d = new THREE.DirectionalLight(0xffffff, 2.5); d.position.set(5, 10, 8); s.add(d);
const g = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.MeshStandardMaterial({ color: 0x777777 })); g.rotation.x = -Math.PI / 2; s.add(g);
const dmg = new URLSearchParams(location.search).get('dmg');
CAR_ORDER.forEach((id, i) => {
  const m = buildCarModel(CARS[id], CARS[id].defaultColor === 0x161616 ? 0x333333 : CARS[id].defaultColor);
  m.position.set(((i % 4) - 1.5) * 6.2, 0, (Math.floor(i / 4) - 0.5) * 7); m.rotation.y = Math.PI / 2 + (dmg ? 0.6 : -0.5);
  if (dmg) applyDamageLook(m, dmg === 'ws' ? { windscreen: 0.6 } : dmg === 'f' ? { frontBumper: 0.8, bonnet: 0.7 } : { frontBumper: 0.8, bonnet: 0.7, headlights: 0.7, leftDoors: 0.6, windscreen: 0.6 });
  s.add(m);
});
const c = new THREE.PerspectiveCamera(30, 2, 0.1, 200); c.position.set(0, 14, 26); c.lookAt(0, 0, 1);
r.render(s, c); window.done = true;
