const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const { konten } = require('./_kontenpool');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');
const { vorbereiten } = require('./_konto');

const basis = process.env.AM_URL;
const ziel = path.resolve(__dirname, '../../pruefstand/e16-11/web');
const kontenpaar = konten();
const posts = [];
let pruefungen = 0;
let eigenerBeitrag;

async function pruefe(name, fn) {
  await fn();
  pruefungen++;
  console.log('PASS  ' + name);
}

async function client(email, password) {
  const db = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await db.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return db;
}

async function lesen(anfrage) {
  const { data, error } = await anfrage;
  if (error) throw error;
  return data;
}

async function privatSetzen(db, id, privat) {
  if (!privat) {
    const anfragen = await lesen(db.from('follows').select('follower_id').eq('followee_id', id).eq('angenommen', false).limit(1));
    assert.equal(anfragen.length, 0, 'Das Partnerkonto hat offene Folgeanfragen');
  }
  await lesen(db.from('profiles').update({ privat }).eq('id', id));
}

async function bild(page, name) {
  await page.screenshot({ path: path.join(ziel, name + '.png'), animations: 'disabled' });
}

async function main() {
  assert.match(process.env.SUPABASE_URL, /^http:\/\/(127\.0\.0\.1|localhost):/);
  await fs.mkdir(ziel, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true });
  const fehler = [];
  page.on('pageerror', (e) => fehler.push(e.message));
  page.setDefaultTimeout(15000);
  const a = kontenpaar.pruefId;
  const b = kontenpaar.partnerId;
  let A;
  let B;
  let privatVorher;
  try {
    await vorbereiten(page, basis);
    A = await client(kontenpaar.pruef, PRUEFKONTO_PASS);
    B = await client(kontenpaar.partner, TESTKONTO_PASS);
    privatVorher = (await lesen(B.from('profiles').select('privat').eq('id', b).single())).privat;
    await privatSetzen(B, b, false);

    const punkt = (label) => page.locator(`[data-setting="${label}"]`).first();
    const sheet = () => page.locator('.sheet').last();
    const schliessen = () => sheet().locator('[data-sheet-close]').click();
    const nachrichtOeffnetChat = async (label) => {
      await sheet().locator(`[data-profil-nachricht="${b}"]`).click();
      await page.locator('#chatBack').waitFor();
      assert.equal(await page.locator('#chatBack + * .chathead__name, .overlay .chathead__name').first().innerText(), kontenpaar.partnerName);
      await page.locator('#chatBack').click();
      await page.locator('[data-area="settings"]').click();
      await punkt(label).click();
    };
    const post = async (label) => {
      const row = await lesen(B.from('posts').insert({ user_id: b, kind: 'post', description: label }).select('id').single());
      posts.push(row.id);
      return row.id;
    };
    const hatMitteilung = async (id) => {
      const zeilen = await lesen(A.from('notifications').select('id').eq('art', 'profil_beitrag').eq('target_id', id));
      return zeilen.length;
    };
    const api = (pfad, body) => page.evaluate(async ({ pfad, body }) => {
      const r = await fetch(pfad, body === undefined ? undefined : {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
      });
      return r.json();
    }, { pfad, body });

    await lesen(A.from('follows').delete().eq('follower_id', a).eq('followee_id', b));
    const folge = await lesen(A.from('follows').insert({
      follower_id: a, followee_id: b, created_at: '2000-01-01T00:00:00Z',
    }).select('created_at').single());
    assert.ok(Date.parse(folge.created_at) > Date.now() - 60000, 'Folgen verwendet die Serverzeit');
    await lesen(B.from('profile_views').insert({ profile_id: a, viewer_id: b }));
    eigenerBeitrag = (await lesen(A.from('posts').insert({ user_id: a, kind: 'post', description: 'E16-11 gemessener Inhalt' }).select('id').single())).id;
    await lesen(B.rpc('impression_vermerken', { beitrag: eigenerBeitrag, dauer: 2500, herkunft: 'feed' }));
    await page.reload();
    await page.locator('[data-area="settings"]').click();

    await pruefe('Insights zeigen Tageswerte, Vergleich und den gemessenen Profilaufruf', async () => {
      await punkt('Insights').click();
      const messwert = sheet().locator('.einst-insights__karte').first();
      await messwert.waitFor();
      assert.ok(Number((await messwert.locator('strong').innerText()).replaceAll('.', '')) >= 1);
      assert.equal(await messwert.locator('[data-insights-tag]').count(), 7);
      const inhalte = sheet().locator('.einst-insights__karte', { has: page.getByRole('heading', { name: 'Inhaltsaufrufe', exact: true }) });
      assert.equal(await inhalte.locator('strong').innerText(), '1');
      await sheet().getByRole('button', { name: '30 Tage', exact: true }).click();
      assert.equal(await messwert.locator('[data-insights-tag]').count(), 30);
      const stand = (await api('/api/inhalts-insights')).insights;
      if (stand.messbeginn > stand.tage[0].tag) {
        await inhalte.getByText('Für den Vergleich fehlen Messdaten.').waitFor();
        const fehlend = inhalte.locator('[data-insights-wert=""]').first();
        if (await fehlend.count()) {
          await fehlend.click();
          assert.match(await inhalte.locator('output').innerText(), /Keine Messdaten/);
        }
      }
      await messwert.locator('[data-insights-tag]').last().click();
      assert.match(await messwert.locator('output').innerText(), /· [1-9]/);
      await bild(page, '01-insights');
      await schliessen();
    });

    await pruefe('Gefolgte zeigen Entfolgen und Nachricht. Profilsuche kehrt in dieselbe Liste zurück', async () => {
      await punkt('Wem ich folge').click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).waitFor();
      await sheet().locator(`[data-profil-nachricht="${b}"]`).waitFor();
      await bild(page, '02-gefolgte');
      await nachrichtOeffnetChat('Wem ich folge');
      await sheet().getByRole('button', { name: 'Neue Personen folgen' }).click();
      const suche = page.getByRole('searchbox', { name: 'Profile suchen' });
      await suche.pressSequentially(kontenpaar.partnerHandle);
      assert.equal(await suche.inputValue(), kontenpaar.partnerHandle);
      await page.locator(`[data-profile="${b}"]`).waitFor();
      await page.getByRole('button', { name: 'Zurück zu den Einstellungen' }).click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).waitFor({ state: 'detached' });
      await schliessen();
      await page.reload();
      await page.locator('[data-area="settings"]').click();
      await punkt('Wem ich folge').click();
      assert.equal(await sheet().locator(`[data-profil-aktion="${b}"]`).count(), 0);
      assert.equal((await lesen(A.from('follows').select('followee_id').eq('follower_id', a).eq('followee_id', b))).length, 0);
      await schliessen();
    });

    await pruefe('Profilglocke bleibt gesetzt und reagiert nur bis zur Deaktivierung', async () => {
      await punkt('Mit Glocke markierte Profile').click();
      await sheet().getByRole('button', { name: 'Weitere Profile finden' }).click();
      const suche = page.getByRole('searchbox', { name: 'Profile suchen' });
      await suche.pressSequentially(kontenpaar.partnerHandle);
      assert.equal(await suche.inputValue(), kontenpaar.partnerHandle);
      const glocke = page.locator(`[data-suchglocke="${b}"]`);
      await glocke.click();
      await glocke.getByText('Glocke deaktivieren').waitFor();
      await page.getByRole('button', { name: 'Zurück zu den Einstellungen' }).click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).waitFor();
      const mit = await post('E16-11 mit Profilglocke');
      assert.equal(await hatMitteilung(mit), 1);
      await page.reload();
      await page.locator('[data-area="settings"]').click();
      await punkt('Mit Glocke markierte Profile').click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).waitFor();
      await bild(page, '03-profilglocken');
      await nachrichtOeffnetChat('Mit Glocke markierte Profile');
      await sheet().locator(`[data-profil-aktion="${b}"]`).click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).waitFor({ state: 'detached' });
      const ohne = await post('E16-11 ohne Profilglocke');
      assert.equal(await hatMitteilung(ohne), 0);
      assert.equal((await api('/api/profilglocken')).ids.includes(b), false);
      await schliessen();
      await page.reload();
      await page.locator('[data-area="videos"]').click();
      const feedGlocke = page.locator(`#post-${ohne} [data-paction="notify"]`);
      await feedGlocke.click();
      await page.locator(`#post-${mit} [data-paction="notify"].is-on`).waitFor();
      assert.equal((await api('/api/profilglocken')).ids.includes(b), true);
      await privatSetzen(B, b, true);
      await page.locator('[data-area="settings"]').click();
      await punkt('Mit Glocke markierte Profile').click();
      await sheet().getByText('Pausiert, bis du dem privaten Profil folgst').waitFor();
      await privatSetzen(B, b, false);
      await sheet().locator(`[data-profil-aktion="${b}"]`).click();
      await sheet().locator(`[data-profil-aktion="${b}"]`).waitFor({ state: 'detached' });
      await schliessen();
      await page.locator('[data-area="videos"]').click();
      await page.locator(`#post-${mit} [data-paction="notify"]:not(.is-on)`).waitFor();
      await page.locator('[data-area="settings"]').click();
    });

    await pruefe('Feed steuern zeigt gespeicherte Auswahl nach erneutem Öffnen', async () => {
      await punkt('Feed steuern').click();
      await sheet().getByRole('tab', { name: 'Profil' }).click();
      await sheet().locator('#lenkEingabe').fill(kontenpaar.partnerHandle);
      const vorschlag = sheet().locator('[data-testid="lenkung-vorschlag"]').filter({ hasText: kontenpaar.partnerHandle }).first();
      await vorschlag.getByRole('button', { name: 'Mehr davon' }).click();
      const eintrag = sheet().locator('[data-testid="lenkung-eintrag"]').filter({ hasText: kontenpaar.partnerHandle }).first();
      await eintrag.waitFor();
      assert.equal(await eintrag.getAttribute('data-richtung'), 'mehr');
      await bild(page, '04-feed');
      await schliessen();
      await punkt('Feed steuern').click();
      await eintrag.waitFor();
      await eintrag.getByRole('button', { name: 'Weniger davon' }).click();
      await sheet().locator('[data-testid="lenkung-eintrag"][data-richtung="weniger"]').waitFor();
      await schliessen();
    });

    const zielbeitrag = await post('E16-11 Inhaltslisten');
    await lesen(A.from('post_likes').insert({ post_id: zielbeitrag, user_id: a }));
    await lesen(A.from('comments').insert({ post_id: zielbeitrag, user_id: a, text: 'E16-11 eigener Kommentar' }));

    for (const [label, datei] of [['Mein Verlauf', '05-verlauf'], ['Gelikte Beiträge', '06-gelikte'], ['Meine Kommentare', '07-kommentare']]) {
      await pruefe(label + ' zeigt Datum und öffnet den tatsächlichen Beitrag', async () => {
        await page.reload();
        await page.locator('[data-area="settings"]').click();
        await punkt(label).click();
        const zeile = sheet().locator(`[data-ziel-id="${zielbeitrag}"]`).first();
        await zeile.waitFor();
        assert.match(await sheet().locator('.sheet__gruppe').first().innerText(), /\d\d\.\d\d\.\d{4}/);
        await bild(page, datei);
        await zeile.click();
        await page.locator(`#post-${zielbeitrag}`).waitFor();
      });
    }
    await pruefe('Keine JavaScript-Fehler im Browser', () => assert.deepEqual(fehler, []));
  } finally {
    if (A && eigenerBeitrag) await lesen(A.from('posts').delete().eq('user_id', a).eq('id', eigenerBeitrag));
    if (A) await lesen(A.from('user_settings').delete().eq('user_id', a).eq('schluessel', 'vg:' + b));
    if (B && typeof privatVorher === 'boolean') {
      const aktuell = await lesen(B.from('profiles').select('privat').eq('id', b).single());
      if (aktuell.privat !== privatVorher) await privatSetzen(B, b, privatVorher);
    }
    if (B && posts.length) await lesen(B.from('posts').delete().eq('user_id', b).in('id', posts));
    await browser.close();
    console.log(`E16-11 Website: ${pruefungen}/8`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
