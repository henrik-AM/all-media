/** Lokale Browserabnahme des Render-Artefakts. Start und Build siehe web/Paket-D.md. */
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const http = require('node:http');
const { resolve } = require('node:path');
const { chromium } = require('playwright-core');

const root = resolve(__dirname, '../..');
const db = 'http://127.0.0.1:43880';
const website = 'http://127.0.0.1:43881';
const edge = 'http://127.0.0.1:43882';
process.env.ALL_MEDIA_EXPO_WEB = '1';
process.env.SUPABASE_URL = db;
process.env.SUPABASE_ANON_KEY = 'offline-attrappe';
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
delete process.env.BUNNY_STORAGE_KEY;

const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const POST = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const medium = 'posts/paket-d.png';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jp1sAAAAASUVORK5CYII=', 'base64');
const profil = (id) => ({
  id, name: id === A ? 'Paket D Konto' : 'Geteiltes Profil',
  handle: id === A ? '@paketd' : '@geteilt', bio: '', avatar_url: null, is_private: false,
});
const nutzer = (id) => ({
  id, email: id === A ? 'paketd@example.invalid' : 'geteilt@example.invalid',
  user_metadata: profil(id), app_metadata: {}, factors: [], role: 'authenticated',
});
const sitzung = (id, istAlt = false) => {
  const jetzt = Math.floor(Date.now() / 1000);
  const exp = jetzt + (istAlt ? -300 : 3600);
  const kodiert = (wert) => Buffer.from(JSON.stringify(wert)).toString('base64url');
  return {
    access_token: `${kodiert({ alg: 'HS256' })}.${kodiert({ role: 'authenticated', sub: id, exp, iat: jetzt - 600, aal: 'aal1', amr: [{ method: 'password' }] })}.offline`,
    expires_at: exp, expires_in: 3600, token_type: 'bearer', refresh_token: 'offline-' + id, user: nutzer(id),
  };
};

let requests = [], hochgeladen = [];
function listen(server, port) {
  return new Promise((ok, fehler) => server.once('error', fehler).listen(port, '127.0.0.1', () => ok(server)));
}

async function fixture(req, res) {
  const url = new URL(req.url, db);
  const kopf = req.headers.authorization || '';
  const token = kopf.replace(/^Bearer /, '');
  const teile = token.split('.');
  const id = teile.length === 3 ? JSON.parse(Buffer.from(teile[1], 'base64url')).sub : null;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  const json = (daten, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(daten));
  };
  res.setHeader('Access-Control-Allow-Origin', website);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', req.headers['access-control-request-headers'] || 'authorization, apikey, content-type');
  if (req.method === 'OPTIONS' && !url.pathname.startsWith('/functions/')) return json({}, 204);
  const p = url.pathname;
  const body = bytes.length && req.headers['content-type']?.includes('application/json') ? JSON.parse(bytes) : null;
  requests.push({ p, method: req.method, query: url.search, body, id });

  if (p.startsWith('/functions/v1/')) {
    const antwort = await fetch(edge + url.pathname, { method: req.method, headers: req.headers, body: bytes.length ? bytes : undefined });
    res.writeHead(antwort.status, Object.fromEntries(antwort.headers));
    return res.end(Buffer.from(await antwort.arrayBuffer()));
  }
  if (p === '/auth/v1/user') {
    return id === A || id === B ? json(nutzer(id)) : json({ msg: 'Ungültige Sitzung' }, 401);
  }
  if (p === '/auth/v1/token') {
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      return json(sitzung(body.refresh_token.slice('offline-'.length)));
    }
    return body?.gotrue_meta_security?.captcha_token === 'offline-turnstile'
      ? json(sitzung(A)) : json({ msg: 'Captcha fehlt' }, 422);
  }
  if (p === '/auth/v1/recover' || p === '/auth/v1/logout') return json({});
  if (p === '/rest/v1/rpc/mein_kontostand') return json({ stand: 'frei' });
  if (p === '/rest/v1/rpc/konto_freigegeben' || p === '/rest/v1/rpc/medium_upload_erlaubt') return json(true);
  if (p === '/rest/v1/rpc/medien_leseliste') {
    assert.ok([A, B].includes(id), 'Rechte werden mit der Sitzung des Aufrufers geprüft');
    return json(body.p_pfade.filter((pfad) => pfad === medium && id === A).map((pfad) => ({ pfad, anbieter: 'bunny' })));
  }
  if (p === '/rest/v1/profiles') {
    if (req.method === 'PATCH') return json([profil(id)]);
    const ziel = url.searchParams.get('handle') === 'eq.@geteilt' || url.searchParams.get('id') === 'eq.' + B ? B : A;
    const profile = { ...profil(ziel), birth_date: '1990-01-01', referral_code: 'paketd' };
    return json(req.headers.accept?.includes('pgrst.object') ? profile : [profile]);
  }
  if (p === '/rest/v1/posts') {
    return json([{ id: POST, user_id: A, kind: 'post', title: 'Paket-D-Prüfbeitrag',
      description: 'Paket-D-Prüfbeitrag', media_url: db + '/storage/v1/object/public/media/' + medium, created_at: new Date().toISOString(),
    }]);
  }
  if (p.startsWith('/rest/v1/')) return json([]);
  if (p.startsWith('/storage/v1/object/sign/')) return json({ signedURL: '/object/sign/media/avatars/offline.png?token=offline' });
  if (p.startsWith('/storage/v1/object/media/') && req.method === 'POST') {
    hochgeladen.push(bytes);
    return json({ Id: A, Key: p.slice('/storage/v1/object/'.length) });
  }
  if (p.startsWith('/storage/v1/')) {
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(png);
  }
  return json({ error: 'Unerwartete Fixture-Anfrage' }, 404);
}

