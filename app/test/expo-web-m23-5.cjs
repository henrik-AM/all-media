#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 5 im Browser, lokale Supabase, zwei Konten:
 * Kontaktdetails, Bearbeiten, Teilen, Export, Vorjahre. Räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-m23-5        (NUR=details|teilen|export|verschluesselt|vorjahre|blockiert, GROESSE=handy|desktop)
 *
 * NICHT hier: Teilen-Blatt des Geräts, Kamera (nur App); Datenbankregeln im Einzelnen (_probe191.js).
 */
const { randomUUID, randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const A = require('./expo-web-adapter.cjs');
const { PLAETZE } = require('./_kontenpool');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
/** Senden: offen über messages, verschlüsselt über nachricht_mit_kuverts (Schema 201). */
const SENDEN = /\/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const PLATZ = Number(process.env.AM_PLATZ || 1), ER = PLAETZE[PLATZ === 1 ? 4 : PLATZ - 1].pruefId;
const kopf = { apikey: DIENST, Authorization: `Bearer ${DIENST}` };
const NUMMER = `+491510000${PLATZ}195`;
const da = (l) => l.isVisible().catch(() => false);
const infoAuf = async (s, cid) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + cid).click(); await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); };
const chatAuf = async (s, cid) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + cid).click(); };
const zeile = (s, name) => id(s, 'info-liste').getByText(name, { exact: true }).last();
const bild = async (s, n) => { await s.waitForTimeout(700); await A.bilder(n); };
const blatt = (s) => s.getByRole('dialog').last();
const kontakt = async (wer = ICH, wen = DU) => (await sql(`select * from contacts where user_id='${wer}' and contact_id='${wen}'`))[0];
const strich = async (cid) => (await sql(`select geleert_bis from chat_members where chat_id='${cid}' and user_id='${ICH}'`))[0].geleert_bis;
const schreibe = async (cid, inhalt, wer = DU, m = {}) => (await sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,file_name,created_at,reply_to)
  values('${cid}','${wer}','${inhalt}',${m.art ? `'${m.art}'` : 'null'},${m.url ? `'${m.url}'` : 'null'},${m.name ? `'${m.name}'` : 'null'},${m.wann ? `'${m.wann}'` : 'now()'},${m.auf ? `'${m.auf}'` : 'null'}) returning id`))[0].id;
const leg = async (name, typ, body, wer = DU) => { const p = `messages/${wer}-k5-${name}`; const r = await fetch(`${SUPABASE}/storage/v1/object/media/${p}`, { method: 'POST', headers: { ...kopf, 'Content-Type': typ, 'x-upsert': 'true' }, body }); if (!r.ok) throw new Error(await r.text()); return `${SUPABASE}/storage/v1/object/public/media/${p}`; };
const rest = (s, pfad) => s.evaluate(async ([url, key, n]) => {
  const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/${n}`, { headers: { apikey: key, Authorization: 'Bearer ' + t } }); return { status: r.status, text: await r.text() };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, pfad]);

/** ZIP mit fremden Werkzeugen öffnen: unzip prüft, Python liest. */
function auspacken(datei) {
  const ganz = /No errors detected/.test(execFileSync('unzip', ['-t', datei]).toString());
  const roh = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json,base64\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps({i.filename:base64.b64encode(z.read(i)).decode() for i in z.infolist()}))', datei], { maxBuffer: 1e8 }).toString());
  const inhalt = Object.fromEntries(Object.entries(roh).map(([k, v]) => [k, Buffer.from(v, 'base64')]));
  return { ganz, namen: Object.keys(inhalt), inhalt, chat: inhalt['Chat.txt']?.toString('utf8') ?? '' };
}
const holen = async (s) => {
  const [d] = await Promise.all([s.waitForEvent('download', { timeout: 15000 }), id(s, 'chatexport-sichern').click()]);
  const ziel = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'k5-')), 'a.zip'); await d.saveAs(ziel);
  return { name: d.suggestedFilename(), ...auspacken(ziel) };
};
const exportieren = async (s, art) => { await id(s, 'chatexport-' + art).click(); await id(s, 'chatexport-fertig').waitFor({ timeout: 30000 }); return holen(s); };

