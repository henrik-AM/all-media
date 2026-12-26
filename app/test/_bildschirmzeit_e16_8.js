const { pruefAnmelden, seiteAnmelden } = require('./_anmelden'); // captcha-feste Anmeldung (C8)
/**
 * Bildschirmzeit E16-8 (Einstellungsfeedback 11.26, Kasten 8) — gespeichert
 * UND wirksam, auf der Website bedient wie ein Mensch (Drehwalzen per Tastatur
 * und per Scrollen), geprüft in Supabase.
 *
 *   1. Gliederung: Bildschirmzeit = Nutzung & Analyse · Limits · Auszeit ·
 *      Ruhezeiten · Pausen-Erinnerung; „Ruhezeiten“ nicht mehr bei Mitteilungen.
 *   2. Analyse (8.2): eingetragene Tage → bildschirmzeit_verlauf → dieselben
 *      Zahlen im Blatt wie die gemeinsame Rechnung; Zeitraumwahl wirkt.
 *   3. Pausen-Erinnerung (8.6): eigene Zeit 1 Min. per Walze, Pausendauer
 *      1 Min., Communitys aus → gespeichert; nach 1 Min. im Messenger kommt die
 *      Erinnerung, „Pause starten“ zeigt den Countdown, zählt nicht mit.
 *   4. Ruhezeiten (8.1): eine Ruhezeit um jetzt per Walzen → user_settings;
 *      eine neue Mitteilung klingelt/vibriert nicht; gelöscht → wieder Ton.
 *   5. Limits + begrenzte Überschreitung (8.3/8.4): Tageslimit per Walze auf
 *      1 Min., Überschreitung 2 × 1 Min. → Sperrseite mit „1 Min. mehr
 *      (noch 2×)“, zweimal frei, beim dritten Mal nur noch der Code.
 *   6. Auszeit (8.5): Beginn/Ende per Walzen um jetzt → Sperre „auszeit“;
 *      dieselbe Überschreitung gilt je Auszeit-Fenster (2×, dann nicht mehr).
 *
 * Nur das PRÜFKONTO (eigenes Testkonto). Am Ende werden seine Bildschirmzeit
 * und seine Ruhezeiten geleert.
 *
 * Start:  SUPABASE_TOKEN=… [BILDER=<ordner>] node test/_bildschirmzeit_e16_8.js   (Server auf Port 3000)
 */

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const { chromium } = require('playwright-core');
const { frage } = require('./_aufraeumen');
const { schliesse } = require('./_konto');
const { nurTestkonto } = require('./_nur_testkonten');
const { PRUEFKONTO_PASS } = require('./_testpasswoerter');
const B = require('../../gemeinsam/bildschirmzeit');
const M = require('../../gemeinsam/mitteilungseinstellungen');

const UMGEBUNG = fs.existsSync(path.join(__dirname, '..', '.env.local'))
  ? fs.readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8')
  : '';
const wert = (name) => (UMGEBUNG.match(new RegExp('^' + name + '=(.*)$', 'm')) || [])[1] || '';
const URL = process.env.SUPABASE_URL || wert('EXPO_PUBLIC_SUPABASE_URL');
const KEY = process.env.SUPABASE_ANON_KEY || wert('EXPO_PUBLIC_SUPABASE_ANON_KEY');
const ZIEL = process.env.ZIEL || 'http://localhost:3000/';
// Bilder nur, wenn BILDER=<ordner> gesetzt ist (nicht ins Repo).
const BILDER = process.env.BILDER || '';
if (BILDER) fs.mkdirSync(BILDER, { recursive: true });

const PRUEFER = {
  email: nurTestkonto(process.env.AM_TEST_MAIL || 'all.media.prueflauf@web.de'),
  passwort: process.env.AM_TEST_PASS || PRUEFKONTO_PASS,
};

let fehler = 0;
let geprueft = 0;
const pruefe = (name, wahr, zusatz = '') => {
  geprueft++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};
