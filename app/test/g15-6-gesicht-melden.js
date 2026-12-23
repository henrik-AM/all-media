/**
 * G15-6 „Eigenes Gesicht in fremden Inhalten melden“ — Verhaltensprüfung,
 * LOKALE Supabase, drei Konten aus dem Kontenpool.
 *
 *   A  Prüfkonto Platz 1 (zeigt das Gesicht: Beitrag mit Bild + Story)
 *   B  Partnerkonto Platz 1 (meldet über die App-Webfassung)
 *   M  Prüfkonto Platz 2 (lokal Moderator, Website-Moderation)
 *
 *   (cd app && npx expo start --web --port 8098)
 *   scripts/lokale-supabase/pruefen-lokal.sh -- node test/g15-6-gesicht-melden.js
 *
 * Prüft:
 *   6.1  Melden-Blatt bei Beitrag und Story bietet „Mein Gesicht ohne
 *        Erlaubnis“ mit Deepfake-Erklärung an; Profil melden nicht.
 *        Absenden über die Oberfläche speichert die Meldung mit dem Grund.
 *   6.2  B bekommt die Bestätigung im Blatt, in der Glocke (Rechtsmitteilung)
 *        und unter „Meine Meldungen“; A sieht die Meldung nicht.
 *        Die Moderation (Website) sieht Grund, Art, Konto und öffnet das
 *        gemeldete Bild.
 * Bilder: pruefstand/g15-6/web/*.png
 */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const { createClient } = require('@supabase/supabase-js');
const { konten, PLAETZE } = require('./_kontenpool');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');

const k = konten();
// Moderator: Prüfkonto eines anderen Platzes (Passwort der Plätze 2–4: AM_POOL_PASS).
const k2 = PLAETZE[k.platz === 3 ? 4 : 3];
const MOD_PASS = (require('node:fs').readFileSync(path.join(__dirname, '..', '.env.local'), 'utf8').match(/^AM_POOL_PASS=(.*)$/m) || [])[1] || process.env.AM_POOL_PASS;
const { nurTestkonto } = require('./_nur_testkonten');
process.env.AM_TEST_MAIL = nurTestkonto(k2.pruef);
process.env.AM_TEST_PASS = MOD_PASS;
const { anmelden: webAnmelden } = require('./_konto');

const APP = process.env.APP_WEB || 'http://localhost:8098';
const WEB = process.env.BASE || 'http://localhost:3200';
const ziel = path.resolve(__dirname, '../../pruefstand/g15-6/web');
const BILD = path.resolve(__dirname, '../../pruefstand/g15-5/ki-bild.png');
const stempel = Date.now().toString(36);
const T_POST = `G15-6 Gesicht ${stempel}`;
const GRUND = 'Mein Gesicht ohne Erlaubnis';
const BEGR = 'Das bin ich auf dem Bild, ich habe nicht zugestimmt.';
let pruefungen = 0;
const gesamt = 22;
const aufraeumen = [];

async function pruefe(name, fn) {
  await fn();
  pruefungen++;
  console.log('PASS  ' + name);
}

const dbName = () => execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((n) => n.startsWith('supabase_db_'));
const sql = (befehl) => execFileSync('docker', ['exec', dbName(), 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qc', befehl]);
const sqlWert = (befehl) => execFileSync('docker', ['exec', dbName(), 'psql', '-U', 'postgres', '-tAqc', befehl]).toString().trim();

async function db(email, password) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

const bild = (p, name) => p.screenshot({ path: path.join(ziel, name + '.png') });

async function appSeite(browser, email, pass, fehler) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => fehler.push(e.message));
  const medien = process.env.EXPO_PUBLIC_WEB_URL || WEB;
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

async function veroeffentlichen(p, text) {
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Profil', { exact: true }).first().click();
  await p.getByLabel('Erstellen', { exact: true }).click();
  await p.getByText('Beitrag', { exact: true }).first().click();
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByLabel('Aus der Galerie wählen', { exact: true }).click()]);
  await fc.setFiles(BILD);
  await p.getByText('Weiter zur Beschreibung', { exact: true }).click();
  await p.locator('textarea').first().fill(text);
  await p.getByLabel('Nein', { exact: true }).click();
  await p.getByText('Veröffentlichen', { exact: true }).last().click();
  await p.getByText('Neuer Beitrag', { exact: true }).waitFor({ state: 'detached', timeout: 60000 });
}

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

