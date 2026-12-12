const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await p.waitForTimeout(10000);
  await p.click('#start'); await p.waitForTimeout(1000);
  await p.evaluate(() => { const g = window.__game; g.rules.add('Waited for the green light', 50, 1, true); g.rules.add('Jumped a red light (e-challan)', -1000, -15, false); });
  await p.waitForTimeout(1500);
  console.log(await p.evaluate(() => { const t = document.querySelector('.toast'); const r = t.getBoundingClientRect(); return JSON.stringify([r.x, r.y, r.width, r.height, getComputedStyle(t).opacity, getComputedStyle(document.getElementById('toasts')).display]); }));
  await p.screenshot({ path: '/tmp/q3.png' });
  console.log(errs); await b.close();
})();
