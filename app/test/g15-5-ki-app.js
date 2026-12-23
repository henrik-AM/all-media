/**
 * G15-5 KI-Kennzeichnung — Verhaltensprüfung der App im Browser (App-Webfassung,
 * `npx expo start --web`), zwei Konten aus dem Kontenpool, LOKALE Supabase.
 *
 *   (cd app && npx expo start --web --port 8098)       # eigener Metro, nie 8081/3000
 *   scripts/lokale-supabase/pruefen-lokal.sh -- node test/g15-5-ki-app.js
 *   (APP_WEB=http://localhost:8098 Standard)
 *
 * Prüft je Kastenzeile:
 *   5.1 Herkunft: Beim Veröffentlichen Pflichtauswahl; Autor berichtigt über
 *       Beitragsoptionen; Moderationslabel nicht selbst entfernbar.
 *   5.2 Label bleibt nach Veröffentlichen und Neuladen; Zweitkonto sieht es in
 *       Vorschau (Profilraster), Vollansicht und geteiltem Beitrag (Community-
 *       Chat); Vergleichsbeitrag ohne Label bleibt frei.
 *   5.4 Kontolabel beim Zweitkonto: knapp darunter (2), bei Erreichen (3),
 *       nach Wegfall (Berichtigung), unabhängig vom einzelnen Beitragslabel.
 * Bilder: pruefstand/g15-5/web/*.png
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const { konten } = require('./_kontenpool');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');

const APP = process.env.APP_WEB || 'http://localhost:8098';
const ziel = path.resolve(__dirname, '../../pruefstand/g15-5/web');
const BILD = path.resolve(__dirname, '../../pruefstand/g15-5/ki-bild.png');
const KANAL = '55555555-a11e-4d1a-8000-000000000001'; // Design Systeme · Allgemein (lokal)
const k = konten();
const stempel = Date.now().toString(36);
const T_KI = `G15-5 KI ${stempel}`;
const T_VGL = `G15-5 Vergleich ${stempel}`;
const angelegt = [];
const nachrichten = [];
let pruefungen = 0;
const gesamt = 33;

async function pruefe(name, fn) {
  await fn();
  pruefungen++;
  console.log('PASS  ' + name);
}

async function db(email, password) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

async function lesen(anfrage) {
  const { data, error } = await anfrage;
  if (error) throw error;
  return data;
}

async function seite(browser, email, pass, fehler) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  (globalThis.__seiten ||= []).push(p);
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => fehler.push(e.message));
  if (process.env.G155_NETZ) {
    p.on('requestfailed', (r) => console.error('NETZ-FEHL', r.method(), r.url().slice(0, 140), r.failure()?.errorText));
    p.on('response', (r) => r.status() >= 400 && console.error('NETZ', r.status(), r.request().method(), r.url().slice(0, 140)));
    p.on('console', (m) => m.type() === 'error' && console.error('KONSOLE', m.text().slice(0, 300)));
  }
  /*
   * Prüfgerüst: Die App-Webfassung läuft auf eigenem Metro-Port, der lokale
   * Medienserver (Website-Server, EXPO_PUBLIC_WEB_URL) auf einem anderen.
   * Ausgeliefert laufen beide unter einer Adresse bzw. nativ ohne CORS; hier
   * reicht der Prüfbrowser die Antworten mit CORS-Kopf durch.
   */
  const medien = process.env.EXPO_PUBLIC_WEB_URL || 'http://localhost:3200';
  const herkunft = new URL(APP).origin;
  await ctx.route(medien + '/**', async (route) => {
    const cors = {
      'access-control-allow-origin': herkunft,
      'access-control-allow-headers': 'authorization, content-type, x-client-info, apikey',
      'access-control-allow-methods': 'GET, POST, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    try {
      const antwort = await route.fetch();
      return await route.fulfill({ response: antwort, headers: { ...antwort.headers(), ...cors } });
    } catch {
      return route.abort().catch(() => {});
    }
  });
  await p.goto(APP, { waitUntil: 'load', timeout: 180000 });
  await p.getByText('E-Mail', { exact: true }).click();
  await p.locator('input[type=email]').fill(email);
  await p.locator('input[type=password]').fill(pass);
  await p.getByText('Anmelden', { exact: true }).click();
  await p.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
  return p;
}

