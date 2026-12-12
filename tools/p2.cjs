const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await p.waitForTimeout(8000);
  await p.selectOption('#opt-quality', 'low').catch(()=>{}); await p.waitForTimeout(8000);
  await p.click('#start'); await p.waitForTimeout(1000);
  const t0 = await p.evaluate(() => window.__game.traffic.list.map(v => [v.x|0, v.z|0, v.type]));
  await p.waitForTimeout(6000);
  const t1 = await p.evaluate(() => window.__game.traffic.list.map(v => [v.x|0, v.z|0, Math.round(v.v*3.6)]));
  console.log('vehicles', t0.length, 'moved', t0.filter((a,i)=>Math.hypot(a[0]-t1[i][0],a[1]-t1[i][1])>2).length, 'speeds', t1.map(a=>a[2]).join(','));
  // Flora Fountain approach on MG Road heading north: put car 40 m south of the stop line, then force a red-light run
  await p.evaluate(() => { const g = window.__game; const c = g.car; c.x = 2; c.z = 60; c.heading = Math.atan2(-20,-300); c.running = true; c.gear = 3; c.v = 12; });
  const info = await p.evaluate(() => { const g = window.__game; const sig = g.graph.signals[0]; const ap = sig.approaches.find(a => a.edge.name.includes('Gandhi')); return { phase: ap.phase, stop: ap.stopDist, t: sig.t }; });
  console.log(JSON.stringify(info));
  await p.evaluate(() => { const g = window.__game; g.graph.signals[0].t = 30; }); // phase 0 red
  for (let i = 0; i < 20; i++) { await p.evaluate(() => { window.__game.car.v = 12; }); await p.waitForTimeout(250); }
  await p.screenshot({ path: '/tmp/p2a.png' });
  console.log('money', await p.evaluate(() => window.__game.rules.money), 'score', await p.evaluate(() => window.__game.rules.score), JSON.stringify(await p.evaluate(() => window.__game.rules.stats)));
  await p.evaluate(() => { const c = window.__game.car; c.x = 120; c.z = -200; c.heading = Math.atan2(-110,-350); c.v = 0; });
  await p.waitForTimeout(3000); await p.screenshot({ path: '/tmp/p2b.png' });
  console.log(errs); await b.close();
})();
