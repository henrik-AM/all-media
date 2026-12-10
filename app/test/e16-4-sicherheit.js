#!/usr/bin/env node
const { pruefAnmelden, seiteAuthUmleiten } = require('./_anmelden');
/**
 * Einstellungen 16.11., Kasten 4 (E16-4) — Verhaltensbelege.
 *
 *   A  offline   Baustein gemeinsam/sicherheit.js, Quelltext-Grenzen
 *   B  Attrappe  Website ohne Supabase: Schrittschema Entsperrcode/Passwort,
 *                Live-Häkchen, Info-i, kein Spenden-PIN unter Videos
 *   C  live API  echtes HTTP gegen Supabase (Prüfplatz nötig):
 *                Vorab-Prüfung steht an der Rolle; Gerät A meldet Gerät B ab →
 *                B bekommt sofort 403 sitzung_beendet; fremdes Konto kann
 *                nichts abmelden; Zwei-Faktor an → Passwort-Anmeldung allein
 *                bekommt 403 zwei_faktor_noetig, mit Code 200; Faktor wieder weg
 *   D  live Web  Website mit echtem Konto: Geräteliste, Zwei-Faktor über die
 *                Oberfläche einrichten, neu anmelden → Tür → Code → Seite lädt,
 *                über die Oberfläche ausschalten
 *
 * Start:
 *   BASE=http://localhost:3441 node test/e16-4-sicherheit.js            (A+B)
 *   BASE=… SUPABASE_TOKEN=… node test/e16-4-sicherheit.js               (A–D)
 * C/D brauchen einen belegten Prüfplatz (ki-abgleich.sh platz).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const WURZEL = path.join(__dirname, '..', '..');
const BASE = (process.env.BASE || process.env.ZIEL || 'http://localhost:3000').replace(/\/$/, '');
const BILDER = process.env.BILDER;
const S = require('../../gemeinsam/sicherheit');

let gut = 0;
let alle = 0;
const pruefe = (name, ok, info = '') => {
  alle++;
  if (ok) gut++;
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && info ? `  — ${info}` : ''}`);
};
const lies = (p) => fs.readFileSync(path.join(WURZEL, p), 'utf8');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------- TOTP (RFC 6238)
function base32(geheim) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const z of geheim.replace(/=+$/, '').replace(/\s+/g, '').toUpperCase()) {
    const v = A.indexOf(z);
    if (v < 0) continue;
    bits += v.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
}
function totp(geheim, t = Date.now()) {
  const zaehler = Math.floor(t / 1000 / 30);
  const puffer = Buffer.alloc(8);
  puffer.writeBigUInt64BE(BigInt(zaehler));
  const h = crypto.createHmac('sha1', base32(geheim)).update(puffer).digest();
  const o = h[h.length - 1] & 0xf;
  const zahl = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(zahl % 1e6).padStart(6, '0');
}
/** Einen Code, der noch nicht benutzt wurde — notfalls auf das nächste Fenster warten. */
const benutzt = new Set();
async function frischerCode(geheim) {
  for (let i = 0; i < 40; i++) {
    const c = totp(geheim);
    const fenster = Math.floor(Date.now() / 30000);
    // Nicht in den letzten 2 s eines Fensters schicken.
    if (!benutzt.has(`${fenster}`) && Date.now() % 30000 < 28000) {
      benutzt.add(`${fenster}`);
      return c;
    }
    await warte(1000);
  }
  throw new Error('kein frischer Code');
}
const sitzungAus = (token) => JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).session_id;

