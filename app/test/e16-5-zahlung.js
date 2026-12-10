#!/usr/bin/env node
const { pruefAnmelden, seiteAuthUmleiten } = require('./_anmelden');
const KONTENPOOL = require('./_kontenpool').konten(); // Schema 138: Konten des Prüfplatzes
/**
 * Einstellungen 16.11., Kasten 5 (E16-5): Zahlungsmethoden und Spenden-Zugang.
 *
 * Henrik (Q13): „Am Anfang eine Seite, die schon aktuell hinterlegte
 * Zahlungsmethoden anzeigt mit ihren Hintergrundinformationen. Wenn noch
 * keine Spenden-PIN erstellt wurde, soll dieses nur als Hinweis auftauchen …
 * ‚jetzt anlegen‘, ‚später‘. Auf der Seite soll auch der Button
 * ‚Zahlungsmethode hinzufügen‘ integriert sein."
 *
 * Website im Prüfbrowser gegen einen echten Server (BASE, Vorgabe
 * http://localhost:3000) mit dem Prüfkonto des eigenen Prüfplatzes:
 *
 *   A  ohne Server: gemeinsam/zahlung.js (Ablauf, Einzelheiten, Folge beim
 *      Entfernen, Fehlertexte, nicht verfügbare Zahlungsarten)
 *   B  5.2  ohne PIN: Hinweis mit „Jetzt anlegen“/„Später“, kein PIN-Abschnitt;
 *          „Später“ hält nach erneutem Öffnen; „Jetzt anlegen“ → PIN-Formular;
 *          PIN festgelegt → Hinweis weg
 *   C  5.3  leere Liste, abgelaufene Karte, falsche Ziffern, Apple Pay hier
 *          nicht verfügbar (mit Grund), elfte Methode → verständliche Meldung,
 *          nichts gespeichert
 *   D  5.1/5.1S  Karte und PayPal hinzufügen → Karten mit Angaben; NEU LADEN →
 *          noch da; Einzelheiten zeigen Hintergrundinformationen; Name ändern
 *   E  5.1W  Standard wechseln → beim Spenden vorgewählt, die vorgemerkte
 *          Spende trägt genau diese Methode; Gegenprobe mit der anderen
 *   F  Entfernen mit Bestätigung, Folge-Text stimmt, Standard geht über
 *   G  zweites Konto sieht und ändert nichts
 *
 * Danach: eigene Methoden weg, vorige Methoden und Prüf-PIN wiederhergestellt,
 * Prüfspenden über SUPABASE_TOKEN gelöscht.
 *
 *   BASE=http://localhost:3453 BILDER=<ordner> node test/e16-5-zahlung.js
 */
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');
const { vorbereiten } = require('./_konto');
const { pruefCode } = require('./_spendencode');
const Zahlung = require('../../gemeinsam/zahlung');

const BASE = process.env.BASE || process.env.ZIEL || 'http://localhost:3000';
const BILDER = process.env.BILDER;
const UMGEBUNG = fs.existsSync(path.join(__dirname, '..', '.env.local'))
  ? fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8')
  : '';
const wert = (n) => (UMGEBUNG.match(new RegExp('^' + n + '=(.*)$', 'm')) || [])[1] || '';
const URL = process.env.SUPABASE_URL || wert('EXPO_PUBLIC_SUPABASE_URL');
const KEY = process.env.SUPABASE_ANON_KEY || wert('EXPO_PUBLIC_SUPABASE_ANON_KEY');

let gut = 0;
let schlecht = 0;
const pruefe = (name, ok, info = '') => {
  if (ok) gut++;
  else schlecht++;
  console.log(`  ${ok ? 'OK  ' : 'FEHL'}  ${name}${!ok && info ? `  — ${info}` : ''}`);
};
const pruefeAsync = async (name, f) => {
  try {
    const r = await f();
    pruefe(name, r !== false, typeof r === 'string' ? r : '');
  } catch (e) {
    pruefe(name, false, e.message);
  }
};

