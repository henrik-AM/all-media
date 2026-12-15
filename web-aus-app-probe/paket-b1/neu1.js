// Schritt B: neue Web-App (dist) unter https://all-media.app im selben Chrome. /api und /captcha gehen live durch.
const fs = require('fs'), path = require('path');
const WT = process.env.WT, S = process.env.S, DIST = WT + '/app/dist';
const env = Object.fromEntries(fs.readFileSync(WT + '/app/.env.local', 'utf8').split('\n').filter(z => /^[A-Z_]+=/.test(z)).map(z => [z.split('=')[0], z.slice(z.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const typ = { '.js': 'application/javascript', '.html': 'text/html', '.ico': 'image/x-icon', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg' };
require('./cdp')(async (p, ctx) => {
  const log = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 220)); });
  p.on('pageerror', e => log.push('PAGEERROR ' + e.message.slice(0, 200)));
  p.on('response', r => { if (/auth\/v1\/token|turnstile|\/api\/konfiguration|\/captcha/.test(r.url())) log.push('NETZ ' + r.status() + ' ' + r.url().replace(/\?.*/, '').slice(0, 100)); });
  p.on('request', r => { if (/auth\/v1\/token/.test(r.url())) { const d = r.postData() || ''; log.push('TOKEN-POST captcha_token im Rumpf: ' + /captcha_token\":\"[^\"]{20,}/.test(d) + ', apikey: ' + String((r.headers()['apikey'] || '')).slice(0, 15)); } });
  await ctx.route(/^https:\/\/all-media\.app\//, async (route) => {
    const u = new URL(route.request().url());
    if (u.pathname.startsWith('/api/') || u.pathname.startsWith('/captcha')) return route.continue();
    let datei = path.join(DIST, decodeURIComponent(u.pathname));
    if (!datei.startsWith(DIST) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) datei = path.join(DIST, 'index.html');
    return route.fulfill({ status: 200, body: fs.readFileSync(datei), headers: { 'content-type': typ[path.extname(datei)] || 'application/octet-stream', 'cache-control': 'no-store' } });
  });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(8000);
  await p.screenshot({ path: S + '/bilder/b1-start.png' });
  p.setDefaultTimeout(20000); await p.getByText('E-Mail', { exact: true }).click(); await p.waitForTimeout(800);
  await p.getByPlaceholder('E-Mail').last().fill('all.media.prueflauf@web.de');
  await p.getByPlaceholder('Passwort').fill(env.AM_PRUEFKONTO_PASS);
  await p.getByPlaceholder('Passwort').press('Enter');
  await p.waitForTimeout(1500);
  const knopf = p.getByText(/^Anmelden$/).last();
  if (await knopf.count()) { try { await knopf.click({ timeout: 3000 }); } catch {} }
  await p.waitForTimeout(6000);
  await p.screenshot({ path: S + '/bilder/b2-captcha.png' });
  // Fläche des Widgets per DOM messen (Turnstile steckt im Shadow-DOM; Locator warten sonst endlos).
  const box = process.env.OHNE_KLICK ? null : await p.evaluate(() => { const e = document.querySelector('[data-testid="captcha-widget"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  console.log('Box', JSON.stringify(box));
  if (box && !process.env.OHNE_KLICK) {
    const kx = box.x + 30, ky = box.y + box.height / 2;
    await p.mouse.move(kx - 50, ky + 40); await p.waitForTimeout(300);
    await p.mouse.move(kx, ky, { steps: 10 }); await p.waitForTimeout(250);
    await p.mouse.click(kx, ky);
  }
  for (let i = 0; i < 30 && !(await p.getByText('Test Nutzer').count()); i++) await p.waitForTimeout(2000);
  await p.screenshot({ path: S + '/bilder/b3-nach-login.png' });
  for (let i = 0; i < 10 && !(await p.getByText('Test Nutzer').count()); i++) await p.waitForTimeout(2000);
  await p.getByText('Test Nutzer').first().click(); await p.waitForTimeout(8000);
  await p.screenshot({ path: S + '/bilder/b4-chat.png' });
  console.log('TEXT:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 400));
  console.log(log.filter(z => !/font-size|GL Driver|WOFF/.test(z)).slice(0, 30).join('\n'));
});