const sql = (t) => `'${String(t).replace(/'/g, "''")}'`;

async function anmelden(email, passwort) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } });
  const { data, error } = await pruefAnmelden(client, { email, password: passwort });
  if (error) throw new Error(`${email}: ${error.message}`);
  return { client, id: data.user.id };
}
const rpc = async (c, fn, args) => {
  const { data, error } = await c.client.rpc(fn, args);
  if (error) return { ok: false, grund: 'fehler', meldung: error.message };
  return data;
};

async function leeren(id) {
  await frage(`
    delete from public.bildschirmzeit_regeln    where user_id = ${sql(id)};
    delete from public.bildschirmzeit_nutzung   where user_id = ${sql(id)};
    delete from public.bildschirmzeit_freigaben where user_id = ${sql(id)};
    delete from public.bildschirmzeit_takt      where user_id = ${sql(id)};
    delete from public.user_settings where user_id = ${sql(id)} and schluessel = 'ruhezeiten';`);
}
const regelnDb = async (id) =>
  (await frage(`select regeln from public.bildschirmzeit_regeln where user_id = ${sql(id)}`))?.[0]?.regeln || null;
const statusAus = (stand, bereich) =>
  B.status({ regeln: stand.regeln, nutzung: stand.nutzung, freigaben: stand.freigaben, zeitzone: stand.zeitzone, tag: stand.tag }, bereich);

const gehe = (page, area, unter) =>
  page.evaluate(([a, s]) => {
    verlasseExplorer();
    state.area = a;
    state.sub[a] = s;
    render();
  }, [area, unter]);

const blattZu = async (page) => {
  for (let i = 0; i < 6 && (await page.locator('.sheet-backdrop').count()); i++) {
    await page.locator('.sheet [data-sheet-close]').first().click().catch(() => {});
    await page.waitForTimeout(250);
  }
};
const einstellungen = (page) => page.evaluate(() => {
  verlasseExplorer();
  state.area = 'settings';
  state.settingsNur = null;
  renderSettings();
});
const oeffne = async (page, label) => {
  await blattZu(page);
  await einstellungen(page);
  await page.locator(`[data-setting="${label}"]`).first().click();
  await page.locator('.sheet__body').first().waitFor();
  await page.waitForTimeout(300);
};
const erfolgText = (page) => page.locator('[data-bz-erfolg]').innerText({ timeout: 6000 }).catch(() => '');
const bild = (page, name) => (BILDER ? page.screenshot({ path: path.join(BILDER, `${name}.png`) }) : null);

/** Eine Walze per Pfeiltasten um `schritte` drehen (negativ = hoch). */
async function drehen(page, feld, teil, schritte) {
  const w = page.locator(`.walze[data-walze="${feld}"][data-teil="${teil}"]`);
  await w.focus();
  // Spinbutton: Pfeil hoch = größer.
  for (let i = 0; i < Math.abs(schritte); i++) await w.press(schritte > 0 ? 'ArrowUp' : 'ArrowDown');
  await page.waitForTimeout(500);
  return Number(await w.getAttribute('aria-valuenow'));
}
/** Eine Walze wie mit dem Finger scrollen (scroll-snap) — auf den Wert `ziel`. */
async function scrollen(page, feld, teil, ziel) {
  await page.evaluate(([f, t, z]) => {
    const w = document.querySelector(`.walze[data-walze="${f}"][data-teil="${t}"]`);
    const i = w.dataset.werte.split(',').map(Number).indexOf(z);
    w.querySelector('.walze__liste').scrollTo({ top: i * 40 });
  }, [feld, teil, ziel]);
  await page.waitForTimeout(700);
  return Number(await page.locator(`.walze[data-walze="${feld}"][data-teil="${teil}"]`).getAttribute('aria-valuenow'));
}
/** Klick, der Regeln speichert: auf die Antwort warten, dann kurz aufs Neuzeichnen. */
async function klickSpeichert(page, loc) {
  const antwort = page.waitForResponse((r) => r.url().includes('/api/bildschirmzeit/regeln'), { timeout: 15000 }).catch(() => null);
  await loc.click();
  await antwort;
  await page.waitForTimeout(700);
}
const feldAuf = (page, feld) => page.locator(`[data-bz-feld="${feld}"]`).click().then(() => page.waitForTimeout(300));
const speichern = async (page, feld) => {
  const k = page.locator(`[data-bz-speichern="${feld}"]`);
  const aktiv = await k.isEnabled();
  await klickSpeichert(page, k);
  return aktiv;
};

