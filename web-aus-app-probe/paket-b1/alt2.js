// Schritt A: alte Live-Website, echte Anmeldung mit echtem Captcha. Speichert den Browserzustand (localStorage).
const fs = require('fs');
const WT = process.env.WT, S = process.env.S;
const { chromium } = require(WT + '/app/node_modules/playwright-core');
const env = Object.fromEntries(fs.readFileSync(WT + '/app/.env.local', 'utf8').split('\n').filter(z => /^[A-Z_]+=/.test(z)).map(z => [z.split('=')[0], z.slice(z.indexOf('=') + 1).replace(/^"|"$/g, '')]));
(async () => {
  // Chrome als normaler Prozess (ohne --enable-automation), Playwright hängt sich nur per CDP an.
  const b = await chromium.connectOverCDP('http://127.0.0.1:' + (process.env.CDP || 9333));
  const ctx = b.contexts()[0];
  const p = ctx.pages()[0] || await ctx.newPage();
  await p.setViewportSize({ width: 390, height: 844 });
  const log = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 200)); });
  p.on('response', r => { if (/auth\/v1\/token|siteverify|captcha/.test(r.url())) log.push('NETZ ' + r.status() + ' ' + r.url().replace(/\?.*/, '')); });
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(4000);
  await p.click('#startAnmelden'); await p.waitForTimeout(1500);
  await p.getByText('bei bestehendem Konto anmelden').first().click(); await p.waitForTimeout(1500);
  await p.fill('#kontoKennung', 'all.media.prueflauf@web.de');
  await p.fill('#kontoPass', env.AM_PRUEFKONTO_PASS);
  await p.press('#kontoPass', 'Enter');
  await p.waitForTimeout(6000);
  await p.screenshot({ path: S + '/bilder/a2-captcha.png' });
  // Turnstile-Kästchen (interaktiv): Mausklick wie ein Mensch auf die Stelle im Bild.
  const kx = Number(process.env.KX || 66), ky = Number(process.env.KY || 374);
  await p.mouse.move(kx - 40, ky + 30); await p.waitForTimeout(300);
  await p.mouse.move(kx, ky, { steps: 8 }); await p.waitForTimeout(200);
  await p.mouse.click(kx, ky);
  await p.waitForTimeout(4000);
  await p.screenshot({ path: S + '/bilder/a2b-geklickt.png' });
  for (let i = 0; i < 20; i++) {
    const angemeldet = await p.evaluate(() => !!(window.Anmeldung && window.Anmeldung.nutzer && window.Anmeldung.nutzer()));
    if (angemeldet) break;
    await p.waitForTimeout(1500);
  }
  await p.screenshot({ path: S + '/bilder/a3-nach.png' });
  const nutzer = await p.evaluate(() => window.Anmeldung && window.Anmeldung.nutzer && window.Anmeldung.nutzer() && window.Anmeldung.nutzer().id);
  console.log('NUTZER:', nutzer);
  console.log(log.join('\n'));
  await ctx.storageState({ path: S + '/zustand-alt.json' });
  await p.close().catch(()=>{});
})().catch(e => { console.error('ABBRUCH', e.message); process.exit(1); });