let browser, api, origin, deno, bestanden = 0;
const ok = (text) => { bestanden++; console.log('OK ' + text); };

(async () => {
  api = await listen(http.createServer((req, res) => {
    fixture(req, res).catch((fehler) => { console.error(fehler.message); res.destroy(); });
  }), 43880);
  const app = require('../../web/server/app');
  origin = await listen(http.createServer(app), 43881);
  deno = spawn('deno', ['eval', `
    const serve = Deno.serve;
    Deno.serve = (handler) => serve({ hostname: '127.0.0.1', port: 43882 }, handler);
    await import('./supabase/functions/medien-unterschreiben/index.ts');
  `], { cwd: root, env: { ...process.env, BUNNY_TOKEN_KEY: 'offline', MEDIEN_WEB_TEST_ORIGIN: website }, stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((ok, fail) => {
    const timer = setTimeout(() => fail(new Error('Edge-Testdienst startet nicht')), 15000);
    deno.on('error', fail);
    deno.on('exit', (code) => fail(new Error('Edge-Testdienst beendet: ' + code)));
    for (const stream of [deno.stdout, deno.stderr]) stream.on('data', (data) => {
      if (String(data).includes('Listening')) { clearTimeout(timer); ok(); }
      else process.stderr.write(data);
    });
  });
  const shell = await (await fetch(website)).text();
  const bundles = [...shell.matchAll(/src="(\/_expo\/static\/[^"]+\.js)"/g)].map((treffer) => treffer[1]);
  assert.ok(bundles.length);
  for (const p of ['/', '/geteilt', '/story/' + POST, '/?beitrag=' + POST, '/?code=paketd']) {
    assert.equal(await (await fetch(website + p)).text(), shell);
  }
  assert.equal((await fetch(website + '/_expo/static/fehlt.js')).status, 404);
  assert.match((await fetch(website + '/recht/datenschutz')).headers.get('content-type'), /text\/html/);
  assert.equal((await fetch(website + '/lib/leaflet-1.9.4/leaflet.js')).status, 200);
  ok('Dist, Teilen-Einstiege, Recht, Bibliothek und 404');
  assert.match((await fetch(website)).headers.get('cache-control'), /s-maxage=86400/);
  assert.match((await fetch(website + bundles.at(-1))).headers.get('cache-control'), /immutable/);
  for (const pfad of ['/', bundles[0], '/favicon.ico', '/api/version', '/reset-password', '/reset-password.html']) {
    for (const headers of [{ Authorization: 'Bearer offline' }, { Cookie: 'sid=offline' }]) {
      assert.equal((await fetch(website + pfad, { headers })).headers.get('cache-control'), 'no-store');
    }
  }
  assert.equal((await fetch(website + '/api/konfiguration')).headers.get('cache-control'), 'no-store');
  assert.equal((await fetch(website + '/reset-password')).headers.get('cache-control'), 'no-store');
  ok('Cache-Header für öffentliche Dateien, API, Reset und authentifizierte Anfragen');

  const signatur = (id, pfade, origin = website) => fetch(edge + '/medien-unterschreiben', {
    method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json',
      ...(id ? { Authorization: 'Bearer ' + sitzung(id).access_token } : {}) },
    body: JSON.stringify({ pfade }),
  });
  assert.equal((await signatur(null, [medium])).status, 401);
  assert.equal((await signatur(A, [medium], 'https://offline.invalid')).status, 403);
  const erlaubt = await signatur(A, [medium, 'posts/fehlend.png', 'instants/' + A + '/offline.jpg']);
  assert.equal(erlaubt.headers.get('cache-control'), 'no-store');
  assert.equal(erlaubt.headers.get('access-control-allow-origin'), website);
  const { dateien } = await erlaubt.json();
  assert.match(dateien[0].url, /^https:\/\/medien\.all-media\.app\/posts\/paket-d\.png\?token=/);
  assert.ok(dateien[0].ablauf > Date.now());
  assert.equal(dateien[1].url, null);
  assert.equal(dateien[2].url, null);
  assert.equal((await (await signatur(B, [medium])).json()).dateien[0].url, null);
  ok('Edge-Token, CORS, Nutzertrennung und geschützte Instants');

  browser = await chromium.launch({ args: ['--disable-background-networking'] });
  const browserKontext = async () => {
    const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, serviceWorkers: 'block' });
    await ctx.route('**/*', (route) => {
      const url = new URL(route.request().url());
      if ([website, db].includes(url.origin)) return route.continue();
      if (url.hostname === 'challenges.cloudflare.com') return route.fulfill({
        contentType: 'application/javascript', body:
          "window.turnstile = {render: (el, o) => {if(o.sitekey !== '1x00000000000000000000AA') throw Error('Build-Schlüssel fehlt'); setTimeout(() => o.callback('offline-turnstile'), 0); return 'offline';}, remove: () => {}}",
      });
      if (url.hostname === 'medien.all-media.app') return route.fulfill({
        body: png, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': website },
      });
      if (url.hostname === 'api.pwnedpasswords.com') return route.fulfill({ contentType: 'text/plain', body: '' });
      return route.abort();
    });
    ctx.on('page', (seite) => {
      seite.on('pageerror', (fehler) => console.error('Browser:', fehler.message));
    });
    ctx.setDefaultTimeout(10000);
    return ctx;
  };

  const alterBrowser = await browserKontext();
  await alterBrowser.addInitScript(({ a, b }) => {
    if (location.origin !== 'http://127.0.0.1:43881' || sessionStorage.getItem('offline-gesetzt')) return;
    sessionStorage.setItem('offline-gesetzt', '1');
    localStorage.setItem('all-media-sitzung', JSON.stringify(a));
    localStorage.setItem('all-media.web.konten.v1', JSON.stringify({ [b.user.id]: { ...b, ...b.user, ...b.user.user_metadata } }));
  }, { a: sitzung(A, true), b: sitzung(B) });
  const alt = await alterBrowser.newPage();
  const cspFehler = [];
  const cspBeobachten = (seite) => {
    seite.on('console', (m) => { if (/violates the following Content Security Policy/.test(m.text())) cspFehler.push(m.text()); });
  };
  cspBeobachten(alt);
  await alt.goto(website + '/geteilt');
  try {
    await alt.getByText('Geteiltes Profil', { exact: true }).first().waitFor({ timeout: 6000 });
  } catch (error) {
    console.error((await alt.locator('body').innerText()).slice(0, 1300), new URL(alt.url()).pathname);
    console.error('Profilanfragen:', requests.filter((r) => r.p.endsWith('/profiles')).map((r) => r.query));
    throw error;
  }
  assert.ok(requests.some((r) => r.p === '/auth/v1/token' && r.query.includes('refresh_token')));
  assert.equal(await alt.evaluate((id) => JSON.parse(localStorage.getItem('all-media.konten.liste')).includes(id), B), true);
  await alt.reload();
  await alt.getByText('Messenger', { exact: true }).last().waitFor();
  ok('Alten Browser-Login erneuert, Zweitkonto übernommen, geteilter Profilpfad geöffnet und Reload bestanden');

  const neuBrowser = await browserKontext();
  const neu = await neuBrowser.newPage();
  cspBeobachten(neu);
  const vorher = requests.length;
  const configAufrufe = [];
  neu.on('request', (req) => { if (new URL(req.url()).pathname === '/api/konfiguration') configAufrufe.push(req.url()); });
  await neu.goto(website);
  await neu.getByText('E-Mail', { exact: true }).click();
  await neu.getByPlaceholder('E-Mail', { exact: true }).fill('paketd@example.invalid');
  await neu.getByPlaceholder('Passwort', { exact: true }).fill('OfflineTest123!');
  await neu.getByText('Anmelden', { exact: true }).last().click();
  await neu.getByText('Messenger', { exact: true }).last().waitFor({ timeout: 15000 });
  assert.ok(requests.slice(vorher).some((r) => r.p === '/auth/v1/token' && r.body?.gotrue_meta_security?.captcha_token === 'offline-turnstile'));
  assert.deepEqual(configAufrufe, []);
  ok('Passwort-Login mit Turnstile aus dem Build und ohne Express-Konfigurationsaufruf');

  await neu.goto(website + '/?beitrag=' + POST);
  try {
    await neu.getByText('Paket-D-Prüfbeitrag', { exact: false }).first().waitFor({ timeout: 6000 });
  } catch (error) {
    console.error((await neu.locator('body').innerText()).slice(0, 1300), new URL(neu.url()).search);
    console.error('Beitragsanfragen:', requests.filter((r) => r.p.endsWith('/posts')).map((r) => r.query));
    throw error;
  }
  assert.ok(requests.some((r) => r.p === '/functions/v1/medien-unterschreiben' && r.body?.pfade?.includes(medium)));
  await neu.getByLabel('Mehr', { exact: true }).last().click();
  const [download] = await Promise.all([
    neu.waitForEvent('download', { timeout: 10000 }),
    neu.getByText('Herunterladen', { exact: true }).last().click(),
  ]);
  assert.deepEqual(await fs.readFile(await download.path()), png);
  ok('Geteilter Beitrag mit Edge-Signatur und Browser-Download bytegleich');

  await neu.goto(website + '/?bereich=messenger');
  await neu.getByText('Profil bearbeiten', { exact: true }).first().click({ timeout: 7500 }).catch(async () => {
    await neu.getByText('Einstellungen', { exact: true }).last().click();
    await neu.getByText('Profil bearbeiten', { exact: true }).first().click();
  });
  const feld = neu.getByTestId('profilseite-bild');
  if (await feld.count()) await feld.click();
  const [auswahl] = await Promise.all([neu.waitForEvent('filechooser'), neu.getByText('Neues Bild wählen', { exact: true }).click()]);
  await auswahl.setFiles({ name: 'paket-d.png', mimeType: 'image/png', buffer: png });
  await neu.getByText('Profilbild gespeichert', { exact: true }).first().waitFor();
  assert.deepEqual(hochgeladen.at(-1), png);
  ok('Profilbild-Upload aus der Browser-Mediathek über die echte Express-Route');

  assert.deepEqual(await neu.evaluate(async () => {
    const blob = URL.createObjectURL(new Blob(['blob-ok']));
    try {
      return await Promise.all([fetch(blob).then((r) => r.text()), fetch('data:text/plain,data-ok').then((r) => r.text())]);
    } finally { URL.revokeObjectURL(blob); }
  }), ['blob-ok', 'data-ok']);
  ok('CSP gestattet Lesen von Blob- und Data-Quellen');

  const vorherSitzung = await neu.evaluate(() => localStorage.getItem('all-media-sitzung'));
  const hash = new URLSearchParams({ type: 'recovery', access_token: sitzung(B).access_token, refresh_token: sitzung(B).refresh_token });
  await neu.goto(website + '/#' + hash);
  await neu.getByText('Lege dein neues Passwort fest.').waitFor();
  assert.equal(new URL(neu.url()).pathname, '/reset-password');
  assert.equal(new URL(neu.url()).hash, '');
  assert.equal(await neu.evaluate(() => localStorage.getItem('all-media-sitzung')), vorherSitzung);
  assert.deepEqual(cspFehler, []);
  ok('Recovery von der Startseite getrennt, Tokens aus der URL, Browser-Login erhalten');
  console.log(`${bestanden}/9 Prüfgruppen bestanden`);
})().catch((e) => {
  console.error(e);
  console.error('Letzte Fixture-Routen:', requests.slice(-16).map(({ p, method }) => method + ' ' + p).join(', '));
  process.exitCode = 1;
}).finally(async () => {
  await browser?.close();
  deno?.kill();
  origin?.closeAllConnections();
  api?.closeAllConnections();
  origin?.close();
  api?.close();
});
