import { Car } from '../src/car.js';
import { CARS, CAR_ORDER } from '../src/cars.js';
for (const id of CAR_ORDER) {
  const spec = CARS[id];
  const c = new Car({ x: 0, z: 0, heading: 0 }, spec);
  c.transmission = 'auto'; c.autoMode = 'N';
  if (!spec.gearboxes.includes('auto')) c.transmission = 'auto'; // test harness only
  c.ignition(); for (let i = 0; i < 60; i++) c.update(1 / 60, { throttle: 0, brake: 0, clutch: 1, steer: 0 });
  c.requestAutoMode('D');
  let t = 0, t100 = null;
  while (t < 120) { c.update(1 / 60, { throttle: 1, brake: 0, clutch: 0, steer: 0 }); t += 1 / 60; if (t100 === null && c.speedKmh >= 100) t100 = t; }
  const top = c.speedKmh;
  // braking 100 -> 0
  // manual launch: slow clutch release no throttle
  let stall = '-';
  if (spec.gearboxes.includes('manual')) {
    const m = new Car({ x: 0, z: 0, heading: 0 }, spec); m.transmission = 'manual';
    m.ignition(); for (let i = 0; i < 60; i++) m.update(1 / 60, { throttle: 0, brake: 0, clutch: 1, steer: 0 });
    m.requestGear(1, 1); let cl = 1;
    for (let i = 0; i < 400; i++) { cl = Math.max(0, cl - 0.75 / 60); m.update(1 / 60, { throttle: 0, brake: 0, clutch: cl, steer: 0 }); }
    const slow = m.running ? 'ok' : 'STALL';
    const f = new Car({ x: 0, z: 0, heading: 0 }, spec); f.transmission = 'manual';
    f.ignition(); for (let i = 0; i < 60; i++) f.update(1 / 60, { throttle: 0, brake: 0, clutch: 1, steer: 0 });
    f.requestGear(1, 1);
    for (let i = 0; i < 120; i++) f.update(1 / 60, { throttle: 0, brake: 0, clutch: 0, steer: 0 });
    stall = `slow:${slow} dump:${f.running ? 'no-stall' : 'stall'} work:${Math.round(m.clutchWork)}J`;
  }
  console.log(id.padEnd(11), '0-100', t100 ? t100.toFixed(1) : '-', '(real', spec.real.acc + ')', 'top', top.toFixed(0), '(real', spec.real.top + ')', 'gear', c.gear, Math.round(c.rpm), stall);
}
