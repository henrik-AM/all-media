/*
 * Einstellungsfeedback 16.11., Kasten 10 (E16-10): Speicher, automatische
 * Downloads und Medienqualität — Website mit zwei echten Konten (Kontenpool).
 *
 *   SUPABASE_TOKEN=… [BILDER=<ordner>] node test/e16-10-speicher.js
 *
 * Prüft Verhalten, nicht Quelltext:
 *   10.1  Wahl je Medienart wird gespeichert (user_settings) und wirkt: fremdes
 *         Foto bei „Nie“ als Platzhalter OHNE Netzabruf, Klick lädt; Videos im
 *         Mobilfunk (navigator.connection = cellular) zurückgehalten, im WLAN
 *         geladen; Größengrenze 5 MB hält 6-MB-Foto im Mobilfunk zurück.
 *   10.2  Speicher verwalten zeigt die echten Bytes (gegen medien_objekte),
 *         Chats, große Dateien; Zwischenspeicher leeren ≠ endgültig löschen;
 *         endgültig löschen entfernt Nachricht für beide Konten und die Datei.
 *   10.3  Datensparmodus: Info-i, Schalter mittig, im Mobilfunk kein Foto automatisch.
 *   10.4  Medienqualität: vier Stufen, gespeichert, Kante beim Senden.
 *   10.5  „Herunterladen durch andere“ mit Info-i statt „Downloadeinstellungen“.
 *   Rechte: Größen nur für lesbare Medien, anonym 401.
 */
const KONTENPOOL = require('./_kontenpool').konten();
const { pruefAnmelden, seiteAnmelden } = require('./_anmelden');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { createClient } = require('@supabase/supabase-js');
const { chromium } = require('playwright-core');
const { frage } = require('./_aufraeumen');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');
const M = require('../../gemeinsam/medienwahl');

process.loadEnvFile(path.join(__dirname, '../.env.local'));
const URL_SB = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const ZIEL = (process.env.ZIEL || 'http://localhost:3000/').replace(/\/?$/, '/');
const BILDER = process.env.BILDER || '';
if (BILDER) fs.mkdirSync(BILDER, { recursive: true });
const SCHLUESSEL = ['autoDownloadFotos', 'autoDownloadVideos', 'autoDownloadGrenze', 'medienqualitaet', 'datensparen', 'autoDownload'];

let fehler = 0;
let geprueft = 0;
const pruefe = (name, wahr, zusatz = '') => {
  geprueft++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};
const sql = (t) => `'${String(t).replace(/'/g, "''")}'`;
const bild = (page, name) => (BILDER ? page.screenshot({ path: path.join(BILDER, `${name}.png`) }) : null);

async function anmelden(email, passwort, id) {
  const client = createClient(URL_SB, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await pruefAnmelden(client, { email, password: passwort });
  if (error || data.user?.id !== id) throw new Error(`${email}: ${error?.message || 'falsches Konto'}`);
  return { client, id, token: data.session.access_token };
}
async function api(pfad, konto, optionen = {}) {
  const res = await fetch(new URL(pfad, ZIEL), {
    ...optionen,
    headers: { ...(konto ? { Authorization: 'Bearer ' + konto.token } : {}), ...(optionen.headers || {}) },
    signal: AbortSignal.timeout(60000),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const hochladen = (konto, datei, typ) =>
  api('/api/hochladen/datei?ordner=messages', konto, { method: 'POST', headers: { 'Content-Type': typ }, body: fs.readFileSync(datei) });

function medienErzeugen() {
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'e16-10-'));
  const f = (n) => path.join(ordner, n);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'nullsrc=s=3000x2250,geq=random(1)*255:random(1)*255:random(1)*255', '-frames:v', '1', '-q:v', '3', f('gross.jpg')]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'nullsrc=s=2900x2175,geq=random(1)*255:random(1)*255:random(1)*255', '-frames:v', '1', '-q:v', '3', f('gross2.jpg')]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=800x600:d=1', '-frames:v', '1', '-q:v', '4', f('klein.jpg')]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=640x360:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', f('klein.mp4')]);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=4000x3000:d=1', '-frames:v', '1', '-q:v', '3', f('foto4000.jpg')]);
  return { ordner, f };
}

const gehe = (page, fn, arg) => page.evaluate(fn, arg);
const einstellungen = (page) => page.evaluate(() => { try { closeChat(); } catch {} try { closeOverlay(); } catch {} verlasseExplorer(); state.area = 'settings'; state.settingsNur = null; renderSettings(); });
const blattZu = async (page) => {
  for (let i = 0; i < 6 && (await page.locator('.sheet-backdrop').count()); i++) {
    await page.locator('.sheet [data-sheet-close]').first().click().catch(() => {});
    await page.waitForTimeout(250);
  }
};
const oeffne = async (page, label) => {
  await blattZu(page);
  await einstellungen(page);
  await page.locator(`[data-setting="${label}"]`).first().click();
  await page.locator('.sheet__body').first().waitFor();
  await page.waitForTimeout(300);
};
const wahl = async (page, gruppe, wert) => {
  const antwort = page.waitForResponse((r) => r.url().includes('/api/einstellungen/'), { timeout: 15000 }).catch(() => null);
  await page.locator(`[data-testid="${gruppe}"] [data-wert="${wert}"]`).click();
  await antwort;
  await page.waitForTimeout(250);
};
const dbWert = async (id, s) => (await frage(`select wert from public.user_settings where user_id = ${sql(id)} and schluessel = ${sql(s)}`))?.[0]?.wert ?? null;