/* --------------------------------------------------------------- A offline */
function teilA() {
  console.log('A  gemeinsam/zahlung.js');
  const jetzt = new Date('2026-11-26T12:00:00Z');
  const karte = { id: 'k', anbieter: 'karte', anzeigename: 'Visa', letzte4: '4242', ablauf_monat: 12, ablauf_jahr: 2026, standard: true, created_at: '2026-11-01T10:00:00Z' };
  const pp = { id: 'p', anbieter: 'paypal', anzeigename: 'PayPal', paypal_maskiert: 'ma***@web.de', standard: false, created_at: '2026-11-03T10:00:00Z' };
  const alt = { ...karte, id: 'a', ablauf_monat: 10, ablauf_jahr: 2026, created_at: '2026-10-01T10:00:00Z' };
  pruefe('Ablauf: dieser/nächster Monat = bald, vorbei = abgelaufen, sonst nichts',
    Zahlung.ablaufStand(karte, jetzt) === 'bald' && Zahlung.ablaufStand(alt, jetzt) === 'abgelaufen' &&
      Zahlung.ablaufStand({ ...karte, ablauf_jahr: 2028 }, jetzt) === null && Zahlung.ablaufStand(pp, jetzt) === null);
  const d = Zahlung.methodeDetails(karte, jetzt).map((z) => z.label + '=' + z.wert).join('|');
  pruefe('Einzelheiten Karte: Art, Endziffern, Gültig bis, Hinzugefügt, Verwendung, was gespeichert ist',
    /Art=Kredit/.test(d) && /Karte endet auf=4242/.test(d) && /Gültig bis=12\/2026 \(läuft bald ab\)/.test(d) &&
      /Hinzugefügt am=01\.11\.2026/.test(d) && /Verwendung=Standard/.test(d) && /keine Kartennummer/.test(d), d);
  pruefe('Einzelheiten PayPal zeigen nur die gekürzte Adresse',
    Zahlung.methodeDetails(pp).some((z) => z.label === 'PayPal-Konto' && z.wert === 'ma***@web.de'));
  pruefe('Entfernen des Standards nennt den Nachfolger (jüngste übrige, wie der Auslöser)',
    Zahlung.entfernenFolge(karte, [alt, karte, pp]) === '„Visa“ ist dein Standard. Danach wird „PayPal“ Standard.',
    Zahlung.entfernenFolge(karte, [alt, karte, pp]));
  pruefe('Entfernen der letzten Methode sagt, dass dann keine mehr da ist', /keine Zahlungsmethode mehr/.test(Zahlung.entfernenFolge(pp, [pp])));
  pruefe('Entfernen einer Nicht-Standard-Methode: Standard bleibt', /Standard bleibt/.test(Zahlung.entfernenFolge(pp, [karte, pp])));
  const ff = Zahlung.anbieterAuswahl({ os: 'web', browser: 'andere' });
  pruefe('Firefox: alle vier Arten gelistet, Apple/Google Pay gesperrt mit Grund',
    ff.length === 4 && ff.filter((a) => !a.verfuegbar).every((a) => a.grund) && ff.filter((a) => !a.verfuegbar).length === 2);
  pruefe('iOS: Apple Pay frei, Google Pay gesperrt',
    JSON.stringify(Zahlung.anbieterAuswahl({ os: 'ios' }).map((a) => a.verfuegbar)) === '[true,true,false,true]');
  pruefe('Fehlertexte: Grenze, Netz, CHECK, Rechte, sonst — jeweils „nichts gespeichert“ bzw. Handlung',
    /zehn/.test(Zahlung.speicherFehlerText({ message: 'Höchstens zehn Zahlungsmethoden' })) &&
      /Keine Antwort/.test(Zahlung.speicherFehlerText({ message: 'TypeError: Failed to fetch' })) &&
      /nichts/.test(Zahlung.speicherFehlerText({ code: '23514', message: 'x' })) &&
      /darf/.test(Zahlung.speicherFehlerText({ code: '42501', message: 'x' })) &&
      /nichts/.test(Zahlung.speicherFehlerText(null)));
  pruefe('Ladefehler: Zeitüberschreitung → „Server antwortet gerade nicht“, nie der rohe Text',
    /antwortet gerade nicht/.test(Zahlung.ladeFehlerText({ message: 'upstream request timeout' })) &&
      !/upstream/.test(Zahlung.ladeFehlerText({ message: 'upstream request timeout' })) &&
      /erneut versuchen/.test(Zahlung.ladeFehlerText({ message: 'irgendwas' })));
  pruefe('Ablaufdatum: „12/30“, „12-30“, „12.30“, „1230“, „12 / 30“ gelten; „13/30“ nicht',
    ['12/30', '12-30', '12.30', '1230', '12 / 30'].every((x) => JSON.stringify(Zahlung.ablaufLesen(x)) === '{"monat":12,"jahr":2030}') && Zahlung.ablaufLesen('13/30') === null);
  pruefe('Abgelaufene Karte: Verwendung „nicht nutzbar“', Zahlung.methodeDetails(alt, jetzt).some((z) => z.label === 'Verwendung' && /nicht nutzbar/.test(z.wert)));
  pruefe('Nachfolger beim Entfernen: jüngste nutzbare, nicht die jüngste abgelaufene (R3)',
    Zahlung.nachfolger(karte, [karte, pp, { ...alt, created_at: '2026-11-20T00:00:00Z' }], jetzt)?.id === 'p' &&
      Zahlung.vorherUmstellen(karte, [karte, pp, { ...alt, created_at: '2026-11-20T00:00:00Z' }]) === 'p' &&
      Zahlung.vorherUmstellen(karte, [karte, pp]) === null);
  pruefe('Zeitüberschreitung behauptet nicht „nichts gespeichert“ (R3)', !/Nichts wurde gespeichert/.test(Zahlung.speicherFehlerText({ message: 'timeout' })));
  pruefe('Nur abgelaufene Karte: nichts vorgewählt', Zahlung.vorwahl([{ ...alt, standard: true }], jetzt) === null);
  pruefe('Vorwahl beim Spenden überspringt eine abgelaufene Standardkarte',
    Zahlung.vorwahl([{ ...alt, standard: true }, pp], jetzt) === 'p' && Zahlung.vorwahl([karte, pp], jetzt) === 'k' && !Zahlung.nutzbar(alt, jetzt));
  const t = Date.UTC(2026, 10, 26);
  pruefe('PIN-Hinweis: ohne PIN ja, mit PIN nie, nach „Später“ 7 Tage nicht',
    Zahlung.pinHinweisZeigen({ gesetzt: false }, null, new Date(t)) &&
      !Zahlung.pinHinweisZeigen({ gesetzt: true }, null, new Date(t)) &&
      !Zahlung.pinHinweisZeigen({ gesetzt: false }, String(Zahlung.pinSpaeterBis(new Date(t))), new Date(t + 6 * 864e5)) &&
      Zahlung.pinHinweisZeigen({ gesetzt: false }, String(Zahlung.pinSpaeterBis(new Date(t))), new Date(t + 8 * 864e5)));
  const blatt = fs.readFileSync(path.join(__dirname, '..', 'components', 'SpendenwegSheet.tsx'), 'utf8');
  const web = fs.readFileSync(path.join(__dirname, '..', '..', 'web', 'public', 'app.js'), 'utf8');
  pruefe('App und Website benutzen dieselben Bausteine der Seite',
    ['pinHinweisZeigen', 'methodeDetails', 'entfernenFolge', 'anbieterAuswahl', 'speicherFehlerText', 'ANBINDUNG_TEXT', 'ablaufStand'].every(
      (f) => blatt.includes('Zahlung.' + f) && web.includes('Zahlung.' + f)
    ));
}

