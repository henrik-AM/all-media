// Nur Loopback :3301, keine .env und keine echten Zugangsdaten.
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const basis = 'http://127.0.0.1:3301';
process.env.SUPABASE_URL = basis;
process.env.SUPABASE_ANON_KEY = 'offline-anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'offline-admin';
const { pruefAnmelden, seiteAuthUmleiten, tokenHolen } = require('./_anmelden');
const { rs1AuthAttrappe } = require('./_rs1_auth_attrappe');
const R = require('../../gemeinsam/rechtstexte');
const wurzel = path.join(__dirname, '../..');
const rufe = [];
const ablauf = Math.floor(Date.now()/1000)+3600;
const jwt = role => 'e30.' + Buffer.from(JSON.stringify({ role, sub: '00000000-0000-0000-0000-000000000001', exp: ablauf })).toString('base64url') + '.sig';
const user = { id: '00000000-0000-0000-0000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'offline@example.invalid' };
const session = role => ({ access_token: jwt(role), refresh_token: 'offline-refresh', expires_in: 3600, token_type: 'bearer', user });
let rolle = 'authenticated', status = 200;
const server = http.createServer(async (req, res) => {
  let body = ''; for await (const chunk of req) body += chunk;
  rufe.push({ url: req.url, method: req.method, headers: req.headers, body });
  const json = (daten, code = 200) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(daten)); };
  if (req.url.startsWith('/auth/v1/token') || req.url.startsWith('/auth/v1/signup')) {
    // Attrappe verhält sich wie Captcha an: anon ohne Token schlägt fehl.
    if (req.headers.apikey !== 'offline-admin') return json({ message: 'captcha_failed' }, 400);
    return json(status === 200 ? session(rolle) : { message: 'Invalid login credentials' }, status);
  }
  if (req.url === '/auth/v1/user') return json(user);
  if (req.url === '/api/konfiguration') return json({ konfiguriert: true, supabaseUrl: basis, supabaseKey: 'offline-anon' });
  if (req.url === '/rest/v1/rpc/handle_frei') return json({ frei: true, handle: '@rechtstest' });
  if (req.url === '/rest/v1/rpc/nummer_frei') return json({ frei: true });
  if (req.url === '/rest/v1/profiles?select=id') return json([]);
  const scripts = { '/sdk.js': 'web/public/lib/supabase-2.47.10.js', '/anmeldung.js': 'web/public/anmeldung.js',
    '/telefon.js': 'gemeinsam/telefon.js', '/alter.js': 'gemeinsam/alter.js', '/rechtstexte.js': 'gemeinsam/rechtstexte.js' };
  if (scripts[req.url]) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(fs.readFileSync(path.join(wurzel, scripts[req.url]))); }
  if (req.url === '/') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<script src="/sdk.js"></script><script src="/telefon.js"></script><script src="/alter.js"></script><script src="/rechtstexte.js"></script><script src="/anmeldung.js"></script>'); }
  json({ message: 'offline: unerwarteter Pfad' }, 404);
});
let browser, anzahl = 0;
async function pruefe(name, fn) { await fn(); anzahl++; console.log('PASS  ' + name); }
(async () => {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(3301, '127.0.0.1', resolve); });
  try {
    await pruefe('Node: Captcha an lehnt anon ab, tokenHolen sendet nur Admin-apikey', async () => {
      const ohne = await fetch(basis + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: 'offline-anon' }, body: '{}' });
      assert.equal(ohne.status, 400);
      await tokenHolen('offline@example.invalid', 'offline-pass');
      assert.equal(rufe.at(-1).headers.apikey, 'offline-admin');
      assert.equal(rufe.at(-1).headers.authorization, undefined);
    });
    await pruefe('Node: anon + setSession, danach PostgREST mit authenticated JWT', async () => {
      const c = createClient(basis, 'offline-anon', { auth: { persistSession: false, autoRefreshToken: false } });
      const r = await pruefAnmelden(c, { email: user.email, password: 'offline-pass' });
      assert.equal(r.error, null);
      await c.from('profiles').select('id');
      assert.equal(rufe.at(-1).headers.apikey, 'offline-anon');
      assert.equal(rufe.at(-1).headers.authorization, 'Bearer ' + jwt('authenticated'));
    });
    await pruefe('Sechs migrierte Rohaufrufe: Admin-Umgehung und Rollenprüfung', async () => {
      for (const datei of ['app/test/_sammlungen.js', 'app/test/_sammlungenweb.js', 'app/test/_datenbank.js', 'app/test/_bremse.js', 'app/tools/app-anmelden.js', 'app/tools/testmedien.js']) {
        const quelle = fs.readFileSync(path.join(wurzel, datei), 'utf8');
        assert.match(quelle, /const \{ tokenHolen \} = require/);
        const aufruf = quelle.match(/await tokenHolen\([^;]+\);/)[0];
        const context = { tokenHolen, KONTO: { email: user.email, passwort: 'offline-pass' }, MAIL: user.email, PASS: 'offline-pass', PASSWORT: 'offline-pass' };
        await vm.runInNewContext('(async()=>{' + aufruf + '})()', context);
        assert.equal(rufe.at(-1).headers.apikey, 'offline-admin');
        assert.equal(rufe.at(-1).headers.authorization, undefined);
        rolle = 'service_role';
        await assert.rejects(vm.runInNewContext('(async()=>{' + aufruf + '})()', context), /Rolle im Token/);
        rolle = 'authenticated';
      }
    });
    await pruefe('E16-4/E16-5: originale Node-Anmeldefunktionen übernehmen anon-Sitzungen', async () => {
      for (const datei of ['e16-4-sicherheit.js', 'e16-5-zahlung.js']) {
        const quelle = fs.readFileSync(path.join(__dirname, datei), 'utf8');
        const code = datei.startsWith('e16-4')
          ? quelle.slice(quelle.indexOf('  const anmelden = async'), quelle.indexOf('  const rest = async'))
          : quelle.slice(quelle.indexOf('async function anmelden(email'), quelle.indexOf('const SPALTEN'));
        assert.ok(code.length > 100);
        const anmelden = vm.runInNewContext(code + '; anmelden', {
          neu: () => createClient(basis, 'offline-anon', { auth: { persistSession: false, autoRefreshToken: false } }),
          createClient, URL: basis, KEY: 'offline-anon', pruefAnmelden, sitzungAus: () => 'offline-sid',
        });
        const ergebnis = await anmelden(user.email, 'offline-pass');
        const c = ergebnis.c || ergebnis.client;
        assert.equal(c.supabaseKey, 'offline-anon');
        assert.equal((await c.auth.getSession()).data.session.access_token, jwt('authenticated'));
      }
      const e16 = fs.readFileSync(path.join(__dirname, 'e16-4-sicherheit.js'), 'utf8');
      assert.equal((e16.match(/await pruefAnmelden\(/g) || []).length, 3);
      assert.match(e16, /await seiteAuthUmleiten\(zwei\);/);
      const konto = fs.readFileSync(path.join(__dirname, '_konto.js'), 'utf8');
      assert.ok(konto.indexOf('await seiteAuthUmleiten(page)') < konto.indexOf('window.Anmeldung.anmelden(mail, pass)'));
    });
    browser = await chromium.launch();
    const page = await browser.newPage();
    // Kein Ausweichen ins Internet, auch bei späteren Änderungen der Produktdatei.
    await page.route('**/*', route => new URL(route.request().url()).origin === basis ? route.fallback() : route.abort());
    await page.goto(basis);
    await page.waitForFunction(() => window.Anmeldung);
    await page.evaluate(() => Anmeldung.aufbauen());
    await seiteAuthUmleiten(page);
    await pruefe('Browser: echter Anmeldung.anmelden-Weg, Admin nur im Node-POST', async () => {
      const r = await page.evaluate(() => Anmeldung.anmelden('offline@example.invalid', 'offline-pass'));
      assert.equal(r.ok, true);
      const aufruf = rufe.findLast(r => r.url === '/auth/v1/token?grant_type=password');
      assert.equal(aufruf.headers.apikey, 'offline-admin');
      assert.equal(aufruf.headers.authorization, undefined);
      await page.evaluate(() => Anmeldung.client().from('profiles').select('id'));
      assert.equal(rufe.at(-1).headers.apikey, 'offline-anon');
      assert.equal(rufe.at(-1).headers.authorization, 'Bearer ' + jwt('authenticated'));
      assert.ok(!(await page.evaluate(() => JSON.stringify(localStorage))).includes('offline-admin'));
    });
    const konto = { benutzername: 'rechtstest', passwort: 'Offline-Pruefpasswort-2026!', email: user.email, telefon: '+49 151 2345678', geburtsdatum: '2000-01-01', zustimmung: true };
    await pruefe('Browser: echter registrieren-Weg, Metadaten bleiben erhalten', async () => {
      const r = await page.evaluate(k => Anmeldung.registrieren(k), konto);
      assert.equal(r.ok, true);
      const auth = rufe.findLast(r => r.url === '/auth/v1/signup');
      assert.equal(auth.headers.apikey, 'offline-admin');
      assert.equal(auth.headers.authorization, undefined);
      assert.equal(JSON.parse(auth.body).data.zustimmung_nutzungsbedingungen, String(R.fassung('nutzungsbedingungen').version));
    });
    await pruefe('Browser: falsches Passwort bleibt Fehler, kein grüner Ersatz', async () => {
      status = 400;
      const r = await page.evaluate(() => Anmeldung.anmelden('offline@example.invalid', 'falsch'));
      assert.equal(r.ok, false); status = 200;
    });
    await pruefe('Browser: service_role wird vor Sitzungsübernahme abgelehnt', async () => {
      rolle = 'service_role';
      const r = await page.evaluate(() => Anmeldung.anmelden('offline@example.invalid', 'offline-pass'));
      assert.equal(r.ok, false); rolle = 'authenticated';
    });
    await pruefe('RS1: ohne Zustimmung 0, mit Zustimmung 1 lokaler signUp, 0 Server-Auth', async () => {
      const authVorher = rufe.filter(r => r.url.startsWith('/auth/v1/')).length;
      const aufrufe = await rs1AuthAttrappe(page);
      const ohne = await page.evaluate(k => Anmeldung.registrieren({ ...k, zustimmung: false }), konto);
      assert.equal(ohne.fehler, R.ZUSTIMMUNG_FEHLT); assert.equal(aufrufe.length, 0);
      const mit = await page.evaluate(k => Anmeldung.registrieren(k), konto);
      assert.equal(mit.ok, false); assert.equal(mit.fehler, 'RS1_AUTH_ATTRAPPE'); assert.equal(aufrufe.length, 1);
      const daten = aufrufe[0].data;
      assert.deepEqual(Object.fromEntries(Object.keys(R.zustimmungsDaten()).map(k => [k, daten[k]])), R.zustimmungsDaten(new Date(daten.zustimmung_am)));
      assert.equal(rufe.filter(r => r.url.startsWith('/auth/v1/')).length, authVorher);
    });
    await pruefe('Proxy-Grenzen: fremder Host, REST, Refresh, OTP, Recover und GET erhalten keinen Admin', async () => {
      let handler;
      await seiteAuthUmleiten({ route: async (_, fn) => { handler = fn; } }, { abruf: () => assert.fail('kein Node-Abruf erlaubt') });
      for (const [url, method] of [[basis+'/auth/v1/token?grant_type=refresh_token','POST'], [basis+'/auth/v1/otp','POST'], [basis+'/auth/v1/recover','POST'], [basis+'/rest/v1/profiles','POST'], ['https://example.invalid/auth/v1/signup','POST'], [basis+'/auth/v1/signup','GET']]) {
        let fallback = 0;
        await handler({ request: () => ({ url: () => url, method: () => method }), fallback: async () => { fallback++; } });
        assert.equal(fallback, 1);
      }
    });
    const adminRufe = rufe.filter(r => r.headers.apikey === 'offline-admin');
    assert.ok(adminRufe.length >= 10);
    assert.equal(adminRufe.filter(r => !/^\/auth\/v1\/(token\?grant_type=password|signup)$/.test(r.url) || r.headers.authorization).length, 0);
    console.log(`\n${anzahl}/${anzahl} bestanden; Admin-Auth-POSTs ${adminRufe.length}, Admin außerhalb Auth 0, externe Anfragen 0.`);
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(e => { console.error(e); process.exitCode = 1; });
