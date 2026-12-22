#!/usr/bin/env node
/**
 * Echtes Turnstile, echte Edge Function, echtes CDN — vor der Umschaltung (Paket E).
 *
 * Ein normal gestarteter Chrome for Testing öffnet https://all-media.app; jede Anfrage dorthin
 * beantwortet der TESTHOST. So gelten Herkunft, CSP und Turnstile-Host der echten Adresse,
 * die Live-Website wird nicht berührt. Von Playwright gestartetes Chromium besteht Turnstile nicht.
 * Nach der Umschaltung: TESTHOST=live prüft die Live-Website ohne Umleitung.
 *
 * TESTHOST=https://….onrender.com AM_PLATZ=2 node test/expo-web-turnstile.cjs   (Live-Supabase, nur Poolkonto)
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const { join } = require('node:path');
const { chromium } = require('playwright-core');
const { konten } = require('./_kontenpool');
const { PRUEFKONTO_PASS } = require('./_testpasswoerter');

const LIVE = 'https://all-media.app', HOST = (process.env.TESTHOST || '').replace(/\/$/, ''), PORT = Number(process.env.CDP_PORT || 9347);
if (HOST !== 'live' && !/^https:\/\/[\w-]+\.onrender\.com$/.test(HOST)) throw new Error('TESTHOST fehlt.');
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${z ? '  — ' + z : ''}`); };
const id = (s, n) => s.getByTestId(n).filter({ visible: true }).last();

(async () => {
  const profil = fs.mkdtempSync(join(os.tmpdir(), 'paket-e-chrome-'));
  const chrome = spawn(chromium.executablePath(), [`--user-data-dir=${profil}`, `--remote-debugging-port=${PORT}`, '--no-first-run', '--use-mock-keychain', /* sonst wartet der erste Aufruf auf den Schlüsselbund-Dialog */ '--no-default-browser-check', '--window-size=520,900', 'about:blank'], { stdio: 'ignore' });
  let browser;
  // Render Free schläft: vorher wecken, sonst läuft die Seite in ihre Zeitgrenze.
  if (HOST !== 'live') await fetch(HOST + '/api/konfiguration', { signal: AbortSignal.timeout(70000) });
  try {
    for (let i = 0; i < 60 && !browser; i++) { browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`).catch(() => null); if (!browser) await new Promise((r) => setTimeout(r, 250)); }
    const ctx = browser.contexts()[0]; const s = ctx.pages()[0] || await ctx.newPage();
    if (HOST !== 'live') await ctx.route(LIVE + '/**', async (route) => {
      const a = route.request(); if (process.env.LAUT) console.log('→', a.method(), a.url().slice(0, 110)); const kopf = { ...a.headers() }; delete kopf.host;
      const r = await fetch(a.url().replace(LIVE, HOST), { method: a.method(), headers: kopf, body: a.postDataBuffer() ?? undefined, redirect: 'manual' });
      const h = Object.fromEntries(r.headers); delete h['content-encoding']; delete h['content-length'];
      return route.fulfill({ status: r.status, headers: h, body: Buffer.from(await r.arrayBuffer()) });
    });
    const csp = [], fehler = [], netz = [];
    s.on('pageerror', (e) => fehler.push(e.message));
    s.on('console', (m) => { if (/Content Security Policy/.test(m.text())) csp.push(m.text().slice(0, 200)); });
    ctx.on('response', (r) => netz.push({ url: r.url(), status: r.status(), art: r.request().method(), kopf: r.headers(), body: r.request().postData() }));

    await s.goto(LIVE, { waitUntil: 'domcontentloaded' });
    await id(s, 'anmelden-weg-email').click(); await id(s, 'anmelden-email').fill(konten().pruef); await id(s, 'anmelden-passwort').fill(PRUEFKONTO_PASS);
    const start = Date.now(); await id(s, 'anmelden-absenden').click();
    await id(s, 'bereich-messenger').waitFor({ timeout: 45000 }).catch(() => {});
    const login = netz.find((r) => r.url.includes('/auth/v1/token') && r.url.includes('password'));
    const captcha = JSON.parse(login?.body || '{}').gotrue_meta_security?.captcha_token || '';
    pruefe('Echtes Turnstile-Token von Supabase angenommen', login?.status === 200 && captcha.length > 100, `HTTP ${login?.status}, Token ${captcha.length} Zeichen, ${((Date.now() - start) / 1000).toFixed(1)} s`);

    await id(s, 'bereich-videos').click(); await id(s, 'ansicht-home').click(); const ab = Date.now();
    const vomCdn = () => netz.filter((r) => r.url.startsWith('https://medien.all-media.app/'));
    while (!vomCdn().length && Date.now() - ab < 25000) await s.waitForTimeout(250);
    const bisBild = ((Date.now() - ab) / 1000).toFixed(1); await s.waitForTimeout(2500);
    const edge = netz.filter((r) => r.url.includes('/functions/v1/medien-unterschreiben') && r.art === 'POST');
    pruefe('Edge Function unterschreibt mit echter Sitzung', edge.length > 0 && edge.every((r) => r.status === 200), `${edge.length}× ${[...new Set(edge.map((r) => r.status))]}`);
    pruefe('Edge-Antworten: no-store, CORS nur für all-media.app', edge.length > 0 && edge.every((r) => /no-store/.test(r.kopf['cache-control'] || '') && r.kopf['access-control-allow-origin'] === LIVE));
    const cdn = vomCdn();
    pruefe('CDN liefert die Medien', cdn.length > 0 && cdn.every((r) => [200, 206, 304].includes(r.status)), `${cdn.length} Dateien, erste nach ${bisBild} s, Status ${[...new Set(cdn.map((r) => r.status))]}, CDN-Cache ${[...new Set(cdn.map((r) => r.kopf['cdn-cache']))]}`);
    if (cdn[0]) {
      const holen = (url) => s.evaluate((u) => fetch(u, { cache: 'no-store' }).then(async (r) => ({ status: r.status, bytes: (await r.blob()).size })).catch((e) => ({ fehler: String(e) })), url);
      const da = await holen(cdn[0].url); pruefe('Herunterladen per fetch erlaubt (CDN-CORS)', da.status === 200 && da.bytes > 0, JSON.stringify(da));
      const ohne = await fetch(cdn[0].url.split('?')[0]); pruefe('Ohne Unterschrift gesperrt', ohne.status === 403, String(ohne.status));
    }
    // Leaflet kommt fest von https://all-media.app, die Kacheln von OpenStreetMap: nur unter der echten Herkunft prüfbar.
    await id(s, 'bereich-messenger').click(); await id(s, 'ansicht-friendmap').click();
    const kachel = await s.waitForFunction(() => { const k = [...document.querySelectorAll('img.leaflet-tile')]; const n = k.filter((x) => x.complete && x.naturalWidth > 0).length; return n >= 4 ? n : 0; }, null, { timeout: 25000 }).then((h) => h.jsonValue(), () => 0);
    pruefe('Karte lädt Leaflet und zeigt Kacheln', kachel >= 4, `${kachel} Kacheln`);
    const kekse = await ctx.cookies(LIVE); pruefe('Keine Cookies auf all-media.app (Startseite bleibt cachebar)', kekse.length === 0, kekse.map((k) => k.name).join(', '));
    await s.reload({ waitUntil: 'domcontentloaded' }); await id(s, 'bereich-messenger').waitFor({ timeout: 25000 }).then(() => pruefe('Neuladen behält die Sitzung', true), () => pruefe('Neuladen behält die Sitzung', false));
    await id(s, 'bereich-settings').click(); await id(s, 'einstellungen-abmelden').scrollIntoViewIfNeeded(); await id(s, 'einstellungen-abmelden').click();
    pruefe('Abmelden', await id(s, 'anmelden-weg-email').waitFor({ timeout: 15000 }).then(() => true, () => false));
    pruefe('Keine CSP-Sperren, keine ungefangenen Fehler', !csp.length && !fehler.length, [...csp, ...fehler].slice(0, 3).join(' | '));
  } finally { await browser?.close().catch(() => {}); chrome.kill(); await new Promise((r) => setTimeout(r, 800)); fs.rmSync(profil, { recursive: true, force: true }); }
  console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.error('ABBRUCH', e.message.split('\n').slice(0, 3).join(' ')); process.exit(2); });