(async () => {
  if (!URL || !KEY || !process.env.SUPABASE_TOKEN) {
    console.error('FEHLER  SUPABASE_URL/ANON_KEY/SUPABASE_TOKEN fehlen.');
    process.exit(1);
  }
  const p = await anmelden(PRUEFER.email, PRUEFER.passwort);
  await leeren(p.id);
  let browser = null;
  try {
    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    await page.goto(ZIEL, { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.Anmeldung), null, { timeout: 15000 });
    await page.evaluate(() => window.Anmeldung.bereit?.catch(() => null));
    const an = await seiteAnmelden(page, PRUEFER.email, PRUEFER.passwort);
    if (!an.ok) throw new Error(an.fehler);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof bzBereit === 'function' && bzBereit(), null, { timeout: 20000 });

    console.log('\n1. Gliederung');
    await einstellungen(page);
    const bzPunkte = await page.locator('[data-abschnitt="bildschirmzeit"] .item__label').allInnerTexts();
    pruefe('Bildschirmzeit: Analyse, Limits, Auszeit, Ruhezeiten, Pause',
      ['Nutzung & Analyse', 'Limits', 'Auszeit', 'Ruhezeiten', 'Pausen-Erinnerung'].every((l, i) => bzPunkte[i]?.trim() === l), bzPunkte.join(' | '));
    pruefe('„Ruhezeiten“ steht nicht mehr bei Mitteilungen', !(await page.locator('[data-abschnitt="mitteilungen"][data-setting="Ruhezeiten"]').count()));
    pruefe('„Tageslimit gesamt“/„Limits je Bereich“ sind zu „Limits“ zusammengelegt',
      !(await page.locator('[data-setting="Tageslimit gesamt"], [data-setting="Limits je Bereich"]').count()));

    console.log('\n2. Nutzung & Analyse');
    const stand0 = await rpc(p, 'bildschirmzeit_stand', { p_ziel: null });
    const heute = new Date(stand0.tag + 'T12:00:00Z');
    const tagMinus = (k) => new Date(heute.getTime() - k * 86400000).toISOString().slice(0, 10);
    const saat = [];
    for (let k = 1; k <= 12; k++) {
      saat.push(`(${sql(p.id)}, ${sql(tagMinus(k))}, 'videos', ${600 + k * 60})`);
      if (k % 2) saat.push(`(${sql(p.id)}, ${sql(tagMinus(k))}, 'chats', ${300 * k})`);
    }
    await frage(`insert into public.bildschirmzeit_nutzung (user_id, tag, bereich, sekunden) values ${saat.join(',')}`);
    const v = await rpc(p, 'bildschirmzeit_verlauf', { p_tage: 60, p_ziel: null });
    pruefe('Verlauf liefert die eingetragenen Tage', v?.ok && v.zeilen.length === saat.length, `${v?.zeilen?.length}/${saat.length}`);
    await oeffne(page, 'Nutzung & Analyse');
    await page.locator('.bzkachel').first().waitFor({ timeout: 10000 });
    const kacheln = async () => (await page.locator('.bzkachel__wert').allInnerTexts()).map((t) => t.trim());
    const nutzungJetzt = await page.evaluate(() => bzNutzungJetzt());
    const a7 = B.analyse({ zeilen: v.zeilen, heute: v.tag, tage: 7, regeln: B.normalisieren({}), heuteNutzung: nutzungJetzt });
    let k = await kacheln();
    pruefe('7 Tage: Gesamt im Blatt = gemessene Summe', k[0] === B.dauerText(a7.gesamt), `${k[0]} / ${B.dauerText(a7.gesamt)}`);
    pruefe('… Ø pro Tag stimmt', k[1] === B.dauerText(a7.schnitt), `${k[1]} / ${B.dauerText(a7.schnitt)}`);
    pruefe('… Vergleich mit dem Zeitraum davor', a7.veraenderung != null && (await page.locator('.bzkachel__unter').last().innerText()).includes('%'));
    pruefe('… Sätze nur aus Daten', a7.saetze.length > 0 && (await page.locator('.bzsatz').count()) === a7.saetze.length, a7.saetze[0]);
    pruefe('… Balken je Tag (7)', (await page.locator('.bzbalken__spalte').count()) === 7);
    await bild(page, 'web-analyse-7');
    await page.locator('[data-bz-zeitraum="monat"]').click();
    await page.waitForTimeout(300);
    const a30 = B.analyse({ zeilen: v.zeilen, heute: v.tag, tage: 30, regeln: B.normalisieren({}), heuteNutzung: nutzungJetzt });
    k = await kacheln();
    pruefe('30 Tage: Gesamt wechselt mit dem Zeitraum', k[0] === B.dauerText(a30.gesamt) && a30.gesamt > a7.gesamt, `${k[0]}`);
    pruefe('… Tage mit Nutzung 12 von 30', (await page.locator('.sheet__body').innerText()).includes(`${a30.tageMitDaten} von 30`), String(a30.tageMitDaten));
    await bild(page, 'web-analyse-30');
    await frage(`delete from public.bildschirmzeit_nutzung where user_id = ${sql(p.id)}`);

    console.log('\n3. Pausen-Erinnerung');
    await oeffne(page, 'Pausen-Erinnerung');
    await klickSpeichert(page, page.locator('[data-bz-pause-an]'));
    await feldAuf(page, 'pause');
    pruefe('Walze „Eigene Zeit“ offen', (await page.locator('.walze[data-walze="pause"]').count()) === 2);
    pruefe('Walze auf 0 Min. gescrollt', (await scrollen(page, 'pause', 'm', 1)) === 1);
    await bild(page, 'web-pause-walze');
    pruefe('… Speichern aktiv nach Drehen', await speichern(page, 'pause'));
    pruefe('… gespeichert', (await regelnDb(p.id))?.pause === 1, JSON.stringify((await regelnDb(p.id))?.pause));
    await feldAuf(page, 'pausedauer');
    pruefe('Pausendauer per Pfeiltaste auf 1 Min.', (await drehen(page, 'pausedauer', 'm', -4)) === 1);
    await speichern(page, 'pausedauer');
    await klickSpeichert(page, page.locator('[data-bz-pausebereich="communitys"]'));
    let r = await regelnDb(p.id);
    pruefe('Pausendauer und Bereiche gespeichert', r?.pauseDauer === 1 && JSON.stringify(r?.pauseBereiche) === '["messenger","videos"]', JSON.stringify(r));
    pruefe('Communitys zählen nicht mehr für die Pause', await page.evaluate(() => !BZ.pauseZaehlt(bz.stand.regeln, 'communitys') && BZ.pauseZaehlt(bz.stand.regeln, 'chats')));
    await bild(page, 'web-pause-seite');
    await blattZu(page);
    await gehe(page, 'messenger', 'chats');
    await page.evaluate(() => bz.uhr.stueckNeu(Date.now()));
    const erinnert = await page.waitForSelector('#bzPause', { timeout: 80000 }).then(() => true).catch(() => false);
    pruefe('nach 1 Min. Messenger kommt die Erinnerung', erinnert);
    pruefe('… mit „Pause starten (1 Min.)“', (await page.locator('#bzPauseStart').innerText().catch(() => '')).includes('1 Min.'));
    await bild(page, 'web-pause-erinnerung');
    await page.locator('#bzPauseStart').click();
    await page.waitForSelector('#bzPauseLaeuft', { timeout: 4000 }).catch(() => {});
    const u1 = await page.locator('.bzpause__uhr').innerText().catch(() => '');
    const n1 = await page.evaluate(() => bzNutzungJetzt().chats || 0);
    await page.waitForTimeout(4500);
    const u2 = await page.locator('.bzpause__uhr').innerText().catch(() => '');
    const n2 = await page.evaluate(() => bzNutzungJetzt().chats || 0);
    pruefe('Pause läuft mit Countdown', /^\d+:\d\d$/.test(u1) && u1 !== u2, `${u1} → ${u2}`);
    pruefe('… und Messenger zählt währenddessen nicht', n2 - n1 < 0.5, `${n1} → ${n2} s`);
    await bild(page, 'web-pause-laeuft');
    await page.locator('#bzPauseEnde').click();
    pruefe('„Pause beenden“ schließt', !(await page.locator('#bzPauseLaeuft').count()));

    console.log('\n4. Ruhezeiten');
    const tonSpion = () => page.evaluate(() => {
      window.__ton = 0;
      window.__vib = 0;
      window.nachrichtTon = () => { window.__ton++; };
      navigator.vibrate = () => { window.__vib++; return true; };
      mitteilungHinweisen('messenger');
      return { ton: window.__ton, vib: window.__vib };
    });
    let hin = await tonSpion();
    pruefe('ohne Ruhezeit: neue Nachricht mit Ton', hin.ton === 1, JSON.stringify(hin));
    await oeffne(page, 'Ruhezeiten');
    await page.locator('[data-bz-ruhezeit="neu"]').click();
    await page.waitForTimeout(300);
    const jetzt = await page.evaluate(() => new Date().getHours());
    const vonH = (jetzt + 23) % 24;
    const bisH = (jetzt + 2) % 24;
    pruefe('Beginn per Walze', (await drehen(page, 'rv', 'h', vonH - 22)) === vonH);
    pruefe('Ende per Walze', (await scrollen(page, 'rb', 'h', bisH)) === bisH);
    await page.locator('[data-bz-tag="6"]').click(); // Samstag aus …
    await page.locator('[data-bz-tag="6"]').click(); // … und wieder an
    await bild(page, 'web-ruhezeit-bearbeiten');
    await page.locator('[data-bz-ruhe-speichern]').click();
    await page.waitForTimeout(1200);
    const gespeichert = (await frage(`select wert from public.user_settings where user_id = ${sql(p.id)} and schluessel = 'ruhezeiten'`))?.[0]?.wert || '';
    const liste = M.ruhezeitenLesen(gespeichert);
    pruefe('Ruhezeit in Supabase', liste.length === 1 && liste[0].von === `${String(vonH).padStart(2, '0')}:00` && liste[0].tage.length === 7, gespeichert);
    pruefe('… Liste zeigt sie, „gerade Ruhezeit“', (await page.locator('[data-bz-ruhezeit="0"]').count()) === 1 && (await page.locator('[data-bz-ruhe-aktiv]').count()) === 1);
    await bild(page, 'web-ruhezeiten-liste');
    hin = await tonSpion();
    pruefe('in der Ruhezeit: kein Ton, keine Vibration', hin.ton === 0 && hin.vib === 0, JSON.stringify(hin));
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof bzBereit === 'function' && bzBereit(), null, { timeout: 20000 });
    hin = await tonSpion();
    pruefe('… auch nach Neuladen (aus Supabase)', hin.ton === 0, JSON.stringify(hin));
    await oeffne(page, 'Ruhezeiten');
    await page.locator('[data-bz-ruhezeit="0"]').click();
    await page.locator('[data-bz-ruhe-loeschen]').click();
    await page.waitForTimeout(1200);
    hin = await tonSpion();
    pruefe('gelöscht: wieder Ton', hin.ton === 1, JSON.stringify(hin));
    // R3/1: ein verspätetes Nachladen darf eine gerade gespeicherte Ruhezeit nicht zurückdrehen.
    let freigeben;
    const halten = new Promise((r) => { freigeben = r; });
    await page.route('**/api/einstellungen', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const antwort = await route.fetch();
      await halten;
      await route.fulfill({ response: antwort });
    });
    const holen = page.evaluate(() => einstellungenHolen());
    await page.waitForTimeout(300);
    const neueRuhe = JSON.stringify([{ von: `${String(vonH).padStart(2, '0')}:00`, bis: `${String(bisH).padStart(2, '0')}:00`, tage: [1, 2, 3, 4, 5, 6, 7] }]);
    await page.evaluate((w) => einstellungSetzen({ wahlKey: 'ruhezeiten', label: 'Ruhezeiten' }, w), neueRuhe);
    freigeben();
    await holen;
    await page.unroute('**/api/einstellungen');
    hin = await tonSpion();
    pruefe('verspätetes Nachladen dreht die neue Ruhezeit nicht zurück', hin.ton === 0
      && (await page.evaluate(() => einstellungenLaden().ruhezeiten)) === neueRuhe, JSON.stringify(hin));
    await page.evaluate(() => einstellungSetzen({ wahlKey: 'ruhezeiten', label: 'Ruhezeiten' }, '[]'));
    await page.waitForTimeout(800);

    console.log('\n5. Limits + begrenzte Überschreitung');
    await oeffne(page, 'Limits');
    await klickSpeichert(page, page.locator('[data-bz-tageslimit]'));
    await feldAuf(page, 'gw');
    await drehen(page, 'gw', 'h', -2);
    await drehen(page, 'gw', 'm', 1);
    await speichern(page, 'gw');
    r = await regelnDb(p.id);
    pruefe('Tageslimit per Walze 1 Min.', r?.gesamt?.werktag === 1, JSON.stringify(r?.gesamt));
    await klickSpeichert(page, page.locator('[data-bz-ueberziehen]'));
    await feldAuf(page, 'ueb-anzahl');
    await drehen(page, 'ueb-anzahl', 'n', -1);
    await speichern(page, 'ueb-anzahl');
    await feldAuf(page, 'ueb-minuten');
    await drehen(page, 'ueb-minuten', 'n', -4);
    await speichern(page, 'ueb-minuten');
    r = await regelnDb(p.id);
    pruefe('Überschreitung 2 × 1 Min. gespeichert', JSON.stringify(r?.ueberziehen) === '{"an":true,"anzahl":2,"minuten":1}', JSON.stringify(r?.ueberziehen));
    pruefe('… Hinweis im Blatt', (await page.locator('.sheet__body').innerText()).includes('bis zu 2-mal je 1 Minute selbst'));
    await bild(page, 'web-limits');
    // Nutzung über das Limit (für heute, gezählt wie von App/Website)
    await frage(`insert into public.bildschirmzeit_nutzung (user_id, tag, bereich, sekunden) values (${sql(p.id)}, ${sql(stand0.tag)}, 'chats', 120)
      on conflict (user_id, tag, bereich) do update set sekunden = 120`);
    await blattZu(page);
    await page.evaluate(() => bzLaden());
    await gehe(page, 'videos', 'home');
    await page.waitForSelector('[data-bz-sperre]', { timeout: 8000 }).catch(() => {});
    let stand = await rpc(p, 'bildschirmzeit_stand', { p_ziel: null });
    let st = statusAus(stand, 'videos');
    pruefe('Limit erreicht → Sperre', !st.offen && st.grund === 'gesamt', st.grund);
    const knopf = await page.locator('[data-bz-mehr]').innerText().catch(() => '');
    pruefe('Sperrseite: „1 Min. mehr (noch 2×)“', knopf === B.TEXTE.mehrKnopf(st) && /noch 2/.test(knopf), knopf);
    await bild(page, 'web-sperre-mehr');
    await page.locator('[data-bz-mehr]').click();
    await page.waitForSelector('[data-bz-sperre]', { state: 'detached', timeout: 8000 }).catch(() => {});
    pruefe('erstes Mal öffnet', !(await page.locator('[data-bz-sperre]').count()));
    let a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: st.ziel || 'gesamt' });
    pruefe('Doppelklick (< 10 s) verbraucht keine zweite', a?.ok && a.schon_gegeben === true
      && (await frage(`select count(*)::int n from public.bildschirmzeit_freigaben where user_id = ${sql(p.id)} and art = 'mehr'`))[0].n === 1, JSON.stringify(a));
    await frage(`update public.bildschirmzeit_freigaben set created_at = created_at - interval '2 minutes' where user_id = ${sql(p.id)} and art = 'mehr'`);
    a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: st.ziel || 'gesamt' });
    pruefe('zweites Mal geht (Server rechnet 1 Min.)', a?.ok && a.minuten === 1 && a.uebrig === 0, JSON.stringify(a));
    await frage(`update public.bildschirmzeit_freigaben set created_at = created_at - interval '2 minutes' where user_id = ${sql(p.id)} and art = 'mehr'`);
    a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: st.ziel || 'gesamt' });
    pruefe('drittes Mal nicht mehr', !a?.ok && a?.grund === 'schon_genutzt', JSON.stringify(a));
    // Beide Minuten aufgebraucht: gezählte Zeit über Limit + 2 × 1 Min. heben.
    await frage(`update public.bildschirmzeit_nutzung set sekunden = 1200 where user_id = ${sql(p.id)} and tag = ${sql(stand0.tag)} and bereich = 'chats'`);
    await page.evaluate(() => bzLaden().then(() => render()));
    await page.waitForSelector('[data-bz-sperre]', { timeout: 8000 }).catch(() => {});
    pruefe('danach: Sperre ohne Mehr-Knopf, nur noch Code', !(await page.locator('[data-bz-mehr]').count()) && (await page.locator('[data-bz-mehr-aufgebraucht]').count()) === 1);
    await bild(page, 'web-sperre-aufgebraucht');

    console.log('\n6. Auszeit');
    await frage(`delete from public.bildschirmzeit_nutzung where user_id = ${sql(p.id)}; delete from public.bildschirmzeit_freigaben where user_id = ${sql(p.id)}`);
    await oeffne(page, 'Limits');
    await klickSpeichert(page, page.locator('[data-bz-tageslimit]'));
    await oeffne(page, 'Auszeit');
    await klickSpeichert(page, page.locator('[data-bz-auszeit]'));
    const h = await page.evaluate(() => new Date().getHours());
    const ah = (h + 23) % 24;
    const bh = (h + 2) % 24;
    // Start fern vom Ziel und nie gleich ihm: Mit der Vorgabe 22:00–07:00 war der Lauf um 5, 8 und 23 Uhr rot.
    const start = (h + 5) % 24;
    const ende = (h + 11) % 24;
    const uhr = (n) => `${String(n).padStart(2, '0')}:00`;
    await frage(`update public.bildschirmzeit_regeln set regeln = jsonb_set(jsonb_set(regeln, '{auszeit,von}', '"${uhr(start)}"'), '{auszeit,bis}', '"${uhr(ende)}"') where user_id = ${sql(p.id)}`);
    await page.evaluate(() => bzLaden());
    await oeffne(page, 'Auszeit');
    await feldAuf(page, 'av');
    await drehen(page, 'av', 'h', ende - start);
    await page.locator('[data-bz-speichern="av"]').click();
    await page.waitForTimeout(700);
    r = await regelnDb(p.id);
    pruefe('Beginn = Ende: Absage mit Grund, die Auszeit bleibt an', (await page.locator('.sheet').last().innerText()).includes('Beginn und Ende der Auszeit sind gleich')
      && r?.auszeit?.an === true && r.auszeit.von === uhr(start), JSON.stringify(r?.auszeit));
    await drehen(page, 'av', 'h', ah - ende);
    await speichern(page, 'av');
    await feldAuf(page, 'ab');
    await scrollen(page, 'ab', 'h', bh);
    await speichern(page, 'ab');
    r = await regelnDb(p.id);
    const zwei = (n) => String(n).padStart(2, '0');
    pruefe('Auszeit per Walzen gespeichert', r?.auszeit?.an && r.auszeit.von === `${zwei(ah)}:00` && r.auszeit.bis === `${zwei(bh)}:00` && r.gesamt?.werktag == null, JSON.stringify(r?.auszeit));
    pruefe('… die Überschreitung gilt auch hier', (await page.locator('[data-bz-ueberziehen]').count()) === 1);
    await bild(page, 'web-auszeit');
    await blattZu(page);
    await page.evaluate(() => bzLaden().then(() => render()));
    await gehe(page, 'videos', 'home');
    await page.waitForSelector('[data-bz-sperre]', { timeout: 8000 }).catch(() => {});
    stand = await rpc(p, 'bildschirmzeit_stand', { p_ziel: null });
    st = statusAus(stand, 'videos');
    pruefe('Auszeit sperrt jetzt', !st.offen && st.grund === 'auszeit' && (await page.locator('[data-bz-sperre]').count()) === 1, st.grund);
    a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: 'auszeit' });
    pruefe('Auszeit: 1. Überschreitung', a?.ok && a.minuten === 1, JSON.stringify(a));
    a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: 'auszeit' });
    pruefe('Auszeit: solange die gegebene Minute läuft, keine zweite', a?.ok && a.schon_gegeben === true, JSON.stringify(a));
    await frage(`update public.bildschirmzeit_freigaben set created_at = created_at - interval '2 minutes' where user_id = ${sql(p.id)} and art = 'mehr'`);
    a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: 'auszeit' });
    pruefe('Auszeit: 2. Überschreitung', a?.ok && a.uebrig === 0, JSON.stringify(a));
    await frage(`update public.bildschirmzeit_freigaben set created_at = created_at - interval '2 minutes' where user_id = ${sql(p.id)} and art = 'mehr'`);
    a = await rpc(p, 'bildschirmzeit_mehr', { p_ziel: 'auszeit' });
    pruefe('Auszeit: 3. nicht mehr', !a?.ok && a?.grund === 'schon_genutzt', JSON.stringify(a));
    // R1/4: Überschreitung ausgeschaltet → schon gegebene Minuten gelten nicht mehr.
    await frage(`update public.bildschirmzeit_freigaben set created_at = now() where user_id = ${sql(p.id)} and art = 'mehr'`);
    stand = await rpc(p, 'bildschirmzeit_stand', { p_ziel: null });
    const mitMehr = B.status({ ...stand, regeln: { ...stand.regeln } }, 'videos');
    const ohneMehr = B.status({ ...stand, regeln: { ...stand.regeln, ueberziehen: { an: false, anzahl: 2, minuten: 1 } } }, 'videos');
    pruefe('laufende Überschreitung öffnet die Auszeit', mitMehr.offen, mitMehr.grund);
    pruefe('… ausgeschaltet: sie gilt nicht mehr', !ohneMehr.offen && ohneMehr.grund === 'auszeit', ohneMehr.grund);
  } catch (e) {
    fehler++;
    console.log('  FEHL ' + e.message);
  } finally {
    if (browser) await schliesse(browser);
    await leeren(p.id);
    console.log('\n  (Bildschirmzeit und Ruhezeiten des Prüfkontos geleert)');
  }
  console.log(`\n${geprueft - fehler} von ${geprueft} Pruefungen bestanden`);
  process.exit(fehler ? 1 : 0);
})();