async function aufbau(g) {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID(), wegIds: [] };
  o.name = 'Kastengruppe ' + o.VIELE.slice(0, 5);
  const namen = await sql(`select id, name, phone from profiles where id in ('${ICH}','${DU}','${ER}')`); const n = (i) => namen.find((z) => z.id === i);
  o.ich = n(ICH).name; o.partner = n(DU).name; o.er = n(ER).name; o.erNummer = n(ER).phone;
  o.alt = await sql(`select * from contacts where (user_id='${ICH}' and contact_id in ('${DU}','${ER}')) or (user_id in ('${DU}','${ER}') and contact_id='${ICH}')`);
  await sql(`delete from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}','${ER}') returning user_id`);
  await sql(`delete from contacts where (user_id='${ICH}' and contact_id in ('${DU}','${ER}')) or (user_id in ('${DU}','${ER}') and contact_id='${ICH}') returning user_id`);
  await sql(`insert into contacts(user_id,contact_id,status,herkunft,created_at) values('${ICH}','${DU}','friend','nummer','2024-03-05T12:00:00Z'),('${DU}','${ICH}','friend','nummer',now()),('${ICH}','${ER}','friend','nummer',now()) returning user_id`);
  await sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`);
  await sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'${o.name}','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) select c, u from unnest(array['${o.ZWEI}','${o.VIELE}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u on conflict do nothing returning chat_id`);
  await sql(`delete from user_settings where user_id='${ICH}' and schluessel ilike 'nachrichtenfrist%' returning user_id`);
  await schreibe(o.ZWEI, 'Hallo Paar'); await schreibe(o.VIELE, 'Hallo Gruppe');
  o.ctx = await A.fenster(g); o.s = await o.ctx.newPage(); await A.anmelden(o.s);
  o.partnerAuf = async () => { const c = await A.fenster(g); const p = await c.newPage(); await A.anmelden(p, KONTO.partner); return p; };
  o.ab = async () => {
    for (const q of [`delete from chats where id in (${[o.ZWEI, o.VIELE, ...o.wegIds].map((x) => `'${x}'`)}) returning id`, `delete from kontakt_bilder where owner_id='${ICH}' returning owner_id`,
      `delete from blocks where user_id='${ICH}' and blocked_user_id='${DU}' returning user_id`,
      `delete from contacts where (user_id='${ICH}' and contact_id in ('${DU}','${ER}')) or (user_id in ('${DU}','${ER}') and contact_id='${ICH}') returning user_id`,
      `delete from user_settings where user_id='${ER}' and schluessel='nummerWeitergeben' returning user_id`,
      `update profiles set phone=${o.erNummer ? `'${o.erNummer}'` : 'null'} where id='${ER}' returning id`,
      ...o.alt.map((k) => `insert into contacts(user_id,contact_id,status,herkunft) values('${k.user_id}','${k.contact_id}','${k.status}',${k.herkunft ? `'${k.herkunft}'` : 'null'}) on conflict do nothing returning user_id`),
    ]) await sql(q).catch((e) => console.log('       Aufräumen:', e.message));
  };
  return o;
}
const mit = (lauf) => async (g) => { const o = await aufbau(g); try { await lauf(o, g); return o.ctx; } finally { await o.ab(); } };