async function fremdesProfil(p) {
  await p.reload({ waitUntil: 'load' });
  await p.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
  await p.getByText('Videos', { exact: true }).click();
  await p.getByLabel('Suche', { exact: true }).click();
  await p.getByPlaceholder('Suche nach Videos, Musik, Profilen, #Hashtags').click();
  await p.keyboard.type(k.pruefHandle.replace('@', ''));
  await p.getByText(k.pruefHandle, { exact: true }).click();
  await p.getByText('Beiträge', { exact: true }).first().waitFor();
  await p.waitForTimeout(2000);
}

/** Im offenen Melden-Blatt: Grund wählen, begründen, bestätigen, senden. */
async function meldenAbsenden(p, name) {
  await p.getByTestId('melden-kategorie-eigenes_gesicht').click();
  await p.getByText(`Grund:`, { exact: false }).waitFor();
  await p.getByTestId('melden-text').fill(BEGR);
  await p.getByTestId('melden-haken').click();
  await bild(p, name + '-details');
  await p.getByTestId('melden-senden').click();
  await p.getByTestId('melden-bestaetigung').waitFor({ timeout: 20000 });
  await bild(p, name + '-bestaetigung');
}

const zeigtGrund = async (p) =>
  (await p.getByTestId('melden-kategorie-eigenes_gesicht').count()) === 1 &&
  (await p.getByTestId('melden-kategorie-eigenes_gesicht').innerText()).includes('Deepfake');

