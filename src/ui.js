// Garage, showroom, mechanic and phone screens (plain HTML overlays).
import { CARS, CAR_ORDER, rupees, lakh } from './cars.js';
import { quote, WEAR_PARTS } from './condition.js';

const $ = id => document.getElementById(id);
const hex = c => '#' + c.toString(16).padStart(6, '0');
const pct = v => Math.round(v * 100) + '%';
const bar = (v, warn = 0.3) => `<span class="cbar"><i style="width:${pct(Math.max(0, Math.min(1, v)))};background:${v < warn * 0.5 ? '#ff5a4a' : v < warn ? '#ffb000' : '#46d36a'}"></i></span>`;

export class UI {
  constructor(game) {
    this.game = game;
    this.panel = $('overlay');
    this.open = null; // 'garage' | 'workshop' | 'phone'
    this.tab = null;
    this.panel.addEventListener('click', e => this.onClick(e));
    this.panel.addEventListener('change', e => this.onChange(e));
    this.choice = {};
  }

  show(kind, tab) {
    this.open = kind;
    this.tab = tab || (kind === 'garage' ? 'cars' : kind === 'workshop' ? 'mechanic' : kind === 'map' ? 'map' : 'jobs');
    this.choice = null;
    this.panel.classList.add('show');
    this.render();
  }
  hide() { this.open = null; this.panel.classList.remove('show'); this.game.onClose(); }

