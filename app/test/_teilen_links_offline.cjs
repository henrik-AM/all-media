/** Offline-Abnahme: echte Express-Routen + echte Website, nur lokale Attrappen.
 * Keine .env, kein Supabase-Netz, keine echten Konten. Port 3304.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const L = require('../../gemeinsam/teilen-links');
const { chromium } = require('playwright-core');
const { attrappe, bestand } = require('./_attrappe');
const W = path.resolve(__dirname, '../..'), origin = 'http://127.0.0.1:3304';
const A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const out = path.join(W, 'pruefbelege/domain-teilen');
fs.mkdirSync(out, { recursive: true });
let dbAufrufe = [], modus = 'sichtbar';
const db = {
  auth: { getUser: async () => ({ data: { user: { id: A } } }) },
  rpc: async () => ({ data: true }),
  from(tabelle) {
    const filter = {};
    const q = { select() { return q; }, eq(k, v) { filter[k] = v; return q; },
      async maybeSingle() {
        dbAufrufe.push({ tabelle, filter });
        if (modus === 'fehler') return { data: null, error: { code: 'offline' } };
        if (modus !== 'sichtbar') return { data: null };
        return { data: tabelle === 'profiles' ? { id: A } : { id: A, user_id: B, media_type: 'image', profiles: { name: 'Offline Person' } } };
      } };
    return q;
  },
};
const id = path.join(W, 'web/server/supabase.js');
require.cache[id] = { id, filename: id, loaded: true, exports: {
  supabaseUrl: origin, supabaseKey: 'offline-attrappe', isConfigured: () => true,
  clientFuer: () => db, tokenAus: (req) => req.headers.authorization ? 'offline' : null,
} };
const app = require('../../web/server/app');
const echterFetch = global.fetch;
global.fetch = (url, opts) => {
  assert.equal(new URL(url).origin, origin, 'Nur lokale HTTP-Anfragen erlaubt');
  return echterFetch(url, opts);
};
let server, browser, n = 0;
function ok(b, text) { assert.ok(b, text); n++; console.log('PASS ' + text); }
const get = (p, auth = false) => fetch(origin + p, { redirect: 'manual', headers: auth ? { Authorization: 'Bearer offline' } : {} });
(async () => {
  server = await new Promise(resolve => { const s = app.listen(3304, '127.0.0.1', () => resolve(s)); });
  const haupt = await (await get('/')).text();
  for (const p of ['/anna', '/frei.erfunden', '/story/' + A, '/story/' + B]) {
    const r = await get(p); ok(r.status === 200 && await r.text() === haupt, p + ' bytegleich Hauptseite');
  }
  ok(dbAufrufe.length === 0, 'Öffentliche Linkrouten ohne Datenbankzugriff');
  for (const p of ['/ab', '/a..b', '/_abc', '/abc/', '/abc/def', '/story/123', '/story/' + A + 'x', '/rechtunbekannt', '/.well-known/fehlt', '/lib/fehlt.js']) {
    ok((await get(p)).status === 404, p + ' bleibt 404');
  }
  for (const [p, code, muster] of [
    ['/recht', 200, /Rechtliches/], ['/captcha', 200, /captcha|turnstile/i],
    ['/reset-password', 200, /Passwort/], ['/api/version', 200, /commit/],
    ['/lib/leaflet-1.9.4/leaflet.js', 200, /Leaflet/], ['/impressum', 301, null],
    ['/datenschutz', 301, null], ['/kinderschutz', 301, null], ['/konto-loeschen', 301, null],
  ]) {
    const r = await get(p); ok(r.status === code && (!muster || muster.test(await r.text())), p + ' behält Vorrang');
  }
  for (const p of ['/api/teilen/profil/anna', '/api/teilen/story/' + A]) {
    ok((await get(p)).status === 401, p + ' ohne Anmeldung gesperrt');
    modus = 'sichtbar'; const sichtbar = await (await get(p, true)).json();
    ok(Boolean(sichtbar.id || sichtbar.story?.id), p + ' authentifiziert aufgelöst');
    modus = 'unbekannt'; const unbekannt = await (await get(p, true)).text();
    modus = 'unsichtbar'; ok(await (await get(p, true)).text() === unbekannt, p + ' unbekannt/unsichtbar gleich');
    modus = 'fehler'; ok(await (await get(p, true)).text() === unbekannt, p + ' Fehler gleich');
  }
  ok(dbAufrufe.some(x => x.tabelle === 'profiles' && x.filter.handle === '@anna'), 'Exakter Handle ohne Namenssuche');
  const vorher = dbAufrufe.length;
  await get('/api/teilen/profil/a..b', true); await get('/api/teilen/story/ungueltig', true);
  ok(dbAufrufe.length === vorher, 'Ungültige API-Ziele vor Datenbank abgewiesen');
  browser = await chromium.launch({ args: ['--disable-background-networking'] });
  const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  // Playwright 1.62 abortiert mit Interception ALLE URLs mit Ende /favicon.ico
  // (coreBundle requestStarted/_isFavicon), auch echte API-Fetches. Nur im Test
  // einen bedeutungslosen Query ergänzen; HTTP der unveränderten API separat oben/unten prüfen.
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (url, opts) => original(url === '/api/teilen/profil/favicon.ico' ? url + '?offline=1' : url, opts);
  });
  const fehler = [], fremd = [];
  page.on('pageerror', e => { fehler.push(e.message); console.error('Browser:', e.message); });
  await page.route('**/*', route => {
    if (new URL(route.request().url()).origin !== origin) { fremd.push(route.request().url()); return route.abort(); }
    return route.continue();
  });
  let angemeldet = true, verfuegbar = true, autorVerfuegbar = true;
  const daten = bestand({ users: { me: { id: 'me', name: 'Offline Konto', handle: '@offline', initials: 'OK' },
    [B]: { id: B, name: 'Offline Profil', handle: '@anna', initials: 'OP' } } });
  const handles = ['app.js', 'styles.css', 'manifest.webmanifest', 'index.html', 'favicon.ico', 'story', 'api', 'rechtabc', 'anna'];
  const profilRouten = Object.fromEntries(handles.map(h => ['/api/teilen/profil/' + h, () => ({ id: verfuegbar ? B : null })]));
  const aufrufe = await attrappe(page, daten, {
    ...profilRouten,
    ['/api/profile/' + B]: () => autorVerfuegbar ? ({ id: B, userId: B, name: 'Offline Profil', handle: '@anna', initials: 'OP', bio: 'Simuliertes Profil für die Offline-Abnahme.', grid: [], followers: 0, following: 0, posts: 0 }) : ({}),
    ['/api/teilen/story/' + A]: () => ({ story: verfuegbar ? { id: A, userId: B, name: 'Offline', mediaType: 'image', caption: 'Offline Story', own: false } : null }),
  });
  // Später registrierte Route gewinnt; simuliert nur den Anmeldestatus.
  await page.route('**/api/bootstrap', route => route.fulfill({ json: angemeldet ? daten : { angemeldet: false } }));
  await page.goto(origin + '/anna');
  await page.getByText('Offline Profil', { exact: true }).first().waitFor();
  ok(new URL(page.url()).pathname === '/', 'Profilpfad öffnet öffentliches Profil und wird verbraucht');
  await page.screenshot({ animations: 'disabled', path: path.join(out, '01-profil.png'), fullPage: true });
  for (const handle of handles) {
    await page.evaluate(handle => {
      window.kopien = [];
      Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async text => window.kopien.push(text) } });
      openProfilOptionen({ id: 'offline', name: 'Kopiertest', handle });
    }, handle);
    await page.locator('[data-popt="link"]').click();
    const kopien = await page.evaluate(() => window.kopien);
    const fallback = ['app.js', 'styles.css', 'manifest.webmanifest', 'index.html', 'favicon.ico', 'story', 'api', 'rechtabc'].includes(handle);
    const erwartet = 'https://all-media.app/' + (fallback ? '?profil=' + handle : handle);
    ok(kopien.length === 1 && kopien[0] === erwartet, handle + ' tatsächlicher Kopierinhalt');
    const url = new URL(kopien[0]);
    const r = await get(url.pathname + url.search);
    ok(r.status === 200 && await r.text() === haupt, handle + ' kopierter Link HTTP-Hauptseite');
    modus = 'sichtbar';
    ok((await (await get('/api/teilen/profil/' + handle, true)).json()).id === A, handle + ' registrierungsgültig in Ziel-API');
    await page.goto(origin + url.pathname + url.search);
    await page.getByText('Offline Profil', { exact: true }).first().waitFor();
    ok(new URL(page.url()).pathname === '/' && !new URL(page.url()).search, handle + ' kopiertes Ziel im Browser geöffnet');
  }
  await page.evaluate(() => {
    window.kopien = [];
    openProfilOptionen({ id: 'offline', name: 'Ungültig', handle: 'a..b' });
  });
  await page.locator('[data-popt="link"]').click();
  await page.getByText(L.TEXTE.profilFehlt, { exact: true }).waitFor();
  ok((await page.evaluate(() => window.kopien)).length === 0, 'Ungültiger Handle kopiert nichts und meldet keinen Kopiererfolg');
  const vorherZiele = aufrufe.filter(x => x.pfad.startsWith('/api/teilen/')).length;
  angemeldet = false;
  await page.goto(origin + '/anna');
  await page.waitForFunction(() => document.body.classList.contains('ist-abgemeldet'));
  ok(new URL(page.url()).pathname === '/anna', 'Nicht angemeldet: Profilziel bleibt erhalten');
  ok(aufrufe.filter(x => x.pfad.startsWith('/api/teilen/')).length === vorherZiele, 'Keine Zielauflösung vor Anmeldung');
  await page.screenshot({ animations: 'disabled', path: path.join(out, '02-anmeldung.png'), fullPage: true });
  angemeldet = true;
  await page.evaluate(() => bootstrap());
  await page.getByText('Offline Profil', { exact: true }).first().waitFor();
  ok(new URL(page.url()).pathname === '/', 'Nach simulierter Anmeldung weiter zum Profil');
  delete daten.users[B];
  await page.goto(origin + '/story/' + A);
  await page.getByText('Offline Story', { exact: true }).waitFor();
  ok(new URL(page.url()).pathname === '/', 'Storypfad öffnet vorhandenen Storybetrachter');
  await page.screenshot({ animations: 'disabled', path: path.join(out, '03-story.png'), fullPage: true });
  ok(await page.locator('.viewer__name').innerText() === 'Offline Profil', 'Fehlender Bootstrap-Autor nachgeladen: richtiger Name im Storykopf');
  ok(await page.locator('.viewer__who').getAttribute('data-profile') === B, 'Storykopf enthält echte Autoren-ID');
  ok(await page.evaluate(id => state.users[id]?.id === id && state.users[id]?.name === 'Offline Profil', B), 'Nachgeladener Autor in state.users');
  await page.locator('.viewer__who').click();
  await page.locator('#profMore').waitFor();
  ok(await page.getByText('Offline Profil', { exact: true }).first().isVisible(), 'Storykopf öffnet das Autorenprofil');
  await page.screenshot({ animations: 'disabled', path: path.join(out, '06-story-autor-profil.png'), fullPage: true });
  autorVerfuegbar = false;
  await page.goto(origin + '/story/' + A);
  await page.getByText('Offline Story', { exact: true }).waitFor();
  ok(await page.locator('.viewer__name').innerText() === 'Offline' && await page.locator('.viewer__who').getAttribute('data-profile') === B,
    'Profilfehler: freigegebener Storyname und echte ID als Rückfall');
  autorVerfuegbar = true;
  verfuegbar = false;
  for (const [p, text] of [['/anna', 'Dieses Profil ist nicht verfügbar.'], ['/story/' + A, 'Diese Story ist nicht verfügbar.']]) {
    await page.goto(origin + p);
    await page.getByText(text, { exact: true }).waitFor();
    ok(true, 'Einheitliche Nichtverfügbarkeitsmeldung ' + p);
    await page.screenshot({ animations: 'disabled', path: path.join(out, p === '/anna' ? '04-profil-fehlt.png' : '05-story-fehlt.png'), fullPage: true });
  }
  ok(aufrufe.filter(x => x.pfad.startsWith('/api/teilen/')).every(x => x.methode === 'GET'), 'Client nutzt GET für beide Zielrouten');
  ok(fehler.length === 0, 'Keine JavaScript-Fehler');
  ok(fremd.length === 0, 'Keine externen Browseranfragen');
  console.log(n + '/' + n + ' Offline-Prüfungen bestanden.');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(async () => {
  await browser?.close(); await new Promise(resolve => server ? server.close(resolve) : resolve());
});
