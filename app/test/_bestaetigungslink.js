/** NUR MANAGER, LIVE: AM_BESTAETIGUNG_LIVE=1 node test/_bestaetigungslink.js
 *
 * Website nach dem Klick auf einen E-Mail-Link (Bestätigung, Anmeldelink):
 * Supabase leitet auf https://all-media.app/#access_token=…&refresh_token=…
 * um. Bis 16.12.2026 fragte app.js /api/bootstrap, bevor anmeldung.js den
 * Token eingelöst hatte, und zeigte den Gastbildschirm; erst Neuladen half.
 *
 * Vorher eigenen Prüfplatz belegen und die Website lokal starten
 * (Standard http://127.0.0.1:3302, sonst AM_ORIGIN). Nur das feste Prüfkonto
 * des Platzes, keine /api/reset-Aufrufe, nichts wird geschrieben.
 * generate_link 'magiclink' liefert denselben impliziten Hash-Weg wie die
 * Bestätigungsmail (ein bestätigtes Konto bekommt keinen signup-Link mehr);
 * belegt NICHT PKCE. Token bleiben im Speicher, keine Bilder oder Traces.
 */
'use strict';
if (process.env.AM_BESTAETIGUNG_LIVE !== '1') {
  console.error('ABBRUCH: Live-Lauf nur ausdrücklich mit AM_BESTAETIGUNG_LIVE=1.');
  process.exit(2);
}
require('./_ki_belegung').pruefeBelegung();
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { PLAETZE, konten } = require('./_kontenpool');
const { frage } = require('./_aufraeumen');
// Adminschlüssel steht in web/.env.local (lokal.js), die übrigen Werte in app/.env.local.
const lesen = (datei) => { try { return fs.readFileSync(datei, 'utf8'); } catch { return ''; } };
const env = lesen(path.join(__dirname, '..', '.env.local')) + '\n' + lesen(path.join(__dirname, '..', '..', 'web', '.env.local'));
const wert = (name) => (process.env[name] || (env.match(new RegExp('^' + name + '=(.*)$', 'm')) || [])[1] || '').trim();
const url = wert('EXPO_PUBLIC_SUPABASE_URL') || wert('SUPABASE_URL');
const admin = wert('SUPABASE_SERVICE_ROLE_KEY');
const origin = process.env.AM_ORIGIN || 'http://127.0.0.1:3302';
const paar = konten();
const fest = PLAETZE[paar.platz];
let browser, gesamt = 0;
function ok(bedingung, text) { assert.ok(bedingung, text); gesamt++; console.log('PASS ' + text); }

async function linkHash(typ = 'magiclink') {
  const res = await fetch(url + '/auth/v1/admin/generate_link', {
    method: 'POST', headers: { apikey: admin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: typ, email: fest.pruef, redirect_to: 'https://all-media.app' }),
    signal: AbortSignal.timeout(20000),
  });
  assert.ok(res.ok, 'generate_link fehlgeschlagen (keine Zugangsdaten ausgegeben)');
  const erzeugt = await res.json();
  ok(erzeugt.id === fest.pruefId && !!erzeugt.action_link, typ + '-Link für eigenes Prüfkonto erzeugt');
  const weiter = await fetch(erzeugt.action_link, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
  const ziel = new URL(weiter.headers.get('location') || 'https://ungueltig.invalid');
  const daten = new URLSearchParams(ziel.hash.slice(1));
  ok(ziel.origin === 'https://all-media.app' && daten.has('access_token') && daten.has('refresh_token'),
    'Supabase leitet mit Token im Hash auf die Startseite');
  return ziel.hash;
}

