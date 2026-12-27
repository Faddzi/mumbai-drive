import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Post } from './gfx/post.js';
import { GFX } from './gfx/enhance.js';
import { PlanarReflection } from './gfx/reflect.js';
import { Particles } from './gfx/particles.js';
import { cloudDome, loadHDRI, hdriRotation } from './gfx/sky.js';
import { lampBeams, headBeams } from './gfx/volumetric.js';
import { Atmosphere } from './atmosphere.js';
import { RoadGraph, sampleAt } from './roadgraph.js';
import { Traffic } from './traffic.js';
import { Pedestrians } from './peds.js';
import { SignalView } from './signals.js';
import { Rules } from './rules.js';
import * as FORT from './data/city.js';
import { CityMap } from './map.js';
import { Car } from './car.js';
import { buildCarModel, updateCarModel, applyDamageLook } from './carModel.js';
import { CARS, rupees, lakh } from './cars.js';
import { Progress } from './progress.js';
import * as COND from './condition.js';
import { Missions } from './missions.js';
import { UI } from './ui.js';
import { Input } from './input.js';
import { TouchControls } from './touch.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';

const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
document.body.classList.toggle('is-touch', isTouch);

const loadSaved = () => { try { return JSON.parse(localStorage.getItem('md-settings') || '{}'); } catch { return {}; } };
// ---- graphics quality (Low on phones, High on laptops, Ultra for strong PCs; changeable in the menu) ----
const savedQ = loadSaved().quality;
const quality = ['low', 'high', 'ultra'].includes(savedQ) ? savedQ : (isTouch ? 'low' : 'high');
const HQ = quality !== 'low', ULTRA = quality === 'ultra';

// ---- renderer / scene ----
const renderer = new THREE.WebGLRenderer({ antialias: HQ, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, HQ ? 2 : 1.3));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.72;
renderer.shadowMap.enabled = true;
// soft shadows: filtered PCF on Low/High, variance shadow maps with a wide blur on Ultra
renderer.shadowMap.type = ULTRA ? THREE.VSMShadowMap : THREE.PCFShadowMap;
document.getElementById('view').appendChild(renderer.domElement);

const scene = new THREE.Scene();
// Physical sky: warm afternoon sun over the city, with slight Mumbai haze
const sky = new Sky();
sky.scale.setScalar(5000);
const su = sky.material.uniforms;
su.turbidity.value = 7; su.rayleigh.value = 1.6; su.mieCoefficient.value = 0.008; su.mieDirectionalG.value = 0.85;
const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(52), THREE.MathUtils.degToRad(215));
su.sunPosition.value.copy(sunDir);
scene.add(sky);
// procedural clouds (and stars at night) over the physical sky
const clouds = cloudDome(!HQ); clouds.material.uniforms.uSun.value.copy(sunDir); scene.add(clouds);
// Image-based lighting from the sky (high dynamic range), so paint, glass and buildings pick up its colour
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene(); const skyCopy = sky.clone(); envScene.add(skyCopy, new THREE.Mesh(clouds.geometry, clouds.material));
scene.environment = pmrem.fromScene(envScene, 0.02).texture;
const skyEnv = scene.environment;
// a real HDRI sky photo replaces the procedural one on clear days, once it has downloaded
let hdri = null;
loadHDRI(renderer, ULTRA ? '2k' : '1k', h => { if (!h) return; hdri = h; hdri.rot = hdriRotation(h.sunDir, sunDir); if (worldReady) applyAtmos(); });
scene.environmentIntensity = 0.2;
scene.fog = new THREE.Fog(0xd6d0c2, 180, HQ ? 750 : 450);

const hemi = new THREE.HemisphereLight(0xf3ece0, 0x6a5a45, 0.45);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffdcae, 3.2);
sun.castShadow = true;
sun.shadow.mapSize.set(ULTRA ? 4096 : HQ ? 2048 : 1024, ULTRA ? 4096 : HQ ? 2048 : 1024);
sun.shadow.radius = ULTRA ? 7 : HQ ? 3 : 1; sun.shadow.blurSamples = 16;
const SH = HQ ? 110 : 60;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 1, far: 900 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
scene.add(sun, sun.target);
function followSun(x, z) {
  // keep the shadow box centred on the car, snapped to texels to avoid shimmering
  const step = (2 * SH) / sun.shadow.mapSize.x;
  const sx = Math.round(x / step) * step, sz = Math.round(z / step) * step;
  sun.target.position.set(sx, 0, sz);
  sun.position.set(sx + sunDir.x * 400, sunDir.y * 400, sz + sunDir.z * 400);
}

const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 6000);
// Screen effects: colour grade on every level; sun shafts and bloom from High; AO and motion blur on Ultra
const post = new Post(renderer, scene, camera, quality);
const bloom = post.bloom || null;
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
  if (reflection) reflection.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

const map = new CityMap(FORT, scene, { mobile: isTouch, tier: quality });
// planar reflections on the road: always on Ultra, in the rain on High
const reflection = HQ ? new PlanarReflection(renderer, scene, { scale: ULTRA ? 0.5 : 0.33, hide: map.roadMeshes }) : null;
// volumetric light cones under the street lamps
const lampLight = lampBeams(map);
// particles: smoke, dust, spray (normal blending) and sparks (glowing)
const fx = new Particles(scene, ULTRA ? 4000 : HQ ? 1800 : 600), sparks = new Particles(scene, ULTRA ? 600 : 250, true);
let headLight = null;
// ---- your cars (saved progress) ----
const progress = new Progress(loadSaved().money);
let testDrive = null; // { model, color, t, cond }
const activeEntry = () => testDrive || progress.car;
const activeCond = () => activeEntry().cond;
const car = new Car(FORT.HOME.bay, CARS[progress.car.model]);
let model = null, worldReady = false;
function setModel() {
  const e = activeEntry(), spec = CARS[e.model];
  if (model) scene.remove(model);
  model = buildCarModel(spec, e.color, testDrive ? 'TEST DRIVE' : e.plate);
  model.traverse(o => { if (o.isMesh) o.castShadow = true; });
  scene.add(model);
  if (worldReady && cubeRT) for (const m of [model.userData.paint, model.userData.glass]) m.envMap = cubeRT.texture;
  if (worldReady) atmos.setModel(model);
  headLight = headBeams(model, spec);
  applyDamageLook(model, e.cond.damage);
}
setModel();

