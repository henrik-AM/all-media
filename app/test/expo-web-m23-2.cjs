#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 2 (Storys) im Browser, lokale Supabase, zwei Konten.
 * Das Zweitkonto stellt Storys ein, das Prüfkonto sieht sie an. Räumt eigene Zeilen weg.
 *
 *   npm run test:expo-web-m23-2   (NUR=ablauf|antwort|like|mitteilung|stumm|melden|sichern|gegen, GROESSE=handy|desktop)
 *
 * NICHT hier: Bildschirmtastatur (Simulator, Emulator), Galerie (nur App), Beispielstorys und
 * Regeln in der Datenbank (_probe188.js).
 */
const { randomUUID } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, SUPABASE, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, DU = KONTO.partner.id, DIENST = process.env.SUPABASE_SERVICE_ROLE_KEY;
const da = (l) => l.isVisible().catch(() => false);
const bis = (f, ms) => warteAuf(f, ms);
const messenger = async (s) => { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); };
const videos = async (s) => { await s.goto(`${BASIS}/?bereich=videos`); await A.angemeldet(s); };
const kachel = (s, sid) => id(s, 'story-' + sid);
const auf = async (s, sid) => { await kachel(s, sid).click(); await id(s, 'story-betrachter').waitFor(); };
const zu = async (s) => { await id(s, 'story-schliessen').click(); await bis(async () => !(await da(id(s, 'story-betrachter')))); };
const menue = async (s) => { await s.getByLabel('Mehr', { exact: true }).filter({ visible: true }).last().click(); await text(s, 'Story melden').waitFor(); };
const bild = async (n) => A.bilder(n);
const zahl = async (q) => Number((await sql(q))[0].n);
const hinweise = (sid) => zahl(`select count(*)::int n from messages where reply_to_story='${sid}' and hinweis='story_like'`);
const glocke = (sid) => zahl(`select count(*)::int n from notifications where user_id='${DU}' and art='like' and target_id='${sid}'`);
const mag = (sid) => zahl(`select count(*)::int n from story_likes where story_id='${sid}' and user_id='${ICH}'`);

