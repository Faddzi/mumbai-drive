// Car condition: wear on service parts and crash damage to body parts.
// Wear values go from 1 (new) down to 0 (worn out). Damage goes from 0 (fine) up to 1 (wrecked).
// Prices are game values based on typical Mumbai workshop rates for a small hatchback,
// multiplied by each car's parts factor (a supercar bumper costs far more than an Alta one).

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const WEAR_PARTS = {
  tyres: { label: 'Tyres (set of 4)', price: 9600, hours: 1, warnAt: 0.3, why: 'Bald tyres grip less, especially in the rain.' },
  brakes: { label: 'Brake pads', price: 1400, hours: 1, warnAt: 0.25, why: 'Worn pads squeal and the car takes longer to stop.' },
  clutch: { label: 'Clutch plate', price: 5200, hours: 4, warnAt: 0.25, manualOnly: true, why: 'A worn clutch slips: revs rise but the car does not speed up.' },
  oil: { label: 'Engine oil and filter', price: 1900, hours: 0.5, warnAt: 0.15, why: 'Old oil makes the engine run hot and lose power.' },
  battery: { label: 'Battery', price: 4500, hours: 0.3, warnAt: 0.2, why: 'A weak battery cranks slowly and may not start the car. Every stall costs a restart.' },
};

export const BODY_PARTS = {
  frontBumper: { label: 'Front bumper', price: 3800, hours: 1.5 },
  bonnet: { label: 'Bonnet', price: 5200, hours: 2 },
  headlights: { label: 'Headlights', price: 2600, hours: 0.8 },
  radiator: { label: 'Radiator', price: 4200, hours: 2, why: 'A damaged radiator makes the engine overheat.' },
  windscreen: { label: 'Windscreen', price: 4800, hours: 2 },
  rearBumper: { label: 'Rear bumper', price: 3400, hours: 1.5 },
  boot: { label: 'Boot lid', price: 4600, hours: 2 },
  tailLights: { label: 'Tail lights', price: 1700, hours: 0.6 },
  leftDoors: { label: 'Left doors', price: 7400, hours: 3 },
  rightDoors: { label: 'Right doors', price: 7400, hours: 3 },
  mirrors: { label: 'Side mirrors', price: 1100, hours: 0.4 },
  suspension: { label: 'Suspension arm and shock', price: 6200, hours: 3, why: 'Bent suspension makes the car wobble and grip less.' },
  alignment: { label: 'Wheel alignment', price: 0, hours: 1, why: 'Bad alignment pulls the car to one side and eats tyres.' },
};

export const LABOUR_RATE = 550; // rupees per hour at a local garage

export function newCondition() {
  return { wear: { tyres: 1, brakes: 1, clutch: 1, oil: 1, battery: 1 }, damage: {}, local: {}, odo: 0, temp: 90 };
}

// ---- wear while driving ----
export function wearStep(cond, car, ctl, dt, info) {
  const w = cond.wear, d = cond.damage, dist = Math.abs(car.v) * dt;
  const rate = k => (cond.local[k] ? 1.6 : 1);
  cond.odo += dist;
  const lat = Math.abs(car.v * car.yawRate);
  // tyres: about 150 km of normal driving here (game-speeded), faster with hard cornering, wheelspin and bad alignment
  w.tyres -= dist / 150000 * (1 + Math.max(0, lat - 2.5) * 0.6 + (car.wheelspin ? 4 : 0) + (d.alignment || 0) * 2) * rate('tyres');
  // brake pads: wear while braking
  w.brakes -= ctl.brake * dist / 15000 * rate('brakes');
  // clutch: slipping it wears it (riding the clutch or slow, high-rev starts wear it most)
  if (car.transmission === 'manual') { w.clutch -= car.clutchWork / 2.5e6 * rate('clutch'); }
  car.clutchWork = 0;
  // oil: about 120 km, faster near the redline
  w.oil -= dist / 120000 * (car.rpm > car.spec.redline * 0.85 ? 2.5 : 1) * rate('oil');
  for (const k in w) w[k] = clamp(w[k], 0, 1);
  // engine temperature: normal 90 C; a damaged radiator or old oil runs hot under load
  const heat = (d.radiator || 0) * 70 + (w.oil < 0.1 ? 15 : 0);
  const target = car.running ? 88 + heat * (0.4 + 0.6 * (info.throttle || 0)) - (heat > 0 ? Math.min(10, Math.abs(car.v) * 0.3) : 0) : 30;
  cond.temp += (target - cond.temp) * Math.min(1, dt / 25);
}

// Battery wear for each engine start (more when weak) and for each stall.
export function onCrank(cond) { cond.wear.battery = clamp(cond.wear.battery - 0.006 * (cond.local.battery ? 1.6 : 1), 0, 1); }

// ---- crash damage ----
// impact: speed into the obstacle (m/s). along: +1 hit at the front, -1 at the back. side: +1 left, -1 right.
export function crashDamage(cond, { impact, along, side }, rand = Math.random) {
  const d = cond.damage;
  const sev = clamp((impact - 1.5) / 9, 0, 1); // ~5 km/h scrape .. ~38 km/h wreck
  if (sev <= 0) return [];
  const add = (k, v) => { if (v > 0) d[k] = clamp((d[k] || 0) + v, 0, 1); };
  const before = { ...d };
  if (along > 0.55) {
    add('frontBumper', sev * 1.5); add('headlights', sev * (0.6 + rand() * 0.8)); add('bonnet', (sev - 0.15) * 1.3);
    add('radiator', (sev - 0.3) * 1.4); add('windscreen', (sev - 0.6) * 1.6); add('suspension', (sev - 0.35) * 1.2); add('alignment', (sev - 0.2) * 1.5);
  } else if (along < -0.55) {
    add('rearBumper', sev * 1.5); add('tailLights', sev * (0.6 + rand() * 0.8)); add('boot', (sev - 0.2) * 1.3); add('suspension', (sev - 0.5) * 1.0);
  } else {
    add(side > 0 ? 'leftDoors' : 'rightDoors', sev * 1.4); add('mirrors', sev * 1.6); add('alignment', (sev - 0.15) * 1.2); add('suspension', (sev - 0.45) * 1.2);
  }
  return Object.keys(d).filter(k => (d[k] || 0) > (before[k] || 0) + 0.02);
}