map.updateTiles(car.x, car.z, true);
const graph = new RoadGraph(FORT.ROADS);
const signalView = new SignalView(graph, scene);
const traffic = new Traffic(graph, scene, HQ ? 60 : 30, car);
traffic.addBreakers(map.breakers || []);
const peds = new Pedestrians(map.zebras, scene, HQ ? 14 : 8);
const isRush = () => settings.time === 'rush';
function applyDensity() {
  traffic.setActive(isRush() ? traffic.all.length : (HQ ? 36 : 18));
  peds.rate = isRush() ? 2.2 : 1;
}
const rules = new Rules(graph, {});
Object.defineProperty(rules, 'money', { get: () => progress.s.money, set: v => { progress.s.money = v; } });
// parked cars under the home building (every car you own except the one you are driving)
const parkedGroup = new THREE.Group(); scene.add(parkedGroup);
const parkedMats = [];
let parkedObstacles = [];
function buildParked() {
  parkedGroup.clear(); parkedMats.length = 0; parkedObstacles = [];
  progress.owned.forEach((c, i) => {
    if (!testDrive && c === progress.car) return;
    const slot = FORT.HOME.slots[i]; if (!slot) return;
    const spec = CARS[c.model], m = buildCarModel(spec, c.color, c.plate);
    applyDamageLook(m, c.cond.damage);
    m.position.set(slot.x, 0, slot.z); m.rotation.y = slot.heading;
    m.traverse(o => { if (o.isMesh) o.castShadow = true; });
    parkedGroup.add(m); parkedMats.push(m.userData.paint);
    if (cubeRT) m.userData.paint.envMap = cubeRT.texture;
    parkedObstacles.push({ x: slot.x, z: slot.z, heading: slot.heading, len: spec.L, wid: spec.W });
  });
}
const input = new Input();
const touch = isTouch ? new TouchControls(input, () => car.transmission, () => car.spec) : null;
if (touch) input.touch = touch;
const hud = new Hud(map);
// Live reflections (laptops): a cube camera near the car captures the street a few times a second,
// so wet roads, car paint and glass reflect the real buildings and lights around them.
let cubeCam = null, cubeRT = null, cubeTick = 0;
if (HQ) {
  cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  cubeCam = new THREE.CubeCamera(0.5, 500, cubeRT);
  scene.add(cubeCam);
  for (const m of [map.mats.asphalt, map.mats.pave, model.userData.paint, model.userData.glass]) { m.envMap = cubeRT.texture; }
  for (const m of parkedMats) m.envMap = cubeRT.texture;
}
function updateReflections() {
  if (!cubeCam || ++cubeTick % 8) return;
  model.visible = false;
  const rainVis = atmos.rain.visible; atmos.rain.visible = false;
  cubeCam.position.set(car.x, 1.2, car.z);
  cubeCam.update(renderer, scene);
  model.visible = true; atmos.rain.visible = rainVis;
}
const atmos = new Atmosphere({ scene, renderer, sky, sun, hemi, map, car, model, HQ, bloom });
const sound = new Sound();
worldReady = true;
buildParked();