// ---------------------------------------------------------------- A offline
function teilA() {
  console.log('\nA  Baustein und Quelltext');
  pruefe('Spenden-PIN: Regel und Wiederholung (Schreibweise egal)', S.neuPruefe('spendenpin', 'ABC123', 'abc 123') === null && /Mindestens 6/.test(S.neuPruefe('spendenpin', 'ab', 'ab') || ''));
  pruefe('Entsperrcode: 4 Zeichen frei, Wiederholung exakt', S.neuPruefe('entsperrcode', 'ab!9', 'ab!9') === null && S.neuPruefe('entsperrcode', 'ab!9', 'ab!8') === S.NICHT_GLEICH && /mindestens 4/.test(S.neuPruefe('entsperrcode', '12', '12') || ''));
  pruefe('Passwort: Regel aus passwort.js', /Zeichen/.test(S.neuPruefe('passwort', 'kurz', 'kurz') || ''));
  pruefe('Schritte: neu ohne Bestand, bisher→neu beim Ändern, passwort→neu beim Vergessen',
    S.schritte(false).join() === 'neu' && S.schritte(true, false).join() === 'bisher,neu' && S.schritte(true, true).join() === 'passwort,neu');
  pruefe('Kopplung: keiner / gekoppelt / eigen',
    S.kopplung({}) === 'keiner' && S.kopplung({ pinGesetzt: true }) === 'gekoppelt' && S.kopplung({ pinGesetzt: true, eigenerCode: true }) === 'eigen');
  pruefe('Geräte: App, Safari, Programm erkannt',
    S.geraetAus('Expo/58.0.7 CFNetwork/3860.600.12 Darwin/25.6.0').name === 'iPhone · App' &&
      /Safari auf Mac · Website/.test(S.geraetAus('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15').name) &&
      S.geraetAus('node').art === 'programm');
  pruefe('TOTP: 6 Ziffern, Rechnung nach RFC 6238 (Testvektor 59 s)', totp('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59000) === '287082');
  pruefe('Info-Texte für beide Schalter (Q29, Q30)', /Adressbuch/.test(S.INFO.kontakteAbgleich) && /Face ID/.test(S.INFO.bildschirmsperre));

  const app = lies('app/screens/profile/SettingsScreen.tsx');
  const web = lies('web/public/app.js');
  const videosApp = app.slice(app.indexOf("id: 'videos'"), app.indexOf("id: 'communitys'"));
  const videosWeb = web.slice(web.indexOf("id: 'videos'"), web.indexOf("id: 'communitys'"));
  pruefe('Q55: unter Videos kein Spenden-PIN (App + Website)', !/SPENDENCODE|aktion: 'spendencode'/.test(videosApp) && !/aktion: 'spendencode'/.test(videosWeb));
  pruefe('Q14: kein Dauerfeld „Bisheriger eigener Code“ mehr (App + Website)', !/Bisheriger eigener Code \(falls/.test(app) && !/Bisheriger eigener Code \(falls/.test(web));
  pruefe('Q22: kein „Noch nicht verfügbar“ bei Zwei-Faktor (App + Website)', !/Zwei-Faktor-Anmeldung', icon: '[a-z-]+', info: 'Noch nicht/.test(app) && !/Zwei-Faktor-Anmeldung', icon: 'shield', info: 'Noch nicht/.test(web));
  pruefe('Q15: Geräte nicht mehr fest im Quelltext', !/Weitere Geräte verknüpfen', neben: 'noch nicht verfügbar/.test(app));
  pruefe('Website lädt Baustein und Blätter', /gemeinsam\/sicherheit\.js/.test(lies('web/public/index.html')) && /sicherheit-web\.js/.test(lies('web/public/index.html')));
  pruefe('UMD: sicherheit in UMD_BAUSTEINE', /\['sicherheit', 'Sicherheit'\]/.test(lies('app/test/_modulquelle.js')));
}

// --------------------------------------------------------------- B Attrappe
async function teilB() {
  console.log(`\nB  Website mit Attrappe (${BASE})`);
  const { chromium } = require('playwright-core');
  const { attrappe, bestand } = require('./_attrappe');
  const browser = await chromium.launch();
  try {
    const seite = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    seite.setDefaultTimeout(10000);
    const fehler = [];
    seite.on('pageerror', (e) => fehler.push(e.message));
    const aufrufe = await attrappe(seite, bestand({}), {
      '/api/entsperrcode': { ok: true },
      '/api/entsperrcode/entfernen': { ok: true },
      '/api/bildschirmzeit': { ok: true, eigener_code: false, eigene_art: 'spenden', kinder: [], regeln: {}, nutzung: {}, woche: [], freigaben: [], tag: '2026-11-26', ziel: 'me', ich: true },
    });
    await seite.goto(BASE, { waitUntil: 'load' });
    await seite.waitForSelector('[data-area="settings"]', { timeout: 15000 });
    await seite.click('[data-area="settings"]');
    await seite.waitForTimeout(600);

    // Info-i (Q29/Q30)
    for (const name of ['Kontakte abgleichen', 'Bildschirmsperre']) {
      await seite.click(`[data-erklaerung="${name}"]`);
      await seite.waitForSelector('[data-erklaerung-text]');
      const t = await seite.$eval('[data-erklaerung-text]', (e) => e.textContent);
      pruefe(`Info-i „${name}“ öffnet die Erklärung`, t.length > 60, t.slice(0, 60));
      await seite.click('.sheet [data-sheet-close]');
      await seite.waitForTimeout(200);
    }
    const schalterNichtUmgelegt = await seite.$eval('[data-toggle="bildschirmsperre"]', (b) => b.getAttribute('aria-checked'));
    pruefe('Info-i legt den Schalter nicht um', schalterNichtUmgelegt === 'false', schalterNichtUmgelegt);
    // R1 Befund 6: Bildschirmsperre auf der Website nur Anzeige.
    await seite.click('[data-toggle="bildschirmsperre"]', { force: true });
    await seite.waitForTimeout(300);
    const nachKlick = await seite.$eval('[data-toggle="bildschirmsperre"]', (b) => b.getAttribute('aria-checked'));
    const hinweis = await seite.evaluate(() => document.querySelector('#toast')?.textContent || '');
    pruefe('Website: Bildschirmsperre-Schalter bleibt, Hinweis „in der App“', nachKlick === 'false' && /in der App/.test(hinweis), `${nachKlick} ${hinweis}`);
    const videosPin = await seite.evaluate(() => [...document.querySelectorAll('[data-abschnitt="videos"]')].some((b) => b.dataset.setting === 'Spenden-PIN'));
    pruefe('Videos: kein Spenden-PIN-Eintrag', !videosPin);

    // Entsperrcode: Übersicht → eigenen Code festlegen → Schritte
    await seite.click('[data-setting="Sicherheits-/Entsperrcode"]');
    await seite.waitForSelector('[data-geheim-status]');
    await seite.waitForTimeout(500); // Blatt fertig eingeblendet
    if (BILDER) await seite.screenshot({ path: path.join(BILDER, 'web-entsperrcode-uebersicht.png') });
    const st = await seite.$eval('[data-geheim-status]', (e) => e.textContent);
    pruefe('Entsperrcode: Übersicht zeigt den Stand', /Noch kein Code|Gekoppelt|Eigener/.test(st), st);
    await seite.click('[data-geheim-aktion="code_setzen"]');
    await seite.waitForSelector('#gNeu');
    const typen = await seite.$$eval('#gNeu, #gWdh', (els) => els.map((e) => e.type));
    pruefe('Schritt „neu“: zwei verdeckte Felder (neu + Wiederholung)', typen.join() === 'password,password', typen.join());
    const bisherFeld = await seite.$('#gBisher');
    pruefe('Kein Feld „bisheriger Code“, wenn es keinen gibt', !bisherFeld);
    await seite.fill('#gNeu', '12');
    await seite.fill('#gWdh', '12');
    const aus = await seite.$eval('#gSpeichern', (b) => b.disabled);
    const regelOk = await seite.$eval('[data-p="regel"]', (e) => e.classList.contains('is-ok'));
    pruefe('Zu kurz: Regel nicht abgehakt, Speichern gesperrt', aus && !regelOk);
    await seite.press('#gWdh', 'Enter');
    await seite.waitForTimeout(200);
    const m1 = await seite.$eval('[data-geheim-meldung]', (e) => e.textContent);
    pruefe('Enter bei zu kurz → „mindestens 4 Zeichen“ im Blatt', /mindestens 4 Zeichen/.test(m1), m1);
    await seite.fill('#gNeu', 'ab!9');
    await seite.fill('#gWdh', 'ab!8');
    const gleichOk = await seite.$eval('[data-p="gleich"]', (e) => e.classList.contains('is-ok'));
    await seite.press('#gWdh', 'Enter');
    await seite.waitForTimeout(200);
    const m2 = await seite.$eval('[data-geheim-meldung]', (e) => e.textContent);
    pruefe('Ungleich: nicht abgehakt, „stimmen nicht überein“', !gleichOk && /überein/.test(m2), m2);
    pruefe('Abgelehnte Eingaben schicken nichts', aufrufe.filter((a) => a.pfad === '/api/entsperrcode').length === 0);
    await seite.fill('#gWdh', 'ab!9');
    const beideOk = await seite.$$eval('[data-p]', (els) => els.every((e) => e.classList.contains('is-ok')));
    pruefe('Richtig: beide Punkte abgehakt', beideOk);
    if (BILDER) await seite.screenshot({ path: path.join(BILDER, 'web-entsperrcode-neu.png') });
    await seite.click('#gSpeichern');
    await seite.waitForSelector('#gFertig');
    const gesendet = aufrufe.filter((a) => a.pfad === '/api/entsperrcode');
    const body = gesendet.length ? JSON.parse(gesendet[0].body || '{}') : {};
    pruefe('Gespeichert: Code geht unverändert an /api/entsperrcode, ohne „bisher“', body.neu === 'ab!9' && !body.bisher, JSON.stringify(body));
    await seite.click('.sheet [data-sheet-close]');
    await seite.waitForTimeout(200);

    // Passwort ändern: Schritt 1 von 2
    await seite.click('[data-setting="Passwort ändern"]');
    await seite.waitForSelector('[data-geheim-schritt]');
    const schritt = await seite.$eval('[data-geheim-schritt]', (e) => e.textContent);
    const hatBisher = Boolean(await seite.$('#gBisher'));
    pruefe('Passwort: beginnt mit „Schritt 1 von 2“ und dem bisherigen Passwort', schritt === 'Schritt 1 von 2' && hatBisher, schritt);
    await seite.click('#gWeiter');
    const m3 = await seite.$eval('[data-geheim-meldung]', (e) => e.textContent);
    pruefe('Passwort: leeres Feld wird im Blatt abgelehnt', /eingeben/.test(m3), m3);
    await seite.fill('#gBisher', 'irgendwas');
    await seite.click('#gWeiter');
    await seite.waitForSelector('#gNeu');
    const s2 = await seite.$eval('[data-geheim-schritt]', (e) => e.textContent);
    pruefe('Passwort: Schritt 2 von 2 mit neu + Wiederholung', s2 === 'Schritt 2 von 2' && Boolean(await seite.$('#gWdh')), s2);
    if (BILDER) await seite.screenshot({ path: path.join(BILDER, 'web-passwort-schritt2.png') });
    await seite.click('.sheet [data-sheet-close]');
    await seite.waitForTimeout(200);

    // Zwei-Faktor und Geräte öffnen ohne Supabase: Grund statt Absturz
    for (const [name, sel] of [['Zwei-Faktor-Anmeldung', '[data-zwei-faktor]'], ['Geräteverknüpfung', '[data-geraete]']]) {
      await seite.click(`[data-setting="${name}"]`);
      await seite.waitForSelector(sel);
      await seite.waitForTimeout(500);
      const t = await seite.$eval(sel, (e) => e.textContent);
      pruefe(`${name}: ohne Anmeldung ein Grund im Blatt`, /Nicht angemeldet|Laden/.test(t), t.slice(0, 80));
      await seite.click('.sheet [data-sheet-close]');
      await seite.waitForTimeout(200);
    }
    pruefe('Keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  } finally {
    await browser.close();
  }
}

// ---------------------------------------------------------------- C live API
async function teilC() {
  console.log('\nC  Live: Vorab-Prüfung, Geräte, Zwei-Faktor über echtes HTTP');
  require('./_ki_belegung').pruefeBelegung('testbestand');
  const K = require('./_kontenpool').konten();
  const { PRUEFKONTO_PASS, TESTKONTO_PASS } = require('./_testpasswoerter');
  const { createClient } = require('@supabase/supabase-js');
  const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  const neu = () => createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const anmelden = async (mail, pass) => {
    const c = neu();
    const { data, error } = await pruefAnmelden(c, { email: mail, password: pass });
    if (error) throw new Error(`${mail}: ${error.message}`);
    return { c, token: data.session.access_token, sid: sitzungAus(data.session.access_token) };
  };
  const rest = async (s) => {
    const r = await fetch(`${URL}/rest/v1/profiles?select=id&id=eq.${K.pruefId}`, { headers: { apikey: KEY, Authorization: `Bearer ${s.token}` } });
    return { status: r.status, text: await r.text() };
  };
  const offen = [];

  if (process.env.SUPABASE_TOKEN) {
    const r = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/ijztosbjfybdgotpdixw/database/query`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.SUPABASE_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: "select (select rolconfig::text from pg_roles where rolname='authenticator') cfg, pg_get_functiondef('public.konto_freigegeben()'::regprocedure) kf" }),
    });
    const z = (await r.json())[0] || {};
    pruefe('Live: db_pre_request = vorab.anfrage_pruefen an der Rolle authenticator', /pgrst\.db_pre_request=vorab\.anfrage_pruefen/.test(z.cfg || ''), z.cfg);
    pruefe('Live: konto_freigegeben() prüft Sitzung und Zwei-Faktor', /sitzung_gueltig/.test(z.kf || ''));
  } else {
    pruefe('Live-Konfiguration geprüft (SUPABASE_TOKEN fehlt)', false);
  }

  let A, B, P, C2;
  let faktorId = null;
  let geheim = null;
  try {
    A = await anmelden(K.pruef, PRUEFKONTO_PASS);
    B = await anmelden(K.pruef, PRUEFKONTO_PASS);
    P = await anmelden(K.partner, TESTKONTO_PASS);
    offen.push(A, B, P);
    pruefe('A: REST 200 vor allem', (await rest(A)).status === 200);

    const { data: liste } = await A.c.rpc('meine_geraete');
    const a = (liste || []).find((g) => g.id === A.sid);
    const b = (liste || []).find((g) => g.id === B.sid);
    pruefe('Geräteliste: A als „aktuell“, B als weiteres Gerät', a?.aktuell === true && b && b.aktuell === false, JSON.stringify({ a: !!a, b: !!b, n: liste?.length }));
    pruefe('Geräteliste: user_agent und zuletzt vorhanden', Boolean(b?.zuletzt) && 'user_agent' in (b || {}));

    const fremd = await P.c.rpc('geraet_abmelden', { p_id: B.sid });
    pruefe('Fremdes Konto kann B nicht abmelden', fremd.data?.grund === 'nicht_gefunden', JSON.stringify(fremd.data || fremd.error));
    pruefe('… und B arbeitet weiter', (await rest(B)).status === 200);
    const selbst = await A.c.rpc('geraet_abmelden', { p_id: A.sid });
    pruefe('Dieses Gerät meldet sich nicht über die Liste ab', selbst.data?.grund === 'dieses_geraet', JSON.stringify(selbst.data));
    // R2 Befund 1: B nutzt die Server-API VOR dem Widerruf (ein Merker hätte hier zugeschlagen).
    const vorher = await fetch(`${BASE}/api/bildschirmzeit`, { headers: { Authorization: `Bearer ${B.token}` } }).catch(() => null);
    pruefe('Server-API: B vor dem Widerruf angemeldet', vorher && vorher.status === 200, String(vorher?.status));
    const ab = await A.c.rpc('geraet_abmelden', { p_id: B.sid });
    pruefe('A meldet B ab', ab.data?.ok === true, JSON.stringify(ab.data || ab.error));
    const rb = await rest(B);
    pruefe('B bekommt sofort 403 sitzung_beendet (ohne auf das Token-Ende zu warten)', rb.status === 403 && /sitzung_beendet/.test(rb.text), `${rb.status} ${rb.text.slice(0, 120)}`);
    const nachfrisch = await B.c.auth.refreshSession();
    pruefe('B kann sich auch nicht auffrischen', Boolean(nachfrisch.error), nachfrisch.error?.message || 'kein Fehler');
    // R1 Befund 2: Server-Routen (auch mit Dienstschlüssel) nehmen B nicht mehr an.
    const srv = await fetch(`${BASE}/api/bildschirmzeit`, { headers: { Authorization: `Bearer ${B.token}` } }).catch(() => null);
    const srvA = await fetch(`${BASE}/api/bildschirmzeit`, { headers: { Authorization: `Bearer ${A.token}` } }).catch(() => null);
    pruefe('Server-API: abgemeldetes B gilt als nicht angemeldet, A weiter angemeldet', srv && srv.status === 401 && srvA && srvA.status === 200, `${srv?.status} ${srvA?.status}`);
    pruefe('A arbeitet weiter', (await rest(A)).status === 200);

    // Zwei-Faktor
    const ein = await A.c.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Prüflauf ${Date.now()}`, issuer: 'All Media' });
    if (ein.error) throw new Error('enroll: ' + ein.error.message);
    faktorId = ein.data.id;
    geheim = ein.data.totp.secret;
    pruefe('Einrichtung liefert Schlüssel und otpauth-Adresse', /^[A-Z2-7]+=*$/.test(geheim) && /^otpauth:\/\/totp\//.test(ein.data.totp.uri));
    const v = await A.c.auth.mfa.challengeAndVerify({ factorId: faktorId, code: await frischerCode(geheim) });
    pruefe('Erster Code bestätigt die App', !v.error, v.error?.message);
    const A2 = { c: A.c, token: (await A.c.auth.getSession()).data.session.access_token };
    pruefe('A (jetzt aal2): REST 200', (await rest(A2)).status === 200);

    C2 = await anmelden(K.pruef, PRUEFKONTO_PASS);
    offen.push(C2);
    const rc = await rest(C2);
    pruefe('Neue Anmeldung nur mit Passwort: REST 403 zwei_faktor_noetig', rc.status === 403 && /zwei_faktor_noetig/.test(rc.text), `${rc.status} ${rc.text.slice(0, 120)}`);
    const rpcC = await C2.c.rpc('meine_geraete');
    pruefe('… auch RPCs gesperrt', Boolean(rpcC.error) && /zwei_faktor_noetig/.test(rpcC.error.message || ''), JSON.stringify(rpcC.error || rpcC.data).slice(0, 120));
    const stufe = await C2.c.auth.mfa.getAuthenticatorAssuranceLevel();
    pruefe('Stufe: aktuell aal1, nötig aal2', stufe.data?.currentLevel === 'aal1' && stufe.data?.nextLevel === 'aal2', JSON.stringify(stufe.data));
    const falsch = await C2.c.auth.mfa.challengeAndVerify({ factorId: faktorId, code: totp(geheim) === '000000' ? '111111' : '000000' });
    pruefe('Falscher Code wird abgelehnt', Boolean(falsch.error));
    const richtig = await C2.c.auth.mfa.challengeAndVerify({ factorId: faktorId, code: await frischerCode(geheim) });
    pruefe('Richtiger Code bestätigt', !richtig.error, richtig.error?.message);
    C2.token = (await C2.c.auth.getSession()).data.session.access_token;
    pruefe('Danach: REST 200', (await rest(C2)).status === 200);
    const pr = await rest(P);
    pruefe('Partnerkonto ohne Zwei-Faktor merkt nichts', pr.status === 200, String(pr.status));

    const weg = await C2.c.auth.mfa.unenroll({ factorId: faktorId });
    pruefe('Ausschalten mit aal2-Sitzung', !weg.error, weg.error?.message);
    if (!weg.error) faktorId = null;
    await C2.c.auth.refreshSession();
    const D = await anmelden(K.pruef, PRUEFKONTO_PASS);
    offen.push(D);
    pruefe('Nach dem Ausschalten reicht das Passwort wieder', (await rest(D)).status === 200);
  } finally {
    if (faktorId && (C2 || A)) {
      for (const s of [C2, A].filter(Boolean)) {
        if (!faktorId) break;
        if (geheim) await s.c.auth.mfa.challengeAndVerify({ factorId: faktorId, code: await frischerCode(geheim).catch(() => totp(geheim)) }).catch(() => null);
        const { error } = await s.c.auth.mfa.unenroll({ factorId: faktorId }).catch((e) => ({ error: e }));
        if (!error) faktorId = null;
      }
    }
    pruefe('Aufräumen: kein Faktor bleibt am Prüfkonto', faktorId === null);
    for (const s of offen) await s.c.auth.signOut({ scope: 'local' }).catch(() => null);
  }
}

// ---------------------------------------------------------------- D live Web
async function teilD() {
  console.log(`\nD  Live-Website (${BASE}) mit echtem Konto`);
  require('./_ki_belegung').pruefeBelegung('testbestand');
  const { chromium } = require('playwright-core');
  const { vorbereiten } = require('./_konto');
  const K = require('./_kontenpool').konten();
  const { PRUEFKONTO_PASS } = require('./_testpasswoerter');
  const browser = await chromium.launch();
  let geheim = null;
  try {
    const seite = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
    seite.setDefaultTimeout(20000);
    const fehler = [];
    seite.on('pageerror', (e) => fehler.push(e.message));
    if (!(await vorbereiten(seite, BASE))) throw new Error('Anmeldung fehlgeschlagen');
    await seite.click('[data-area="settings"]');
    await seite.waitForTimeout(800);

    // Ein zweites Gerät: eigene Sitzung über die API (wie ein Handy daneben).
    {
      const { createClient } = require('@supabase/supabase-js');
      const zweitesGeraet = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
      const an = await pruefAnmelden(zweitesGeraet, { email: K.pruef, password: PRUEFKONTO_PASS });
      if (an.error) throw new Error(an.error.message);
    }
    await seite.click('[data-setting="Geräteverknüpfung"]');
    await seite.waitForSelector('[data-geraet="dieses"]');
    const zeilen = await seite.$$eval('[data-geraet]', (els) => els.length);
    pruefe('Geräteliste zeigt „Dieses Gerät“ und echte weitere Anmeldungen', zeilen >= 2, String(zeilen));
    if (BILDER) await seite.screenshot({ path: path.join(BILDER, 'web-geraete.png') });
    await seite.click('.sheet [data-sheet-close]');
    await seite.waitForTimeout(200);

    await seite.click('[data-setting="Zwei-Faktor-Anmeldung"]');
    await seite.waitForSelector('[data-geheim-aktion="einrichten"]');
    await seite.click('[data-geheim-aktion="einrichten"]');
    await seite.waitForSelector('[data-zf-schluessel]');
    geheim = (await seite.$eval('[data-zf-schluessel]', (e) => e.textContent)).replace(/\s+/g, '');
    const qr = await seite.$eval('[data-zf-qr]', (e) => e.naturalWidth > 0);
    pruefe('Schritt 1: QR-Code und Schlüssel sichtbar', qr && geheim.length >= 16, `${qr} ${geheim.length}`);
    if (BILDER) await seite.screenshot({ path: path.join(BILDER, 'web-2fa-verbinden.png') });
    await seite.click('#zfWeiter');
    await seite.fill('#zfCode', '000000');
    await seite.click('#zfBestaetigen');
    await seite.waitForFunction(() => document.querySelector('[data-geheim-meldung]')?.textContent.length > 0);
    pruefe('Schritt 2: falscher Code → Meldung im Blatt', true);
    await seite.fill('#zfCode', await frischerCode(geheim));
    await seite.click('#zfBestaetigen');
    await seite.waitForSelector('#zfFertig');
    await seite.click('#zfFertig');
    await seite.waitForSelector('[data-geheim-status]');
    const an = await seite.$eval('[data-geheim-status]', (e) => e.textContent);
    pruefe('Zwei-Faktor ist an (Übersicht)', /ist an/.test(an), an);
    if (BILDER) await seite.screenshot({ path: path.join(BILDER, 'web-2fa-an.png') });
    await seite.click('.sheet [data-sheet-close]');

    // Zweiter Browser: nur Passwort → Tür → Code → Seite lädt
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    const zwei = await ctx.newPage();
    zwei.setDefaultTimeout(20000);
    await zwei.goto(BASE, { waitUntil: 'load' });
    await zwei.waitForFunction(() => Boolean(window.Anmeldung));
    await seiteAuthUmleiten(zwei);
    const an2 = await zwei.evaluate(async ({ m, p }) => window.Anmeldung.anmelden(m, p), { m: K.pruef, p: PRUEFKONTO_PASS });
    pruefe('Zweiter Browser: Passwort-Anmeldung geht durch', an2.ok, an2.fehler);
    await zwei.reload({ waitUntil: 'load' });
    await zwei.waitForSelector('#zweiFaktorTuer', { timeout: 30000 }).catch(async (e) => {
      if (BILDER) await zwei.screenshot({ path: path.join(BILDER, 'web-2fa-tuer-fehlt.png') });
      console.log('    Seite:', (await zwei.evaluate(() => document.querySelector('#main')?.textContent.replace(/\s+/g, ' ').slice(0, 200))) || '');
      throw e;
    });
    if (BILDER) await zwei.screenshot({ path: path.join(BILDER, 'web-2fa-tuer.png') });
    pruefe('Zweiter Browser: Tür „Zwei-Faktor-Anmeldung“ statt Inhalt', !(await zwei.$('[data-area="settings"].is-active, .chatlist')));
    await zwei.fill('#zfTuerCode', '123456');
    await zwei.click('#zfTuerOk');
    await zwei.waitForFunction(() => document.querySelector('#zfTuerMeldung')?.textContent.length > 0);
    pruefe('Tür: falscher Code bleibt draußen', Boolean(await zwei.$('#zweiFaktorTuer')));
    await zwei.fill('#zfTuerCode', await frischerCode(geheim));
    await zwei.click('#zfTuerOk');
    await zwei.waitForSelector('[data-area="settings"]', { timeout: 30000 });
    await zwei.waitForTimeout(1500);
    const geladen = await zwei.evaluate(async () => (await fetch('/api/bildschirmzeit')).status);
    pruefe('Tür: richtiger Code → Seite lädt, Datenbank antwortet', !(await zwei.$('#zweiFaktorTuer')) && geladen === 200, String(geladen));
    await ctx.close();

    // Ausschalten über die Oberfläche (erster Browser)
    await seite.click('[data-setting="Zwei-Faktor-Anmeldung"]');
    await seite.waitForSelector('[data-geheim-aktion="aus"]');
    await seite.click('[data-geheim-aktion="aus"]');
    await seite.fill('#zfAusCode', await frischerCode(geheim));
    await seite.click('#zfAusOk');
    await seite.waitForSelector('#zfFertig');
    await seite.click('#zfFertig');
    await seite.waitForSelector('[data-geheim-status]');
    const aus = await seite.$eval('[data-geheim-status]', (e) => e.textContent);
    pruefe('Ausgeschaltet über die Oberfläche (mit Code)', /ist aus/.test(aus), aus);
    if (!/ist aus/.test(aus)) throw new Error('nicht aus');
    geheim = null;
    // R2 Befund 7: Koppeln über die Website (entsperrcode_koppeln, Schema 146).
    await seite.evaluate(() => fetch('/api/entsperrcode', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ neu: 'kp!7' }) }));
    await seite.evaluate(() => bzLaden());
    await seite.evaluate(() => document.querySelectorAll('.sheet [data-sheet-close]').forEach((b) => b.click()));
    await seite.waitForTimeout(400);
    await seite.click('[data-setting="Sicherheits-/Entsperrcode"]');
    await seite.waitForSelector('[data-geheim-aktion="code_koppeln"]');
    await seite.click('[data-geheim-aktion="code_koppeln"]');
    await seite.fill('#gBisher', 'falsch1');
    await seite.click('#gWeiter');
    await seite.waitForFunction(() => /stimmt nicht/.test(document.querySelector('[data-geheim-meldung]')?.textContent || ''));
    pruefe('Website Koppeln: falscher Code abgewiesen', true);
    await seite.fill('#gBisher', 'kp!7');
    await seite.click('#gWeiter');
    await seite.waitForSelector('#gFertig');
    const art = await seite.evaluate(async () => (await (await fetch('/api/bildschirmzeit')).json()).eigene_art);
    pruefe('Website Koppeln: Spenden-PIN entsperrt wieder (eigene_art = spenden)', art === 'spenden', art);
    await seite.click('.sheet [data-sheet-close]');
    pruefe('Keine Seitenfehler', fehler.length === 0, fehler.join(' | '));
  } finally {
    try {
      if (geheim) {
        // Notfall: Faktor über die API entfernen.
        const { createClient } = require('@supabase/supabase-js');
        const c = createClient(process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false } });
        const an = await pruefAnmelden(c, { email: K.pruef, password: PRUEFKONTO_PASS });
        if (an.error) throw new Error(an.error.message);
        const { data } = await c.auth.mfa.listFactors();
        for (const f of data?.all || []) {
          await c.auth.mfa.challengeAndVerify({ factorId: f.id, code: await frischerCode(geheim).catch(() => totp(geheim)) }).catch(() => null);
          await c.auth.mfa.unenroll({ factorId: f.id }).catch(() => null);
        }
        const rest = await c.auth.mfa.listFactors();
        pruefe('Notfall-Aufräumen: kein Faktor bleibt', !(rest.data?.all || []).length);
        await c.auth.signOut({ scope: 'local' }).catch(() => null);
      }
    } finally {
      await browser.close();
    }
  }
}

(async () => {
  if (fs.existsSync(path.join(__dirname, '..', '.env.local'))) process.loadEnvFile(path.join(__dirname, '..', '.env.local'));
  teilA();
  if (!process.env.NUR_LIVE) await teilB();
  // Im Gesamtlauf (SUPABASE_TOKEN gesetzt) laufen C und D mit.
  if (process.env.LIVE || process.env.SUPABASE_TOKEN) {
    await teilC();
    await teilD();
  }
  console.log(`\n${gut}/${alle} bestanden`);
  process.exit(gut === alle ? 0 : 1);
})().catch((e) => {
  console.error('ABBRUCH', e);
  process.exit(2);
});
