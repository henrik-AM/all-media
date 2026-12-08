/** NUR MANAGER, LIVE: AM_TEILEN_LIVE=1 node test/_teilen_links.js
 * Vorher eigenen Prüfplatz belegen; integrierte Website auf Port 3303 starten.
 * Zwei feste Konten des Platzes, kein Reset, kein Admin-Datenclient.
 * Eine temporäre Story; Story-Sichtbarkeit des Partners im finally restauriert.
 * Keine Tokens, Passwörter, Traces oder Browserbilder auf Platte.
 * App-Simulator anschließend separat abnehmen (Welle 3 Universal Links ausgenommen).
 */
'use strict';
if (process.env.AM_TEILEN_LIVE !== '1') {
  console.error('ABBRUCH: Live-Lauf nur mit AM_TEILEN_LIVE=1.');
  process.exit(2);
}
require('./_ki_belegung').pruefeBelegung();
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');
const { chromium } = require('playwright-core');
const { konten, PLAETZE } = require('./_kontenpool');
const { pruefAnmelden, seiteAnmelden } = require('./_anmelden');
const { PRUEFKONTO_PASS, TESTKONTO_PASS } = require('./_testpasswoerter');
const L = require('../../gemeinsam/teilen-links');
const { bestandSichern, aufraeumen } = require('./_teilen_links_bestand.cjs');
const origin = 'http://127.0.0.1:3303';
const paar = konten(), fest = PLAETZE[paar.platz];
let browser, eigner, fremder, storyId, vorher, hauptfehler, n = 0;
function ok(b, text) { assert.ok(b, text); n++; console.log('PASS ' + text); }
function daten(r, text) { assert.ok(!r.error, text); return r.data; }
async function api(p, client) {
  const { data } = await client.auth.getSession();
  const r = await fetch(origin + p, { headers: { Authorization: 'Bearer ' + data.session.access_token }, signal: AbortSignal.timeout(20000) });
  assert.ok(r.ok, 'Ziel-API muss erfolgreich antworten');
  return r.json();
}
async function stufe(wert) {
  // Vor JEDEM Schreiben frisch lesen. Die erste Sicherung bleibt Restaurierungsziel.
  const gesichert = await bestandSichern(eigner, fest.partnerId);
  if (!vorher) vorher = gesichert;
  daten(await eigner.from('visibility_settings').upsert({ user_id: fest.partnerId, bereich: 'story', stufe: wert }, { onConflict: 'user_id,bereich' }), 'Story-Stufe setzen');
}
(async () => {
  try {
    ok(paar.pruef === fest.pruef && paar.partner === fest.partner, 'Nur feste Konten des belegten Platzes');
    const konfig = await (await fetch(origin + '/api/konfiguration')).json();
    const client = () => createClient(konfig.supabaseUrl, konfig.supabaseKey,
      { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    eigner = client(); fremder = client();
    const a = daten(await pruefAnmelden(eigner, { email: fest.partner, password: TESTKONTO_PASS }), 'Partner-Anmeldung');
    const b = daten(await pruefAnmelden(fremder, { email: fest.pruef, password: PRUEFKONTO_PASS }), 'Prüfkonto-Anmeldung');
    ok(a.user.id === fest.partnerId && b.user.id === fest.pruefId, 'Beide Identitäten stimmen');
    const profil = daten(await eigner.from('profiles').select('handle').eq('id', fest.partnerId).maybeSingle(), 'Eigenes Profil lesen');
    assert.ok(profil?.handle && L.profilLink(profil.handle), 'Partner braucht teilbaren Handle');
    const url = new URL(L.profilLink(profil.handle));
    const pfad = url.pathname + url.search;
    const haupt = await (await fetch(origin + '/')).text();
    ok(await (await fetch(origin + pfad)).text() === haupt && await (await fetch(origin + '/erfunden.' + randomUUID().slice(0, 8))).text() === haupt,
      'Bekanntes und unbekanntes Profil bytegleich vor Anmeldung');
    ok((await api('/api/teilen/profil/' + profil.handle.replace(/^@/, ''), fremder)).id === fest.partnerId,
      'Zweites Konto löst exakten Profilhandle auf');
    await stufe('alle');
    storyId = randomUUID();
    daten(await eigner.from('stories').insert({ id: storyId, user_id: fest.partnerId, caption: 'Prüflauf Teilen-Links', in_videos: true, in_messenger: true,
      expires_at: new Date(Date.now() + 3600000).toISOString() }), 'Temporäre Story anlegen');
    ok((await api('/api/teilen/story/' + storyId, fremder)).story?.id === storyId, 'Fremdes Konto sieht freigegebene Story');
    await stufe('niemand');
    const unsichtbar = await api('/api/teilen/story/' + storyId, fremder);
    const unbekannt = await api('/api/teilen/story/' + randomUUID(), fremder);
    ok(unsichtbar.story === null && JSON.stringify(unsichtbar) === JSON.stringify(unbekannt), 'Unsichtbare und unbekannte Story identisch');
    ok((await api('/api/teilen/story/' + storyId, eigner)).story?.id === storyId, 'Eigner sieht dieselbe Story weiterhin');
    browser = await chromium.launch();
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    await page.goto(origin + pfad);
    ok(new URL(page.url()).pathname + new URL(page.url()).search === pfad, 'Profilziel vor Anmeldung erhalten');
    const angemeldet = await seiteAnmelden(page, fest.pruef, PRUEFKONTO_PASS);
    ok(angemeldet.ok, 'Browser mit Prüfhelfer angemeldet');
    await page.evaluate(() => bootstrap());
    await page.locator('#profMore').waitFor({ state: 'visible', timeout: 20000 });
    ok(new URL(page.url()).pathname === '/', 'Profil nach Anmeldung geöffnet');
    await page.goto(origin + '/story/' + storyId);
    await page.getByText(L.TEXTE.storyFehlt, { exact: true }).waitFor({ timeout: 20000 });
    ok(true, 'Unsichtbare Story öffnet auch im Browser keinen Betrachter');
  } catch (e) {
    hauptfehler = e;
  } finally {
    const probleme = await aufraeumen({ browser, eigner, fremder, userId: fest.partnerId, storyId, vorher });
    const meldungen = [...(hauptfehler ? [hauptfehler.message] : []), ...(probleme.length ? ['Aufräumen fehlgeschlagen: ' + probleme.join(', ')] : [])];
    if (meldungen.length) throw new Error(meldungen.join('; '));
    console.log('Aufräumen geprüft: Story entfernt; Sichtbarkeit, Profil und alle Story-Schalter exakt wiederhergestellt.');
  }
  console.log(n + '/' + n + ' Live-Prüfungen bestanden. Simulator separat abnehmen.');
})().catch(e => { console.error('FEHLER: ' + e.message); process.exitCode = 1; });