// ---- missions, garage and phone ----
const missions = new Missions(graph, scene, FORT);
missions.makeParked = k => { const m = buildCarModel(CARS[k < 0 ? 'citi' : 'scorpian'], k < 0 ? 0x8c8f94 : 0xf2f2f2, 'MH 01 CD 4521'); m.traverse(o => { if (o.isMesh) o.castShadow = true; }); return m; };
let navTarget = null;
const ZONES = [{ kind: 'garage', ...FORT.HOME.bay, label: 'your garage' }, { kind: 'workshop', ...FORT.WORKSHOP.bay, label: 'the mechanic' }];
function zoneAt() {
  if (car.speedKmh > 3) return null;
  return ZONES.find(z => Math.hypot(car.x - z.x, car.z - z.z) < 4.5) || null;
}
function loadCar(spec) {
  car.load(spec);
  car.transmission = spec.gearboxes.includes(settings.transmission) ? settings.transmission : spec.gearboxes[0];
  transSel.value = car.transmission;
}
function teleport(p) {
  map.updateTiles(p.x, p.z, true);
  car.x = p.x; car.z = p.z; car.heading = p.heading; car.v = 0; car.yawRate = 0; car.steerAngle = 0;
  camInit = false;
}
function scaledPrice(spec) { return spec.parts; }
const game = {
  progress, missions,
  get car() { return car; },
  onClose() { paused = false; },
  resale(c) { const s = CARS[c.model]; return Math.max(s.price * 0.1, Math.round((s.price * 0.6 - COND.repairTotal(c.cond, s)) / 1000) * 1000); },
  switchCar(uid) {
    if (testDrive) return;
    progress.select(uid);
    loadCar(CARS[progress.car.model]); teleport(FORT.HOME.bay);
    setModel(); buildParked(); applyCondition(true);
    hud.toast({ text: `Now driving your ${car.base.name}`, good: true });
  },
  buy(id, color) {
    const c = progress.buy(id, color);
    if (!c) return hud.toast({ text: 'Not enough money (or the garage is full).', good: false });
    sound.event({ type: 'cash' });
    hud.toast({ text: `Bought a ${CARS[id].name}! It is parked in your garage.`, money: -CARS[id].price, good: true });
    buildParked();
  },
  sell(uid) {
    const c = progress.owned.find(o => o.uid === uid); if (!c) return;
    const v = game.resale(c);
    if (progress.sell(uid, v)) { hud.toast({ text: `Sold the ${CARS[c.model].name}`, money: v, good: true }); buildParked(); }
  },
  testDrive(id, color) {
    if (testDrive) endTestDrive('');
    testDrive = { model: id, color, t: 300, cond: COND.newCondition(), plate: 'TEST DRIVE' };
    loadCar(CARS[id]); setModel(); buildParked(); applyCondition(true);
    hud.say(`Test drive: ${CARS[id].name} for 5 minutes. ${CARS[id].gearboxes[0] === 'auto' ? 'Automatic: brake, select D.' : 'Manual.'} Return to the HOME bay to hand it back.`, 6);
  },
  repair(choice) {
    const e = activeEntry(), spec = CARS[e.model];
    const lines = COND.quote(e.cond, spec);
    let total = 0;
    for (const l of lines) if (choice[l.key]) total += (choice[l.key] === 'local' ? l.local : l.genuine) + l.labour;
    if (total > progress.money) return;
    progress.money -= total;
    COND.applyRepairs(e.cond, choice);
    applyDamageLook(model, e.cond.damage); applyCondition(true);
    sound.event({ type: 'cash' });
    hud.toast({ text: `Paid the mechanic`, money: -total, good: true });
    save();
  },
  towPrice() { return Math.round((1200 + 300 * Math.sqrt(car.base.parts)) / 100) * 100; },
  tow(to) {
    const p = game.towPrice(); progress.money -= p;
    teleport(to === 'home' ? FORT.HOME.bay : FORT.WORKSHOP.bay);
    car.running = false; car.engineW = 0; car.gear = 0; car.autoMode = 'P';
    hud.toast({ text: 'Tow truck took you to the mechanic', money: -p, good: false });
    if (missions.active) missions.cancel('Job cancelled: the car was towed.');
  },
  jumpStart() {
    const c = activeCond();
    if (c.wear.battery >= 0.2) return hud.toast({ text: 'The battery is fine: no jump-start needed.', good: true });
    progress.money -= 500; c.wear.battery = 0.22;
    hud.toast({ text: 'Jump-started. Get a new battery at the mechanic soon.', money: -500, good: false });
  },
  mapData() {
    const a = missions.active, st = a && a.stops[a.stage];
    const dest = navTarget ? { ...navTarget, dist: Math.hypot(navTarget.x - car.x, navTarget.z - car.z) } : null;
    return { base: hud.miniBase, bounds: FORT.BOUNDS, places: missions.places, home: FORT.HOME.bay, workshop: FORT.WORKSHOP.bay, car: { x: car.x, z: car.z, heading: car.heading },
      route: hud.route || (navTarget && missions.findRoute(car.x, car.z, navTarget.x, navTarget.z)), job: st, dest };
  },
  // Destination from a tap on the map: snap to the nearest road
  navToPoint(x, z, name) {
    const loc = graph.locate(x, z, 60);
    if (!loc) { hud.say('No road there: tap closer to a street.', 3); return false; }
    const p = sampleAt(loc.edge.pts, loc.edge.cum, loc.s);
    const near = missions.places.find(q => Math.hypot(q.x - p.x, q.z - p.z) < 40);
    navTarget = { x: p.x, z: p.z, name: name || (near ? near.name : loc.edge.name) };
    missions.routeFor = null; missions.routeForT = -99;
    hud.say(`Route to ${navTarget.name} shown on the map${missions.active ? ' (your job route shows first)' : ''}.`, 3);
    return true;
  },
  clearNav() { navTarget = null; },
  navTo(to) { const z = to === 'home' ? FORT.HOME.bay : FORT.WORKSHOP.bay; navTarget = { x: z.x, z: z.z, name: to === 'home' ? 'Home' : 'Fort Motor Works' }; missions.routeForT = -99; hud.say(`Route to ${to === 'home' ? 'home' : 'Fort Motor Works'} shown on the map.`, 3); },
  refreshJobs() { missions.makeOffers(car, jobCtx()); },
  resetAll() { progress.reset(); try { localStorage.removeItem('md-settings'); } catch {} location.reload(); },
};
const ui = new UI(game);
const jobCtx = () => ({ night: settings.time === 'night', rain: settings.weather === 'rain', carLen: car.spec.L || 3.5, testPassed: progress.s.testPassed });
function openPhone() {
  if (!missions.offers.length || missions.offerT > 180) missions.makeOffers(car, jobCtx());
  paused = true; ui.show('phone');
}
function openZone(z) {
  paused = true;
  if (z.kind === 'garage' && testDrive) { endTestDrive('Thanks for the test drive!'); paused = false; return; }
  ui.show(z.kind);
}
function endTestDrive(msg) {
  const td = testDrive; if (!td) return;
  const spec = CARS[td.model], dmg = COND.repairTotal(td.cond, spec);
  testDrive = null;
  if (dmg > 0) { progress.money -= dmg; hud.toast({ text: `The dealer charged you for damage to the ${spec.name}`, money: -dmg, good: false }); }
  if (msg) hud.toast({ text: msg, good: true });
  loadCar(CARS[progress.car.model]); teleport(FORT.HOME.bay); setModel(); buildParked(); applyCondition(true);
}

// Driving condition: weather, wear and damage change grip, brakes, clutch and power.
let condT = 0;
function applyCondition(force) {
  const paddle = car.paddle;
  const eff = COND.effectiveSpec(car.base, activeCond(), atmos.wet);
  car.spec = eff; car.paddle = paddle;
}
applyCondition(true);

// ---- settings (kept between visits) ----
const settings = Object.assign({ transmission: 'manual', coach: true, camera: 'chase', quality, time: 'day', weather: 'dry' }, loadSaved());
function save() { try { delete settings.money; localStorage.setItem('md-settings', JSON.stringify(settings)); } catch {} progress.save(); }
setInterval(save, 5000);
car.transmission = car.base.gearboxes.includes(settings.transmission) ? settings.transmission : car.base.gearboxes[0];
let camMode = settings.camera;
const lights = { indicator: null, hazard: false, head: false, brake: false };
let paused = true;
let indicatorTurn = 0; // heading accumulated since indicator on, for self-cancel

