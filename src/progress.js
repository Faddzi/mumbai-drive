// Saved progress: wallet, the cars you own and their condition, missions and tests passed.
import { CARS } from './cars.js';
import { newCondition } from './condition.js';

const KEY = 'md-progress';
const randPlate = () => {
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ', r = n => Math.floor(Math.random() * n);
  return `MH 01 ${L[r(23)]}${L[r(23)]} ${1000 + r(9000)}`;
};

export class Progress {
  constructor(legacyMoney) {
    let s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch {}
    if (!s || !Array.isArray(s.owned) || !s.owned.length) {
      s = { money: legacyMoney ?? 5000, owned: [], current: 0, nextId: 1, missions: 0, earned: 0, testPassed: false, km: 0 };
      s.owned.push(this.makeCar('alta', CARS.alta.defaultColor, s));
      // a little wear on the first car so the mechanic has something to show
      s.owned[0].cond.wear = { tyres: 0.55, brakes: 0.6, clutch: 0.7, oil: 0.4, battery: 0.65 };
      s.owned[0].cond.odo = 38000e3;
    }
    for (const c of s.owned) { if (!CARS[c.model]) c.model = 'alta'; c.cond = Object.assign(newCondition(), c.cond); }
    if (s.current >= s.owned.length) s.current = 0;
    this.s = s;
  }

  makeCar(model, color, s = this.s) {
    return { uid: s.nextId++, model, color, plate: randPlate(), cond: newCondition(), bought: Date.now() };
  }

  get money() { return this.s.money; }
  set money(v) { this.s.money = v; }
  get car() { return this.s.owned[this.s.current]; }
  get owned() { return this.s.owned; }

  buy(model, color) {
    const price = CARS[model].price;
    if (this.s.money < price) return null;
    if (this.s.owned.length >= 10) return null;
    this.s.money -= price;
    const c = this.makeCar(model, color);
    this.s.owned.push(c);
    this.save();
    return c;
  }

  sell(uid, value) {
    const i = this.s.owned.findIndex(c => c.uid === uid);
    if (i < 0 || this.s.owned.length <= 1) return false;
    const cur = this.car;
    this.s.owned.splice(i, 1);
    this.s.money += value;
    this.s.current = Math.max(0, this.s.owned.indexOf(cur));
    this.save();
    return true;
  }

  select(uid) { const i = this.s.owned.findIndex(c => c.uid === uid); if (i >= 0) this.s.current = i; this.save(); }

  save() { try { localStorage.setItem(KEY, JSON.stringify(this.s)); } catch {} }
  reset() { try { localStorage.removeItem(KEY); } catch {} }
}