async function aufbau(g) {
  const o = { storys: [] };
  o.partner = (await sql(`select name from profiles where id='${DU}'`))[0].name;
  o.weg = async () => {
    for (const q of [`delete from stories where user_id in ('${ICH}','${DU}') and caption like 'Kasten 2%' returning id`,
      `delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}') returning id`,
      `delete from mutes where user_id in ('${ICH}','${DU}') and muted_user_id in ('${ICH}','${DU}') returning user_id`,
      `delete from reports where reported_by='${ICH}' and begruendung like 'Kasten 2%' returning id`,
      `delete from notifications where user_id in ('${ICH}','${DU}') and actor_id in ('${ICH}','${DU}') returning id`]) await sql(q).catch((e) => console.log('       Aufräumen:', e.message.slice(0, 160)));
  };
  await o.weg();
  // Ältere Teststorys (Highlights, zehn Jahre) stünden sonst vor den eigenen in der Kachel.
  o.andere = await sql(`select id, expires_at from stories where user_id in ('${ICH}','${DU}') and expires_at > now()`);
  if (o.andere.length) await sql(`update stories set expires_at = now() - interval '1 second' where id in (${o.andere.map((x) => `'${x.id}'`)}) returning id`);
  o.vorher = await sql(`select user_id, contact_id, status from contacts where (user_id='${ICH}' and contact_id='${DU}') or (user_id='${DU}' and contact_id='${ICH}')`);
  o.kontakt = (an) => an
    ? sql(`insert into contacts(user_id,contact_id,status) values('${ICH}','${DU}','friend'),('${DU}','${ICH}','friend') on conflict (user_id,contact_id) do update set status='friend' returning user_id`)
    : sql(`delete from contacts where (user_id='${ICH}' and contact_id='${DU}') or (user_id='${DU}' and contact_id='${ICH}') returning user_id`);
  await o.kontakt(true);
  await sql(`insert into follows(follower_id,followee_id,angenommen) values('${ICH}','${DU}',true) on conflict (follower_id,followee_id) do update set angenommen=true returning follower_id`);
  o.story = async (titel, { sekunden = 86000, vor = 60, inVideos = true, inMessenger = true, wer = DU } = {}) => {
    const sid = randomUUID(), pfad = `stories/${wer}-k2-${sid}.png`;
    const r = await fetch(`${SUPABASE}/storage/v1/object/media/${pfad}`, { method: 'POST', headers: { apikey: DIENST, Authorization: `Bearer ${DIENST}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: A.BILD });
    if (!r.ok) throw new Error(await r.text());
    await sql(`insert into stories(id,user_id,media_url,media_type,caption,in_videos,in_messenger,created_at,expires_at) values('${sid}','${wer}','${SUPABASE}/storage/v1/object/public/media/${pfad}','image','Kasten 2 ${titel}',${inVideos},${inMessenger}, now() - interval '${vor} seconds', now() + interval '${sekunden} seconds') returning id`);
    return sid;
  };
  o.ctx = await A.fenster(g); o.s = await o.ctx.newPage();
  o.start = async () => { await A.anmelden(o.s); await messenger(o.s); };
  o.partnerAuf = async () => { const c = await A.fenster(g); const p = await c.newPage(); await A.anmelden(p, KONTO.partner); return p; };
  o.ab = async () => { await o.weg(); for (const x of o.andere) await sql(`update stories set expires_at='${x.expires_at}' where id='${x.id}' returning id`).catch((e) => console.log('       Aufräumen:', e.message)); await o.kontakt(false).catch(() => {}); for (const k of o.vorher) await sql(`insert into contacts(user_id,contact_id,status) values('${k.user_id}','${k.contact_id}','${k.status}') on conflict do nothing returning user_id`).catch(() => {}); };
  return o;
}
const mit = (lauf) => async (g) => { const o = await aufbau(g); try { await lauf(o, g); return o.ctx; } finally { await o.ab(); } };

A.laufen({
  ablauf: mit(async ({ s, story, start, ctx }, g) => {
    const kurz = await story('kurz', { sekunden: 45, vor: 120 }); const lang = await story('lang');
    await start(); const v = await ctx.newPage(); await videos(v);
    // Eine Kachel je Person: sie trägt die erste ungesehene Story.
    pruefe('2.1 Vor Ablauf in Messenger und Videos', !!(await bis(() => da(kachel(s, kurz)))) && !!(await bis(() => da(kachel(v, kurz)))));
    await auf(s, kurz); await id(s, 'story-antwort').click();
    pruefe('2.1 Zwei Storys, zwei Balken', (await s.getByTestId('story-balken-einzeln').filter({ visible: true }).count()) === 2);
    pruefe('2.1 Läuft beim Ansehen ab: die nächste rückt nach', !!(await bis(() => da(text(s, 'Kasten 2 lang')), 60000)) && (await s.getByTestId('story-balken-einzeln').filter({ visible: true }).count()) === 1);
    await zu(s);
    pruefe('2.1 Danach weg, ohne Neuladen (Messenger)', !!(await bis(async () => !(await da(kachel(s, kurz))) && (await da(kachel(s, lang))))));
    pruefe('2.1 Danach weg, ohne Neuladen (Videos)', !!(await bis(async () => !(await da(kachel(v, kurz))) && (await da(kachel(v, lang))), 20000)));
    await bild(`m23-2-ablauf-${g}`);
    // Bei geschlossenem Betrachter und als letzte der Person: die Kachel geht ganz.
    await sql(`update stories set expires_at = now() + interval '14 seconds' where id='${lang}' returning id`); await messenger(s); await kachel(s, lang).waitFor();
    pruefe('2.1 Letzte abgelaufen: keine Kachel mehr', !!(await bis(async () => (await s.getByTestId('story-' + lang).count()) === 0, 25000)));
  }),

  antwort: mit(async ({ s, story, start, partner }, g) => {
    const eins = await story('eins', { vor: 300 }); const zwei = await story('zwei', { vor: 200 });
    await start(); await auf(s, eins); const feld = id(s, 'story-antwort');
    await feld.click(); await feld.fill('Entwurf für eins');
    await s.waitForTimeout(7000); pruefe('2.4 Mit Entwurf bleibt die Story stehen', await da(text(s, 'Kasten 2 eins')));
    await feld.click(); await id(s, 'story-tastatur-zu').click();
    pruefe('2.4 Tipp aufs Bild schließt nur die Tastatur', !!(await bis(async () => !(await feld.evaluate((e) => e === document.activeElement)))) && (await da(text(s, 'Kasten 2 eins'))) && (await feld.inputValue()) === 'Entwurf für eins');
    await s.waitForTimeout(6800); pruefe('2.4 … und mit Entwurf läuft die Zeit nicht weiter', await da(text(s, 'Kasten 2 eins')));
    await s.getByLabel('Mehr', { exact: true }).filter({ visible: true }).last().click(); await text(s, 'Story melden').waitFor(); await id(s, 'blatt-zurueck').click();
    await s.waitForTimeout(6800); pruefe('2.4 … auch nicht nach dem Schließen eines Blatts', await da(text(s, 'Kasten 2 eins')));
    await bild(`m23-2-antwort-${g}`);
    await id(s, 'story-weiter').click();
    pruefe('2.4 Nächste Story: Feld leer und ohne Fokus', !!(await bis(() => da(text(s, 'Kasten 2 zwei')))) && (await feld.inputValue()) === '' && !(await feld.evaluate((e) => e === document.activeElement)));
    await feld.click(); await feld.fill('❤️'); await id(s, 'story-antwort-senden').click();
    pruefe('2.4 Antwort hängt an der richtigen Story', !!(await bis(async () => (await zahl(`select count(*)::int n from messages where reply_to_story='${zwei}' and sender_id='${ICH}'`)) === 1)) && (await zahl(`select count(*)::int n from messages where reply_to_story='${eins}'`)) === 0);
    pruefe('2.6 Getipptes Herz bleibt eine Nachricht', !!(await bis(() => da(text(s, '❤️')))) && !(await da(id(s, 'story-like-karte'))) && (await hinweise(zwei)) === 0, partner);
    // Antwort noch unterwegs, weitergeblättert und dort getippt: kein Sprung in den Chat, Entwurf bleibt.
    await messenger(s); await s.locator(`[data-testid="story-${eins}"], [data-testid="story-${zwei}"]`).filter({ visible: true }).first().click(); await feld.fill('hält an'); if (await da(text(s, 'Kasten 2 zwei'))) await id(s, 'story-zurueck').click(); await text(s, 'Kasten 2 eins').waitFor(); let halt = true; await s.route(/\/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/, async (r) => { if (r.request().method() === 'POST' && halt) { halt = false; await s.waitForTimeout(4000); } return r.continue(); });
    await feld.fill('Für eins'); await id(s, 'story-antwort-senden').click(); await id(s, 'story-weiter').click(); await text(s, 'Kasten 2 zwei').waitFor(); await feld.fill('Entwurf zwei');
    await bis(async () => (await zahl(`select count(*)::int n from messages where reply_to_story='${eins}'`)) === 1, 15000); await s.waitForTimeout(2000);
    pruefe('2.4 Weitergeblättert beim Senden: Story und Entwurf bleiben', !halt && (await zahl(`select count(*)::int n from messages where reply_to_story='${eins}'`)) === 1 && (await da(text(s, 'Kasten 2 zwei'))) && (await feld.inputValue()) === 'Entwurf zwei', JSON.stringify({ aufgehalten: !halt, story: await da(text(s, 'Kasten 2 zwei')), feld: await feld.inputValue().catch(() => null) }));
  }),

  like: mit(async ({ s, story, start, partner, partnerAuf }, g) => {
    const eins = await story('eins'); await start(); await auf(s, eins); await id(s, 'story-antwort').focus();
    const herz = id(s, 'story-like');
    await herz.click(); pruefe('2.5 Like: ein Hinweis im Chat, keine Mitteilung', !!(await bis(async () => (await hinweise(eins)) === 1)) && (await glocke(eins)) === 0);
    await herz.click(); pruefe('2.6 Zurückgenommen: Hinweis weg', !!(await bis(async () => (await mag(eins)) === 0 && (await hinweise(eins)) === 0)));
    for (let i = 0; i < 5; i++) await herz.click();
    pruefe('2.6 Fünfmal schnell getippt: genau ein Eintrag', !!(await bis(async () => (await mag(eins)) === 1 && (await hinweise(eins)) === 1, 20000)) && (await s.waitForTimeout(1500), (await hinweise(eins)) === 1));
    pruefe('2.5 Keine Nachricht mit Herz', (await zahl(`select count(*)::int n from messages where reply_to_story='${eins}' and hinweis is null`)) === 0);
    const p = await partnerAuf(); const [{ chat_id: cid }] = await sql(`select chat_id from messages where reply_to_story='${eins}'`); const [{ name: ich }] = await sql(`select name from profiles where id='${ICH}'`);
    await messenger(p); const reihe = id(p, 'chat-' + cid);
    pruefe('2.5 Chatliste nennt es', !!(await bis(async () => /Gefällt deine Story/.test(await reihe.innerText().catch(() => '')), 20000))); await bild(`m23-2-like-liste-${g}`);
    await reihe.click(); const karte = id(p, 'story-like-karte'); await karte.waitFor();
    pruefe('2.5 Karte „… gefällt deine Story“ mit Vorschaubild', (await karte.innerText()).includes(`${ich} gefällt deine Story`) && (await karte.locator('img, video').count()) > 0, await karte.innerText());
    await bild(`m23-2-like-karte-${g}`); await karte.click(); pruefe('2.5 Karte öffnet die Story', !!(await bis(() => da(id(p, 'story-betrachter')))));
    await text(p, 'Ansichten').click();
    pruefe('2.12 Ansichten zeigen das Herz', !!(await bis(() => da(id(p, 'ansicht-herz')))) && (await da(p.getByText(/1 Ansicht · 1 Gefällt mir/).last()))); await bild(`m23-2-ansichten-${g}`);
    await zu(s).catch(() => {}); await messenger(s); await id(s, 'chat-' + cid).click();
    pruefe('2.5 Beim Absender eigener Satz', !!(await bis(async () => (await id(s, 'story-like-karte').innerText().catch(() => '')).includes(`Dir gefällt die Story von ${partner}`))));
  }),

  mitteilung: mit(async ({ s, story, start, kontakt, partnerAuf }, g) => {
    await kontakt(false); const eins = await story('fremd', { inMessenger: false }); await start(); await videos(s); await auf(s, eins); await id(s, 'story-antwort').focus();
    await id(s, 'story-like').click();
    pruefe('2.7 Ohne Messenger-Kontakt: Mitteilung statt Chat', !!(await bis(async () => (await glocke(eins)) === 1)) && (await hinweise(eins)) === 0 && (await zahl(`select count(*)::int n from messages where reply_to_story='${eins}'`)) === 0);
    const p = await partnerAuf(); await videos(p); await id(p, 'ansicht-profile').click(); await p.getByLabel(/Mitteilungen/).filter({ visible: true }).first().click();
    pruefe('2.7 Satz in den Mitteilungen', !!(await bis(() => da(p.getByText(/gefällt deine Story\./).last())))); await bild(`m23-2-mitteilung-${g}`);
    await id(s, 'story-like').click(); pruefe('2.7 Zurückgenommen: Mitteilung weg', !!(await bis(async () => (await glocke(eins)) === 0)));
    // Reine Messenger-Story, die ein Nichtkontakt als Markierter liest: auch das muss in einer Glocke stehen.
    const nur = await story('nur Messenger', { inVideos: false }); await sql(`insert into story_likes(story_id,user_id) values('${nur}','${ICH}') returning story_id`);
    await videos(p); await id(p, 'ansicht-profile').click(); await p.getByLabel(/Mitteilungen/).filter({ visible: true }).first().click(); const zeile = p.getByText(/gefällt deine Story\./).last(); const steht = !!(await bis(() => da(zeile))); await zeile.click();
    pruefe('2.7 Nur im Messenger geteilt: Mitteilung sichtbar und öffnet die Story', steht && !!(await bis(() => da(text(p, 'Kasten 2 nur Messenger'))))); await sql(`delete from stories where id='${nur}' returning id`);
    await videos(p); await text(p, 'Deine Story').click(); await text(p, 'Ansichten').click();
    pruefe('2.12 In Videos: angesehen, ohne Herz', !!(await bis(() => da(p.getByText('1 Ansicht', { exact: true }).last()))) && !(await da(id(p, 'ansicht-herz'))));
  }),

  stumm: mit(async ({ s, story, start, partner }, g) => {
    const eins = await story('eins'); await start(); await auf(s, eins); await menue(s);
    pruefe('2.8 „Link kopieren“ fehlt', !(await da(text(s, 'Link kopieren'))));
    await text(s, `${partner} stummschalten`).click(); await bis(async () => (await zahl(`select count(*)::int n from mutes where user_id='${ICH}' and muted_user_id='${DU}'`)) === 1); await zu(s);
    const grau = async (seite) => { const k = kachel(seite, eins); return Number(await k.evaluate((e) => getComputedStyle(e).opacity)) < 0.6; };
    const letzte = (seite) => seite.locator('[data-testid^="story-"]').filter({ visible: true }).evaluateAll((e) => e.filter((x) => /^story-[0-9a-f]{8}-/.test(x.dataset.testid)).pop()?.dataset.testid);
    pruefe('2.10 Messenger: ausgegraut am Ende', !!(await bis(() => grau(s))) && (await letzte(s)) === 'story-' + eins); await bild(`m23-2-stumm-${g}`);
    await videos(s); await kachel(s, eins).waitFor(); pruefe('2.10 Videos nach Neuladen: ausgegraut am Ende', !!(await bis(() => grau(s))) && (await letzte(s)) === 'story-' + eins);
    await auf(s, eins); await menue(s); pruefe('2.10 Menü zeigt „Stummschaltung aufheben“', await da(text(s, 'Stummschaltung aufheben'))); await bild(`m23-2-menue-${g}`);
    // Signalton: Umschalten im Story-Menü wirkt ohne Neuladen. Gegenprobe nach dem Aufheben.
    await zu(s); await messenger(s); await auf(s, eins); await menue(s); await text(s, 'Stummschaltung aufheben').click(); await zu(s); pruefe('2.10 Aufgehoben: wieder normal', !!(await bis(async () => !(await grau(s)))));
    await s.evaluate(() => { window.toene = 0; const p = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { window.toene++; return p.call(this); }; });
    const meine = await story('meine', { wer: ICH }); const [{ id: cid }] = await sql(`with c as (insert into chats(is_group,bereich,created_by) values(false,'messenger','${ICH}') returning id), m as (insert into chat_members(chat_id,user_id) select c.id, u from c, unnest(array['${ICH}','${DU}']::uuid[]) u) select id from c`); await id(s, 'chat-' + cid).waitFor({ timeout: 25000 }).catch(async () => { await s.waitForTimeout(3000); });
    const likt = () => sql(`with a as (delete from messages where chat_id='${cid}' and hinweis='story_like') insert into messages(chat_id,sender_id,text,reply_to_story,hinweis,krypto) values('${cid}','${DU}','','${meine}','story_like',0) returning id`).catch(async () => { await sql(`delete from messages where chat_id='${cid}' returning id`); return sql(`insert into messages(chat_id,sender_id,text,reply_to_story,hinweis,krypto) values('${cid}','${DU}','','${meine}','story_like',0) returning id`); });
    const toene = () => s.evaluate(() => window.toene); await likt(); const laut = await bis(async () => (await toene()) > 0, 20000);
    await auf(s, eins); await menue(s); await text(s, `${partner} stummschalten`).click(); await zu(s); await s.waitForTimeout(3500); const vor = await toene(); await likt(); await s.waitForTimeout(9000);
    pruefe('2.10 Stumm: kein Signalton beim Like, sonst schon', !!laut && (await toene()) === vor, `${laut} ${vor} → ${await toene()}`);
  }),

  melden: mit(async ({ s, story, start }, g) => {
    const eins = await story('eins'); await start(); await auf(s, eins); await menue(s); await text(s, 'Story melden').click();
    await s.locator('[data-testid^="melden-kategorie-"]').filter({ visible: true }).first().click(); await id(s, 'melden-text').waitFor();
    const satz = id(s, 'melden-bestaetigt'); const a = await satz.boundingBox(), b = await id(s, 'melden-senden').boundingBox();
    pruefe('2.11 Fester Satz direkt über „Senden“, kein Häkchen', (await satz.innerText()) === 'Mit dem Senden bestätigst du, dass deine Angaben nach bestem Wissen stimmen.' && a.y + a.height <= b.y && b.y - a.y - a.height < 24 && (await s.getByRole('checkbox').filter({ visible: true }).count()) === 0);
    await id(s, 'melden-text').fill('Kasten 2 Probe der Meldung'); await bild(`m23-2-melden-${g}`); await id(s, 'melden-senden').click();
    pruefe('2.11 Datenbank nimmt sie an', !!(await bis(() => da(id(s, 'melden-bestaetigung'))))); await id(s, 'melden-fertig').click();
  }),

  // Befunde der Gegenprüfung: Herz je Leiste, verspäteter Fehler, Entwurf, Ablauf aus der Chat-Karte.
  gegen: mit(async ({ s, story, start }, g) => {
    const eins = await story('eins'); await start(); await auf(s, eins); const herz = id(s, 'story-like'), feld = id(s, 'story-antwort'); await feld.focus();
    const an = () => s.getByLabel('Gefällt mir entfernen').filter({ visible: true }).last().isVisible().catch(() => false);
    let nr = 0; await s.route(/\/rest\/v1\/story_likes/, async (r) => { if (r.request().method() !== 'POST' || nr++) return r.continue(); await s.waitForTimeout(1500); return r.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"message":"Probe"}' }); });
    await herz.click(); await herz.click(); await herz.click(); await bis(async () => (await mag(eins)) === 1, 15000); await s.waitForTimeout(500);
    pruefe('2.6 Verspäteter Fehler wirft das neuere Herz nicht um', nr > 0 && (await mag(eins)) === 1 && (await an()), `${nr} ${await mag(eins)}`); await s.unroute(/\/rest\/v1\/story_likes/);
    await zu(s); await id(s, 'bereich-videos').click(); await auf(s, eins); await feld.focus(); pruefe('2.6 Herz steht auch in Videos', await an());
    // Like noch unterwegs, Betrachter zu, in der anderen Leiste zurückgenommen: die Reihenfolge gilt weiter.
    await herz.click(); await bis(async () => (await mag(eins)) === 0); let halt = true; await s.route(/\/rest\/v1\/story_likes/, async (r) => { if (r.request().method() === 'POST' && halt) { halt = false; await s.waitForTimeout(6000); } return r.continue(); });
    await herz.click(); await zu(s); await id(s, 'bereich-messenger').click(); await auf(s, eins); await feld.fill('hält an'); await herz.click(); await s.waitForTimeout(8500);
    pruefe('2.6 Über den Betrachterwechsel hinweg der Reihe nach', !halt && (await mag(eins)) === 0 && !(await an()) && (await hinweise(eins)) === 0, `${await mag(eins)}`); await s.unroute(/\/rest\/v1\/story_likes/);
    await herz.click(); await bis(async () => (await hinweise(eins)) === 1);
    await s.route(/\/rest\/v1\/(messages|rpc\/)/, (r) => (r.request().method() === 'POST' ? r.abort() : r.continue()));
    await feld.fill('Nicht verlieren'); await id(s, 'story-antwort-senden').click();
    pruefe('2.4 Senden gescheitert: Entwurf steht wieder da', !!(await bis(async () => (await feld.inputValue()) === 'Nicht verlieren', 15000)) && (await da(text(s, 'Kasten 2 eins')))); await bild(`m23-2-gegen-${g}`);
    await s.unroute(/\/rest\/v1\/(messages|rpc\/)/); await zu(s);
    // Erst nach dem Laden angelegt: steht in keiner Leiste, der Betrachter bekommt sie nur aus der Karte.
    const spaet = await story('karte', { sekunden: 25 }); const [{ chat_id: cid }] = await sql(`select chat_id from messages where reply_to_story='${eins}' and hinweis='story_like'`);
    await sql(`insert into messages(chat_id,sender_id,text,reply_to_story,hinweis,krypto) values('${cid}','${ICH}','','${spaet}','story_like',0) returning id`); await sql(`insert into story_likes(story_id,user_id) values('${spaet}','${ICH}') returning story_id`);
    await id(s, 'bereich-messenger').click(); await id(s, 'chat-' + cid).click(); await bis(async () => (await id(s, 'story-like-karte').count()) === 2); await s.route(/story_likes\?/, async (r) => { if (r.request().method() === 'GET') await s.waitForTimeout(3000); return r.continue(); }); await s.getByTestId('story-like-karte').last().click(); await id(s, 'story-betrachter').waitFor(); await id(s, 'story-antwort').fill('hält an');
    await herz.click({ force: true }).catch(() => {}); await s.waitForTimeout(400); pruefe('2.6 … bis der Stand da ist, tut das Herz nichts', !(await an()) && (await mag(spaet)) === 1);
    pruefe('2.6 Aus der Chat-Karte geöffnet: Herz ist an', !!(await bis(an, 8000)));
    pruefe('2.1 Aus der Chat-Karte geöffnet: schließt beim Ablauf', !!(await bis(async () => !(await da(id(s, 'story-betrachter'))), 40000)) && (await zahl(`select extract(epoch from now()-expires_at)::int n from stories where id='${spaet}'`)) >= 0);
  }),

  sichern: mit(async ({ s, story, start }) => {
    const eins = await story('eins'); await start(); await auf(s, eins); await menue(s);
    const datei = s.waitForEvent('download', { timeout: 15000 }).catch(() => null); await s.evaluate(() => { navigator.canShare = undefined; }); await text(s, 'Auf dem Gerät sichern').click();
    pruefe('2.9 Browser lädt die Datei', /all-media-story-.*\.(jpg|png)$/.test((await datei)?.suggestedFilename() ?? ''));
    await id(s, 'story-antwort').fill('hält an'); await s.evaluate(() => { navigator.canShare = () => true; navigator.share = async () => { throw new DOMException('Abbruch', 'AbortError'); }; const m = window.matchMedia.bind(window); window.matchMedia = (q) => (/coarse/.test(q) ? { matches: true, addEventListener() {}, removeEventListener() {} } : m(q)); });
    await bis(async () => !(await da(s.getByText(/^(Geteilt|Download gestartet)$/).last())), 8000); await menue(s); await text(s, 'Auf dem Gerät sichern').click(); let gesagt = false; for (let i = 0; i < 12; i++) { gesagt ||= await da(s.getByText(/^(Geteilt|Download gestartet)$/).last()); await s.waitForTimeout(150); }
    pruefe('2.9 Teilen abgebrochen: nicht als gesichert gemeldet', !gesagt);
  }),
});