function sql(befehl) {
  const { execFileSync } = require('node:child_process');
  const dbName = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
  execFileSync('docker', ['exec', dbName, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qc', befehl]);
}

function sqlWert(befehl) {
  const { execFileSync } = require('node:child_process');
  const dbName = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
  return execFileSync('docker', ['exec', dbName, 'psql', '-U', 'postgres', '-tAqc', befehl]).toString().trim();
}

async function storyAnsehen(p) {
  await p.reload({ waitUntil: 'load' });
  await p.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Home', { exact: true }).first().click();
  // Die eigene Kachel (Name „Deine Story“) öffnet die vorhandenen Storys.
  await p.getByText('Deine Story', { exact: true }).first().click();
  await p.waitForTimeout(1500);
}

const bild = (p, name) => p.screenshot({ path: path.join(ziel, name + '.png') });
const sichtbar = (loc) => loc.evaluateAll((l) => l.filter((e) => e.offsetParent !== null || e.getClientRects().length > 0).length);

async function eigenesProfil(p) {
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Profil', { exact: true }).first().click();
  await p.getByLabel('Erstellen', { exact: true }).waitFor();
}

async function veroeffentlichen(p, text, ki, ohneWahlProbieren = false) {
  await eigenesProfil(p);
  await p.getByLabel('Erstellen', { exact: true }).click();
  await p.getByText('Beitrag', { exact: true }).first().click();
  const [fc] = await Promise.all([
    p.waitForEvent('filechooser'),
    p.getByLabel('Aus der Galerie wählen', { exact: true }).click(),
  ]);
  await fc.setFiles(BILD);
  await p.getByText('Weiter zur Beschreibung', { exact: true }).click();
  await p.getByText('Mit KI erstellt oder verändert?', { exact: true }).waitFor();
  await p.locator('textarea').first().fill(text);
  if (ohneWahlProbieren) {
    // R1/4: ohne aktive Wahl kein Veröffentlichen, kein stilles „Nein“.
    await p.getByText('Veröffentlichen', { exact: true }).last().click();
    await p.getByText('Bitte wählen: Mit KI erstellt oder verändert?', { exact: true }).waitFor({ timeout: 8000 });
    await bild(p, '00-a-ohne-wahl-gesperrt');
    const [z0] = await lesen(globalThis.__A.from('posts').select('id').eq('description', text));
    assert.equal(z0, undefined, 'ohne Wahl gespeichert');
  }
  await p.getByLabel(ki ? 'Ja, als KI-generiert kennzeichnen' : 'Nein', { exact: true }).click();
  const vorher = await p.getByText('Beitrag veröffentlicht', { exact: true }).count();
  await p.getByText('Veröffentlichen', { exact: true }).last().click();
  await p.getByText('Neuer Beitrag', { exact: true }).waitFor({ state: 'detached', timeout: 60000 });
  const [z] = await lesen(globalThis.__A.from('posts').select('id').eq('description', text));
  assert.ok(z, 'Beitrag nicht gespeichert: ' + text + ' (Toasts vorher ' + vorher + ')');
}

/** Index des „Mehr“-Knopfs, der zu genau der Karte mit `text` gehört. */
/** Zur Karte mit `text` (kleinster Vorfahr mit genau einem „Mehr“): trägt sie ein Zeilenlabel? */
function labelAnKarte(p, text) {
  return p.evaluate((t) => {
    const mehr = [...document.querySelectorAll('[aria-label="Mehr"]')];
    for (const m of mehr) {
      let e = m;
      while (e && !(e.innerText || '').includes(t)) e = e.parentElement;
      if (e && e.querySelectorAll('[aria-label="Mehr"]').length === 1) return !!e.querySelector('[data-testid="ki-label"]');
    }
    return null;
  }, text);
}

function mehrAm(p, text) {
  return p.evaluate((t) => {
    const mehr = [...document.querySelectorAll('[aria-label="Mehr"]')];
    return mehr.findIndex((m) => {
      let e = m;
      while (e && !(e.innerText || '').includes(t)) e = e.parentElement;
      return !!e && e.querySelectorAll('[aria-label="Mehr"]').length === 1;
    });
  }, text);
}

async function feedKarte(p, text) {
  await p.reload({ waitUntil: 'load' });
  await p.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Home', { exact: true }).first().click();
  await p.getByText(text, { exact: false }).first().waitFor({ timeout: 30000 });
}

/** Knopf mit `label` in genau der Karte mit `text`. */
async function knopfAn(p, text, label) {
  const i = await p.evaluate(({ t, l }) => {
    const alle = [...document.querySelectorAll(`[aria-label="${l}"]`)];
    return alle.findIndex((m) => {
      let e = m;
      while (e && !(e.innerText || '').includes(t)) e = e.parentElement;
      return !!e && e.querySelectorAll(`[aria-label="${l}"]`).length === 1;
    });
  }, { t: text, l: label });
  assert.ok(i >= 0, `${label} an „${text}“ nicht gefunden`);
  return p.locator(`[aria-label="${label}"]`).nth(i);
}

async function teilenInCommunity(p, text) {
  await feedKarte(p, text);
  await (await knopfAn(p, text, 'Beitrag senden')).click();
  await p.getByLabel('Community Design Systeme', { exact: true }).click();
  await p.getByLabel('Unterthema Allgemein', { exact: true }).click().catch(() => {});
  await p.getByLabel('Senden', { exact: true }).last().click();
  await p.waitForTimeout(2500);
}

async function fremdesProfil(p) {
  // Frisch laden: so zählt, was gespeichert ist, nicht ein Zwischenstand.
  await p.reload({ waitUntil: 'load' });
  await p.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Suche', { exact: true }).click();
  await p.getByPlaceholder('Suche nach Videos, Musik, Profilen, #Hashtags').click();
  await p.keyboard.type(k.pruefHandle.replace('@', ''));
  await p.getByText(k.pruefHandle, { exact: true }).click();
  await p.getByText('Beiträge', { exact: true }).first().waitFor();
  await p.waitForTimeout(2500);
}

async function main() {
  assert.match(process.env.SUPABASE_URL, /^http:\/\/(127\.0\.0\.1|localhost):/, 'nur gegen lokale Supabase');
  require('./_ki_belegung').pruefeBelegung('testbestand');
  await fs.mkdir(ziel, { recursive: true });
  const A = await db(k.pruef, PRUEFKONTO_PASS);
  const B = await db(k.partner, TESTKONTO_PASS);
  globalThis.__A = A;
  const a = k.pruefId;
  const browser = await chromium.launch({ args: ['--disable-background-networking', '--disable-features=LocalNetworkAccessChecks'] }); // sonst sperrt Chromium die lokale Supabase
  const fehler = [];
  try {
    // Ausgangslage: A hat keine KI-Beiträge (sonst wäre die Schwelle verfälscht).
    const alt = await lesen(A.from('posts').select('id').eq('user_id', a).eq('ki_generiert', true));
    assert.equal(alt.length, 0, 'Prüfkonto hat schon KI-Beiträge');

    // ---------- 5.1 / 5.2: Veröffentlichen als A über die Oberfläche ----------
    const pa = await seite(browser, k.pruef, PRUEFKONTO_PASS, fehler);
    await veroeffentlichen(pa, T_VGL, false, true);
    await pruefe('5.1 Ohne aktive Herkunftswahl wird nicht veröffentlicht (Hinweis, nichts gespeichert)', () => undefined);
    await veroeffentlichen(pa, T_KI, true);
    const [ki] = await lesen(A.from('posts').select('id, ki_generiert, ki_von').eq('user_id', a).eq('description', T_KI));
    const [vgl] = await lesen(A.from('posts').select('id, ki_generiert, ki_von').eq('user_id', a).eq('description', T_VGL));
    if (ki) angelegt.push(ki.id);
    if (vgl) angelegt.push(vgl.id);
    await pruefe('5.1 Pflichtauswahl gespeichert: KI-Beitrag ki_generiert, ki_von=autor', () =>
      assert.deepEqual([ki?.ki_generiert, ki?.ki_von], [true, 'autor']));
    await pruefe('5.2 Vergleichsbeitrag gespeichert ohne Label', () =>
      assert.deepEqual([vgl?.ki_generiert, vgl?.ki_von], [false, null]));

    // Nach Neuladen: eigene Vorschau zeigt genau eine KI-Kachel.
    await pa.reload({ waitUntil: 'load' });
    await pa.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
    await eigenesProfil(pa);
    await pa.waitForTimeout(2500);
    await bild(pa, '01-a-eigenes-raster-nach-neuladen');
    await pruefe('5.2 Nach Neuladen: eigenes Raster zeigt 1 KI-Kachel', async () =>
      assert.equal(await sichtbar(pa.getByTestId('ki-label-kachel')), 1));
    await pruefe('5.4 Kein Kontolabel bei 1 KI-Beitrag (eigene Ansicht)', async () =>
      assert.equal(await sichtbar(pa.getByTestId('ki-label-konto')), 0));

    // ---------- 5.2 Zweitkonto: Vorschau und Vollansicht ----------
    const pb = await seite(browser, k.partner, TESTKONTO_PASS, fehler);
    await fremdesProfil(pb);
    await bild(pb, '02-b-fremdes-profil-raster');
    await pruefe('5.2 Zweitkonto: Vorschau (Profilraster) zeigt genau 1 KI-Kachel', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-kachel')), 1));
    await pruefe('5.4 Zweitkonto: kein Kontolabel bei 1 KI-Beitrag', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-konto')), 0));
    // Die Kachel mit dem KI-Zeichen öffnen (Vollansicht des KI-Beitrags).
    await pb.getByTestId('ki-label-kachel').first().locator('..').click();
    await pb.getByText(T_KI, { exact: false }).first().waitFor();
    await pb.waitForTimeout(1500);
    await bild(pb, '03-b-vollansicht-ki');
    await pruefe('5.2 Zweitkonto: Vollansicht KI-Beitrag zeigt „KI-generiert“', async () => {
      // R1/11: genau die Karte dieses Beitrags (eigener „Mehr“-Knopf) trägt das Label.
      assert.equal(await labelAnKarte(pb, T_KI), true);
    });
    await pruefe('5.2 Zweitkonto: Vergleichsbeitrag in der Vollansicht ohne Label', async () => {
      await pb.getByText(T_VGL, { exact: false }).first().scrollIntoViewIfNeeded();
      await pb.waitForTimeout(800);
      assert.equal(await labelAnKarte(pb, T_VGL), false);
    });

    // R1/7: Suche — Treffer-Kachel des KI-Beitrags trägt das Zeichen, die des Vergleichs nicht.
    await pb.reload({ waitUntil: 'load' });
    await pb.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
    await pb.getByText('Videos', { exact: true }).click();
    await pb.getByLabel('Suche', { exact: true }).click();
    await pb.getByPlaceholder('Suche nach Videos, Musik, Profilen, #Hashtags').click();
    await pb.keyboard.type(`G15-5 KI ${stempel}`);
    await pb.waitForTimeout(3000);
    await bild(pb, '03b-b-suche-ki');
    await pruefe('5.2 Suche: KI-Treffer zeigt KI-Zeichen', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-kachel')), 1));
    await pb.getByPlaceholder('Suche nach Videos, Musik, Profilen, #Hashtags').fill(`G15-5 Vergleich ${stempel}`);
    await pb.waitForTimeout(3000);
    await pruefe('5.2 Suche: Vergleichstreffer ohne KI-Zeichen', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-kachel')), 0));

    // ---------- 5.2 geteilter Beitrag (Community-Chat) ----------
    // R1/11: A teilt beide Beiträge über die Oberfläche (Feed → „Beitrag senden“ → Community).
    for (const t of [T_KI, T_VGL]) await teilenInCommunity(pa, t);
    const geteilt = await lesen(A.from('community_channel_messages').select('id, shared_post_id').eq('channel_id', KANAL).eq('sender_id', a).in('shared_post_id', [ki.id, vgl.id]));
    for (const m of geteilt) nachrichten.push(m.id);
    await pruefe('5.2 Teilen über die Oberfläche: beide Beiträge in der Community', () => assert.equal(geteilt.length, 2));
    await pb.getByText('Communitys', { exact: true }).click();
    await pb.getByText('Design Systeme', { exact: true }).first().click();
    await pb.getByText('# Allgemein', { exact: true }).first().click();
    await pb.getByTestId('geteilt-karte').first().waitFor();
    await pb.waitForTimeout(2000);
    await pb.locator('[data-testid="geteilt-karte"][aria-label*="KI-generiert"]').first().scrollIntoViewIfNeeded();
    await pb.waitForTimeout(800);
    await bild(pb, '04-b-geteilt-community');
    await pruefe('5.2 Zweitkonto: geteilter KI-Beitrag trägt Label, geteilter Vergleich nicht', async () => {
      const karten = await pb.getByTestId('geteilt-karte').evaluateAll((l) =>
        l.map((e) => ({ label: e.getAttribute('aria-label') || '', ki: !!e.querySelector('[data-testid="ki-label-kachel"]') })));
      // R1/11: Zuordnung über die Beschreibung, nicht über das Label selbst.
      const kiKarte = karten.filter((x) => x.label.includes(T_KI));
      const ohne = karten.filter((x) => x.label.includes(T_VGL));
      assert.ok(kiKarte.length === 1 && kiKarte[0].ki && kiKarte[0].label.includes('KI-generiert'), JSON.stringify(karten));
      assert.ok(ohne.length === 1 && !ohne[0].ki && !ohne[0].label.includes('KI-generiert'), JSON.stringify(karten));
    });

    // ---------- 5.4 Kontolabel ----------
    const kiNeu = async (t) => {
      const z = await lesen(A.from('posts').insert({ user_id: a, kind: 'post', description: t, ki_generiert: true }).select('id').single());
      angelegt.push(z.id);
      return z.id;
    };
    const zweiter = await kiNeu(`G15-5 KI zwei ${stempel}`);
    await fremdesProfil(pb);
    await bild(pb, '05-b-profil-2-ki');
    await pruefe('5.4 Knapp darunter (2 KI-Beiträge): kein Kontolabel', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-konto')), 0));
    await kiNeu(`G15-5 KI drei ${stempel}`);
    await fremdesProfil(pb);
    await bild(pb, '06-b-profil-3-ki-kontolabel');
    await pruefe('5.4 Bei Erreichen (3 KI-Beiträge): Zweitkonto sieht „KI-Konto“', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-konto')), 1));
    await pruefe('5.4 Kontolabel zusätzlich zum Beitragslabel (3 KI-Kacheln, 1 Vergleich ohne)', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-kachel')), 3));

    // 5.1 Berichtigen durch A über die Beitragsoptionen (Oberfläche).
    await pa.reload({ waitUntil: 'load' });
    await pa.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
    await pa.getByText('Videos', { exact: true }).click();
    await pa.getByLabel('Home', { exact: true }).first().click();
    await pa.getByText(T_KI, { exact: false }).first().waitFor({ timeout: 30000 }).catch(() => {});
    // Optionen am KI-Beitrag im Feed öffnen: „Mehr“ im Kopf der Karte mit T_KI.
    const kiKarte = await mehrAm(pa, T_KI);
    if (kiKarte < 0) {
      // Feed zeigt den Beitrag nicht → über die Profil-Vollansicht.
      await eigenesProfil(pa);
      await pa.getByLabel(/Beitrag \d+ öffnen/).nth(2).click();
      await pa.getByText(T_KI, { exact: false }).first().waitFor();
    }
    const mehrIndex = await mehrAm(pa, T_KI);
    assert.ok(mehrIndex >= 0, 'Mehr-Knopf am KI-Beitrag nicht gefunden');
    await pa.locator('[aria-label="Mehr"]').nth(mehrIndex).click();
    await pa.getByText('KI-Kennzeichnung entfernen', { exact: true }).waitFor();
    await bild(pa, '07-a-optionen-ki-entfernen');
    await pa.getByText('KI-Kennzeichnung entfernen', { exact: true }).click();
    await pa.getByText('KI-Kennzeichnung entfernt', { exact: true }).waitFor();
    const [nachher] = await lesen(A.from('posts').select('ki_generiert, ki_von').eq('id', ki.id));
    await pruefe('5.1 Autor berichtigt über Beitragsoptionen: Label entfernt (gespeichert)', () =>
      assert.deepEqual([nachher.ki_generiert, nachher.ki_von], [false, null]));

    await fremdesProfil(pb);
    await bild(pb, '08-b-profil-nach-wegfall');
    await pruefe('5.4 Nach Wegfall (2 von 3): Zweitkonto sieht kein Kontolabel mehr', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-konto')), 0));
    await pruefe('5.4 Beitragslabels bleiben unabhängig davon (2 KI-Kacheln)', async () =>
      assert.equal(await sichtbar(pb.getByTestId('ki-label-kachel')), 2));

    // 5.1 Moderationslabel: lokal als Moderation gesetzt (Definer-Weg in der
    // Probe 171 geprüft); A sieht den Hinweis statt Entfernen.
    // R1/5: B wird LOKAL Moderator und setzt das Label über die Oberfläche.
    // R2/6: Ausgangszustand merken und genau ihn wiederherstellen.
    globalThis.__vorher = sqlWert(`select (exists(select 1 from public.moderatoren where user_id='${k.partnerId}'))::text||'|'||coalesce((select geburtsdatum::text from public.konto_alter where user_id='${k.partnerId}'),'')`);
    sql(`insert into public.moderatoren(user_id) values('${k.partnerId}') on conflict do nothing;` +

      // ist_moderator() verlangt ein bekanntes Alter ab 18; lokal ist keins hinterlegt.
      `insert into public.konto_alter(user_id,geburtsdatum,land,mindestalter,status) values('${k.partnerId}','1990-01-01','DE',16,'frei') on conflict (user_id) do update set geburtsdatum=coalesce(public.konto_alter.geburtsdatum,excluded.geburtsdatum);`);
    globalThis.__modAn = true;
    await pruefe('5.1 B ist (lokal) Moderator', async () => assert.equal((await B.rpc('ist_moderator')).data, true));
    await sql(`update public.posts set ki_generiert=false, ki_von=null where id='${zweiter}'`);
    await fremdesProfil(pb);
    // Vollansicht über die (verbliebene) KI-Kachel öffnen; dort steht auch „KI zwei“.
    await pb.getByTestId('ki-label-kachel').first().locator('..').click();
    await pb.getByText(`G15-5 KI zwei ${stempel}`, { exact: false }).first().waitFor();
    await pb.getByText(`G15-5 KI zwei ${stempel}`, { exact: false }).first().scrollIntoViewIfNeeded();
    await (await knopfAn(pb, `G15-5 KI zwei ${stempel}`, 'Mehr')).click();
    await pb.getByText('Moderation: als KI-generiert kennzeichnen', { exact: true }).waitFor();
    await pb.waitForTimeout(800);
    await bild(pb, '09-b-moderation-option');
    await pb.getByText('Moderation: als KI-generiert kennzeichnen', { exact: true }).click();
    await pb.getByText('KI-Label gesetzt (Moderation)', { exact: true }).waitFor();
    const [modB] = await lesen(A.from('posts').select('ki_generiert, ki_von').eq('id', zweiter));
    await pruefe('5.1 Moderation setzt Label über die Oberfläche (ki_von=moderation)', () =>
      assert.deepEqual([modB.ki_generiert, modB.ki_von], [true, 'moderation']));
    await pb.waitForTimeout(1500);
    await pruefe('5.2 Nach Moderation: Karte zeigt das Label', async () =>
      assert.equal(await labelAnKarte(pb, `G15-5 KI zwei ${stempel}`), true));
    const { error: modFehler } = await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: zweiter, p_ki: false });
    await pruefe('5.1 Moderationslabel: Autor kann es nicht entfernen (Fehlermeldung)', () =>
      assert.match(modFehler?.message || '', /Moderation/));
    await eigenesProfil(pa);
    await pa.waitForTimeout(2000);
    // Kachel des zweiten KI-Beitrags (Reihenfolge: drei, zwei, KI(ohne), Vergleich …)
    await pa.getByLabel(/Beitrag 2 öffnen/).first().click();
    await pa.getByText(`G15-5 KI zwei ${stempel}`, { exact: false }).first().waitFor();
    const mi = await mehrAm(pa, `G15-5 KI zwei ${stempel}`);
    assert.ok(mi >= 0, 'Mehr-Knopf am Moderationsbeitrag nicht gefunden');
    await pa.locator('[aria-label="Mehr"]').nth(mi).click();
    await pa.getByText('KI-Kennzeichnung entfernen', { exact: true }).click();
    await pa.getByText(/Die Moderation hat diesen Beitrag/).first().waitFor();
    await bild(pa, '10-a-moderationslabel-hinweis');
    const [mod] = await lesen(A.from('posts').select('ki_generiert, ki_von').eq('id', zweiter));
    await pruefe('5.1 Oberfläche: Hinweis statt Entfernen, Label bleibt (moderation)', () =>
      assert.deepEqual([mod.ki_generiert, mod.ki_von], [true, 'moderation']));

    // R1/8: „Zu Story hinzufügen“ übernimmt das KI-Label.
    // Nur der über die Oberfläche angelegte Beitrag hat ein Bild; A kennzeichnet ihn wieder.
    const wieder = await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: ki.id, p_ki: true });
    if (wieder.error) throw wieder.error;
    await feedKarte(pa, T_KI);
    await (await knopfAn(pa, T_KI, 'Mehr')).click();
    await pa.getByText('Zu Story hinzufügen', { exact: true }).click();
    await pa.getByText('Zu deiner Story hinzugefügt', { exact: true }).waitFor();
    const storys = await lesen(A.from('stories').select('id, ki_generiert').eq('user_id', a).gte('created_at', new Date(Date.now() - 120000).toISOString()));
    for (const st of storys) globalThis.__storys = [...(globalThis.__storys || []), st.id];
    await pruefe('5.2 Story aus KI-Beitrag gespeichert mit KI-Label', () =>
      assert.ok(storys.length === 1 && storys[0].ki_generiert === true, JSON.stringify(storys)));
    await storyAnsehen(pa);
    await bild(pa, '11-a-story-ki-label');
    await pruefe('5.2 Story-Betrachter zeigt „KI-generiert“', async () =>
      assert.ok((await sichtbar(pa.getByTestId('ki-label'))) >= 1));
    await pa.keyboard.press('Escape').catch(() => {});

    // R2/2: Berichtigung am Beitrag zieht in die Story nach.
    await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: ki.id, p_ki: false });
    const [stNach] = await lesen(A.from('stories').select('ki_generiert').eq('id', storys[0].id));
    await pruefe('5.1 Berichtigung am Beitrag gilt auch für die Story', () => assert.equal(stNach.ki_generiert, false));

    // R2/4: Moderation bestätigt ein Autorenlabel; danach kann A es nicht entfernen.
    await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: ki.id, p_ki: true });
    await fremdesProfil(pb);
    await pb.getByTestId('ki-label-kachel').first().locator('..').click();
    await pb.getByText(T_KI, { exact: false }).first().waitFor();
    await pb.getByText(T_KI, { exact: false }).first().scrollIntoViewIfNeeded();
    await (await knopfAn(pb, T_KI, 'Mehr')).click();
    await pb.getByText('Moderation: KI-Label bestätigen', { exact: true }).click();
    await pb.getByText('KI-Label gesetzt (Moderation)', { exact: true }).waitFor();
    const [best] = await lesen(A.from('posts').select('ki_generiert, ki_von').eq('id', ki.id));
    const wegA = await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: ki.id, p_ki: false });
    await pruefe('5.1 Moderation bestätigt Autorenlabel; Autor kann es danach nicht entfernen', () => {
      assert.deepEqual([best.ki_generiert, best.ki_von], [true, 'moderation']);
      assert.match(wegA.error?.message || '', /Moderation/);
    });

    // R2/5: Ortsfoto fragt sichtbar nach der Herkunft; Schließen veröffentlicht nichts.
    const ortsfoto = async (wahl) => {
      await pa.reload({ waitUntil: 'load' });
      await pa.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
      await pa.getByText('Videos', { exact: true }).click();
      await pa.getByLabel('Suche', { exact: true }).click();
      await pa.getByPlaceholder('Suche nach Videos, Musik, Profilen, #Hashtags').fill('Zugspitze');
      await pa.getByText('Zugspitze', { exact: true }).first().click();
      await pa.waitForTimeout(1500);
      await pa.getByText('Zugspitze', { exact: true }).first().click();
      await pa.getByLabel('Foto hinzufügen', { exact: true }).click();
      const [fc] = await Promise.all([pa.waitForEvent('filechooser'), pa.getByLabel('Aus der Galerie wählen', { exact: true }).click()]);
      await fc.setFiles(BILD);
      await pa.getByText('Mit KI erstellt oder verändert?', { exact: true }).waitFor();
      await bild(pa, `12-a-ortsfoto-frage-${wahl}`);
      if (wahl === 'abbrechen') await pa.keyboard.press('Escape');
      else if (wahl === 'ja') {
        await pa.getByText('Ja, als KI-generiert kennzeichnen', { exact: true }).click();
        // R3/5: Meldung erst nach dem Speichern.
        await pa.getByText('Foto hinzugefügt', { exact: true }).first().waitFor({ timeout: 30000 });
      }
      await pa.waitForTimeout(6000);
      return lesen(A.from('posts').select('id, ki_generiert').eq('user_id', a).eq('description', 'Aufnahme an diesem Ort').gte('created_at', new Date(Date.now() - 60000).toISOString()));
    };
    const oAb = await ortsfoto('abbrechen');
    for (const o of oAb) angelegt.push(o.id); // R3/6: vor der Prüfung zum Aufräumen vormerken
    await pruefe('5.1 Ortsfoto: Schließen ohne Wahl veröffentlicht nichts', () => assert.equal(oAb.length, 0));
    const oJa = await ortsfoto('ja');
    for (const o of oJa) angelegt.push(o.id);
    await pruefe('5.1 Ortsfoto: „Ja“ speichert mit KI-Label', () => assert.ok(oJa.length === 1 && oJa[0].ki_generiert === true, JSON.stringify(oJa)));

    // Melden: Kategorie nennt nicht gekennzeichnete KI-Inhalte.
    await pruefe('5.1 Meldegrund „Falsche Informationen“ nennt KI ohne Kennzeichnung', () => {
      const M = require('../../gemeinsam/meldung');
      const kat = (M.KATEGORIEN || []).find((x) => x.key === 'falschinfo');
      assert.match(kat?.erklaerung || '', /KI-generierte Inhalte ohne KI-Kennzeichnung/);
    });
    await pruefe('Keine JavaScript-Fehler im Browser', () => assert.deepEqual(fehler, []));
    await pruefe('Prüfzahl vollständig', () => assert.equal(pruefungen, gesamt - 1));
  } catch (e) {
    console.error('FEHLER-URSACHE', e?.message || e);
    for (const [i, p] of (globalThis.__seiten || []).entries()) {
      await p.screenshot({ path: path.join(ziel, `fehler-${i}.png`) }).catch(() => {});
      console.error(`Seite ${i}:`, (await p.locator('body').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(-700));
    }
    throw e;
  } finally {
    if (nachrichten.length) await A.from('community_channel_messages').delete().in('id', nachrichten);
    if (globalThis.__storys?.length) await A.from('stories').delete().in('id', globalThis.__storys);
    if (globalThis.__modAn && globalThis.__vorher) {
      const [warMod, geb] = globalThis.__vorher.split('|');
      if (warMod !== 'true') sql(`delete from public.moderatoren where user_id='${k.partnerId}'`);
      if (!geb) sql(`update public.konto_alter set geburtsdatum=null where user_id='${k.partnerId}'`);
    }
    if (angelegt.length) {
      const { execFileSync } = require('node:child_process');
      const dbName = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
      // Auch neu hochgeladene Beiträge der Oberfläche (nach Text).
      execFileSync('docker', ['exec', dbName, 'psql', '-U', 'postgres', '-qc',
        `delete from public.posts where user_id='${a}' and (id in (${angelegt.map((x) => `'${x}'`).join(',')}) or description like 'G15-5 %${stempel}')`]);
    }
    await browser.close();
    console.log(`G15-5 App-Web: ${pruefungen}/${gesamt}`);
    if (pruefungen !== gesamt) process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
