const { pruefAnmelden } = require('./_anmelden'); // captcha-feste Anmeldung (C8)
const KONTENPOOL = require('./_kontenpool').konten(); // Schema 138: Konten des Prüfplatzes
/**
 * Einstellungsfeedback 11.26, Kasten 6 (E16-6) — Bilder der Website zum Ansehen.
 *
 * Browser = Prüfkonto (B). A = Partnerkonto, wird für die Zwei-Konten-Bilder
 * kurz privat geschaltet und danach zurückgesetzt.
 *
 *   BASE=http://localhost:3016 node test/e16-6-bilder.js
 *
 * Bilder: app/test/bilder/e16-6-web-*.png. Zählt, was es findet; ein Bild
 * ersetzt das Ansehen nicht.
 */
const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { TESTKONTO_PASS } = require('./_testpasswoerter');
const { nurTestkonto } = require('./_nur_testkonten');
const { vorbereiten } = require('./_konto');

const BASE = process.env.BASE || 'http://localhost:3000';
const BILDER = path.join(__dirname, '..', '..', 'bilder', 'web-e16-6');
const UMGEBUNG = fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8');
const wert = (n) => (UMGEBUNG.match(new RegExp('^' + n + '=(.*)$', 'm')) || [])[1] || '';

let fehler = 0;
let pruefungen = 0;
const pruefe = (name, wahr, zusatz = '') => {
  pruefungen++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};

