const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const { konten } = require('./_kontenpool');
const { seiteAnmelden, pruefAnmelden } = require('./_anmelden');
const { PRUEFKONTO_PASS, TESTKONTO_PASS } = require('./_testpasswoerter');
const { abschnitte, html } = require('../../gemeinsam/datenexport');

const basis = process.env.AM_URL;
const url = process.env.SUPABASE_URL;
const paar = konten();
const bilder = path.resolve(__dirname, '../../pruefstand/e16-13/web');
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
  const db = createClient(url, process.env.SUPABASE_ANON_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } });
  await daten(pruefAnmelden(db, { email, password }));
  return db;
}

async function avatarAnlegen(db, id) {
  const alt = await daten(db.from('profiles').select('avatar_url').eq('id', id).single());
  const { data: { session } } = await db.auth.getSession();
  const antwort = await fetch(basis + '/api/hochladen', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      ordner: 'avatars',
      aufnahme: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGO4BwAAzgDNGzVPuAAAAABJRU5ErkJggg==',
    }),
  });
  const neu = await antwort.json();
  assert.equal(neu.ok, true, neu.error);
  const rueckbau = async () => {
    try {
      await daten(db.from('profiles').update(alt).eq('id', id).select('id').single());
    } finally {
      const loeschen = await fetch(basis + '/api/medien/loeschen', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ pfad: neu.pfad }),
      });
      const antwort = await loeschen.json();
      assert.equal(antwort.ok, true, antwort.error);
    }
  };
  try {
    await daten(db.from('profiles').update({ avatar_url: neu.url }).eq('id', id).select('id').single());
  } catch (fehler) {
    await rueckbau();
    throw fehler;
  }
  return rueckbau;
}