async function chatOeffnen(page, chatId) {
  await page.evaluate(() => { verlasseExplorer(); state.area = 'messenger'; render(); });
  await page.waitForTimeout(400);
  await page.evaluate((id) => openChat(id), chatId);
  await page.waitForSelector('#messages', { timeout: 20000 });
  await page.waitForTimeout(2500);
}

(async () => {
  if (!URL_SB || !KEY || !process.env.SUPABASE_TOKEN) {
    console.error('FEHLER  SUPABASE_URL/ANON_KEY/SUPABASE_TOKEN fehlen.');
    process.exit(1);
  }
  const p = await anmelden(KONTENPOOL.pruef, PRUEFKONTO_PASS, KONTENPOOL.pruefId);
  const t = await anmelden(KONTENPOOL.partner, TESTKONTO_PASS, KONTENPOOL.partnerId);
  const { f } = medienErzeugen();
  await frage(`delete from public.user_settings where user_id = ${sql(p.id)} and schluessel in (${SCHLUESSEL.map(sql).join(',')});`);

  const nachrichten = [];
  const pfade = [];
  let browser = null;
  let chatId = null;
  try {
    console.log('\n0. Aufbau: Einzelchat, fremde und eigene Medien');
    // Prüfplätze 2–4 haben keinen Kontakt zueinander; der Chat entsteht als
    // Prüfaufbau direkt in der Datenbank (nur eigene Testkonten) und geht am Ende weg.
    const angelegt = await frage(`insert into public.chats (name, is_group, bereich, created_by)
      select 'Prüflauf E16-10', false, 'messenger', ${sql(t.id)}
      where public.ist_testkonto(${sql(t.id)}) and public.ist_testkonto(${sql(p.id)})
      returning id;`);
    chatId = angelegt?.[0]?.id;
    if (chatId) await frage(`insert into public.chat_members (chat_id, user_id) values (${sql(chatId)}, ${sql(t.id)}), (${sql(chatId)}, ${sql(p.id)});`);
    const mitglieder = chatId ? await frage(`select count(*)::int as n from public.chat_members where chat_id = ${sql(chatId)}`) : null;
    pruefe('Einzelchat Partner ↔ Prüfkonto', mitglieder?.[0]?.n === 2, JSON.stringify(angelegt));
    const senden = async (konto, datei, typ, mediaType) => {
      const hoch = await hochladen(konto, datei, typ);
      if (!hoch.body?.ok) throw new Error('Hochladen: ' + (hoch.body?.error || hoch.status));
      pfade.push({ konto, pfad: hoch.body.pfad });
      const { data, error } = await konto.client.from('messages')
        .insert({ chat_id: chatId, sender_id: konto.id, text: '', media_url: hoch.body.url, media_type: mediaType })
        .select('id').single();
      if (error) throw error;
      nachrichten.push(data.id);
      return { id: data.id, pfad: hoch.body.pfad, url: hoch.body.url, bytes: fs.statSync(datei).size };
    };
    const fremdFoto = await senden(t, f('gross.jpg'), 'image/jpeg', 'image');
    const fremdVideo = await senden(t, f('klein.mp4'), 'video/mp4', 'video');
    const eigenGross = await senden(p, f('gross2.jpg'), 'image/jpeg', 'image');
    pruefe('3 Medien-Nachrichten angelegt (Foto 6 MB, Video, eigenes großes Foto)', nachrichten.length === 3,
      `${M.groesse(fremdFoto.bytes)} · ${M.groesse(fremdVideo.bytes)} · ${M.groesse(eigenGross.bytes)}`);
    // Ein Upload des Partners, der nirgends steckt: für Prüfkonto nicht lesbar.
    const versteckt = await hochladen(t, f('klein.jpg'), 'image/jpeg');
    pfade.push({ konto: t, pfad: versteckt.body.pfad });

    console.log('\n1. Größen-Schnittstelle (Rechte)');
    const anonym = await api('/api/medien/groessen', null, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adressen: [fremdFoto.url] }) });
    pruefe('anonym → 401', anonym.status === 401, String(anonym.status));
    const g = await api('/api/medien/groessen', p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adressen: [fremdFoto.url, versteckt.body.url] }) });
    pruefe('lesbares Chatfoto: echte Bytes', g.body?.groessen?.[fremdFoto.url] === fremdFoto.bytes, JSON.stringify(g.body?.groessen?.[fremdFoto.url]));
    pruefe('nicht lesbare fremde Datei: keine Größe (kein Orakel)', g.body?.groessen?.[versteckt.body.url] === null, JSON.stringify(g.body?.groessen?.[versteckt.body.url]));
    const fremdHost = `https://fremd.example/storage/v1/object/public/media/${fremdFoto.pfad}`;
    const g2 = await api('/api/medien/groessen', p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ adressen: [fremdHost, 42] }) });
    pruefe('fremder Host mit Speicherpfad: keine Größe (R1/11)', g2.body?.ok === true && g2.body?.groessen?.[fremdHost] === null, JSON.stringify(g2.body));
    const endFremd = await api('/api/speicher/endgueltig', p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nachrichtId: fremdFoto.id }) });
    pruefe('fremde Nachricht endgültig löschen → abgelehnt', endFremd.body?.ok === false, endFremd.body?.error);
    const nochDa = await frage(`select media_url is not null as da from public.messages where id = ${sql(fremdFoto.id)}`);
    pruefe('fremde Nachricht danach unverändert', nochDa?.[0]?.da === true);

    browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 430, height: 900 }, timezoneId: 'Europe/Berlin' });
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(90000);
    const abrufe = [];
    page.on('request', (r) => abrufe.push(r.url()));
    const abgerufen = (pfad) => abrufe.some((u) => u.includes(pfad.split('/').pop()));
    await page.goto(ZIEL, { waitUntil: 'load' });
    await page.waitForFunction(() => Boolean(window.Anmeldung), null, { timeout: 15000 });
    await page.evaluate(() => window.Anmeldung.bereit?.catch(() => null));
    const an = await seiteAnmelden(page, KONTENPOOL.pruef, PRUEFKONTO_PASS);
    if (!an.ok) throw new Error(an.fehler);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => typeof renderSettings === 'function' && window.Medienwahl && state.einstellungen, null, { timeout: 90000 });

    console.log('\n2. Abschnitt Speicher (Gegenstand, Info-i, Schalter)');
    await einstellungen(page);
    const zeilen = await page.locator('[data-abschnitt="speicher"] .item__label, .einst-zeile:has([data-toggle="datensparen"]) .item__label').allInnerTexts();
    pruefe('Speicher: Automatischer Download, Speicher verwalten, Medienqualität, Datensparmodus',
      ['Automatischer Download', 'Speicher verwalten', 'Medienqualität', 'Datensparmodus'].every((l) => zeilen.some((z) => z.trim() === l)), zeilen.join(' | '));
    for (const l of ['Automatischer Download', 'Speicher verwalten', 'Datensparmodus', 'Medienqualität']) {
      pruefe(`Info-i an „${l}“`, (await page.locator(`[data-erklaerung="${l}"]`).count()) > 0);
    }
    const lage = await page.evaluate(() => {
      const s = document.querySelector('[data-toggle="datensparen"]');
      const z = s.closest('.einst-zeile');
      const a = s.getBoundingClientRect(), b = z.getBoundingClientRect();
      return { mitte: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2), drin: a.right <= b.right + 0.5 && a.top >= b.top - 0.5 && a.bottom <= b.bottom + 0.5 };
    });
    pruefe('Datensparmodus-Schalter mittig in der Zeile', lage.mitte <= 1.5 && lage.drin, JSON.stringify(lage));
    await page.locator('[data-erklaerung="Datensparmodus"]').first().click();
    await page.waitForTimeout(400);
    const infoText = (await page.locator('.sheet').last().innerText().catch(() => '')) || '';
    pruefe('Info-i Datensparmodus erklärt Feed UND Chats im Mobilfunk', /Feed/.test(infoText) && /Mobilfunk/.test(infoText), infoText.slice(0, 120));
    await bild(page, 'web-10-info-datensparen');
    await blattZu(page);
    await einstellungen(page);
    pruefe('„Downloadeinstellungen“ heißt jetzt „Herunterladen durch andere“',
      !(await page.locator('[data-setting="Downloadeinstellungen"]').count()) && (await page.locator('[data-setting="Herunterladen durch andere"]').count()) > 0);
    pruefe('Info-i an „Herunterladen durch andere“', (await page.locator('[data-erklaerung="Herunterladen durch andere"]').count()) > 0);
    await page.locator('[data-setting="Speicher verwalten"]').first().scrollIntoViewIfNeeded();
    await bild(page, 'web-10-abschnitt-speicher');

    console.log('\n3. Automatischer Download: speichern');
    await oeffne(page, 'Automatischer Download');
    const voreinst = await page.evaluate(() => [...document.querySelectorAll('[data-testid="autodownload-foto"] [aria-checked="true"], [data-testid="autodownload-video"] [aria-checked="true"]')].map((e) => e.dataset.wert));
    pruefe('Voreinstellung: Fotos WLAN und Mobilfunk, Videos nur WLAN', voreinst[0] === M.IMMER && voreinst[1] === M.WLAN, voreinst.join(' / '));
    pruefe('Netz wird angezeigt (Browser ohne Netzmeldung → wie WLAN)', /WLAN/.test(await page.locator('[data-testid="autodownload-netz"]').innerText()));
    await wahl(page, 'autodownload-foto', M.NIE);
    pruefe('S: Fotos „Nie“ in user_settings', (await dbWert(p.id, 'autoDownloadFotos')) === M.NIE);
    await bild(page, 'web-10-autodownload');
    // Serverfehler: Meldung im Blatt, die Wahl springt auf den gespeicherten Wert zurück.
    await page.route('**/api/einstellungen/autoDownloadVideos', (r) => r.fulfill({ json: { ok: false, error: 'kaputt' } }));
    await page.locator(`[data-testid="autodownload-video"] [data-wert="${M.NIE}"]`).click();
    await page.waitForSelector('.sheet .einst-fehler', { timeout: 8000 }).catch(() => {});
    const abgelehnt = await page.evaluate(() => ({
      fehler: document.querySelector('.sheet .einst-fehler')?.textContent || '',
      gewaehlt: document.querySelector('[data-testid="autodownload-video"] [aria-checked="true"]')?.dataset.wert,
    }));
    pruefe('Serverfehler: Meldung im Blatt, Videos bleiben „Nur im WLAN“', /nicht speichern/.test(abgelehnt.fehler) && abgelehnt.gewaehlt === M.WLAN, JSON.stringify(abgelehnt));
    await page.unroute('**/api/einstellungen/autoDownloadVideos');
    pruefe('DB: Videos-Wert nicht geschrieben', (await dbWert(p.id, 'autoDownloadVideos')) === null);
    await blattZu(page);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    await oeffne(page, 'Automatischer Download');
    pruefe('S: nach Neuladen weiter „Nie“',
      (await page.locator(`[data-testid="autodownload-foto"] [data-wert="${M.NIE}"]`).getAttribute('aria-checked')) === 'true');
    await blattZu(page);

    console.log('\n4. Wirkung im Chat (WLAN/unbekannt)');
    abrufe.length = 0;
    await chatOeffnen(page, chatId);
    const platz = page.locator(`[data-anhangladen="${fremdFoto.id}"]`);
    pruefe('W: fremdes Foto bei „Nie“ als Platzhalter', (await platz.count()) === 1);
    // Größe kommt per Nachfrage; unter Last bis 20 s.
    await page.waitForFunction((id) => /MB|KB/.test(document.querySelector(`[data-anhangladen="${id}"]`)?.innerText || ''), fremdFoto.id, { timeout: 20000 }).catch(() => {});
    const platzText = (await platz.innerText().catch(() => '')) || '';
    pruefe('Platzhalter nennt die Größe', platzText.includes(M.groesse(fremdFoto.bytes)), platzText.replace(/\s+/g, ' '));
    pruefe('W: kein Netzabruf der Bilddatei', !abgerufen(fremdFoto.pfad));
    pruefe('Video (WLAN, Voreinstellung) lädt automatisch', (await page.locator(`video.msg__bild[src*="${fremdVideo.pfad.split('/').pop()}"]`).count()) === 1);
    pruefe('Eigenes Foto lädt immer', (await page.locator(`img.msg__bild[src*="${eigenGross.pfad.split('/').pop()}"]`).count()) === 1);
    // Der Chat kann sich neu zeichnen (Echtzeit/Abgleich): bei „nicht mehr im DOM“ erneut versuchen.
    for (let i = 0; i < 3; i++) { if (await page.locator(`[data-anhangladen="${fremdFoto.id}"]`).scrollIntoViewIfNeeded({ timeout: 5000 }).then(() => true).catch(() => false)) break; await page.waitForTimeout(500); }
    await bild(page, 'web-10-chat-platzhalter');
    await platz.click();
    await page.waitForTimeout(2500);
    pruefe('Klick lädt das Foto', (await page.locator(`img.msg__bild[src*="${fremdFoto.pfad.split('/').pop()}"]`).count()) === 1 && abgerufen(fremdFoto.pfad));
    await bild(page, 'web-10-chat-geladen');

    console.log('\n5. Gegenprobe: Fotos „WLAN und Mobilfunk“');
    await oeffne(page, 'Automatischer Download');
    await wahl(page, 'autodownload-foto', M.IMMER);
    await blattZu(page);
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    abrufe.length = 0;
    await chatOeffnen(page, chatId);
    pruefe('W: Foto lädt ohne Klick', (await page.locator(`[data-anhangladen="${fremdFoto.id}"]`).count()) === 0 && (await page.locator(`img.msg__bild[src*="${fremdFoto.pfad.split('/').pop()}"]`).count()) === 1);

    console.log('\n6. Mobilfunk (navigator.connection = cellular)');
    const mobil = await browser.newContext({ viewport: { width: 430, height: 900 }, timezoneId: 'Europe/Berlin' });
    await mobil.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', { configurable: true, value: { type: 'cellular', effectiveType: '4g', addEventListener() {}, removeEventListener() {} } });
    });
    const m = await mobil.newPage();
    m.setDefaultNavigationTimeout(90000);
    const mAbrufe = [];
    m.on('request', (r) => mAbrufe.push(r.url()));
    const mAbgerufen = (pfad) => mAbrufe.some((u) => u.includes(pfad.split('/').pop()));
    await m.goto(ZIEL, { waitUntil: 'load' });
    await m.waitForFunction(() => Boolean(window.Anmeldung), null, { timeout: 15000 });
    await m.evaluate(() => window.Anmeldung.bereit?.catch(() => null));
    if (!(await seiteAnmelden(m, KONTENPOOL.pruef, PRUEFKONTO_PASS)).ok) throw new Error('Anmeldung Mobilfunk');
    await m.reload({ waitUntil: 'load' });
    await m.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    await oeffne(m, 'Automatischer Download');
    pruefe('Netzanzeige „Mobilfunk“', /Mobilfunk/.test(await m.locator('[data-testid="autodownload-netz"]').innerText()));
    await blattZu(m);
    mAbrufe.length = 0;
    await chatOeffnen(m, chatId);
    await m.waitForTimeout(1500);
    pruefe('W: Video im Mobilfunk zurückgehalten (Voreinstellung)', (await m.locator(`[data-anhangladen="${fremdVideo.id}"]`).count()) === 1 && !mAbgerufen(fremdVideo.pfad));
    pruefe('W: Foto 6 MB lädt im Mobilfunk (Grenze 15 MB)', (await m.locator(`img.msg__bild[src*="${fremdFoto.pfad.split('/').pop()}"]`).count()) === 1);
    await bild(m, 'web-10-mobil-video');
    // R1/6: Strengere Grenze von einem anderen Gerät (Einstellungsabgleich) wirkt ohne Neuladen auf das geladene Foto.
    await m.evaluate(() => { state.einstellungen.autoDownloadGrenze = 'Bis 5 MB'; document.dispatchEvent(new CustomEvent('am-einstellungen-geholt')); });
    await m.waitForTimeout(500);
    const sofort = (await m.locator(`[data-anhangladen="${fremdFoto.id}"]`).innerText().catch(() => '')) || '';
    pruefe('W: geladenes Foto wird bei strengerer Grenze sofort Platzhalter (ohne Neuladen)', /Größer als 5 MB/.test(sofort), sofort.replace(/\s+/g, ' '));
    await m.evaluate(() => { state.einstellungen.autoDownloadGrenze = 'Bis 15 MB'; document.dispatchEvent(new CustomEvent('am-einstellungen-geholt')); });
    await m.waitForTimeout(500);
    pruefe('Gegenprobe: Grenze wieder 15 MB → Foto lädt wieder', (await m.locator(`img.msg__bild[src*="${fremdFoto.pfad.split('/').pop()}"]`).count()) === 1);
    // R1/4: Größe nicht ermittelbar (Serverfehler) → im Mobilfunk mit Grenze erst auf Klick.
    const m2 = await mobil.newPage();
    m2.setDefaultNavigationTimeout(90000);
    await m2.route('**/api/medien/groessen', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"error":"Test"}' }));
    const m2Abrufe = [];
    m2.on('request', (r) => m2Abrufe.push(r.url()));
    await m2.goto(ZIEL, { waitUntil: 'load' });
    await m2.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    await chatOeffnen(m2, chatId);
    await m2.waitForTimeout(1500);
    const unbekText = (await m2.locator(`[data-anhangladen="${fremdFoto.id}"]`).innerText().catch(() => '')) || '';
    pruefe('W: unbekannte Größe im Mobilfunk → Platzhalter, kein Abruf', /geprüft|unbekannt/.test(unbekText) && !m2Abrufe.some((u) => u.includes(fremdFoto.pfad.split('/').pop())), unbekText.replace(/\s+/g, ' '));
    const anfragen = m2Abrufe.filter((u) => u.includes('/api/medien/groessen')).length;
    await m2.waitForTimeout(3000);
    pruefe('Keine Anfrage-Schleife bei Fehler (≤ 2 in 3 s)', m2Abrufe.filter((u) => u.includes('/api/medien/groessen')).length - anfragen <= 1, String(m2Abrufe.filter((u) => u.includes('/api/medien/groessen')).length));
    await m2.close();
    // Grenze 5 MB
    await oeffne(m, 'Automatischer Download');
    await wahl(m, 'autodownload-grenze', 'Bis 5 MB');
    pruefe('S: Grenze „Bis 5 MB“ gespeichert', (await dbWert(p.id, 'autoDownloadGrenze')) === 'Bis 5 MB');
    await blattZu(m);
    mAbrufe.length = 0;
    await m.reload({ waitUntil: 'load' });
    await m.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    await chatOeffnen(m, chatId);
    await m.waitForTimeout(2000);
    const grenzText = (await m.locator(`[data-anhangladen="${fremdFoto.id}"]`).innerText().catch(() => '')) || '';
    pruefe('W: 6-MB-Foto über 5-MB-Grenze im Mobilfunk zurückgehalten', /Größer als 5 MB/.test(grenzText) && !mAbgerufen(fremdFoto.pfad), grenzText.replace(/\s+/g, ' '));
    await bild(m, 'web-10-mobil-grenze');
    // Datensparmodus
    await oeffne(m, 'Automatischer Download');
    await wahl(m, 'autodownload-grenze', 'Ohne Grenze');
    await blattZu(m);
    await einstellungen(m);
    const schalten = m.waitForResponse((r) => r.url().includes('/api/einstellungen/'), { timeout: 15000 }).catch(() => null);
    await m.locator('[data-toggle="datensparen"]').click();
    await schalten;
    pruefe('S: Datensparmodus „an“ gespeichert', (await dbWert(p.id, 'datensparen')) === 'an');
    mAbrufe.length = 0;
    await m.reload({ waitUntil: 'load' });
    await m.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    await chatOeffnen(m, chatId);
    await m.waitForTimeout(1500);
    const dsText = (await m.locator(`[data-anhangladen="${fremdFoto.id}"]`).innerText().catch(() => '')) || '';
    pruefe('W: Datensparmodus hält Foto im Mobilfunk zurück (trotz „Ohne Grenze“)', /Datensparmodus/.test(dsText) && !mAbgerufen(fremdFoto.pfad), dsText.replace(/\s+/g, ' '));
    await bild(m, 'web-10-mobil-datensparen');
    // WLAN-Seite zum Vergleich mit Datensparmodus an: Foto lädt
    await page.reload({ waitUntil: 'load' });
    await page.waitForFunction(() => window.Medienwahl && state.einstellungen, null, { timeout: 90000 });
    await chatOeffnen(page, chatId);
    pruefe('Gegenprobe: Datensparmodus wirkt im WLAN nicht auf Chatfotos', (await page.locator(`img.msg__bild[src*="${fremdFoto.pfad.split('/').pop()}"]`).count()) === 1);
    await mobil.close();

    console.log('\n7. Medienqualität');
    await oeffne(page, 'Medienqualität');
    const stufen = await page.locator('[data-testid="medienqualitaet-wahl"] [data-wert]').evaluateAll((e) => e.map((x) => x.dataset.wert));
    pruefe('vier Stufen inkl. 1080p und Original', stufen.join(',') === M.QUALI_WAHL.join(',') && /1080/.test(await page.locator('[data-testid="medienqualitaet-wahl"]').innerText()), stufen.join(','));
    pruefe('Voreinstellung Standard', (await page.locator('[data-testid="medienqualitaet-wahl"] [data-wert="Standard"]').getAttribute('aria-checked')) === 'true');
    await wahl(page, 'medienqualitaet-wahl', 'Hoch');
    pruefe('S: „Hoch“ in user_settings', (await dbWert(p.id, 'medienqualitaet')) === 'Hoch');
    await bild(page, 'web-10-medienqualitaet');
    await blattZu(page);
    pruefe('Zeile zeigt „Hoch“', (await page.locator('[data-setting="Medienqualität"] .item__value').innerText()).trim() === 'Hoch');
    // Wirkung: der Beitragsweg verkleinert auf die Kante der Stufe.
    const masse = await page.evaluate(async (b64) => {
      const datei = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'f.jpg', { type: 'image/jpeg' });
      const v = window.Medienwahl.vorgabe(einstellungenLaden());
      const daten = await bildVerkleinern(datei, v.bildKante || 8192, v.bildQualitaet);
      const img = new Image();
      await new Promise((r) => { img.onload = r; img.src = daten; });
      return { stufe: v.stufe, w: img.width, h: img.height };
    }, fs.readFileSync(f('foto4000.jpg')).toString('base64'));
    pruefe('W: „Hoch“ → Foto 4000×3000 wird 3072×2304', masse.w === 3072 && masse.h === 2304, JSON.stringify(masse));
    await oeffne(page, 'Medienqualität');
    await wahl(page, 'medienqualitaet-wahl', 'Datensparend');
    await blattZu(page);
    const masse2 = await page.evaluate(async (b64) => {
      const datei = new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'f.jpg', { type: 'image/jpeg' });
      const v = window.Medienwahl.vorgabe(einstellungenLaden());
      const img = new Image();
      await new Promise(async (r) => { img.onload = r; img.src = await bildVerkleinern(datei, v.bildKante || 8192, v.bildQualitaet); });
      return { stufe: v.stufe, w: img.width, h: img.height };
    }, fs.readFileSync(f('foto4000.jpg')).toString('base64'));
    pruefe('Gegenprobe: „Datensparend“ → 1280×960', masse2.w === 1280 && masse2.h === 960, JSON.stringify(masse2));

    console.log('\n8. Speicher verwalten');
    // R1/3: eigener Upload, der in keiner Nachricht steckt (z. B. nach abgebrochenem Löschen).
    const lose = await hochladen(p, f('klein.jpg'), 'image/jpeg');
    pfade.push({ konto: p, pfad: lose.body.pfad });
    await oeffne(page, 'Speicher verwalten');
    await page.waitForSelector('[data-testid="speicher-eigene"]', { timeout: 30000 });
    const soll = (await frage(`select coalesce(sum(bytes),0)::bigint as b, count(*)::int as n from public.medien_objekte where owner_id = ${sql(p.id)}`))?.[0];
    const eigeneText = await page.locator('[data-testid="speicher-eigene"]').innerText();
    pruefe('Eigene Uploads = medien_objekte (Bytes und Anzahl)', eigeneText.includes(M.groesse(Number(soll.b))) && eigeneText.includes(`${soll.n} Dateien`), `${eigeneText} vs ${M.groesse(Number(soll.b))} · ${soll.n}`);
    pruefe('Chat mit Partner unter „Medien je Chat“', (await page.locator('[data-testid="speicher-chat"]').count()) > 0);
    const gross = await page.locator('[data-testid="speicher-gross"]').allInnerTexts();
    pruefe('Große Dateien: fremdes 6-MB-Foto ohne Löschknopf', gross.some((z) => z.includes(M.groesse(fremdFoto.bytes)) && /nur der Absender/.test(z)));
    pruefe('Große Dateien: eigenes Foto mit Löschknopf', (await page.locator(`[data-endgueltig="${eigenGross.id}"]`).count()) === 1);
    pruefe('Keine erfundene Zeile „wird beim Beenden geleert“', !(await page.locator('.sheet').last().innerText()).includes('wird beim Beenden geleert'));
    await bild(page, 'web-10-speicher');
    // Zwischenspeicher leeren
    const eigeneVorher = await page.evaluate(() => localStorage.getItem('am-eigene-medien'));
    await page.evaluate(async () => {
      localStorage.setItem('am-eigene-medien', JSON.stringify({ ...(JSON.parse(localStorage.getItem('am-eigene-medien') || '{}')), pruef: 'data:image/jpeg;base64,' + 'A'.repeat(5000) }));
      const c = await caches.open('e16-10-pruef'); await c.put('/e16-10-pruef', new Response('x'.repeat(2000)));
    });
    page.once('dialog', (d) => d.accept());
    await page.locator('[data-speicher-leeren]').click();
    await page.waitForTimeout(800);
    const nachLeeren = await page.evaluate(async () => ({ eigene: JSON.parse(localStorage.getItem('am-eigene-medien') || '{}'), caches: await caches.keys() }));
    pruefe('Leeren: eigene gesendete Chatfotos bleiben (R1)', !!nachLeeren.eigene.pruef, Object.keys(nachLeeren.eigene).length + ' Einträge');
    pruefe('Leeren: Zwischenspeicher (Cache Storage) geleert', !nachLeeren.caches.includes('e16-10-pruef'), nachLeeren.caches.join(','));
    pruefe('Leeren: nichts aus den Chats entfernt', (await frage(`select count(*)::int as n from public.messages where chat_id = ${sql(chatId)} and media_url is not null`))?.[0]?.n === 3);
    pruefe('Blatt zeigt eigene Chatfotos getrennt', /bleiben beim Leeren/.test(await page.locator('.sheet').last().innerText()));
    await page.evaluate((v) => { if (v == null) localStorage.removeItem('am-eigene-medien'); else localStorage.setItem('am-eigene-medien', v); }, eigeneVorher);
    // R1/7: gezielt aufräumen — Chat wählen, nur Fotos/Videos zeigen.
    await page.locator('[data-testid="speicher-chat"]').first().click();
    await page.waitForTimeout(300);
    pruefe('Chat gewählt: Liste zeigt Dateien dieses Chats (auch kleine)', /Dateien in/i.test(await page.locator('.sheet').last().innerText()) && (await page.locator('[data-testid="speicher-gross"]').count()) >= 3, String(await page.locator('[data-testid="speicher-gross"]').count()));
    await page.locator('[data-testid="speicher-filter-video"]').click();
    await page.waitForTimeout(300);
    const nurVideo = await page.locator('[data-testid="speicher-gross"]').allInnerTexts();
    pruefe('Filter „Videos“: nur Videos', nurVideo.length >= 1 && nurVideo.every((z) => /Video/.test(z)), nurVideo.join(' | ').slice(0, 120));
    await page.locator('[data-testid="speicher-filter-alle"]').click();
    await bild(page, 'web-10-speicher-chatfilter');
    await page.locator('[data-testid="speicher-filter-chat-weg"]').click();
    await page.waitForTimeout(300);
    // Nicht mehr verwendet: anzeigen und löschen (nur eigene, unbenutzte Dateien)
    const loseKnopf = page.locator(`[data-unbenutzt="${lose.body.pfad}"]`);
    pruefe('„Nicht mehr verwendet“ zeigt den losen eigenen Upload', (await loseKnopf.count()) === 1);
    pruefe('fremder loser Upload erscheint nicht', (await page.locator(`[data-unbenutzt="${versteckt.body.pfad}"]`).count()) === 0);
    await loseKnopf.scrollIntoViewIfNeeded();
    await bild(page, 'web-10-speicher-unbenutzt');
    page.once('dialog', (d) => d.accept());
    const loseWeg = page.waitForResponse((r) => r.url().includes('/api/medien/loeschen'), { timeout: 60000 }).catch(() => null);
    await loseKnopf.click();
    const loseAntwort = await (await loseWeg)?.json().catch(() => null);
    await page.waitForTimeout(1500);
    pruefe('DB: loser Upload gelöscht', loseAntwort?.ok === true && (await frage(`select count(*)::int as n from public.medien_objekte where pfad = ${sql(lose.body.pfad)}`))?.[0]?.n === 0, JSON.stringify(loseAntwort));
    // Endgültig löschen
    page.once('dialog', (d) => d.accept());
    const weg = page.waitForResponse((r) => r.url().includes('/api/speicher/endgueltig'), { timeout: 30000 }).catch(() => null);
    await page.locator(`[data-endgueltig="${eigenGross.id}"]`).click();
    const wegAntwort = await (await weg)?.json().catch(() => null);
    await page.waitForTimeout(1500);
    pruefe('Endgültig löschen meldet Erfolg', wegAntwort?.ok === true && wegAntwort?.dateiGeloescht === true, JSON.stringify(wegAntwort));
    const zeile = (await frage(`select deleted_at is not null as weg, media_url from public.messages where id = ${sql(eigenGross.id)}`))?.[0];
    pruefe('DB: Nachricht zurückgenommen, Anhang entfernt', zeile?.weg === true && zeile?.media_url === null, JSON.stringify(zeile));
    const objekt = await frage(`select count(*)::int as n from public.medien_objekte where pfad = ${sql(eigenGross.pfad)}`);
    pruefe('DB: Datei aus medien_objekte entfernt', objekt?.[0]?.n === 0);
    const { data: partnerSicht } = await t.client.from('messages').select('media_url, deleted_at').eq('id', eigenGross.id).maybeSingle();
    pruefe('Zweites Konto sieht den Anhang nicht mehr', !partnerSicht?.media_url && !!partnerSicht?.deleted_at, JSON.stringify(partnerSicht));
    pruefe('Liste aktualisiert (kein Löschknopf mehr)', (await page.locator(`[data-endgueltig="${eigenGross.id}"]`).count()) === 0);
    await bild(page, 'web-10-speicher-geloescht');

    console.log('\n9. Download-Erlaubnis für andere');
    await oeffne(page, 'Herunterladen durch andere');
    const sichtText = await page.locator('.sheet').last().innerText();
    pruefe('Blatt erklärt: andere Personen, nicht eigener Download, Bildschirmfotos', /andere Personen/.test(sichtText) && /automatischen Download/.test(sichtText) && /Bildschirmfotos/.test(sichtText), sichtText.slice(0, 160));
    pruefe('Blatt verspricht keinen Kopierschutz (R1)', /kein vollständiger Kopierschutz|Ein vollständiger Kopierschutz ist das nicht/.test(sichtText) && !/lehnt den Weg/.test(sichtText));
    // R1/8: Fehler bei der Erlaubnisfrage → nein (fail closed).
    const erl = await page.evaluate(async () => (await (await fetch('/api/download-erlaubt/keine-uuid')).json()));
    pruefe('Download-Erlaubnis bei Fehler: nein', erl?.erlaubt === false, JSON.stringify(erl));
    await bild(page, 'web-10-download-erlaubnis');
    await blattZu(page);

    if (BILDER) {
      console.log('\n10. Ansicht: dunkel, 320 px, große Schrift');
      await page.evaluate(() => { state.einstellungen.theme = 'dark'; darstellungAnwenden(); });
      await oeffne(page, 'Automatischer Download');
      await bild(page, 'web-10-autodownload-dunkel');
      await page.setViewportSize({ width: 320, height: 800 });
      await page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      await oeffne(page, 'Speicher verwalten');
      await page.waitForSelector('[data-testid="speicher-eigene"]', { timeout: 30000 });
      await bild(page, 'web-10-speicher-schmal-gross');
      const ueber = await page.evaluate(() => [...document.querySelectorAll('.sheet *')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX === 'visible' && e.getBoundingClientRect().right > innerWidth + 1).length);
      pruefe('320 px / große Schrift: nichts ragt aus dem Blatt', ueber === 0, String(ueber));
    }
  } catch (e) {
    fehler++;
    console.log('  FEHL Abbruch: ' + (e?.stack || e?.message || e));
  } finally {
    if (browser) await browser.close().catch(() => {});
    // Aufräumen: eigene Testnachrichten zurücknehmen, Dateien löschen, Einstellungen zurück.
    for (const id of nachrichten) {
      await frage(`update public.messages set deleted_at = now(), text = '', media_url = null, media_type = null where id = ${sql(id)} and deleted_at is null;`).catch(() => {});
    }
    for (const { konto, pfad } of pfade) {
      await api('/api/medien/loeschen', konto, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pfad }) }).catch(() => {});
    }
    await frage(`delete from public.user_settings where user_id = ${sql(p.id)} and schluessel in (${SCHLUESSEL.map(sql).join(',')});`).catch(() => {});
    if (chatId) await frage(`delete from public.chats where id = ${sql(chatId)} and name = 'Prüflauf E16-10';`).catch(() => {});
    // Zweiter Durchgang: was noch liegt (z. B. Speicher kurz nicht erreichbar), erneut löschen.
    const liegt = await frage(`select pfad from public.medien_objekte where pfad in (${pfade.map((x) => sql(x.pfad)).join(',') || "''"})`).catch(() => []);
    for (const { pfad } of liegt || []) {
      const x = pfade.find((y) => y.pfad === pfad);
      const r = await api('/api/medien/loeschen', x.konto, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pfad }) }).catch((e) => ({ body: { error: e.message } }));
      if (!r.body?.ok) console.log('  Rest nicht löschbar: ' + pfad + ' — ' + (r.body?.error || r.status));
    }
    const rest = await frage(`select count(*)::int as n from public.medien_objekte where pfad in (${pfade.map((x) => sql(x.pfad)).join(',') || "''"})`).catch(() => null);
    console.log(`\n  Aufgeräumt: ${nachrichten.length} Nachrichten, Restdateien ${rest?.[0]?.n ?? '?'}`);
  }
  console.log(`\n${geprueft - fehler}/${geprueft} bestanden`);
  process.exit(fehler ? 1 : 0);
})();
