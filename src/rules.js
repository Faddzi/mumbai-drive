// Watches how you drive. Good habits earn money; mistakes cost points and e-challan fines.
// Fine amounts are game values, not official ones.

const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Rules {
  constructor(graph, saved) {
    this.graph = graph;
    this.money = saved.money ?? 5000;
    this.score = 100;
    this.events = [];        // {text, money, points, good}
    this.cool = {};          // per-rule cooldowns
    this.timers = { speed: 0, side: 0 };
    this.clean = 0;          // metres since last mistake
    this.lastMistake = -99;
    this.t = 0;
    this.prevToLine = null;
    this.waitedRed = false;
    this.junction = null;    // {node, h0}
    this.lastIndicator = { side: null, t: -99 };
    this.stats = { redJumps: 0, waitedGreen: 0, turnsIndicated: 0, turnsMissed: 0, speeding: 0, wrongWay: 0 };
    this.current = null;     // where the player is: {edge, limit, ...}
    this.signalAhead = null; // {light, dist}
  }

  add(text, money, points, good, kind = '') {
    this.money += money;
    this.score = Math.max(0, Math.min(100, this.score + points));
    if (!good) { this.lastMistake = this.t; this.clean = 0; }
    this.events.push({ text, money, points, good, kind });
  }
  once(key, secs) { if ((this.cool[key] || -99) > this.t) return false; this.cool[key] = this.t + secs; return true; }

  update(dt, car, lights) {
    this.t += dt;
    if (lights.indicator) this.lastIndicator = { side: lights.indicator, t: this.t };
    const speed = car.speedKmh;
    const [fx, fz] = car.forward;
    const loc = this.graph.locate(car.x, car.z, 25);
    this.current = loc;
    this.signalAhead = null;
    if (!loc) return;
    const e = loc.edge;
    const along = fx * loc.dir[0] + fz * loc.dir[1];   // + = travelling a->b
    const movingFwd = car.v < -0.1 ? -along : along;
    const onRoad = loc.dist < e.width / 2 + 0.5;

    // ---- distance travelled cleanly ----
    const step = Math.abs(car.v) * dt;
    if (onRoad && this.t - this.lastMistake > 20) {
      this.clean += step;
      if (this.clean >= 250) { this.clean = 0; this.add('Clean driving for 250 m', 25, 1, true); }
    }

    // ---- speed limit ----
    if (speed > e.limit + 5) this.timers.speed += dt; else this.timers.speed = 0;
    if (this.timers.speed > 2 && this.once('speed', 15)) { this.stats.speeding++; this.add(`Speeding: ${Math.round(speed)} km/h in a ${e.limit} zone (e-challan)`, -400, -5, false, 'speed'); }

    // ---- one-way ----
    if (e.oneway && onRoad && movingFwd < -0.5 && speed > 5 && this.once('wrongway', 8)) {
      this.stats.wrongWay++; this.add('Wrong way on a one-way street (e-challan)', -500, -15, false, 'wrongway');
    }

    // ---- keep left on two-way roads ----
    const nearNode = this.nearestNode(car.x, car.z);
    const inJunction = nearNode && nearNode.d < Math.max(14, e.width);
    if (!e.oneway && e.width >= 12 && onRoad && !inJunction && speed > 10) {
      const rightOfTravel = Math.sign(movingFwd) * loc.lateral; // + = right half
      if (Math.abs(movingFwd) > 0.7 && rightOfTravel > 1.0) this.timers.side += dt; else this.timers.side = Math.max(0, this.timers.side - dt);
      if (this.timers.side > 4 && this.once('side', 12)) this.add('Keep left: you were driving on the right side of the road', 0, -3, false, 'side');
    } else this.timers.side = 0;

    // ---- signals ----
    const endNode = movingFwd > 0 ? e.b : e.a;
    const sig = endNode.signal;
    let toLine = null;
    if (sig && Math.abs(movingFwd) > 0.6) {
      const ap = sig.approaches.find(a => a.edge === e && a.end === (movingFwd > 0 ? 1 : 0));
      if (ap) {
        const sAlong = movingFwd > 0 ? e.len - loc.s : loc.s;
        toLine = sAlong - ap.stopDist;
        const light = this.graph.lightFor(sig, ap.phase);
        this.signalAhead = { light, dist: toLine };
        if (light === 'red' && toLine > -1 && toLine < 15 && speed < 2) this.waitedRed = true;
        if (this.prevToLine !== null && this.prevToLine > 0 && toLine <= 0 && speed > 3) {
          if (light === 'red') { this.stats.redJumps++; this.add('Jumped a red light (e-challan)', -1000, -15, false, 'red'); this.waitedRed = false; }
          else if (light === 'amber') this.add('Crossed on amber: stop for amber if you safely can', 0, -1, false, 'amber');
          else if (this.waitedRed) { this.stats.waitedGreen++; this.add('Waited for the green light', 50, 1, true); this.waitedRed = false; }
        }
      }
    }
    this.prevToLine = toLine;

    // ---- indicators at turns ----
    if (nearNode && nearNode.node.degree >= 3 && nearNode.d < 16) {
      if (!this.junction || this.junction.node !== nearNode.node) this.junction = { node: nearNode.node, h0: car.heading, t0: this.t };
    } else if (this.junction && (!nearNode || nearNode.node !== this.junction.node || nearNode.d > 22)) {
      const dh = wrap(car.heading - this.junction.h0);
      if (Math.abs(dh) > 0.7 && Math.abs(dh) < 2.6 && speed > 3) {
        const need = dh > 0 ? 'left' : 'right';
        const used = this.lastIndicator.side === need && this.t - this.lastIndicator.t < 12;
        if (used) { this.stats.turnsIndicated++; this.add(`Indicated ${need} before turning`, 20, 1, true); }
        else { this.stats.turnsMissed++; this.add(`Turned ${need} without indicating`, -100, -3, false, 'indicate'); }
      }
      this.junction = null;
    }
  }

  onStall() { this.add('Stalled the engine', 0, -2, false, 'stall'); }
  onCrash(impact) { if (this.once('crash', 2)) this.add(impact > 6 ? 'Crash! Check the damage at a mechanic' : 'Bumped into something', 0, impact > 6 ? -10 : -3, false, 'crash'); }

  nearestNode(x, z) {
    let best = null;
    for (const n of this.graph.nodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (!best || d < best.d) best = { node: n, d };
    }
    return best;
  }
}
