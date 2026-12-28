#!/usr/bin/env node
/**
 * Paket OF Allein 22 im Browser, lokale Supabase, zwei Konten: gelöschte erste
 * Nachricht, Anruf an Fremde ohne Chat, Ortsseite über den geladenen Bestand
 * hinaus, Beginn des Spendenziels.
 *
 *   npm run test:expo-web-of22    (NUR=erste|anruf|ort|spende, GROESSE=handy|desktop)
 *
 * NICHT hier: alle Regeln der Datenbank (_probe199.js), Galerie (gibt es im Browser nicht).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const da = (l) => l.isVisible().catch(() => false);
const bild = async (s, n) => { await s.waitForTimeout(700); await A.bilder(n); };
const WARTE = /^Warte, bis die Anfrage angenommen wurde/;
const paar = (x) => `((user_id='${ICH}' and ${x}='${DU}') or (user_id='${DU}' and ${x}='${ICH}'))`;
const beide = `not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')`;

const mit = (f) => async (g) => {
  const o = { marke: randomUUID().slice(0, 6) };
  const weg = async () => { for (const q of [`delete from chats c where (${beide}) or (not c.is_group and c.created_by in ('${ICH}','${DU}') and (select count(*) from chat_members where chat_id=c.id) < 2) returning id`, `delete from intern.anfrage_verbraucht where von in ('${ICH}','${DU}') and an in ('${ICH}','${DU}') returning von`,
    `delete from contacts where ${paar('contact_id')} returning user_id`, `delete from posts where title like 'OF22 %' and user_id in ('${ICH}','${DU}') returning id`,
    `delete from donations where sender_id='${DU}' and empfaenger_id='${ICH}' returning id`, `update profiles set spende=null where id='${ICH}' returning id`,
    `delete from notifications where user_id='${DU}' and actor_id='${ICH}' and art='anfrage' returning id`]) await sql(q).catch((e) => console.log('  Aufräumen:', e.message)); };
  await weg(); [{ name: o.partner }] = await sql(`select name from profiles where id='${DU}'`);
  o.kontakt = () => sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend') returning user_id`);
  o.chats = () => sql(`select c.id, c.anfrage_zustand z from chats c where ${beide}`);
  o.meine = (c) => sql(`select id, text, krypto, deleted_at, anruf_art from messages where chat_id='${c}' and sender_id='${ICH}' order by created_at`);
  o.anfragen = async () => Number((await sql(`select count(*) n from notifications where user_id='${DU}' and actor_id='${ICH}' and art='anfrage'`))[0].n);
  o.pctx = await A.fenster(g); o.p = await o.pctx.newPage(); await A.anmelden(o.p, KONTO.partner);
  o.start = async () => { o.ctx = await A.fenster(g); o.s = await o.ctx.newPage(); o.s.on('console', (m) => { if (m.type() === 'error' && /fehlgeschlagen|nicht/.test(m.text())) console.log('       Konsole:', m.text().slice(0, 300)); }); await A.anmelden(o.s); return o.s; };
  // Kontaktinfo ohne Zweierchat: über die Mitgliederliste einer gemeinsamen Gruppe.
  o.GR = randomUUID(); await sql(`insert into chats(id,is_group,name,bereich,created_by) values('${o.GR}',true,'Gruppe ${o.marke}','messenger','${ICH}') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${o.GR}','${ICH}'),('${o.GR}','${DU}') returning user_id`);
  o.info = async (s) => { await o.chat(s, o.GR); await id(s, 'chat-kopf-name').click(); await id(s, 'gruppe-mitglied-' + DU).click(); await text(s, 'Audioanruf').waitFor(); await s.waitForTimeout(600); };
  o.chat = async (s, c) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + c).click(); await id(s, 'chat-eingabe').waitFor(); };
  try { await f(o, g); return o.ctx; } catch (e) { await A.bilder(`of22-fehler-${g}`); throw e; } finally { await weg(); await sql(`delete from chats where id='${o.GR}' returning id`).catch(() => {}); }
};
const schicken = async (s, t) => { await id(s, 'chat-eingabe').fill(t); await id(s, 'chat-senden').click(); };
/** Farbe des Herzens an einem Beitrag, ohne Kennung an einem anderen. */
const herz = (s, b) => s.evaluate((b) => { const alle = [...document.querySelectorAll('[data-testid^="beitrag-like-"]')], e = b ? alle.find((x) => x.dataset.testid === 'beitrag-like-' + b) : alle.find((x) => x.dataset.testid !== 'beitrag-like-' + alle[0].dataset.testid.slice(13)); return e ? getComputedStyle(e.querySelector('div,span') || e).color : ''; }, b);
/** Ein neuer Chat kennt seinen Anfragezustand erst nach dem Nachladen; bis dahin sperrt das Feld noch einmal kurz. */
const neuerChat = async (s) => { await s.getByText(/eine erste Nachricht\. Weitere sind/).filter({ visible: true }).last().waitFor(); await bis(() => id(s, 'chat-eingabe').isEditable()); };
/** Wie über die Schnittstelle: mit dem Token des angemeldeten Kontos. */
const rest = (s, methode, pfad) => s.evaluate(async ([url, m]) => {
  const k = JSON.parse(localStorage.getItem('all-media-sitzung')); const konf = await (await fetch('/api/konfiguration')).json();
  const r = await fetch(konf.supabaseUrl + '/rest/v1/' + url, { method: m, headers: { apikey: konf.supabaseAnonKey || konf.supabaseKey || konf.anonKey, Authorization: 'Bearer ' + k.access_token, Prefer: 'return=representation' } });
  return { status: r.status, text: await r.text() };
}, [pfad, methode]);

