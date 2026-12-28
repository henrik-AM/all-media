#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 14 im Browser, lokale Supabase, zwei Konten:
 * planen, ansehen, ändern, löschen; Zustellung durch den echten Zeitplan bei
 * geschlossener App; neues Gerät vor und nach der Zustellung; Fehlschläge; Zeitzonen.
 *
 *   npm run test:expo-web-m23-14       (NUR=zweier|geraete|scheitern|gruppe|netz|spaet|doppelt|zeit, GROESSE=handy|desktop)
 *
 * NICHT hier: Datenbankregeln im Einzelnen (_probe192.js), gleichzeitige Läufe (geplant-gleichzeitig.cjs).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const da = (l) => l.isVisible().catch(() => false);
const ganz = (s) => s.evaluate(() => document.body.innerText);
const bild = async (s, n) => { await s.waitForTimeout(600); await A.bilder(n); };
const chatAuf = async (s, cid) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + cid).click(); await id(s, 'chat-eingabe').waitFor(); };
const plaene = (cid) => sql(`select *, faellig::text f from intern.geplante_nachrichten where chat_id='${cid}' order by faellig`);
const nachrichten = (cid) => sql(`select id, text, krypto, created_at, krypto_gesendet_am from messages where chat_id='${cid}' order by created_at`);
const rpc = (s, name, args) => s.evaluate(async ([url, key, n, a]) => {
  const t = JSON.parse(localStorage.getItem('all-media-sitzung')).access_token;
  const r = await fetch(`${url}/rest/v1/${n}`, { method: a ? 'POST' : 'GET', headers: { apikey: key, Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: a ? JSON.stringify(a) : undefined });
  return { status: r.status, text: await r.text() };
}, [SUPABASE, process.env.SUPABASE_ANON_KEY, name, args]);
const zwei = (n) => String(n).padStart(2, '0');

/** Uhrzeit über die Walze wählen, wie ein Mensch: antippen. */
async function uhrzeit(s, h, m) {
  if (!(await da(id(s, 'senden-walze-std')))) await id(s, 'senden-uhr').click();
  for (const [teil, zahl] of [['std', h], ['min', m]]) {
    const w = id(s, 'senden-walze-' + teil);
    for (const t of [String(zahl), zwei(zahl)]) { const z = w.getByText(t, { exact: true }); if (await z.count()) { await z.first().click(); break; } }
    await s.waitForTimeout(500);
  }
  await id(s, 'senden-uhr').click();
}
/** Die nächste volle Minute mit mindestens `s` Sekunden Abstand. */
const bald = (sek = 45) => { const d = new Date(Date.now() + sek * 1000); d.setSeconds(0, 0); return new Date(d.getTime() + 60000); };
async function planen(s, inhalt, wann) {
  await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-text').fill(inhalt);
  if (wann) { const heute = new Date().getDate() === wann.getDate(); if (!heute || (await id(s, 'geplant-wann').innerText()).includes('Morgen')) { await id(s, 'senden-tag').click(); await id(s, 'tag-' + wann.getDate()).click(); } await uhrzeit(s, wann.getHours(), wann.getMinutes()); }
  await id(s, 'geplant-speichern').click();
  await bis(async () => !(await da(id(s, 'geplant-speichern'))));
}

async function aufbau(g, optionen) {
  const o = { ZWEI: randomUUID(), VIELE: randomUUID() };
  const namen = await sql(`select id, name from profiles where id in ('${ICH}','${DU}')`); o.partner = namen.find((z) => z.id === DU).name;
  await sql(`delete from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}') returning user_id`);
  o.alt = await sql(`select user_id, contact_id from contacts where (user_id='${ICH}' and contact_id='${DU}') or (user_id='${DU}' and contact_id='${ICH}')`);
  await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') on conflict (user_id,contact_id) do update set status='friend' returning user_id`);
  await sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`);
  await sql(`delete from krypto_schluessel where user_id in ('${ICH}','${DU}') returning id`);
  await sql(`insert into chats(id,is_group,name,created_by) values('${o.ZWEI}',false,null,'${ICH}'),('${o.VIELE}',true,'Plangruppe','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) select c, u from unnest(array['${o.ZWEI}','${o.VIELE}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u on conflict do nothing returning chat_id`);
  await sql(`delete from user_settings where user_id='${ICH}' and schluessel ilike 'nachrichtenfrist%' returning user_id`);
  o.pctx = await A.fenster(g); o.p = await o.pctx.newPage(); await A.anmelden(o.p, KONTO.partner);
  await bis(async () => (await sql(`select 1 from krypto_schluessel where user_id='${DU}'`)).length);
  o.ctx = await A.fenster(g, optionen); o.s = await o.ctx.newPage(); await A.anmelden(o.s);
  o.ab = async () => { for (const q of [`delete from chats where id in ('${o.ZWEI}','${o.VIELE}') returning id`, `delete from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}') returning user_id`,
    ...(o.alt.length ? [] : [`delete from contacts where (user_id='${ICH}' and contact_id='${DU}') or (user_id='${DU}' and contact_id='${ICH}') returning user_id`])]) await sql(q).catch((e) => console.log('       Aufräumen:', e.message)); };
  return o;
}
const mit = (lauf, optionen) => async (g) => { const o = await aufbau(g, optionen); try { await lauf(o, g); return o.ctx; } finally { await o.ab(); } };