/* ---------------------------------------------------------- Konto direkt */
async function anmelden(email, passwort) {
  const client = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await pruefAnmelden(client, { email, password: passwort });
  if (error) throw new Error(`${email}: ${error.message}`);
  return { client, id: data.user.id };
}
const SPALTEN = 'id, anbieter, anzeigename, letzte4, ablauf_monat, ablauf_jahr, paypal_maskiert, standard, created_at';

async function sqlFrage(sql) {
  const token = process.env.SUPABASE_TOKEN;
  const projekt = (URL.match(/https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1] || process.env.SUPABASE_PROJEKT;
  if (!token || !projekt) return null;
  const r = await fetch(`${process.env.SUPABASE_API_BASIS || 'https://api.supabase.com'}/v1/projects/${projekt}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
    signal: AbortSignal.timeout(30000),
  });
  if (!r.ok) throw new Error(`Management-API: HTTP ${r.status}`);
  return r.json();
}

/* ------------------------------------------------------------- B–G Website */
async function teilWebsite() {
  const { chromium } = require('playwright-core');
  const ich = await anmelden(KONTENPOOL.pruef, PRUEFKONTO_PASS);
  const du = await anmelden(KONTENPOOL.partner, TESTKONTO_PASS);
  const db = ich.client;
  const code = pruefCode(ich.id);
  const start = new Date().toISOString();

  // Vorher merken, dann leeren: der Lauf braucht die leere Liste und „keine PIN“.
  const vorher = (await db.from('zahlungsmethoden').select(SPALTEN).order('created_at')).data || [];
  const stVorher = (await db.rpc('spendencode_status')).data || {};
  for (const m of vorher) await db.from('zahlungsmethoden').delete().eq('id', m.id);
  if (stVorher.gesetzt) {
    const weg = await db.rpc('spendencode_entfernen', { p_bisher: code });
    if (!weg.data?.ok) throw new Error('Prüf-PIN ließ sich nicht entfernen: ' + JSON.stringify(weg.data || weg.error));
  }
  const liste = async () => (await db.from('zahlungsmethoden').select(SPALTEN).order('created_at')).data || [];

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  page.setDefaultTimeout(12000);
  const jsFehler = [];
  page.on('pageerror', (e) => jsFehler.push(e.message));
  const bild = async (name) => {
    if (!BILDER) return;
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(BILDER, `e16-5-web-${name}.png`) });
  };

  try {
    if (!(await vorbereiten(page, BASE))) throw new Error('Anmeldung im Browser fehlgeschlagen');
    await page.waitForSelector('body:not(.is-startet):not(.ist-abgemeldet) [data-area]', { timeout: 20000 });
    const angemeldet = await page.evaluate(() => window.Anmeldung?.nutzer?.()?.email);
    pruefe(`Browser ist ${KONTENPOOL.pruef} (Platz ${KONTENPOOL.platz})`, angemeldet === KONTENPOOL.pruef, String(angemeldet));
    await page.evaluate((k) => localStorage.removeItem(k), Zahlung.PIN_SPAETER_SCHLUESSEL + ich.id);

    const blatt = '#swInhalt';
    const seiteOeffnen = async () => {
      await page.evaluate(() => {
        document.querySelectorAll('.sheet-backdrop, .sheet').forEach((e) => e.remove());
        zuDenEinstellungen('allgemein'); // eslint-disable-line no-undef
      });
      await page.click('[data-setting="Zahlungsmethoden"]');
      await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    };
    const ansicht = () => page.$eval(blatt, (e) => e.dataset.ansicht);
    const fehlerText = () => page.$eval('#swFehler', (e) => (e.hidden ? '' : e.textContent.trim()));

    console.log('\nC0 5.3 Laden scheitert');
    await page.route('**/rest/v1/zahlungsmethoden*', (r) => r.abort('timedout'));
    await page.evaluate(() => {
      zuDenEinstellungen('allgemein'); // eslint-disable-line no-undef
    });
    await page.click('[data-setting="Zahlungsmethoden"]');
    await page.waitForSelector(`${blatt}[data-ansicht="ladefehler"]`);
    await bild('0-ladefehler');
    await pruefeAsync('Ladefehler: verständliche Meldung und „Erneut versuchen“, kein Dauer-„Lädt …“', async () => {
      const t = await fehlerText();
      return (/nicht geladen|antwortet gerade nicht/.test(t) && !!(await page.$('#swErneut')) && !/Lädt/.test(await page.$eval(blatt, (e) => e.textContent))) || t;
    });
    await page.unroute('**/rest/v1/zahlungsmethoden*');
    await page.click('#swErneut');
    await pruefeAsync('„Erneut versuchen“ lädt die Seite', async () => {
      await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
      return (await fehlerText()) === '';
    });

    console.log('\nB  5.2 Spenden-PIN nur als Hinweis');
    await seiteOeffnen();
    await bild('1-leer-mit-hinweis');
    await pruefeAsync('Seite öffnet mit Hinweis „Noch keine Spenden-PIN“, „Jetzt anlegen“ und „Später“', async () => {
      const h = await page.$eval('[data-testid="pin-hinweis"]', (e) => e.textContent);
      return (/Noch keine Spenden-PIN/.test(h) && /Jetzt anlegen/.test(h) && /Später/.test(h)) || h;
    });
    await pruefeAsync('Kein fest eingebauter PIN-Abschnitt (kein „Spenden-PIN ändern/festlegen“-Knopf)', async () =>
      (await page.$('#swCodeBearbeiten')) === null);
    await pruefeAsync('Reihenfolge: Hinweis, dann „Hinterlegt“, dann „Zahlungsmethode hinzufügen“', async () =>
      page.evaluate(() => {
        const h = document.querySelector('[data-testid="pin-hinweis"]');
        const g = [...document.querySelectorAll('#swInhalt .zm-gruppe')].find((e) => /Hinterlegt/i.test(e.textContent));
        const k = document.querySelector('#swMethodeNeu');
        const vor = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        return !!(h && g && k && vor(h, g) && vor(g, k) && /Zahlungsmethode hinzufügen/.test(k.textContent));
      }));
    await page.click('#swPinSpaeter');
    await pruefeAsync('„Später“ blendet den Hinweis aus', async () => (await page.$('[data-testid="pin-hinweis"]')) === null);
    await seiteOeffnen();
    await pruefeAsync('Nach erneutem Öffnen bleibt er weg', async () => (await page.$('[data-testid="pin-hinweis"]')) === null);
    await page.evaluate((k) => localStorage.removeItem(k), Zahlung.PIN_SPAETER_SCHLUESSEL + ich.id);
    await seiteOeffnen();
    await page.click('#swPinJetzt');
    await pruefeAsync('„Jetzt anlegen“ öffnet das PIN-Formular mit Wiederholung', async () =>
      (await ansicht()) === 'code' && !!(await page.$('#swNeu')) && !!(await page.$('#swNeu2')));
    await page.click('#swZurueck');
    await pruefeAsync('Zurück führt auf die Zahlungsmethoden-Seite', async () => (await ansicht()) === 'methoden');

    console.log('\nC  5.3 leere Liste und fehlgeschlagene Hinterlegung');
    await pruefeAsync('Leere Liste erklärt, wozu eine Methode da ist', async () =>
      /Noch keine Zahlungsmethode/.test(await page.$eval('[data-testid="zahlungsmethoden-leer"]', (e) => e.textContent)));
    await pruefeAsync('Hinweis „kein Zahlungsdienst angeschlossen“ steht auf der Seite', async () =>
      (await page.$eval(blatt, (e) => e.textContent)).includes(Zahlung.ANBINDUNG_TEXT));
    await page.click('#swMethodeNeu');
    await page.waitForSelector(`${blatt}[data-ansicht="methode"]`);
    await bild('2-hinzufuegen');
    await pruefeAsync('Alle vier Zahlungsarten stehen da; Apple Pay im Chrome gesperrt mit Grund', async () => {
      const arten = await page.$$eval('[data-anbieter]', (e) => e.map((b) => ({ id: b.dataset.anbieter, aus: b.disabled, text: b.textContent.replace(/\s+/g, ' ').trim() })));
      const apple = arten.find((a) => a.id === 'apple_pay');
      return (arten.length === 4 && apple?.aus && /Safari/.test(apple.text) && arten.filter((a) => a.aus).length === 1) || JSON.stringify(arten);
    });
    await page.click('[data-anbieter="apple_pay"]', { force: true }).catch(() => {});
    await pruefeAsync('Klick auf die gesperrte Art wählt nichts', async () =>
      (await page.$eval('[data-anbieter="apple_pay"]', (e) => e.getAttribute('aria-pressed'))) !== 'true');
    await page.click('[data-anbieter="karte"]');
    await page.fill('#swLetzte4', '4242');
    await page.fill('#swAblauf', '01/24');
    await page.click('#swMethodeSpeichern');
    await pruefeAsync('Abgelaufene Karte: „Diese Karte ist abgelaufen“, nichts gespeichert', async () =>
      ((await fehlerText()) === 'Diese Karte ist abgelaufen' && (await liste()).length === 0) || await fehlerText());
    await page.fill('#swLetzte4', '42');
    await page.fill('#swAblauf', '12/30');
    await page.click('#swMethodeSpeichern');
    await pruefeAsync('Zu wenige Ziffern: klare Meldung, nichts gespeichert', async () =>
      (/letzten vier Ziffern/.test(await fehlerText()) && (await liste()).length === 0) || await fehlerText());

    console.log('\nD  5.1 Hinzufügen, Karten mit Angaben, gespeichert');
    await page.fill('#swLetzte4', '4242');
    await page.fill('#swAblauf', '12/30');
    await page.fill('#swName', 'E16 Visa');
    await page.click('#swMethodeSpeichern');
    await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    await page.click('#swMethodeNeu');
    await page.click('[data-anbieter="paypal"]');
    await page.fill('#swMail', 'e16.test@example.org');
    await page.fill('#swName', 'E16 PayPal');
    await page.click('#swMethodeSpeichern');
    await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    let l = await liste();
    const karte = l.find((m) => m.anzeigename === 'E16 Visa');
    const pp = l.find((m) => m.anzeigename === 'E16 PayPal');
    pruefe('Datenbank: zwei Methoden, Karte Standard (erste), PayPal maskiert', l.length === 2 && karte?.standard && !pp?.standard && pp?.paypal_maskiert === 'e1***@example.org', JSON.stringify(l));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('body:not(.is-startet):not(.ist-abgemeldet) [data-area]', { timeout: 20000 });
    await seiteOeffnen();
    await bild('3-karten');
    await pruefeAsync('Nach Neuladen: beide Karten, Standard-Marke an der Karte, Kurzzeilen mit Angaben', async () => {
      const k = await page.$$eval('[data-methode-detail]', (e) => e.map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
      return (k.length === 2 && /E16 Visa Standard Karte •••• 4242 · gültig bis 12\/30/.test(k[0]) && /E16 PayPal PayPal · e1\*\*\*@example\.org/.test(k[1])) || JSON.stringify(k);
    });
    await page.click(`[data-methode-detail="${pp.id}"]`);
    await page.waitForSelector(`${blatt}[data-ansicht="detail"]`);
    await bild('4-einzelheiten');
    await pruefeAsync('Einzelheiten: Art, Name, PayPal-Konto, Hinzugefügt am, Verwendung', async () => {
      const t = await page.$eval('.zm-angaben', (e) => e.textContent.replace(/\s+/g, ' '));
      return (/Art PayPal/.test(t) && /Name E16 PayPal/.test(t) && /PayPal-Konto e1\*\*\*@example\.org/.test(t) && /Hinzugefügt am \d\d\.\d\d\.\d{4}/.test(t) && /Wählbar beim Spenden/.test(t)) || t;
    });
    await page.fill('#swUmbenennen', 'E16 PayPal privat');
    await page.click('#swNamenSpeichern');
    await page.waitForFunction(() => !document.querySelector('#swErfolg').hidden);
    pruefe('Name ändern schreibt anzeigename', (await liste()).find((m) => m.id === pp.id)?.anzeigename === 'E16 PayPal privat');

    console.log('\nE  5.1W Standard wirkt beim Spenden');
    await page.click('#swStandard');
    await page.waitForFunction(() => /Standard/.test(document.querySelector('#swErfolg')?.textContent || ''));
    l = await liste();
    pruefe('Datenbank: PayPal ist jetzt Standard, Karte nicht', l.find((m) => m.id === pp.id)?.standard && !l.find((m) => m.id === karte.id)?.standard);
    // PIN über den Hinweis festlegen — danach ist der Hinweis weg (5.2 wirksam).
    await page.evaluate((k) => localStorage.removeItem(k), Zahlung.PIN_SPAETER_SCHLUESSEL + ich.id);
    await seiteOeffnen();
    await page.click('#swPinJetzt');
    await page.fill('#swNeu', code);
    await page.fill('#swNeu2', code);
    // Runde 2: das Nachladen nach dem Setzen scheitert — PIN gilt trotzdem, Meldung steht da.
    await page.route('**/rest/v1/zahlungsmethoden?select=*', (r) => (r.request().method() === 'GET' ? r.abort('timedout') : r.continue()));
    await page.click('#swCodeOk');
    await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    await page.unroute('**/rest/v1/zahlungsmethoden?select=*');
    await pruefeAsync('PIN festgelegt (Nachladen gescheitert) → Seite, Hinweis weg, „nicht neu geladen“, Datenbank „gesetzt“', async () =>
      ((await page.$('[data-testid="pin-hinweis"]')) === null && /nicht neu geladen/.test(await fehlerText()) && (await db.rpc('spendencode_status')).data?.gesetzt === true) || await fehlerText());
    await bild('5-mit-pin');

    const spende = async (erwartet) => {
      await page.evaluate(({ id, name }) => {
        document.querySelectorAll('.sheet-backdrop, .sheet').forEach((e) => e.remove());
        window.__spende = spendenweg({ empfaengerId: id, name, cent: 150 }); // eslint-disable-line no-undef
      }, { id: du.id, name: KONTENPOOL.partnerName });
      await page.waitForSelector(`${blatt}[data-ansicht="bestaetigen"]`);
      const vorgewaehlt = await page.$eval('[data-methode][aria-pressed="true"]', (b) => b.dataset.methode);
      await page.fill('#swCode', code);
      await page.click('#swSpenden');
      const ok = await page.evaluate(() => window.__spende);
      const r = await sqlFrage(`select zahlungsmethode_id from donations where sender_id = '${ich.id}' and created_at >= '${start}' order by created_at desc limit 1`);
      return { vorgewaehlt, ok, gebucht: r ? r[0]?.zahlungsmethode_id : undefined, erwartet };
    };
    let s = await spende(pp.id);
    pruefe('Spende: neuer Standard (PayPal) ist vorgewählt und die Spende geht durch', s.vorgewaehlt === pp.id && s.ok === true, JSON.stringify(s));
    if (s.gebucht !== undefined) pruefe('Vorgemerkte Spende trägt die PayPal-Methode', s.gebucht === pp.id, JSON.stringify(s));
    else console.log('       (ohne SUPABASE_TOKEN: Methode der Spende nicht nachgelesen)');
    // Gegenprobe: Standard zurück auf die Karte.
    await seiteOeffnen();
    await page.click(`[data-methode-detail="${karte.id}"]`);
    await page.click('#swStandard');
    await page.waitForFunction(() => /Standard/.test(document.querySelector('#swErfolg')?.textContent || ''));
    s = await spende(karte.id);
    pruefe('Gegenprobe: Standard Karte → Karte vorgewählt, Spende geht durch', s.vorgewaehlt === karte.id && s.ok === true, JSON.stringify(s));
    if (s.gebucht !== undefined) pruefe('Gegenprobe: vorgemerkte Spende trägt die Karte', s.gebucht === karte.id, JSON.stringify(s));

    console.log('\nC2 5.3 Grenze von zehn Methoden');
    const fuell = [];
    for (let i = 0; i < 8; i++) {
      const r = await db.from('zahlungsmethoden').insert({ anbieter: 'paypal', anzeigename: `E16 Füll ${i}`, paypal_maskiert: 'pr***@all-media.app' }).select('id').single();
      if (r.data) fuell.push(r.data.id);
    }
    await seiteOeffnen();
    await page.click('#swMethodeNeu');
    await page.click('[data-anbieter="paypal"]');
    await page.fill('#swMail', 'elf@example.org');
    await page.click('#swMethodeSpeichern');
    await page.waitForFunction(() => !document.querySelector('#swFehler').hidden);
    await bild('6-grenze');
    await pruefeAsync('Elfte Methode: „schon zehn … entferne zuerst eine“, nichts gespeichert', async () =>
      (/zehn Zahlungsmethoden/.test(await fehlerText()) && (await liste()).length === 10) || await fehlerText());
    for (const id of fuell) await db.from('zahlungsmethoden').delete().eq('id', id);

    console.log('\nF  Entfernen');
    await seiteOeffnen();
    await page.click(`[data-methode-detail="${karte.id}"]`);
    await pruefeAsync('Entfernen-Text nennt den Nachfolger', async () =>
      /„E16 Visa“ ist dein Standard\. Danach wird „E16 PayPal privat“ Standard\./.test(await page.$eval(blatt, (e) => e.textContent)));
    await page.click('#swEntfernenMethode');
    await pruefeAsync('Erster Klick fragt nur nach („Wirklich entfernen?“), nichts gelöscht', async () =>
      /Wirklich entfernen/.test(await page.$eval('#swEntfernenMethode', (e) => e.textContent)) && (await liste()).length === 2);
    await bild('7-entfernen-frage');
    await page.click('#swEntfernenMethode');
    await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    l = await liste();
    pruefe('Zweiter Klick entfernt; PayPal übernimmt Standard', l.length === 1 && l[0].id === pp.id && l[0].standard, JSON.stringify(l));
    await pruefeAsync('Seite zeigt nur noch PayPal mit Standard-Marke', async () => {
      const k = await page.$$eval('[data-methode-detail]', (e) => e.map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
      return (k.length === 1 && /E16 PayPal privat Standard/.test(k[0])) || JSON.stringify(k);
    });

    console.log('\nH  Gegenprüfung Runde 1');
    // Doppelklick auf Speichern legt genau eine Methode an.
    await page.click('#swMethodeNeu');
    await page.click('[data-anbieter="paypal"]');
    await page.fill('#swMail', 'doppel@example.org');
    await page.fill('#swName', 'E16 Doppel');
    await page.dblclick('#swMethodeSpeichern');
    await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    await page.waitForTimeout(1500);
    pruefe('Doppelklick auf „Speichern“ legt genau eine Methode an', (await liste()).filter((m) => m.anzeigename === 'E16 Doppel').length === 1, JSON.stringify((await liste()).map((m) => m.anzeigename)));
    // Abgelaufene Karte (am Formular vorbei angelegt) kann nicht Standard werden und wird nicht vorgewählt.
    const abg = await db.from('zahlungsmethoden').insert({ anbieter: 'karte', anzeigename: 'E16 Alt', letzte4: '1111', ablauf_monat: 1, ablauf_jahr: 2024 }).select('id').single();
    await seiteOeffnen();
    await page.click(`[data-methode-detail="${abg.data.id}"]`);
    await pruefeAsync('Abgelaufene Karte: kein „Als Standard verwenden“, Erklärung steht da', async () =>
      (await page.$('#swStandard')) === null && !!(await page.$('[data-testid="methode-abgelaufen"]')));
    // Runde 2: auch über die Spenden-PIN-Übersicht nicht als Standard setzbar.
    await page.evaluate(() => {
      document.querySelectorAll('.sheet-backdrop, .sheet').forEach((e) => e.remove());
      spendenweg(null, 'code'); // eslint-disable-line no-undef
    });
    await page.waitForSelector(`${blatt}[data-ansicht="uebersicht"]`);
    await page.click(`[data-methode="${abg.data.id}"]`);
    await page.waitForTimeout(800);
    pruefe('PIN-Übersicht: abgelaufene Karte wird nicht Standard', !(await liste()).find((m) => m.id === abg.data.id)?.standard);
    await seiteOeffnen();
    await page.click(`[data-methode-detail="${abg.data.id}"]`);
    await bild('8-abgelaufen');
    // Nachladen scheitert nach gelungenem Umbenennen → Meldung statt stummem Stehenbleiben.
    await page.fill('#swUmbenennen', 'E16 Alt umbenannt');
    await page.route('**/rest/v1/zahlungsmethoden?select=*', (r) => (r.request().method() === 'GET' ? r.abort('timedout') : r.continue()));
    await page.click('#swNamenSpeichern');
    await page.waitForFunction(() => !document.querySelector('#swFehler').hidden, null, { timeout: 15000 }).catch(() => {});
    await pruefeAsync('Nachladen scheitert: „Gespeichert … nicht neu geladen“ steht da', async () => (/nicht neu geladen/.test(await fehlerText())) || await fehlerText());
    await page.unroute('**/rest/v1/zahlungsmethoden?select=*');
    pruefe('… und der Name ist trotzdem gespeichert', (await liste()).some((m) => m.anzeigename === 'E16 Alt umbenannt'));
    for (const m of await liste()) if (m.id !== pp.id) await db.from('zahlungsmethoden').delete().eq('id', m.id);

    console.log('\nR3 Nachfolger beim Entfernen des Standards');
    // Gültige Karte (älter), dann abgelaufene (jüngste). PayPal ist Standard.
    const gut1 = await db.from('zahlungsmethoden').insert({ anbieter: 'karte', anzeigename: 'E16 Gut', letzte4: '2222', ablauf_monat: 12, ablauf_jahr: 2030 }).select('id').single();
    await new Promise((r) => setTimeout(r, 1100));
    await db.from('zahlungsmethoden').insert({ anbieter: 'karte', anzeigename: 'E16 Abgelaufen', letzte4: '3333', ablauf_monat: 1, ablauf_jahr: 2024 });
    await seiteOeffnen();
    await page.click(`[data-methode-detail="${pp.id}"]`);
    await pruefeAsync('Entfernen-Text nennt die gültige Karte als Nachfolger, nicht die abgelaufene', async () =>
      /Danach wird „E16 Gut“ Standard/.test(await page.$eval(blatt, (e) => e.textContent)));
    await page.click('#swEntfernenMethode');
    await page.click('#swEntfernenMethode');
    await page.waitForSelector(`${blatt}[data-ansicht="methoden"]`);
    l = await liste();
    pruefe('Nach dem Entfernen ist die gültige Karte Standard (Auslöser hätte die abgelaufene genommen)', l.find((m) => m.id === gut1.data.id)?.standard === true && l.filter((m) => m.standard).length === 1, JSON.stringify(l.map((m) => [m.anzeigename, m.standard])));
    // PIN-Übersicht: Löschen mit gescheitertem Nachladen zeigt Meldung, Zeile weg.
    const abg2 = l.find((m) => m.anzeigename === 'E16 Abgelaufen');
    await page.evaluate(() => {
      document.querySelectorAll('.sheet-backdrop, .sheet').forEach((e) => e.remove());
      spendenweg(null, 'code'); // eslint-disable-line no-undef
    });
    await page.waitForSelector(`${blatt}[data-ansicht="uebersicht"]`);
    await page.click(`[data-methode-loeschen="${abg2.id}"]`);
    await page.route('**/rest/v1/zahlungsmethoden?select=*', (r) => (r.request().method() === 'GET' ? r.abort('timedout') : r.continue()));
    await page.click(`[data-methode-loeschen="${abg2.id}"]`);
    await page.waitForFunction(() => !document.querySelector('#swFehler').hidden, null, { timeout: 15000 }).catch(() => {});
    await page.unroute('**/rest/v1/zahlungsmethoden?select=*');
    await pruefeAsync('PIN-Übersicht: Löschen bei Nachladefehler → Meldung, gelöschte Zeile verschwindet', async () =>
      (/nicht neu geladen/.test(await fehlerText()) && !(await page.$(`[data-methode="${abg2.id}"]`)) && !(await liste()).some((m) => m.id === abg2.id)) || await fehlerText());

    console.log('\nG  Zweites Konto');
    const fremd = await du.client.from('zahlungsmethoden').select('id').eq('user_id', ich.id);
    pruefe(`${KONTENPOOL.partner} sieht keine Methode des Prüfkontos`, !fremd.error && fremd.data.length === 0);
    const ziel = (await liste())[0]?.id; // eine noch vorhandene Methode, sonst prüfte das Ändern ins Leere
    const aendern = await du.client.from('zahlungsmethoden').update({ anzeigename: 'fremd' }, { count: 'exact' }).eq('id', ziel);
    pruefe('… Zielzeile existiert', !!ziel);
    pruefe(`${KONTENPOOL.partner} kann sie nicht ändern (0 Zeilen)`, !aendern.count, JSON.stringify(aendern.error || aendern.count));

    pruefe('Keine Skriptfehler auf der Seite', jsFehler.length === 0, jsFehler.join(' | '));
  } finally {
    await browser.close();
    // Aufräumen: eigene Methoden weg, vorige zurück, Prüf-PIN wie vorher.
    for (const m of await liste()) await db.from('zahlungsmethoden').delete().eq('id', m.id);
    for (const m of vorher) {
      const { id, created_at, ...rest } = m; // eslint-disable-line no-unused-vars
      await db.from('zahlungsmethoden').insert(rest);
    }
    const st = (await db.rpc('spendencode_status')).data || {};
    if (stVorher.gesetzt && !st.gesetzt) await db.rpc('spendencode_setzen', { p_neu: code });
    if (!stVorher.gesetzt && st.gesetzt) await db.rpc('spendencode_entfernen', { p_bisher: code });
    const nachher = await liste();
    pruefe('Aufräumen: vorige Methoden wieder da', nachher.length === vorher.length, `${nachher.length}/${vorher.length}`);
    const r = await sqlFrage(`delete from donations where sender_id = '${ich.id}' and empfaenger_id = '${du.id}' and created_at >= '${start}' returning id`).catch((e) => e);
    if (r === null) console.log('       (ohne SUPABASE_TOKEN bleiben die Prüfspenden an das Partner-Testkonto stehen)');
    else pruefe('Aufräumen: Prüfspenden gelöscht', Array.isArray(r) && r.length === 2, JSON.stringify(r).slice(0, 200));
  }
}

(async () => {
  console.log(`E16-5 Zahlungsmethoden (${BASE})`);
  teilA();
  if (process.argv.includes('--offline')) {
    console.log('\n(--offline: Website übersprungen)');
  } else {
    await teilWebsite();
  }
  console.log(`\n${gut}/${gut + schlecht} Prüfungen bestanden.`);
  process.exit(schlecht ? 1 : 0);
})().catch((e) => {
  console.error('  FEHL ', e?.stack || e);
  process.exit(1);
});
