const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/'); await p.waitForTimeout(3000);
  await p.selectOption('#opt-time', 'night'); await p.click('#start'); await p.waitForTimeout(500);
  await p.keyboard.press('KeyL'); await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/n1.png' });
  await p.evaluate(() => { const c = window.__game.car; c.x = -12; c.z = 40; c.heading = Math.PI*0.75; });
  await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/n2.png' });
  await p.keyboard.press('Escape'); await p.selectOption('#opt-weather', 'rain'); await p.click('#start');
  await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/n3.png' });
  await p.keyboard.press('Escape'); await p.selectOption('#opt-time', 'day'); await p.click('#start');
  await p.waitForTimeout(2500); await p.screenshot({ path: '/tmp/n4.png' });
  await p.keyboard.press('Escape'); await p.selectOption('#opt-weather', 'dry'); await p.selectOption('#opt-time', 'day');
  console.log(errs); await b.close();
})();
