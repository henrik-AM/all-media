#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 7 im Browser, lokale Supabase, zwei Konten:
 * Emojis, eigene Sticker, GIF aus der Galerie, GIF-Suche über KLIPY.
 *
 *   npm run test:expo-web-m23-7   (NUR=sticker|galerie|suche|alter|gruppe|schutz|konto, GROESSE=handy|desktop)
 *   KLIPY_AN=0 … NUR=aus          (Server mit ausgeschalteter Suche)
 *
 * KLIPY ist hier immer eine Attrappe: Der Browser fängt api.klipy.com und
 * static.klipy.com ab und zählt mit. NICHT hier: Regeln der Datenbank im
 * Einzelnen (_probe190.js), Textformat (chatkarten.js), Galerie und Zuschnitt
 * auf dem Gerät (Simulator, Emulator).
 */
const { randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const FOTO = path.join(__dirname, 'medien-m23-7/streifen.jpg'), GIF = path.join(__dirname, 'medien-m23-7/kugel.gif');
const GIFBYTES = fs.readFileSync(GIF);
const da = (l) => l.isVisible().catch(() => false);
const zahl = async (q) => Number((await sql(q))[0].n);

/** KLIPY-Attrappe: merkt sich jede Anfrage. */
async function klipy(ctx) {
  const k = ctx.klipy = { api: [], bild: [], fehler: 0, warte: 0 };
  await ctx.route('https://api.klipy.com/**', async (r) => {
    const u = new URL(r.request().url());
    k.api.push({ pfad: u.pathname, q: Object.fromEntries(u.searchParams), kopf: r.request().headers(), body: r.request().postData() });
    if (k.fehler) return r.fulfill({ status: k.fehler, headers: { 'Access-Control-Allow-Origin': '*' }, body: 'nein' });
    const wort = u.searchParams.get('q') || 'vorschlag', seite = Number(u.searchParams.get('page'));
    const bild = (g, n) => ({ gif: { url: `https://static.klipy.com/ii/${wort.replace(/[^a-z0-9]/gi, '')}/${n}-${g}.gif`, width: 160, height: 120, size: 2000 } });
    const data = wort === 'nichts' ? [] : Array.from({ length: 8 }, (_, i) => { const n = (seite - 1) * 8 + i; return { id: `${wort}-${n}`, title: `${wort} ${n}`, type: 'gif', file: { sm: bild('sm', n), xs: bild('xs', n) } }; });
    if (data.length) data.push({ id: 'werbung', type: 'ad', content: '<iframe>' }, { id: 'fremd', title: 'fremd', type: 'gif', file: { sm: { gif: { url: 'https://boese.example/a.gif', width: 10, height: 10 } } } });
    return r.fulfill({ headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: JSON.stringify({ result: true, data: { data, current_page: seite, per_page: 24, has_next: seite < 2 } }) });
  });
  await ctx.route('https://static.klipy.com/**', (r) => { k.bild.push({ url: r.request().url(), kopf: r.request().headers() }); return r.fulfill({ body: GIFBYTES, contentType: 'image/gif' }); });
}

/** Alter nur für dieses Prüfkonto; die Auslöser der Tabelle ließen es sonst nicht zu. */
const alter = (konto, datum) => sql(`begin; set local session_replication_role = replica; update konto_alter set geburtsdatum = ${datum}, status = 'frei' where user_id = '${konto}' and public.ist_testkonto('${konto}'); commit; select 1 as n`);
const ERWACHSEN = `date '1990-01-01'`, FUENFZEHN = `(current_date - interval '15 years')::date`, SECHZEHN = `(current_date - interval '16 years')::date`;

async function aufbau(g) {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID(), COMM: randomUUID(), KANAL: randomUUID() };
  o.gruppe = 'Stickergruppe ' + o.VIELE.slice(0, 5);
  const paar = `(user_id='${ICH}' and %='${DU}') or (user_id='${DU}' and %='${ICH}')`;
  o.weg = async () => {
    for (const q of [`delete from blocks where ${paar.replace(/%/g, 'blocked_user_id')} returning user_id`,
      `delete from chats c where (not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')) or c.id='${o.VIELE}' returning id`,
      `delete from communities where id='${o.COMM}' returning id`, `delete from sticker_sammlung where user_id in ('${ICH}','${DU}') returning id`,
      `delete from contacts where ${paar.replace(/%/g, 'contact_id')} returning user_id`]) await sql(q).catch((e) => console.log('  Aufräumen:', e.message));
    for (const k of [ICH, DU]) await alter(k, ERWACHSEN);
  };
  await o.weg();
  await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') returning user_id`);
  await sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'${o.gruppe}','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) select c, u from unnest(array['${o.ZWEI}','${o.VIELE}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u on conflict do nothing returning user_id`);
  await sql(`insert into communities(id,name,created_by) values('${o.COMM}','Sticker ${o.COMM.slice(0, 5)}','${ICH}') returning id`);
  await sql(`insert into community_members(community_id,user_id) values('${o.COMM}','${ICH}'),('${o.COMM}','${DU}') on conflict do nothing returning user_id`);
  await sql(`insert into community_channels(id,community_id,name,slug) values('${o.KANAL}','${o.COMM}','bilder','bilder') returning id`);
  const auf = async (konto) => { const c = await A.fenster(g); await klipy(c); const s = await c.newPage(); await A.anmelden(s, konto); return [c, s]; };
  [o.ctx, o.s] = await auf(KONTO.pruef);
  [o.pctx, o.p] = await auf(KONTO.partner);
  o.chat = async (s, cid = o.ZWEI) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + cid).click(); await id(s, 'chat-eingabe').waitFor(); };
  o.kanal = async (s) => { await s.goto(`${BASIS}/?bereich=communities`); await A.angemeldet(s); await text(s, `Sticker ${o.COMM.slice(0, 5)}`).click(); await text(s, 'bilder', false).click(); await id(s, 'chat-eingabe').waitFor(); };
  return o;
}
const mit = (f) => async (g) => { const o = await aufbau(g); try { await f(o, g); o.ctx.protokoll.fehler.push(...o.pctx.protokoll.fehler); o.ctx.protokoll.csp.push(...o.pctx.protokoll.csp); return o.ctx; } catch (e) { await A.bilder(`m23-7-fehler-${g}`); throw e; } finally { await o.weg(); } };

const blatt = async (s, reiter) => { await id(s, 'chat-sticker').click(); if (reiter) await id(s, 'blatt-reiter-' + reiter).click(); };
const zu = async (s) => { await id(s, 'blatt-zurueck').click(); await bis(async () => !(await da(id(s, 'blatt-reiter-emoji')))); };
const blattZu = (s, ms = 20000) => bis(async () => !(await da(id(s, 'blatt-reiter-emoji'))), ms);
const waehlen = async (s, knopf, datei) => { const w = s.waitForEvent('filechooser'); await id(s, knopf).click(); await (await w).setFiles(datei); };
const erstellen = async (s, form) => { await waehlen(s, 'sticker-neu', FOTO); await id(s, 'sticker-rahmen').waitFor(); if (form) await id(s, 'sticker-form-' + form).click(); await id(s, 'sticker-speichern').click(); await bis(() => da(id(s, 'blatt-reiter-sticker')), 15000); };
const eigene = (s) => s.getByTestId('sticker-eigen').filter({ visible: true });
const bilderIm = (s) => s.getByTestId('chat-sticker-flaeche').filter({ visible: true });
const geladen = (l) => l.locator('img').last().evaluate((b) => b.complete && b.naturalWidth).catch(() => 0);
const menue = async (l, s, punkt) => { await l.click({ delay: 700 }); await text(s, punkt).click(); };
/** Die Bytes des Bilds, wie der Browser sie zeigt. */
const bytes = (l) => l.locator('img').last().evaluate(async (b) => Array.from(new Uint8Array(await (await fetch(b.src)).arrayBuffer()))).then((a) => Buffer.from(a));

A.laufen({
  sticker: mit(async (o, g) => {
    const { s, p } = o; await o.chat(s); await o.chat(p);
    await blatt(s);
    pruefe('7.1 Reiter Emojis, Sticker, GIF; Emojis unter „Emojis“', await da(text(s, 'Emojis')) && await da(id(s, 'blatt-emoji')) && (await id(s, 'blatt-reiter-emoji').getAttribute('aria-selected')) === 'true');
    await A.bilder(`m23-7-emojis-${g}`);
    const e = (await s.getByTestId('blatt-emoji').first().innerText()).trim(); await s.getByTestId('blatt-emoji').first().click();
    await id(s, 'blatt-reiter-sticker').click();
    pruefe('7.1 Unter „Sticker“ kein Emoji, Leertext mit Weg', !!(await bis(() => da(id(s, 'sticker-leer')))) && !(await da(id(s, 'blatt-emoji'))));
    await zu(s);
    pruefe('7.1 Emoji steht im Entwurf, nichts gesendet', (await id(s, 'chat-eingabe').inputValue()) === e && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}'`)) === 0);
    await id(s, 'chat-eingabe').fill('');
    // Zuschneiden: rechter Rand (blau), Kreis.
    await blatt(s, 'sticker'); await waehlen(s, 'sticker-neu', FOTO); const r = await id(s, 'sticker-rahmen').boundingBox();
    await id(s, 'sticker-form-kreis').click();
    await s.mouse.move(r.x + 200, r.y + 100); await s.mouse.down(); await s.mouse.move(r.x + 100, r.y + 100, { steps: 5 }); await s.mouse.move(r.x - 100, r.y + 100, { steps: 5 }); await s.mouse.up();
    await A.bilder(`m23-7-zuschnitt-${g}`);
    await id(s, 'sticker-speichern').click();
    pruefe('7.2 Sticker liegt in der Sammlung', !!(await bis(async () => (await eigene(s).count()) === 1, 15000)));
    const [z] = await sql(`select form, media_url from sticker_sammlung where user_id='${ICH}'`);
    pruefe('7.2 Form und offene Bilddatei gespeichert', z?.form === 'kreis' && /\/messages\/[^/]+\.jpg$/.test(z.media_url) && !/amk|dok/.test(z.media_url), JSON.stringify(z));
    const farbe = await eigene(s).first().locator('img').evaluate(async (b) => { await b.decode(); const c = document.createElement('canvas'); c.width = b.naturalWidth; c.height = b.naturalHeight; const x = c.getContext('2d'); const n = await createImageBitmap(await (await fetch(b.src)).blob()); x.drawImage(n, 0, 0); return [c.width, c.height, ...x.getImageData(400, 256, 1, 1).data]; });
    pruefe('7.2 Quadratisch 512, gezeigter Ausschnitt stimmt (rechts blau)', farbe[0] === 512 && farbe[1] === 512 && farbe[4] > 150 && farbe[2] < 90, farbe.join());
    // Senden, doppelt getippt
    await eigene(s).first().dblclick(); await blattZu(s);
    pruefe('7.2 Sticker kommt beim Partner an, ohne Neuladen', !!(await bis(async () => (await bilderIm(p).count()) === 1 && (await geladen(bilderIm(p).first())) === 512, 20000)));
    pruefe('Doppeltipp sendet einmal', (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}'`)) === 1);
    const [n] = await sql(`select krypto, coalesce(text,'') text, media_type, media_url from messages where chat_id='${o.ZWEI}'`);
    pruefe('7.4 Im Zweierchat verschlüsselt, eigene Kopie der Datei', Number(n.krypto) > 0 && n.text === '' && n.media_type === 'sticker' && /\.amk\.jpg$/.test(n.media_url) && n.media_url !== z.media_url, JSON.stringify(n));
    const rund = await bilderIm(p).first().evaluate((x) => getComputedStyle(x).borderRadius);
    const grund = await bilderIm(p).first().evaluate((x) => { for (let y = x.parentElement; y; y = y.parentElement) if (y.getAttribute('data-testid')?.startsWith('nachricht-')) return 'durchsichtig'; else if (!/rgba\(0, 0, 0, 0\)|transparent/.test(getComputedStyle(y).backgroundColor)) return getComputedStyle(y).backgroundColor; });
    pruefe('7.3 Kreis und ohne Blase', rund === '75px' && grund === 'durchsichtig', `${rund} ${grund}`);
    await A.bilder(`m23-7-sticker-${g}`);
    // Speichern, zurückschicken
    await bilderIm(p).first().click({ delay: 700 });
    pruefe('7.3/7.4 Menü: Weiterleiten, Speichern, Melden; kein Bearbeiten', !!(await bis(() => da(text(p, 'Sticker speichern')))) && await da(text(p, 'Weiterleiten')) && await da(text(p, 'Melden')) && !(await da(text(p, 'Bearbeiten'))));
    await text(p, 'Sticker speichern').click();
    pruefe('7.3 Gespeichert in der Sammlung des Partners', !!(await bis(async () => (await zahl(`select count(*)::int n from sticker_sammlung where user_id='${DU}' and form='kreis'`)) === 1, 15000)));
    await blatt(p, 'sticker'); await bis(async () => (await eigene(p).count()) === 1); await eigene(p).first().click(); await blattZu(p);
    pruefe('7.3 Weitergeschickt', !!(await bis(async () => (await bilderIm(s).count()) === 2 && (await geladen(bilderIm(s).last())) === 512, 20000)));
    await menue(bilderIm(p).first(), p, 'Weiterleiten'); await text(p, o.gruppe).click(); await text(p, 'An 1 Chat weiterleiten').click();
    pruefe('7.3 Weitergeleitet in die Gruppe, dort offen', !!(await bis(async () => (await zahl(`select count(*)::int n from messages where chat_id='${o.VIELE}' and media_type='sticker' and media_url ~ '\\.jpg$' and media_url !~ 'amk'`)) === 1, 15000)));
    // Löschen aus der Sammlung: Zeile und Datei weg, gesendete bleiben
    await blatt(s, 'sticker'); await id(s, 'sticker-bearbeiten').click(); await eigene(s).first().click(); await id(s, 'sticker-loeschen-ja').click();
    const name = z.media_url.split('/media/')[1];
    pruefe('7.3 Gelöscht: Zeile und Datei weg', !!(await bis(async () => (await zahl(`select (select count(*) from sticker_sammlung where user_id='${ICH}')::int + (select count(*) from storage.objects where name='${name}')::int n`)) === 0)) && await da(id(s, 'sticker-leer')));
    await zu(s); await o.chat(p);
    pruefe('… der gesendete bleibt sichtbar', !!(await bis(async () => (await bilderIm(p).count()) === 2 && (await geladen(bilderIm(p).first())) === 512, 20000)));
    await id(p, 'chat-zurueck').click();
    pruefe('Vorschau in der Chatliste', !!(await bis(() => da(p.getByText('🏷️ Sticker').filter({ visible: true }).first()))));
    // Zurücknehmen
    await o.chat(s); await bis(async () => (await bilderIm(s).count()) === 2, 15000); await menue(bilderIm(s).first(), s, 'Zurücknehmen');
    pruefe('Zurückgenommen verschwindet sofort', !!(await bis(async () => (await bilderIm(s).count()) === 1)) && await da(text(s, 'Diese Nachricht wurde zurückgenommen')));
  }),

  galerie: mit(async (o, g) => {
    const { s, p } = o; await o.chat(s); await o.chat(p);
    await blatt(s, 'gif'); await waehlen(s, 'gif-galerie', FOTO);
    pruefe('7.7 Foto statt GIF: Satz im Blatt, nichts gesendet', !!(await bis(() => da(id(s, 'blatt-meldung')))) && /kein GIF/.test(await id(s, 'blatt-meldung').innerText()) && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}'`)) === 0);
    const riese = path.join(require('node:os').tmpdir(), `m237-${process.pid}.gif`); fs.writeFileSync(riese, Buffer.concat([GIFBYTES, Buffer.alloc(11 * 1024 * 1024)]));
    await waehlen(s, 'gif-galerie', riese); pruefe('GIF über 10 MB: Satz im Blatt, nichts gesendet', !!(await bis(async () => /zu groß/.test(await id(s, 'blatt-meldung').innerText().catch(() => '')))) && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}'`)) === 0); fs.unlinkSync(riese);
    // Langsames Netz: Das Blatt bleibt bis zur Antwort, ein zweiter Tipp sendet nichts.
    await s.route(/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/, async (r) => { if (r.request().method() === 'POST') await new Promise((w) => setTimeout(w, 4000)); await r.continue().catch(() => {}); });
    await waehlen(s, 'gif-galerie', GIF); await s.waitForTimeout(1500);
    pruefe('Langsames Senden: Blatt wartet, Knopf gesperrt', await da(id(s, 'gif-galerie')) && (await id(s, 'gif-galerie').getAttribute('aria-disabled')) === 'true');
    await id(s, 'blatt-zurueck').click(); await s.waitForTimeout(300); pruefe('… Schließen während des Sendens wirkt nicht', await da(id(s, 'gif-galerie')));
    await blattZu(s); await s.unroute(/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/);
    const gp = id(p, 'chat-gif-bild'); await bis(() => da(gp), 20000);
    pruefe('7.7 GIF kommt Byte für Byte an, also läuft es', (await bytes(gp)).equals(GIFBYTES));
    const [n] = await sql(`select krypto, coalesce(text,'') text, media_type, media_url from messages where chat_id='${o.ZWEI}'`);
    pruefe('7.7 Verschlüsselt', Number(n.krypto) > 0 && n.media_type === 'gif' && /\.amk\.jpg$/.test(n.media_url) && n.text === '', JSON.stringify(n));
    await A.bilder(`m23-7-galerie-${g}`);
    await o.chat(s); pruefe('7.7 Beim Absender auch nach dem Neuladen', !!(await bis(() => da(id(s, 'chat-gif-bild')), 15000)) && (await bytes(id(s, 'chat-gif-bild'))).equals(GIFBYTES));
    await menue(gp, p, 'Weiterleiten'); await text(p, o.gruppe).click(); await text(p, 'An 1 Chat weiterleiten').click();
    await bis(async () => (await zahl(`select count(*)::int n from messages where chat_id='${o.VIELE}' and media_type='gif'`)) === 1, 15000); await o.chat(s, o.VIELE);
    pruefe('7.7 Weitergeleitet in die Gruppe, unverändert', !!(await bis(() => da(id(s, 'chat-gif-bild')), 15000)) && (await bytes(id(s, 'chat-gif-bild'))).equals(GIFBYTES));
    // Kein Netz: Meldung im Blatt, Datei wieder weg.
    const vorher = await zahl(`select count(*)::int n from storage.objects where name like 'messages/${ICH}%'`);
    await s.route(/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/, (r) => (r.request().method() === 'POST' ? r.abort() : r.continue())); await blatt(s, 'gif'); await waehlen(s, 'gif-galerie', GIF);
    pruefe('Senden scheitert: Satz im Blatt, keine Datei bleibt liegen', !!(await bis(() => da(id(s, 'blatt-meldung')), 15000)) && !!(await bis(async () => (await zahl(`select count(*)::int n from storage.objects where name like 'messages/${ICH}%'`)) === vorher)));
    await s.unroute(/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/);
    pruefe('Galerie-GIF ruft KLIPY nie auf', !o.ctx.klipy.api.length && !o.ctx.klipy.bild.length && !o.pctx.klipy.bild.length);
  }),

  suche: mit(async (o, g) => {
    const { s, p } = o; const k = o.ctx.klipy, pk = o.pctx.klipy; await alter(ICH, SECHZEHN); await o.chat(s); await o.chat(p);
    await blatt(s, 'gif');
    pruefe('7.6 Vor der ersten Suche steht der Dienst da', !!(await bis(() => da(id(s, 'gif-zustimmung')))) && /KLIPY \(Kikliko, Inc\., USA\).*Suchwort.*IP-Adresse/s.test(await id(s, 'gif-zustimmung').innerText()));
    await s.waitForTimeout(800); pruefe('7.6 … und bis dahin kein Aufruf', !k.api.length && !k.bild.length);
    await A.bilder(`m23-7-zustimmung-${g}`);
    await id(s, 'gif-zustimmen').click(); const tr = s.getByTestId('gif-treffer').filter({ visible: true });
    pruefe('7.5 Vorschläge, genau 16 darf', !!(await bis(async () => (await tr.count()) === 8)) && /\/gifs\/trending$/.test(k.api[0].pfad), k.api.map((x) => x.pfad.split('/').pop()).join());
    await A.bilder(`m23-7-vorschlaege-${g}`);
    pruefe('7.6 Vorgeschriebener Platzhalter', (await id(s, 'gif-suche').getAttribute('placeholder')) === 'Search KLIPY');
    await id(s, 'gif-suche').pressSequentially('hund'); await s.waitForTimeout(500); pruefe('Tippen allein sucht nicht', k.api.length === 1);
    await id(s, 'gif-suche').press('Enter');
    pruefe('7.5 Treffer zum Suchwort', !!(await bis(() => da(text(s, 'Treffer für „hund“')))) && !!(await bis(async () => (await tr.count()) === 8)) && /hund 0/.test(await tr.first().getAttribute('aria-label')));
    const a = k.api[1];
    pruefe('7.6 Strengster Jugendfilter, sonst nur Suchwort, Seite, Sprache, Format', JSON.stringify(Object.keys(a.q).sort()) === JSON.stringify(['content_filter', 'format_filter', 'locale', 'page', 'per_page', 'q']) && k.api.every((x) => x.q.content_filter === 'high'), JSON.stringify(a.q));
    const alles = JSON.stringify(k);
    pruefe('Keine Konto-ID, kein Name, keine E-Mail, kein Verweis auf die Seite', ![ICH, DU, KONTO.pruef.email, KONTO.pruef.handle, 'Bearer', BASIS + '/'].some((x) => alles.includes(x)) && !k.api.some((x) => x.kopf.referer || x.kopf.cookie || x.kopf.authorization) && !k.bild.some((x) => x.kopf.referer), alles.slice(0, 200));
    await id(s, 'gif-mehr').click(); pruefe('Mehr anzeigen lädt die nächste Seite', !!(await bis(async () => (await tr.count()) === 16)) && k.api.at(-1).q.page === '2' && k.api.at(-1).q.q === 'hund');
    pruefe('Werbung und fremde Adressen erscheinen nicht', !(await s.getByLabel(/fremd/).count()));
    await tr.first().dblclick(); await blattZu(s);
    pruefe('7.5 Ein Tipp sendet; doppelt getippt einmal', !!(await bis(() => da(id(s, 'klipy-gif')))) && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}'`)) === 1);
    const [n] = await sql(`select krypto, coalesce(text,'') text, media_type, media_url from messages where chat_id='${o.ZWEI}'`);
    pruefe('Adresse steht nur verschlüsselt in der Datenbank', Number(n.krypto) > 0 && n.text === '' && n.media_url === null && n.media_type === 'gif', JSON.stringify(n));
    pruefe('Empfänger ohne Zustimmung: Hinweis statt GIF, kein Aufruf', !!(await bis(() => da(id(p, 'klipy-gif-zustimmen')), 20000)) && /KLIPY \(USA\).*IP-Adresse.*Suchwort/s.test(await id(p, 'klipy-gif-zustimmen').innerText()) && !pk.bild.length && !pk.api.length);
    await A.bilder(`m23-7-empfang-${g}`);
    await id(p, 'klipy-gif-zustimmen').click();
    pruefe('7.5 Nach dem Zustimmen läuft es beim Partner', !!(await bis(() => da(id(p, 'klipy-gif')))) && !!(await bis(async () => (await geladen(id(p, 'klipy-gif'))) === 160)) && pk.bild.length === 1);
    await A.bilder(`m23-7-gif-${g}`);
    await id(p, 'klipy-gif').click({ delay: 700 }); pruefe('GIF ist meldbar, nicht bearbeitbar', !!(await bis(() => da(text(p, 'Melden')))) && !(await da(text(p, 'Bearbeiten')))); await text(p, 'Antworten').click();
    await id(p, 'chat-eingabe').fill('haha'); await id(p, 'chat-senden').click();
    pruefe('Antwortbezug zeigt „GIF“, nie die Adresse', !!(await bis(() => da(id(s, 'antwort-bezug')), 15000)) && /🎞️ GIF/.test(await id(s, 'antwort-bezug').innerText()) && !(await s.locator('body').innerText()).includes('static.klipy'));
    // Erweiterter Datenschutz, eingeschaltet, während die Zielauswahl schon offen ist
    await menue(id(p, 'klipy-gif'), p, 'Weiterleiten'); await text(p, o.gruppe).click(); await sql(`update chats set datenschutz=true where id='${o.ZWEI}' returning id`); await text(p, 'An 1 Chat weiterleiten').click(); await p.waitForTimeout(2500);
    pruefe('Erweiterter Datenschutz: auch ein Such-GIF geht nicht weiter', (await zahl(`select count(*)::int n from messages where chat_id='${o.VIELE}'`)) === 0); await sql(`update chats set datenschutz=false where id='${o.ZWEI}' returning id`);
    // Fehler, leer, Grenze
    await blatt(s, 'gif'); await bis(async () => (await tr.count()) === 8); await id(s, 'gif-suche').fill('nichts'); await id(s, 'gif-suche').press('Enter'); pruefe('Nichts gefunden steht da', !!(await bis(() => da(text(s, 'Nichts gefunden. Versuch es mit einem anderen Wort.')))));
    k.fehler = 429; await id(s, 'gif-suche').fill('katze'); await id(s, 'gif-suche').press('Enter');
    pruefe('Abrufgrenze: Satz und neuer Versuch', !!(await bis(() => da(text(s, 'Gerade suchen zu viele. Bitte später erneut versuchen.')))) && await da(id(s, 'gif-nochmal')));
    k.fehler = 0; await id(s, 'gif-nochmal').click(); pruefe('… der dann klappt', !!(await bis(async () => (await tr.count()) === 8)) && k.api.at(-1).q.q === 'katze');
    // Widerruf
    await id(s, 'gif-widerrufen').click(); await zu(s); const [x, y] = [k.api.length, k.bild.length]; await o.chat(s);
    pruefe('7.6 Widerrufen: auch das gesendete GIF lädt nicht mehr', !!(await bis(() => da(id(s, 'klipy-gif-zustimmen')), 15000)) && k.api.length === x && k.bild.length === y);
    await id(s, 'chat-zurueck').click(); await o.chat(p); await id(p, 'chat-zurueck').click();
  }),

  alter: mit(async (o, g) => {
    const { s, p } = o; const pk = o.pctx.klipy; await alter(DU, FUENFZEHN); await o.chat(s); await o.chat(p);
    // Zustimmung schmuggeln: Sie darf nichts nützen.
    await p.evaluate((k) => localStorage.setItem('all-media.gif-klipy:' + k, '1'), DU); await o.chat(p);
    await blatt(s, 'gif'); await id(s, 'gif-zustimmen').click(); await s.getByTestId('gif-treffer').first().click(); await blattZu(s);
    pruefe('7.5 Unter 16: Hinweis statt des empfangenen GIFs', !!(await bis(() => da(id(p, 'klipy-gif-alter')), 20000)) && /erst ab 16/.test(await id(p, 'klipy-gif-alter').innerText()));
    await blatt(p, 'gif'); pruefe('7.5 Unter 16: keine Suche, Galerie bleibt', !!(await bis(() => da(id(p, 'gif-alter')))) && !(await da(id(p, 'gif-suche'))) && await da(id(p, 'gif-galerie')));
    await A.bilder(`m23-7-unter16-${g}`);
    await waehlen(p, 'gif-galerie', GIF); await blattZu(p); pruefe('7.7 Unter 16: GIF aus der Galerie geht', !!(await bis(() => da(id(s, 'chat-gif-bild')), 20000)));
    const fragen = (seite) => seite.evaluate(async () => { const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token; const r = await fetch('/api/gif-zugang?geraet=web', { headers: { Authorization: 'Bearer ' + t } }); return { status: r.status, ...(await r.json()) }; });
    const antwort = await fragen(p); pruefe('Server gibt unter 16 keinen Schlüssel heraus', antwort.an === false && antwort.grund === 'alter' && !('schluessel' in antwort), JSON.stringify(antwort));
    for (const [name, datum] of [['ohne Geburtsdatum', 'null'], ['morgen 16', `(current_date - interval '16 years' + interval '1 day')::date`]]) {
      await alter(DU, datum); const r = await fragen(p); pruefe(`Server: ${name} kein Schlüssel`, r.an === false && !('schluessel' in r)); await o.chat(p);
      pruefe(`Anzeige: ${name} Hinweis`, !!(await bis(() => da(id(p, 'klipy-gif-alter')), 15000)));
    }
    const ohne = await p.evaluate(async () => { const r = await fetch('/api/gif-zugang?geraet=web'); return r.status; }); pruefe('Server: ohne Anmeldung 401', ohne === 401, String(ohne));
    // Server nicht erreichbar: lieber nichts laden.
    await p.route('**/api/gif-zugang*', (r) => r.abort()); await alter(DU, ERWACHSEN); await o.chat(p);
    pruefe('Nicht prüfbar: kein GIF, neuer Versuch möglich', !!(await bis(() => da(id(p, 'klipy-gif-fehler')), 15000)));
    pruefe('7.5 Unter 16, ohne Datum, ungeprüft: null Aufrufe bei KLIPY', !pk.api.length && !pk.bild.length, JSON.stringify([pk.api.length, pk.bild.length]));
    await p.unroute('**/api/gif-zugang*'); await id(p, 'klipy-gif-fehler').click(); pruefe('Gegenprobe: Ab 16 mit Zustimmung lädt es', !!(await bis(() => da(id(p, 'klipy-gif')), 15000)) && !!(await bis(() => pk.bild.length === 1)));
    // Freigabe abgelaufen, die neue Prüfung dauert: Bis zur Antwort geht keine Suche hinaus.
    await p.clock.install(); await o.chat(p); await blatt(p, 'gif'); await bis(() => da(p.getByTestId('gif-treffer').first()), 15000); const davor = pk.api.length; await alter(DU, FUENFZEHN);
    await p.route('**/api/gif-zugang*', async (r) => { await new Promise((w) => setTimeout(w, 3000)); await r.continue().catch(() => {}); }); await p.clock.fastForward(11 * 60 * 1000); await id(p, 'gif-suche').fill('hund'); await id(p, 'gif-suche').press('Enter');
    pruefe('Suche während der neuen Altersprüfung wartet und bleibt aus', !!(await bis(() => da(id(p, 'gif-alter')), 15000)) && pk.api.length === davor, String(pk.api.length - davor)); await p.unroute('**/api/gif-zugang*'); await alter(DU, ERWACHSEN);
    // Dasselbe beim Öffnen eines Chats: Solange die neue Prüfung läuft, lädt kein GIF.
    await o.chat(p); await bis(() => da(id(p, 'klipy-gif')), 15000); await id(p, 'chat-zurueck').click(); await alter(DU, FUENFZEHN); const bilder = pk.bild.length;
    await p.route('**/api/gif-zugang*', async (r) => { await new Promise((w) => setTimeout(w, 3000)); await r.continue().catch(() => {}); }); await p.clock.fastForward(11 * 60 * 1000); await id(p, 'chat-' + o.ZWEI).click();
    pruefe('Chat öffnen während der Prüfung: Platzhalter, dann Hinweis, kein Abruf', !!(await bis(() => da(id(p, 'klipy-gif-laedt')), 2500)) && !!(await bis(() => da(id(p, 'klipy-gif-alter')), 15000)) && pk.bild.length === bilder, String(pk.bild.length - bilder)); await alter(DU, ERWACHSEN);
    // Widerruf, während die Prüfung läuft: Die verspätete Antwort dreht ihn nicht zurück.
    await p.unroute('**/api/gif-zugang*'); await o.chat(p); await blatt(p, 'gif'); await bis(() => da(id(p, 'gif-widerrufen')), 15000); await p.route('**/api/gif-zugang*', async (r) => { await new Promise((w) => setTimeout(w, 3000)); await r.continue().catch(() => {}); });
    await p.clock.fastForward(11 * 60 * 1000); await id(p, 'gif-widerrufen').click(); const vorWiderruf = pk.api.length; await p.waitForTimeout(4500);
    pruefe('Widerruf während der Prüfung bleibt', !!(await bis(() => da(id(p, 'gif-zustimmung')))) && pk.api.length === vorWiderruf); await p.unroute('**/api/gif-zugang*'); await id(p, 'gif-zustimmen').click(); await bis(() => da(id(p, 'gif-widerrufen')));
    // Das Alter wird berichtigt, während der Chat offen ist: Nach spätestens zehn Minuten ist Schluss.
    await o.chat(p); await bis(() => da(id(p, 'klipy-gif')), 15000); const n = pk.api.length; await alter(DU, FUENFZEHN); await p.clock.fastForward(11 * 60 * 1000);
    pruefe('Offener Chat: Freigabe läuft ab, Hinweis statt GIF', !!(await bis(() => da(id(p, 'klipy-gif-alter')), 15000))); await blatt(p, 'gif'); pruefe('… und keine Suche mehr', !!(await bis(() => da(id(p, 'gif-alter')))) && pk.api.length === n);
  }),

  gruppe: mit(async (o, g) => {
    const { s, p } = o;
    for (const [wo, auf, tab, wohin] of [['Gruppe', (x) => o.chat(x, o.VIELE), 'messages', `chat_id='${o.VIELE}'`], ['Unterthema', o.kanal, 'community_channel_messages', `channel_id='${o.KANAL}'`]]) {
      await auf(s); await auf(p); await blatt(s, 'sticker'); if (wo === 'Gruppe') await erstellen(s, 'eckig'); await bis(async () => (await eigene(s).count()) === 1); await eigene(s).first().click(); await blattZu(s);
      pruefe(`${wo}: Sticker kommt an, eckig`, !!(await bis(async () => (await bilderIm(p).count()) === 1 && (await geladen(bilderIm(p).first())) === 512, 20000)) && (await bilderIm(p).first().evaluate((x) => getComputedStyle(x).borderRadius)) === '0px');
      await menue(bilderIm(p).first(), p, 'Sticker speichern'); const soll = wo === 'Gruppe' ? 1 : 2;
      pruefe(`${wo}: empfangener Sticker gespeichert`, !!(await bis(async () => (await zahl(`select count(*)::int n from sticker_sammlung where user_id='${DU}' and form='eckig'`)) === soll, 15000)));
      await blatt(s, 'gif'); await waehlen(s, 'gif-galerie', GIF); await blattZu(s);
      pruefe(`${wo}: GIF aus der Galerie unverändert`, !!(await bis(() => da(id(p, 'chat-gif-bild')), 20000)) && (await bytes(id(p, 'chat-gif-bild'))).equals(GIFBYTES));
      await blatt(s, 'gif'); if (wo === 'Gruppe') await id(s, 'gif-zustimmen').click(); await bis(async () => (await s.getByTestId('gif-treffer').count()) === 8); await s.getByTestId('gif-treffer').first().click(); await blattZu(s);
      if (wo === 'Gruppe') { await bis(() => da(id(p, 'klipy-gif-zustimmen')), 20000); await id(p, 'klipy-gif-zustimmen').click(); }
      pruefe(`${wo}: GIF aus der Suche läuft`, !!(await bis(() => da(id(p, 'klipy-gif')), 20000)));
      pruefe(`${wo}: drei Nachrichten, richtige Arten`, (await zahl(`select count(*)::int n from ${tab} where ${wohin} and media_type in ('gif','sticker')`)) === 3);
      await A.bilder(`m23-7-${wo.toLowerCase()}-${g}`);
    }
    // Direkt am Server vorbei an der Oberfläche: Such-GIF aus einer Gruppe mit erweitertem Datenschutz.
    await sql(`update chats set datenschutz=true where id='${o.VIELE}' returning id`); const [gif] = await sql(`select id from messages where chat_id='${o.VIELE}' and media_type='gif' and media_url is null`);
    const weiter = await p.evaluate(async ([c, m, z]) => { const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token; return (await fetch(`/api/messages/${c}/${m}/weiterleiten`, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify({ chatIds: [z] }) })).json(); }, [o.VIELE, gif.id, o.ZWEI]);
    pruefe('Erweiterter Datenschutz: auch der Server leitet ein Such-GIF nicht weiter', weiter.ok === false && /Datenschutz/.test(weiter.error), JSON.stringify(weiter)); await sql(`update chats set datenschutz=false where id='${o.VIELE}' returning id`);
    const [st] = await sql(`select media_url from sticker_sammlung where user_id='${ICH}' limit 1`);
    const auskunft = await s.evaluate(async ([basis, anon]) => { const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token; return (await fetch(basis + '/rest/v1/rpc/meine_daten', { method: 'POST', headers: { apikey: anon, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' })).json(); }, [process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY]);
    pruefe('Datenauskunft: Sticker bekommen nutzbare Bildlinks', require('../../gemeinsam/datenexport').medienAdressen(auskunft).includes(st.media_url), JSON.stringify(auskunft).slice(0, 200));
    const sp = await s.evaluate(async () => { const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token; return (await fetch('/api/speicher', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: '{}' })).json(); });
    pruefe('Speicher: GIF und Sticker zählen als Fotos, nicht als Dokument', JSON.stringify(sp).includes('"foto"') && !(sp.arten?.dokument?.anzahl > 0), JSON.stringify(sp).slice(0, 400));
    await o.chat(s, o.VIELE); await id(s, 'chat-zurueck').click(); await s.waitForTimeout(1500); pruefe('Chatliste zeigt nie eine Adresse', !(await s.locator('body').innerText()).includes('klipy.com'));
  }),

  schutz: mit(async (o, g) => {
    const { s, p } = o; await o.chat(s); await o.chat(p); await blatt(s, 'sticker'); await erstellen(s, 'rund'); await bis(async () => (await eigene(s).count()) === 1); await eigene(s).first().click(); await blattZu(s);
    await bis(async () => (await bilderIm(p).count()) === 1, 20000);
    // Erweiterter Datenschutz (Kasten 4), eben erst eingeschaltet: Die offene Seite weiß noch nichts davon.
    await sql(`update chats set datenschutz=true where id='${o.ZWEI}' returning id`); await menue(bilderIm(p).first(), p, 'Sticker speichern');
    pruefe('Erweiterter Datenschutz: Speichern gesperrt', !!(await bis(() => da(p.getByText(/Datenschutz ist an/).last()))) && (await zahl(`select count(*)::int n from sticker_sammlung where user_id='${DU}'`)) === 0);
    await sql(`update chats set datenschutz=false where id='${o.ZWEI}' returning id`);
    // Melden
    await o.chat(p); await bis(async () => (await bilderIm(p).count()) === 1, 15000); await menue(bilderIm(p).first(), p, 'Melden'); await p.waitForTimeout(600); await A.bilder(`m23-7-melden-${g}`);
    pruefe('7.4 Melden öffnet sich für den Sticker', await da(p.getByText(/Mein Gesicht|Gesicht/).filter({ visible: true }).first()) || await da(p.getByText(/Warum|Grund|melden/i).filter({ visible: true }).first())); await p.keyboard.press('Escape');
    // Speicher des Chats zählt den Sticker
    const [sp] = await sql(`select count(*)::int n from messages where chat_id='${o.ZWEI}' and media_url is not null and media_type='sticker'`); pruefe('7.4 Sticker zählt als Datei des Chats', sp.n === 1);
    // Chatsperre
    await sql(`update chat_members set is_locked=true where chat_id='${o.ZWEI}' and user_id='${DU}' returning user_id`); await p.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(p); await p.waitForTimeout(2000);
    pruefe('Chatsperre: Vorschau verrät den Sticker nicht', !(await p.locator('body').innerText()).includes('🏷️')); await sql(`update chat_members set is_locked=false where chat_id='${o.ZWEI}' and user_id='${DU}' returning user_id`);
    // Volle Sammlung: Satz, keine liegengebliebene Datei
    await sql(`begin; set local session_replication_role = replica; insert into sticker_sammlung(user_id,media_url) select '${ICH}', public.medien_adresse('messages/${ICH}-voll-'||n||'.jpg') from generate_series(1,99) n; commit; select 1 as n`);
    const dateien = () => zahl(`select count(*)::int n from storage.objects where name like 'messages/${ICH}%'`); const vor = await dateien();
    await blatt(s, 'sticker'); await waehlen(s, 'sticker-neu', FOTO); await id(s, 'sticker-speichern').click();
    pruefe('100 Sticker: Satz im Blatt, Datei wieder weg', !!(await bis(() => da(s.getByText(/Sammlung ist voll/).last()), 15000)) && !!(await bis(async () => (await dateien()) === vor)));
    await id(s, 'sticker-abbrechen').click(); await zu(s);
    // Blockiert
    await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','messenger') returning user_id`); await blatt(s, 'sticker'); await bis(async () => (await eigene(s).count()) > 0); const v2 = await dateien(); await eigene(s).last().click();
    pruefe('Blockiert: Sticker geht nicht raus, deutscher Satz im Blatt, keine Datei bleibt', !!(await bis(() => da(id(s, 'blatt-meldung')), 15000)) && !/row|policy/.test(await id(s, 'blatt-meldung').innerText()) && (await zahl(`select count(*)::int n from messages where chat_id='${o.ZWEI}' and media_type='sticker'`)) === 1 && !!(await bis(async () => (await dateien()) === v2)), await id(s, 'blatt-meldung').innerText().catch(() => ''));
    await A.bilder(`m23-7-blockiert-${g}`);
  }),

  /** Konto löschen: eigene Sticker samt Dateien weg, beim Gegenüber gespeicherte bleiben. */
  async konto(g) {
    const W = require('./_wegwerfkonto'); const k = await W.anlegen(sql, 'st'); const chat = randomUUID(); let gespeichert;
    try {
      await sql(`delete from sticker_sammlung where user_id='${DU}' returning id`);
      await sql(`insert into contacts(user_id,contact_id,status) values('${k.id}','${DU}','friend'),('${DU}','${k.id}','friend') returning user_id`);
      await sql(`insert into chats(id,is_group,created_by) values('${chat}',false,'${k.id}') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${chat}','${k.id}'),('${chat}','${DU}') on conflict do nothing returning user_id`);
      const c1 = await A.fenster(g), s = await c1.newPage(), c2 = await A.fenster(g), p = await c2.newPage(); await A.anmelden(s, k); await A.anmelden(p, KONTO.partner);
      const auf = async (x) => { await x.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(x); await id(x, 'chat-' + chat).click(); await id(x, 'chat-eingabe').waitFor(); };
      await auf(s); await auf(p); await blatt(s, 'sticker'); await erstellen(s, 'kreis'); await bis(async () => (await eigene(s).count()) === 1); await eigene(s).first().click(); await blattZu(s);
      await bis(async () => (await bilderIm(p).count()) === 1, 20000); await menue(bilderIm(p).first(), p, 'Sticker speichern');
      gespeichert = await bis(async () => (await sql(`select media_url from sticker_sammlung where user_id='${DU}'`))[0]?.media_url, 15000);
      pruefe('Vorher: Sammlung und Dateien des Kontos da', (await zahl(`select count(*)::int n from sticker_sammlung where user_id='${k.id}'`)) === 1 && (await zahl(`select count(*)::int n from storage.objects where name like '%${k.id}%'`)) >= 2);
      await s.goto(`${BASIS}/`); await A.angemeldet(s); await A.bereich(s, 'settings'); await s.getByRole('button', { name: /^Konto löschen/ }).first().click(); await id(s, 'konto-loeschen-passwort').fill(k.passwort); await id(s, 'konto-loeschen-ja').click();
      pruefe('7.4 Konto löschen geht mit Stickern', !!(await bis(() => da(id(s, 'anmelden-weg-email')), 20000)) && (await zahl(`select count(*)::int n from auth.users where id='${k.id}'`)) === 0);
      const rest = () => zahl(`select ((select count(*) from sticker_sammlung where user_id='${k.id}') + (select count(*) from storage.objects o where o.name like '%${k.id}%' and not exists (select 1 from public.medien_loeschauftraege a where a.pfad=o.name)))::int n`);
      pruefe('7.4 Sammlung weg, jede Datei gelöscht oder zum Löschen vorgemerkt', !!(await bis(async () => (await rest()) === 0, 10000)), String(await rest()));
      await p.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(p); await p.locator('[data-testid^="chat-"]').filter({ visible: true }).nth(3).waitFor().catch(() => {});
      const datei = String(gespeichert).split('/media/')[1]; pruefe('Vom Gegenüber gespeicherter Sticker bleibt', !!gespeichert && (await zahl(`select count(*)::int n from storage.objects where name='${datei}'`)) === 1 && (await zahl(`select count(*)::int n from public.medien_loeschauftraege where pfad='${datei}'`)) === 0);
      c1.protokoll.csp.push(...c2.protokoll.csp); return c1;
    } finally { await W.weg(sql, k.id).catch((e) => console.log('  Aufräumen:', e.message)); await sql(`delete from chats where id='${chat}' returning id`); await sql(`delete from sticker_sammlung where user_id='${DU}' returning id`); }
  },

  aus: mit(async (o, g) => {
    const { s } = o; await o.chat(s); await blatt(s, 'gif');
    pruefe('Schalter aus: keine Suche, Galerie bleibt', !!(await bis(() => da(id(s, 'gif-aus')))) && !(await da(id(s, 'gif-suche'))) && await da(id(s, 'gif-galerie')));
    const csp = (await fetch(BASIS)).headers.get('content-security-policy'); pruefe('Schalter aus: Die Seite darf KLIPY gar nicht erreichen', !/klipy/.test(csp)); await A.bilder(`m23-7-aus-${g}`);
    await waehlen(s, 'gif-galerie', GIF); await blattZu(s); pruefe('Galerie-GIF geht', !!(await bis(() => da(id(s, 'chat-gif-bild')).then((x) => x || da(s.locator('img[src^="blob:"]').last())), 15000))); pruefe('Null Aufrufe', !o.ctx.klipy.api.length && !o.ctx.klipy.bild.length);
  }),
});