// ---- menu ----
const menu = document.getElementById('menu');
const startBtn = document.getElementById('start');
const transSel = document.getElementById('opt-trans');
const coachChk = document.getElementById('opt-coach');
const qualSel = document.getElementById('opt-quality');
qualSel.value = quality;
qualSel.onchange = () => { settings.quality = qualSel.value; save(); location.reload(); };
const timeSel = document.getElementById('opt-time'), wxSel = document.getElementById('opt-weather');
timeSel.value = settings.time; wxSel.value = settings.weather;
const applyAtmos = () => { applyDensity(); atmos.apply(settings.time, settings.weather); applyLook(); sound.setRain && sound.setRain(settings.weather === 'rain'); };
// time of day / weather for the new graphics: sky, wetness, reflections, sun shafts, light cones, colour grade
const look = { wet: 0, reflect: 0, lampBeam: 0, headBeam: 0, rays: 0 };
function applyLook() {
  const night = settings.time === 'night', wet = settings.weather === 'rain', rush = settings.time === 'rush';
  const cu = clouds.material.uniforms;
  cu.uCover.value = wet ? 0.97 : rush ? 0.3 : 0.42; cu.uDark.value = wet ? 0.75 : 0; cu.uNight.value = night ? 1 : 0;
  // the HDRI photo is used on clear days; rain and night keep the procedural sky
  const useHdri = hdri && !night && !wet;
  if (useHdri) {
    scene.background = hdri.texture; scene.environment = hdri.envMap;
    scene.backgroundRotation.set(0, hdri.rot, 0); scene.environmentRotation.set(0, hdri.rot, 0);
    scene.backgroundIntensity = rush ? 0.85 : 1; scene.environmentIntensity = rush ? 0.3 : 0.38;
    sky.visible = false; clouds.visible = false;
  } else {
    scene.backgroundRotation.set(0, 0, 0); scene.environmentRotation.set(0, 0, 0); scene.backgroundIntensity = 1;
    if (!night) scene.environment = skyEnv;
    clouds.visible = true;
  }
  look.wet = wet ? 1 : 0;
  look.reflect = !reflection ? 0 : wet ? 0.95 : (ULTRA ? (night ? 0.45 : 0.3) : 0);
  look.lampBeam = night ? (wet ? 0.16 : 0.08) : (wet ? 0.03 : 0);
  look.headBeam = night ? (wet ? 0.12 : 0.05) : (wet ? 0.04 : 0);
  look.rays = night || wet ? 0 : rush ? 1.4 : 0.9;
  post.setGrade(night ? 'night' : wet ? 'rain' : rush ? 'rush' : 'day');
  if (bloom && !night) { bloom.enabled = ULTRA; bloom.strength = 0.18; bloom.threshold = 0.95; }
  fx.uLight.value = night ? 0.35 : wet ? 0.7 : 1;
}

// ---- particles: exhaust, tyre smoke, dust, rain splashes and spray, crash sparks ----
let fxPrevHeading = 0, exhaustAcc = 0;
const rnd = (a = 1) => (Math.random() - 0.5) * a;
function emitParticles(dt, ctl) {
  const [fx_, fz_] = car.forward, L = car.spec.L || 3.5, W = car.spec.W || 1.5, sp = Math.abs(car.v);
  const lx = fz_, lz = -fx_; // car's left
  const at = (side, along) => [car.x + lx * side + fx_ * along, car.z + lz * side + fz_ * along];
  const rate = HQ ? 1 : 0.4;
  // exhaust from the tailpipe (right rear on most cars here), thicker on a cold start and with a diesel
  if (car.running) {
    exhaustAcc += dt * (4 + ctl.throttle * 30) * (car.spec.sound && car.spec.sound.diesel ? 1.8 : 1) * rate;
    while (exhaustAcc > 1) { exhaustAcc--; const [x, z] = at(-W * 0.3, -L / 2 - 0.1); fx.emit('exhaust', x, 0.32, z, -fx_ * 1.5 + rnd(0.4) + car.v * fx_ * 0.6, 0.3 + Math.random() * 0.3, -fz_ * 1.5 + rnd(0.4) + car.v * fz_ * 0.6, 0.18, 1.2 + Math.random()); }
  }
  // tyre smoke: wheelspin, locked-up braking, or sliding sideways
  let dh = car.heading - fxPrevHeading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
  fxPrevHeading = car.heading;
  const latAcc = Math.abs(dh / Math.max(dt, 1e-3) * car.v);
  const slide = latAcc > (car.spec.grip || 1) * 9.81 * 0.85 && sp > 6;
  const lock = ctl.brake > 0.85 && sp > 10 && settings.weather !== 'rain';
  if ((car.wheelspin && sp < 25) || slide || lock) {
    const n = Math.ceil(3 * rate);
    for (let i = 0; i < n; i++) for (const side of [W / 2 - 0.2, -(W / 2 - 0.2)]) {
      const [x, z] = at(side, car.wheelspin ? -L * 0.3 : L * 0.3 * (lock ? 1 : -1));
      fx.emit('smoke', x + rnd(0.3), 0.25, z + rnd(0.3), rnd(1) + car.v * fx_ * 0.3, 0.4 + Math.random() * 0.6, rnd(1) + car.v * fz_ * 0.3, 0.5, 1.5 + Math.random() * 1.5);
    }
  }
  // dust when driving on bare ground
  if (sp > 4 && !map.onRoad(car.x, car.z, 2) && Math.random() < rate) for (const side of [W / 2, -W / 2]) {
    const [x, z] = at(side, -L * 0.35); fx.emit('dust', x, 0.2, z, rnd(1.5) - fx_ * sp * 0.15, 0.6 + Math.random(), rnd(1.5) - fz_ * sp * 0.15, 0.5, 1.6 + Math.random());
  }
  if (settings.weather === 'rain') {
    // raindrops splashing on the ground around the camera
    const nSplash = Math.round((ULTRA ? 40 : HQ ? 22 : 8) * dt * 60);
    for (let i = 0; i < nSplash; i++) {
      const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 22;
      fx.emit('splash', camera.position.x + Math.cos(a) * d, 0.14, camera.position.z + Math.sin(a) * d, rnd(0.8), 1 + Math.random() * 1.5, rnd(0.8), 0.06, 0.25);
    }
    // spray thrown up by tyres
    const spray = (x, z, hx, hz, v) => { if (v > 6 && Math.random() < rate) fx.emit('spray', x + rnd(0.6), 0.25, z + rnd(0.6), -hx * v * 0.25 + rnd(1), 0.8 + Math.random(), -hz * v * 0.25 + rnd(1), 0.4, 0.9); };
    for (const side of [W / 2 - 0.2, -(W / 2 - 0.2)]) { const [x, z] = at(side, -L * 0.35); spray(x, z, fx_, fz_, sp); }
    for (const v of traffic.list) { const dx = v.x - camera.position.x, dz = v.z - camera.position.z; if (dx * dx + dz * dz < 2500) spray(v.x - Math.sin(v.heading) * v.T.len * 0.4, v.z - Math.cos(v.heading) * v.T.len * 0.4, Math.sin(v.heading), Math.cos(v.heading), v.v); }
  }
}
function crashParticles(e) {
  const [fx_, fz_] = car.forward, L = car.spec.L || 3.5, side = e.along || 0;
  const x = car.x + fx_ * L / 2 * Math.sign(side || 1), z = car.z + fz_ * L / 2 * Math.sign(side || 1);
  const n = Math.min(80, Math.round(e.impact * (HQ ? 8 : 3)));
  for (let i = 0; i < n; i++) {
    sparks.emit('spark', x + rnd(1), 0.5 + Math.random() * 0.4, z + rnd(1), rnd(6), 1 + Math.random() * 4, rnd(6), 0.08, 0.4 + Math.random() * 0.6);
    if (i % 3 === 0) fx.emit('debris', x + rnd(1), 0.6, z + rnd(1), rnd(4), 1 + Math.random() * 3, rnd(4), 0.07, 2.5);
  }
  for (let i = 0; i < n / 4; i++) fx.emit('smoke', x + rnd(1), 0.6, z + rnd(1), rnd(1), 0.5, rnd(1), 0.6, 2);
}
timeSel.onchange = () => { settings.time = timeSel.value; save(); applyAtmos(); };
wxSel.onchange = () => { settings.weather = wxSel.value; save(); applyAtmos(); };
applyAtmos();
transSel.value = settings.transmission; coachChk.checked = settings.coach;
document.getElementById('help-keys').style.display = isTouch ? 'none' : '';
document.getElementById('help-touch').style.display = isTouch ? '' : 'none';
transSel.onchange = () => { if (!car.base.gearboxes.includes(transSel.value)) { transSel.value = car.transmission; hud.say(`The ${car.base.name} only has ${car.base.gearboxes[0] === 'auto' ? 'an automatic' : 'a manual'} gearbox.`, 3); return; } settings.transmission = transSel.value; save(); };
coachChk.onchange = () => { settings.coach = coachChk.checked; save(); };
function openMenu() { paused = true; menu.classList.add('show'); startBtn.textContent = 'Resume'; }
function closeMenu() {
  if (car.transmission !== settings.transmission && car.base.gearboxes.includes(settings.transmission)) car.setTransmission(settings.transmission);
  paused = false; menu.classList.remove('show'); sound.start();
  if (isTouch && document.documentElement.requestFullscreen && !document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
  }
}
startBtn.onclick = closeMenu;