async function main() {
  assert.match(process.env.SUPABASE_URL, /^http:\/\/(127\.0\.0\.1|localhost):/, 'nur gegen lokale Supabase');
  require('./_ki_belegung').pruefeBelegung('testbestand');
  await fs.mkdir(ziel, { recursive: true });
  const A = await db(k.pruef, PRUEFKONTO_PASS);
  const B = await db(k.partner, TESTKONTO_PASS);
  const a = k.pruefId;
  const b = k.partnerId;
  const m = k2.pruefId;
  const browser = await chromium.launch({ args: ['--disable-background-networking', '--disable-features=LocalNetworkAccessChecks'] }); // sonst sperrt Chromium die lokale Supabase
  const fehler = [];
  // Ausgangszustand merken und am Ende wiederherstellen.
  const folgteVorher = sqlWert(`select count(*) from public.follows where follower_id='${b}' and followee_id='${a}'`) !== '0';
  const warMod = sqlWert(`select exists(select 1 from public.moderatoren where user_id='${m}')`) === 't';
  const gebVorher = sqlWert(`select coalesce((select geburtsdatum::text from public.konto_alter where user_id='${m}'),'')`);
  try {
    // ---------- Ausgang: A veröffentlicht einen Beitrag mit Bild, dazu eine Story ----------
    const pa = await appSeite(browser, k.pruef, PRUEFKONTO_PASS, fehler);
    await veroeffentlichen(pa, T_POST);
    const [post] = (await A.from('posts').select('id, media_url').eq('user_id', a).eq('description', T_POST)).data || [];
    assert.ok(post?.media_url, 'Beitrag mit Bild nicht gespeichert');
    aufraeumen.push(`delete from public.posts where id='${post.id}'`);
    const storyId = sqlWert(`insert into public.stories(user_id,media_type,media_url,caption,in_videos,in_messenger) values('${a}','image','${post.media_url}','G15-6 Story ${stempel}',true,true) returning id`).split('\n')[0];
    aufraeumen.push(`delete from public.stories where id='${storyId}'`);
    if (!folgteVorher) {
      sql(`insert into public.follows(follower_id,followee_id) values('${b}','${a}') on conflict do nothing`);
      aufraeumen.push(`delete from public.follows where follower_id='${b}' and followee_id='${a}'`);
    }

    // ---------- 6.1 B meldet den Beitrag über die Oberfläche ----------
    const pb = await appSeite(browser, k.partner, TESTKONTO_PASS, fehler);
    await fremdesProfil(pb);
    await pb.getByText(T_POST, { exact: false }).first().waitFor({ timeout: 10000 }).catch(() => {});
    // Kachel öffnen → Vollansicht mit „Mehr“.
    const kachel = pb.locator(`img[src*="${post.media_url.split('/').pop().split('?')[0]}"]`).first();
    if (await kachel.count()) await kachel.click();
    else await pb.getByTestId('ki-label-kachel').first().click().catch(() => {});
    await pb.waitForTimeout(2000);
    await (await knopfAn(pb, T_POST, 'Mehr')).click();
    await pb.getByText('Melden', { exact: true }).last().click();
    await pb.getByText('Beitrag melden', { exact: true }).waitFor();
    await pb.getByTestId('melden-kategorie-eigenes_gesicht').scrollIntoViewIfNeeded();
    await pb.waitForTimeout(1200);
    await bild(pb, '01-b-beitrag-melden-kategorien');
    await pruefe('6.1 Beitrag melden: „Mein Gesicht ohne Erlaubnis“ mit Deepfake-Erklärung', async () => assert.ok(await zeigtGrund(pb)));
    await meldenAbsenden(pb, '02-b-beitrag');
    const zeile = sqlWert(`select kategorie||'|'||target_type||'|'||target_id||'|'||ziel_profil||'|'||coalesce(beleg->>'medien','') from public.reports where reported_by='${b}' and target_id='${post.id}' order by created_at desc limit 1`);
    aufraeumen.push(`delete from public.notifications where target_id in (select id from public.reports where target_id in ('${post.id}','${storyId}'))`);
    aufraeumen.push(`delete from public.reports where target_id in ('${post.id}','${storyId}')`);
    await pruefe('6.1 Gespeichert: Grund eigenes_gesicht, Art post, richtiger Beitrag, Konto A, Bild als Beleg', async () =>
      assert.equal(zeile, `eigenes_gesicht|post|${post.id}|${a}|${post.media_url}`));

    // ---------- 6.1 Story ----------
    await pb.getByTestId('melden-fertig').click();
    await pb.reload({ waitUntil: 'load' });
    await pb.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
    await pb.getByText('Videos', { exact: true }).click();
    await pb.getByLabel('Home', { exact: true }).first().click();
    await pb.waitForTimeout(2500);
    const name = sqlWert(`select name from public.profiles where id='${a}'`);
    await bild(pb, '03a-b-videos-home');
    // Kachel in der Storyleiste trägt den Vornamen.
    await pb.getByText(name.split(' ')[0], { exact: true }).first().click();
    await pb.waitForTimeout(1500);
    await bild(pb, '03b-b-story-offen');
    await pb.getByLabel('Mehr', { exact: true }).last().click();
    await pb.getByText('Story melden', { exact: true }).click();
    await pb.getByText('Story melden', { exact: true }).last().waitFor();
    await pb.getByTestId('melden-kategorie-eigenes_gesicht').scrollIntoViewIfNeeded();
    await pb.waitForTimeout(1200);
    await bild(pb, '03-b-story-melden-kategorien');
    await pruefe('6.1 Story melden: „Mein Gesicht ohne Erlaubnis“ angeboten', async () => assert.ok(await zeigtGrund(pb)));
    await meldenAbsenden(pb, '04-b-story');
    const sZeile = sqlWert(`select kategorie||'|'||target_type||'|'||ziel_profil from public.reports where reported_by='${b}' and target_id='${storyId}'`);
    await pruefe('6.1 Story-Meldung gespeichert mit Grund und Story-ID', async () => assert.equal(sZeile, `eigenes_gesicht|story|${a}`));
    await pb.getByTestId('melden-fertig').click();

    // ---------- Abgrenzung: Profil melden bietet den Grund nicht ----------
    await fremdesProfil(pb);
    await pb.getByLabel('Profiloptionen', { exact: true }).first().click();
    await pb.getByText('Profil melden', { exact: true }).click();
    await pb.getByText('Profil melden', { exact: true }).last().waitFor();
    await pb.getByTestId('melden-kategorie-privatsphaere').scrollIntoViewIfNeeded();
    await pb.waitForTimeout(1200);
    await bild(pb, '05-b-profil-melden-ohne-gesicht');
    await pruefe('6.1 Profil melden: Grund nicht angeboten (nur Bilder/Videos), übrige Gründe da', async () =>
      assert.equal(await pb.getByTestId('melden-kategorie-eigenes_gesicht').count(), 0));

    // ---------- R1/B4: Nachrichten — Grund nur bei Bild/Video ----------
    const chat = sqlWert(`insert into public.chats(is_group,created_by) values(false,'${a}') returning id`).split('\n')[0];
    aufraeumen.push(`delete from public.chats where id='${chat}'`);
    sql(`insert into public.chat_members(chat_id,user_id) values('${chat}','${a}'),('${chat}','${b}') on conflict do nothing`);
    const T_TXT = `G15-6 Text ${stempel}`;
    const T_BILD = `G15-6 Bildnachricht ${stempel}`;
    sql(`insert into public.messages(chat_id,sender_id,text) values('${chat}','${a}','${T_TXT}')`);
    const T_STORY = `G15-6 Story-Antwort ${stempel}`;
    sql(`insert into public.messages(chat_id,sender_id,text,media_url,media_type) values('${chat}','${a}','','${post.media_url}','image')`);
    // R2/B1: Antwort auf eine Story — Vorschau zeigt die Story, gemeldet würde die Antwort.
    sql(`insert into public.messages(chat_id,sender_id,text,reply_to_story) values('${chat}','${a}','${T_STORY}','${storyId}')`);
    const nachrichtMelden = async (text, darunter = 0) => {
      const blase = pb.getByText(text, { exact: false }).last();
      await blase.waitFor({ timeout: 20000 });
      const b0 = await blase.boundingBox();
      // Bildnachricht ohne Bildtext: die Blase direkt unter der Textnachricht.
      const box = { ...b0, y: b0.y + darunter };
      await pb.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await pb.mouse.down();
      await pb.waitForTimeout(900);
      await pb.mouse.up();
      await pb.getByText('Melden', { exact: true }).last().click();
      await pb.getByText('Nachricht melden', { exact: true }).last().waitFor();
      await pb.getByTestId('melden-kategorie-privatsphaere').scrollIntoViewIfNeeded();
      await pb.waitForTimeout(800);
    };
    await pb.reload({ waitUntil: 'load' });
    await pb.getByText('Messenger', { exact: true }).waitFor({ timeout: 60000 });
    await pb.getByText('Messenger', { exact: true }).last().click();
    await pb.waitForTimeout(2000);
    await pb.getByText(T_BILD, { exact: false }).first().click().catch(async () => pb.getByText(name, { exact: false }).first().click());
    await pb.waitForTimeout(2000);
    await nachrichtMelden(T_TXT);
    await bild(pb, '05b-b-textnachricht-melden');
    await pruefe('R1/B4 Textnachricht melden: Gesicht-Grund fehlt, übrige da', async () =>
      assert.equal(await pb.getByTestId('melden-kategorie-eigenes_gesicht').count(), 0));
    const chatOeffnen = async () => {
      await pb.reload({ waitUntil: 'load' });
      await pb.getByText('Messenger', { exact: true }).last().waitFor({ timeout: 60000 });
      await pb.getByText('Messenger', { exact: true }).last().click();
      await pb.waitForTimeout(2000);
      await pb.getByText(name, { exact: false }).first().click();
      await pb.waitForTimeout(2500);
    };
    await chatOeffnen();
    await bild(pb, '05c0-b-chat');
    await nachrichtMelden(T_STORY);
    await bild(pb, '05b2-b-storyantwort-melden');
    await pruefe('R2/B1 Antwort auf eine Story melden: Gesicht-Grund fehlt (gemeldet wird die Antwort)', async () =>
      assert.equal(await pb.getByTestId('melden-kategorie-eigenes_gesicht').count(), 0));
    await chatOeffnen();
    await nachrichtMelden(T_TXT, 120);
    await pb.getByTestId('melden-kategorie-eigenes_gesicht').scrollIntoViewIfNeeded();
    await bild(pb, '05c-b-bildnachricht-melden');
    await pruefe('R1/B4 Bildnachricht melden: Gesicht-Grund angeboten', async () => assert.ok(await zeigtGrund(pb)));
    await meldenAbsenden(pb, '05d-b-bildnachricht');
    const mZeile = sqlWert(`select r.kategorie||'|'||r.target_type||'|'||r.ziel_profil||'|'||coalesce(r.beleg->>'medien','') from public.reports r join public.messages m on m.id=r.target_id where r.reported_by='${b}' and m.chat_id='${chat}'`);
    aufraeumen.unshift(`delete from public.notifications where target_id in (select r.id from public.reports r join public.messages m on m.id=r.target_id where m.chat_id='${chat}')`);
    aufraeumen.splice(1, 0, `delete from public.reports where target_id in (select id from public.messages where chat_id='${chat}')`);
    await pruefe('R1/B4 Bildnachricht gespeichert: Grund, Art message, Konto A, Bild als Beleg', async () =>
      assert.equal(mZeile, `eigenes_gesicht|message|${a}|${post.media_url}`));
    await pb.getByTestId('melden-fertig').click();

    // ---------- 6.2 Bestätigung für B: Meine Meldungen + Glocke ----------
    await pb.reload({ waitUntil: 'load' });
    await pb.getByText('Videos', { exact: true }).waitFor({ timeout: 60000 });
    await pb.getByText('Einstellungen', { exact: true }).last().click();
    await pb.getByText('Meine Meldungen', { exact: true }).click();
    await pb.getByText(`Beitrag · ${GRUND}`, { exact: false }).first().waitFor({ timeout: 20000 });
    await pb.waitForTimeout(1500);
    await bild(pb, '06-b-meine-meldungen');
    await pruefe('6.2 B: „Meine Meldungen“ zeigt Beitrag · Mein Gesicht ohne Erlaubnis', async () =>
      assert.ok((await pb.getByText(`Beitrag · ${GRUND}`, { exact: false }).count()) >= 1));
    await pruefe('6.2 B: „Meine Meldungen“ zeigt Story · Mein Gesicht ohne Erlaubnis', async () =>
      assert.ok((await pb.getByText(`Story · ${GRUND}`, { exact: false }).count()) >= 1));
    const meine = (await B.rpc('meine_meldungen')).data || [];
    await pruefe('6.2 B: meine_meldungen nach Neuladen (Status In Prüfung)', async () =>
      assert.ok(meine.some((x) => x.kategorie === 'eigenes_gesicht' && x.status === 'eingegangen')));
    const glocke = sqlWert(`select count(*) from public.notifications where user_id='${b}' and art='system' and target_id in (select id from public.reports where reported_by='${b}' and target_id in ('${post.id}','${storyId}'))`);
    await pruefe('6.2 B: Eingangsbestätigung je Meldung in der Glocke (2)', async () => assert.equal(glocke, '2'));
    const meineA = (await A.rpc('meine_meldungen')).data || [];
    const glockeA = sqlWert(`select count(*) from public.notifications where user_id='${a}' and target_id in (select id from public.reports where target_id in ('${post.id}','${storyId}'))`);
    await pruefe('6.2 A (betroffen, unbeteiligt am Melden) sieht keine Meldung und keine Mitteilung', async () =>
      assert.deepEqual([meineA.filter((x) => x.kategorie === 'eigenes_gesicht').length, glockeA], [0, '0']));
    const modA = await A.rpc('meldungen_liste', { p_status: 'eingegangen' });
    await pruefe('6.2 A kann die Moderationsliste nicht abrufen', async () => assert.ok(modA.error));

    // ---------- 6.2 Moderation (Website) ----------
    sql(`insert into public.moderatoren(user_id) values('${m}') on conflict do nothing;` +
      `insert into public.konto_alter(user_id,geburtsdatum,land,mindestalter,status) values('${m}','1990-01-01','DE',16,'frei') on conflict (user_id) do update set geburtsdatum=coalesce(public.konto_alter.geburtsdatum,excluded.geburtsdatum);`);
    const M = await db(k2.pruef, MOD_PASS);
    await pruefe('6.2 M ist (lokal) Moderator', async () => assert.equal((await M.rpc('ist_moderator')).data, true));
    const liste = (await M.rpc('meldungen_liste', { p_status: 'eingegangen' })).data || [];
    const eintrag = liste.find((x) => x.ziel === post.id && x.kategorie === 'eigenes_gesicht');
    await pruefe('6.2 Moderationsliste: Grund, Art, Ziel, Konto, Meldende, Bild', async () =>
      assert.deepEqual([eintrag?.art, eintrag?.ziel_profil, eintrag?.meldende, eintrag?.beleg?.medien, eintrag?.beleg_verborgen], ['post', a, b, post.media_url, false]));

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const pw = await ctx.newPage();
    pw.setDefaultTimeout(20000);
    pw.on('pageerror', (e) => fehler.push('web: ' + e.message));
    await pw.goto(WEB, { waitUntil: 'load' });
    const an = await webAnmelden(pw, { reset: false });
    assert.ok(an.ok, 'Website-Anmeldung M: ' + an.fehler);
    await pw.reload({ waitUntil: 'load' });
    await pw.waitForTimeout(1500);
    await pw.evaluate(() => zuDenEinstellungen('hilfe')); // eslint-disable-line no-undef
    await pw.click('[data-setting="Moderation"]');
    await pw.waitForSelector(`[data-modmeldung="${eintrag.id}"]`, { timeout: 20000 });
    await pw.waitForTimeout(1500);
    await bild(pw, '07-m-moderation-liste');
    const zeileText = await pw.textContent(`[data-modmeldung="${eintrag.id}"]`);
    await pruefe('6.2 Website-Moderation: Zeile „Mein Gesicht ohne Erlaubnis · Beitrag · <Name>“', async () =>
      assert.ok(zeileText.includes(GRUND) && zeileText.includes('Beitrag') && zeileText.includes(name), zeileText));
    await pw.click(`[data-modmeldung="${eintrag.id}"]`);
    await pw.waitForSelector('[data-modmedium]');
    await pw.click('[data-modmedium]');
    await pw.waitForSelector('[data-modmedium-ziel] img, [data-modmedium-ziel] video', { timeout: 20000 });
    await pw.waitForTimeout(1500);
    await pw.$eval('[data-modmedium-ziel]', (e) => e.scrollIntoView({ block: 'center' }));
    await pw.waitForTimeout(500);
    await bild(pw, '08-m-moderation-detail-bild');
    const masse = await pw.$eval('[data-modmedium-ziel] img, [data-modmedium-ziel] video', (e) => ({ tag: e.tagName, w: e.naturalWidth || e.videoWidth || 0, h: e.naturalHeight || e.videoHeight || 0, src: (e.currentSrc || e.src || '').slice(0, 80), bw: e.getBoundingClientRect().width }));
    console.log('  Medium in der Moderation:', JSON.stringify(masse));
    // Lokal liefert der Prüfbrowser für Bunny-Adressen einen 1×1-Platzhalter;
    // geprüft wird, dass GENAU die gemeldete Datei geöffnet wird.
    const datei = post.media_url.split('/').pop().split('?')[0].replace(/\.[a-z0-9]+$/i, '');
    const geladen = masse.w > 0 && masse.src.includes(datei.slice(0, 40));
    const detail = await pw.textContent('.sheet:last-of-type, [data-moderation]');
    await pruefe('6.2 Website-Moderation: Detail nennt Grund und Begründung, „Inhalt anzeigen“ öffnet genau die gemeldete Datei', async () =>
      assert.ok(geladen && detail.includes(GRUND) && detail.includes(BEGR.slice(0, 20)), `bild=${geladen}`));
    // R1/B3 + B6: Vorlage folgt der Maßnahme; Entscheidung „Nichts tun“ absenden.
    await pw.check('[name="modMassnahme"][value="entfernen"]');
    const vEnt = await pw.inputValue('#modBegruendung');
    await pw.check('[name="modMassnahme"][value="keine"]');
    const vKeine = await pw.inputValue('#modBegruendung');
    await pw.$eval('#modBegruendung', (e) => e.scrollIntoView({ block: 'center' }));
    await bild(pw, '09-m-vorlage-keine');
    await pruefe('R1/B3 Website-Moderation: Vorlage bei „Nichts tun“ neutral, bei Entfernen mit Verstoß', async () =>
      assert.ok(vEnt.startsWith('Der Inhalt zeigt') && vKeine.includes('bleibt') && !vKeine.startsWith('Der Inhalt zeigt'), `${vEnt} || ${vKeine}`));
    await pw.fill('#modBegruendung', vKeine + 'die Person ist laut Prüfung nicht erkennbar (Probe G15-6).');
    await pw.click('#modEntscheiden');
    await pw.waitForTimeout(3000);
    const nachEnt = sqlWert(`select r.status||':'||coalesce(r.massnahme,'-')||'|'||(select count(*) from public.notifications n where n.user_id='${b}' and n.art='system' and n.target_id=r.id)||'|'||(select count(*) from public.notifications n where n.user_id='${a}' and n.art='system' and n.target_id=r.id) from public.reports r where r.id='${eintrag.id}'`);
    await bild(pw, '10-m-nach-entscheidung');
    await pruefe('R1/B6 Entscheidung abgesendet: Meldung erledigt, B 2 Mitteilungen (Eingang + Entscheidung), A bei „Nichts tun“ keine (Schema 102)', async () => {
      const [st, nb, na] = nachEnt.split('|');
      assert.ok(st === 'entschieden:keine' && nb === '2' && na === '0', nachEnt);
    });
    await pruefe('Keine Seitenfehler', async () => assert.deepEqual(fehler, []));
  } finally {
    for (const s of aufraeumen.reverse()) {
      try {
        sql(s);
      } catch (e) {
        console.error('Aufräumen:', s, e.message);
      }
    }
    if (!warMod) sql(`delete from public.moderatoren where user_id='${m}'`);
    if (!gebVorher) sql(`update public.konto_alter set geburtsdatum=null where user_id='${m}'`);
    await browser.close();
  }
  console.log(`\n${pruefungen}/${gesamt} Prüfungen bestanden`);
  if (pruefungen !== gesamt) process.exitCode = 1;
}

main().catch((e) => {
  console.error('FEHL', e.message);
  console.log(`\n${pruefungen}/${gesamt} Prüfungen bestanden`);
  process.exitCode = 1;
});
