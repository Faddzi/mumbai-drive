// Combines keyboard, gamepad and touch into one set of driver controls.
// Output each frame: { throttle, brake, clutch, steerRight, handbrake } + a queue of actions.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Input {
  constructor() {
    this.keys = new Set();
    this.actions = [];          // 'ignition','gear:N','shiftUp','shiftDown','indL','indR','hazard','horn','camera','lights','mode','coach','help','pause'
    this.kb = { throttle: 0, brake: 0, clutch: 0, steer: 0 };
    this.touch = null;          // set by TouchControls
    this.pad = { throttle: 0, brake: 0, clutch: 0, steer: 0, handbrake: false, connected: false };
    this.padPrev = [];
    this.clutchHold = false;
    this.horn = false;
    this.lastSource = 'keyboard';

    const gearKeys = { Digit1: 1, Digit2: 2, Digit3: 3, Digit4: 4, Digit5: 5, Digit6: 6, KeyR: -1, Digit0: 0, KeyN: 0, Backquote: -1 };
    addEventListener('keydown', e => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (this.keys.has(e.code)) return;
      this.keys.add(e.code);
      this.lastSource = 'keyboard';
      if (e.code in gearKeys) this.actions.push('gear:' + gearKeys[e.code]);
      const map = { KeyK: 'ignition', KeyQ: 'indL', KeyE: 'indR', KeyX: 'hazard', KeyV: 'camera', KeyC: 'camera', KeyL: 'lights',
        KeyM: 'mode', KeyT: 'coach', KeyP: 'phone', KeyG: 'garage', KeyF: 'map', F1: 'help', Escape: 'pause', Comma: 'shiftDown', Period: 'shiftUp' };
      if (map[e.code]) { this.actions.push(map[e.code]); if (e.code === 'F1') e.preventDefault(); }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
  }

  k(...codes) { return codes.some(c => this.keys.has(c)); }

  updateKeyboard(dt) {
    const kb = this.kb;
    // Throttle and brake ramp so taps give partial pedal.
    const up = this.k('KeyW', 'ArrowUp'), down = this.k('KeyS', 'ArrowDown');
    const gentle = this.k('ControlLeft', 'ControlRight');
    const tMax = gentle ? 0.35 : 1;
    kb.throttle = up ? Math.min(tMax, kb.throttle + dt * 2.2) : Math.max(0, kb.throttle - dt * 5);
    kb.brake = down ? Math.min(1, kb.brake + dt * 3) : Math.max(0, kb.brake - dt * 6);
    // Clutch: Shift pushes it down quickly; letting go lifts it slowly (about 1.3 s),
    // like lifting your foot. Hold Z to pause it right at the biting point.
    const clutchDown = this.k('ShiftLeft', 'ShiftRight');
    const hold = this.k('KeyZ');
    if (clutchDown) kb.clutch = Math.min(1, kb.clutch + dt * 6);
    else if (!hold) kb.clutch = Math.max(0, kb.clutch - dt * 0.75);
    // Steering with return-to-centre.
    const l = this.k('KeyA', 'ArrowLeft'), r = this.k('KeyD', 'ArrowRight');
    const target = (r ? 1 : 0) - (l ? 1 : 0);
    const rate = target === 0 ? 3.5 : 1.8;
    kb.steer += clamp(target - kb.steer, -rate * dt, rate * dt);
    this.horn = this.k('KeyH');
  }

  updateGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const p = [...pads].find(x => x && x.connected);
    this.pad.connected = !!p;
    if (!p) return;
    const b = i => (p.buttons[i] ? p.buttons[i].value || (p.buttons[i].pressed ? 1 : 0) : 0);
    const dz = v => (Math.abs(v) < 0.08 ? 0 : v);
    // Standard mapping: left stick steers, RT throttle, LT brake, right stick down = clutch.
    this.pad.steer = dz(p.axes[0] || 0);
    this.pad.throttle = b(7);
    this.pad.brake = b(6);
    this.pad.clutch = clamp(dz(p.axes[3] || 0), 0, 1);
    this.pad.handbrake = b(1) > 0.5;
    const pressed = i => b(i) > 0.5 && !this.padPrev[i];
    if (pressed(0)) this.actions.push('ignition');
    if (pressed(2)) this.actions.push('horn-tap');
    if (pressed(3)) this.actions.push('camera');
    if (pressed(4)) this.actions.push('shiftDown');
    if (pressed(5)) this.actions.push('shiftUp');
    if (pressed(14)) this.actions.push('indL');
    if (pressed(15)) this.actions.push('indR');
    if (pressed(12)) this.actions.push('lights');
    if (pressed(13)) this.actions.push('hazard');
    if (pressed(8)) this.actions.push('mode');
    if (pressed(9)) this.actions.push('pause');
    if (this.pad.throttle + this.pad.brake + Math.abs(this.pad.steer) > 0.1) this.lastSource = 'gamepad';
    this.padPrev = p.buttons.map(x => x.pressed);
  }

  read(dt) {
    this.updateKeyboard(dt);
    this.updateGamepad();
    const t = this.touch ? this.touch.state : { throttle: 0, brake: 0, clutch: 0, steer: 0, handbrake: false };
    const pick = (a, b, c) => Math.max(a, b, c);
    const steers = [this.kb.steer, this.pad.steer, t.steer];
    const steer = steers.reduce((m, v) => (Math.abs(v) > Math.abs(m) ? v : m), 0);
    return {
      throttle: pick(this.kb.throttle, this.pad.throttle, t.throttle),
      brake: pick(this.kb.brake, this.pad.brake, t.brake),
      clutch: pick(this.kb.clutch, this.pad.clutch, t.clutch),
      steerRight: steer,
      handbrake: this.k('Space') || this.pad.handbrake || t.handbrake,
      horn: this.horn || t.horn,
    };
  }

  drain() { const a = this.actions; this.actions = []; return a; }
}