const GRUPPEN = {
  /** Planen, ansehen, ändern, zustellen bei geschlossener App. */
  zweier: mit(async ({ ZWEI, s, p, ctx }, g) => {
    await chatAuf(p, ZWEI); await chatAuf(s, ZWEI);
    await id(s, 'chat-eingabe').fill('Geheimer Plan eins');
    await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').waitFor(); await bild(s, `m23-14-menue-${g}`); await id(s, 'anhang-planen').click();
    pruefe('14.1 Der Entwurf steht im Blatt', (await id(s, 'geplant-text').inputValue()) === 'Geheimer Plan eins'); await bild(s, `m23-14-planen-${g}`);
    await id(s, 'geplant-speichern').click();
    pruefe('14.1 Leiste im Chat, Eingabe leer', !!(await bis(() => da(id(s, 'chat-geplant')))) && (await id(s, 'chat-eingabe').inputValue()) === '');
    let [z] = await plaene(ZWEI);
    pruefe('14.2 Auf dem Server nur Geheimtext, zwei Kuverts', z.krypto === 2 && z.text === '' && !JSON.stringify(z).includes('Geheimer') && z.kuverts.length === 2, JSON.stringify(z).slice(0, 300));
    pruefe('14.2 Auch die Anfrage trug keinen Klartext', !ctx.protokoll.anfragen.some((a) => (a.body || '').includes('Geheimer Plan')));
    await p.waitForTimeout(5000); const dort = await rpc(p, 'rpc/geplante_nachrichten', { p_konto: DU });
    pruefe('Der Empfänger erfährt vorher nichts', !(await ganz(p)).includes('Geheimer') && !(await da(id(p, 'chat-geplant'))) && dort.text === '[]' && !(await nachrichten(ZWEI)).length, dort.text);
    pruefe('… auch nicht im Namen des Absenders', (await rpc(p, 'rpc/geplante_nachrichten', { p_konto: ICH })).status === 403);
    await s.reload(); await chatAuf(s, ZWEI); await id(s, 'chat-geplant').click();
    pruefe('14.1 Ansehen nach Neuladen', !!(await bis(async () => (await ganz(s)).includes('Geheimer Plan eins')))); await bild(s, `m23-14-liste-${g}`);
    const ziel = bald(); await id(s, 'geplant-aendern').click(); await id(s, 'geplant-text').fill('Geheimer Plan zwei');
    const heute = ziel.getDate() === new Date().getDate(); if (!(await id(s, 'geplant-wann').innerText()).includes(heute ? 'Heute' : 'Morgen')) { await id(s, 'senden-tag').click(); await id(s, 'tag-' + ziel.getDate()).click(); }
    await uhrzeit(s, ziel.getHours(), ziel.getMinutes()); await bild(s, `m23-14-aendern-${g}`); await id(s, 'geplant-speichern').click(); await id(s, 'geplant-aendern').waitFor();
    [z] = await plaene(ZWEI); pruefe('14.1 Ändern: Text und Zeit neu verschlossen, ein Plan', (await plaene(ZWEI)).length === 1 && new Date(z.faellig).getTime() === ziel.getTime() && z.version === 2 && z.krypto === 2, `${z.faellig} ${ziel.toISOString()} v${z.version}`);
    await s.close(); // App zu
    await id(p, 'chat-zurueck').click().catch(() => p.goto(`${BASIS}/?bereich=messenger&ansicht=chats`));
    await bis(async () => (await nachrichten(ZWEI)).length, ziel - Date.now() + 25000); const n = await nachrichten(ZWEI);
    pruefe('14.1 Pünktlich ohne App', n.length === 1 && Math.abs(new Date(n[0].created_at) - ziel) < 5000, JSON.stringify(n));
    pruefe('Mitteilung erst jetzt: Chat ungelesen und Vorschau beim Empfänger', !!(await bis(async () => (await ganz(p)).includes('Geheimer Plan zwei'), 15000))); await bild(p, `m23-14-empfang-${g}`);
    await chatAuf(p, ZWEI); await bis(async () => (await ganz(p)).includes('Geheimer Plan zwei')); const t = await ganz(p);
    pruefe('14.2 Empfänger liest sie genau einmal, ohne Warnung', t.split('Geheimer Plan zwei').length === 2 && !/nicht prüfbar|nicht lesbar|Plan eins/.test(t), t.slice(-300));
    await new Promise((r) => setTimeout(r, 65000)); pruefe('Auch nach dem nächsten Lauf genau eine', (await nachrichten(ZWEI)).length === 1 && !(await plaene(ZWEI)).length);
    const s2 = await ctx.newPage(); await chatAuf(s2, ZWEI); await bis(async () => (await ganz(s2)).includes('Geheimer Plan zwei'));
    pruefe('Absender sieht sie im Verlauf, Leiste ist weg', (await ganz(s2)).includes('Geheimer Plan zwei') && !(await da(id(s2, 'chat-geplant')))); await bild(s2, `m23-14-gesendet-${g}`);
  }),

  /** Neues Gerät des Empfängers vor und nach der Zustellung. */
  geraete: mit(async ({ ZWEI, s, ctx }, g) => {
    await chatAuf(s, ZWEI); await planen(s, 'Fuer alle Geraete', null);
    const zwei = await A.fenster(g), p2 = await zwei.newPage(); await A.anmelden(p2, KONTO.partner);
    await bis(async () => (await sql(`select 1 from krypto_schluessel where user_id='${DU}'`)).length === 2);
    pruefe('Neues Gerät hat noch kein Kuvert', (await plaene(ZWEI))[0].kuverts.length === 2);
    await s.reload(); await A.angemeldet(s);
    pruefe('App öffnen verschließt den Plan neu', !!(await bis(async () => (await plaene(ZWEI))[0].kuverts.length === 3, 15000)));
    // Jetzt eines, das erst nach dem Schließen der App dazukommt.
    await chatAuf(s, ZWEI); const ziel = bald(60); await planen(s, 'Spaetes Geraet', ziel); await s.close();
    const drei = await A.fenster(g), p3 = await drei.newPage(); await A.anmelden(p3, KONTO.partner);
    await bis(async () => (await sql(`select 1 from krypto_schluessel where user_id='${DU}'`)).length === 3); await chatAuf(p3, ZWEI);
    await bis(async () => (await nachrichten(ZWEI)).length, ziel - Date.now() + 25000); const [n] = await nachrichten(ZWEI);
    pruefe('Trotzdem pünktlich zugestellt', !!n && Math.abs(new Date(n.created_at) - ziel) < 5000);
    await chatAuf(p2, ZWEI); pruefe('Vorhandenes Gerät liest sofort', !!(await bis(async () => (await ganz(p2)).includes('Spaetes Geraet'))));
    pruefe('Spätes Gerät sagt ehrlich „nicht lesbar“', !!(await bis(async () => (await ganz(p3)).includes('nicht lesbar'))));
    const s2 = await ctx.newPage(); await s2.goto(BASIS + '/?bereich=messenger&ansicht=chats'); await A.angemeldet(s2);
    pruefe('Absender öffnet die App: Spätes Gerät liest ohne Neuladen', !!(await bis(async () => (await ganz(p3)).includes('Spaetes Geraet'), 25000)), (await ganz(p3)).slice(-200)); await bild(p3, `m23-14-nachgelegt-${g}`);
    await chatAuf(s2, ZWEI); pruefe('Der andere Plan steht noch', await bis(() => da(id(s2, 'chat-geplant'))));
  }),

  /** Blockieren vor der Zustellung, ehrlicher Hinweis, neu planen, löschen. */
  scheitern: mit(async ({ ZWEI, s, partner }, g) => {
    await chatAuf(s, ZWEI); const ziel = bald(); await planen(s, 'Kommt nicht an', ziel);
    await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','messenger') returning user_id`);
    pruefe('14.2 Blockiert: nichts geht hinaus, Hinweis im Chat', !!(await bis(async () => /nicht gesendet/.test(await id(s, 'chat-geplant').innerText().catch(() => '')), ziel - Date.now() + 80000)) && !(await nachrichten(ZWEI)).length);
    await id(s, 'chat-geplant').click(); await id(s, 'geplant-gescheitert').waitFor(); const t = await id(s, 'geplant-gescheitert').innerText();
    pruefe('Der Satz verrät die Blockierung nicht', !/block/i.test(t) && /nicht zustellen/.test(t), t); await bild(s, `m23-14-gescheitert-${g}`);
    await id(s, 'geplant-aendern').click(); await id(s, 'geplant-speichern').click();
    pruefe('Neu planen, solange blockiert: Fehler im Blatt', !!(await bis(() => da(id(s, 'geplant-fehler')))) && !/block/i.test(await id(s, 'geplant-fehler').innerText()), await id(s, 'geplant-fehler').innerText().catch(() => ''));
    await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s);
    pruefe('Zeichen in der Chatliste', !!(await bis(() => da(id(s, 'chat-geplant-offen'))))); await bild(s, `m23-14-chatliste-${g}`);
    await sql(`delete from blocks where user_id='${DU}' returning user_id`); await chatAuf(s, ZWEI); await id(s, 'chat-geplant').click(); await id(s, 'geplant-aendern').click(); await id(s, 'geplant-speichern').click(); await id(s, 'geplant-aendern').waitFor();
    pruefe('Danach lässt sie sich neu planen', (await plaene(ZWEI))[0].zustand === 'geplant' && !(await da(id(s, 'geplant-gescheitert'))));
    await id(s, 'geplant-loeschen').click(); await bild(s, `m23-14-loeschen-${g}`); await id(s, 'blatt-zurueck').click(); pruefe('Löschen fragt, Zurück lässt sie stehen', (await plaene(ZWEI)).length === 1);
    await id(s, 'geplant-loeschen').click(); await id(s, 'geplant-loeschen-ja').click(); await id(s, 'geplant-leer').waitFor();
    pruefe('14.1 Abbrechen', !(await plaene(ZWEI)).length); await id(s, 'blatt-zurueck').click(); pruefe('Leiste weg', !!(await bis(async () => !(await da(id(s, 'chat-geplant'))))) && !!partner);
  }),

  gruppe: mit(async ({ VIELE, s, p }, g) => {
    await chatAuf(s, VIELE); await id(s, 'chat-eingabe').fill('Hallo Plangruppe');
    const k = await id(s, 'chat-senden').boundingBox(); await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up();
    pruefe('Langer Druck auf Senden öffnet das Blatt und sendet nicht', !!(await bis(() => da(id(s, 'geplant-text')))) && !(await nachrichten(VIELE)).length); await id(s, 'blatt-zurueck').click(); await bis(async () => !(await da(id(s, 'geplant-text')))); await id(s, 'chat-eingabe').fill('');
    const ziel = bald(); await planen(s, 'Hallo Plangruppe', ziel); await planen(s, 'Zweite spaeter', null); pruefe('Leiste zählt', /2 geplante/.test(await id(s, 'chat-geplant').innerText()), await id(s, 'chat-geplant').innerText());
    await chatAuf(p, VIELE); pruefe('Gruppe erfährt vorher nichts', !(await ganz(p)).includes('Hallo Plangruppe'));
    pruefe('Gruppe bekommt sie live', !!(await bis(async () => (await ganz(p)).includes('Hallo Plangruppe'), ziel - Date.now() + 25000)) && (await nachrichten(VIELE)).length === 1);
    pruefe('Offener Chat des Absenders zieht nach', !!(await bis(async () => /Geplant:/.test(await id(s, 'chat-geplant').innerText()), 15000))); await bild(s, `m23-14-gruppe-${g}`);
    await sql(`delete from chat_members where chat_id='${VIELE}' and user_id='${ICH}' returning user_id`); pruefe('Verlassen nimmt den zweiten Plan mit', !(await plaene(VIELE)).length);
  }),

  /** Netzausfall, verlorene Antwort, Doppeltipp, falsche Zeit. */
  netz: mit(async ({ ZWEI, s, ctx }, g) => {
    await chatAuf(s, ZWEI); await ctx.route('**/rpc/nachricht_planen', (r) => r.abort());
    await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-speichern').click(); pruefe('Leer: Hinweis im Blatt', /gib eine Nachricht/.test(await id(s, 'geplant-fehler').innerText()));
    await id(s, 'geplant-text').fill('Mit Netzfehler'); await id(s, 'geplant-speichern').click();
    pruefe('Ohne Netz: Fehler im Blatt, Text bleibt', !!(await bis(async () => /nicht geklappt/.test(await id(s, 'geplant-fehler').innerText().catch(() => '')), 20000)) && (await id(s, 'geplant-text').inputValue()) === 'Mit Netzfehler'); await bild(s, `m23-14-fehler-${g}`);
    await ctx.unroute('**/rpc/nachricht_planen'); let rufe = 0;
    await ctx.route('**/rpc/nachricht_planen', async (r) => { if (r.request().method() !== 'POST') return r.continue(); rufe++; await r.fetch(); return r.abort(); }); // kommt an, Antwort geht verloren
    await id(s, 'geplant-speichern').dblclick(); await bis(() => rufe > 0); await s.waitForTimeout(1500); pruefe('Doppeltipp ruft einmal', rufe === 1, String(rufe));
    await ctx.unroute('**/rpc/nachricht_planen'); await bis(() => da(id(s, 'geplant-fehler'))); await id(s, 'geplant-speichern').click(); await bis(async () => !(await da(id(s, 'geplant-text')))); await bis(() => da(id(s, 'chat-geplant')));
    pruefe('Zweiter Versuch nach verlorener Antwort: ein Plan', (await plaene(ZWEI)).length === 1, String((await plaene(ZWEI)).length));
    // Antwort verloren, Blatt geschlossen, derselbe Entwurf noch einmal: weiter ein Plan.
    const verlieren = async (r) => { if (r.request().method() !== 'POST') return r.continue(); await r.fetch(); return r.abort(); };
    const verloren = async (t) => {
      await ctx.route('**/rpc/nachricht_planen', verlieren); await id(s, 'chat-eingabe').fill(t); await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click();
      await id(s, 'geplant-speichern').click(); await bis(() => da(id(s, 'geplant-fehler'))); await id(s, 'blatt-zurueck').click(); await bis(async () => !(await da(id(s, 'geplant-text')))); await ctx.unroute('**/rpc/nachricht_planen');
    };
    await verloren('Blatt zu'); await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-speichern').click(); await bis(async () => !(await da(id(s, 'geplant-text'))));
    pruefe('Antwort verloren, Blatt zu, neu geplant: nichts doppelt', (await plaene(ZWEI)).length === 2, String((await plaene(ZWEI)).length));
    await verloren('Doch gleich'); pruefe('Der ungewisse Plan liegt in der Datenbank', (await plaene(ZWEI)).length === 3); await id(s, 'chat-senden').click();
    pruefe('Danach normal gesendet: eine Nachricht, der ungewisse Plan ist weg', !!(await bis(async () => (await nachrichten(ZWEI)).length === 1 && (await plaene(ZWEI)).length === 2)), `${(await nachrichten(ZWEI)).length}/${(await plaene(ZWEI)).length}`);
    await sql(`delete from intern.geplante_nachrichten where id = (select id from intern.geplante_nachrichten where chat_id='${ZWEI}' order by erstellt desc limit 1) returning id`); await chatAuf(s, ZWEI);
    await id(s, 'chat-geplant').click(); await id(s, 'geplant-aendern').click(); await uhrzeit(s, 0, 0); if ((await id(s, 'geplant-wann').innerText()).includes('Heute')) { await id(s, 'geplant-speichern').click(); pruefe('Vergangenheit: Hinweis im Blatt', /Zukunft/.test(await id(s, 'geplant-fehler').innerText())); }
  }),

  /** Antwort verloren, inzwischen zugestellt, noch einmal getippt: kein „Geplant“ für etwas, das schon draußen ist. */
  spaet: mit(async ({ VIELE, s, ctx }, g) => {
    // Beide Fälle: Die gewählte Zeit liegt noch vorn, oder sie ist inzwischen auch auf dem Gerät vorbei.
    for (const vorbei of [false, true]) {
    if (vorbei) await sql(`delete from messages where chat_id='${VIELE}' returning id`);
    await chatAuf(s, VIELE); await ctx.route('**/rpc/nachricht_planen', async (r) => { if (r.request().method() !== 'POST') return r.continue(); await r.fetch(); return r.abort(); });
    await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-text').fill('Schon draussen'); await id(s, 'geplant-speichern').click(); await bis(() => da(id(s, 'geplant-fehler')));
    await sql(`update intern.geplante_nachrichten set faellig = now() - interval '1 second' where chat_id='${VIELE}' returning id`); await sql(`call intern.geplante_lauf()`);
    pruefe('Zugestellt, während die Antwort fehlte', (await nachrichten(VIELE)).length === 1); await ctx.unroute('**/rpc/nachricht_planen');
    if (vorbei) await s.evaluate(() => { const D = Date, um = 25 * 3600e3; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + um); } static now() { return D.now() + um; } }; });
    await id(s, 'geplant-speichern').click();
    pruefe((vorbei ? 'Zeit auch auf dem Gerät vorbei: ' : '') + 'Zweiter Versuch sagt „gerade gesendet“ statt „Geplant“', !!(await bis(async () => /gerade gesendet/.test(await id(s, 'geplant-fehler').innerText().catch(() => '')), 8000)));
    // Die Leiste im Chat hinter dem Blatt nennt den Plan noch, bis die Liste neu geladen ist.
    pruefe('… und nirgends bleibt „Geplant“ stehen', !!(await bis(async () => !/Geplant: /.test(await ganz(s)), 5000))); await bild(s, `m23-14-spaet-${g}`);
    await id(s, 'blatt-zurueck').click(); await s.waitForTimeout(500); pruefe('… und nichts doppelt', (await nachrichten(VIELE)).length === 1 && !(await plaene(VIELE)).length && (await id(s, 'chat-eingabe').inputValue()) === '');
    }
  }),

  /** Gerät in New York: 01:30 gibt es am 07.11.2027 zweimal. */
  doppelt: mit(async ({ ZWEI, s }, g) => {
    await chatAuf(s, ZWEI); await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-text').fill('Doppelte Stunde');
    pruefe('Sonst keine Auswahl', !(await da(id(s, 'senden-doppelt'))));
    await id(s, 'senden-tag').click(); for (let i = 0; i < 12 && !(await id(s, 'monat').innerText()).includes('November 2027'); i++) await id(s, 'monat-weiter').click(); await id(s, 'tag-7').click();
    await uhrzeit(s, 1, 30); await id(s, 'senden-winterzeit').click();
    pruefe('Winterzeit wählbar', /01:30 Uhr \(Winterzeit\)/.test(await id(s, 'geplant-wann').innerText()), await id(s, 'geplant-wann').innerText()); await bild(s, `m23-14-doppelt-${g}`);
    await id(s, 'senden-sommerzeit').click(); pruefe('… und zurück', /\(Sommerzeit\)/.test(await id(s, 'geplant-wann').innerText())); await id(s, 'senden-winterzeit').click();
    await id(s, 'geplant-speichern').click(); await bis(async () => (await plaene(ZWEI)).length); const [z] = await plaene(ZWEI);
    pruefe('Gespeichert ist die zweite 01:30', new Date(z.faellig).toISOString() === '2027-11-07T06:30:00.000Z', z.faellig);
  }, { timezoneId: 'America/New_York' }),

  /** Gerät in New York, Umstellung am 14.03.2027 02:00 → 03:00. */
  zeit: mit(async ({ ZWEI, s }, g) => {
    await chatAuf(s, ZWEI); await id(s, 'chat-anhang').click(); await id(s, 'anhang-planen').click(); await id(s, 'geplant-text').fill('Zeitzone');
    await id(s, 'senden-tag').click(); for (let i = 0; i < 12 && !(await id(s, 'monat').innerText()).includes('März 2027'); i++) await id(s, 'monat-weiter').click(); await id(s, 'tag-14').click();
    await uhrzeit(s, 2, 30); const t = await id(s, 'geplant-wann').innerText();
    pruefe('Übersprungene Stunde: Blatt zeigt die Zeit, die gilt', /14\.03\.2027, 03:\d\d Uhr/.test(t), t); await bild(s, `m23-14-sommerzeit-${g}`);
    await uhrzeit(s, 18, 30); await id(s, 'geplant-speichern').click(); await bis(async () => (await plaene(ZWEI)).length); const [z] = await plaene(ZWEI);
    pruefe('Ortszeit des Geräts, gespeichert als Augenblick', new Date(z.faellig).toISOString() === '2027-03-14T22:30:00.000Z', z.faellig); pruefe('Leiste zeigt Ortszeit', /18:30 Uhr/.test(await id(s, 'chat-geplant').innerText()));
  }, { timezoneId: 'America/New_York' }),
};
A.laufen(GRUPPEN);
