// On-screen controls for phones and tablets (landscape).
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class TouchControls {
  constructor(input, getTransmission, getSpec = () => null) {
    this.getSpec = getSpec;
    this.input = input;
    this.getTransmission = getTransmission;
    this.state = { throttle: 0, brake: 0, clutch: 0, steer: 0, handbrake: false, horn: false };
    const root = document.createElement('div');
    root.id = 'touch';
    root.innerHTML = `
      <div class="t-slider" id="t-clutch"><div class="fill"></div><span>CLUTCH</span><div class="bite"></div></div>
      <div id="t-wheel"><div class="rim"><div class="spoke"></div></div></div>
      <div class="t-pedal" id="t-brake"><div class="fill"></div><span>BRAKE</span></div>
      <div class="t-pedal" id="t-gas"><div class="fill"></div><span>ACCEL</span></div>
      <div id="t-gears"></div>
      <div id="t-buttons">
        <button data-a="ignition">KEY</button>
        <button data-a="indL">&#9664;</button>
        <button data-a="hazard">&#9650;</button>
        <button data-a="indR">&#9654;</button>
        <button id="t-hb">HANDBRAKE</button>
        <button id="t-horn">HORN</button>
        <button data-a="camera">CAM</button>
        <button data-a="lights">LIGHTS</button>
        <button data-a="phone">PHONE</button>
        <button data-a="pause">MENU</button>
      </div>`;
    document.body.appendChild(root);
    this.root = root;

    root.querySelectorAll('button[data-a]').forEach(b => b.addEventListener('touchstart', e => {
      e.preventDefault(); input.actions.push(b.dataset.a);
    }, { passive: false }));
    const hb = root.querySelector('#t-hb');
    hb.addEventListener('touchstart', e => { e.preventDefault(); this.state.handbrake = !this.state.handbrake; hb.classList.toggle('on', this.state.handbrake); }, { passive: false });
    const horn = root.querySelector('#t-horn');
    horn.addEventListener('touchstart', e => { e.preventDefault(); this.state.horn = true; }, { passive: false });
    horn.addEventListener('touchend', () => { this.state.horn = false; });

    this.slider(root.querySelector('#t-clutch'), v => (this.state.clutch = v), true);
    this.slider(root.querySelector('#t-brake'), v => (this.state.brake = v), false, true);
    this.slider(root.querySelector('#t-gas'), v => (this.state.throttle = v), false, true);
    this.wheel(root.querySelector('#t-wheel'));
    this.buildGears();
  }

  // Vertical slider. Clutch: finger position sets pedal (down = pressed) and it stays put on release.
  // Pedals: press higher up for more; released = 0.
  slider(el, set, sticky, invert = false) {
    const fill = el.querySelector('.fill');
    const apply = (touch) => {
      const r = el.getBoundingClientRect();
      let v = clamp((touch.clientY - r.top) / r.height, 0, 1);
      if (invert) v = clamp(1 - v + 0.15, 0, 1);
      set(v);
      fill.style.height = (v * 100) + '%';
    };
    el.addEventListener('touchstart', e => { e.preventDefault(); apply(e.targetTouches[0]); }, { passive: false });
    el.addEventListener('touchmove', e => { e.preventDefault(); apply(e.targetTouches[0]); }, { passive: false });
    el.addEventListener('touchend', e => {
      if (e.targetTouches.length) return;
      if (!sticky) { set(0); fill.style.height = '0%'; }
    });
    this[el.id] = fill;
  }

  wheel(el) {
    const rim = el.querySelector('.rim');
    let id = null, start = 0, base = 0;
    const angle = t => { const r = el.getBoundingClientRect(); return Math.atan2(t.clientY - (r.top + r.height / 2), t.clientX - (r.left + r.width / 2)); };
    el.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; id = t.identifier; start = angle(t); base = this.state.steer; }, { passive: false });
    el.addEventListener('touchmove', e => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === id) {
        let d = angle(t) - start; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
        this.state.steer = clamp(base + d / (Math.PI * 0.75), -1, 1);
      }
    }, { passive: false });
    el.addEventListener('touchend', e => { for (const t of e.changedTouches) if (t.identifier === id) id = null; });
    this.wheelId = () => id;
    this.rim = rim;
  }

  buildGears() {
    const g = this.root.querySelector('#t-gears');
    const mode = this.getTransmission(), spec = this.getSpec() || { ratios: [1, 2, 3, 4, 5] };
    const n = spec.ratios.length;
    this.builtFor = mode + n + !!spec.paddles;
    let keys;
    if (mode === 'auto') { keys = [['P', -9], ['R', -1], ['N', 0], ['D', 1]]; if (spec.paddles) keys.push(['-', 'dn'], ['+', 'up']); }
    else if (n === 4) keys = [['1', 1], ['3', 3], ['R', -1], ['2', 2], ['4', 4], ['N', 0]];
    else if (n === 6) keys = [['1', 1], ['3', 3], ['5', 5], ['2', 2], ['4', 4], ['6', 6], ['R', -1], ['N', 0]];
    else keys = [['1', 1], ['3', 3], ['5', 5], ['2', 2], ['4', 4], ['R', -1], ['N', 0]];
    g.className = mode;
    g.innerHTML = keys.map(([l, v]) => `<button data-g="${v}" data-l="${l}">${l}</button>`).join('');
    g.querySelectorAll('button').forEach(b => b.addEventListener('touchstart', e => {
      e.preventDefault();
      const l = b.dataset.l;
      this.input.actions.push(l === 'P' ? 'auto:P' : l === 'D' ? 'auto:D' : l === '+' ? 'shiftUp' : l === '-' ? 'shiftDown' : 'gear:' + b.dataset.g);
    }, { passive: false }));
  }

  // light up the indicator buttons: outlined while on, filled on each blink
  setIndicators(left, right, blink) {
    for (const [a, on] of [['indL', left], ['indR', right]]) {
      const b = this.root.querySelector(`button[data-a="${a}"]`);
      b.classList.toggle('ind-armed', on); b.classList.toggle('ind-on', on && blink);
    }
  }

  update(dt, car) {
    const sp = this.getSpec() || { ratios: [1, 2, 3, 4, 5] };
    if (this.builtFor !== this.getTransmission() + sp.ratios.length + !!sp.paddles) this.buildGears();
    // wheel springs back to centre when released
    if (this.wheelId() === null) this.state.steer *= Math.max(0, 1 - dt * 6);
    this.rim.style.transform = `rotate(${this.state.steer * 135}deg)`;
    const cur = car.transmission === 'auto' ? car.autoMode : (car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear));
    this.root.querySelectorAll('#t-gears button').forEach(b => b.classList.toggle('on', b.dataset.l === cur));
  }
}