// Frische Seite: leerer Speicher, dann echter Seitenaufruf (nicht nur Hash-Sprung).
async function oeffnen(context, adresse, { konfigHaengt = false } = {}) {
  const page = await context.newPage();
  if (konfigHaengt) await page.route('**/api/konfiguration', () => {}); // nie beantworten
  await page.goto(origin + '/');
  await page.evaluate(() => localStorage.clear());
  await page.goto('about:blank');
  const bootstrap = [];
  page.on('request', (q) => {
    if (q.url().includes('/api/bootstrap')) bootstrap.push((q.headers().authorization || '').startsWith('Bearer '));
  });
  await page.goto(adresse);
  await page.waitForFunction(() => document.querySelector('#startAnmelden') || document.body.classList.contains('is-startet') === false && document.querySelector('#main')?.children.length,
    null, { timeout: 30000 }).catch(() => null);
  await page.waitForTimeout(3000);
  const stand = await page.evaluate(() => ({
    gast: Boolean(document.querySelector('#startAnmelden')),
    linkFehler: document.querySelector('#startLinkFehler')?.textContent || '',
    angemeldet: Boolean(window.Anmeldung?.angemeldet?.()),
    hashMitToken: /access_token|refresh_token/.test(location.hash),
    hashMitFehler: /error/.test(location.hash),
    pfad: location.pathname,
    startseiteSichtbar: Boolean(document.querySelector('#main')?.children.length),
  }));
  await page.close();
  return { ...stand, bootstrap };
}

(async () => {
  try {
    assert.ok(url && admin, 'Konfiguration unvollständig');
    ok(paar.pruef === fest.pruef && paar.pruefId === fest.pruefId, 'Nur festes Prüfkonto des eigenen Platzes');
    assert.match(fest.pruefId, /^[0-9a-f-]{36}$/);
    const grenze = await frage(`select public.ist_testkonto('${fest.pruefId}'::uuid) as erlaubt`);
    ok(grenze?.[0]?.erlaubt === true, 'Datenbank bestätigt ist_testkonto-Grenze');

    browser = await chromium.launch();
    const context = await browser.newContext({ serviceWorkers: 'block' });

    const mitLink = await oeffnen(context, origin + '/' + await linkHash());
    ok(mitLink.angemeldet, 'Nach dem Link ist eine Sitzung da');
    ok(!mitLink.gast, 'Nach dem Link kein Gastbildschirm (ohne Neuladen)');
    ok(mitLink.bootstrap.length > 0 && mitLink.bootstrap.every(Boolean), 'Jeder /api/bootstrap-Aufruf trägt den Token');
    ok(!mitLink.hashMitToken, 'Token steht danach nicht mehr in der Adresse');

    const abgelaufen = await oeffnen(context, origin + '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired');
    ok(abgelaufen.gast && !abgelaufen.angemeldet, 'Abgelaufener Link: Gastbildschirm');
    ok(/abgelaufen/.test(abgelaufen.linkFehler), 'Abgelaufener Link: Hinweis steht da');
    ok(!abgelaufen.hashMitFehler, 'Abgelaufener Link: Fehlerangabe aus der Adresse entfernt');

    // Codex R1: Passwort-Link auf der Startseite gehört nach /reset-password.
    const recovery = await oeffnen(context, origin + '/' + await linkHash('recovery'));
    ok(recovery.pfad === '/reset-password', 'Passwort-Link auf / landet auf /reset-password');
    ok(recovery.bootstrap.length === 0, 'Passwort-Link: kein Bootstrap auf der Startseite');

    // Codex R1: hängt das Laden, startet die Seite trotzdem (Zeitgrenze 12 s).
    const haengt = await oeffnen(context, origin + '/#access_token=x&refresh_token=y&type=magiclink', { konfigHaengt: true });
    ok(haengt.bootstrap.length > 0, 'Hängende Konfiguration: Seite startet trotzdem');

    const gast = await oeffnen(context, origin + '/');
    ok(gast.gast && !gast.linkFehler, 'Ohne Link: Gastbildschirm ohne Hinweis');
    ok(gast.bootstrap.length > 0 && !gast.bootstrap.some(Boolean), 'Ohne Link: Bootstrap ohne Token, kein Warten');

    console.log(`\n${gesamt}/${gesamt} bestanden`);
  } catch (fehler) {
    console.error('FAIL ' + (fehler && fehler.message ? fehler.message : fehler));
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
})();