// ---- how condition changes the way the car drives ----
// base: catalogue spec. Returns a new spec for the car to use.
export function effectiveSpec(base, cond, wet) {
  const w = cond.wear, d = cond.damage;
  const s = { ...base };
  s.grip = base.grip * (wet ? 0.74 : 1);
  if (w.tyres < 0.35) s.grip *= 0.72 + 0.28 * w.tyres / 0.35;
  if (wet && w.tyres < 0.15) s.grip *= 0.85;
  s.grip *= 1 - 0.25 * (d.suspension || 0);
  s.brakeDecel = base.brakeDecel * (wet ? 0.74 : 1);
  if (w.brakes < 0.3) s.brakeDecel *= 0.5 + 0.5 * w.brakes / 0.3;
  if (w.clutch < 0.3) s.clutchCapacity = base.clutchCapacity * (0.45 + 0.55 * w.clutch / 0.3);
  s.torqueMul = 1;
  if (w.oil < 0.15) s.torqueMul *= 0.8 + 0.2 * w.oil / 0.15;
  if (cond.temp > 118) s.torqueMul *= 0.35; // overheating: the engine protects itself
  s.steerPull = (d.alignment || 0) * 0.07;
  s.wobble = (d.suspension || 0);
  return s;
}

// Warning lamps for the dashboard: [label, level] where level is 'red' or 'amber'.
export function warnings(cond, manual) {
  const out = [], w = cond.wear;
  if (w.tyres < 0.3) out.push(['TYRES', w.tyres < 0.12 ? 'red' : 'amber']);
  if (w.brakes < 0.25) out.push(['BRAKES', w.brakes < 0.1 ? 'red' : 'amber']);
  if (manual && w.clutch < 0.25) out.push(['CLUTCH', w.clutch < 0.1 ? 'red' : 'amber']);
  if (w.oil < 0.15) out.push(['OIL', w.oil < 0.05 ? 'red' : 'amber']);
  if (w.battery < 0.2) out.push(['BATTERY', w.battery < 0.08 ? 'red' : 'amber']);
  if (cond.temp > 108) out.push(['TEMP ' + Math.round(cond.temp) + '°C', cond.temp > 118 ? 'red' : 'amber']);
  return out;
}

// Can the car still be driven?
export function undriveable(cond) {
  const d = cond.damage;
  if ((d.radiator || 0) >= 1 && (d.suspension || 0) >= 0.8) return 'The radiator and suspension are wrecked.';
  if ((d.suspension || 0) >= 1) return 'A wheel is bent under the car.';
  return '';
}

// ---- mechanic's quote ----
// Returns lines: {key, kind:'wear'|'damage', label, action, genuine, local, labour, cond}
export function quote(cond, spec) {
  const f = spec.parts, labourRate = LABOUR_RATE * Math.sqrt(f);
  const lines = [];
  for (const [k, p] of Object.entries(WEAR_PARTS)) {
    if (p.manualOnly && !spec.gearboxes.includes('manual')) continue;
    const c = cond.wear[k];
    if (c > 0.85) continue;
    lines.push({ key: k, kind: 'wear', label: p.label, action: 'Replace', cond: c, why: p.why,
      genuine: Math.round(p.price * f / 10) * 10, local: Math.round(p.price * f * 0.5 / 10) * 10, labour: Math.round(p.hours * labourRate / 10) * 10,
      suggested: c < Math.max(0.45, p.warnAt + 0.1) });
  }
  for (const [k, p] of Object.entries(BODY_PARTS)) {
    const dmg = cond.damage[k] || 0;
    if (dmg < 0.03) continue;
    if (k === 'alignment') { lines.push({ key: k, kind: 'damage', label: p.label, action: 'Align and balance', cond: 1 - dmg, why: p.why, genuine: 0, local: 0, labour: Math.round(p.hours * labourRate * 1.5 / 10) * 10, suggested: true }); continue; }
    const replace = dmg > 0.5;
    const share = replace ? 1 : 0.25 + dmg * 0.6;
    lines.push({ key: k, kind: 'damage', label: p.label, action: replace ? 'Replace and paint' : 'Repair dents and repaint', cond: 1 - dmg, why: p.why,
      genuine: Math.round(p.price * f * share / 10) * 10, local: Math.round(p.price * f * share * 0.45 / 10) * 10,
      labour: Math.round(p.hours * (replace ? 1 : 1.3) * labourRate / 10) * 10, suggested: true });
  }
  return lines;
}

// Apply the chosen repairs. choice: { key: 'genuine' | 'local' }
export function applyRepairs(cond, choice) {
  for (const [k, kind] of Object.entries(choice)) {
    if (k in WEAR_PARTS) { cond.wear[k] = kind === 'local' ? 0.92 : 1; cond.local[k] = kind === 'local'; }
    else { cond.damage[k] = kind === 'local' ? 0.04 : 0; if (k === 'radiator') cond.temp = 90; }
  }
  for (const k of Object.keys(cond.damage)) if (cond.damage[k] <= 0) delete cond.damage[k];
}

export function repairTotal(cond, spec) {
  return quote(cond, spec).filter(l => l.kind === 'damage').reduce((a, l) => a + l.genuine + l.labour, 0);
}
