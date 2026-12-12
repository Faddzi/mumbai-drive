const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const m = await ctx.newPage(); const errs=[]; m.on('pageerror', e => errs.push(String(e)));
  await m.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await m.waitForTimeout(14000);
  await m.tap('#start'); await m.waitForTimeout(4000);
  await m.screenshot({ path: '/tmp/m4-1.png', timeout: 90000 });
  await m.tap('#prompt'); await m.waitForTimeout(2000);
  await m.screenshot({ path: '/tmp/m4-garage.png', timeout: 90000 });
  await m.tap('.ov-x'); await m.waitForTimeout(1000);
  await m.tap('button[data-a="phone"]'); await m.waitForTimeout(2000);
  await m.screenshot({ path: '/tmp/m4-phone.png', timeout: 90000 });
  // reload: progress persists?
  await m.evaluate(() => { window.__game.progress.money = 12345; window.__game.progress.save(); });
  await m.reload({ waitUntil: 'commit' }); await m.waitForTimeout(14000);
  console.log('money after reload', await m.evaluate(() => window.__game.progress.money));
  console.log('errors', errs); await b.close();
})();
