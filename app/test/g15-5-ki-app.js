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
const gesamt = 20;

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

const bild = (p, name) => p.screenshot({ path: path.join(ziel, name + '.png') });
const sichtbar = (loc) => loc.evaluateAll((l) => l.filter((e) => e.offsetParent !== null || e.getClientRects().length > 0).length);

async function eigenesProfil(p) {
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Profil', { exact: true }).first().click();
  await p.getByLabel('Erstellen', { exact: true }).waitFor();
}

async function veroeffentlichen(p, text, ki) {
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
  if (ki) await p.getByLabel('Ja, als KI-generiert kennzeichnen', { exact: true }).click();
  const vorher = await p.getByText('Beitrag veröffentlicht', { exact: true }).count();
  await p.getByText('Veröffentlichen', { exact: true }).last().click();
  await p.getByText('Neuer Beitrag', { exact: true }).waitFor({ state: 'detached', timeout: 60000 });
  const [z] = await lesen(globalThis.__A.from('posts').select('id').eq('description', text));
  assert.ok(z, 'Beitrag nicht gespeichert: ' + text + ' (Toasts vorher ' + vorher + ')');
}

/** Index des „Mehr“-Knopfs, der zu genau der Karte mit `text` gehört. */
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
  const browser = await chromium.launch();
  const fehler = [];
  try {
    // Ausgangslage: A hat keine KI-Beiträge (sonst wäre die Schwelle verfälscht).
    const alt = await lesen(A.from('posts').select('id').eq('user_id', a).eq('ki_generiert', true));
    assert.equal(alt.length, 0, 'Prüfkonto hat schon KI-Beiträge');

    // ---------- 5.1 / 5.2: Veröffentlichen als A über die Oberfläche ----------
    const pa = await seite(browser, k.pruef, PRUEFKONTO_PASS, fehler);
    await veroeffentlichen(pa, T_VGL, false);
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
      const karte = pb.locator('div').filter({ hasText: T_KI }).filter({ has: pb.getByTestId('ki-label') });
      assert.ok((await karte.count()) > 0);
    });
    await pruefe('5.2 Zweitkonto: Vergleichsbeitrag in der Vollansicht ohne Label', async () => {
      const zeilen = await pb.evaluate(({ tKi, tVgl }) => {
        const labels = [...document.querySelectorAll('[data-testid="ki-label"]')];
        // Zu jedem Label den nächsten Vorfahren mit einem der Texte finden.
        const zu = labels.map((l) => {
          let e = l;
          while (e && !(e.innerText || '').includes(tKi) && !(e.innerText || '').includes(tVgl)) e = e.parentElement;
          if (!e) return 'keiner';
          const t = e.innerText;
          return t.includes(tKi) && t.includes(tVgl) ? 'beide' : t.includes(tKi) ? 'ki' : 'vergleich';
        });
        return zu;
      }, { tKi: T_KI, tVgl: T_VGL });
      assert.ok(!zeilen.includes('vergleich'), 'Label am Vergleichsbeitrag: ' + JSON.stringify(zeilen));
    });

    // ---------- 5.2 geteilter Beitrag (Community-Chat) ----------
    for (const id of [ki.id, vgl.id]) {
      const m = await lesen(A.from('community_channel_messages')
        .insert({ channel_id: KANAL, sender_id: a, text: id === ki.id ? 'geteilt ki' : 'geteilt vergleich', shared_post_id: id })
        .select('id').single());
      nachrichten.push(m.id);
    }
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
      const kiKarte = karten.filter((x) => x.label.includes('KI-generiert'));
      const ohne = karten.filter((x) => !x.label.includes('KI-generiert'));
      assert.ok(kiKarte.length >= 1 && kiKarte.every((x) => x.ki), JSON.stringify(karten));
      assert.ok(ohne.length >= 1 && ohne.every((x) => !x.ki), JSON.stringify(karten));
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
    const { execFileSync } = require('node:child_process');
    const dbName = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
    execFileSync('docker', ['exec', dbName, 'psql', '-U', 'postgres', '-qc',
      `update public.posts set ki_generiert=true, ki_von='moderation' where id='${zweiter}'`]);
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
    await bild(pa, '09-a-moderationslabel-hinweis');
    const [mod] = await lesen(A.from('posts').select('ki_generiert, ki_von').eq('id', zweiter));
    await pruefe('5.1 Oberfläche: Hinweis statt Entfernen, Label bleibt (moderation)', () =>
      assert.deepEqual([mod.ki_generiert, mod.ki_von], [true, 'moderation']));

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
