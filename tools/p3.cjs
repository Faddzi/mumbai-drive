const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type()==='error' && !m.text().includes('404')) errs.push(m.text()); });
  const t0 = Date.now();
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 });
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('md-settings', JSON.stringify({ quality: process.argv ? 'low' : 'low' })); }).catch(()=>{});
  await p.waitForFunction(() => window.__game, null, { timeout: 180000 });
  console.log('load s', (Date.now() - t0) / 1000);
  await p.click('#start'); await p.waitForTimeout(4000);
  const info = await p.evaluate(() => { const g = window.__game; return { car: [g.car.x|0, g.car.z|0], edges: g.graph.edges.length, signals: g.graph.nodes.filter(n=>n.signal).length, zebras: g.map.zebras.length, breakers: g.map.breakers.length, traffic: g.traffic.list.length, places: g.missions.places.length, onRoad: g.map.onRoad(g.car.x, g.car.z), mem: performance.memory && (performance.memory.usedJSHeapSize/1e6|0) }; });
  console.log(JSON.stringify(info));
  await p.screenshot({ path: '/tmp/p3-home.png' });
  await p.keyboard.press('f'); await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/p3-map.png' }); await p.keyboard.press('Escape'); await p.waitForTimeout(800);
  for (const nm of ['CST station', 'Flora Fountain', 'Gateway of India', 'Girgaon Chowpatty']) {
    await p.evaluate((nm) => { const g = window.__game; const pl = g.missions.places.find(q => q.name === nm); g.teleport({ x: pl.x, z: pl.z, heading: pl.heading || 0 }); }, nm);
    await p.waitForTimeout(6000); await p.screenshot({ path: `/tmp/p3-${nm.split(' ')[0]}.png` });
  }
  const t1 = await p.evaluate(async () => { let n = 0; const s = performance.now(); await new Promise(r => { const f = () => { if (++n < 20) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); return (performance.now() - s) / 20; });
  console.log('ms/frame headless', t1.toFixed(0), 'errors', errs.slice(0, 5));
  await b.close();
})();
