const { chromium, devices } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await p.waitForTimeout(8000);
  await p.click('#start');
  await p.waitForTimeout(500); await p.screenshot({ path: '/tmp/a1.png' });
  // teleport near the Veer Nariman Road west roadblock
  await p.evaluate(() => { const c = window.__game.car; c.x = -640; c.z = -48; c.heading = -Math.PI/2; });
  await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/a2.png' });
  // Flora Fountain view
  await p.evaluate(() => { const c = window.__game.car; c.x = 10; c.z = 60; c.heading = Math.PI; });
  await p.waitForTimeout(600); await p.screenshot({ path: '/tmp/a3.png' });
  const ctx = await b.newContext({ ...devices['Pixel 7 landscape'] });
  const m = await ctx.newPage(); m.on('pageerror', e => errs.push(String(e)));
  await m.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await m.waitForTimeout(15000);
  await m.screenshot({ path: '/tmp/m0.png' });
  await m.tap('#start'); await m.waitForTimeout(800); await m.screenshot({ path: '/tmp/m1.png' });
  console.log('errors', errs);
  await b.close();
})();