async function main() {
  assert.match(url, /^http:\/\/(127\.0\.0\.1|localhost):/, 'Nur lokale Supabase');
  assert.match(basis, /^http:\/\/(127\.0\.0\.1|localhost):/, 'Nur lokale Website');
  await fs.mkdir(bilder, { recursive: true });
  const a = await client(paar.pruef, PRUEFKONTO_PASS);
  const b = await client(paar.partner, TESTKONTO_PASS);
  const browser = await chromium.launch();
  let avatarRueckbau;
  try {
    avatarRueckbau = await avatarAnlegen(a, paar.pruefId);
    await pruefe('Beide Konten erhalten nur ihr Profil und ihre eigenen Nachrichten', async () => {
      for (const [db, id, email] of [[a, paar.pruefId, paar.pruef], [b, paar.partnerId, paar.partner]]) {
        const exportDaten = await daten(db.rpc('meine_daten'));
        assert.equal(exportDaten.profil.id, id);
        assert.equal(exportDaten.konto.email, email);
        assert(exportDaten.eigene_nachrichten.every((n) => n.sender_id === id));
        assert(exportDaten.zahlungsmethoden.every((z) => !Object.hasOwn(z, 'anbieter_token')));
        const schaetzung = await daten(db.rpc('meine_daten_groesse'));
        assert.deepEqual(Object.keys(schaetzung), ['json_bytes']);
        assert(schaetzung.json_bytes > 0);
      }
    });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    page.setDefaultTimeout(15000);
    let anfragen = 0;
    page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/meine-daten') anfragen++; });
    await page.goto(basis);
    const anmeldung = await seiteAnmelden(page, paar.pruef, PRUEFKONTO_PASS);
    assert.equal(anmeldung.ok, true, anmeldung.fehler);
    await page.reload();
    await page.locator('[data-area="settings"]').click();
    const blatt = () => page.locator('.sheet').last();
    const start = () => blatt().getByRole('button', { name: 'Daten zusammenstellen' });
    const eintrag = page.locator('[data-setting="Meine Daten herunterladen"]');
    const bild = (datei) => page.screenshot({ path: path.join(bilder, datei + '.png'), animations: 'disabled' });
    await pruefe('Größe und Folgen stehen vor dem Export. Abbrechen ruft keine Daten ab', async () => {
      await eintrag.click();
      await blatt().getByText(/Geschätzte JSON-Größe/).waitFor();
      await blatt().getByText(/Chat-Sicherung/).waitFor();
      await bild('bestaetigung');
      await page.keyboard.press('Escape');
      assert.equal(anfragen, 0);
    });
    await pruefe('Auch vor dem Löschen ist eine eigene Bestätigung nötig', async () => {
      await page.locator('[data-setting="Konto löschen"]').click();
      await blatt().getByRole('button', { name: 'Meine Daten herunterladen' }).click();
      await blatt().getByText(/Geschätzte JSON-Größe/).waitFor();
      assert.equal(anfragen, 0);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    });
    await pruefe('Hängende Schätzung gibt den Export nach der Frist frei', async () => {
      await page.route('**/api/meine-daten/groesse', () => {}, { times: 1 });
      await eintrag.click();
      await blatt().getByText(/Speicherbedarf lässt sich gerade nicht schätzen/).waitFor({ timeout: 8000 });
      assert.equal(await start().isEnabled(), true);
      assert.equal(anfragen, 0);
      await page.keyboard.press('Escape');
    });
    await pruefe('Fehler im Blatt. Erneuter Versuch öffnet die lesbare Übersicht', async () => {
      const pfad = '**/api/meine-daten?ansicht=1';
      await page.route(pfad, (route) => route.fulfill({ status: 503, body: '{}' }), { times: 1 });
      await eintrag.click();
      await start().click();
      await blatt().getByRole('alert').getByText(/gerade nicht zusammengestellt/).waitFor();
      await bild('fehler');
      await start().click();
      await blatt().getByRole('heading', { name: 'Inhaltsverzeichnis' }).waitFor();
      await blatt().getByText('Konto (1)', { exact: true }).click();
      await blatt().getByText(paar.pruef, { exact: true }).waitFor();
      await bild('uebersicht');
    });
    const laden = async (label) => {
      const [download] = await Promise.all([page.waitForEvent('download'), blatt().getByRole('button', { name: label }).click()]);
      return { name: download.suggestedFilename(), inhalt: await fs.readFile(await download.path(), 'utf8') };
    };
    await pruefe('Das eigene Profilbild ist über den Exportlink abrufbar', async () => {
      await blatt().getByText('Profil (1)', { exact: true }).click();
      const link = blatt().getByRole('link', { name: 'Medium öffnen' }).first();
      await link.waitFor();
      const antwort = await page.request.get(await link.getAttribute('href'));
      assert.equal(antwort.status(), 200);
      assert.match(antwort.headers()['content-type'], /^image\//);
      await bild('medienlink');
    });
    await pruefe('Separat gespeicherte HTML-Datei hat ein Inhaltsverzeichnis und lesbare Kontodaten', async () => {
      const datei = await laden('HTML speichern');
      assert.match(datei.name, /\.html$/);
      await page.setContent(datei.inhalt);
      await page.getByRole('navigation', { name: 'Inhaltsverzeichnis' }).waitFor();
      assert.match(datei.inhalt, /Chat-Sicherung/);
      assert.match(datei.inhalt, /all.media.prueflauf@web.de|prueflauf[234]@all-media.app/);
    });
    await pruefe('Separat gespeichertes JSON erhält Felder und die vollständigen Abschnitte', async () => {
      await page.goto(basis);
      await page.locator('[data-area="settings"]').click();
      await eintrag.click();
      await start().click();
      const datei = await laden('JSON speichern');
      assert.match(datei.name, /\.json$/);
      const exportDaten = JSON.parse(datei.inhalt);
      assert.equal(exportDaten.profil.id, paar.pruefId);
      assert.equal(abschnitte(exportDaten).length, Object.keys(exportDaten).length - 2);
    });
    await pruefe('Eigenes HTML zeigt Medienlinks und erklärt verschlüsselte Nachrichten', async () => {
      const ausgabe = html({
        konto: { email: 'person@example.test' },
        eigene_nachrichten: [{ krypto: 1, chiffre: 'CHIFFRE', krypto_nonce: 'NONCE', media_url: 'medium' }],
      }, { medium: 'https://example.test/datei' });
      await page.setContent(ausgabe);
      assert.equal(await page.getByRole('link', { name: 'Medium öffnen' }).getAttribute('href'), 'https://example.test/datei');
      await page.getByText('Verschlüsselt. Die Chiffre steht in der JSON-Datei.').waitFor();
      assert(!ausgabe.includes('CHIFFRE'));
    });
    console.log(`${anzahl} von 9 Prüfungen bestanden`);
  } finally {
    try { await avatarRueckbau?.(); } finally { await browser.close(); }
  }
}

main().catch((fehler) => { console.error(fehler); process.exitCode = 1; });