(async () => {
  fs.mkdirSync(BILDER, { recursive: true });
  const a = createClient(wert('EXPO_PUBLIC_SUPABASE_URL'), wert('EXPO_PUBLIC_SUPABASE_ANON_KEY'), { auth: { persistSession: false } });
  const { data: an, error: anFehler } = await pruefAnmelden(a, { email: nurTestkonto(KONTENPOOL.partner), password: TESTKONTO_PASS });
  if (anFehler) throw anFehler;
  const aId = an.user.id;
  const { data: vorher } = await a.from('profiles').select('privat').eq('id', aId).single();

  const { chromium } = require('playwright-core');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
  const bild = (name) => page.screenshot({ path: path.join(BILDER, `e16-6-web-${name}.png`) });
  const zu = async () => {
    await page.keyboard.press('Escape').catch(() => {});
    await page.evaluate(() => document.querySelectorAll('.sheet-backdrop, .sheet-wrap, .sheet__overlay').forEach((e) => e.remove()));
    await page.waitForTimeout(300);
  };
  const punkt = async (label, abschnitt) => {
    const sel = `[data-setting="${label}"]${abschnitt ? `[data-abschnitt="${abschnitt}"]` : ''}`;
    const el = await page.$(sel);
    if (!el) return false;
    await el.scrollIntoViewIfNeeded();
    await el.click();
    await page.waitForTimeout(900);
    return true;
  };

  try {
    if (!(await vorbereiten(page, BASE))) throw new Error('Anmeldung im Browser fehlgeschlagen');
    await page.click('[data-area="settings"]');
    await page.waitForTimeout(1200);

    // Messenger-Abschnitt: Zuletzt online, Profilbild, Info, Hinzufügen in Gruppen.
    const messenger = await page.evaluate(() =>
      [...document.querySelectorAll('[data-abschnitt="messenger"][data-setting]')].map((e) => e.dataset.setting));
    pruefe('Messenger: „Zuletzt online“', messenger.includes('Zuletzt online'), messenger.join(' | '));
    pruefe('Messenger: „Profilbild sichtbar für“ und „Info sichtbar für“', messenger.includes('Profilbild sichtbar für') && messenger.includes('Info sichtbar für'));
    pruefe('Messenger: „Hinzufügen in Gruppen“', messenger.includes('Hinzufügen in Gruppen'));
    const videos = await page.evaluate(() =>
      [...document.querySelectorAll('[data-abschnitt="videos"][data-setting]')].map((e) => e.dataset.setting));
    pruefe('Videos: kein „Zuletzt online“/„Immer offline für …“', !videos.includes('Zuletzt online') && !videos.some((v) => v.startsWith('Immer offline')), videos.join(' | '));
    pruefe('Videos: „Story-Sichtbarkeit“ ohne „(Videos)“', videos.includes('Story-Sichtbarkeit'));
    pruefe('Videos: Profilbild/Info, Folgeanfragen, Blockierte Profile', ['Profilbild sichtbar für', 'Info sichtbar für', 'Folgeanfragen', 'Blockierte Profile'].every((x) => videos.includes(x)));
    const comm = await page.evaluate(() =>
      [...document.querySelectorAll('[data-abschnitt="communitys"][data-setting], [data-abschnitt="communities"][data-setting]')].map((e) => e.dataset.setting));
    pruefe('Communitys: „Hinzufügen in Gruppen“ und Blockierte Profile', comm.includes('Hinzufügen in Gruppen') && comm.includes('Blockierte Profile'), comm.join(' | '));

    const el = await page.$('[data-setting="Zuletzt online"][data-abschnitt="messenger"]');
    if (el) { await el.scrollIntoViewIfNeeded(); await bild('1-messenger-abschnitt'); }

    // Info-i an „Hinzufügen in Gruppen“ (Communitys) öffnet die Erklärung, nicht die Wahl.
    const info = await page.$('[data-erklaerung="Hinzufügen in Gruppen"][data-erklaerung-abschnitt="communities"], [data-erklaerung="Hinzufügen in Gruppen"][data-erklaerung-abschnitt="communitys"]');
    pruefe('Info-i an „Hinzufügen in Gruppen“ (Communitys)', !!info);
    if (info) {
      // Die Liste zeichnet sich nach dem Laden neu — darum per Locator, nicht per Handle.
      await page.waitForTimeout(1500);
      const loc = page.locator('[data-erklaerung="Hinzufügen in Gruppen"][data-erklaerung-abschnitt="communities"], [data-erklaerung="Hinzufügen in Gruppen"][data-erklaerung-abschnitt="communitys"]').first();
      await loc.scrollIntoViewIfNeeded();
      await loc.click();
      await page.waitForTimeout(700);
      const t = await page.$eval('.sheet [data-testid="einst-erklaerung"]', (e) => e.textContent).catch(() => '');
      pruefe('… zeigt die Community-Erklärung', /Communit/.test(t), t.slice(0, 80));
      await bild('0-info-gruppen');
      await zu();
    }
    const infoOnline = await page.$('[data-erklaerung="Zuletzt online"]');
    pruefe('Info-i an „Zuletzt online“', !!infoOnline);

    // Sichtbarkeitsblatt mit Info und Zusammenfassung.
    pruefe('Blatt „Zuletzt online“ öffnet', await punkt('Zuletzt online', 'messenger'));
    pruefe('… mit Info-Text', !!(await page.$('.sheet [data-testid="sicht-info"]')));
    pruefe('… mit Zusammenfassung', !!(await page.$('.sheet [data-testid="sicht-zusammenfassung"]')));
    await bild('2-zuletzt-online');
    await zu();

    pruefe('Blatt „Profilbild sichtbar für“ (Messenger) öffnet', await punkt('Profilbild sichtbar für', 'messenger'));
    const stufen = await page.$$eval('.sheet [data-stufe]', (l) => l.map((e) => e.dataset.stufe));
    pruefe('… Stufen inkl. „Meine Kontakte“ und beider „bis auf“', ['niemand', 'niemand_bis_auf', 'alle_bis_auf', 'alle', 'nur_kontakte'].every((s) => stufen.includes(s)), stufen.join(','));
    await bild('3-profilbild-messenger');
    await zu();

    pruefe('Blatt „Story-Sichtbarkeit“ ohne Dauerschalter', await punkt('Story-Sichtbarkeit', 'videos') && !(await page.$('.sheet [data-invideos]')));
    await bild('4-story-sichtbarkeit');
    await zu();

    pruefe('Blatt „Blockierte Profile“ (Videos) öffnet', await punkt('Blockierte Profile', 'videos'));
    await bild('5-blockierte-profile');
    await zu();

    // Zwei Konten: A privat → B sieht A's Profil ohne Beiträge, mit Hinweis.
    await a.from('profiles').update({ privat: true }).eq('id', aId);
    await page.evaluate((id) => { state.area = 'videos'; return openProfile(id); }, aId);
    await page.waitForTimeout(2500);
    const text = await page.evaluate(() => document.body.innerText);
    pruefe('B sieht A (privat) mit Hinweis „Dieses Konto ist privat“', text.includes('Dieses Konto ist privat'));
    await bild('6-fremdes-privates-profil');

    // Blockieren-Blatt aus den Profiloptionen (Einstieg Videos).
    await page.evaluate((id) => openBlockierenBlatt(id, 'videos', { name: 'A' }), aId);
    await page.waitForTimeout(2000);
    const zeilen = await page.$$eval('.sheet [data-blockbereich]', (l) => l.map((e) => e.dataset.blockbereich + ':' + e.getAttribute('aria-checked')));
    pruefe('Blockieren-Blatt: Videos vorausgewählt', zeilen.includes('videos:true'), zeilen.join(','));
    await bild('7-blockieren-blatt');
    await zu();
  } catch (e) {
    fehler++;
    console.log('  FEHL Abbruch: ' + e.message);
  } finally {
    await a.from('profiles').update({ privat: !!vorher?.privat }).eq('id', aId);
    const { data: jetzt } = await a.from('profiles').select('privat').eq('id', aId).single();
    pruefe('Nachher: A privat wie vorher', !!jetzt?.privat === !!vorher?.privat);
    await browser.close();
    console.log(`\n${pruefungen - fehler}/${pruefungen} Prüfungen bestanden. Bilder: ${BILDER}/e16-6-web-*.png`);
    process.exit(fehler ? 1 : 0);
  }
})();
