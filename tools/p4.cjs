const { chromium } = require(process.env.PW);
(async () => {
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
  const errs=[]; p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
  await p.goto('http://localhost:8765/', { waitUntil: 'commit', timeout: 90000 }); await p.waitForTimeout(9000);
  await p.evaluate(() => { localStorage.setItem('md-settings', JSON.stringify({ quality: 'low' })); });
  await p.reload({ waitUntil: 'commit' }); await p.waitForTimeout(9000);
  await p.click('#start'); await p.waitForTimeout(3000);
  await p.screenshot({ path: '/tmp/p4-home.png' });
  const st = await p.evaluate(() => { const g = window.__game; return { x: g.car.x, z: g.car.z, money: g.progress.money, owned: g.progress.owned.length, prompt: document.getElementById('prompt').textContent, pv: document.getElementById('prompt').style.display }; });
  console.log(JSON.stringify(st));
  // open garage
  await p.click('#prompt'); await p.waitForTimeout(1500);
  await p.screenshot({ path: '/tmp/p4-garage.png' });
  await p.click('[data-tab="showroom"]'); await p.waitForTimeout(800);
  await p.screenshot({ path: '/tmp/p4-showroom.png' });
  await p.click('[data-tab="mechanic"]'); await p.waitForTimeout(800);
  await p.screenshot({ path: '/tmp/p4-mechanic.png' });
  // test drive the huracano
  await p.click('[data-tab="showroom"]'); await p.waitForTimeout(500);
  await p.click('[data-act="test"][data-id="huracano"]'); await p.waitForTimeout(2500);
  await p.screenshot({ path: '/tmp/p4-test.png' });
  console.log('test', await p.evaluate(() => [window.__game.car.base.name, window.__game.car.transmission, document.getElementById('job').textContent]));
  // crash it head-on into a wall: drive east into home building? set position and speed toward a wall
  await p.evaluate(() => { const g = window.__game; g.car.x = -330; g.car.z = 232; g.car.heading = 0; g.car.v = 0; });
  await p.waitForTimeout(500);
  await p.evaluate(() => { const g = window.__game; g.car.v = 9; });
  await p.waitForTimeout(2500);
  console.log('dmg', JSON.stringify(await p.evaluate(() => window.__game.testDrive && window.__game.testDrive.cond.damage)));
  await p.evaluate(() => { const g = window.__game; g.car.v = 0; g.car.x = -330; g.car.z = 236; g.car.heading = 0.4; });
  await p.waitForTimeout(1500);
  await p.screenshot({ path: '/tmp/p4-crash.png' });
  // return test drive
  await p.evaluate(() => { const g = window.__game; g.teleport({ x: -352.6, z: 250, heading: Math.atan2(-30,590) }); });
  await p.waitForTimeout(800);
  await p.keyboard.press('g'); await p.waitForTimeout(1500);
  console.log('after return', JSON.stringify(await p.evaluate(() => ({ name: window.__game.car.base.name, money: window.__game.progress.money, td: !!window.__game.testDrive }))));
  // phone
  await p.keyboard.press('p'); await p.waitForTimeout(1200);
  await p.screenshot({ path: '/tmp/p4-phone.png' });
  await p.click('[data-act="job"][data-i="0"]'); await p.waitForTimeout(3000);
  await p.screenshot({ path: '/tmp/p4-job.png' });
  console.log('job', JSON.stringify(await p.evaluate(() => { const m = window.__game.missions; return { a: m.active && m.active.title, route: m.route && m.route.length, len: m.routeLen }; })));
  // complete the lift job: teleport to pickup, stop, then to drop
  for (let k = 0; k < 2; k++) {
    await p.evaluate(() => { const g = window.__game, a = g.missions.active, st = a.stops[a.stage]; g.teleport({ x: st.x, z: st.z, heading: 0 }); });
    await p.waitForTimeout(4000);
  }
  console.log('after job', JSON.stringify(await p.evaluate(() => ({ active: !!window.__game.missions.active, money: window.__game.progress.money, done: window.__game.progress.s.missions }))));
  await p.screenshot({ path: '/tmp/p4-paid.png' });
  // mechanic quote after crash on own car
  await p.evaluate(() => { const g = window.__game; g.teleport({ x: -330, z: 232, heading: 0 }); });
  await p.waitForTimeout(500); await p.evaluate(() => { window.__game.car.v = 8; }); await p.waitForTimeout(2500);
  console.log('own dmg', JSON.stringify(await p.evaluate(() => window.__game.progress.car.cond.damage)));
  await p.evaluate(() => { const g = window.__game; g.teleport({ x: 250, z: 592.6, heading: -Math.PI/2 - 0.11 }); });
  await p.waitForTimeout(1000);
  await p.keyboard.press('g'); await p.waitForTimeout(1500);
  await p.screenshot({ path: '/tmp/p4-quote.png' });
  await p.click('[data-act="repair"]').catch(e => console.log('repair btn', String(e).slice(0, 80)));
  await p.waitForTimeout(800);
  console.log('after repair', JSON.stringify(await p.evaluate(() => ({ money: window.__game.progress.money, dmg: window.__game.progress.car.cond.damage, wear: window.__game.progress.car.cond.wear }))));
  console.log(errs.slice(0, 10)); await b.close();
})();
