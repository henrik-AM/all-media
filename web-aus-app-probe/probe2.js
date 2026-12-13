// Anmeldung + Feed. MODUS=echt: ohne Eingriff. MODUS=umgehung: Captcha-Schlüssel weg, Token-POST mit Admin-apikey.
const fs = require('fs');
const WT = process.env.WT, S = process.env.S, MODUS = process.env.MODUS || 'echt';
const { chromium } = require(WT + '/app/node_modules/playwright-core');
const envDatei = (f) => Object.fromEntries(fs.readFileSync(f, 'utf8').split('\n').filter(z => /^[A-Z_]+=/.test(z)).map(z => [z.split('=')[0], z.slice(z.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const appEnv = envDatei(WT + '/app/.env.local');
const webEnv = envDatei(process.env.WEBENV);
const W = Number(process.env.BREITE || 390), H = Number(process.env.HOEHE || 844);
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const log = [], api = [];
  const t0 = Date.now();
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 250)); });
  p.on('pageerror', e => log.push('PAGEERROR: ' + e.message.slice(0, 300)));
  p.on('requestfinished', async r => { const u = r.url(); if (!/localhost:8099/.test(u)) { const res = await r.response(); api.push(`${Date.now() - t0}ms ${r.method()} ${res && res.status()} ${u.replace(/\?.*/, '').slice(0, 110)}`); } });
  p.on('request', r => { if (!/localhost:8099/.test(r.url())) api.push(`${Date.now() - t0}ms START ${r.method()} ${r.url().replace(/\?.*/, '').slice(0, 110)}`); });
  p.on('requestfailed', r => api.push(`${Date.now() - t0}ms FAIL ${r.method()} ${r.url().slice(0, 110)} ${r.failure() && r.failure().errorText}`));
  if (process.env.GLEICHE_HERKUNFT) {
    // Simuliert Auslieferung von derselben Adresse wie /api: Anfrage aus Node weiterreichen, CORS-Kopf ergänzen.
    await p.route(/^https:\/\/all-media\.app\/(api|captcha)/, async route => {
      const rq = route.request();
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (rq.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      const h = { ...rq.headers() }; delete h.origin; delete h.referer;
      const r = await fetch(rq.url(), { method: rq.method(), headers: h, body: ['GET', 'HEAD'].includes(rq.method()) ? undefined : rq.postData() });
      const buf = Buffer.from(await r.arrayBuffer());
      await route.fulfill({ status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', ...cors }, body: buf });
    });
  }
  if (MODUS === 'umgehung') {
    await p.route(/\/api\/konfiguration/, async route => {
      const res = await route.fetch(); let j = {}; try { j = await res.json(); } catch {}
      j.turnstileSiteKey = ''; await route.fulfill({ response: res, json: j });
    });
    await p.route(/\/auth\/v1\/token/, async route => {
      const rq = route.request();
      const r = await fetch(rq.url(), { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: webEnv.SUPABASE_SERVICE_ROLE_KEY }, body: rq.postData() });
      const text = await r.text();
      await route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: text });
    });
  }
  await p.goto('http://localhost:8099/', { waitUntil: 'load', timeout: 120000 });
  await p.getByText('E-Mail', { exact: true }).click();
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${S}/bilder/02-login-${MODUS}-${W}.png` });
  await p.getByPlaceholder('E-Mail').last().fill('prueflauf2@all-media.app');
  await p.getByPlaceholder('Passwort').fill(appEnv.AM_POOL_PASS);
  const tLogin = Date.now();
  await p.getByPlaceholder('Passwort').press('Enter');
  await p.waitForTimeout(1500);
  const knopf = p.getByText(/^Anmelden$/).last();
  if (await knopf.count()) { try { await knopf.click({ timeout: 3000 }); } catch {} }
  await p.waitForTimeout(12000);
  await p.screenshot({ path: `${S}/bilder/03-nach-login-${MODUS}-${W}.png` });
  console.log('Zeit seit Login', Date.now() - tLogin);
  console.log('TEXT:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 700));
  if (process.env.TAB) { await p.getByText(process.env.TAB, { exact: true }).last().click(); await p.waitForTimeout(9000); await p.screenshot({ path: `${S}/bilder/05-${process.env.TAB}-${W}.png` }); console.log('TAB-TEXT:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 500)); }
  if (process.env.CHAT) { await p.getByText('Messenger', { exact: true }).last().click(); await p.waitForTimeout(3000); await p.getByText(process.env.CHAT, { exact: true }).first().click(); await p.waitForTimeout(9000); await p.screenshot({ path: `${S}/bilder/06-chat-${W}.png` }); console.log('CHAT-TEXT:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 600)); }
  if (process.env.SCROLL) { await p.mouse.wheel(0, 1200); await p.waitForTimeout(3000); await p.screenshot({ path: `${S}/bilder/04-feed-gescrollt-${W}.png` }); }
  fs.writeFileSync(`${S}/netz-${MODUS}-${W}.txt`, api.join('\n'));
  console.log('NETZ (' + api.length + '):\n' + api.slice(0, 60).join('\n'));
  console.log('LOG:\n' + log.slice(0, 40).join('\n'));
  await b.close();
})().catch(e => { console.error('ABBRUCH', e.message); process.exit(1); });