  tabs() {
    const T = this.open === 'garage' ? [['cars', 'My cars'], ['showroom', 'Showroom'], ['mechanic', 'Mechanic']]
      : this.open === 'workshop' ? [['mechanic', 'Mechanic']]
      : this.open === 'map' ? [['map', 'Tap the map or pick a place']]
      : [['jobs', 'Jobs'], ['car', 'My car'], ['help', 'Help']];
    const title = this.open === 'garage' ? 'Home garage' : this.open === 'workshop' ? 'Fort Motor Works' : this.open === 'map' ? 'Map' : '📱 Phone';
    return `<div class="ov-head"><h2>${title}</h2><div class="ov-money">${rupees(this.game.progress.money)}</div><button class="ov-x" data-act="close">✕</button></div>
      <div class="ov-tabs">${T.map(([k, l]) => `<button data-tab="${k}" class="${k === this.tab ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  }

  render() {
    if (!this.open) return;
    const body = { cars: () => this.carsTab(), showroom: () => this.showroomTab(), mechanic: () => this.mechanicTab(), jobs: () => this.jobsTab(), car: () => this.carStatusTab(), help: () => this.helpTab(), map: () => this.mapTab() }[this.tab]();
    this.panel.innerHTML = `<div class="ov-box ${this.open === 'phone' ? 'phone' : this.open === 'map' ? 'mapbox' : ''}">${this.tabs()}<div class="ov-body">${body}</div></div>`;
    if (this.tab === 'map') this.drawMap();
  }

  carsTab() {
    const P = this.game.progress, cur = P.car;
    const rows = P.owned.map(c => {
      const s = CARS[c.model], km = (c.cond.odo / 1000).toFixed(0);
      const dmg = Object.values(c.cond.damage).reduce((a, b) => a + b, 0);
      const worst = Math.min(...Object.values(c.cond.wear));
      return `<div class="card ${c === cur ? 'sel' : ''}">
        <div class="sw" style="background:${hex(c.color)}"></div>
        <div class="grow"><b>${s.name}</b> <span class="dim">${s.tier} · ${c.plate} · ${km} km</span><br>
        <span class="dim">Condition</span> ${bar(worst)} ${dmg > 0.05 ? '<span class="warn">Damaged</span>' : ''}</div>
        ${c === cur ? '<span class="tag">Driving</span>' : `<button data-act="drive" data-uid="${c.uid}">Drive this</button>`}
        ${P.owned.length > 1 && c !== cur ? `<button class="ghost" data-act="sell" data-uid="${c.uid}">Sell ${lakh(this.game.resale(c))}</button>` : ''}
      </div>`;
    }).join('');
    return `<p class="dim">Your cars park under the building. ${P.owned.length} of 10 slots used.</p>${rows}`;
  }

  showroomTab() {
    const P = this.game.progress;
    return `<p class="dim">Real prices, so the big ones take a lot of saving. Every showroom lets you take a free 5 minute test drive (you pay for any damage).</p>` +
      CAR_ORDER.map(id => {
        const s = CARS[id], afford = P.money >= s.price;
        const box = s.gearboxes.includes('manual') ? (s.gearboxes.includes('auto') ? 'Manual or automatic' : `Manual, ${s.ratios.length}-speed`) : `Automatic, ${s.ratios.length}-speed${s.paddles ? ' with paddles' : ''}`;
        return `<div class="card">
          <div class="grow"><b>${s.name}</b> <span class="dim">${s.tier}</span> <b class="price">${lakh(s.price)}</b><br>
          <span class="dim">${s.real.top} km/h · 0–100 in ${s.real.acc} s · ${box}</span><br><span class="blurb">${s.blurb}</span></div>
          <div class="col">
            <div class="swatches">${s.colors.map((c, i) => `<i data-act="color" data-id="${id}" data-c="${c}" class="${(this.colorPick?.[id] ?? s.defaultColor) === c ? 'on' : ''}" style="background:${hex(c)}"></i>`).join('')}</div>
            <button data-act="test" data-id="${id}">Test drive</button>
            <button data-act="buy" data-id="${id}" ${afford && P.owned.length < 10 ? '' : 'disabled'}>${afford ? 'Buy' : 'Need ' + lakh(s.price - P.money) + ' more'}</button>
          </div></div>`;
      }).join('');
  }

  mechanicTab() {
    const P = this.game.progress, c = P.car, s = CARS[c.model];
    const lines = quote(c.cond, s);
    if (!this.choice) { this.choice = {}; for (const l of lines) if (l.suggested) this.choice[l.key] = 'genuine'; }
    if (!lines.length) return `<p>The mechanic checks your ${s.name}: <b>nothing needs doing</b>. Come back when a warning light comes on, after a bump, or every few hundred kilometres.</p>`;
    let total = 0;
    const rows = lines.map(l => {
      const ch = this.choice[l.key];
      const cost = ch ? (ch === 'local' ? l.local : l.genuine) + l.labour : 0;
      total += cost;
      return `<tr class="${ch ? '' : 'off'}">
        <td><label><input type="checkbox" data-key="${l.key}" ${ch ? 'checked' : ''}> <b>${l.label}</b></label><br><span class="dim">${l.action} · now ${bar(l.cond)} ${pct(l.cond)}</span>${l.why ? `<br><span class="why">${l.why}</span>` : ''}</td>
        <td>${l.genuine || l.local ? `<label><input type="radio" name="q-${l.key}" data-key="${l.key}" value="genuine" ${ch !== 'local' ? 'checked' : ''}> Genuine ${rupees(l.genuine)}</label><br><label><input type="radio" name="q-${l.key}" data-key="${l.key}" value="local" ${ch === 'local' ? 'checked' : ''}> Local ${rupees(l.local)}</label>` : '<span class="dim">No parts</span>'}</td>
        <td>${rupees(l.labour)}</td><td><b>${ch ? rupees(cost) : '-'}</b></td></tr>`;
    }).join('');
    const canPay = total <= P.money;
    return `<p>Quote for your <b>${s.name}</b> (${c.plate}). Tick what you want fixed. Local parts are cheaper but wear out faster and the finish is not as good.</p>
      <table class="quote"><tr><th>Item</th><th>Parts</th><th>Labour</th><th>Cost</th></tr>${rows}
      <tr class="tot"><td colspan="3">Total</td><td><b>${rupees(total)}</b></td></tr></table>
      <button class="big" data-act="repair" ${total > 0 && canPay ? '' : 'disabled'}>${canPay ? 'Pay ' + rupees(total) + ' and fix' : 'Not enough money: untick some items'}</button>`;
  }

  jobsTab() {
    const M = this.game.missions;
    const a = M.active;
    let html = '';
    if (a) html += `<div class="card sel"><div class="grow"><b>Current: ${a.title}</b><br><span class="dim">${a.desc}</span></div><button class="ghost" data-act="cancelJob">Cancel job</button></div>`;
    html += `<p class="dim">${a ? 'Finish or cancel the current job to take another.' : 'Pick a job. Pay drops for traffic faults and rough driving.'}</p>`;
    html += M.offers.map((o, i) => `<div class="card"><div class="grow"><b>${o.title}</b> <b class="price">${rupees(o.pay)}</b><br><span class="dim">${o.desc}</span></div>${a ? '' : `<button data-act="job" data-i="${i}">Accept</button>`}</div>`).join('');
    html += `<button class="ghost" data-act="refresh">Refresh jobs</button>`;
    return html;
  }

  carStatusTab() {
    const c = this.game.progress.car, s = CARS[c.model], w = c.cond.wear;
    const rows = Object.entries(WEAR_PARTS).filter(([k, p]) => !p.manualOnly || s.gearboxes.includes('manual'))
      .map(([k, p]) => `<tr><td>${p.label}</td><td>${bar(w[k], p.warnAt + 0.1)} ${pct(w[k])}${c.cond.local[k] ? ' <span class="dim">(local part)</span>' : ''}</td></tr>`).join('');
    const dmg = Object.entries(c.cond.damage).filter(([, v]) => v > 0.03).map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()} ${pct(v)}`).join(', ');
    return `<p><b>${s.name}</b> · ${c.plate} · ${(c.cond.odo / 1000).toFixed(1)} km · engine ${Math.round(c.cond.temp)}°C</p>
      <table class="quote">${rows}</table><p>Damage: ${dmg || 'none'}</p>
      <p class="dim">Service and repairs: Fort Motor Works on the Kala Ghoda street, or the mechanic at your home garage.</p>`;
  }

  helpTab() {
    const g = this.game, tow = g.towPrice();
    return `<div class="card"><div class="grow"><b>Navigate home</b><br><span class="dim">Shows the way to your garage on the map.</span></div><button data-act="nav" data-to="home">Go</button></div>
      <div class="card"><div class="grow"><b>Navigate to the mechanic</b><br><span class="dim">Fort Motor Works, Kala Ghoda.</span></div><button data-act="nav" data-to="workshop">Go</button></div>
      <div class="card"><div class="grow"><b>Tow truck</b><br><span class="dim">Takes your car to the mechanic. ${rupees(tow)}</span></div><button data-act="tow" data-to="workshop">Call</button></div>
      <div class="card"><div class="grow"><b>Roadside help: jump-start</b><br><span class="dim">For a flat battery. ₹500</span></div><button data-act="jump">Call</button></div>
      <div class="card"><div class="grow"><b>Start over</b><br><span class="dim">Deletes your saved cars and money.</span></div><button class="ghost" data-act="reset">Reset</button></div>`;
  }

  mapTab() {
    const d = this.game.mapData();
    const list = d.places.map((p, i) => `<button class="place ${d.dest && d.dest.name === p.name ? 'on' : ''}" data-act="goto" data-i="${i}">${p.name}</button>`).join('');
    return `<div class="mapwrap"><canvas id="bigmap"></canvas>
      <div class="maplist"><p class="dim">Tap anywhere on a road, or choose:</p>${list}
      ${d.dest ? `<p>Going to <b>${d.dest.name}</b> \u00b7 ${Math.round(d.dest.dist)} m</p><button class="ghost" data-act="cleardest">Clear destination</button>` : ''}
      <p class="dim">Yellow line: your route. Blue H: home. White M: mechanic. Orange: current job.</p></div></div>`;
  }

  drawMap() {
    const cv = document.getElementById('bigmap'); if (!cv) return;
    const d = this.game.mapData(), B = d.bounds, base = d.base;
    const wrap = cv.parentElement, maxH = Math.min(window.innerHeight * 0.8, 900) - 40, maxW = wrap.clientWidth - (window.innerWidth > 700 ? 230 : 160);
    const ar = base.width / base.height;
    let h = maxH, w = h * ar; if (w > maxW) { w = maxW; h = w / ar; }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.style.width = w + 'px'; cv.style.height = h + 'px'; cv.width = w * dpr; cv.height = h * dpr;
    const c = cv.getContext('2d'); c.scale(dpr, dpr);
    c.drawImage(base, 0, 0, w, h);
    const k = w / (B.maxX - B.minX);
    const P = (x, z) => [(x - B.minX) * k, (z - B.minZ) * k];
    this.mapToWorld = (px, py) => [px / k + B.minX, py / k + B.minZ];
    if (d.route && d.route.length > 1) {
      c.strokeStyle = '#ffc400'; c.lineWidth = 4; c.lineJoin = c.lineCap = 'round';
      c.beginPath(); d.route.forEach(([x, z], i) => { const [px, py] = P(x, z); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke();
    }
    c.font = '10px sans-serif'; c.textAlign = 'center';
    for (const p of d.places) { const [px, py] = P(p.x, p.z); c.fillStyle = 'rgba(255,255,255,.85)'; c.beginPath(); c.arc(px, py, 3, 0, 7); c.fill(); c.fillStyle = '#cfd6de'; c.fillText(p.name.split(',')[0].replace(/ \(.*\)/, ''), px, py - 6); }
    const pin = (x, z, col, label, r = 8) => { const [px, py] = P(x, z); c.fillStyle = col; c.beginPath(); c.arc(px, py, r, 0, 7); c.fill(); if (label) { c.fillStyle = '#111'; c.font = 'bold 10px sans-serif'; c.fillText(label, px, py + 3.5); } };
    pin(d.home.x, d.home.z, '#4aa3ff', 'H'); pin(d.workshop.x, d.workshop.z, '#ffffff', 'M');
    if (d.job) pin(d.job.x, d.job.z, '#ff8c1a', '!');
    if (d.dest) { const [px, py] = P(d.dest.x, d.dest.z); c.fillStyle = '#ffc400'; c.beginPath(); c.moveTo(px, py); c.arc(px, py - 14, 7, Math.PI * 0.8, Math.PI * 2.2); c.closePath(); c.fill(); }
    // you
    const [cx, cy] = P(d.car.x, d.car.z), hd = d.car.heading;
    c.save(); c.translate(cx, cy); c.rotate(-hd + Math.PI); c.fillStyle = '#ff5a3c'; c.strokeStyle = '#fff'; c.lineWidth = 1.5;
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(-6, 7); c.closePath(); c.fill(); c.stroke(); c.restore();
    cv.onclick = e => { const r = cv.getBoundingClientRect(); const [x, z] = this.mapToWorld(e.clientX - r.left, e.clientY - r.top); if (this.game.navToPoint(x, z)) this.render(); };
  }

  onChange(e) {
    const t = e.target, k = t.dataset.key;
    if (!k || !this.choice) return;
    if (t.type === 'checkbox') { if (t.checked) this.choice[k] = 'genuine'; else delete this.choice[k]; }
    if (t.type === 'radio' && t.checked) this.choice[k] = t.value;
    this.render();
  }

  onClick(e) {
    const t = e.target.closest('[data-tab],[data-act]'); if (!t) return;
    if (t.dataset.tab) { this.tab = t.dataset.tab; this.choice = null; return this.render(); }
    const g = this.game, act = t.dataset.act;
    if (act === 'close') return this.hide();
    if (act === 'drive') { g.switchCar(+t.dataset.uid); return this.render(); }
    if (act === 'sell') { if (confirmTwice(t)) { g.sell(+t.dataset.uid); this.render(); } return; }
    if (act === 'color') { this.colorPick = this.colorPick || {}; this.colorPick[t.dataset.id] = +t.dataset.c; return this.render(); }
    if (act === 'test') { g.testDrive(t.dataset.id, this.colorPick?.[t.dataset.id] ?? CARS[t.dataset.id].defaultColor); return this.hide(); }
    if (act === 'buy') { if (confirmTwice(t)) { g.buy(t.dataset.id, this.colorPick?.[t.dataset.id] ?? CARS[t.dataset.id].defaultColor); this.tab = 'cars'; this.render(); } return; }
    if (act === 'repair') { g.repair(this.choice); this.choice = null; return this.render(); }
    if (act === 'job') { g.missions.accept(+t.dataset.i, g.car); return this.hide(); }
    if (act === 'cancelJob') { g.missions.cancel(); return this.render(); }
    if (act === 'refresh') { g.refreshJobs(); return this.render(); }
    if (act === 'goto') { const p = g.mapData().places[+t.dataset.i]; g.navToPoint(p.x, p.z, p.name); return this.render(); }
    if (act === 'cleardest') { g.clearNav(); return this.render(); }
    if (act === 'nav') { g.navTo(t.dataset.to); return this.hide(); }
    if (act === 'tow') { if (confirmTwice(t)) { g.tow(t.dataset.to); this.hide(); } return; }
    if (act === 'jump') { g.jumpStart(); return this.render(); }
    if (act === 'reset') { if (confirmTwice(t)) g.resetAll(); return; }
  }
}

// Spend-money buttons need a second tap ("Sure?") instead of a browser dialog.
function confirmTwice(btn) {
  if (btn.dataset.armed) return true;
  btn.dataset.armed = '1'; const old = btn.textContent; btn.textContent = 'Tap again to confirm';
  setTimeout(() => { if (btn.isConnected) { delete btn.dataset.armed; btn.textContent = old; } }, 3000);
  return false;
}
