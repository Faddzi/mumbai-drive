const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type()==='error'||m.type()==='warning') errs.push(m.text()); });
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(3000);
  await p.click('#start'); await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/g1.png' });
  await p.evaluate(() => { const c = window.__game.car; c.x = 60; c.z = -230; c.heading = Math.atan2(-110,-350)+0.3; });
  await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/g2.png' });
  await p.evaluate(() => { const c = window.__game.car; c.x = -12; c.z = 40; c.heading = Math.PI*0.75; });
  await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/g3.png' });
  console.log(errs.slice(0,8)); await b.close();
})();
