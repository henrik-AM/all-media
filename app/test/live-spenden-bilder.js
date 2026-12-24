/**
 * Restpunkt Livespenden (Gegenprüfung 27.10.): die Website zeigt im laufenden
 * Livestream die Spendensumme wie die App (LivestreamScreen, Spende.liveText).
 * Host und Zuschauer sehen die vorgemerkte Summe.
 *
 * 1. Echte Express-Route GET /api/stream/:id/kommentare auf 127.0.0.1:3300,
 *    Datenbank nachgebaut (keine Live-RLS).
 * 2. Website im Browser mit Prüfattrappe auf derselben Adresse; Bild:
 *    app/test/ergebnisse-spende/live.png.
 * Kein Supabase, keine Anmeldung, keine Cloud-Medien.
 */
const { chromium } = require('playwright-core');
const assert = require('node:assert/strict');
const path = require('node:path');
const { attrappe, bestand } = require('./_attrappe');

(async () => {
  let n = 0, gesamt = 0;
  const test = async (name, f) => {
    gesamt++;
    await f();
    console.log(`OK ${++n} ${name}`);
  };

  // Nachgebaute Datenbank: Spenden je Beitrag, Kommentare über supabase-api.
  const spenden = [{ post_id: 'live-1', betrag_cent: 500 }, { post_id: 'live-1', betrag_cent: 250 }, { post_id: 'anders', betrag_cent: 9900 }];
  let spendenFehler = false;
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: 'host' } }, error: null }) },
    rpc: async (name, { p_post } = {}) => {
      if (name === 'konto_freigegeben') return { data: true, error: null };
      assert.equal(name, 'stream_spendenstand');
      if (spendenFehler) return { data: null, error: Error('Probe') };
      return { data: spenden.filter((z) => z.post_id === p_post).reduce((summe, z) => summe + z.betrag_cent, 0), error: null };
    },
  };
  const S = require('../../web/server/supabase');
  const altClient = S.clientFuer;
  S.clientFuer = (t) => (t === 'lokal-host' ? db : null);
  const api = require('../../web/server/supabase-api');
  const altKommentare = api.ladeStreamKommentare;
  api.ladeStreamKommentare = async () => [{ id: 'k1', name: 'Anna', text: 'Hallo' }];
  const app = require('../../web/server/app');
  const server = await new Promise((ja, nein) => { const s = app.listen(3300, '127.0.0.1', () => ja(s)); s.on('error', nein); });
  const browser = await chromium.launch();
  try {
    const hole = (id) => fetch(`http://127.0.0.1:3300/api/stream/${id}/kommentare`, { headers: { Authorization: 'Bearer lokal-host' } }).then((r) => r.json());
    await test('Route liefert Spendensumme des Streams in Cent (nur dieser Beitrag)', async () => {
      const r = await hole('live-1');
      assert.equal(r.ok, true);
      assert.equal(r.spendenCent, 750);
      assert.equal(r.kommentare.length, 1);
    });
    await test('Spenden nicht lesbar → Kommentare kommen trotzdem, Summe null', async () => {
      spendenFehler = true;
      const r = await hole('live-1');
      spendenFehler = false;
      assert.equal(r.kommentare.length, 1);
      assert.equal(r.spendenCent, null);
    });

    const page = await browser.newPage({ viewport: { width: 430, height: 932 } });
    page.setDefaultTimeout(8000);
    await page.route('**/*', (r) => (new URL(r.request().url()).origin === 'http://127.0.0.1:3300' ? r.continue() : r.abort()));
    let cent = 0, abrufe = 0;
    await attrappe(page, bestand({
      clips: [{ id: 'live-1', userId: 'u-anna', art: 'live', duration: '0:55', title: 'Prüf-Livestream', zuschauer: 2 }],
    }), {
      '/api/stream/start': { ok: true, id: 'live-1' },
      '/api/stream/live-1/kommentare': () => { abrufe++; return { ok: true, kommentare: [{ id: 'k1', name: 'Anna', text: 'Hallo' }], spendenCent: cent }; },
    });
    const fehler = [];
    page.on('pageerror', (e) => fehler.push(e.message));
    await page.goto('http://127.0.0.1:3300/');
    await page.waitForFunction(() => typeof window.openLivestream === 'function' && window.Spende);
    await page.evaluate(() => window.openLivestream());
    const feld = page.locator('#liveSpenden');

    await test('Ohne Spende bleibt die Zeile verborgen (wie App: spenden > 0)', async () => {
      await page.waitForFunction(() => document.querySelector('#liveSpalte')?.textContent.includes('Hallo'));
      assert.equal(await feld.isHidden(), true);
    });
    await test('Nach Spende: „7,50 € vorgemerkt · nicht bezahlt" sichtbar, Text aus gemeinsam/spende.js', async () => {
      cent = 750;
      await feld.waitFor({ state: 'visible', timeout: 6000 });
      const text = (await feld.textContent()).trim();
      assert.equal(text, await page.evaluate(() => Spende.liveText(750)));
      assert.equal(text, '7,50 € vorgemerkt · nicht bezahlt');
      assert.ok(abrufe >= 2);
    });
    await page.screenshot({ animations: 'disabled', path: path.join(__dirname, 'ergebnisse-spende/live.png') });
    await test('Summe null (nicht lesbar) behält den letzten Stand wie die App', async () => {
      cent = null;
      const vorher = abrufe;
      await page.waitForTimeout(4500);
      assert.ok(abrufe > vorher);
      assert.equal((await feld.textContent()).trim(), '7,50 € vorgemerkt · nicht bezahlt');
      assert.equal(await feld.isVisible(), true);
    });
    await test('Zuschauer sehen die DB-Summe im laufenden Video', async () => {
      cent = 750;
      await page.reload();
      await page.waitForFunction(() => state.clips.some((c) => c.id === 'live-1'));
      await page.evaluate(() => openClip('live-1'));
      const summe = page.locator('#clipLiveSpenden');
      await summe.waitFor({ state: 'visible' });
      assert.equal((await summe.textContent()).trim(), '7,50 € vorgemerkt · nicht bezahlt');
      if (process.env.PAKET3_ZUSCHAUERBILD) await page.screenshot({ animations: 'disabled', path: process.env.PAKET3_ZUSCHAUERBILD });
    });
    await test('Überholte Antwort dreht die Summe nicht zurück', async () => {
      // Der nächste Abruf hängt 6 s mit 7,50 €, der übernächste kommt sofort mit 9,50 €.
      let n = 0;
      await page.route('**/api/stream/live-1/kommentare', async (r) => {
        const alt = ++n === 1;
        if (alt) await new Promise((f) => setTimeout(f, 6000));
        await r.fulfill({ json: { ok: true, kommentare: [], spendenCent: alt ? 750 : 950 } });
      });
      const summe = page.locator('#clipLiveSpenden');
      await summe.filter({ hasText: '9,50 €' }).waitFor({ timeout: 15000 });
      const ende = Date.now() + 5000;
      while (Date.now() < ende) {
        assert.match(await summe.textContent(), /9,50 €/);
        await page.waitForTimeout(100);
      }
      assert.ok(n >= 2);
      await page.unroute('**/api/stream/live-1/kommentare');
    });
    await test('Stream A per Escape geschlossen: seine Uhr schreibt nicht in Stream B', async () => {
      const abrufeJe = { 'live-1': 0, 'live-2': 0 };
      await page.route('**/api/stream/*/kommentare', (r) => {
        const id = r.request().url().split('/').at(-2);
        abrufeJe[id]++;
        return r.fulfill({ json: { ok: true, kommentare: [], spendenCent: id === 'live-1' ? 9900 : 100 } });
      });
      await page.evaluate(() => {
        state.clips.push({ ...state.clips.find((c) => c.id === 'live-1'), id: 'live-2' });
        openClip('live-1');
      });
      const summe = page.locator('#clipLiveSpenden');
      await summe.filter({ hasText: '99 €' }).waitFor();
      await page.keyboard.press('Escape');
      await page.evaluate(() => openClip('live-2'));
      const vorher = abrufeJe['live-1'];
      const ende = Date.now() + 9000;
      await summe.filter({ hasText: /^1 €/ }).waitFor();
      while (Date.now() < ende) {
        assert.match(await summe.textContent(), /^\s*1 €/);
        await page.waitForTimeout(50);
      }
      assert.equal(abrufeJe['live-1'], vorher);
      assert.ok(abrufeJe['live-2'] >= 2);
      await page.unroute('**/api/stream/*/kommentare');
    });
    await test('Keine Seitenfehler', async () => assert.deepEqual(fehler, []));
  } finally {
    await browser.close();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    S.clientFuer = altClient;
    api.ladeStreamKommentare = altKommentare;
  }
  console.log(`${n}/${gesamt} Prüfungen bestanden`);
})().catch((e) => {
  console.error('FEHL', e.message);
  process.exit(1);
});
