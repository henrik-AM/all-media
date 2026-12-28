#!/usr/bin/env node
/**
 * Paket OF Allein 20 im Browser, lokale Supabase, zwei Konten: Foto und Anruf vor
 * der Annahme, erste Nachricht von zwei Geräten, Ereignis mit veraltetem Stand,
 * @-Markierung bei Blockierung nur in einem Bereich.
 *
 *   npm run test:expo-web-of20    (NUR=weiterleiten|nochmal|anruf|zwei|ereignis|markierung, GROESSE=handy|desktop)
 *
 * NICHT hier: alle Regeln der Datenbank (_probe197.js), echtes Gleichzeitig (erste-nachricht-gleichzeitig.cjs).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf: bis } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id;
const da = (l) => l.isVisible().catch(() => false);
const ruhe = (s, ms = 1500) => s.waitForTimeout(ms);
const bild = async (s, n) => { await s.waitForTimeout(500); await A.bilder(n); };
const NURTEXT = 'Vor der Annahme geht nur eine Textnachricht';

async function aufbau(g) {
  const o = { ZW: randomUUID(), GR: randomUUID(), GC: randomUUID(), COMM: randomUUID(), KANAL: randomUUID() };
  o.gr = 'Gruppe ' + o.GR.slice(0, 5); o.gc = 'Comgruppe ' + o.GC.slice(0, 5); o.comm = 'Comm ' + o.COMM.slice(0, 5);
  [{ name: o.partner, handle: o.handle }] = await sql(`select name, handle from profiles where id='${DU}'`);
  const paar = (x) => `(user_id='${ICH}' and ${x}='${DU}') or (user_id='${DU}' and ${x}='${ICH}')`;
  o.weg = async () => {
    for (const q of [`delete from blocks where ${paar('blocked_user_id')} returning user_id`,
      `delete from chats c where (not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')) or c.id in ('${o.GR}','${o.GC}') returning id`,
      `delete from communities where id='${o.COMM}' returning id`, `delete from contacts where ${paar('contact_id')} returning user_id`,
      `delete from notifications where user_id='${DU}' and actor_id='${ICH}' and art='mention' returning id`]) await sql(q).catch((e) => console.log('  Aufräumen:', e.message));
  };
  await o.weg();
  await sql(`insert into chats(id,is_group,name,bereich,created_by) values('${o.ZW}',false,null,'messenger','${ICH}'),('${o.GR}',true,'${o.gr}','messenger','${ICH}'),('${o.GC}',true,'${o.gc}','community','${ICH}') returning id`);
  await sql(`insert into chat_members(chat_id,user_id) select c, u from unnest(array['${o.ZW}','${o.GR}','${o.GC}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u returning user_id`);
  await sql(`insert into communities(id,name,created_by) values('${o.COMM}','${o.comm}','${ICH}') returning id`);
  await sql(`insert into community_members(community_id,user_id) values('${o.COMM}','${ICH}'),('${o.COMM}','${DU}') on conflict do nothing returning user_id`);
  await sql(`insert into community_channels(id,community_id,name,slug) values('${o.KANAL}','${o.COMM}','ort','ort') returning id`);
  o.wartet = () => sql(`update chats set anfrage_zustand='wartet', anfrage_von='${ICH}' where id='${o.ZW}' returning id`);
  o.meine = () => sql(`select id, media_type, anruf_art, krypto from messages where chat_id='${o.ZW}' and sender_id='${ICH}' order by created_at`);
  // Erst das Gegenüber: Sein Schlüssel muss da sein, bevor geschrieben wird.
  o.pctx = await A.fenster(g); o.p = await o.pctx.newPage(); await A.anmelden(o.p, KONTO.partner);
  o.ctx = await A.fenster(g); o.s = await o.ctx.newPage(); await A.anmelden(o.s);
  o.chat = async (s, c, bereich = 'messenger') => { await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + c).click(); await id(s, 'chat-eingabe').waitFor(); };
  o.kanal = async (s) => { await s.goto(`${BASIS}/?bereich=communities&ansicht=home`); await A.angemeldet(s); await id(s, 'community-' + o.COMM).click(); await id(s, 'unterthema-' + o.KANAL).click(); await id(s, 'chat-eingabe').waitFor(); };
  return o;
}
const mit = (f) => async (g) => { const o = await aufbau(g); try { await f(o, g); return o.ctx; } catch (e) { await A.bilder(`of20-fehler-${g}`); throw e; } finally { await o.weg(); } };
const schicken = async (s, t) => { await id(s, 'chat-eingabe').fill(t); await id(s, 'chat-senden').click(); };

const GRUPPEN = {
  weiterleiten: mit(async (o, g) => {
    const { s } = o;
    await o.chat(s, o.GR);
    const b64 = await s.evaluate(() => { const c = document.createElement('canvas'); c.width = 600; c.height = 400; const x = c.getContext('2d'); x.fillStyle = '#f00'; x.fillRect(0, 0, 600, 400); return c.toDataURL('image/jpeg').split(',')[1]; });
    await id(s, 'chat-anhang').click(); const [w] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'anhang-galerie').click()]);
    await w.setFiles({ name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
    const foto = await bis(async () => (await sql(`select id from messages where chat_id='${o.GR}' and media_url is not null`))[0], 20000);
    await sql(`insert into messages(chat_id,sender_id,text) values('${o.GR}','${ICH}','Nur Text 20') returning id`);
    const [{ id: satz }] = await sql(`select id from messages where chat_id='${o.GR}' and text='Nur Text 20'`);
    const blatt = async (mid) => {
      const z = id(s, 'nachricht-' + mid); await z.waitFor(); const k = await (mid === foto.id ? z.locator('img').last() : z.getByText('Nur Text 20')).boundingBox();
      await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up();
      await text(s, 'Weiterleiten').click(); await id(s, 'weiterleiten-' + o.ZW).waitFor();
    };
    const los = () => s.getByText(/^An \d+ Chats? weiterleiten$/).filter({ visible: true }).last().click();
    const dateien = async () => Number((await sql(`select count(*) n from storage.objects`))[0].n);

    // Die Liste kennt die Anfrage noch nicht: Die Aktion selbst muss aufhalten.
    await o.chat(s, o.GR); await o.wartet(); await blatt(foto.id); const vorher = await dateien();
    await id(s, 'weiterleiten-' + o.ZW).click(); await los();
    pruefe('Alte Liste: Foto in die wartende Anfrage wird abgelehnt, mit Grund', !!(await bis(() => da(text(s, NURTEXT))))); await bild(s, `of20-weiterleiten-abgelehnt-${g}`); await ruhe(s);
    pruefe('Nichts gesendet, nichts hochgeladen', !(await o.meine()).length && (await dateien()) === vorher, `${(await o.meine()).length} ${await dateien()}/${vorher}`);

    await o.chat(s, o.GR); await blatt(foto.id); const ziel = id(s, 'weiterleiten-' + o.ZW);
    pruefe('Neue Liste: Ziel ist beim Foto gesperrt und sagt warum', (await ziel.innerText()).includes(NURTEXT) && (await ziel.getAttribute('aria-disabled')) === 'true', await ziel.innerText()); await bild(s, `of20-weiterleiten-blatt-${g}`);
    await ziel.click({ force: true }); pruefe('Antippen wählt es nicht', await da(text(s, 'Wähle mindestens einen Chat')));
    await o.chat(s, o.GR); await blatt(satz); await id(s, 'weiterleiten-' + o.ZW).click(); await los();
    pruefe('Text weiterleiten geht als die eine Nachricht', !!(await bis(async () => (await o.meine()).length === 1)));
    await o.chat(s, o.GR); await blatt(satz); await id(s, 'weiterleiten-' + o.ZW).click(); await los();
    pruefe('Der zweite Text nicht, mit Grund', !!(await bis(() => da(text(s, 'Warte, bis die Anfrage angenommen wurde')))) && (await o.meine()).length === 1);
    await sql(`update chats set anfrage_zustand='angenommen' where id='${o.ZW}' returning id`);
    await o.chat(s, o.GR); await blatt(foto.id); await id(s, 'weiterleiten-' + o.ZW).click(); await los();
    pruefe('Nach der Annahme geht das Foto', !!(await bis(async () => (await o.meine()).some((m) => m.media_type === 'image'), 20000)));
  }),

  /** Ein Ziel fällt aus, dann noch einmal an beide: Nirgends steht die Nachricht doppelt. */
  nochmal: mit(async (o, g) => {
    const { s, ctx } = o; const wort = 'Weiter ' + randomUUID().slice(0, 6);
    // Der offene Chat steht nicht in der Liste der Ziele: Ausgang ist deshalb eine eigene Gruppe.
    const QUELLE = randomUUID(); await sql(`insert into chats(id,is_group,name,bereich,created_by) values('${QUELLE}',true,'Quelle 20','messenger','${ICH}') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${QUELLE}','${ICH}'),('${QUELLE}','${DU}') returning user_id`);
    try {
    const [{ id: mid }] = await sql(`insert into messages(chat_id,sender_id,text) values('${QUELLE}','${ICH}','${wort}') returning id`);
    // Der Chat bleibt offen: Der erste Versuch steht nur im Arbeitsspeicher, ein neues Laden wäre ein neues Weiterleiten.
    await o.chat(s, QUELLE);
    const an = async (ziele, doppelt) => {
      const z = id(s, 'nachricht-' + mid); await z.waitFor(); const k = await z.getByText(wort).boundingBox();
      await s.mouse.move(k.x + k.width / 2, k.y + k.height / 2); await s.mouse.down(); await s.waitForTimeout(900); await s.mouse.up(); await text(s, 'Weiterleiten').click();
      for (const c of ziele) await id(s, 'weiterleiten-' + c).click(); const knopf = s.getByText(/^An \d+ Chats? weiterleiten$/).filter({ visible: true }).last(); await (doppelt ? knopf.dblclick() : knopf.click()); await ruhe(s, 3500);
    };
    const zahl = async () => Object.fromEntries(await Promise.all([o.ZW, o.GR].map(async (c) => [c === o.ZW ? 'zweier' : 'gruppe', Number((await sql(`select count(*) n from messages where chat_id='${c}' and forwarded_from='${ICH}'`))[0].n)])));
    // Der Zweierchat geht über nachricht_mit_kuverts: gespeichert, aber die Antwort geht verloren.
    let verloren = 0; await ctx.route('**/rpc/nachricht_mit_kuverts', async (r) => { if (r.request().method() !== 'POST') return r.continue(); verloren++; await r.fetch(); return r.abort(); }, { times: 1 });
    await an([o.ZW, o.GR]); const eins = await zahl();
    pruefe('Antwort für ein Ziel verloren: Das andere hat sie, das Blatt nennt den Ausfall', verloren === 1 && eins.gruppe === 1 && !(await da(text(s, 'An 2 Chats weitergeleitet'))), JSON.stringify(eins)); await bild(s, `of20-nochmal-${g}`);
    await an([o.ZW, o.GR]); const zwei = await zahl(); pruefe('Noch einmal an beide: jede genau einmal', zwei.zweier === 1 && zwei.gruppe === 1, JSON.stringify(zwei));
    await an([o.GR], true); const drei = await zahl(); pruefe('Danach gewollt noch einmal, doppelt getippt: genau eine mehr', drei.gruppe === 2, JSON.stringify(drei));
    await ctx.route('**/rest/v1/messages*', (r) => (r.request().method() === 'POST' ? r.abort() : r.continue())); await an([o.GR]);
    pruefe('Kein Ziel erreicht: kein „An 0 Chats“, sondern der Grund', !/An 0 Chats/.test(await s.evaluate(() => document.body.innerText)) && !(await da(text(s, 'An 1 Chat weitergeleitet'))) && (await zahl()).gruppe === 2); await bild(s, `of20-keins-${g}`); await ctx.unroute('**/rest/v1/messages*');
    } finally { await sql(`delete from chats where id='${QUELLE}' returning id`); }
  }),

  anruf: mit(async (o, g) => {
    const { s, p } = o; await o.wartet(); await o.chat(s, o.ZW);
    const info = async () => { await text(s, o.partner).click(); await text(s, 'Audioanruf').waitFor(); };
    for (const art of ['Audioanruf', 'Videoanruf']) {
      await info(); await text(s, art).click();
      pruefe(`${art} aus der Kontaktinfo: Grund statt Anruf`, !!(await bis(() => da(text(s, 'Schreib zuerst eine Nachricht')))) && !!(await bis(async () => !(await da(s.getByLabel('Anrufstatus'))))));
      if (art === 'Audioanruf') await bild(s, `of20-anruf-${g}`);
      pruefe(`${art}: keine Zeile im Chat`, !(await o.meine()).length); await o.chat(s, o.ZW);
    }
    pruefe('Kein zweiter Chat entstanden', Number((await sql(`select count(*) n from chats c where not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}')`))[0].n) === 1);
    pruefe('Schreibfeld ist noch frei', !!(await bis(() => id(s, 'chat-eingabe').isEditable()))); await schicken(s, 'Meine eine Nachricht');
    pruefe('Die eine Nachricht geht noch', !!(await bis(async () => (await o.meine()).length === 1)));
    await info(); await text(s, 'Audioanruf').click(); pruefe('Danach: warten', !!(await bis(() => da(text(s, 'Warte, bis die Anfrage angenommen wurde')))) && (await o.meine()).length === 1);
    await o.chat(p, o.ZW); await schicken(p, 'Hallo zurück'); await bis(async () => (await sql(`select anfrage_zustand z from chats where id='${o.ZW}'`))[0].z === 'angenommen');
    await o.chat(s, o.ZW); await info(); await text(s, 'Audioanruf').click();
    pruefe('Nach der Annahme: Anruf startet und steht im Chat', !!(await bis(async () => (await o.meine()).some((m) => m.anruf_art === 'audio'))) && !!(await bis(async () => /gestartet/.test(await s.getByLabel('Anrufstatus').innerText().catch(() => ''))))); await bild(s, `of20-anruf-geht-${g}`);
    // Ein jüngerer, noch wartender Community-Chat mit derselben Person darf den Anruf weder anziehen noch sperren.
    const vorher = (await o.meine()).length, CO = randomUUID();
    await sql(`insert into chats(id,is_group,bereich,created_by) values('${CO}',false,'community','${ICH}') returning id`); await sql(`insert into chat_members(chat_id,user_id) values('${CO}','${ICH}'),('${CO}','${DU}') returning user_id`);
    await sql(`update chats set anfrage_zustand='wartet', anfrage_von='${ICH}', updated_at=now() + interval '1 minute' where id='${CO}' returning id`); await o.chat(s, o.ZW); await info(); await text(s, 'Audioanruf').click();
    pruefe('Zweiter Chat unter Communitys: Anruf bleibt im Messenger-Chat', !!(await bis(async () => (await o.meine()).length === vorher + 1)) && Number((await sql(`select count(*) n from messages where chat_id='${CO}'`))[0].n) === 0);
    // Blockiert: vorher stand dort „sieht den Anruf im Chat“, obwohl nichts ankam.
    await o.chat(s, o.ZW); await info(); await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','messenger') returning user_id`); await text(s, 'Audioanruf').click();
    pruefe('Blockiert: kein vorgetäuschter Anruf', !!(await bis(() => da(text(s, 'In diesem Chat kannst du gerade nicht anrufen')))) && !!(await bis(async () => !(await da(s.getByLabel('Anrufstatus'))))));
  }),

  /** Zwei Geräte: Beide Felder sind frei, das zweite sendet, bevor es vom ersten weiß. */
  zwei: mit(async (o, g) => {
    const { s } = o; await o.wartet();
    const c2 = await A.fenster(g); await c2.routeWebSocket(/realtime/, () => {}); // das zweite Gerät erfährt nichts live
    const t = await c2.newPage(); await A.anmelden(t);
    await o.chat(s, o.ZW); await o.chat(t, o.ZW); await bis(() => id(s, 'chat-eingabe').isEditable()); await bis(() => id(t, 'chat-eingabe').isEditable());
    await id(s, 'chat-eingabe').fill('Vom ersten Gerät'); await id(t, 'chat-eingabe').fill('Vom zweiten Gerät');
    await Promise.all([id(s, 'chat-senden').click(), id(t, 'chat-senden').click()]);
    await bis(async () => (await o.meine()).length > 0); await ruhe(s, 3000);
    pruefe('Zwei Geräte zugleich: genau eine Nachricht', (await o.meine()).length === 1, String((await o.meine()).length));
    const gesperrt = async (x) => !(await id(x, 'chat-eingabe').isEditable());
    pruefe('Danach sind beide Felder gesperrt', !!(await bis(async () => (await gesperrt(s)) && (await gesperrt(t)), 15000))); await bild(t, `of20-zwei-${g}`);
    // Nacheinander, mit veralteter Anzeige auf dem zweiten Gerät.
    await sql(`delete from messages where chat_id='${o.ZW}' returning id`); await sql(`delete from intern.anfrage_verbraucht where chat_id='${o.ZW}' returning von`); /* Schema 199: Löschen allein gibt nichts frei */ await o.chat(s, o.ZW); await o.chat(t, o.ZW); await bis(() => id(t, 'chat-eingabe').isEditable()); await id(t, 'chat-eingabe').fill('Zu spät');
    await sql(`insert into messages(chat_id,sender_id,text,hinweis) values('${o.ZW}','${ICH}','','story_like') returning id`); await id(t, 'chat-senden').click();
    pruefe('Zweites Gerät liest, worauf es wartet, der Entwurf bleibt', !!(await bis(() => da(t.getByText(/^Warte, bis die Anfrage angenommen wurde/).last()))) && (await id(t, 'chat-eingabe').inputValue()) === 'Zu spät'); await bild(t, `of20-zu-spaet-${g}`);
    pruefe('Nichts dazugekommen', (await o.meine()).length === 1);
  }),

  ereignis: mit(async (o, g) => {
    const { s, p, ctx } = o; await sql(`insert into community_channel_messages(channel_id,sender_id,text) values('${o.KANAL}','${ICH}','x') returning id`);
    await o.kanal(s); await id(s, 'chat-anhang').click(); await id(s, 'anhang-ereignis').click(); await id(s, 'ereignis-name').fill('Treffen'); await id(s, 'karte-senden').click();
    const stand = async () => (await sql(`select text, edited_at from community_channel_messages where channel_id='${o.KANAL}' and text like '📅%'`))[0];
    await bis(stand); const karte = (x, n) => x.getByTestId('karte-ereignis').filter({ visible: true }).filter({ hasText: n }).last();
    const zu = (x) => bis(async () => !(await da(id(x, 'karte-senden'))));
    await o.kanal(s); const t = await ctx.newPage(); await o.kanal(t);
    await karte(t, 'Treffen').getByTestId('ereignis-aendern').click(); await id(t, 'ereignis-ort').fill('Alter Ort');
    await karte(s, 'Treffen').getByTestId('ereignis-aendern').click(); await id(s, 'ereignis-ort').fill('Neuer Ort'); await id(s, 'karte-senden').click(); await zu(s);
    pruefe('Erstes Gerät ändert', !!(await bis(async () => (await stand()).text.includes('Neuer Ort'))));
    await id(t, 'karte-senden').click();
    pruefe('Veraltetes Gerät überschreibt nichts und sagt es', !!(await bis(() => da(text(t, 'Das Ereignis wurde inzwischen geändert. Bitte öffne es noch einmal.')))) && (await stand()).text.includes('Neuer Ort')); await bild(t, `of20-ereignis-${g}`);
    await karte(s, 'Treffen').getByTestId('ereignis-aendern').click(); await id(s, 'ereignis-ort').fill('Dritter Ort'); await id(s, 'karte-senden').click(); await zu(s);
    pruefe('Zweimal hintereinander ändern geht auf demselben Gerät', !!(await bis(async () => (await stand()).text.includes('Dritter Ort'))));
    await o.kanal(t); await karte(t, 'Treffen').getByTestId('ereignis-absagen').click(); await text(t, 'Ereignis absagen').click();
    pruefe('Nach neuem Öffnen: Absage geht', !!(await bis(async () => (await stand()).text.startsWith('📅 Abgesagt'))));
    await o.kanal(p); pruefe('Mitglied sieht die Absage', !!(await bis(() => da(karte(p, 'Treffen').getByText('Abgesagt')))));
  }),

  markierung: mit(async (o, g) => {
    const { s } = o; await sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') returning user_id`);
    const ORTE = [['Messenger-Gruppe', 'messenger', () => o.chat(s, o.GR), `messages where chat_id='${o.GR}'`, 0], ['Community-Chat', 'communitys', () => o.chat(s, o.GC, 'communities'), `messages where chat_id='${o.GC}'`, 1], ['Unterthema', 'communitys', () => o.kanal(s), `community_channel_messages where channel_id='${o.KANAL}'`, 1]];
    const messen = async (auf, tabelle) => {
      await sql(`delete from notifications where user_id='${DU}' and actor_id='${ICH}' and art='mention' returning id`); await auf(); const t = 'zq' + randomUUID().slice(0, 6);
      await id(s, 'chat-eingabe').pressSequentially(o.handle.slice(0, -1), { delay: 40 }); await ruhe(s, 2000);
      const vorgeschlagen = await da(s.getByLabel(`${o.partner} markieren`, { exact: true }).filter({ visible: true }).last());
      await id(s, 'chat-eingabe').fill(`${o.handle} ${t}`); await id(s, 'chat-senden').click();
      const m = await bis(async () => (await sql(`select id from ${tabelle} and text like '%${t}'`))[0]);
      const [{ n }] = await sql(`select count(*) n from markierungen where quelle_id='${m?.id}' and markiert_id='${DU}'`), [{ n: glocke }] = await sql(`select count(*) n from notifications where user_id='${DU}' and actor_id='${ICH}' and art='mention'`);
      return { gesendet: !!m, vorgeschlagen, markiert: Number(n), glocke: Number(glocke) };
    };
    for (const [ort, bereich, auf, tabelle, glocke] of ORTE) {
      const frei = await messen(auf, tabelle); pruefe(`${ort}: ohne Blockierung markiert`, frei.gesendet && frei.vorgeschlagen && frei.markiert === 1 && frei.glocke === glocke, JSON.stringify(frei));
      await sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','${bereich}') returning user_id`);
      const zu = await messen(auf, tabelle); pruefe(`${ort}: nur in ${bereich} blockiert, Nachricht geht, keine Markierung, keine Mitteilung, kein Vorschlag`, zu.gesendet && !zu.vorgeschlagen && !zu.markiert && !zu.glocke, JSON.stringify(zu)); await bild(s, `of20-markierung-${bereich}-${ort.slice(0, 5)}-${g}`);
      await sql(`delete from blocks where user_id='${DU}' and blocked_user_id='${ICH}' returning user_id`);
    }
    // Vorschlag steht da, dann blockiert das Gegenüber und die nächste Anfrage scheitert: Der alte Vorschlag bleibt nicht stehen.
    const vorschlag = () => da(s.getByLabel(`${o.partner} markieren`, { exact: true }).filter({ visible: true }).last());
    for (const [was, tun] of [['Anfrage scheitert', (r) => r.abort()], ['Anfrage bleibt ohne Antwort', () => new Promise(() => {})]]) {
      await o.chat(s, o.GR); await id(s, 'chat-eingabe').pressSequentially(o.handle.slice(0, -2), { delay: 40 }); const vorher = !!(await bis(vorschlag, 5000));
      await o.ctx.route(/rest\/v1\/rpc\/[a-z_]*markier/, (r) => (r.request().method() === 'POST' ? tun(r) : r.continue())); await id(s, 'chat-eingabe').pressSequentially(o.handle.slice(-2, -1)); await ruhe(s, 4500);
      pruefe(`${was}: Vorschlag verschwindet`, vorher && !(await vorschlag()), String(vorher)); await o.ctx.unroute(/rest\/v1\/rpc\/[a-z_]*markier/); await id(s, 'chat-eingabe').fill('');
    }
  }),
};
A.laufen(GRUPPEN);