// ---- actions ----
function handleAction(a, ctl) {
  if (a === 'pause') { if (ui.open) return ui.hide(); return paused ? closeMenu() : openMenu(); }
  if (a === 'phone' && !menu.classList.contains('show')) { if (ui.open === 'phone') return ui.hide(); return openPhone(); }
  if (a === 'map' && !menu.classList.contains('show')) { if (ui.open === 'map') return ui.hide(); paused = true; return ui.show('map'); }
  if (a === 'garage' && !ui.open) { const z = zoneAt(); if (z) return openZone(z); if (!paused) hud.say('Garage: stop in the yellow HOME bay. Mechanic: the white SERVICE bay at Fort Motor Works.', 4); return; }
  if (paused) return;
  if (a === 'ignition') {
    if (!car.running && car.cranking <= 0) {
      const cond = activeCond(), why = COND.undriveable(cond);
      if (why) { hud.say(why + ' The car cannot be driven: call a tow truck from your phone (P).', 6, 'warn'); return; }
      if (car.transmission === 'manual' && car.gear !== 0 && ctl.clutch < 0.8) {
        hud.say('Press the clutch fully, or select neutral, before starting the engine.', 4, 'warn'); return;
      }
      if (car.transmission === 'auto' && !['P', 'N'].includes(car.autoMode)) {
        hud.say('An automatic only starts in P or N.', 4, 'warn'); return;
      }
    }
    if (!car.running && car.cranking <= 0) {
      const cond = activeCond(), b = cond.wear.battery;
      COND.onCrank(cond);
      if (b < 0.05) { sound.event({ type: 'nostart' }); hud.say('Click... click. The battery is flat. Call roadside help from your phone (P).', 6, 'warn'); return; }
      car.ignition(b < 0.2 && Math.random() < 0.4, b < 0.25);
      return;
    }
    car.ignition();
  } else if (a.startsWith('gear:')) car.requestGear(+a.slice(5), ctl.clutch);
  else if (a === 'auto:P') car.requestAutoMode('P');
  else if (a === 'auto:D') car.requestAutoMode('D');
  else if (a === 'shiftUp') car.shiftBy(1, ctl.clutch);
  else if (a === 'shiftDown') car.shiftBy(-1, ctl.clutch);
  else if (a === 'indL' || a === 'indR') {
    const side = a === 'indL' ? 'left' : 'right';
    lights.indicator = lights.indicator === side ? null : side; indicatorTurn = 0; blinkStart = performance.now();
    hud.say(lights.indicator ? `${side === 'left' ? 'Left' : 'Right'} indicator ON: it switches off by itself after the turn` : 'Indicator off', 1.6);
    sound.tick(true);
  } else if (a === 'hazard') { lights.hazard = !lights.hazard; blinkStart = performance.now(); hud.say('Hazard lights ' + (lights.hazard ? 'ON' : 'off'), 1.6); sound.tick(true); }
  else if (a === 'lights') lights.head = !lights.head;
  else if (a === 'camera') { camMode = camMode === 'chase' ? 'cockpit' : 'chase'; settings.camera = camMode; save(); }
  else if (a === 'mode') { const m = car.transmission === 'manual' ? 'auto' : 'manual'; car.setTransmission(m); if (car.transmission === m) { settings.transmission = m; transSel.value = m; save(); } }
  else if (a === 'coach') { settings.coach = !settings.coach; coachChk.checked = settings.coach; save(); hud.say('Learner coach ' + (settings.coach ? 'on' : 'off'), 2); }
  else if (a === 'help') openMenu();
}

