// Dashboard: speedometer, rev counter, gear, pedal bars, coach messages and minimap.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Hud {
  constructor(map) {
    this.map = map;
    this.el = {
      gear: document.getElementById('gear'),
      speed: document.getElementById('speed'),
      coach: document.getElementById('coach'),
      status: document.getElementById('status'),
      road: document.getElementById('road'),
      stalls: document.getElementById('stalls'),
      bars: { c: document.querySelector('#pedals .c i'), b: document.querySelector('#pedals .b i'), a: document.querySelector('#pedals .a i') },
      biteMark: document.querySelector('#pedals .c .mark'),
      indL: document.getElementById('indL'), indR: document.getElementById('indR'),
      lamps: document.getElementById('lamps'),
      tacho: document.getElementById('tacho'),
      mini: document.getElementById('minimap'),
      money: document.getElementById('money'), score: document.getElementById('score'),
      limit: document.getElementById('limit'), toasts: document.getElementById('toasts'), sigInfo: document.getElementById('sig'),
    };
    this.msgTimer = 0;
    this.mini = this.el.mini.getContext('2d');
    this.tacho = this.el.tacho.getContext('2d');
    this.buildMinimapBase();
  }

  say(text, secs = 4, kind = '') {
    this.el.coach.textContent = text;
    this.el.coach.className = 'show ' + kind;
    this.msgTimer = secs;
  }

  buildMinimapBase() {
    const b = this.map.data.BOUNDS;
    const W = 1024, scale = W / (b.maxX - b.minX), H = Math.ceil((b.maxZ - b.minZ) * scale);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#20242b'; x.fillRect(0, 0, W, H);
    const tx = p => [(p[0] - b.minX) * scale, (p[1] - b.minZ) * scale];
    // sea (from the map's land/sea mask)
    if (this.map.seaMask) {
      const [nx, nz, cell] = this.map.maskN, sc = document.createElement('canvas'); sc.width = nx; sc.height = nz;
      const sx = sc.getContext('2d'), img = sx.createImageData(nx, nz);
      for (let k = 0; k < nx * nz; k++) if (this.map.seaMask[k]) { img.data[k * 4] = 30; img.data[k * 4 + 1] = 62; img.data[k * 4 + 2] = 84; img.data[k * 4 + 3] = 255; }
      sx.putImageData(img, 0, 0);
      x.imageSmoothingEnabled = true; x.drawImage(sc, 0, 0, nx * cell * scale, nz * cell * scale);
    }
    x.fillStyle = '#2f4a2a';
    for (const p of this.map.data.PARKS) {
      x.beginPath();
      if (p.circle) { const [cx, cz] = tx(p.circle); x.arc(cx, cz, p.circle[2] * scale, 0, 7); }
      else p.pts.forEach((q, i) => { const [px, pz] = tx(q); i ? x.lineTo(px, pz) : x.moveTo(px, pz); });
      x.fill();
    }
    x.strokeStyle = '#c9c2b0'; x.lineCap = 'round'; x.lineJoin = 'round';
    for (const r of this.map.data.ROADS) {
      x.lineWidth = Math.max(3, r.width * scale);
      x.beginPath(); r.pts.forEach((q, i) => { const [px, pz] = tx(q); i ? x.lineTo(px, pz) : x.moveTo(px, pz); }); x.stroke();
    }
    this.miniBase = c; this.miniScale = scale;
  }

  drawMinimap(car) {
    const ctx = this.mini, W = ctx.canvas.width, H = ctx.canvas.height, b = this.map.data.BOUNDS, s = this.miniScale;
    const zoom = 2.4; // map pixels -> screen
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2, 0, 7); ctx.clip();
    ctx.fillStyle = '#20242b'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2);
    ctx.rotate(car.heading - Math.PI); // heading up
    ctx.scale(zoom, zoom);
    ctx.translate(-(car.x - b.minX) * s, -(car.z - b.minZ) * s);
    ctx.drawImage(this.miniBase, 0, 0);
    const P = (x, z) => [(x - b.minX) * s, (z - b.minZ) * s];
    if (this.route && this.route.length > 1) {
      ctx.strokeStyle = '#ffc400'; ctx.lineWidth = 2.2 / zoom * 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath(); this.route.forEach(([x, z], i) => { const [px, pz] = P(x, z); i ? ctx.lineTo(px, pz) : ctx.moveTo(px, pz); }); ctx.stroke();
    }
    for (const pin of this.pins || []) {
      const [px, pz] = P(pin.x, pin.z);
      ctx.fillStyle = pin.color; ctx.beginPath(); ctx.arc(px, pz, pin.r || 3.2, 0, 7); ctx.fill();
      if (pin.label) { ctx.save(); ctx.translate(px, pz); ctx.rotate(-(car.heading - Math.PI)); ctx.fillStyle = '#111'; ctx.font = 'bold 4px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(pin.label, 0, 1.5); ctx.restore(); }
    }
    ctx.restore();
    // car arrow
    ctx.fillStyle = '#ff5a3c';
    ctx.beginPath(); ctx.moveTo(W / 2, H / 2 - 9); ctx.lineTo(W / 2 + 6, H / 2 + 7); ctx.lineTo(W / 2 - 6, H / 2 + 7); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 1, 0, 7); ctx.stroke();
  }

  drawTacho(car) {
    const c = this.tacho, W = c.canvas.width, H = c.canvas.height;
    c.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H * 0.62, r = W * 0.42;
    const a0 = Math.PI * 0.8, a1 = Math.PI * 2.2, max = Math.ceil((car.spec.redline + 700) / 1000) * 1000;
    const ang = v => a0 + (a1 - a0) * v / max;
    c.lineWidth = 6; c.strokeStyle = 'rgba(255,255,255,0.15)';
    c.beginPath(); c.arc(cx, cy, r, a0, a1); c.stroke();
    c.strokeStyle = '#d33'; c.beginPath(); c.arc(cx, cy, r, ang(car.spec.redline), a1); c.stroke();
    c.fillStyle = '#ddd'; c.font = '11px sans-serif'; c.textAlign = 'center';
    for (let k = 0; k <= max / 1000; k++) {
      const a = ang(k * 1000);
      c.fillText(k, cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14) + 4);
    }
    const a = ang(clamp(car.rpm, 0, max));
    c.strokeStyle = '#ffb000'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4)); c.stroke();
    c.fillStyle = '#aaa'; c.font = '10px sans-serif'; c.fillText('rpm x1000', cx, cy + 22);
  }

  toast(ev) {
    const d = document.createElement('div');
    d.className = 'toast ' + (ev.good ? 'good' : 'bad');
    const m = ev.money ? (ev.money > 0 ? '+' : '-') + '\u20b9' + Math.abs(ev.money).toLocaleString('en-IN') : '';
    const p = ev.points ? (ev.points > 0 ? '+' : '') + ev.points + ' pts' : '';
    d.textContent = [ev.text, m, p].filter(Boolean).join('  \u00b7  ');
    this.el.toasts.prepend(d);
    setTimeout(() => d.classList.add('fade'), 4500);
    setTimeout(() => d.remove(), 5200);
    while (this.el.toasts.children.length > 4) this.el.toasts.lastChild.remove();
  }

  update(dt, car, ctl, lights, coachOn, rules) {
    if (rules) {
      this.el.money.textContent = '\u20b9' + Math.round(rules.money).toLocaleString('en-IN');
      this.el.score.textContent = 'Driving score ' + Math.round(rules.score);
      const lim = rules.current && rules.current.dist < rules.current.edge.width / 2 + 3 ? rules.current.edge.limit : null;
      this.el.limit.style.display = lim ? '' : 'none';
      if (lim) { this.el.limit.textContent = lim; this.el.limit.classList.toggle('over', car.speedKmh > lim + 2); }
      const sa = rules.signalAhead;
      this.el.sigInfo.className = sa && sa.dist < 120 && sa.dist > -2 ? 'show ' + sa.light : '';
      this.signal = sa;
    }
    const gearText = car.transmission === 'auto'
      ? (car.autoMode === 'D' ? (car.paddle ? 'M' : 'D') + car.gear : car.autoMode)
      : (car.gear === -1 ? 'R' : car.gear === 0 ? 'N' : String(car.gear));
    this.el.gear.textContent = gearText;
    this.el.speed.textContent = Math.round(car.speedKmh);
    this.el.bars.c.style.height = (ctl.clutch * 100) + '%';
    this.el.bars.b.style.height = (ctl.brake * 100) + '%';
    this.el.bars.a.style.height = (ctl.throttle * 100) + '%';
    this.el.bars.c.parentElement.classList.toggle('bite', car.transmission === 'manual' && car.clutchEngagement > 0.02 && car.clutchEngagement < 0.6);
    this.el.bars.c.parentElement.style.opacity = car.transmission === 'manual' ? 1 : 0.25;
    const blink = lights.blink ?? Math.floor(performance.now() / 385) % 2 === 0;
    this.el.indL.classList.toggle('on', (lights.indicator === 'left' || lights.hazard) && blink);
    this.el.indR.classList.toggle('on', (lights.indicator === 'right' || lights.hazard) && blink);
    const lamps = [];
    if (!car.running) lamps.push('<b class="red">ENGINE OFF</b>');
    if (ctl.handbrake) lamps.push('<b class="red">(P) HANDBRAKE</b>');
    if (lights.head) lamps.push('<b class="green">LIGHTS</b>');
    if (car.limiter) lamps.push('<b class="red">REV LIMIT</b>');
    for (const [label, lvl] of this.extraLamps || []) lamps.push(`<b class="${lvl === 'red' ? 'red' : 'amber'}">${label}</b>`);
    this.el.lamps.innerHTML = lamps.join('');
    this.el.stalls.textContent = car.transmission === 'manual' ? `Stalls: ${car.stalls}` : '';
    this.drawTacho(car);
    this.drawMinimap(car);
    const r = this.map.onRoad(car.x, car.z, 2);
    this.el.road.textContent = r ? r.name + (r.oneway ? ' (one way)' : '') : '';

    if (this.msgTimer > 0) { this.msgTimer -= dt; if (this.msgTimer <= 0) this.el.coach.className = ''; }
    this.el.status.textContent = coachOn ? this.hint(car, ctl) : '';
  }

  // Always-on learner hint line (when coach is on)
  hint(car, ctl) {
    if (car.cranking > 0) return 'Starting...';
    if (!car.running) {
      if (car.transmission === 'auto') return car.autoMode === 'P' || car.autoMode === 'N' ? 'Press K (or KEY) to start the engine.' : 'Select P or N, then press K to start.';
      return car.gear === 0 || ctl.clutch > 0.8 ? 'Press K (or KEY) to start the engine.' : 'Press the clutch fully (or select N) before starting.';
    }
    if (car.transmission === 'auto') {
      if (car.autoMode === 'P') return 'Foot on the brake, then select D (or R). Release the handbrake.';
      if (car.autoMode === 'D' && car.speedKmh < 1 && ctl.brake < 0.1) return 'Release the brake: the car creeps forward. Add throttle gently.';
      return '';
    }
    if (ctl.handbrake && car.gear !== 0 && car.clutchEngagement > 0.3) return 'Release the handbrake (Space).';
    if (car.speedKmh < 1 && car.gear === 0) return 'Press the clutch fully (Shift), then select 1st gear (1).';
    if (car.speedKmh < 3 && Math.abs(car.gear) === 1 && ctl.clutch > 0.8) return 'Lift the clutch slowly to the biting point. The revs dip and the car starts to move.';
    if (car.speedKmh < 6 && Math.abs(car.gear) === 1 && car.clutchEngagement > 0 && car.rpm < 700) return 'Revs are dropping! Hold the clutch still or press it, and add a little throttle.';
    const sa = this.signal;
    if (sa && sa.dist > 0 && sa.dist < 70 && sa.light === 'red' && car.speedKmh > 5) return 'Red light ahead: slow down and stop before the white line.';
    if (sa && sa.dist > 0 && sa.dist < 40 && sa.light === 'amber' && car.speedKmh > 5) return 'Amber: stop if you can do so safely.';
    if (car.revWarn < 0) return 'Engine is labouring: change down a gear.';
    if (car.revWarn > 0 && car.gear < car.spec.ratios.length) return 'High revs: press the clutch and change up.';
    if (car.speedKmh < 5 && ctl.brake > 0.3 && car.gear !== 0 && ctl.clutch < 0.8) return 'Stopping: press the clutch before the car stops, or it will stall.';
    return '';
  }
}