const GRUPPEN = {
  erste: mit(async (o, g) => {
    await o.kontakt(); const s = await o.start();
    await o.info(s); await text(s, 'Nachricht').click(); await neuerChat(s);
    await schicken(s, 'Die erste'); const c = (await bis(async () => (await o.chats())[0])).id; await bis(async () => (await o.meine(c)).length === 1);
    // Erst wenn auch die Schlüssel da sind: Ohne sie ist die Nachricht unlesbar und zählt absichtlich nicht.
    await bis(async () => Number((await sql(`select count(*) n from message_keys k join messages m on m.id=k.message_id where m.chat_id='${c}'`))[0].n) > 0);
    const weg = await rest(s, 'DELETE', `messages?id=eq.${(await o.meine(c))[0].id}`);
    pruefe('Über die Schnittstelle gelöscht', weg.status === 200 && !(await o.meine(c)).length, JSON.stringify(weg).slice(0, 200));
    await o.chat(s, c); await s.waitForTimeout(2500);
    pruefe('Schreibfeld bleibt zu', !(await id(s, 'chat-eingabe').isEditable())); await bild(s, `of22-erste-geloescht-${g}`);
    const raus = await rest(s, 'DELETE', `chat_members?chat_id=eq.${c}&user_id=eq.${ICH}`); pruefe('Chat über die Schnittstelle verlassen', raus.status === 200, JSON.stringify(raus).slice(0, 200));
    const vorher = await o.anfragen(); await o.info(s); await text(s, 'Nachricht').click();
    pruefe('Neu anschreiben: Grund statt neuem Chat', !!(await bis(() => da(s.getByText(WARTE).filter({ visible: true }).last()))) && !(await o.chats()).length); await bild(s, `of22-erste-neu-${g}`);
    pruefe('Keine zweite Anfrage beim Gegenüber', (await o.anfragen()) === vorher && vorher === 1, `${vorher}`);
    // Angenommener Chat: alles wie gewohnt.
    await sql(`insert into chat_members(chat_id,user_id) values('${c}','${ICH}') returning user_id`); await o.chat(o.p, c); await schicken(o.p, 'Hallo zurück');
    pruefe('Antwort nimmt an', !!(await bis(async () => (await o.chats())[0]?.z === 'angenommen')));
    await o.chat(s, c); await bis(() => id(s, 'chat-eingabe').isEditable());
    // Erst wenn der Verlauf da ist: Kommt „Hallo zurück“ nach „Eins“, rückt „Eins“ zwischen Messen und Drücken 52 Punkte tiefer, und der Druck geht daneben.
    await text(s, 'Hallo zurück').waitFor(); await schicken(s, 'Eins'); await bis(async () => (await o.meine(c)).length === 1); const [{ id: m }] = await o.meine(c);
    // Der Verlauf rückt nach dem Senden noch nach: erst drücken, wenn die Zeile steht.
    let k = null; await bis(async () => { const n = await id(s, 'nachricht-' + m).getByText('Eins').boundingBox().catch(() => null); const steht = !!n && !!k && n.y === k.y; k = n; await s.waitForTimeout(400); return steht; });
    await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up(); await text(s, 'Zurücknehmen').click();
    const ja = text(s, 'Zurücknehmen'); await s.waitForTimeout(600); if (await da(ja)) await ja.click().catch(() => {});
    pruefe('Für alle löschen geht im angenommenen Chat', !!(await bis(async () => (await o.meine(c))[0]?.deleted_at)));
    await schicken(s, 'Zwei'); await bis(async () => (await o.meine(c)).length === 2); await schicken(s, 'Drei'); pruefe('Und weiter schreiben', !!(await bis(async () => (await o.meine(c)).length === 3))); await bild(s, `of22-erste-angenommen-${g}`);
  }),

  anruf: mit(async (o, g) => {
    await o.kontakt(); const s = await o.start();
    for (const art of ['Audioanruf', 'Videoanruf']) {
      await o.info(s); await text(s, art).click();
      pruefe(`${art} ohne Chat: Grund statt Anruf`, !!(await bis(() => da(text(s, 'Schreib zuerst eine Nachricht')))) && !!(await bis(async () => !(await da(s.getByLabel('Anrufstatus')))))); if (art === 'Audioanruf') await bild(s, `of22-anruf-${g}`);
      pruefe(`${art}: kein Chat, keine Mitteilung`, !(await o.chats()).length && (await o.anfragen()) === 0);
    }
    await o.info(s); await text(s, 'Nachricht').click(); await neuerChat(s); await schicken(s, 'Erst schreiben');
    const c = await bis(async () => (await o.chats())[0]); pruefe('Danach geht die erste Nachricht', !!(await bis(async () => (await o.meine(c.id)).length === 1)));
    await sql(`delete from chats where id='${c.id}' returning id`); await sql(`insert into contacts(user_id,contact_id,status) values('${DU}','${ICH}','friend') returning user_id`);
    await o.info(s); await text(s, 'Audioanruf').click(); const neu = await bis(async () => (await o.chats())[0]);
    pruefe('Gegenseitiger Kontakt ohne Chat: Anruf startet und steht im Chat', neu?.z === 'offen' && !!(await bis(async () => (await o.meine(neu.id))[0]?.anruf_art === 'audio'))); await bild(s, `of22-anruf-geht-${g}`);
  }),

  ort: mit(async (o, g) => {
    const frei = `Prüfort "${o.marke}", (Süd)`, [bekannt] = await sql(`select name, ort from places where name<>ort order by name limit 1`), I = { frei: randomUUID(), alt: randomUUID(), reel: randomUUID(), clip: randomUUID(), name: randomUUID(), ort: randomUUID() };
    const q = (t) => `'${t.replace(/'/g, "''")}'`;
    // 320 neuere Beiträge schieben alles andere aus dem Bestand (300).
    await sql(`insert into posts(user_id,kind,title,description,created_at) select '${DU}','post','OF22 Füller','Füller ${o.marke}', now() - (n || ' seconds')::interval from generate_series(1,320) n returning id`);
    await sql(`insert into posts(id,user_id,kind,title,description,location,created_at,views) values ('${I.frei}','${DU}','post','OF22 Start','Einstieg ${o.marke}',${q(frei)},now(),0),('${I.alt}','${DU}','post','OF22 alt','Alt ${o.marke}',${q(frei)},'2020-01-01',0),
      ('${I.reel}','${DU}','reel','OF22 reel','Altes Reel ${o.marke}',${q(frei)},'2020-01-02',0),('${I.clip}','${DU}','clip','OF22 Clip ${o.marke}','c',${q(frei)},'2020-01-03',0),
      ('${I.name}','${DU}','post','OF22 n','Name ${o.marke}',${q(bekannt.name)},now(),0),('${I.ort}','${DU}','clip','OF22 Ortsfeld ${o.marke}','c',${q(bekannt.ort)},'2020-01-04',99999999) returning id`);
    await sql(`insert into post_likes(post_id,user_id) values('${I.frei}','${ICH}') returning post_id`);
    const s = await o.start(); const auf = async (b, ort) => { await s.goto(`${BASIS}/?beitrag=${b}`); await id(s, 'beitrag-' + b).waitFor({ timeout: 60000 }); await id(s, 'beitrag-' + b).getByText(ort, { exact: false }).last().click(); await s.getByText('Alle Fotos').filter({ visible: true }).first().waitFor({ timeout: 30000 }); };
    await s.goto(`${BASIS}/?beitrag=${I.frei}`); await id(s, 'beitrag-' + I.frei).waitFor({ timeout: 60000 });
    // Über 250 Beiträge: Die Abfrage nach eigenen Likes wurde zu lang (414) und fiel still aus.
    pruefe('Voller Feed: eigenes „Gefällt mir“ ist zu sehen', !!(await bis(async () => /^rgb\((2\d\d), (\d+), (\d+)\)$/.test(await herz(s, I.frei)) && (await herz(s, I.frei)) !== (await herz(s, null)))), await herz(s, I.frei));
    await auf(I.frei, frei);
    pruefe('Link auf einen Beitrag irgendwo im vollen Feed öffnet genau ihn', true);
    pruefe('Freier Ort: altes Reel und alter Clip stehen da', !!(await bis(async () => (await da(text(s, `OF22 Clip ${o.marke}`))) && (await da(text(s, `Altes Reel ${o.marke}`)))))); await bild(s, `of22-ort-${g}`);
    await text(s, `OF22 Clip ${o.marke}`).click(); pruefe('Alter Clip öffnet im Player', !!(await bis(async () => (await s.getByText(`OF22 Clip ${o.marke}`).filter({ visible: true }).count()) > 0 && !(await da(text(s, 'Alle Fotos')))))); await bild(s, `of22-ort-clip-${g}`);
    await auf(I.frei, frei); await bis(() => da(text(s, `Altes Reel ${o.marke}`))); await text(s, `Altes Reel ${o.marke}`).click(); pruefe('Altes Reel öffnet', !!(await bis(async () => (await da(text(s, `Altes Reel ${o.marke}`, false))) && !(await da(text(s, 'Alle Fotos')))))); await bild(s, `of22-ort-reel-${g}`);
    await auf(I.frei, frei); await bis(() => da(text(s, `Altes Reel ${o.marke}`))); await s.getByText(/^Beiträge →$/).filter({ visible: true }).last().click();
    const titel = s.getByText(/· Beiträge$/).filter({ visible: true }).last(); pruefe('Aufgeklappt: eigene Liste', !!(await bis(() => da(titel)))); await bild(s, `of22-ort-liste-${g}`);
    await auf(I.frei, frei); await bis(() => da(text(s, `Altes Reel ${o.marke}`))); await text(s, 'Alle Fotos', false).click(); pruefe('„Alle Fotos“ zählt beide', !!(await bis(() => da(s.getByText(/· 2 Fotos$/).filter({ visible: true }).last()))));
    await auf(I.name, bekannt.name); pruefe('Bekannter Ort: auch Beiträge mit der Angabe aus dem Ortsfeld', !!(await bis(() => da(text(s, `OF22 Ortsfeld ${o.marke}`)))));
    // Fehler: sagt es und lädt auf Tippen nach.
    let kaputt = true; await o.ctx.route(/\/rest\/v1\/posts\?.*location=/, (r) => (kaputt ? r.abort() : r.continue()));
    await auf(I.frei, frei); pruefe('Fehler: Hinweis statt „Noch nichts hier“', !!(await bis(() => da(text(s, 'Nicht alles geladen')))) && !(await da(text(s, 'Noch nichts hier')))); await bild(s, `of22-ort-fehler-${g}`);
    kaputt = false; await text(s, 'Nicht alles geladen').click(); pruefe('Antippen lädt nach', !!(await bis(() => da(text(s, `Altes Reel ${o.marke}`)))) && !(await da(text(s, 'Nicht alles geladen'))));
    // Mehr als eine Seite (100): „Alle Fotos“ holt den Rest auf Tippen, keiner doppelt.
    await sql(`insert into posts(user_id,kind,title,description,location,created_at) select '${DU}','post','OF22 Seite','Seite ${o.marke}',${q(frei)}, now() - interval '1 day' from generate_series(1,110) n returning id`);
    await auf(I.frei, frei); await bis(() => da(text(s, `Altes Reel ${o.marke}`))); await text(s, 'Alle Fotos', false).click();
    pruefe('Volle Seite: Zahl mit Plus', !!(await bis(() => da(s.getByText(/· 100\+ Fotos$/).filter({ visible: true }).last()))));
    await id(s, 'ort-mehr-post').scrollIntoViewIfNeeded(); await bild(s, `of22-ort-mehr-${g}`); await id(s, 'ort-mehr-post').click();
    pruefe('Ältere laden: alle 112, Knopf weg', !!(await bis(async () => (await da(s.getByText(/· 112 Fotos$/).filter({ visible: true }).last())) && !(await id(s, 'ort-mehr-post').count()))));
    await s.goto(`${BASIS}/?bereich=videos&ansicht=home`); await A.angemeldet(s); await s.waitForTimeout(1500); pruefe('Der Feed bekommt die alten Beiträge nicht', !(await da(text(s, `Alt ${o.marke}`, false))));
  }),

  spende: mit(async (o, g) => {
    await sql(`insert into donations(sender_id,empfaenger_id,betrag_cent,created_at) values('${DU}','${ICH}',500, now() - interval '2 days') returning id`);
    const s = await o.start(); await s.clock?.setFixedTime?.(new Date('2020-01-01T12:00:00Z')).catch(() => {}); // Uhr des Geräts steht falsch: zählt nicht mehr.
    await s.goto(`${BASIS}/?bereich=videos&ansicht=profile`); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-spende').click(); await id(s, 'formular-titel').fill('Bäume ' + o.marke); await id(s, 'formular-ziel').fill('100'); await id(s, 'formular-absenden').click();
    const ziel = await bis(async () => { const [z] = await sql(`select spende from profiles where id='${ICH}'`); return z.spende && JSON.parse(z.spende); });
    pruefe('Beginn kommt von der Datenbank, nicht von der Geräteuhr', ziel && Math.abs(Date.now() - Date.parse(ziel.seit)) < 120000, JSON.stringify(ziel));
    await sql(`insert into donations(sender_id,empfaenger_id,betrag_cent,created_at) values('${DU}','${ICH}',700, now() + interval '1 second') returning id`);
    const t = await o.ctx.newPage(); await t.goto(`${BASIS}/?bereich=videos&ansicht=profile`); await id(t, 'spende-karte').waitFor();
    pruefe('Karte zählt nur die neue Spende', !!(await bis(async () => /7(,00)? ?€/.test(await id(t, 'spende-karte').innerText()))), await id(t, 'spende-karte').innerText()); await bild(t, `of22-spende-${g}`);
  }),
};
A.laufen(GRUPPEN);