// ---- camera ----
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camInit = false;
function updateCamera(dt) {
  const [fx, fz] = car.forward;
  const cockpit = camMode === 'cockpit', eye = model.userData.eye || { x: -0.36, y: 1.3, z: -0.3 };
  model.userData.cockpit.visible = cockpit;
  for (const m of model.userData.exterior) m.visible = true;
  if (cockpit) for (const m of model.userData.cockpitHide || model.userData.exterior) m.visible = false;
  if (cockpit) {
    // driver sits on the right: car's -x side
    const rx = -fz, rz = fx; // car's right-hand side vector
    const side = -eye.x;
    camera.position.set(car.x + rx * side + fx * eye.z, eye.y, car.z + rz * side + fz * eye.z);
    camera.lookAt(camera.position.x + fx * 10, eye.y - 0.2, camera.position.z + fz * 10);
    camera.fov = 75; camera.updateProjectionMatrix();
    camInit = false;
    return;
  }
  camera.fov = 60; camera.updateProjectionMatrix();
  const back = car.v < -0.5 ? -1 : 1, dist = 4.6 + (car.spec.L || 3.5) * 0.55;
  const target = new THREE.Vector3(car.x - fx * dist * back, 2.2 + (car.spec.L || 3.5) * 0.12, car.z - fz * dist * back);
  const look = new THREE.Vector3(car.x + fx * 3, 1.0, car.z + fz * 3);
  if (!camInit) { camPos.copy(target); camLook.copy(look); camInit = true; }
  const k = 1 - Math.exp(-dt * 5);
  camPos.lerp(target, k); camLook.lerp(look, 1 - Math.exp(-dt * 10));
  camera.position.copy(camPos); camera.lookAt(camLook);
}
let joltA = 0, joltT = 9;
const joltY = () => joltA * Math.exp(-joltT * 6) * Math.sin(joltT * 32);

// ---- bumping into traffic ----
function obstacleCircles(o) {
  const fx = Math.sin(o.heading), fz = Math.cos(o.heading), k = o.len / 2 - o.wid / 2;
  return [-k, 0, k].map(off => [o.x + fx * off, o.z + fz * off, o.wid / 2]);
}
function collideTraffic() {
  const [fx, fz] = car.forward, L = car.spec.L || 3.5, W = car.spec.W || 1.48;
  const rad = W / 2 + 0.06, k = L / 2 - W / 2 - 0.05;
  const test = (circles, kind, onHit) => {
    for (const [cx, cz, r] of circles) for (const off of [-k, 0, k]) {
      const px = car.x + fx * off, pz = car.z + fz * off;
      const d = Math.hypot(px - cx, pz - cz);
      if (d < r + rad && d > 0.001) { car.collide((px - cx) / d, (pz - cz) / d, r + rad - d, kind); if (onHit) onHit(); }
    }
  };
  for (const v of traffic.list) {
    if (Math.hypot(v.x - car.x, v.z - car.z) > 16) continue;
    test(traffic.circles(v), 'traffic', () => { v.v = 0; });
  }
  for (const o of [...parkedObstacles, ...missions.obstacles]) {
    if (Math.hypot(o.x - car.x, o.z - car.z) > 12) continue;
    test(obstacleCircles(o), 'parked');
  }
}

// ---- street life: zebra crossings, speed breakers, horns ----
const zebraPrev = new Map(), breakerPrev = new Map();
let ambientHonkT = 4, honkHintT = 0;
function streetLife(dt) {
  const [fx, fz] = car.forward, speed = car.speedKmh, L = car.spec.L || 3.5, W = car.spec.W || 1.5;
  // hitting a pedestrian
  const hit = peds.hitTest(car.x, car.z, fx, fz, L, W, Math.abs(car.v));
  if (hit) {
    car.v *= 0.4;
    sound.burst(0.3, 300, 1, 0.5);
    const bill = Math.max(5000, Math.round(speed * 600 / 1000) * 1000);
    rules.add(`You hit a pedestrian at ${Math.round(speed)} km/h! You paid their hospital bill. In real life this is a criminal offence.`, -bill, -40, false, 'ped');
  }
  // zebra crossings: stop for anyone crossing
  for (const zb of peds.near(car.x, car.z, 30)) {
    const dx = car.x - zb.x, dz = car.z - zb.z;
    const d = dx * zb.fx + dz * zb.fz, lat = Math.abs(dx * zb.fz - dz * zb.fx);
    const prev = zebraPrev.get(zb);
    zebraPrev.set(zb, d);
    if (lat > zb.width / 2 + 0.5) continue;
    const busy = peds.crossing(zb);
    if (prev !== undefined && Math.sign(prev) !== Math.sign(d) && busy && speed > 4 && rules.once('zebra', 6))
      rules.add('Did not stop for pedestrians on the zebra crossing (e-challan)', -500, -8, false, 'zebra');
    const approaching = d * (fx * zb.fx + fz * zb.fz) < 0;
    if (busy && approaching && Math.abs(d) < 14 && speed < 3 && rules.once('zebraGood' + zb.x.toFixed(0) + zb.z.toFixed(0), 40))
      rules.add('Stopped for pedestrians at the zebra crossing', 30, 1, true, 'zebra');
  }
  // speed breakers
  for (const b of map.breakers || []) {
    if (Math.abs(b.x - car.x) > 12 || Math.abs(b.z - car.z) > 12) { breakerPrev.delete(b); continue; }
    const dx = car.x - b.x, dz = car.z - b.z;
    const d = dx * b.fx + dz * b.fz, lat = Math.abs(dx * b.fz - dz * b.fx);
    const prev = breakerPrev.get(b); breakerPrev.set(b, d);
    if (prev === undefined || Math.sign(prev) === Math.sign(d) || lat > b.width / 2 + 0.3) continue;
    joltA = Math.min(0.28, 0.03 + speed / 160); joltT = 0;
    sound.burst(0.18, 140, 1.5, Math.min(0.7, 0.15 + speed / 80));
    if (speed > 22 && rules.once('breaker', 5)) rules.add(`Hit a speed breaker at ${Math.round(speed)} km/h: slow to under 20 for them`, 0, -2, false, 'breaker');
    if (speed > 42) {
      const cond = activeCond();
      cond.damage.suspension = Math.min(1, (cond.damage.suspension || 0) + 0.06 + (speed - 42) / 400);
      cond.damage.alignment = Math.min(1, (cond.damage.alignment || 0) + 0.05);
      hud.toast({ text: 'Bang! That speed breaker hurt the suspension and alignment', good: false });
      applyCondition();
    }
  }
  // horns: traffic stuck behind you, plus the usual rush-hour chorus
  for (const h of traffic.honks) {
    const dist = Math.hypot(h.x - car.x, h.z - car.z);
    sound.honk(Math.max(0.05, 0.35 - dist / 120), h.type);
    if (h.atPlayer && settings.coach) {
      const sig = rules.signalAhead, legit = (sig && sig.light !== 'green' && sig.dist < 40) || peds.near(car.x, car.z, 25).some(zb => peds.crossing(zb));
      hud.say(legit ? 'Horns behind you: ignore them, you are right to wait.' : 'Traffic behind is honking: move off when it is safe, or pull over to the left.', 3);
      honkHintT = 3;
    }
  }
  if (isRush() && (ambientHonkT -= dt) <= 0) {
    ambientHonkT = 1.5 + Math.random() * 4;
    const v = traffic.list[Math.floor(Math.random() * traffic.list.length)];
    if (v) { const dist = Math.hypot(v.x - car.x, v.z - car.z); if (dist < 140) sound.honk(Math.max(0.03, 0.22 - dist / 160), v.type); }
  }
}

