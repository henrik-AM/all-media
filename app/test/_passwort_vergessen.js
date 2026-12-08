/** NUR MANAGER, LIVE: AM_PASSWORT_LIVE=1 node test/_passwort_vergessen.js
 * Vorher eigenen Prüfplatz belegen, lokale Website auf Port 3302 starten.
 * Keine /api/reset-Aufrufe. Nur das feste Prüfkonto dieses Platzes.
 * generate_link liefert den impliziten Hash-Weg; belegt NICHT PKCE.
 * Browser/Token/Passwörter bleiben im Speicher; keine Traces oder Screenshots.
 * Benötigt SUPABASE_TOKEN (lesende ist_testkonto-Prüfung), Adminschlüssel und
 * Ausgangspasswort aus app/.env.local über _testpasswoerter.
 */
'use strict';
if (process.env.AM_PASSWORT_LIVE !== '1') {
  console.error('ABBRUCH: Live-Lauf nur ausdrücklich mit AM_PASSWORT_LIVE=1.');
  process.exit(2);
}
require('./_ki_belegung').pruefeBelegung();
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomBytes } = require('node:crypto');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const { PLAETZE, konten } = require('./_kontenpool');
const { PRUEFKONTO_PASS } = require('./_testpasswoerter');
const { pruefAnmelden } = require('./_anmelden');
const { frage } = require('./_aufraeumen');
const env = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const wert = (name) => (process.env[name] || (env.match(new RegExp('^' + name + '=(.*)$', 'm')) || [])[1] || '').trim();
const url = wert('EXPO_PUBLIC_SUPABASE_URL') || wert('SUPABASE_URL');
const anon = wert('EXPO_PUBLIC_SUPABASE_ANON_KEY') || wert('SUPABASE_ANON_KEY');
const admin = wert('SUPABASE_SERVICE_ROLE_KEY');
const origin = 'http://127.0.0.1:3302';
const paar = konten();
const fest = PLAETZE[paar.platz];
let browser, context, zuruecksetzen = false, gesamt = 0;
function ok(bedingung, text) { assert.ok(bedingung, text); gesamt++; console.log('PASS ' + text); }
async function adminAufruf(pfad, body, method = 'POST') {
  const res = await fetch(url + '/auth/v1/admin/' + pfad, {
    method, headers: { apikey: admin, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(20000),
  });
  assert.ok(res.ok, 'Admin-Aufruf fehlgeschlagen (keine Zugangsdaten ausgegeben)');
  return res.json();
}
async function anmelden(passwort) {
  const c = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const r = await pruefAnmelden(c, { email: fest.pruef, password: passwort });
  const passt = !r.error && r.data.user?.id === fest.pruefId;
  if (passt) await c.auth.signOut({ scope: 'local' });
  return passt;
}
(async () => {
  try {
    assert.ok(url && anon && admin && PRUEFKONTO_PASS, 'Konfiguration unvollständig');
    ok(paar.pruef === fest.pruef && paar.pruefId === fest.pruefId, 'Nur festes Prüfkonto des eigenen Platzes');
    assert.match(fest.pruefId, /^[0-9a-f-]{36}$/);
    const grenze = await frage(`select public.ist_testkonto('${fest.pruefId}'::uuid) as erlaubt`);
    ok(grenze?.[0]?.erlaubt === true, 'Datenbank bestätigt ist_testkonto-Grenze');
    const nutzer = await adminAufruf('users/' + fest.pruefId, undefined, 'GET');
    ok(nutzer.id === fest.pruefId && nutzer.email === fest.pruef, 'Admin bestätigt feste Kontoidentität');
    ok(await anmelden(PRUEFKONTO_PASS), 'Ausgangspasswort funktioniert');
    const erzeugt = await adminAufruf('generate_link', {
      type: 'recovery', email: fest.pruef, redirect_to: 'https://all-media.app/reset-password',
    });
    ok(erzeugt.id === fest.pruefId && !!erzeugt.action_link, 'Recovery-Link für eigenes Prüfkonto erzeugt');
    const link = new URL(erzeugt.action_link);
    assert.equal(link.origin, new URL(url).origin, 'Link muss zum eigenen Supabase-Projekt gehören');
    const weiter = await fetch(link, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    const ziel = new URL(weiter.headers.get('location') || 'https://ungueltig.invalid');
    ok(ziel.origin === 'https://all-media.app' && ziel.pathname === '/reset-password' &&
      new URLSearchParams(ziel.hash.slice(1)).get('type') === 'recovery', 'Supabase leitet per Recovery-Hash zur richtigen Domainroute');
    browser = await chromium.launch();
    context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(origin + '/reset-password' + ziel.hash);
    await page.locator('#passwort-formular').waitFor({ state: 'visible' });
    ok(new URL(page.url()).hash === '', 'Recovery-Token aus URL entfernt');
    // MFA-Konten brauchen hier einen echten TOTP-Code; niemals MFA deaktivieren.
    assert.ok(await page.locator('#zwei-faktor').isHidden(), 'Prüfkonto hat MFA: Manager muss dessen Code manuell prüfen');
    const neu = 'Am9!' + randomBytes(24).toString('hex');
    await page.locator('#passwort').fill(neu);
    await page.locator('#wiederholung').fill(neu);
    zuruecksetzen = true; // auch bei Browser-/Netzfehler sicher wiederherstellen
    await page.locator('#speichern').click();
    await page.waitForFunction(() => document.getElementById('status').textContent === 'Dein Passwort wurde geändert.');
    ok(await page.locator('#app-hinweis').isVisible(), 'Website bestätigt Änderung und nennt App-Anmeldung');
    ok(await anmelden(neu), 'Anmeldung mit neuem Passwort funktioniert (Admin-Captcha-Umgehung)');
  } finally {
    let restauriert = !zuruecksetzen;
    try {
      if (zuruecksetzen) {
        await adminAufruf('users/' + fest.pruefId, { password: PRUEFKONTO_PASS }, 'PUT');
        restauriert = await anmelden(PRUEFKONTO_PASS);
        ok(restauriert, 'Ausgangspasswort wiederhergestellt und Anmeldung geprüft');
      }
    } finally {
      await context?.close();
      await browser?.close();
      if (!restauriert) console.error('ACHTUNG: Ausgangspasswort nicht bestätigt; Manager muss eigenes Prüfkonto wiederherstellen.');
    }
  }
  console.log(`${gesamt}/${gesamt} bestanden (LIVE, implicit; kein PKCE-Nachweis).`);
})().catch(() => {
  console.error('FAIL Recovery-Prüfung abgebrochen; keine Zugangsdaten ausgegeben.');
  process.exitCode = 1;
});
