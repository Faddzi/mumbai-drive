// Vehicle simulation: engine, clutch, gearbox, brakes and steering.
// Modelled on a small 800 cc Indian hatchback ("Maruchi Alta 800").

import { CARS } from './cars.js';
export const SPEC = CARS.alta;

function curveTorque(curve, rpm) {
  if (rpm <= 0) return 0;
  for (let i = 1; i < curve.length; i++) {
    if (rpm <= curve[i][0]) {
      const [r0, t0] = curve[i - 1], [r1, t1] = curve[i];
      return t0 + (t1 - t0) * (rpm - r0) / (r1 - r0);
    }
  }
  return 0;
}

const RPM = 60 / (2 * Math.PI); // rad/s -> rpm
const G = 9.81;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Car {
  constructor(spawn, spec = SPEC) {
    this.base = spec;          // catalogue spec
    this.spec = { ...spec, torqueMul: 1 }; // effective spec (weather, wear and damage applied)
    this.clutchWork = 0;       // joules of clutch slip, for wear
    this.paddle = false;       // automatic in manual paddle mode
    this.x = spawn.x; this.z = spawn.z; this.heading = spawn.heading;
    this.v = 0;                // forward speed, m/s (negative = backwards)
    this.yawRate = 0;
    this.engineW = 0;          // engine speed, rad/s
    this.running = false;
    this.cranking = 0;         // seconds left of starter motor
    this.gear = 0;             // -1 reverse, 0 neutral, 1..5
    this.transmission = 'manual'; // or 'auto'
    this.autoMode = 'P';       // P R N D when automatic
    this.steerAngle = 0;
    this.wheelSpin = 0;        // for wheel animation
    this.limiter = false;
    this.events = [];          // {type, ...} consumed by coach/audio each frame
    this.stalls = 0;
    this.lastStallCause = '';
    this.clutchEngagement = 0;
    this.revWarn = 0;
  }

  // Swap to another car (same position), engine off, in neutral / park.
  load(spec) {
    this.base = spec; this.spec = { ...spec, torqueMul: 1 };
    this.v = 0; this.yawRate = 0; this.engineW = 0; this.running = false; this.cranking = 0; this.gear = 0;
    this.autoMode = 'P'; this.paddle = false; this.steerAngle = 0; this.clutchWork = 0; this.stalls = 0;
    if (!spec.gearboxes.includes(this.transmission)) this.transmission = spec.gearboxes[0];
  }

  get rpm() { return this.engineW * RPM; }
  get speedKmh() { return Math.abs(this.v) * 3.6; }
  get forward() { return [Math.sin(this.heading), Math.cos(this.heading)]; }

  emit(type, data = {}) { this.events.push({ type, ...data }); }

  // ---- driver actions ----
  // fail: the engine turns over but does not catch (weak battery). slow: long crank.
  ignition(fail = false, slow = false) {
    if (this.running) { this.running = false; this.emit('engineOff'); return; }
    if (this.cranking > 0) return;
    this.cranking = slow ? 1.5 : 0.7;
    this.crankFail = fail;
    this.emit('crank');
  }

  setTransmission(mode) {
    if (Math.abs(this.v) > 0.5) { this.emit('msg', { text: 'Stop the car before switching gearbox type.' }); return; }
    if (!this.spec.gearboxes.includes(mode)) { this.emit('msg', { text: `The ${this.spec.name} only comes with ${this.spec.gearboxes[0] === 'auto' ? 'an automatic' : 'a manual'} gearbox.` }); return; }
    this.transmission = mode;
    this.gear = 0;
    this.autoMode = 'P';
    this.emit('msg', { text: mode === 'auto' ? 'Automatic gearbox: use P R N D.' : 'Manual gearbox: clutch and gears 1 to 5, R.' });
  }

  // Manual: request a specific gear (-1 R, 0 N, 1..5). Needs the clutch pressed.
  requestGear(g, clutchPedal) {
    if (g > this.spec.ratios.length) { this.emit('msg', { text: `This car has ${this.spec.ratios.length} gears.` }); return; }
    if (this.transmission === 'auto') return this.requestAutoMode(g === -1 ? 'R' : g === 0 ? 'N' : 'D');
    if (g === this.gear) return;
    if (clutchPedal < 0.8 && this.running) {
      this.emit('grind');
      this.emit('msg', { text: 'Press the clutch fully before changing gear.', mistake: 'shift-no-clutch' });
      return;
    }
    if (g === -1 && this.v > 1.0) {
      this.emit('grind');
      this.emit('msg', { text: 'Stop completely before selecting reverse.', mistake: 'reverse-moving' });
      return;
    }
    this.gear = g;
    this.emit('shift', { gear: g });
  }

  shiftBy(d, clutchPedal) {
    if (this.transmission === 'auto' && this.spec.paddles && this.autoMode === 'D') {
      // paddle shift: manual gear choice, the gearbox still protects the engine
      const g = clamp(this.gear + d, 1, this.spec.ratios.length);
      const wR = Math.abs(this.v / this.spec.wheelRadius * this.spec.ratios[g - 1] * this.spec.finalDrive) * RPM;
      if (wR > this.spec.redline) { this.emit('msg', { text: 'Too fast for that gear: the gearbox refused the downshift.' }); return; }
      this.paddle = true; this.paddleT = 0;
      if (g !== this.gear) { this.gear = g; this.emit('shift', { gear: g, auto: 'M' }); }
      return;
    }
    if (this.transmission === 'auto') {
      const order = ['P', 'R', 'N', 'D'];
      const i = clamp(order.indexOf(this.autoMode) + d, 0, 3);
      return this.requestAutoMode(order[i]);
    }
    const g = clamp(this.gear + d, -1, this.spec.ratios.length);
    this.requestGear(g, clutchPedal);
  }

  requestAutoMode(m, brake = 1) {
    if (m === this.autoMode) return;
    if ((m === 'P' || m === 'R' || this.autoMode === 'R') && Math.abs(this.v) > 1.0) {
      this.emit('msg', { text: 'Stop the car before selecting ' + m + '.' });
      return;
    }
    this.autoMode = m;
    this.paddle = false;
    this.gear = m === 'D' ? 1 : m === 'R' ? -1 : 0;
    this.emit('shift', { gear: this.gear, auto: m });
  }

  // ---- simulation ----
  // ctl: { throttle 0..1, brake 0..1, clutch 0..1 (1 = pressed), steer -1..1, handbrake bool }
  update(dt, ctl) {
    const steps = Math.max(1, Math.ceil(dt / (1 / 600)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h, ctl);
    this.steering(dt, ctl);
  }

  gearRatio() {
    if (this.gear === 0) return 0;
    if (this.gear === -1) return -this.spec.reverse * this.spec.finalDrive;
    return this.spec.ratios[this.gear - 1] * this.spec.finalDrive;
  }

  step(dt, ctl) {
    const s = this.spec;
    const rpm = this.rpm;

    // Starter motor
    if (this.cranking > 0) {
      this.cranking -= dt;
      this.engineW = Math.max(this.engineW, (250 / RPM));
      if (this.cranking <= 0 && this.crankFail) { this.crankFail = false; this.emit('nostart'); }
      else if (this.cranking <= 0) {
        this.running = true;
        this.engineW = Math.max(this.engineW, s.idleRpm / RPM);
        this.emit('started');
      }
    }

    // Engine torque
    let throttle = this.running ? ctl.throttle : 0;
    if (this.running && rpm < s.idleRpm + 150) {
      // idle control valve: holds idle, but is weak (a fast clutch release still stalls)
      throttle = Math.max(throttle, clamp((s.idleRpm + 150 - rpm) / 300, 0, s.idleAssist ?? 0.55));
    }
    this.limiter = rpm > s.redline;
    if (this.limiter) throttle = 0;
    const engineT = this.running ? throttle * curveTorque(s.curve, rpm) * (s.torqueMul ?? 1) : 0;
    const frictionT = (rpm > 1 ? 5 + 0.0022 * rpm : 0) * (this.running ? 1 : 2.5);

    // Clutch / torque converter
    const ratio = this.gearRatio();
    const wheelW = this.v / s.wheelRadius;
    const clutchW = wheelW * ratio;
    const slip = this.engineW - clutchW;
    let cap;
    if (this.transmission === 'manual') {
      // pedal 1 = pressed (disengaged). Bite point starts at 0.75, fully engaged at 0.15.
      const e = clamp((0.75 - ctl.clutch) / 0.6, 0, 1);
      this.clutchEngagement = e;
      cap = e * e * s.clutchCapacity;
    } else {
      // fluid coupling: weak at idle (gentle creep), strong as revs rise; never stalls
      const k = clamp((rpm - s.idleRpm + 150) / 2200, 0, 1);
      cap = (14 + 210 * k * k) * s.clutchCapacity / 220;
      if (rpm < 750) cap *= clamp((rpm - 450) / 300, 0, 1);
      this.clutchEngagement = cap / 224;
    }
    if (ratio === 0) cap = 0;
    const clutchT = clamp(slip * 12, -cap, cap);
    if (this.transmission === 'manual' && ratio !== 0) this.clutchWork += Math.abs(slip * clutchT) * dt;

    // Engine speed
    const prevW = this.engineW;
    this.engineW += (engineT - frictionT * Math.sign(this.engineW) - clutchT) / s.engineInertia * dt;
    if (this.engineW < 0) this.engineW = 0;
    if (!this.running && this.cranking <= 0 && this.engineW < 30 / RPM) this.engineW = Math.max(0, this.engineW - 50 * dt);

    // Stall detection
    if (this.running && this.rpm < s.stallRpm) {
      this.running = false;
      this.stalls++;
      let cause;
      if (ctl.brake > 0.3) cause = 'You braked to a stop in gear without pressing the clutch. Press the clutch before the car stops.';
      else if (Math.abs(this.gear) === 1 && this.speedKmh < 8) cause = 'You let the clutch up too fast. Lift it slowly to the biting point, then add a little throttle.';
      else cause = 'Speed too low for this gear. Press the clutch or change down.';
      this.lastStallCause = cause;
      this.emit('stall', { cause });
    }

    // Vehicle longitudinal forces
    let drive = clutchT * ratio * 0.9 / s.wheelRadius;
    // traction: the driven tyres can only push so hard (weight transfer helps rear and all-wheel drive)
    const tract = s.grip * G * s.mass * (s.traction ?? (s.drive === 'awd' ? 0.95 : s.drive === 'rwd' ? 0.68 : 0.6));
    this.wheelspin = Math.abs(drive) > tract;
    if (this.wheelspin) drive = Math.sign(drive) * tract;
    if (s.vmax && this.v * 3.6 > s.vmax && drive > 0) drive = 0; // electronic speed limiter
    const rolling = 0.015 * s.mass * G;
    const aero = (s.aero ?? 0.36) * this.v * this.v;
    let resist = rolling + aero;
    let brakeF = ctl.brake * s.brakeDecel * s.mass + (ctl.handbrake ? 5.0 * s.mass : 0);
    if (this.transmission === 'auto' && this.autoMode === 'P') brakeF += 20 * s.mass;

    let a = drive / s.mass;
    const vSign = Math.sign(this.v);
    const opposing = (brakeF + resist) / s.mass;
    if (Math.abs(this.v) < 0.05) {
      // static: only move if drive beats brakes + rolling resistance
      if (Math.abs(a) <= opposing) { a = 0; this.v = 0; }
      else a -= Math.sign(a) * opposing;
    } else {
      a -= vSign * opposing;
    }
    const newV = this.v + a * dt;
    if (vSign !== 0 && Math.sign(newV) !== vSign && Math.abs(drive / s.mass) < opposing) this.v = 0;
    else this.v = newV;

    // Automatic gear selection
    if (this.transmission === 'auto' && this.autoMode === 'D') {
      const span = s.redline - s.idleRpm, nG = s.ratios.length;
      const up = s.idleRpm + span * (0.32 + 0.6 * ctl.throttle), down = s.idleRpm + span * (0.08 + 0.3 * ctl.throttle);
      const wR = Math.abs(clutchW) * RPM;
      if (this.paddle) {
        // paddle mode: holds the gear; only changes up at the limiter and down before stalling
        this.paddleT = (this.paddleT || 0) + dt;
        if (wR > s.redline - 50 && this.gear < nG) { this.gear++; this.emit('shift', { gear: this.gear, auto: 'M' }); }
        else if (wR < s.idleRpm * 1.1 && this.gear > 1) { this.gear--; this.emit('shift', { gear: this.gear, auto: 'M' }); }
        if (this.paddleT > 12 && ctl.throttle < 0.05) this.paddle = false; // back to automatic after a while
      } else if (wR > up && this.gear < nG) { this.gear++; this.emit('shift', { gear: this.gear, auto: 'D' }); }
      else if (wR < down && this.gear > 1) {
        const nextR = wR * s.ratios[this.gear - 2] / s.ratios[this.gear - 1];
        if (nextR < s.redline - 800) { this.gear--; this.emit('shift', { gear: this.gear, auto: 'D' }); }
      }
    }
  }

  steering(dt, ctl) {
    const s = this.spec;
    const target = ctl.steer * s.maxSteer;
    const rate = 2.4; // rad/s of road-wheel angle
    this.steerAngle += clamp(target - this.steerAngle, -rate * dt, rate * dt);
    let yaw = this.v / s.wheelbase * Math.tan(this.steerAngle);
    // tyre grip limit: understeer when cornering too fast
    const speed = Math.abs(this.v);
    const maxYaw = speed > 0.5 ? (s.grip * G) / speed : Infinity;
    this.understeer = Math.abs(yaw) > maxYaw;
    if (this.understeer) yaw = Math.sign(yaw) * maxYaw;
    this.yawRate = yaw;
    this.heading += yaw * dt;
    const [fx, fz] = this.forward;
    this.x += fx * this.v * dt;
    this.z += fz * this.v * dt;
    this.wheelSpin += this.v / s.wheelRadius * dt;

    // driving-habit warnings (manual only)
    if (this.transmission === 'manual' && this.running && this.gear > 1 && this.clutchEngagement > 0.9) {
      if (this.rpm < this.spec.idleRpm + 250) this.revWarn = -1;
      else if (this.rpm > this.spec.redline * 0.82) this.revWarn = 1;
      else this.revWarn = 0;
    } else this.revWarn = 0;
  }

  // collision response: normal (nx,nz) pointing out of the obstacle, penetration depth
  collide(nx, nz, depth, obstacle = 'wall') {
    this.x += nx * depth; this.z += nz * depth;
    const [fx, fz] = this.forward;
    const vn = (fx * nx + fz * nz) * this.v; // velocity component into the wall (negative = into)
    if (vn < 0) {
      const impact = -vn;
      this.v *= 0.25;
      // where on the car it hit: front/rear (along) and left/right (side), from the car's point of view
      const along = -(fx * nx + fz * nz), side = -(fz * nx - fx * nz);
      if (impact > 1.5) this.emit('crash', { impact, along, side, obstacle });
    }
  }
}
