const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await p.waitForTimeout(9000);
  await p.evaluate(() => { localStorage.setItem('md-settings', JSON.stringify({ quality: 'low', time: 'rush', coach: true })); });
  await p.reload({ waitUntil: 'commit' }); await p.waitForTimeout(9000);
  await p.click('#start'); await p.waitForTimeout(2000);
  const info = await p.evaluate(() => { const g = window.__game; return { zebras: g.map.zebras.length, breakers: g.map.breakers.length, traffic: g.traffic.list.length, all: g.traffic.all.length, tempos: g.traffic.all.filter(v=>v.type==='tempo').length, edgesWithBreakers: g.graph.edges.filter(e=>e.breakers).length }; });
  console.log(JSON.stringify(info));
  // pedestrians near a zebra
  await p.evaluate(() => { const g = window.__game, zb = g.map.zebras[3]; g.teleport({ x: zb.x - zb.fx * 25 + zb.fz * -2.5, z: zb.z - zb.fz * 25 - zb.fx * -2.5, heading: Math.atan2(zb.fx, zb.fz) }); g.zb = zb; });
  await p.waitForTimeout(30000);
  console.log('peds', JSON.stringify(await p.evaluate(() => window.__game.peds.list.filter(q=>q.active).map(q=>({u:+q.u.toFixed(1), w:q.walking})))));
  await p.screenshot({ path: '/tmp/p5-zebra.png' });
  // force a crossing person and drive through it
  const r = await p.evaluate(async () => { const g = window.__game, zb = g.zb; g.peds.spawn(zb); const q = g.peds.list.find(x=>x.active && x.zb===zb); q.walking = true; q.u = zb.width/2 - 0.5; q.speed = 0.01; g.peds.place(q); return zb.width; });
  const before = await p.evaluate(() => window.__game.progress.money);
  await p.evaluate(() => { const g = window.__game, zb = g.zb; g.car.x = zb.x - zb.fx * 6 + zb.fz * 2.5; g.car.z = zb.z - zb.fz * 6 - zb.fx * 2.5; g.car.heading = Math.atan2(zb.fx, zb.fz); g.car.v = 8; });
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(1000); const d = await p.evaluate(() => { const g = window.__game, zb = g.zb; return (g.car.x - zb.x) * zb.fx + (g.car.z - zb.z) * zb.fz; }); if (d > 3) break; }
  console.log('zebra money', before, await p.evaluate(() => window.__game.progress.money), 'score', await p.evaluate(() => window.__game.rules.score));
  // speed breaker at 55 km/h
  await p.evaluate(() => { const g = window.__game, b = g.map.breakers[5]; g.bk = b; g.teleport({ x: b.x - b.fx * 14, z: b.z - b.fz * 14, heading: Math.atan2(b.fx, b.fz) }); });
  await p.waitForTimeout(1500);
  await p.evaluate(() => { const g = window.__game, b = g.bk; g.car.x = b.x - b.fx * 3; g.car.z = b.z - b.fz * 3; g.car.heading = Math.atan2(b.fx, b.fz); g.car.v = 15; });
  for (let i = 0; i < 40; i++) { await p.waitForTimeout(1000); const d = await p.evaluate(() => { const g = window.__game, b = g.bk; return (g.car.x - b.x) * b.fx + (g.car.z - b.z) * b.fz; }); if (d > 3) break; }
  console.log('susp', JSON.stringify(await p.evaluate(() => { const g = window.__game; return g.progress.car.cond.damage; })), 'score', await p.evaluate(() => window.__game.rules.score));
  await p.evaluate(() => { const g = window.__game, b = g.bk; g.car.v = 0; g.teleport({ x: b.x - b.fx * 10, z: b.z - b.fz * 10, heading: Math.atan2(b.fx, b.fz) }); });
  await p.waitForTimeout(3000);
  await p.screenshot({ path: '/tmp/p5-breaker.png' });
  console.log('errors', errs.slice(0,5));
  await b.close();
})();
