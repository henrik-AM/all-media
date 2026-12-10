/** Browser-Abnahme mit zwei belegten Prüfkonten und echter Positionssimulation. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { konten } = require('./_kontenpool');
const { tokenHolen } = require('./_anmelden');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');
const { frage, aufraeumen } = require('./_aufraeumen');
const { testpaarSichern, testpaarLoesen } = require('./_testpaar');

const basis = process.env.ZIEL || 'http://localhost:3000';
const belege = process.env.BELEGE;
const { partner, partnerId, pruef, pruefId } = konten();
const marke = `Prüfung E16-6 ${Date.now()}`;
const start = { latitude: 50.101, longitude: 8.601 };
const bewegt = { latitude: 50.102, longitude: 8.602 };
const nachStopp = { latitude: 50.103, longitude: 8.603 };
let anzahl = 0;

async function pruefe(name, ausfuehren) {
  await ausfuehren();
  console.log(`OK ${++anzahl} · ${name}`);
}
async function anmelden(browser, mail, passwort) {
  const kontext = await browser.newContext({
    viewport: { width: 430, height: 932 },
    permissions: ['geolocation'],
    geolocation: start,
  });
  const seite = await kontext.newPage();
  seite.setDefaultTimeout(22000);
  const { access_token, refresh_token } = await tokenHolen(mail, passwort);
  await seite.goto(basis);
  await seite.waitForFunction(() => window.Anmeldung?.client?.());
  const fehler = await seite.evaluate(async (sitzung) => {
    const { error } = await window.Anmeldung.client().auth.setSession(sitzung);
    return error?.message;
  }, { access_token, refresh_token });
  assert.equal(fehler, undefined);
  await seite.reload();
  await seite.waitForFunction(() => !!window.Anmeldung.nutzer()?.id && state.chats.length > 0);
  return { kontext, seite };
}
async function bild(seite, datei) {
  if (!belege) return;
  fs.mkdirSync(belege, { recursive: true });
  await seite.screenshot({ path: path.join(belege, datei + '.png'), animations: 'disabled' });
}
const api = (seite, pfad, daten) => seite.evaluate(({ pfad, daten }) => window.api(pfad, daten), { pfad, daten });
const lesen = (seite, pfad) => seite.evaluate(async (url) => (await fetch(url)).json(), pfad);

async function main() {
  const browser = await chromium.launch();
  let beitragId;
  let vorher;
  try {
    const chat = await testpaarSichern();
    vorher = await frage(`select stufe from public.visibility_settings where user_id = '${partnerId}' and bereich = 'standort'`);
    await frage(`insert into public.visibility_settings (user_id, bereich, stufe)
      values ('${partnerId}', 'standort', 'alle')
      on conflict (user_id, bereich) do update set stufe = excluded.stufe`);
    const a = await anmelden(browser, partner, TESTKONTO_PASS);
    const b = await anmelden(browser, pruef, PRUEFKONTO_PASS);
    assert.equal(await a.seite.evaluate(() => window.Anmeldung.nutzer()?.id), partnerId);
    assert.equal(await b.seite.evaluate(() => window.Anmeldung.nutzer()?.id), pruefId);

    const post = await api(b.seite, '/api/eigene/beitrag', { beschreibung: marke });
    assert.ok(post.beitrag?.id, JSON.stringify(post));
    beitragId = post.beitrag.id;
    const kommentarPfad = `/api/comments/${beitragId}`;
    const eigener = await api(a.seite, kommentarPfad, { text: marke + ' von A' });
    const fremder = await api(b.seite, kommentarPfad, { text: marke + ' von B', antwortAuf: eigener.id });
    assert.ok(eigener.id && fremder.id, JSON.stringify([eigener, fremder]));
    const kommentar = a.seite.getByRole('button', { name: new RegExp(`Kommentar löschen:.*${marke} von A`) });
    await pruefe('B sieht A vor dem Löschen', async () => {
      await b.seite.evaluate((id) => openComments(id), beitragId);
      await b.seite.locator(`[data-msgid="${eigener.id}"]`).waitFor();
    });
    await pruefe('A kann den fremden Kommentar nicht löschen', async () => {
      assert.equal((await api(a.seite, `/api/kommentare/${fremder.id}/loeschen`)).ok, false);
      assert.ok((await lesen(b.seite, kommentarPfad)).some((k) => k.id === fremder.id));
    });
    await pruefe('A löscht im Blatt Meine Kommentare', async () => {
      await a.seite.evaluate(() => {
        state.area = 'settings';
        renderSettings();
        return openEinstellung({ label: 'Meine Kommentare', liste: 'kommentiert' });
      });
      await kommentar.click();
      await a.seite.getByRole('dialog', { name: 'Kommentar löschen?' }).waitFor();
      await bild(a.seite, 'web-01-kommentar-bestaetigen');
      await a.seite.getByRole('button', { name: 'Löschen', exact: true }).click();
      await kommentar.waitFor({ state: 'detached' });
    });
    await pruefe('Nach Neuladen sieht B nur noch den eigenen Kommentar', async () => {
      await b.seite.reload();
      await b.seite.waitForFunction(() => !!window.Anmeldung.nutzer()?.id && state.chats.length > 0);
      await b.seite.evaluate((id) => openComments(id), beitragId);
      await b.seite.locator(`[data-msgid="${fremder.id}"]`).waitFor();
      assert.equal((await lesen(b.seite, kommentarPfad)).find((k) => k.id === fremder.id)?.antwortAuf, null);
      assert.equal(await b.seite.locator(`[data-msgid="${eigener.id}"]`).count(), 0);
      await bild(b.seite, 'web-02-kommentar-nach-neuladen');
    });

    for (const { seite } of [a, b]) {
      if (await seite.locator('.sheet-backdrop').count()) await seite.mouse.click(5, 5);
      await seite.evaluate((id) => openChat(id), chat);
      await seite.locator('#attach').waitFor();
    }
    await pruefe('Start im Anhang-Menü A, echte erste Browserposition bei B', async () => {
      await a.seite.locator('#attach').click();
      await a.seite.getByRole('button', { name: 'Live-Standort teilen' }).click();
      await a.seite.getByRole('button', { name: '15 Minuten' }).click();
      await b.seite.waitForFunction(() => document.querySelector('[data-live-position]')?.textContent === '50.10100, 8.60100');
      await bild(b.seite, 'web-03-erste-position');
    });
    await pruefe('B erhält bei Bewegung automatisch die neue Position', async () => {
      await a.kontext.setGeolocation(bewegt);
      try {
        await b.seite.waitForFunction(() => document.querySelector('[data-live-position]')?.textContent === '50.10200, 8.60200');
      } catch (e) {
        const sender = await a.seite.evaluate(() => [document.visibilityState, document.querySelector('.live-standort')?.textContent.trim()]);
        const empfaenger = await lesen(b.seite, `/api/chats/${chat}/live-standort`);
        throw new Error(`${e.message} · Sender ${JSON.stringify(sender)} · Empfang ${JSON.stringify(empfaenger)}`);
      }
      await bild(b.seite, 'web-04-position-nach-bewegung');
    });
    await pruefe('Stopp im Chat A entfernt die Position bei B', async () => {
      await a.seite.getByRole('button', { name: 'Teilen beenden' }).click();
      await b.seite.locator('[data-live-position]').waitFor({ state: 'detached' });
    });
    await pruefe('Erneute simulierte Bewegung nach dem Stopp erreicht B nicht', async () => {
      await a.kontext.setGeolocation(nachStopp);
      await b.seite.waitForTimeout(10000);
      assert.equal(await b.seite.locator('[data-live-position]').count(), 0);
      assert.equal((await lesen(b.seite, `/api/chats/${chat}/live-standort`)).standort, null);
      await bild(b.seite, 'web-05-position-nach-stopp');
    });
    await pruefe('Kontowechsel beendet die Freigabe mit dem bisherigen Konto', async () => {
      const zweitkonto = await tokenHolen(pruef, PRUEFKONTO_PASS);
      await a.seite.evaluate(async ({ access_token, refresh_token }) => {
        await window.Anmeldung.client().auth.setSession({ access_token, refresh_token });
      }, zweitkonto);
      assert.equal((await a.seite.evaluate((id) => window.Anmeldung.wechseln(id), partnerId)).ok, true);
      await a.seite.reload();
      await a.seite.waitForFunction(() => !!window.Anmeldung.nutzer()?.id && state.chats.length > 0);
      await a.seite.evaluate((id) => openChat(id), chat);
      await a.seite.locator('#attach').click();
      await a.seite.getByRole('button', { name: 'Live-Standort teilen' }).click();
      await a.seite.getByRole('button', { name: '15 Minuten' }).click();
      await b.seite.locator('[data-live-position]').waitFor();
      assert.equal((await a.seite.evaluate((id) => window.Anmeldung.wechseln(id), pruefId)).ok, true);
      assert.equal((await lesen(b.seite, `/api/chats/${chat}/live-standort`)).standort, null);
    });
    console.log(`${anzahl} von 9 Prüfungen bestanden`);
  } finally {
    await browser.close();
    if (beitragId) await frage(`delete from public.posts where id = '${beitragId}' and user_id = '${pruefId}'`);
    if (vorher) {
      await frage(`delete from public.visibility_settings where user_id = '${partnerId}' and bereich = 'standort'`);
      if (vorher[0]) await frage(`insert into public.visibility_settings (user_id, bereich, stufe)
        values ('${partnerId}', 'standort', '${vorher[0].stufe}')`);
    }
    await testpaarLoesen();
    await aufraeumen();
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
