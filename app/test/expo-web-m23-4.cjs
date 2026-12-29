#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 4 im Browser, lokale Supabase, zwei Konten:
 * stumm mit Ende, Chatsperre, Datenschutz, Favoriten, Fristen, Speicher. Räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-m23-4        (NUR=stumm|sperre|datenschutz|favorit|speicher|frist, GROESSE=handy|desktop)
 *
 * NICHT hier: Face ID, Galerie (nur App) und die Datenbankregeln im Einzelnen (_probe187.js).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const Testpaar = require('./_testpaar');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const kopf = { apikey: DIENST, Authorization: `Bearer ${DIENST}` };
const CODE = 'k4geheim';
const da = (l) => l.isVisible().catch(() => false);
const bis = (f, ms) => warteAuf(f, ms);
const chatsAuf = async (s) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); };
const reihe = (s, cid) => id(s, 'chat-' + cid);
const chatAuf = async (s, cid) => { await chatsAuf(s); await reihe(s, cid).click(); };
const infoAuf = async (s, cid) => { await chatAuf(s, cid); await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); };
/** Tastet im Browser alle 20 ms ab: zuletzt sichtbar, zuletzt im DOM, zuletzt über die Schnittstelle gelesen (Beginn der Anfrage). */
const messen = (s, ids) => s.evaluate(([url, key, n]) => {
  const m = window.__frist = { sichtbar: 0, dom: 0, lesbar: 0, anfragen: 0, fehler: 0, aus: false }; const k = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const sehen = () => { if (m.aus) return; for (const i of n) for (const e of document.querySelectorAll(`[data-testid="nachricht-${i}"]`)) { m.dom = Date.now(); if (e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden') m.sichtbar = m.dom; } setTimeout(sehen, 20); };
  const lesen = async () => { while (!m.aus) { const t = Date.now(); try { const r = await fetch(`${url}/rest/v1/messages?id=in.(${n})&select=id`, { headers: { apikey: key, Authorization: 'Bearer ' + k }, cache: 'no-store' }); const j = await r.json(); if (r.ok) { m.anfragen++; if (j.length) m.lesbar = t; } else m.fehler++; } catch { m.fehler++; } await new Promise((w) => setTimeout(w, 20)); } };
  sehen(); void lesen();
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, ids]);
const gemessen = (s) => s.evaluate(() => { window.__frist.aus = true; return window.__frist; });
/** Browseruhr minus Datenbankuhr in ms, aus der schnellsten von fünf Fragen. */
const uhr = async () => { let b = null; for (let i = 0; i < 5; i++) { const v = Date.now(); const d = Number((await sql('select extract(epoch from clock_timestamp())::float8 * 1000 as t'))[0].t); const n = Date.now(); if (!b || n - v < b.dauer) b = { dauer: n - v, vor: (v + n) / 2 - d }; } return b; };
const zeile = (s, name) => id(s, 'info-liste').getByText(name, { exact: true }).last();
const bild = async (s, n) => { await s.waitForTimeout(700); await A.bilder(n); };
const lang = async (s, ziel) => { await s.waitForTimeout(700); const b = await ziel.boundingBox(); await s.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.mouse.down(); await s.waitForTimeout(800); await s.mouse.up(); };
const sicherungAuf = async (s) => { await s.goto(`${BASIS}/?bereich=settings`); await A.angemeldet(s); await id(s, 'einstellung-messenger-Chat-Verlauf sichern').click(); await text(s, 'Sicherung erstellen').click(); };
const mitglied = async (cid, wer = ICH) => (await sql(`select * from chat_members where chat_id='${cid}' and user_id='${wer}'`))[0];
const schreibe = async (cid, inhalt, wer = DU, mehr = {}) => (await sql(`insert into messages(chat_id,sender_id,text,media_type,media_url,file_name,file_size,created_at)
  values('${cid}','${wer}','${inhalt}',${mehr.art ? `'${mehr.art}'` : 'null'},${mehr.url ? `'${mehr.url}'` : 'null'},${mehr.name ? `'${mehr.name}'` : 'null'},${mehr.bytes ?? 'null'},${mehr.wann ? `'${mehr.wann}'` : 'now()'}) returning id`))[0].id;
/** Hinweistöne zählen; der Ton ist im Browser ein <audio>. */
const toene = (s) => s.addInitScript(() => { window.__toene = 0; const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (this instanceof HTMLAudioElement) window.__toene++; return p.call(this).catch(() => {}); }; });
const toeneZahl = (s) => s.evaluate(() => window.__toene);
const leg = async (name, typ, body, wer = DU) => { const pfad = `messages/${wer}-k4-${name}`; const r = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { ...kopf, 'Content-Type': typ, 'x-upsert': 'true' }, body }); if (!r.ok) throw new Error(await r.text()); return `${SUPABASE}/storage/v1/object/public/media/${pfad}`; };
const rpc = (s, name, p) => s.evaluate(async ([url, key, n, b]) => {
  const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/${n}`, { method: b ? 'POST' : 'GET', headers: { apikey: key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, text: await r.text() };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, name, p]);

async function aufbau(g) {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID(), DRITT: randomUUID(), COMM: randomUUID() };
  o.name = 'Kastengruppe ' + o.VIELE.slice(0, 5); o.dritt = 'Zielgruppe ' + o.DRITT.slice(0, 5); o.comm = 'Kastencomm ' + o.COMM.slice(0, 5);
  o.partner = (await sql(`select name from profiles where id='${DU}'`))[0].name;
  await sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`);
  await sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'${o.name}','${ICH}'),('${o.DRITT}',true,'${o.dritt}','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) select c, u from unnest(array['${o.ZWEI}','${o.VIELE}','${o.DRITT}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u on conflict do nothing returning chat_id`);
  await sql(`delete from entsperrcodes where user_id='${ICH}' returning user_id`);
  o.pin = (await sql(`delete from spendencodes where user_id='${ICH}' returning code_hash`))[0]?.code_hash;
  await sql(`delete from user_settings where user_id='${ICH}' and schluessel ilike 'nachrichtenfrist%' returning user_id`);
  await schreibe(o.ZWEI, 'Hallo Paar'); await schreibe(o.VIELE, 'Geheimwort Pinguin'); await schreibe(o.DRITT, 'Hallo Ziel');
  o.ctx = await A.fenster(g); o.s = await o.ctx.newPage(); await toene(o.s); await A.anmelden(o.s);
  o.partnerAuf = async () => { const c = await A.fenster(g); const p = await c.newPage(); await A.anmelden(p, KONTO.partner); return p; };
  o.ab = async () => {
    if (o.pin) await sql(`insert into spendencodes(user_id,code_hash) values('${ICH}','${o.pin}') on conflict do nothing returning user_id`);
    for (const q of [`delete from chats where id in ('${o.ZWEI}','${o.VIELE}','${o.DRITT}') returning id`, `delete from communities where id='${o.COMM}' returning id`,
      `delete from entsperrcodes where user_id='${ICH}' returning user_id`, `delete from entsperrcode_versuche where user_id='${ICH}' returning user_id`,
      `delete from user_settings where user_id='${ICH}' and schluessel ilike 'nachrichtenfrist%' returning user_id`]) await sql(q).catch((e) => console.log('       Aufräumen:', e.message));
  };
  return o;
}
const mit = (lauf) => async (g) => { const o = await aufbau(g); try { await lauf(o, g); return o.ctx; } finally { await o.ab(); } };
const codeSetzen = () => sql(`insert into entsperrcodes(user_id,code_hash) values('${ICH}', extensions.crypt('${CODE}', extensions.gen_salt('bf',8))) returning user_id`);
const entsperren = async (s, code = CODE) => { await id(s, 'chat-entsperren-code').fill(code); await id(s, 'chat-entsperren-pruefen').click(); };

const GRUPPEN = {
  stumm: mit(async ({ ZWEI, VIELE, name, COMM, comm, s }, g) => {
    for (const [wo, cid] of [['Einzelchat', ZWEI], ['Gruppe', VIELE]]) {
      await infoAuf(s, cid); await zeile(s, 'Benachrichtigungen').click();
      for (const w of ['8 Stunden', '1 Woche', 'Immer', 'Aus']) if (!(await da(text(s, w)))) pruefe(`4.1 ${wo}: Wahl „${w}“`, false);
      if (cid === ZWEI) await bild(s, `m23-4-stumm-${g}`);
      await id(s, 'chatwahl-8h').click();
      pruefe(`4.1 ${wo}: Zeile zeigt das Ende`, !!(await bis(async () => /Stumm · Bis/.test(await id(s, 'info-liste').innerText()))));
      const m = await mitglied(cid); const std = (Date.parse(m.stumm_bis) - Date.now()) / 3600000;
      pruefe(`4.1 ${wo}: acht Stunden gespeichert`, m.is_muted && std > 7.9 && std <= 8.01, String(std));
      await s.reload(); await A.angemeldet(s); await infoAuf(s, cid);
      pruefe(`4.1 ${wo}: nach F5 noch da`, !!(await bis(async () => /Stumm · Bis/.test(await id(s, 'info-liste').innerText()))));
      await chatsAuf(s); await reihe(s, cid).waitFor(); await s.waitForTimeout(2500);
      const vorher = await toeneZahl(s); await schreibe(cid, 'Stumm gesendet');
      pruefe(`4.2 ${wo}: Nachricht kommt an`, !!(await bis(async () => /Stumm gesendet/.test(await reihe(s, cid).innerText()), 45000)));
      await s.waitForTimeout(1500); pruefe(`4.2 ${wo}: stumm, kein Ton`, (await toeneZahl(s)) === vorher, String(await toeneZahl(s)));
      await sql(`update chat_members set stumm_bis = now() - interval '1 second' where chat_id='${cid}' and user_id='${ICH}' returning user_id`);
      await s.waitForTimeout(2000); await schreibe(cid, 'Nach Ablauf');
      pruefe(`4.2 ${wo}: nach Ablauf wieder Ton`, !!(await bis(async () => (await toeneZahl(s)) > vorher, 45000)));
    }
    await infoAuf(s, ZWEI); await zeile(s, 'Benachrichtigungen').click(); await id(s, 'chatwahl-immer').click();
    pruefe('4.1 „Immer“ ohne Ende gespeichert', !!(await bis(async () => { const m = await mitglied(ZWEI); return m.is_muted && !m.stumm_bis; })) && !!(await bis(async () => /Stumm · Immer/.test(await id(s, 'info-liste').innerText()))));
    await zeile(s, 'Benachrichtigungen').click(); await id(s, 'chatwahl-aus').click();
    pruefe('4.1 „Aus“ hebt es auf', !!(await bis(async () => !(await mitglied(ZWEI)).is_muted)));
    // Die Stummliste in den Einstellungen zeigt und schaltet dasselbe.
    await infoAuf(s, VIELE); await zeile(s, 'Benachrichtigungen').click(); await id(s, 'chatwahl-1w').click(); await bis(async () => { const m = await mitglied(VIELE); return m.is_muted && Date.parse(m.stumm_bis) > Date.now() + 6 * 864e5; });
    await s.goto(`${BASIS}/?bereich=settings`); await A.angemeldet(s); await id(s, 'einstellung-messenger-Mitteilungen stummschalten').click();
    const ent = s.getByLabel(`${name} entstummen`).filter({ visible: true }).last();
    pruefe('Stummliste führt die in der Chatinfo stumme Gruppe', !!(await bis(() => da(ent)))); await ent.click();
    pruefe('… und hebt es für die Chatinfo auf', !!(await bis(async () => { const m = await mitglied(VIELE); return !m.is_muted && !m.stumm_bis; })) && !!(await bis(async () => !(await da(ent)))));
    // Community samt Unterthemen: dieselben vier Wahlen.
    await sql(`insert into communities(id,name,topic,visibility,created_by) values('${COMM}','${comm}','x','private','${DU}') returning id`);
    await sql(`insert into community_members(community_id,user_id) values('${COMM}','${ICH}') on conflict do nothing returning user_id`);
    await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await s.getByText(comm, { exact: true }).filter({ visible: true }).first().click();
    await s.getByLabel(/Mehr|Optionen|Einstellungen/).filter({ visible: true }).first().click(); await id(s, 'community-stumm').click(); await bild(s, `m23-4-community-${g}`);
    await id(s, 'chatwahl-1w').click();
    pruefe('4.2 Community: eine Woche gespeichert', !!(await bis(async () => { const m = (await sql(`select is_muted, stumm_bis from community_members where community_id='${COMM}' and user_id='${ICH}'`))[0]; return m.is_muted && (Date.parse(m.stumm_bis) - Date.now()) / 86400000 > 6.9; })));
    // Wirkung im Unterthema: Erwähnung und Push-to-Talk des Zweitkontos.
    const [kanal] = await sql(`insert into community_channels(community_id,slug,name) values('${COMM}','k4-kanal','k4 kanal') returning id`); const [{ handle }] = await sql(`select handle from profiles where id='${ICH}'`);
    await sql(`insert into community_members(community_id,user_id) values('${COMM}','${DU}') on conflict do nothing returning user_id`);
    const hinweise = async () => (await sql(`select count(*)::int n from notifications where user_id='${ICH}' and actor_id='${DU}' and target_id in ('${COMM}','${kanal.id}')`))[0].n;
    const erwaehne = (t) => sql(`insert into community_channel_messages(channel_id,sender_id,text) values('${kanal.id}','${DU}','@${handle.replace(/^@/, '')} ${t}') returning id`);
    await erwaehne('stumm'); pruefe('4.2 Unterthema stumm: Erwähnung gibt keinen Hinweis', (await hinweise()) === 0);
    await sql(`update community_members set stumm_bis = now() - interval '1 second' where community_id='${COMM}' and user_id='${ICH}' returning user_id`);
    await erwaehne('wieder laut'); pruefe('4.2 Unterthema nach Ablauf: Erwähnung kommt', (await hinweise()) === 1, String(await hinweise()));
  }),

  sperre: mit(async ({ ZWEI, VIELE, name, partner, s }, g) => {
    // Ohne Code: erst einrichten lassen, nichts gesperrt.
    await infoAuf(s, VIELE); await s.getByRole('switch', { name: 'Chat sperren' }).last().click();
    pruefe('4.7 Ohne Entsperrcode: Hinweis statt Sperre', !!(await bis(() => da(id(s, 'chatsperre-code-setzen')))) && !(await mitglied(VIELE)).is_locked);
    await codeSetzen();
    for (const cid of [VIELE, ZWEI]) {
      await infoAuf(s, cid); await s.getByRole('switch', { name: 'Chat sperren' }).last().click(); await id(s, 'chat-entsperren-code').waitFor();
      if (cid === VIELE) { await entsperren(s, 'falsch99'); pruefe('4.7 Falscher Code sperrt nicht', !!(await bis(() => da(id(s, 'geheim-fehler')))) && !(await mitglied(cid)).is_locked); await bild(s, `m23-4-sperren-${g}`); }
      await entsperren(s);
      pruefe('4.7 Mit Code gesperrt und gespeichert', !!(await bis(async () => (await mitglied(cid)).is_locked)));
    }
    await chatsAuf(s); await reihe(s, VIELE).waitFor();
    const liste = await reihe(s, VIELE).innerText();
    pruefe('4.8 Liste: keine Vorschau, Schloss', /Gesperrter Chat/.test(liste) && !/Pinguin/.test(liste) && (await reihe(s, VIELE).getByTestId('chat-gesperrt').count()) === 1, liste);
    await bild(s, `m23-4-liste-gesperrt-${g}`);
    await id(s, 'suche-feld').fill('Pinguin'); await s.waitForTimeout(500);
    pruefe('4.8 Suche findet den Inhalt nicht', (await s.getByTestId('chat-' + VIELE).filter({ visible: true }).count()) === 0);
    await id(s, 'suche-feld').fill(name.slice(-5)); pruefe('… den Namen schon', !!(await bis(() => da(reihe(s, VIELE)))));
    await id(s, 'suche-feld').fill(''); await reihe(s, VIELE).click();
    pruefe('4.8 Chat steht hinter dem Tor', !!(await bis(() => da(id(s, 'chatsperre-tor')))) && !(await da(id(s, 'chat-eingabe'))) && !(await da(text(s, 'Geheimwort Pinguin'))));
    await bild(s, `m23-4-tor-${g}`);
    await s.reload(); await A.angemeldet(s).catch(() => {}); await s.waitForTimeout(1500);
    pruefe('4.8 F5 öffnet nichts', !(await da(text(s, 'Geheimwort Pinguin'))));
    // Kontaktinfo der gesperrten Person über die Kontakte.
    await chatsAuf(s); await reihe(s, ZWEI).click(); await id(s, 'chatsperre-tor').waitFor(); await s.getByLabel('Zurück').filter({ visible: true }).last().click();
    pruefe('Zurück am Tor führt zur Liste', !!(await bis(() => da(reihe(s, ZWEI)))));
    await s.goto(`${BASIS}/?bereich=messenger&ansicht=contacts`); await A.angemeldet(s); const k = text(s, partner); 
    if (await k.waitFor({ timeout: 6000 }).then(() => true, () => false)) { await k.click(); await s.waitForTimeout(1200); pruefe('4.8 Weg über Kontakte: Tor, keine Kontaktinfo', (await da(id(s, 'chatsperre-tor'))) && !(await da(id(s, 'info-liste')))); await bild(s, `m23-4-kontakt-${g}`); }
    // Neue Nachricht: nirgends der Text, kein Eintrag in der Glocke. Insights der Person: Tor.
    await chatsAuf(s); await reihe(s, VIELE).waitFor(); await s.waitForTimeout(2500); const ton = await toeneZahl(s); const glocke = async () => (await sql(`select count(*)::int n from notifications where user_id='${ICH}'`))[0].n; const gl = await glocke();
    await schreibe(VIELE, 'Streng geheimer Otter'); pruefe('4.8 Neue Nachricht im gesperrten Chat gibt einen Hinweis', !!(await bis(async () => (await toeneZahl(s)) > ton, 45000)));
    await s.waitForTimeout(2500); pruefe('4.8 … ohne Text und ohne Glockeneintrag', !(await s.evaluate(() => document.body.innerText + document.title)).includes('Otter') && (await glocke()) === gl);
    const ins = randomUUID(); await sql(`insert into insights(id,sender_id,media_url,media_type,einmal,created_at,ablauf_at) values('${ins}','${DU}','${await leg('i.jpg', 'image/png', A.BILD)}','image',false,now(),now() + interval '1 day') returning id`);
    await sql(`insert into insight_recipients(insight_id,user_id) values('${ins}','${ICH}') returning insight_id`);
    await chatsAuf(s); await id(s, 'insight-' + ZWEI).click({ timeout: 20000 });
    pruefe('4.8 Insights der Person über die Chatliste: Tor', !!(await bis(() => da(id(s, 'chatsperre-tor')))));
    await sql(`delete from insights where id='${ins}' returning id`);
    // Entsperren, umsehen, zurück: wieder zu.
    await chatsAuf(s); await reihe(s, VIELE).click(); await id(s, 'chat-entsperren-code').waitFor(); await entsperren(s);
    pruefe('4.8 Mit Code offen', !!(await bis(() => da(text(s, 'Geheimwort Pinguin')))));
    await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); await zeile(s, 'Mit Stern markiert').click(); await id(s, 'chat-liste-sterne').waitFor();
    pruefe('… Info und Listen ohne zweite Frage', !(await da(id(s, 'chatsperre-tor'))));
    await s.goBack(); await s.waitForTimeout(500); await s.goBack(); await s.waitForTimeout(500); await s.goBack(); await reihe(s, VIELE).waitFor(); await s.waitForTimeout(500); await s.goForward();
    pruefe('4.8 Nach Verlassen wieder zu, auch mit „Vor“', !!(await bis(() => da(id(s, 'chatsperre-tor')))) && !(await da(text(s, 'Geheimwort Pinguin'))));
    // Sicherung verlangt dieselbe Prüfung.
    await sicherungAuf(s); await s.getByRole('dialog').last().getByText(name, { exact: true }).last().click();
    pruefe('4.8 Chat sichern fragt nach dem Code', !!(await bis(() => da(id(s, 'chat-entsperren-code')))) && !(await da(text(s, 'Wiederherstellungsschlüssel'))));
    await entsperren(s); await text(s, 'Verschlüsselte Datei speichern').waitFor();
    const [datei] = await Promise.all([s.waitForEvent('download', { timeout: 12000 }).catch(() => null), text(s, 'Verschlüsselte Datei speichern').click()]);
    pruefe('4.8 … und speichert nach dem Entsperren', !!datei);
    // Ausschalten verlangt ebenfalls den Code.
    await infoAufGesperrt(s, VIELE); await s.getByRole('switch', { name: 'Chat sperren' }).last().click(); await id(s, 'chat-entsperren-code').waitFor();
    pruefe('4.7 Ausschalten fragt', (await mitglied(VIELE)).is_locked === true);
    await entsperren(s); pruefe('4.7 Ausgeschaltet nach Code', !!(await bis(async () => !(await mitglied(VIELE)).is_locked)));
    // Fünf Fehlversuche.
    await chatsAuf(s); await reihe(s, ZWEI).click(); await id(s, 'chat-entsperren-code').waitFor();
    for (let i = 0; i < 6; i++) { await entsperren(s, 'falsch' + i); await s.waitForTimeout(600); }
    await entsperren(s); await s.waitForTimeout(1200);
    pruefe('Versuchsgrenze: auch der richtige Code hilft jetzt nicht', (await da(id(s, 'chatsperre-tor'))) && /Versuch/.test(await id(s, 'geheim-fehler').innerText()), await id(s, 'geheim-fehler').innerText().catch(() => ''));
    // Code entfernt: Kontopasswort.
    await sql(`delete from entsperrcodes where user_id='${ICH}' returning user_id`); await chatsAuf(s); await reihe(s, ZWEI).click(); await id(s, 'chat-entsperren-passwort').waitFor();
    await id(s, 'chat-entsperren-passwort').fill('ganzfalsch'); await id(s, 'chat-entsperren-pruefen').click();
    pruefe('Ohne Code: falsches Kontopasswort öffnet nicht', !!(await bis(() => da(id(s, 'geheim-fehler')))));
    await id(s, 'chat-entsperren-passwort').fill(KONTO.pruef.passwort); await id(s, 'chat-entsperren-pruefen').click();
    pruefe('… das richtige schon', !!(await bis(() => da(id(s, 'chat-eingabe')), 15000)));
  }),

  datenschutz: mit(async ({ VIELE, DRITT, dritt, name: gname, partnerAuf, s }, g) => {
    const url = await leg('d.jpg', 'image/png', A.BILD, ICH); const { pfad } = await Testpaar.eigenesMedium(SUPABASE, ICH, 'messages', 'k4-d.jpg'); const foto = await schreibe(VIELE, 'Foto', ICH, { art: 'image', url });
    // Sicherung vorbereiten, solange der Datenschutz noch aus ist.
    const q = await partnerAuf(); await sicherungAuf(q); await q.getByRole('dialog').last().getByText(gname, { exact: true }).last().click(); await text(q, 'Verschlüsselte Datei speichern').waitFor();
    // Ein zweites Gerät sperrt den Chat: Die fertige Sicherung geht nicht mehr raus.
    let geladen = 0; q.on('download', () => geladen++);
    await sql(`update chat_members set is_locked=true where chat_id='${VIELE}' and user_id='${DU}' returning user_id`); await text(q, 'Verschlüsselte Datei speichern').click();
    pruefe('4.8 Auf anderem Gerät gesperrt: Sicherung fragt nach dem Code', !!(await bis(() => da(id(q, 'chat-entsperren-code')))) && !geladen);
    await sql(`update chat_members set is_locked=false where chat_id='${VIELE}' and user_id='${DU}' returning user_id`);
    await sicherungAuf(q); await q.getByRole('dialog').last().getByText(gname, { exact: true }).last().click(); await text(q, 'Verschlüsselte Datei speichern').waitFor();
    const p = await partnerAuf(); await infoAuf(p, VIELE);
    await infoAuf(s, VIELE); await zeile(s, 'Erweiterter Chat-Datenschutz').click();
    const erklaert = await s.getByRole('dialog').last().innerText();
    pruefe('4.9 Erklärt, was er tut und was nicht', /exportieren/.test(erklaert) && /weiterleiten/.test(erklaert) && /Nicht verhindern/.test(erklaert)); await bild(s, `m23-4-datenschutz-${g}`);
    await id(s, 'chatwahl-an').click();
    pruefe('4.10 Für den Chat gespeichert', !!(await bis(async () => (await sql(`select datenschutz from chats where id='${VIELE}'`))[0].datenschutz)));
    pruefe('4.10 Zweitkonto sieht den Stand', !!(await bis(async () => /Erweiterter Chat-Datenschutz\s*An/.test(await id(p, 'info-liste').innerText()), 45000)));
    await chatAuf(p, VIELE); await chatAuf(s, VIELE);
    pruefe('4.10 Hinweis bei mir', !!(await bis(() => da(text(s, 'Du hast den erweiterten Chat-Datenschutz eingeschaltet')))));
    pruefe('4.10 Hinweis beim Zweitkonto', !!(await bis(() => da(text(p, 'hat den erweiterten Chat-Datenschutz eingeschaltet', false)))));
    await bild(p, `m23-4-hinweis-${g}`);
    await text(q, 'Verschlüsselte Datei speichern').click();
    pruefe('4.11 Vorbereitete Sicherung lässt sich nicht mehr speichern', !!(await bis(() => da(text(q, 'lässt sich nicht exportieren', false)))) && !geladen);
    await q.getByRole('dialog').last().getByText(gname, { exact: true }).last().click().catch(() => {}); await q.waitForTimeout(1500);
    pruefe('4.11 Neue Sicherung auch nicht', !(await da(text(q, 'Verschlüsselte Datei speichern'))));
    // Weiterleiten beim Zweitkonto: Oberfläche und Datenbank.
    const n = () => sql(`select count(*)::int n from messages where chat_id='${DRITT}'`).then((r) => r[0].n); const vorher = await n();
    await lang(p, id(p, 'nachricht-' + foto).locator('img').last());
    await text(p, 'Weiterleiten').click();
    pruefe('4.11 Weiterleiten von Medien gesperrt', !!(await bis(() => da(text(p, 'lassen sich nicht weiterleiten', false)))) && !(await da(text(p, dritt))));
    const direkt = await rpc(p, 'messages', { chat_id: DRITT, sender_id: DU, text: 'x', media_type: 'image', media_url: url, forwarded_from: ICH });
    pruefe('4.11 Datenbank lehnt dieselbe Datei in einem anderen Chat ab', direkt.status >= 400 && (await n()) === vorher, direkt.status + ' ' + direkt.text.slice(0, 120));
    await infoAuf(s, VIELE); await zeile(s, 'Erweiterter Chat-Datenschutz').click(); await id(s, 'chatwahl-aus').click(); await bis(async () => !(await sql(`select datenschutz from chats where id='${VIELE}'`))[0].datenschutz);
    const wieder = await rpc(p, 'messages', { chat_id: DRITT, sender_id: DU, text: 'x', media_type: 'image', media_url: url, forwarded_from: ICH });
    pruefe('4.11 Ausgeschaltet: geht wieder', wieder.status === 201, wieder.text.slice(0, 120)); await Testpaar.eigenesMediumWeg(pfad);
  }),

  favorit: mit(async ({ ZWEI, VIELE, DRITT, partner, s }, g) => {
    const oben = async () => (await A.idBeginn(s, 'chat-').evaluateAll((e) => e.map((x) => x.dataset.testid))).filter((t) => /^chat-[0-9a-f-]{36}$/.test(t)).slice(0, 2);
    const kontakt = (await sql(`select status from contacts where user_id='${ICH}' and contact_id='${DU}'`))[0];
    await sql(`delete from contacts where user_id='${ICH}' and contact_id='${DU}' returning user_id`);
    try {
      await infoAuf(s, ZWEI); await zeile(s, 'Zu Favoriten hinzufügen').click();
      pruefe('4.12 Ohne Kontaktbucheintrag gespeichert', !!(await bis(async () => (await mitglied(ZWEI)).is_favorite)) && !!(await bis(() => da(zeile(s, 'Aus Favoriten entfernen')))));
    } finally { if (kontakt) await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','${kontakt.status}') on conflict do nothing returning user_id`); }
    await schreibe(DRITT, 'Neuer als alles'); await chatsAuf(s); await reihe(s, DRITT).waitFor();
    pruefe('4.13 Favorit steht oben trotz neuerer Nachricht', !!(await bis(async () => (await oben())[0] === 'chat-' + ZWEI)), JSON.stringify(await oben()));
    pruefe('4.13 Mit Stecknadel', (await reihe(s, ZWEI).getByTestId('chat-favorit').count()) === 1); await bild(s, `m23-4-favoriten-${g}`);
    await infoAuf(s, VIELE); await zeile(s, 'Zu Favoriten hinzufügen').click(); pruefe('4.12 Gruppe als Favorit', !!(await bis(async () => (await mitglied(VIELE)).is_favorite)));
    await s.reload(); await chatsAuf(s); await reihe(s, DRITT).waitFor(); await schreibe(DRITT, 'Noch neuer'); await bis(async () => /Noch neuer/.test(await reihe(s, DRITT).innerText()), 45000);
    pruefe('4.13 Nach F5 und neuer Nachricht beide oben', !!(await bis(async () => { const [a, b] = await oben(); return [a, b].sort().join() === ['chat-' + ZWEI, 'chat-' + VIELE].sort().join(); })), JSON.stringify(await oben()));
    pruefe('Nur bei mir', !(await mitglied(ZWEI, DU)).is_favorite);
    // Langdruck-Menü: Favorit und Stummdauer im selben Blatt.
    await reihe(s, VIELE).click({ delay: 800 }); await text(s, 'Aus Favoriten entfernen').click(); pruefe('Langdruck: entfernt', !!(await bis(async () => !(await mitglied(VIELE)).is_favorite)));
    await s.waitForTimeout(500); await reihe(s, VIELE).click({ delay: 800 }); await text(s, 'Stummschalten').click(); await text(s, '1 Woche').click();
    pruefe('Langdruck: eine Woche stumm', !!(await bis(async () => { const m = await mitglied(VIELE); return m.is_muted && (Date.parse(m.stumm_bis) - Date.now()) / 86400000 > 6.9; })));
  }),

  speicher: mit(async ({ VIELE, partnerAuf, s }, g) => {
    const url = await leg('s.jpg', 'image/png', A.BILD), video = await leg('s.mp4', 'video/mp4', require('node:fs').readFileSync(process.env.VIDEO || require('node:path').join(__dirname, '_testvideo.mp4')));
    const foto = await schreibe(VIELE, 'Foto', DU, { art: 'image', url, bytes: 2000 }); const film = await schreibe(VIELE, 'Video', ICH, { art: 'video', url: video, bytes: 900000 });
    const dok = await leg('p.dok.jpg', 'image/jpeg', Buffer.alloc(50000, 1)); await schreibe(VIELE, 'Plan.pdf', DU, { art: 'file', url: dok, name: 'Plan.pdf', bytes: 50000 }); await schreibe(VIELE, 'Aus dem Vorjahr', DU, { wann: `${new Date().getFullYear() - 1}-06-01T10:00:00Z` });
    const p = await partnerAuf(); await chatAuf(p, VIELE); await text(p, 'Geheimwort Pinguin').waitFor();
    await infoAuf(s, VIELE); await zeile(s, 'Speicher verwalten').click(); await id(s, 'chatspeicher-gesamt').waitFor();
    pruefe('4.14 Summen je Art', /1 ·/.test(await id(s, 'chatspeicher-fotos').innerText()) && /1 ·/.test(await id(s, 'chatspeicher-videos').innerText()) && /1 ·/.test(await id(s, 'chatspeicher-dokumente').innerText()) && /Keine/.test(await id(s, 'chatspeicher-sprache').innerText()));
    const namen = await s.getByTestId('chatspeicher-oeffnen').allInnerTexts(); pruefe('4.14 Größte zuerst', /Video/.test(namen[0]) && /Plan\.pdf|Dokument/.test(namen[1]) && /Foto/.test(namen[2]), JSON.stringify(namen)); await bild(s, `m23-4-speicher-${g}`);
    const fragen = []; let ja = false; s.on('dialog', (d) => { fragen.push(d.message()); return ja ? d.accept() : d.dismiss(); });
    await s.getByTestId('chatspeicher-loeschen').nth(2).click(); await s.waitForTimeout(500);
    pruefe('4.15 Vorher Umfang und Folge, Abbrechen löscht nichts', /KB|B\b/.test(fragen[0]) && /nur für dich/.test(fragen[0]) && (await sql(`select 1 from nachrichten_verborgen where message_id='${foto}'`)).length === 0, fragen[0]);
    ja = true; await s.getByTestId('chatspeicher-loeschen').nth(2).click();
    pruefe('4.15 Datei bei mir weg', !!(await bis(async () => (await s.getByTestId('chatspeicher-datei').count()) === 2)));
    pruefe('… beim Zweitkonto noch da', (await p.getByTestId('nachricht-' + foto).count()) > 0 && (await sql(`select media_url from messages where id='${foto}'`))[0].media_url === url);
    const lesen = await rpc(p, `messages?id=eq.${foto}&select=id`), meins = await rpc(s, `messages?id=eq.${foto}&select=id`);
    pruefe('… auch in der Datenbank: Partner liest sie, ich nicht', JSON.parse(lesen.text).length === 1 && JSON.parse(meins.text).length === 0);
    await id(s, 'chatspeicher-vorjahre').click();
    pruefe('4.15 Vorjahre: Umfang genannt', !!(await bis(() => fragen.some((f) => /1 Nachricht von vor/.test(f)))), JSON.stringify(fragen.slice(-1)));
    pruefe('4.15 Vorjahre geleert, Neues bleibt', !!(await bis(async () => (await mitglied(VIELE)).geleert_bis)) && !!(await bis(async () => (await s.getByTestId('chatspeicher-datei').count()) === 2)));
    await s.getByTestId('chatspeicher-oeffnen').first().click();
    pruefe('Datei antippen führt in den Chat', !!(await bis(() => da(s.getByTestId('nachricht-' + film).last())))); pruefe('Vorjahr und Gelöschtes stehen dort nicht', !(await da(text(s, 'Aus dem Vorjahr'))) && (await s.getByTestId('nachricht-' + foto).count()) === 0);
    await s.goBack(); await id(s, 'chatspeicher-leeren').click();
    pruefe('4.15 Chat geleert', !!(await bis(async () => /0 Nachrichten/.test(await id(s, 'chatspeicher-leeren').innerText()))));
    pruefe('… beim Zweitkonto alles da', Number((await sql(`select count(*)::int n from messages where chat_id='${VIELE}' and deleted_at is null`))[0].n) === 5 && !(await mitglied(VIELE, DU)).geleert_bis && (await da(text(p, 'Geheimwort Pinguin'))));
    await s.reload(); await chatAuf(s, VIELE); await id(s, 'chat-eingabe').waitFor(); await s.waitForTimeout(1500); pruefe('Nach F5 leer', !(await da(text(s, 'Geheimwort Pinguin'))) && (await s.getByTestId('nachricht-' + film).count()) === 0);
    await schreibe(VIELE, 'Danach geschrieben'); pruefe('Neue Nachricht kommt an', !!(await bis(() => da(text(s, 'Danach geschrieben')), 45000)));
  }),

  frist: mit(async ({ ZWEI, VIELE, partnerAuf, s }, g) => {
    await infoAuf(s, ZWEI); await zeile(s, 'Selbstlöschende Nachrichten').click(); await s.getByRole('dialog').last().getByText('Nach 24 Stunden', { exact: true }).last().click();
    pruefe('4.5 Zeile zeigt die Frist', !!(await bis(async () => /Selbstlöschende Nachrichten\s*Nach 24 Stunden/.test(await id(s, 'info-liste').innerText()))));
    await bis(async () => (await sql(`select 1 from user_settings where user_id='${ICH}' and schluessel='nachrichtenFrist:${ZWEI}'`)).length); await s.reload(); await infoAuf(s, ZWEI); pruefe('4.5 Nach F5 noch da', !!(await bis(async () => /Selbstlöschende Nachrichten\s*Nach 24 Stunden/.test(await id(s, 'info-liste').innerText()))));
    // Die Vorgabe aus den Einstellungen und die Chatinfo zeigen denselben Stand.
    await s.goto(`${BASIS}/?bereich=settings`); await A.angemeldet(s); const vorgabe = text(s, 'Selbstlöschende Nachrichten'); await vorgabe.scrollIntoViewIfNeeded(); await vorgabe.click(); await s.getByRole('dialog').last().getByText('Nach 7 Tagen', { exact: true }).last().click();
    await bis(async () => (await sql(`select 1 from user_settings where user_id='${ICH}' and schluessel='nachrichtenFrist' and wert='Nach 7 Tagen'`)).length); await infoAuf(s, VIELE);
    pruefe('4.5 Vorgabe aus den Einstellungen steht in der Chatinfo', !!(await bis(async () => /Kontovorgabe · Nach 7 Tagen/.test(await id(s, 'info-liste').innerText())))); await infoAuf(s, ZWEI); pruefe('4.5 … der eigene Wert des Chats bleibt', !!(await bis(async () => /Selbstlöschende Nachrichten\s*Nach 24 Stunden/.test(await id(s, 'info-liste').innerText()))));
    const url = await leg('f.jpg', 'image/png', A.BILD);
    await chatAuf(s, ZWEI); await id(s, 'chat-eingabe').fill('Verschwindet bald'); await id(s, 'chat-eingabe').press('Enter'); await s.waitForTimeout(300); if (await da(s.getByLabel('Senden').last())) await s.getByLabel('Senden').last().click();
    const n = await bis(async () => (await sql(`select id, auto_delete_at from messages where chat_id='${ZWEI}' and sender_id='${ICH}' and hinweis is null order by created_at desc limit 1`).catch(() => sql(`select * from messages where chat_id='${ZWEI}' and sender_id='${ICH}' order by created_at desc limit 1`)))[0]);
    const spalte = Object.keys((await sql(`select * from messages where id='${n.id}'`))[0]).find((k) => /ablauf|auto_delete|selbst/.test(k));
    pruefe('4.5 Neue Nachricht trägt eine Frist', !!spalte && !!(await sql(`select ${spalte} f from messages where id='${n.id}'`))[0].f, spalte);
    const foto = await schreibe(ZWEI, 'Foto', DU, { art: 'image', url }); await sql(`insert into message_stars(message_id,user_id) values('${n.id}','${ICH}') returning user_id`);
    const p = await partnerAuf(); await chatAuf(p, ZWEI); await p.getByTestId('nachricht-' + n.id).last().waitFor(); await s.getByTestId('nachricht-' + foto).last().waitFor();
    // Die Frist ist nach dem Senden fest (Auslöser nachrichtenfrist); zum Vorspulen kurz ohne ihn.
    await sql(`alter table messages disable trigger nachrichtenfrist; update messages set ${spalte} = now() + interval '25 seconds' where id in ('${n.id}','${foto}'); alter table messages enable trigger nachrichtenfrist; select 1 as ok`);
    const ende = Number((await sql(`select extract(epoch from max(${spalte}))::float8 * 1000 t from messages where id in ('${n.id}','${foto}')`))[0].t);
    // Im Betrieb steht die Frist (ab 24 Stunden) fest, bevor der Chat aufgeht. Darum hier beide Chats neu öffnen, dann messen.
    for (const seite of [s, p]) { await chatAuf(seite, ZWEI); for (const x of [n.id, foto]) await seite.getByTestId('nachricht-' + x).last().waitFor(); await messen(seite, [n.id, foto]); }
    for (const [wer, seite] of [['bei mir', s], ['beim Zweitkonto', p]]) pruefe(`4.6 Nach Ablauf ${wer} aus dem Chat`, !!(await bis(async () => (await seite.getByTestId('nachricht-' + n.id).count()) === 0 && (await seite.getByTestId('nachricht-' + foto).count()) === 0, 60000)));
    const u = await uhr();
    await s.waitForTimeout(Math.max(0, ende + u.vor - Date.now()) + 5000); // fünf Sekunden über das Ende hinaus weiter messen
    for (const [wer, seite] of [['ich', s], ['Zweitkonto', p]]) {
      const m = await gemessen(seite), nach = (t) => Math.round(t - u.vor - ende); const w = { sichtbar: nach(m.sichtbar), dom: nach(m.dom), lesbar: nach(m.lesbar), anfragen: m.anfragen, fehler: m.fehler, uhr: Math.round(u.vor), genau: u.dauer };
      console.log(`       MESSUNG ${g} ${wer}, ms nach Fristende: ${JSON.stringify(w)}`);
      pruefe(`4.6 Bis zum Fristende da, danach höchstens 1 s sichtbar und im DOM (${wer})`, w.dom > -1500 && w.dom < 1000 && w.sichtbar < 1000, JSON.stringify(w));
      pruefe(`4.6 Schnittstelle gibt sie nach Fristende nicht mehr her (${wer})`, m.anfragen > 50 && !m.fehler && m.lesbar > 0 && w.lesbar < 100 + u.dauer, JSON.stringify(w));
    }
    for (const [wer, seite] of [['ich', s], ['Zweitkonto', p]]) { const r = await rpc(seite, `messages?id=in.(${n.id},${foto})&select=id`); pruefe(`4.6 Datenbank gibt sie nicht mehr her (${wer})`, JSON.parse(r.text).length === 0, r.text); }
    await chatsAuf(s); pruefe('4.6 Vorschau weg', !!(await bis(async () => { const t = await reihe(s, ZWEI).innerText(); return !/Verschwindet|Foto/.test(t); }))); await infoAuf(s, ZWEI); await zeile(s, 'Mit Stern markiert').click(); await id(s, 'liste-leer').waitFor();
    pruefe('4.6 Stern weg', !(await da(text(s, 'Verschwindet bald')))); await bild(s, `m23-4-frist-${g}`);
  }),
};
async function infoAufGesperrt(s, cid) { await chatsAuf(s); await reihe(s, cid).click(); await id(s, 'chat-entsperren-code').waitFor(); await entsperren(s); await id(s, 'chat-kopf-name').click(); await id(s, 'info-liste').waitFor(); }
A.laufen(GRUPPEN);
