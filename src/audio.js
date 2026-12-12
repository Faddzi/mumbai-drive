// Synthesised sounds (no audio files needed).
export class Sound {
  constructor() { this.ctx = null; }

  start() {
    if (this.ctx) { this.ctx.resume(); this.setRain(this.rainOn); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.5; this.master.connect(c.destination);
    // engine: two detuned sawtooths through a low-pass filter
    this.engGain = c.createGain(); this.engGain.gain.value = 0;
    this.filter = c.createBiquadFilter(); this.filter.type = 'lowpass'; this.filter.frequency.value = 600;
    this.filter.connect(this.engGain); this.engGain.connect(this.master);
    this.osc1 = c.createOscillator(); this.osc1.type = 'sawtooth';
    this.osc2 = c.createOscillator(); this.osc2.type = 'square';
    const g2 = c.createGain(); g2.gain.value = 0.35;
    this.osc1.connect(this.filter); this.osc2.connect(g2); g2.connect(this.filter);
    this.osc1.start(); this.osc2.start();
    // noise buffer for starter/grind/crash
    const len = c.sampleRate;
    this.noise = c.createBuffer(1, len, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // horn
    this.hornGain = c.createGain(); this.hornGain.gain.value = 0; this.hornGain.connect(this.master);
    for (const f of [420, 520]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(this.hornGain); o.start(); }
    this.setRain(this.rainOn);
  }

  setRain(on) {
    this.rainOn = on;
    if (!this.ctx) return;
    if (!this.rainSrc) {
      const c = this.ctx; this.rainSrc = c.createBufferSource(); this.rainSrc.buffer = this.noise; this.rainSrc.loop = true;
      const f = c.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1200;
      this.rainGain = c.createGain(); this.rainGain.gain.value = 0;
      this.rainSrc.connect(f); f.connect(this.rainGain); this.rainGain.connect(this.master); this.rainSrc.start();
    }
    this.rainGain.gain.setTargetAtTime(on ? 0.12 : 0, this.ctx.currentTime, 0.3);
  }

  burst(dur, freq, q, vol) {
    if (!this.ctx) return;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(this.master); s.start(); s.stop(c.currentTime + dur);
  }

  // another vehicle's horn: two-tone beep, higher and thinner for bikes, deep for buses
  honk(vol, type) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime;
    const base = type === 'bus' ? 260 : type === 'bike' ? 620 : type === 'tempo' ? 360 : 400 + Math.random() * 120;
    const dur = 0.25 + Math.random() * 0.35, g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * 0.5, t + 0.02);
    g.gain.setValueAtTime(vol * 0.5, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200;
    g.connect(f); f.connect(this.master);
    for (const m of [1, 1.25]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = base * m; o.connect(g); o.start(t); o.stop(t + dur + 0.08); }
    if (Math.random() < 0.4) setTimeout(() => this.honk(vol, type), (dur + 0.12) * 1000); // double beep
  }

  // indicator relay: "tick" when the lamp lights, a lower "tock" when it goes off
  tick(on = true) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = on ? 1900 : 1300; g.gain.setValueAtTime(0.16, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + 0.03);
    o.connect(g); g.connect(this.master); o.start(); o.stop(c.currentTime + 0.04);
  }

  event(e) {
    if (e.type === 'crank') this.burst(0.7, 180, 2, 0.5);
    if (e.type === 'nostart') this.burst(0.3, 120, 2, 0.3);
    if (e.type === 'squeal') this.burst(0.25, 4200, 12, 0.18);
    if (e.type === 'cash') { this.tick(); setTimeout(() => this.tick(), 90); }
    if (e.type === 'grind') this.burst(0.35, 2500, 4, 0.5);
    if (e.type === 'stall') this.burst(0.4, 90, 1, 0.6);
    if (e.type === 'crash') this.burst(0.5, 400, 0.6, Math.min(1, e.impact / 8));
    if (e.type === 'shift') this.burst(0.06, 1200, 3, 0.15);
  }

  update(car, throttle, horn) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = car.rpm, snd = car.spec.sound || { cyl: 3, tone: 600, vol: 1 };
    // firing pulses per revolution = cylinders / 2 (a 3-cylinder hums, a V10 screams)
    const f = Math.max(20, rpm / 60 * snd.cyl / 2);
    this.osc1.frequency.setTargetAtTime(f, t, 0.02);
    this.osc2.frequency.setTargetAtTime(f * (snd.diesel ? 0.25 : 0.5), t, 0.02);
    this.filter.frequency.setTargetAtTime((snd.tone / 2) + rpm * 0.25 * snd.tone / 600 + throttle * 900, t, 0.05);
    const on = car.running || car.cranking > 0 ? 1 : (rpm > 50 ? 0.5 : 0);
    this.engGain.gain.setTargetAtTime(on * (0.10 + throttle * 0.12) * snd.vol, t, 0.05);
    if (snd.diesel && car.running && Math.random() < 0.08) this.burst(0.03, 3000, 6, 0.04 * snd.vol);
    this.hornGain.gain.setTargetAtTime(horn ? 0.12 : 0, t, 0.01);
  }
}
