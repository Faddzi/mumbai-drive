const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await p.waitForTimeout(10000);
  await p.click('#start'); await p.waitForTimeout(1000);
  // stand on MG Road facing Flora Fountain, 35 m from the stop line
  await p.evaluate(() => { const g = window.__game, c = g.car; c.x = 4.5; c.z = 60; c.heading = Math.atan2(-20, -300); g.graph.signals[0].t = 30; });
  await p.waitForTimeout(4000); await p.screenshot({ path: '/tmp/q1.png' });
  await p.evaluate(() => { const g = window.__game; g.rules.add('Waited for the green light', 50, 1, true); g.rules.add('Jumped a red light (e-challan)', -1000, -15, false); });
  await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/q2.png' });
  console.log(errs); await b.close();
})();
