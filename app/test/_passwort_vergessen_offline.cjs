/** Offline: echte Route, HTML, CSP und ausgeliefertes Supabase-Bundle.
 * Auth-Antworten simuliert, keine Supabase-/Reset-/Simulator-Aufrufe.
 * Port 3302; Bilder enthalten ausschließlich simulierte Daten.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { createHash } = require('node:crypto');
const W = path.resolve(__dirname, '../..'), PORT = 3302, ORIGIN = `http://127.0.0.1:${PORT}`;
const out = path.join(W, 'pruefbelege/domain-passwort');
fs.mkdirSync(out, { recursive: true });
// Keine echte Serverkonfiguration, keine .env und kein Supabase-Serverclient.
const id = path.join(W, 'web/server/supabase.js');
require.cache[id] = { id, filename: id, loaded: true, exports: {
  supabaseUrl: ORIGIN, supabaseKey: 'offline-attrappe', isConfigured: () => true,
  clientFuer: () => { throw Error('OFFLINE: Datenbank verboten'); }, tokenAus: () => null,
} };
const app = require('../../web/server/app');
let browser, server, anzahl = 0;
const pruefe = (text, b) => { assert.ok(b, text); anzahl++; console.log('PASS ' + text); };
const user = { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', aud: 'authenticated', role: 'authenticated', email: 'offline@example.invalid', factors: [] };
const jwt = [Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url'),
  Buffer.from(JSON.stringify({ sub: user.id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000), amr: [{ method: 'recovery' }] })).toString('base64url'), 'offline'].join('.');
// Ausschließlich erfundene Offline-Tokens; AAL2 muss vom Recovery-Token abweichen.
const aal2Jwt = [jwt.split('.')[0], Buffer.from(JSON.stringify({
  ...JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url')), aal: 'aal2',
  amr: [{ method: 'recovery' }, { method: 'totp' }],
})).toString('base64url'), 'offline-aal2'].join('.');
const hash = '#type=recovery&access_token=' + jwt + '&refresh_token=offline-refresh';
(async () => {
  server = await new Promise((resolve) => { const s = app.listen(PORT, '127.0.0.1', () => resolve(s)); });
  global.fetch = () => { throw Error('OFFLINE: Node-fetch verboten'); };
  browser = await chromium.launch({ args: ['--disable-background-networking'] });
  const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, serviceWorkers: 'block' });
  let modus = 'ok', updates = [], logouts = 0, pkce = 0, fremd = [], fehler = [];
  const challenges = [], verifications = [], updateAuth = [];
  await ctx.route('**/*', async (route) => {
    const req = route.request(), url = new URL(req.url());
    const json = (body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.hostname === 'api.pwnedpasswords.com') {
      return route.fulfill({ body: modus === 'geleakt' ? createHash('sha1').update('OfflineTest123!').digest('hex').toUpperCase().slice(5) + ':1' : '', contentType: 'text/plain' });
    }
    if (url.origin !== ORIGIN) { fremd.push(url.origin); return route.abort(); }
    if (url.pathname === '/auth/v1/user') {
      if (modus === 'abgelaufen') return json({ message: 'invalid JWT', code: 'bad_jwt' }, 401);
      if (req.method() === 'PUT') {
        updates.push(req.postDataJSON());
        updateAuth.push(req.headers().authorization);
        if (modus === 'update-fehler') return json({ message: 'New password should be different from the old password.', code: 'same_password' }, 422);
      }
      return json({ ...user, factors: modus === 'mfa' ? [{ id: 'offline-factor', factor_type: 'totp', status: 'verified', friendly_name: 'Meine Bestätigungs-App' }] : [] });
    }
    if (url.pathname === '/auth/v1/token') {
      pkce++;
      if (modus === 'pkce-fehlt') return json({ message: 'invalid code verifier', code: 'bad_code_verifier' }, 400);
      assert.equal(req.postDataJSON().code_verifier, 'offline-verifier');
      return json({ access_token: jwt, refresh_token: 'offline-refresh', token_type: 'bearer', expires_in: 3600, user });
    }
    if (url.pathname === '/auth/v1/logout') { logouts++; return json({}); }
    if (url.pathname === '/auth/v1/factors/offline-factor/challenge') {
      assert.equal(req.method(), 'POST');
      const challenge = { id: 'offline-challenge-' + (challenges.length + 1), type: 'totp', expires_at: Math.floor(Date.now() / 1000) + 300 };
      challenges.push(challenge);
      return json(challenge);
    }
    if (url.pathname === '/auth/v1/factors/offline-factor/verify') {
      assert.equal(req.method(), 'POST');
      const body = req.postDataJSON();
      assert.equal(body.challenge_id, challenges.at(-1)?.id);
      verifications.push(body);
      if (body.code !== '654321') return json({ message: 'Invalid TOTP code', code: 'mfa_verification_failed' }, 422);
      return json({ access_token: aal2Jwt, refresh_token: 'offline-aal2-refresh', token_type: 'bearer', expires_in: 3600,
        user: { ...user, factors: [{ id: 'offline-factor', factor_type: 'totp', status: 'verified' }] } });
    }
    if (/\/factors\//.test(url.pathname)) throw Error('OFFLINE: unerwarteter MFA-Pfad');
    if (url.pathname.startsWith('/api/') && url.pathname !== '/api/konfiguration') throw Error('OFFLINE: unerwartete API');
    return route.continue();
  });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fehler.push(e.message); console.error('Browser:', e.message); });
  const navigieren = async (url) => { await page.goto('about:blank'); return page.goto(url); };
  const geladen = async (suffix = hash) => {
    await navigieren(ORIGIN + '/reset-password' + suffix);
    await page.locator('#passwort-formular').waitFor({ state: 'visible', timeout: 5000 }).catch(async (e) => { console.error(await page.locator('body').innerText()); throw e; });
  };
  const fuellen = async (p, w = p) => {
    await page.locator('#passwort').fill(p); await page.locator('#wiederholung').fill(w);
    await page.locator('#speichern').click();
  };
  const meldung = (text) => page.waitForFunction((text) => document.getElementById('meldung').textContent.includes(text), text, { timeout: 5000 }).catch(async (e) => { console.error(await page.locator('body').innerText()); throw e; });
  const response = await navigieren(ORIGIN + '/reset-password');
  await page.locator('#hilfe').waitFor({ state: 'visible' });
  pruefe('Ohne Token freundliche Fehlerseite mit Weg zu Passwort vergessen', (await page.locator('#status').innerText()).includes('ungültig') && await page.locator('#passwort-formular').isHidden());
  const csp = response.headers()['content-security-policy'];
  pruefe('Gleiche CSP mit ausschließlich eigenen Skripten, no-store', csp.includes("script-src 'self'") && !csp.includes("script-src 'self' 'unsafe-inline'") && response.headers()['cache-control'] === 'no-store');
  await page.screenshot({ path: path.join(out, '01-ohne-token.png'), fullPage: true });
  await page.evaluate(() => localStorage.setItem('all-media-sitzung', 'unveraendertes-webkonto'));
  await geladen();
  pruefe('Simulierter Recovery-Hash öffnet Formular und verschwindet aus URL', !new URL(page.url()).hash && await page.locator('#passwort-formular').isVisible());
  await page.screenshot({ path: path.join(out, '02-formular.png'), fullPage: true });
  await fuellen('Kurz1'); await meldung('mindestens 10');
  pruefe('Zu kurz: gemeinsame deutsche Passwortregel vor Auth-Aufruf', updates.length === 0);
  await page.screenshot({ path: path.join(out, '03-passwortregel.png'), fullPage: true });
  await fuellen('OfflineTest123!', 'Anders12345'); await meldung('nicht überein');
  pruefe('Wiederholung wird geprüft', updates.length === 0);
  modus = 'geleakt';
  await fuellen('OfflineTest123!'); await meldung('Datenleck');
  pruefe('Bekanntes Leckpasswort erreicht updateUser nicht', updates.length === 0);
  modus = 'update-fehler';
  await fuellen('OfflineTest123!'); await meldung('bisheriges Passwort');
  pruefe('Serverfehler auf Deutsch, Formular bleibt bedienbar', await page.locator('#passwort-formular').isVisible() && !(await page.locator('#speichern').isDisabled()));
  modus = 'ok';
  await fuellen('OfflineTest123!');
  await page.locator('#app-hinweis').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.getElementById('speichern').disabled === false);
  pruefe('Passwortänderung ohne Captcha/Nonce, lokale Abmeldung', updates.length === 2 && updates[1].password === 'OfflineTest123!' && !('nonce' in updates[1]) && !('captchaToken' in updates[1]) && logouts === 1);
  pruefe('Website-Sitzung bleibt erhalten und kein Recovery-Token wird dauerhaft gespeichert', await page.evaluate(() => localStorage.getItem('all-media-sitzung') === 'unveraendertes-webkonto' && !localStorage.getItem('all-media-password-recovery')));
  await page.screenshot({ path: path.join(out, '04-erfolg.png'), fullPage: true });
  modus = 'abgelaufen'; await navigieren(ORIGIN + '/reset-password' + hash);
  await page.locator('#hilfe').waitFor({ state: 'visible' });
  pruefe('Abgelaufener Link zeigt kein Formular', await page.locator('#passwort-formular').isHidden());
  modus = 'ok'; await navigieren(ORIGIN + '/reset-password' + hash.replace('type=recovery', 'type=signup'));
  await page.locator('#hilfe').waitFor({ state: 'visible' });
  pruefe('Signup-Hash wird abgewiesen', await page.locator('#passwort-formular').isHidden());
  await page.evaluate(() => localStorage.setItem('all-media-sitzung-code-verifier', 'offline-verifier'));
  await geladen('?code=offline-code');
  pruefe('PKCE tauscht Code mit Verifier desselben Browsers und entfernt URL-Code', pkce === 1 && !new URL(page.url()).search && await page.evaluate(() => !localStorage.getItem('all-media-sitzung-code-verifier')));
  modus = 'pkce-fehlt'; await navigieren(ORIGIN + '/reset-password?code=anderer-browser');
  await page.locator('#hilfe').waitFor({ state: 'visible' });
  pruefe('PKCE ohne passenden Verifier endet freundlich', await page.locator('#passwort-formular').isHidden());
  modus = 'mfa'; await geladen();
  pruefe('Aktiver TOTP-Faktor verlangt Bestätigungscode', await page.locator('#zwei-faktor').isVisible());
  await page.locator('#code').fill('123456');
  await fuellen('OfflineTest123!'); await meldung('Bestätigungscode');
  await page.waitForFunction(() => document.getElementById('speichern').disabled === false);
  pruefe('MFA-Challenge erfolgreich und Verify mit derselben Challenge erreicht', challenges.length === 1 && verifications.length === 1 && verifications[0].challenge_id === challenges[0].id);
  pruefe('Verify lehnt falschen MFA-Code ab und verhindert Passwortänderung', verifications[0].code === '123456' && updates.length === 2 && await page.locator('#passwort-formular').isVisible());
  await page.locator('#code').fill('654321');
  await fuellen('OfflineTest123!');
  await page.locator('#app-hinweis').waitFor({ state: 'visible' });
  await page.waitForFunction(() => document.getElementById('speichern').disabled === false);
  pruefe('Richtiger MFA-Code wird mit neuer Challenge erfolgreich verifiziert', challenges.length === 2 && verifications.length === 2 && verifications[1].code === '654321' && verifications[1].challenge_id === challenges[1].id && challenges[0].id !== challenges[1].id);
  pruefe('MFA-Erfolg ändert Passwort genau einmal und meldet Recovery ab', updates.length === 3 && updates[2].password === 'OfflineTest123!' && logouts === 2 && await page.locator('#passwort-formular').isHidden());
  pruefe('Passwort-PUT verwendet genau den von Verify gelieferten AAL2-Bearer', aal2Jwt !== jwt && updateAuth[2] === 'Bearer ' + aal2Jwt);
  pruefe('Keine unerwarteten Fremdanfragen oder Browserfehler', fremd.length === 0 && fehler.length === 0);
  console.log(`${anzahl}/${anzahl} bestanden (OFFLINE; kein Live-Nachweis).`);
})().catch((e) => { console.error(e); process.exitCode = 1; }).finally(async () => { await browser?.close(); await new Promise((r) => server ? server.close(r) : r()); });