const GRUPPEN = {
  details: mit(async ({ ZWEI, name, partner, partnerAuf, s, ctx }, g) => {
    await infoAuf(s, ZWEI); await zeile(s, 'Kontaktdetails').click();
    const blattText = async (q) => { await bis(async () => (await q.evaluate(() => document.body.innerText)).includes('Kontakt seit')); return q.evaluate(() => document.body.innerText); }; let t = await blattText(s);
    pruefe('5.1 Alle Angaben im Blatt', ['Name', 'Benutzername', 'Telefonnummer', 'Info', 'Links', 'Gemeinsame Gruppen', 'Kontakt seit'].every((w) => t.includes(w)) && t.includes(partner) && t.includes(name) && t.includes('5. März 2024'), t); await bild(s, `m23-5-details-${g}`);
    await infoAuf(s, ZWEI); await text(s, 'Bearbeiten').click(); await id(s, 'kontakt-spitzname').waitFor(); await bild(s, `m23-5-bearbeiten-${g}`);
    await id(s, 'kontakt-firma').fill('Wird verworfen'); await id(s, 'kontakt-abbrechen').click();
    await s.waitForTimeout(600); pruefe('5.3 Abbrechen verwirft', !(await kontakt()).firma && !(await da(id(s, 'kontakt-firma'))));
    await text(s, 'Bearbeiten').click(); pruefe('5.3 … auch im Blatt', (await id(s, 'kontakt-firma').inputValue()) === '');
    const W = { spitzname: 'Probe Spitz', geburtstag: '29.02.', email: 'probe@beispiel.test', adresse: 'Musterweg 1\n12345 Musterort', firma: 'Muster AG', notiz: 'Probe Notiz K5' };
    for (const [k, v] of Object.entries(W)) await id(s, 'kontakt-' + k).fill(v);
    await id(s, 'kontakt-geburtstag').fill('31.02.2000'); await id(s, 'kontakt-speichern').click();
    pruefe('5.3 Falsches Datum: Fehler im Blatt, nichts gespeichert', !!(await bis(async () => (await id(s, 'kontakt-fehler').innerText()).length > 5)) && !(await kontakt()).firma);
    await id(s, 'kontakt-geburtstag').fill(W.geburtstag);
    const [wahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'kontaktfoto-galerie').click()]); await wahl.setFiles({ name: 'k.png', mimeType: 'image/png', buffer: A.BILD });
    await id(s, 'kontaktfoto-entfernen').waitFor(); pruefe('5.3 Vor dem Speichern liegt kein Bild auf dem Server', !(await sql(`select 1 from kontakt_bilder where owner_id='${ICH}'`)).length);
    await id(s, 'kontakt-favorit').click();
    // Ohne Netz: Fehler bleibt im Blatt, nichts steht halb da.
    await ctx.route('**/rpc/kontakt_speichern', (r) => r.abort()); await id(s, 'kontakt-speichern').click();
    pruefe('5.3 Ohne Netz: Fehler im Blatt, Eingaben bleiben', !!(await bis(async () => /Keine Verbindung/.test(await id(s, 'kontakt-fehler').innerText()), 20000)) && (await id(s, 'kontakt-notiz').inputValue()) === W.notiz && !(await kontakt()).firma); await bild(s, `m23-5-fehler-${g}`);
    pruefe('5.3 Hochgeladenes, nicht gespeichertes Bild ist vorgemerkt', (await sql(`select 1 from medien_loeschauftraege a join storage.objects o on o.name=a.pfad where o.owner_id='${ICH}' and a.frist and a.hochladen_bis > now() + interval '50 minutes' and a.angelegt > now() - interval '2 minutes'`)).length > 0);
    await ctx.unroute('**/rpc/kontakt_speichern');
    // Langsam: ein Doppeltipp schickt nur einmal.
    let rufe = 0; await ctx.route('**/rpc/kontakt_speichern', async (r) => { if (r.request().method() === 'POST') rufe++; await new Promise((f) => setTimeout(f, 2500)); return r.continue(); });
    await id(s, 'kontakt-speichern').dblclick(); await s.waitForTimeout(400); await id(s, 'kontakt-abbrechen').click({ force: true, timeout: 2000 }).catch(() => {});
    pruefe('Langsam: Blatt bleibt bis zur Antwort', await da(id(s, 'kontakt-notiz')));
    pruefe('5.2 Gespeichert', !!(await bis(async () => { const k = await kontakt(); return k.spitzname === W.spitzname && k.geburtstag === '--02-29' && k.email === W.email && k.adresse === W.adresse && k.firma === W.firma && k.notiz === W.notiz; })), JSON.stringify(await kontakt()));
    pruefe('Doppeltipp schickt einmal', rufe === 1, String(rufe)); await ctx.unroute('**/rpc/kontakt_speichern');
    pruefe('5.3 Favorit und Bild im selben Zug', (await sql(`select is_favorite from chat_members where chat_id='${ZWEI}' and user_id='${ICH}'`))[0].is_favorite && (await sql(`select 1 from kontakt_bilder where owner_id='${ICH}' and kontakt_id='${DU}'`)).length === 1);
    await s.reload(); await infoAuf(s, ZWEI); await zeile(s, 'Kontaktdetails').click(); t = await blattText(s);
    pruefe('5.1 Nach F5: eigene Angaben getrennt, echter Name bleibt', /Nur für dich/i.test(t) && ['Probe Spitz', '29.02.', 'Musterweg 1', 'Muster AG', W.notiz, partner].every((w) => t.includes(w)), t); await bild(s, `m23-5-details-eigene-${g}`);
    const p = await partnerAuf(); await infoAuf(p, ZWEI); await zeile(p, 'Kontaktdetails').click(); const pt = await p.evaluate(() => document.body.innerText);
    pruefe('5.2 Die eingetragene Person sieht nichts davon', !/Probe Spitz|Muster AG|Probe Notiz|probe@beispiel/.test(pt));
    const zeilen = await rest(p, `contacts?user_id=eq.${ICH}&select=*`), bilder = await rest(p, `kontakt_bilder?owner_id=eq.${ICH}&select=*`);
    pruefe('5.2 … auch nicht über die Schnittstelle', zeilen.text === '[]' && bilder.text === '[]', zeilen.text + bilder.text);
    // Entfernen: abbrechen und bestätigen.
    let ja = false; s.on('dialog', (d) => (ja ? d.accept() : d.dismiss())); await infoAuf(s, ZWEI); await text(s, 'Bearbeiten').click(); await id(s, 'kontakt-entfernen').click(); await s.waitForTimeout(600);
    pruefe('5.3 Entfernen fragt, Abbrechen lässt alles', !!(await kontakt()));
    ja = true; await id(s, 'kontakt-entfernen').click(); pruefe('5.3 Kontakt samt Angaben und Bild weg, Chat bleibt', !!(await bis(async () => !(await kontakt()))) && !(await sql(`select 1 from kontakt_bilder where owner_id='${ICH}'`)).length && (await sql(`select 1 from chats where id='${ZWEI}'`)).length === 1);
  }),

  teilen: mit(async ({ ZWEI, VIELE, er, partner, wegIds: ab, partnerAuf, s, ctx }, g) => {
    await sql(`update contacts set spitzname='Geheimer Spitz' where user_id='${ICH}' and contact_id='${ER}' returning user_id`); const DRITT = randomUUID(); ab.push(DRITT); await sql(`insert into chats(id,is_group,created_by) values('${DRITT}',false,'${ICH}') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${DRITT}','${ICH}'),('${DRITT}','${ER}') returning chat_id`); await schreibe(DRITT, 'Hallo Dritter', ICH);
    await sql(`update profiles set phone='${NUMMER}' where id='${ER}' returning id`);
    await infoAuf(s, DRITT); await zeile(s, 'Kontakt teilen').click(); await id(s, 'teilen-gruppe-' + VIELE).waitFor(); await bild(s, `m23-5-teilen-${g}`);
    pruefe('5.6 Link kopieren und Teilen-Blatt bleiben', (await da(id(s, 'kontakt-link'))) && (await da(id(s, 'kontakt-teilen-geraet'))));
    pruefe('Die geteilte Person steht nicht zur Wahl', (await s.getByTestId('teilen-person-' + ER).count()) === 0);
    await blatt(s).locator('input').first().fill(partner.slice(0, 6)); pruefe('5.5 Suche findet Personen', !!(await bis(() => da(id(s, 'teilen-person-' + DU))))); 
    await id(s, 'teilen-person-' + DU).click(); await blatt(s).locator('input').first().fill('Kastengr'); await id(s, 'teilen-gruppe-' + VIELE).click();
    await ctx.route(SENDEN, async (r) => { if (r.request().method() === 'POST') await new Promise((f) => setTimeout(f, 1500)); return r.continue(); });
    await id(s, 'teilen-senden').dblclick();
    const karten = () => sql(`select id, chat_id, text, krypto from messages where contact_user_id='${ER}' and sender_id='${ICH}' and chat_id in ('${ZWEI}','${VIELE}')`);
    await bis(async () => (await karten()).length >= 2, 25000); await s.waitForTimeout(2500); const k = await karten();
    pruefe('5.5 Mehrfachauswahl: je eine Karte an Person und Gruppe, langsam und doppelt getippt', k.length === 2 && new Set(k.map((z) => z.chat_id)).size === 2, JSON.stringify(k)); await ctx.unroute(SENDEN);
    const p = await partnerAuf(); await chatAuf(p, VIELE); const karte = p.getByTestId('nachricht-' + k.find((z) => z.chat_id === VIELE).id).last(); await karte.waitFor();
    pruefe('5.6 Karte zeigt den echten Namen, nie meinen Spitznamen', (await karte.innerText()).includes(er) && !(await p.evaluate(() => document.body.innerText)).includes('Geheimer Spitz'), await karte.innerText());
    pruefe('5.6 Ohne Freigabe keine Nummer', !(await p.evaluate(() => document.body.innerText)).includes('195')); await bild(p, `m23-5-karte-ohne-${g}`);
    await sql(`insert into user_settings(user_id,schluessel,wert) values('${ER}','nummerWeitergeben','an') on conflict (user_id,schluessel) do update set wert='an' returning user_id`);
    await chatAuf(p, VIELE); await karte.waitFor(); await p.waitForTimeout(1500); pruefe('5.6 Freigabe reicht nicht, wenn der Absender die Nummer selbst nicht hat', !(await da(id(p, 'karte-nummer'))));
    await sql(`insert into contacts(user_id,contact_id,status,herkunft) values('${ER}','${ICH}','friend','nummer') on conflict (user_id,contact_id) do update set status='friend', herkunft='nummer' returning user_id`);
    await chatAuf(p, VIELE); await karte.waitFor(); pruefe('5.6 Mit Freigabe der geteilten Person steht sie da', !!(await bis(() => da(id(p, 'karte-nummer')))) && /195/.test(await id(p, 'karte-nummer').innerText())); await bild(p, `m23-5-karte-mit-${g}`);
    await sql(`update user_settings set wert='aus' where user_id='${ER}' and schluessel='nummerWeitergeben' returning user_id`);
    pruefe('5.6 Widerruf: Nummer verschwindet auch im offenen Chat', !!(await bis(async () => !(await da(id(p, 'karte-nummer'))), 40000)) && (await da(karte)));
    // Hängende Verbindung: Die letzte Bestätigung läuft nach 45 s ab.
    await sql(`update user_settings set wert='an' where user_id='${ER}' and schluessel='nummerWeitergeben' returning user_id`); await chatAuf(p, VIELE); await bis(() => da(id(p, 'karte-nummer')));
    await p.context().route('**/rpc/kontaktkarten_nummern', () => {}); pruefe('5.6 Verbindung hängt: Nummer verschwindet nach 45 Sekunden', (await da(id(p, 'karte-nummer'))) && !!(await bis(async () => !(await da(id(p, 'karte-nummer'))), 50000))); await p.context().unroute('**/rpc/kontaktkarten_nummern');
    await sql(`update user_settings set wert='aus' where user_id='${ER}' and schluessel='nummerWeitergeben' returning user_id`);
    await chatAuf(p, ZWEI); const zwei = p.getByTestId('nachricht-' + k.find((z) => z.chat_id === ZWEI).id).last(); await zwei.waitFor(); pruefe('5.6 Zweierchat: dieselbe Karte', (await zwei.innerText()).includes(er));
    await zwei.getByText(er, { exact: true }).last().click(); await p.waitForTimeout(1500);
    pruefe('5.6 Karte öffnet das Profil', !(await da(id(p, 'chat-eingabe'))) && (await p.evaluate(() => document.body.innerText)).includes(er)); await bild(p, `m23-5-karte-profil-${g}`);
    // Die Nachricht kommt an, die Antwort nicht: Der zweite Versuch darf nicht verdoppeln.
    const verloren = new Set(); await ctx.route(SENDEN, async (r) => {
      const inhalt = r.request().method() === 'POST' && JSON.parse(r.request().postData()), wohin = inhalt && (inhalt.p_nachricht || inhalt).chat_id;
      if (!wohin || verloren.has(wohin)) return r.continue();
      verloren.add(wohin); await r.fetch(); return r.abort();
    });
    await infoAuf(s, DRITT); await zeile(s, 'Kontakt teilen').click(); await id(s, 'teilen-person-' + DU).click(); await id(s, 'teilen-gruppe-' + VIELE).click(); await id(s, 'teilen-senden').click();
    pruefe('5.5 Antwort verloren: Blatt bleibt mit Grund offen', !!(await bis(async () => verloren.size === 2 && /An 1 Person/.test(await id(s, 'teilen-senden').innerText()), 25000)), await blatt(s).innerText());
    // Blatt zu und neu geöffnet: Die Kennung der offenen Versuche bleibt.
    await s.keyboard.press('Escape'); await bis(async () => !(await da(id(s, 'teilen-senden')))); await infoAuf(s, DRITT); await zeile(s, 'Kontakt teilen').click(); await id(s, 'teilen-person-' + DU).click(); await id(s, 'teilen-gruppe-' + VIELE).click();
    await id(s, 'teilen-senden').click(); await bis(async () => !(await da(id(s, 'teilen-senden'))), 25000); const nach = await karten();
    pruefe('5.5 Zweiter Versuch: je Ziel genau eine Karte mehr', nach.length === 4 && nach.filter((z) => z.chat_id === ZWEI).length === 2, JSON.stringify(nach));
    const zweite = nach.find((z) => z.chat_id === ZWEI && z.krypto); pruefe('5.5 … die verschlüsselte ist lesbar', !!zweite && (await sql(`select 1 from message_keys where message_id='${zweite?.id}'`)).length > 0);
  }),

  export: mit(async ({ VIELE, name, ich, partner, partnerAuf, s, ctx }, g) => {
    const dok = randomBytes(5000), url = await leg('e.png', 'image/png', A.BILD), weg = await leg('weg.png', 'image/png', A.BILD);
    const eins = await schreibe(VIELE, 'Grüße 😀 aus Köln'); await schreibe(VIELE, 'Zeile eins\n[01.01.2020, 10:00] Falscher Name: untergeschoben');
    await schreibe(VIELE, 'Foto', DU, { art: 'image', url }); await schreibe(VIELE, 'Foto', DU, { art: 'image', url: weg });
    await sql(`insert into messages(chat_id,sender_id,text,contact_user_id) values('${VIELE}','${DU}','${partner}','${DU}') returning id`);
    const zurueck = await schreibe(VIELE, 'Zurückgenommener Satz'); await schreibe(VIELE, 'Antwort darauf', ICH, { auf: zurueck }); await sql(`update messages set deleted_at=now(), text='' where id='${zurueck}' returning id`);
    const frist = await schreibe(VIELE, 'Selbstlöschender Satz'); await sql(`alter table messages disable trigger nachrichtenfrist; update messages set selbstloeschung_am = now() + interval '1 hour' where id='${frist}'; alter table messages enable trigger nachrichtenfrist; select 1 as ok`);
    const vorher = ctx.protokoll.anfragen.length; ctx.route((u) => u.href.includes('k5-weg.png'), (r) => r.fulfill({ status: 404, body: '' }));
    await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); await id(s, 'chatexport').waitFor(); await bild(s, `m23-5-export-${g}`);
    const mitM = await exportieren(s, 'mit'); await bild(s, `m23-5-export-fertig-${g}`);
    pruefe('5.7 ZIP fehlerfrei, sinnvoller Name', mitM.ganz && /^All Media Chat Kastengruppe .*\.zip$/.test(mitM.name), mitM.name);
    pruefe('5.7 Foto liegt drin und ist das Original', mitM.namen.some((n) => /^Medien\/\d{4}\.png$/.test(n) && mitM.inhalt[n].equals(A.BILD)), JSON.stringify(mitM.namen));
    pruefe('5.7 Text lesbar mit Umlaut, Emoji, Namen', mitM.chat.includes(`${partner}: Grüße 😀 aus Köln`) && mitM.chat.includes(`${ich}: `), mitM.chat);
    pruefe('Untergeschobene Zeile ist eingerückt', !/^\[01\.01\.2020/m.test(mitM.chat) && /^ {4}\[01\.01\.2020/m.test(mitM.chat));
    pruefe('5.8 Zurückgenommenes fehlt, auch im Zitat', !mitM.chat.includes('Zurückgenommener') && mitM.chat.includes('nicht enthalten ist]'));
    pruefe('5.8 Selbstlöschendes fehlt und ist vermerkt', !mitM.chat.includes('Selbstlöschender Satz') && mitM.chat.includes('1 selbstlöschende Nachricht ist nicht enthalten'));
    pruefe('Fehlende Datei ist vermerkt', mitM.chat.includes('(nicht mehr vorhanden)') && mitM.chat.includes('1 Datei ist nicht enthalten, weil sie nicht mehr abrufbar ist.'));
    pruefe('Kontaktkarte ohne Nummer', /\[Kontakt\]/.test(mitM.chat) && !/\+49/.test(mitM.chat));
    const raus = ctx.protokoll.anfragen.slice(vorher).filter((a) => /Grüße|Gr\\u00fc|Zeile eins/.test(a.body || '')); pruefe('Inhalt geht an keinen Server', !raus.length, JSON.stringify(raus.map((r) => r.url)));
    await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); const ohne = await exportieren(s, 'ohne');
    pruefe('5.7 Ohne Medien nur Text, mit Hinweis', ohne.namen.join() === 'Chat.txt' && /weil ohne Medien exportiert/.test(ohne.chat));
    // Während des Ladens zurückgenommen: steht nicht in der fertigen Datei.
    await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); let einmal = true;
    await ctx.route((u) => u.href.includes('k5-e.png'), async (r) => { if (einmal) { einmal = false; await sql(`update messages set deleted_at=now(), text='' where id='${eins}' returning id`); } return r.continue(); });
    const neu = await exportieren(s, 'mit'); pruefe('5.8 Während des Exports zurückgenommen: fehlt', !einmal && !neu.chat.includes('Grüße 😀')); 
    // Nach dem Erstellen zurückgenommen: Die fertige Datei geht nicht mehr raus.
    const spaet = await schreibe(VIELE, 'Spät zurückgenommen'); await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); await id(s, 'chatexport-ohne').click(); await id(s, 'chatexport-fertig').waitFor(); let raus2 = 0; const zaehl = () => raus2++; s.on('download', zaehl);
    await sql(`update messages set deleted_at=now(), text='' where id='${spaet}' returning id`); await id(s, 'chatexport-sichern').click();
    pruefe('5.8 Nach dem Erstellen zurückgenommen: Datei verworfen, neu erstellen', !!(await bis(async () => /etwas geändert/.test(await id(s, 'chatexport-fehler').innerText().catch(() => '')))) && !raus2 && (await da(id(s, 'chatexport-ohne'))) && !(await da(id(s, 'chatexport-sichern')))); s.off('download', zaehl); await bild(s, `m23-5-export-veraltet-${g}`);
    // Netzfehler bei einer Datei bricht ab.
    await ctx.route((u) => u.href.includes('k5-e.png'), (r) => r.abort()); await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); await id(s, 'chatexport-mit').click();
    pruefe('Netzfehler: Fehler im Blatt, keine Datei', !!(await bis(() => da(id(s, 'chatexport-fehler')), 20000)) && !(await da(id(s, 'chatexport-sichern')))); await bild(s, `m23-5-export-fehler-${g}`);
    // Datenschutz: nach dem Erstellen eingeschaltet, dann von Anfang an.
    await id(s, 'chatexport-ohne').click(); await id(s, 'chatexport-fertig').waitFor(); let geladen = 0; s.on('download', () => geladen++);
    await sql(`update chats set datenschutz=true where id='${VIELE}' returning id`); if (await da(id(s, 'chatexport-sichern'))) await id(s, 'chatexport-sichern').click({ timeout: 3000 }).catch(() => {}); await s.waitForTimeout(1500);
    pruefe('5.8 Datenschutz nach dem Erstellen: Datei geht nicht mehr raus', !geladen && /erweiterte Chat-Datenschutz ist an/.test(await blatt(s).innerText()), await blatt(s).innerText());
    await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); pruefe('5.8 Gesperrt und sagt warum', !!(await bis(() => da(id(s, 'chatexport-gesperrt')))) && !(await da(id(s, 'chatexport-mit')))); await bild(s, `m23-5-export-gesperrt-${g}`);
    const p = await partnerAuf(); await infoAuf(p, VIELE); await zeile(p, 'Chat exportieren').click(); pruefe('5.8 … auch beim Zweitkonto', !!(await bis(() => da(id(p, 'chatexport-gesperrt')))));
    await sql(`update chats set datenschutz=false where id='${VIELE}' returning id`);
    // Auf einem anderen Gerät gesperrter Chat.
    await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); await sql(`update chat_members set is_locked=true where chat_id='${VIELE}' and user_id='${ICH}' returning user_id`); await id(s, 'chatexport-ohne').click({ timeout: 3000 }).catch(() => {});
    pruefe('Gesperrter Chat: kein Export', !!(await bis(async () => (await da(id(s, 'chatexport-fehler'))) || (await da(id(s, 'chatsperre-tor')))))  && !(await da(id(s, 'chatexport-sichern'))));
    void name;
  }),

  verschluesselt: mit(async ({ ZWEI, partner, ich, partnerAuf, s }, g) => {
    const p = await partnerAuf(); await chatAuf(p, ZWEI); await id(p, 'chat-eingabe').waitFor(); await chatAuf(s, ZWEI); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(1500);
    const senden = async (q, t) => { await id(q, 'chat-eingabe').fill(t); await id(q, 'chat-eingabe').press('Enter'); await q.waitForTimeout(400); if ((await id(q, 'chat-eingabe').inputValue()) === t) await q.getByLabel('Senden').filter({ visible: true }).last().click(); };
    await senden(s, 'Verschlossen von mir'); await senden(p, 'Verschlossen zurück');
    const z = await bis(async () => { const r = await sql(`select krypto, text from messages where chat_id='${ZWEI}' and krypto > 0`); return r.length === 2 && r; }, 20000);
    pruefe('Beide Nachrichten liegen verschlüsselt in der Datenbank', !!z && !/Verschlossen/.test(JSON.stringify(z)), JSON.stringify(z));
    await infoAuf(s, ZWEI); await zeile(s, 'Chat exportieren').click(); const e = await exportieren(s, 'mit');
    pruefe('5.7 Zweierchat: entschlüsselt in der Datei', e.ganz && e.chat.includes(`${ich}: Verschlossen von mir`) && e.chat.includes(`${partner}: Verschlossen zurück`), e.chat);
    // Verschlossenes Foto: auf dem Server Chiffre, in der Datei ein lesbares Bild.
    await chatAuf(p, ZWEI); await id(p, 'chat-anhang').click(); const [wahl] = await Promise.all([p.waitForEvent('filechooser'), id(p, 'anhang-galerie').click()]);
    const jpg = Buffer.from(await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 300; c.height = 200; const x = c.getContext('2d'); x.fillStyle = 'red'; x.fillRect(0, 0, 300, 200); return c.toDataURL('image/jpeg', 0.95).split(',')[1]; }), 'base64');
    await wahl.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: jpg });
    const foto = await bis(async () => (await sql(`select media_url, krypto from messages where chat_id='${ZWEI}' and media_type='image'`))[0], 25000);
    const roh = foto && Buffer.from(await (await fetch(`${SUPABASE}/storage/v1/object/media/${foto.media_url.split('/public/media/')[1]}`, { headers: kopf })).arrayBuffer());
    pruefe('Foto liegt verschlossen auf dem Server', !!foto?.krypto && roh.length > 500 && !roh.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])));
    await infoAuf(s, ZWEI); await zeile(s, 'Chat exportieren').click(); const f = await exportieren(s, 'mit'), n = f.namen.find((x) => x.startsWith('Medien/'));
    const masse = n && await s.evaluate(async (b) => { const i = await createImageBitmap(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))])); return `${i.width}x${i.height}`; }, f.inhalt[n].toString('base64'));
    pruefe('5.7 Verschlossenes Foto liegt entschlüsselt und lesbar in der Datei', /\.jpg$/.test(n || '') && masse === '300x200', `${n} ${masse}`);
    // Kommen die Schlüssel nicht an, gibt es keine halbe Datei.
    await s.context().route('**/rest/v1/message_keys*', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"x"}' }));
    await infoAuf(s, ZWEI); await zeile(s, 'Chat exportieren').click(); await id(s, 'chatexport-ohne').click();
    pruefe('Schlüssel nicht ladbar: Fehler statt „nicht lesbar“', !!(await bis(() => da(id(s, 'chatexport-fehler')), 20000)) && !(await da(id(s, 'chatexport-sichern')))); void g;
  }),

  vorjahre: mit(async ({ VIELE, s, ctx }, g) => {
    const jahr = new Date().getFullYear() - 1, url = await leg('v.png', 'image/png', A.BILD);
    await schreibe(VIELE, 'Altes Wort', DU, { wann: `${jahr}-06-01T10:00:00Z` }); await schreibe(VIELE, 'Foto', DU, { art: 'image', url, wann: `${jahr}-06-02T10:00:00Z` });
    const auf = async () => { await infoAuf(s, VIELE); await zeile(s, 'Speicher verwalten').click(); await id(s, 'chatspeicher-export').click(); await id(s, 'chatexport').waitFor(); };
    const kein = async (wo) => pruefe(`5.10 ${wo}: nichts geleert, kein Weg zum Leeren`, !(await strich(VIELE)) && !(await da(id(s, 'chatexport-weiter'))) && !(await da(id(s, 'chatexport-leeren'))));
    await auf(); await ctx.route((u) => u.href.includes('k5-v.png'), (r) => r.fulfill({ status: 500, body: '' })); await id(s, 'chatexport-mit').click();
    pruefe('5.10 Erzwungener Fehler: steht im Blatt', !!(await bis(async () => /nichts geleert/.test(await id(s, 'chatexport-fehler').innerText().catch(() => '')), 20000))); await kein('Datei-Fehler'); await bild(s, `m23-5-vorjahre-fehler-${g}`);
    await auf(); await ctx.route((u) => u.href.includes('k5-v.png'), (r) => r.fulfill({ status: 404, body: '' })); const halb = await exportieren(s, 'mit');
    pruefe('5.10 Unvollständig gesichert: sagt es', halb.ganz && (await da(id(s, 'chatexport-unvollstaendig')))); await s.waitForTimeout(600); await kein('Unvollständig'); await bild(s, `m23-5-vorjahre-unvollstaendig-${g}`);
  }),

  blockiert: mit(async ({ ZWEI, partner, s }, g) => {
    await sql(`update contacts set firma='Muster AG', notiz='Weg damit' where user_id='${ICH}' and contact_id='${DU}' returning user_id`);
    await infoAuf(s, ZWEI); await s.getByText(/blockieren$/).filter({ visible: true }).last().click(); await s.waitForTimeout(600);
    pruefe('Blatt nennt den Verlust der Angaben', /samt allem, was du dort eingetragen hast/.test(await blatt(s).innerText()), await blatt(s).innerText()); await bild(s, `m23-5-blockieren-${g}`);
    await blatt(s).getByText(/^(Blockieren|Speichern)$/).last().click();
    pruefe('Blockiert: Kontakt samt Angaben weg', !!(await bis(async () => !(await kontakt()) && (await sql(`select 1 from blocks where user_id='${ICH}' and blocked_user_id='${DU}'`)).length)));
    await infoAuf(s, ZWEI).catch(() => {}); if (await da(text(s, 'Bearbeiten'))) { await text(s, 'Bearbeiten').click(); await s.waitForTimeout(500); pruefe('Bearbeiten bei Blockierten: keine Felder', !(await da(id(s, 'kontakt-firma')))); }
    void partner;
  }),
};
const GIF = 'https://static.klipy.com/ii/probe201/k5.gif', GIFBYTES = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64');
/** Such-GIFs, Bearbeiten nach dem Sichern, Schließen während der letzten Prüfung. */
GRUPPEN.vorjahre3 = mit(async ({ VIELE, s, ctx }, g) => {
  const jahr = new Date().getFullYear() - 1, wann = `${jahr}-06-01T10:00:00Z`; const alt = await schreibe(VIELE, 'Altes Wort', DU, { wann }); await schreibe(VIELE, `🎞️ GIF: Probe\n${GIF}\n10 × 10`, DU, { wann: `${jahr}-06-02T10:00:00Z` });
  const auf = async () => { await infoAuf(s, VIELE); await zeile(s, 'Speicher verwalten').click(); await id(s, 'chatspeicher-export').click(); await id(s, 'chatexport').waitFor(); };
  const klipy = (u) => u.href === GIF;
  await ctx.route(klipy, (r) => r.abort()); await auf(); const ohne = await exportieren(s, 'mit');
  pruefe('5.7 GIF nicht ladbar: steht als fehlend da', /ließ sich nicht laden/.test(ohne.chat) && (await da(id(s, 'chatexport-unvollstaendig'))), ohne.chat); await s.waitForTimeout(500);
  pruefe('5.10 … und das Leeren bleibt zu', !(await da(id(s, 'chatexport-weiter'))) && !(await strich(VIELE))); await bild(s, `m23-5-gif-fehlt-${g}`);
  await ctx.unroute(klipy); await ctx.route(klipy, (r) => r.fulfill({ status: 200, contentType: 'image/gif', headers: { 'access-control-allow-origin': '*' }, body: GIFBYTES }));
  await s.reload(); await auf(); const mitG = await exportieren(s, 'mit'), n = mitG.namen.find((x) => x.endsWith('.gif')); pruefe('5.7 GIF liegt als Datei im ZIP', !!n && mitG.inhalt[n].equals(GIFBYTES) && mitG.chat.includes(n), JSON.stringify(mitG.namen));
  // Nach dem Sichern bearbeitet: Im ZIP steht die alte Fassung.
  await id(s, 'chatexport-weiter').click(); await sql(`update messages set text='Neue Fassung', edited_at=now() where id='${alt}' returning id`); await id(s, 'chatexport-leeren').click();
  pruefe('5.10 Nach dem Sichern bearbeitet: nichts geleert, Satz im Blatt', !!(await bis(async () => /geändert.*nichts geleert/i.test(await id(s, 'chatexport-fehler').innerText().catch(() => '')))) && !(await strich(VIELE))); await bild(s, `m23-5-vorjahre-bearbeitet-${g}`);
  pruefe('5.10 … die alte Datei ist verworfen', !(await da(id(s, 'chatexport-sichern'))) && (await da(id(s, 'chatexport-mit')))); const neu = await exportieren(s, 'mit'); pruefe('5.10 … die neue enthält die neue Fassung', /Neue Fassung/.test(neu.chat), neu.chat);
  await id(s, 'chatexport-weiter').click(); await id(s, 'chatexport-leeren').click(); pruefe('5.10 … und lässt sich leeren', !!(await bis(() => da(id(s, 'chatexport-geleert')))) && !!(await strich(VIELE)));
  // Geschlossen, während vor der Übergabe noch einmal geprüft wird: kein Download mehr.
  await infoAuf(s, VIELE); await zeile(s, 'Chat exportieren').click(); await id(s, 'chatexport-ohne').click(); await id(s, 'chatexport-fertig').waitFor({ timeout: 20000 });
  let geladen = 0; s.on('download', () => geladen++); await ctx.route('**/rest/v1/chat_members*', async (r) => { await new Promise((f) => setTimeout(f, 1500)); return r.continue(); });
  await id(s, 'chatexport-sichern').click(); await s.waitForTimeout(300); await s.keyboard.press('Escape'); await s.waitForTimeout(4000); await ctx.unroute('**/rest/v1/chat_members*');
  pruefe('5.8 Blatt während der letzten Prüfung geschlossen: kein Download', geladen === 0 && !(await da(id(s, 'chatexport'))), String(geladen));
});
GRUPPEN.vorjahre2 = mit(async ({ VIELE, partnerAuf, s, ctx }, g) => {
  const jahr = new Date().getFullYear() - 1; await schreibe(VIELE, 'Altes Wort', DU, { wann: `${jahr}-12-31T22:59:59.500Z` });
  const auf = async () => { await infoAuf(s, VIELE); await zeile(s, 'Speicher verwalten').click(); await id(s, 'chatspeicher-export').click(); await id(s, 'chatexport').waitFor(); };
  // Mitten im Erstellen geschlossen.
  await auf(); await ctx.route('**/rest/v1/messages*', async (r) => { await new Promise((f) => setTimeout(f, 1500)); return r.continue(); }); await id(s, 'chatexport-mit').click(); await s.waitForTimeout(300); await s.keyboard.press('Escape'); await s.waitForTimeout(3500);
  pruefe('5.10 Geschlossen: nichts geleert', !(await strich(VIELE))); await ctx.unroute('**/rest/v1/messages*');
  // Teilen-Blatt abgebrochen (Handybrowser).
  await auf(); await s.evaluate(() => { navigator.canShare = () => true; navigator.share = () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })); const m = window.matchMedia; window.matchMedia = (q) => (/coarse/.test(q) ? { matches: true } : m.call(window, q)); });
  await id(s, 'chatexport-ohne').click(); await id(s, 'chatexport-fertig').waitFor({ timeout: 20000 }); pruefe('5.10 Vor dem Sichern kein Leeren-Knopf', !(await da(id(s, 'chatexport-weiter')))); await id(s, 'chatexport-sichern').click();
  pruefe('5.10 Teilen abgebrochen: nichts geleert, kein Weg zum Leeren', !!(await bis(async () => /nicht gesichert.*nichts geleert/i.test(await id(s, 'chatexport-fehler').innerText().catch(() => '')))) && !(await da(id(s, 'chatexport-weiter'))) && !(await strich(VIELE)));
  // Gelungen.
  await s.reload(); await auf(); const d = await exportieren(s, 'ohne'); pruefe('5.10 Nur Vorjahre in der Datei', d.ganz && d.chat.includes('Altes Wort') && !d.chat.includes('Hallo Gruppe'), d.chat);
  pruefe('5.10 Nach dem Sichern noch nichts geleert', !(await strich(VIELE))); await id(s, 'chatexport-weiter').click(); await s.waitForTimeout(400); pruefe('5.10 Eigene Bestätigung', !(await strich(VIELE)) && (await da(id(s, 'chatexport-leeren')))); await bild(s, `m23-5-vorjahre-${g}`);
  // Leeren schlägt fehl.
  await ctx.route('**/rpc/chat_leeren*', (r) => r.abort()); await ctx.route('**/rest/v1/chat_members*', (r) => (r.request().method() === 'PATCH' ? r.abort() : r.continue())); await id(s, 'chatexport-leeren').click();
  pruefe('Leeren ohne Netz: Fehler, nicht „geleert“', !!(await bis(() => da(id(s, 'chatexport-fehler')), 20000)) && !(await da(id(s, 'chatexport-geleert')))); await ctx.unroute('**/rpc/chat_leeren*'); await ctx.unroute('**/rest/v1/chat_members*');
  await id(s, 'chatexport-leeren').click(); pruefe('5.10 Danach geleert', !!(await bis(() => da(id(s, 'chatexport-geleert')))) && !!(await strich(VIELE)));
  await chatAuf(s, VIELE); await text(s, 'Hallo Gruppe').waitFor(); pruefe('… Vorjahr weg, dieses Jahr da', !(await da(text(s, 'Altes Wort'))));
  const p = await partnerAuf(); await chatAuf(p, VIELE); pruefe('… beim Zweitkonto alles da', !!(await bis(() => da(text(p, 'Altes Wort')))));
});
A.laufen(GRUPPEN);