// ---- main loop ----
let frameNo = 0;
let last = performance.now(), t = 0, prevHeading = car.heading, squealT = 0, blinkStart = performance.now();
const el = { job: document.getElementById('job'), prompt: document.getElementById('prompt') };
el.prompt.addEventListener('click', () => input.actions.push('garage'));
const miniEl = document.getElementById('minimap');
miniEl.addEventListener('click', () => input.actions.push('map'));
miniEl.addEventListener('touchstart', e => { e.preventDefault(); input.actions.push('map'); }, { passive: false });
el.prompt.addEventListener('touchstart', e => { e.preventDefault(); input.actions.push('garage'); }, { passive: false });
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now; t += dt;
  const raw = input.read(dt);
  const ctl = { throttle: raw.throttle, brake: raw.brake, clutch: raw.clutch, steer: -raw.steerRight, handbrake: raw.handbrake };
  for (const a of input.drain()) handleAction(a, ctl);
  if (touch) touch.update(dt, car);
  const cond = activeCond();
  // bent suspension / bad alignment: the car pulls and wobbles
  if (car.spec.steerPull) ctl.steer = Math.max(-1, Math.min(1, ctl.steer + car.spec.steerPull));
  if (car.spec.wobble > 0.2) ctl.steer += car.spec.wobble * 0.05 * Math.sin(t * 11) * Math.min(1, car.speedKmh / 30);

  const crashes = [];
  if (!paused) {
    car.update(dt, ctl);
    map.updateTiles(car.x, car.z);
    map.collideCar(car);
    graph.update(dt);
    traffic.update(dt, { x: car.x, z: car.z, heading: car.heading, speed: car.speedKmh, len: car.spec.L || 3.5 }, (sg, ph) => graph.lightFor(sg, ph), peds.obstacles(), isRush());
    collideTraffic();
    const movers = traffic.list.map(v => ({ x: v.x, z: v.z, heading: v.heading, speed: v.v, len: v.T.len }));
    movers.push({ x: car.x, z: car.z, heading: car.heading, speed: Math.abs(car.v), len: car.spec.L || 3.5 });
    peds.update(dt, car, movers);
    joltT += dt;
    streetLife(dt);
    rules.update(dt, car, lights);
    map.animate(dt);
    COND.wearStep(cond, car, ctl, dt, { throttle: ctl.throttle });
    if ((condT += dt) > 0.5) { condT = 0; applyCondition(); }
    if (cond.wear.brakes < 0.18 && ctl.brake > 0.2 && car.speedKmh > 5 && (squealT -= dt) < 0) { squealT = 1.2; car.emit('squeal'); }
    // indicator self-cancel after turning ~60 degrees and straightening
    if (lights.indicator) {
      let d = car.heading - prevHeading; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
      indicatorTurn += d;
      if (Math.abs(indicatorTurn) > 1.0 && Math.abs(car.steerAngle) < 0.05) { lights.indicator = null; hud.say('Indicator switched off after the turn', 1.5); }
    }
    prevHeading = car.heading;
    if (testDrive && (testDrive.t -= dt) <= 0) endTestDrive('Test drive over: the dealer collected the car. You are back home.');
    if (navTarget && Math.hypot(car.x - navTarget.x, car.z - navTarget.z) < 12) { navTarget = null; hud.say('You have arrived.', 2); }
  }
  lights.brake = ctl.brake > 0.05;
  // indicator flasher: about 90 flashes a minute, with the relay's tick-tock
  // real time, so the flasher keeps its rhythm even when a slow phone drops frames
  const blinkNow = (((now - blinkStart) / 1000) % 0.66) < 0.33;
  if (!paused && (lights.indicator || lights.hazard) && blinkNow !== lights.blink) sound.tick(blinkNow);
  lights.blink = blinkNow;
  if (touch) touch.setIndicators(lights.indicator === 'left' || lights.hazard, lights.indicator === 'right' || lights.hazard, blinkNow);

  for (const e of car.events) {
    sound.event(e);
    if (e.type === 'stall') { rules.onStall(); COND.onCrank(cond); }
    if (e.type === 'crash') {
      if (e.impact > 2.5) crashParticles(e);
      rules.onCrash(e.impact); crashes.push(e.impact);
      const parts = COND.crashDamage(cond, e);
      if (parts.length) {
        applyDamageLook(model, cond.damage);
        const names = parts.map(k => COND.BODY_PARTS[k].label.toLowerCase());
        hud.toast({ text: 'Damaged: ' + names.join(', '), good: false });
        applyCondition();
      }
      if (e.obstacle === 'traffic' && e.impact > 2) {
        const pay = Math.round(e.impact * 450 / 100) * 100;
        rules.money -= pay; hud.toast({ text: 'You hit another vehicle and paid the other driver for their repairs', money: -pay, good: false });
      }
    }
    if (e.type === 'stall') hud.say('Engine stalled. ' + e.cause + ' Press K to restart.', 6, 'warn');
    else if (e.type === 'nostart') hud.say('The engine turned over slowly but did not start: the battery is weak. Try again, and replace the battery soon.', 5, 'warn');
    else if (e.type === 'msg') hud.say(e.text, 4, e.mistake ? 'warn' : '');
    else if (e.type === 'started') hud.say('Engine running.', 1.5);
  }
  car.events.length = 0;
  missions.update(paused ? 0 : dt, car, { events: paused ? [] : rules.events, crashes, handbrake: ctl.handbrake, carLen: car.spec.L || 3.5 });
  for (const ev of rules.events) hud.toast(ev);
  rules.events.length = 0;
  for (const ev of missions.events) {
    if (ev.money) { rules.money += ev.money; if (ev.money > 0) { progress.s.missions++; progress.s.earned += ev.money; sound.event({ type: 'cash' }); } }
    hud.toast({ text: ev.text, money: ev.money, good: ev.good });
    if (ev.text.startsWith('Test passed')) progress.s.testPassed = true;
  }
  if (missions.events.length) save();
  missions.events.length = 0;
  if (!missions.active) { missions.marker.visible = !!navTarget; if (navTarget) missions.marker.position.set(navTarget.x, 0, navTarget.z); }
  signalView.update();

  // job panel, garage prompt, map pins and route
  const a = missions.active;
  if (a || testDrive) {
    let html = '';
    if (a) {
      const st = a.stops[a.stage];
      const what = a.type === 'parking' ? 'Park in the gap between the two cars' : (a.stage === 0 && (a.type === 'lift' || a.type === 'parcel')) ? `Pick up at ${st.name}` : `Go to ${st.name}`;
      html += `<b>${a.title}</b><br>${what} · ${Math.round(a.dist || 0)} m · ${rupees(a.pay)}`;
      if (a.type === 'errand') { const left = Math.max(0, a.limit - a.t); html += ` · <span class="${left < 30 ? 'red' : ''}">${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</span>`; }
      if (a.type === 'test') html += ` · faults ${a.faults.length}/3`;
      if (a.type === 'parking' && a.parkInfo && a.dist < 25) html += `<br>Kerb gap ${a.parkInfo.latErr.toFixed(1)} m · angle ${(a.parkInfo.hErr * 57.3).toFixed(0)}° · then handbrake on`;
    }
    if (testDrive) html += `${html ? '<br>' : ''}<b>Test drive</b> · ${Math.floor(testDrive.t / 60)}:${String(Math.floor(testDrive.t % 60)).padStart(2, '0')} left · back to the HOME bay to return it`;
    el.job.innerHTML = html; el.job.style.display = 'block';
  } else el.job.style.display = 'none';
  const zone = !paused && zoneAt();
  el.prompt.style.display = zone ? 'block' : 'none';
  if (zone) el.prompt.textContent = (zone.kind === 'garage' ? (testDrive ? 'Return the test car' : 'Open garage') : 'Mechanic') + (isTouch ? '' : ' (G)');
  hud.route = a ? missions.route : navTarget ? (missions.routeFor = missions.routeFor && missions.routeForT > t - 1.5 ? missions.routeFor : (missions.routeForT = t, missions.findRoute(car.x, car.z, navTarget.x, navTarget.z))) : null;
  hud.pins = [{ x: FORT.HOME.bay.x, z: FORT.HOME.bay.z, color: '#4aa3ff', label: 'H', r: 4 }, { x: FORT.WORKSHOP.bay.x, z: FORT.WORKSHOP.bay.z, color: '#ffffff', label: 'M', r: 4 }];
  if (a) { const st = a.stops[a.stage]; hud.pins.push({ x: st.x, z: st.z, color: '#ffc400', r: 4.5 }); }
  else if (navTarget) hud.pins.push({ x: navTarget.x, z: navTarget.z, color: '#ffc400', r: 4.5 });
  hud.extraLamps = COND.warnings(cond, car.transmission === 'manual');
  if (!car.running && !COND.undriveable(cond) && cond.wear.battery < 0.05) hud.extraLamps.push(['FLAT BATTERY', 'red']);

  updateCarModel(model, car, t, lights);
  followSun(car.x, car.z);
  updateCamera(dt);
  if (joltT < 1) { const j = joltY(); camera.position.y += j; model.position.y += j * 0.5; }
  sound.update(car, ctl.throttle, raw.horn && !paused);
  hud.update(dt, car, ctl, lights, settings.coach, rules);
  if (settings.coach && !paused && settings.time === 'night' && !lights.head && car.running && !hud.el.status.textContent) hud.el.status.textContent = 'It is dark: switch on your headlights (L).';
  if (settings.coach && !paused && settings.weather === 'rain' && car.speedKmh > 45 && !hud.el.status.textContent) hud.el.status.textContent = 'Wet road: slow down, braking takes longer in the rain.';
  if (!paused && cond.temp > 112 && !hud.el.status.textContent) hud.el.status.textContent = 'Engine overheating! Ease off and get the radiator fixed.';
  if (!paused && car.spec.steerPull > 0.02 && car.speedKmh > 20 && !hud.el.status.textContent) hud.el.status.textContent = 'The car pulls to one side: wheel alignment is out after that crash.';
  const headLevel = lights.head ? Math.max(0, 1 - (cond.damage.headlights || 0)) : 0;
  atmos.update(dt, camera, headLevel);
  updateReflections();
  // ---- graphics: wetness fades in and out, light cones, particles, reflections, screen effects ----
  GFX.uTime.value = t; clouds.material.uniforms.uTime.value = t;
  GFX.uWet.value += (look.wet - GFX.uWet.value) * Math.min(1, dt * 0.5);
  GFX.uReflect.value = look.reflect * Math.max(0.35, GFX.uWet.value);
  lampLight.group.visible = look.lampBeam > 0; lampLight.mat.uniforms.uStrength.value = look.lampBeam; lampLight.mat.uniforms.uTime.value = t;
  if (headLight) { headLight.group.visible = look.headBeam > 0 && headLevel > 0 && camMode !== 'cockpit'; headLight.mat.uniforms.uStrength.value = look.headBeam * headLevel; }
  if (!paused) emitParticles(dt, ctl);
  fx.update(paused ? 0 : dt); sparks.update(paused ? 0 : dt);
  post.raysOn = look.rays;
  post.sunDir.copy(sunDir);
  if (reflection && GFX.uReflect.value > 0.02 && (ULTRA || (frameNo & 1) === 0)) { camera.updateMatrixWorld(); reflection.update(camera); }
  frameNo++;
  post.render(dt, t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
menu.classList.add('show');

// for automated testing
window.__game = { peds, car, input, map, settings, graph, traffic, rules, progress, missions, ui, game, COND, handleAction: a => input.actions.push(a), get paused() { return paused; }, set paused(v) { paused = v; }, teleport, get model() { return model; }, get testDrive() { return testDrive; } };
