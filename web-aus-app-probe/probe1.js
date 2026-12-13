const { chromium } = require(process.env.WT + '/app/node_modules/playwright-core');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const log = [];
  p.on('console', m => { if (['error','warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 300)); });
  p.on('pageerror', e => log.push('PAGEERROR: ' + e.message.slice(0, 400)));
  p.on('request', r => { const u = r.url(); if (!/localhost:8099/.test(u)) log.push('REQ ' + r.method() + ' ' + u.slice(0, 120)); });
  const t0 = Date.now();
  await p.goto('http://localhost:8099/', { waitUntil: 'load', timeout: 120000 });
  await p.waitForTimeout(8000);
  await p.screenshot({ path: process.env.S + '/bilder/01-start-handy.png' });
  console.log('Zeit', Date.now() - t0);
  console.log((await p.innerText('body')).slice(0, 800));
  console.log(log.join('\n'));
  await b.close();
})();
