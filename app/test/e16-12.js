const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const { konten } = require('./_kontenpool');
const { praesenzText } = require('../../gemeinsam/sichtbarkeit');
const { seiteAnmelden, pruefAnmelden } = require('./_anmelden');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');

const paar = konten();
const bilder = path.resolve(__dirname, '../../pruefstand/e16-12/web');
const basis = process.env.AM_URL;
let anzahl = 0;

async function pruefe(name, ablauf) {
  await ablauf();
  console.log(`PASS ${++anzahl} · ${name}`);
}

async function daten(anfrage) {
  const { data, error } = await anfrage;
  if (error) throw error;
  return data;
}

async function client(email, password) {
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } });
  await daten(pruefAnmelden(db, { email, password }));
  return db;
}

async function main() {
  assert.match(process.env.SUPABASE_URL, /^http:\/\/(127\.0\.0\.1|localhost):/, 'Nur lokale Supabase');
  assert.match(basis, /^http:\/\/(127\.0\.0\.1|localhost):/, 'Nur lokale Website');
  const a = await client(paar.pruef, PRUEFKONTO_PASS);
  const b = await client(paar.partner, TESTKONTO_PASS);
  const id = paar.pruefId;
  await pruefe('Aktiv und Beschäftigt lassen den tatsächlichen letzten Online-Zeitpunkt erkennbar', async () => {
    const jetzt = Date.parse('2026-12-13T12:00:00Z');
    const online = '2026-12-13T11:59:00Z';
    const offline = '2026-12-13T11:40:00Z';
    assert.equal(praesenzText(online, 'Aktiv', jetzt), 'Aktiv');
    assert.equal(praesenzText(online, 'Beschäftigt', jetzt), 'Beschäftigt');
    assert.equal(praesenzText(offline, 'Aktiv', jetzt), 'zuletzt online vor 20 Min.');
    assert.equal(praesenzText(offline, 'Beschäftigt', jetzt), 'Beschäftigt · zuletzt online vor 20 Min.');
    assert.equal(praesenzText(offline, null, jetzt), 'zuletzt online vor 20 Min.');
    assert.equal(praesenzText(null, null, jetzt), '');
  });
  const bestand = [
    ['user_settings', 'user_id,schluessel,wert', 'schluessel', ['nutzerstatus', 'profilbanner']],
    ['visibility_settings', 'user_id,bereich,stufe', 'bereich', ['nutzerstatus', 'onlinestatus']],
    ['visibility_exceptions', 'user_id,bereich,liste,target_id', 'bereich', ['nutzerstatus']],
  ];
  const vorher = await Promise.all(bestand.map(([tabelle, spalten, feld, werte]) =>
    daten(a.from(tabelle).select(spalten).eq('user_id', id).in(feld, werte))));
  const browser = await chromium.launch();
  const folge = { follower_id: id, followee_id: paar.partnerId };
  const folgeFiltern = (anfrage) => anfrage.eq('follower_id', id).eq('followee_id', paar.partnerId);
  let folgeAngelegt = false;
  let drittesKonto;
  const verwaltung = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } });
  try {
    const email = `e16-12-${randomUUID()}@example.test`;
    const passwort = `${randomUUID()}A!b9`;
    const { user } = await daten(verwaltung.auth.admin.createUser({
      email, password: passwort, email_confirm: true, user_metadata: { geburtsdatum: '1990-01-01' },
    }));
    drittesKonto = user.id;
    const c = await client(email, passwort);
    if (!await daten(folgeFiltern(a.from('follows').select('followee_id')).maybeSingle())) {
      await daten(a.from('follows').insert(folge));
      folgeAngelegt = true;
    }
    await fs.mkdir(bilder, { recursive: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(15000);
    await page.goto(basis);
    const anmeldung = await seiteAnmelden(page, paar.pruef, PRUEFKONTO_PASS);
    assert.equal(anmeldung.ok, true, anmeldung.fehler);
    await page.reload();
    const einstellungen = () => page.locator('[data-area="settings"]').click();
    const punkt = (label, abschnitt = 'videos') => page.locator(`[data-setting="${label}"][data-abschnitt="${abschnitt}"]`);
    const blatt = () => page.locator('.sheet').last();
    const schliessen = () => blatt().locator('.sheet__x').click();
    const bild = (datei) => page.screenshot({ path: path.join(bilder, `${datei}.png`), animations: 'disabled' });
    const speichern = async (ausloeser, url) => {
      const [antwort] = await Promise.all([
        page.waitForResponse((response) => response.url().endsWith(url) && response.request().method() === 'POST'),
        ausloeser.click(),
      ]);
      assert.equal(antwort.ok(), true, url);
    };
    await einstellungen();
    await pruefe('Beide Nutzerstatus-Zugänge und kein separater Offline-Punkt', async () => {
      assert.equal(await punkt('Nutzerstatus').count(), 1);
      assert.equal(await punkt('Nutzerstatus', 'communitys').count(), 1);
      assert.equal(await page.locator('[data-setting^="Immer offline"]').count(), 0);
    });
    await pruefe('Beschäftigt und Alle aus der Einstellung gespeichert', async () => {
      await daten(a.from('visibility_settings').upsert({ user_id: id, bereich: 'onlinestatus', stufe: 'alle' }));
      await daten(a.rpc('hier_bin_ich'));
      await punkt('Nutzerstatus').click();
      await speichern(blatt().locator('[data-nutzerstatus="Beschäftigt"]'), '/api/einstellungen/nutzerstatus');
      await speichern(blatt().locator('[data-stufe="alle"]'), '/api/sichtbarkeit/nutzerstatus');
      await bild('nutzerstatus');
      assert.equal((await daten(b.rpc('praesenz_mit_status', { profil: id }).single())).status, 'Beschäftigt');
    });
    await pruefe('Neuladen und Communitys zeigen den gespeicherten Nutzerstatus', async () => {
      await page.reload();
      await einstellungen();
      await punkt('Nutzerstatus', 'communitys').click();
      await blatt().locator('[data-nutzerstatus="Beschäftigt"][aria-checked="true"]').waitFor();
      await blatt().locator('[data-stufe="alle"][aria-checked="true"]').waitFor();
    });
    await pruefe('Alle bis auf nimmt das Partnerkonto aus, ohne den Zeitstempel auszublenden', async () => {
      await speichern(blatt().locator('[data-stufe="alle_bis_auf"]'), '/api/sichtbarkeit/nutzerstatus');
      await speichern(blatt().locator(`[data-ausnahme="${paar.partnerId}"]`), `/api/sichtbarkeit/nutzerstatus/ausnahme/${paar.partnerId}`);
      const stand = await daten(b.rpc('praesenz_mit_status', { profil: id }).single());
      assert.equal(stand.status, null);
      assert.ok(stand.zuletzt);
      assert.equal((await daten(c.rpc('praesenz_mit_status', { profil: id }).single())).status, 'Beschäftigt');
    });
    await pruefe('Niemand bis auf und Unsichtbar entziehen dem Partner den Status samt Zeitstempel', async () => {
      await speichern(blatt().locator('[data-stufe="niemand_bis_auf"]'), '/api/sichtbarkeit/nutzerstatus');
      await speichern(blatt().locator(`[data-ausnahme="${paar.partnerId}"]`), `/api/sichtbarkeit/nutzerstatus/ausnahme/${paar.partnerId}`);
      await speichern(blatt().locator('[data-nutzerstatus="Unsichtbar"]'), '/api/einstellungen/nutzerstatus');
      assert.equal(await daten(b.rpc('praesenz_mit_status', { profil: id }).maybeSingle()), null);
      assert.equal(await daten(b.from('presence').select('last_seen').eq('user_id', id).maybeSingle()), null);
    });
    await pruefe('Niemand hebt den manuellen Status für das Partnerkonto wieder auf', async () => {
      await speichern(blatt().locator('[data-stufe="niemand"]'), '/api/sichtbarkeit/nutzerstatus');
      const stand = await daten(b.rpc('praesenz_mit_status', { profil: id }).single());
      assert.ok(stand.zuletzt);
      assert.equal(stand.status, null);
      await blatt().getByText(/Der gewählte Status gilt für niemanden/).waitFor();
      await bild('nutzerstatus-ohne-zielgruppe');
      await schliessen();
      await punkt('Nutzerstatus', 'communitys').getByText('Unsichtbar · für niemanden').waitFor();
    });
    await pruefe('Info-i erklärt die Profilbanner-Optionen im Videos-Abschnitt', async () => {
      await punkt('Profilbanner').getByRole('button', { name: 'Was bedeutet Profilbanner?' }).click();
      await blatt().getByText(/Ein Profilbanner gestaltet/).waitFor();
      await bild('profilbanner-info');
      await schliessen();
    });
    await pruefe('Farbverlauf wird gespeichert und erscheint im eigenen Videos-Profil', async () => {
      await punkt('Profilbanner').click();
      await speichern(blatt().getByRole('radio', { name: 'Farbverlauf' }), '/api/einstellungen/profilbanner');
      await page.evaluate(() => renderVideoProfile());
      await page.getByTestId('profilbanner').waitFor();
      await bild('profilbanner-farbverlauf');
    });
    await pruefe('Fremde Profilbanner beachten Privatsphäre, Bilderfreigabe und Blockierungen', async () => {
      const profil = drittesKonto;
      const banner = () => daten(a.rpc('videos_profilbanner', { profil }));
      const speichern = (wert) => daten(c.from('user_settings').upsert({ user_id: profil, schluessel: 'profilbanner', wert }));
      const privat = (wert) => daten(c.from('profiles').update({ privat: wert }).eq('id', profil));
      await speichern('Farbverlauf');
      assert.equal(await banner(), 'Farbverlauf');
      await privat(true);
      assert.equal(await banner(), null);
      await privat(false);
      for (const [db, eigner, ziel] of [[a, id, profil], [c, profil, id]]) {
        await daten(db.from('blocks').insert({ user_id: eigner, blocked_user_id: ziel, bereich: 'videos' }));
        assert.equal(await banner(), null);
        await daten(db.from('blocks').delete().eq('user_id', eigner).eq('blocked_user_id', ziel).eq('bereich', 'videos'));
      }
      await speichern('Eigenes Bild');
      assert.equal(await banner(), 'Eigenes Bild');
      await daten(c.from('visibility_settings').upsert({ user_id: profil, bereich: 'profilbild_profil', stufe: 'niemand' }));
      assert.equal(await banner(), null);
      await speichern('Farbverlauf');
      await daten(verwaltung.from('konto_alter').update({ geburtsdatum: null, status: 'ohne_datum' }).eq('user_id', profil));
      assert.equal(await banner(), null);
    });
    console.log(`${anzahl} von ${anzahl} Prüfungen bestanden.`);
  } finally {
    const ergebnisse = await Promise.allSettled([
      browser.close(),
      folgeAngelegt && daten(folgeFiltern(a.from('follows').delete())),
      ...bestand.map(async ([tabelle, , feld, werte], index) => {
        await daten(a.from(tabelle).delete().eq('user_id', id).in(feld, werte));
        if (vorher[index].length) await daten(a.from(tabelle).insert(vorher[index]));
      }),
    ]);
    if (drittesKonto) {
      ergebnisse.push(...await Promise.allSettled([daten(verwaltung.auth.admin.deleteUser(drittesKonto))]));
    }
    const fehler = ergebnisse.filter((ergebnis) => ergebnis.status === 'rejected').map((ergebnis) => ergebnis.reason);
    if (fehler.length) throw new AggregateError(fehler, 'Prüfbestand konnte nicht vollständig bereinigt werden');
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
