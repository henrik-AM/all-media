#!/usr/bin/env node
/**
 * Mitteilungen auf der Website aus der App (G15-4, Zeilen 4.2 und 4.4).
 * Nachfolger der Browserläufe vom 17.12.2026, die noch web/public prüften.
 * Zwei Konten, lokale Supabase. Start:
 *   ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/expo-web-mitteilungen.cjs
 */
const A = require('./expo-web-adapter.cjs');
const { aufbauen, gruppeName, comName, pruefHandle, M, db } = require('./_mitteilungen_bestand.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, PARTNER = KONTO.partner.id;
let partnerName; // Anzeigename aus der Datenbank: lokal heißt das Konto anders als live
const sichtbar = (l) => l.isVisible().catch(() => false);
const wert = async (k) => (await sql(`select wert from user_settings where user_id='${ICH}' and schluessel='${k}'`))[0]?.wert;
const gespeichert = (k, w) => warteAuf(async () => (await wert(k)) === w);
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fenster mit Zählern für Hinweiston und Vibration; angemeldet als Prüfkonto. */
async function start(g) {
  const ctx = await A.fenster(g);
  await ctx.addInitScript(() => {
    window.pruefTon = 0; window.pruefVib = 0;
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function (...a) { if (/nachricht[^/]*\.wav/.test(this.src || this.currentSrc)) window.pruefTon++; return play.apply(this, a); };
    Object.defineProperty(navigator, 'vibrate', { configurable: true, value: () => { window.pruefVib++; return true; } });
  });
  const s = await ctx.newPage();
  // Abgelehnte Schreibzugriffe zeigen, sonst bleibt ein Rot ohne Ursache.
  s.on('response', (r) => { if (r.request().method() !== 'GET' && r.status() >= 400) console.log(`       ${r.status()} ${r.request().method()} ${r.url().split('?')[0]}`); });
  s.on('requestfailed', (r) => { if (r.method() !== 'GET') console.log(`       abgebrochen ${r.method()} ${r.url().split('?')[0]} ${r.failure()?.errorText}`); });
  await A.anmelden(s); return [ctx, s];
}
const signale = (s) => s.evaluate(() => [window.pruefTon, window.pruefVib]);
const zeile = (s, bereich, label) => id(s, `einstellung-${bereich}-${label}`);
async function wahl(s, bereich, label, w) {
  await zeile(s, bereich, label).click();
  await s.getByRole('radio', { name: w, exact: true }).filter({ visible: true }).last().click();
  await warteAuf(async () => ((await zeile(s, bereich, label).getAttribute('aria-label')) || '').endsWith(', ' + w));
}
const zu = async (s) => { if (await sichtbar(id(s, 'blatt-zurueck'))) await id(s, 'blatt-zurueck').click(); };
const schreiben = (B, chat, t) => db(B.c.from('messages').insert({ chat_id: chat, sender_id: B.me, text: t }));
async function glocke(s, bereich) { await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=profile`); await A.angemeldet(s); await id(s, 'profil-glocke').click(); }
/** In einer Stummliste suchen, stummschalten, in der Liste wiederfinden. */
async function stumm(s, name) {
  await s.getByRole('button', { name: 'Hinzufügen', exact: true }).filter({ visible: true }).last().click();
  await id(s, 'suche-feld').fill(name);
  await s.getByRole('button', { name: name + ' stummschalten', exact: true }).filter({ visible: true }).first().click();
}
async function entstummen(s, name) {
  const liste = s.getByRole('button', { name: 'Stummliste anzeigen', exact: true }).filter({ visible: true });
  if (await liste.count()) await liste.last().click();
  const k = s.getByRole('button', { name: name + ' entstummen', exact: true }).filter({ visible: true }).first();
  await k.waitFor(); await k.click();
}

// Gruppen stehen seit Kasten 4 in chat_members, wie in der Chatinfo.
const chatStumm = (cid, an) => warteAuf(async () => (await sql(`select is_muted from chat_members where chat_id='${cid}' and user_id='${ICH}'`))[0]?.is_muted === an, 8000);
const mitBestand = (f) => async (g) => { const b = await aufbauen(); partnerName = (await sql(`select name from profiles where id='${PARTNER}'`))[0].name; try { return await f(g, b); } finally { await b.ende(); } };

const GRUPPEN = {
  signale: mitBestand(async (g, { B, testChat, communityChatAnlegen }) => {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    await wahl(s, 'messenger', 'Vorschau anzeigen', 'Aus'); await wahl(s, 'messenger', 'Nachrichten-Töne', 'Aus'); await wahl(s, 'messenger', 'Vibration', 'Aus');
    pruefe('Vorschau, Ton und Vibration je Bereich gespeichert', await gespeichert('vorschau:messenger', 'Aus') && await gespeichert('toene:messenger', 'Aus') && await gespeichert('vibration:messenger', 'Aus'));
    await A.bereich(s, 'messenger', 'chats'); let vor = await signale(s);
    await schreiben(B, testChat, 'G15 stumm'); const reihe = () => id(s, 'chat-' + testChat);
    pruefe('Vorschau aus: Chatliste zeigt „Neue Nachricht", nicht den Text', await warteAuf(async () => /Neue Nachricht/.test(await reihe().innerText()), 40000) && !/G15 stumm/.test(await reihe().innerText()));
    await pause(1500); pruefe('Ton und Vibration aus: kein Signal', String(await signale(s)) === String(vor), String(await signale(s)));
    await A.bereich(s, 'settings'); await wahl(s, 'messenger', 'Vorschau anzeigen', 'An'); await wahl(s, 'messenger', 'Nachrichten-Töne', 'An'); await wahl(s, 'messenger', 'Vibration', 'An');
    await A.bereich(s, 'messenger', 'chats'); vor = await signale(s); await schreiben(B, testChat, 'G15 laut');
    pruefe('An: Text steht in der Chatliste', await warteAuf(async () => /G15 laut/.test(await reihe().innerText()), 40000));
    pruefe('An: genau ein Ton und eine Vibration', await warteAuf(async () => { const n = await signale(s); return n[0] === vor[0] + 1 && n[1] === vor[1] + 1; }), String(await signale(s)));
    const chat = await communityChatAnlegen(); await pause(1500); vor = await signale(s);
    await schreiben(B, chat, `Hallo ${pruefHandle} G15 Erwähnung`);
    pruefe('Erwähnung liegt genau einmal in der Glocke', (await sql(`select count(*)::int n from notifications where user_id='${ICH}' and actor_id='${PARTNER}' and art='mention' and target_id='${chat}'`))[0].n === 1);
    await warteAuf(async () => (await signale(s))[0] > vor[0], 40000); await pause(20000);
    pruefe('Chat und Glocke zusammen geben einen Hinweis, nicht zwei', String(await signale(s)) === String([vor[0] + 1, vor[1] + 1]), `${vor} → ${await signale(s)}`);
    await s.reload(); await A.angemeldet(s); await A.bereich(s, 'settings');
    pruefe('Auswahl übersteht das Neuladen', /, An$/.test(await zeile(s, 'messenger', 'Vorschau anzeigen').getAttribute('aria-label')));
    return ctx;
  }),
  stummlisten: mitBestand(async (g, { B, gruppe, com, sprechen }) => {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    await zeile(s, 'messenger', 'Mitteilungen stummschalten').click(); await stumm(s, gruppeName);
    pruefe('Gruppe im Messenger stumm gespeichert', await chatStumm(gruppe, true)); await zu(s);
    const vor = await signale(s); await schreiben(B, gruppe, 'G15 stumme Gruppe'); await pause(6000);
    pruefe('Stumme Gruppe gibt kein Signal', String(await signale(s)) === String(vor));
    await zeile(s, 'messenger', 'Mitteilungen stummschalten').click(); await entstummen(s, gruppeName);
    pruefe('Gruppe entstummt', await chatStumm(gruppe, false)); await zu(s);
    await zeile(s, 'videos', 'Mitteilungen stummschalten').click(); await stumm(s, partnerName);
    pruefe('Profil in Videos stumm gespeichert', await gespeichert(M.stummSchluessel('videos', 'p', PARTNER), 'an')); await entstummen(s, partnerName);
    pruefe('Profil in Videos entstummt', await gespeichert(M.stummSchluessel('videos', 'p', PARTNER), 'aus')); await zu(s);
    await zeile(s, 'communitys', 'Mitteilungen stummschalten').click(); await stumm(s, comName); await gespeichert(M.stummSchluessel('communities', 'c', com), 'an');
    pruefe('Im Bereich stumme Community: kein Push-to-Talk', (await sprechen(1)).length === 0);
    await entstummen(s, comName); await gespeichert(M.stummSchluessel('communities', 'c', com), 'aus'); await zu(s);
    pruefe('Entstummt: Push-to-Talk kommt genau einmal', (await sprechen(2)).length === 1);
    await zeile(s, 'communitys', 'Stummgeschaltete Communitys').click(); await stumm(s, comName); await pause(1200);
    pruefe('Community-Stummliste unterdrückt Push-to-Talk', (await sprechen(3)).length === 0); await entstummen(s, comName); await pause(1200); await zu(s);
    await zeile(s, 'communitys', 'Stummgeschaltete Profile').click(); await stumm(s, partnerName); await pause(1200);
    pruefe('Global stummes Profil unterdrückt Push-to-Talk', (await sprechen(4)).length === 0); await entstummen(s, partnerName); await pause(1200); await zu(s);
    pruefe('Nach allen Listen kommt Push-to-Talk wieder', (await sprechen(5)).length === 1);
    return ctx;
  }),
  ausnahmen: mitBestand(async (g, { sprechen }) => {
    const [ctx, s] = await start(g); await A.bereich(s, 'settings');
    const stand = async () => (await sql(`select stufe from visibility_settings where user_id='${ICH}' and bereich='ptt'`))[0]?.stufe;
    await zeile(s, 'communitys', 'Push-to-Talk-Benachrichtigungen').click(); await id(s, 'stufe-alle_bis_auf').click();
    pruefe('„Alle bis auf …" gespeichert', await warteAuf(async () => (await stand()) === 'alle_bis_auf'));
    await id(s, 'suche-feld').fill(partnerName); await text(s, partnerName).click();
    pruefe('Ausnahme gespeichert', await warteAuf(async () => (await sql(`select count(*)::int n from visibility_exceptions where user_id='${ICH}' and bereich='ptt'`))[0].n === 1));
    pruefe('Ausgenommene Person: keine Zustellung', (await sprechen(1)).length === 0);
    await id(s, 'stufe-alle').click(); await warteAuf(async () => (await stand()) === 'alle');
    pruefe('„Alle": Zustellung genau einmal', (await sprechen(2)).length === 1); await zu(s);
    await wahl(s, 'communitys', 'Vorschau anzeigen', 'Aus'); await gespeichert('vorschau:communities', 'Aus'); await glocke(s, 'communities');
    pruefe('Glocke ohne Vorschau: „Neue Mitteilung"', await warteAuf(() => sichtbar(text(s, 'Neue Mitteilung'))));
    await s.close(); pruefe('Bei geschlossenem Tab zugestellt', (await sprechen(3)).length === 1);
    const t = await ctx.newPage(); await t.goto(`${BASIS}/?bereich=communities&ansicht=profile`); await A.angemeldet(t); await id(t, 'profil-glocke').click();
    pruefe('Nach dem Öffnen stehen beide in der Glocke', await warteAuf(async () => (await t.getByText('Neue Mitteilung', { exact: true }).filter({ visible: true }).count()) >= 2));
    return ctx;
  }),
  ziele: mitBestand(async (g, { A: ich, B }) => {
    const [ctx, s] = await start(g); const beitraege = [];
    const vorher = await sql(`select status from follows where follower_id='${PARTNER}' and followee_id='${ICH}'`).catch(() => []);
    const neu = async (kind, d) => { const p = await db(ich.c.from('posts').insert({ user_id: ICH, kind, description: d }).select('id').single()); beitraege.push(p.id); return p.id; };
    const like = async (p) => { await db(B.c.from('post_likes').insert({ post_id: p, user_id: PARTNER })); };
    const oben = () => s.getByText(new RegExp('^' + partnerName + ' ')).filter({ visible: true }).first();
    try {
      await sql(`delete from follows where follower_id='${PARTNER}' and followee_id='${ICH}' returning follower_id`); await sql(`delete from notifications where user_id='${ICH}' and actor_id='${PARTNER}' returning id`);
      await db(B.c.from('follows').insert({ follower_id: PARTNER, followee_id: ICH }));
      const n = await sql(`select id,read_at from notifications where user_id='${ICH}' and actor_id='${PARTNER}'`); pruefe('Folgen: genau eine ungelesene Zeile', n.length === 1 && !n[0].read_at, String(n.length));
      await glocke(s, 'videos'); await oben().waitFor(); await new Promise((r) => setTimeout(r, 600)); await A.bilder('glocke-' + g); await oben().click();
      pruefe('Folgen öffnet das Profil des Partners', await warteAuf(async () => (await s.locator('#root').innerText()).includes(KONTO.partner.handle)));
      pruefe('Und ist danach gelesen', await warteAuf(async () => !!(await sql(`select read_at from notifications where id='${n[0].id}'`))[0]?.read_at));
      const clip = await neu('clip', 'G15 Clipziel'); await like(clip); await glocke(s, 'videos'); await oben().click();
      pruefe('Like auf Querformat öffnet den Player', await warteAuf(async () => (await s.getByLabel('Wiedergabeposition').count()) > 0 || await sichtbar(text(s, 'G15 Clipziel', false))));
      const weg = await neu('reel', 'G15 weg'); await like(weg); await glocke(s, 'videos'); await oben().waitFor(); await db(ich.c.from('posts').delete().eq('id', weg)); await oben().click();
      pruefe('Gelöschtes Ziel: Hinweis statt leerer Seite', await warteAuf(() => sichtbar(text(s, 'Dieser Beitrag ist nicht verfügbar', false))));
      const post = await neu('post', 'G15 Kommentarziel'); const k = await db(ich.c.from('comments').insert({ user_id: ICH, post_id: post, text: 'G15 gezielter Kommentar' }).select('id').single());
      await db(B.c.from('comment_likes').insert({ comment_id: k.id, user_id: PARTNER })); await glocke(s, 'videos'); await oben().click();
      pruefe('Kommentar-Like öffnet Beitrag und Kommentar', await warteAuf(() => sichtbar(text(s, 'G15 gezielter Kommentar', false))));
    } finally {
      if (beitraege.length) await sql(`delete from posts where user_id='${ICH}' and id in (${beitraege.map((x) => `'${x}'`).join(',')}) returning id`);
      await sql(`delete from follows where follower_id='${PARTNER}' and followee_id='${ICH}' returning follower_id`);
      if (vorher.length) await sql(`insert into follows(follower_id,followee_id,status) values('${PARTNER}','${ICH}','${vorher[0].status}') returning follower_id`);
    }
    return ctx;
  }),
  /** Jede übrige Mitteilungsart: Auslöser → genau eine Zeile → Satz in der Glocke → richtiges Ziel. */
  ereignisse: mitBestand(async (g, { A: ich, B, com, testChat, communityChatAnlegen }) => {
    const [ctx, s] = await start(g); const eins = async (q) => (await sql(q))[0]; const weg = [];
    const inhalt = () => s.locator('#root').innerText();
    const beitrag = async (wer, d) => { const p = await eins(`insert into posts(user_id,kind,description) values('${wer}','post','${d}') returning id`); weg.push(`delete from posts where id='${p.id}' returning id`); return p.id; };
    const community = async (wer, name, sicht) => { const c = await eins(`insert into communities(name,topic,visibility,created_by) values('${name}','G15','${sicht}','${wer}') returning id`); weg.push(`delete from communities where id='${c.id}' returning id`); await sql(`insert into community_members(community_id,user_id) values('${c.id}','${wer}') on conflict do nothing returning user_id`); await sql(`insert into community_channels(community_id,slug,name,topics) values('${c.id}','g15-ziel','Thema ${name}','{}') returning id`); return c.id; };
    const medium = (await eins(`select media_url from stories where user_id='${ICH}' and media_type='image' limit 1`))?.media_url || (await eins(`select media_url from stories where media_type='image' and media_url is not null limit 1`)).media_url;
    const story = async (wer, t) => { const x = await eins(`insert into stories(user_id,media_url,media_type,caption,in_videos,in_messenger) values('${wer}','${medium}','image','${t}',true,true) returning id`); weg.push(`delete from messages where reply_to_story='${x.id}' returning id`, `delete from stories where id='${x.id}' returning id`); return x.id; };
    /** loest = Auslöser, ziel = Text, der nach dem Tippen sichtbar sein muss. */
    const fall = async (name, bereich, art, satz, ausloeser, ziel) => {
      await sql(`delete from notifications where user_id='${ICH}' and (actor_id='${PARTNER}' or art='system') returning id`);
      try {
        await ausloeser();
        const n = (await sql(`select count(*)::int n from notifications where user_id='${ICH}' and art='${art}' and (actor_id='${PARTNER}' or art='system')`))[0].n;
        // Der Zieltext darf nicht schon auf der Profilseite stehen, sonst beweist er nichts.
        await s.goto(`${BASIS}/?bereich=${bereich}&ansicht=profile`); await A.angemeldet(s); await s.waitForTimeout(1200); const vorher = ziel.test(await inhalt());
        await id(s, 'profil-glocke').click(); const z = s.getByText(satz).filter({ visible: true }).first(); await z.waitFor({ timeout: 15000 });
        const zeilen = await s.getByText(satz).filter({ visible: true }).count(); await z.click();
        const da = !vorher && await warteAuf(async () => { if (await s.getByText('Mitteilungen', { exact: true }).filter({ visible: true }).count() && await s.getByText(satz).filter({ visible: true }).count()) return false; const alle = ziel.blatt ? (await s.getByRole('heading', { name: ziel.blatt, exact: true }).filter({ visible: true }).allInnerTexts()).join() : await s.locator('body').innerText(); return ziel.test(alle) && !/nicht mehr online|gibt es nicht mehr|nicht verfügbar/.test(alle); }, 15000);
        pruefe(`${name}: genau einmal, Ziel offen`, n === 1 && zeilen === 1 && da, `Zeilen DB ${n}, Glocke ${zeilen}, Ziel ${da}, Text schon vorher ${vorher}`);
        await s.waitForTimeout(400);
        if (g === 'handy' || !da) await A.bilder(`ziel-${art}-${g}`);
      } catch (e) { pruefe(`${name}: genau einmal, Ziel offen`, false, String(e.message).split('\n')[0]); await A.bilder(`ziel-${art}-${g}`); }
    };
    const p = partnerName;
    const freunde = `delete from freundschaften where '${ICH}' in (von,an) and '${PARTNER}' in (von,an) returning von`, folgen = `delete from follows where '${ICH}' in (follower_id,followee_id) and '${PARTNER}' in (follower_id,followee_id) returning follower_id`;
    const privat = await sql(`select id,privat from profiles where id in ('${ICH}','${PARTNER}')`); weg.push(freunde, folgen);
    try {
      const eigen = await beitrag(ICH, 'G15 Beitragsziel'), fremd = await beitrag(PARTNER, 'G15 Fremdziel');
      await fall('Kommentar', 'videos', 'comment', /hat deinen Beitrag kommentiert/, () => db(B.c.from('comments').insert({ user_id: PARTNER, post_id: eigen, text: 'G15 von B' })), /G15 Beitragsziel/);
      await fall('Repost', 'videos', 'repost', /repostet/, () => db(B.c.from('reposts').insert({ user_id: PARTNER, post_id: eigen })), /G15 Beitragsziel/);
      const k = await db(ich.c.from('comments').insert({ user_id: ICH, post_id: fremd, text: 'G15 mein Kommentar' }).select('id').single());
      await fall('Antwort auf Kommentar', 'videos', 'comment', /geantwortet/, () => db(B.c.from('comments').insert({ user_id: PARTNER, post_id: fremd, text: 'G15 Antwortziel', reply_to: k.id, antwort_an: k.id })), /G15 Antwortziel/);
      await fall('Markierung im Beitrag', 'videos', 'mention', /in einem Beitrag markiert/, () => db(B.c.from('post_tags').insert({ post_id: fremd, user_id: ICH })), /G15 Fremdziel/);
      await fall('@ im Kommentar', 'videos', 'mention', /in einem Kommentar erwähnt/, () => db(B.c.from('comments').insert({ user_id: PARTNER, post_id: fremd, text: `Hallo ${pruefHandle} G15 Erwähnungsziel` })), /G15 Erwähnungsziel/);
      const meine = await story(ICH, 'G15 Storyziel A'), seine = await story(PARTNER, 'G15 Storyziel B');
      await sql(`delete from notifications where user_id='${ICH}' and actor_id='${PARTNER}' returning id`);
      await db(B.c.from('story_likes').insert({ story_id: meine, user_id: PARTNER }));
      const h = await sql(`select chat_id from messages where reply_to_story='${meine}' and sender_id='${PARTNER}' and hinweis='story_like'`), gl = (await sql(`select count(*)::int n from notifications where user_id='${ICH}' and actor_id='${PARTNER}' and art='like'`))[0].n;
      pruefe('Like auf Story: genau ein Hinweis im Chat, keine zweite Mitteilung in der Glocke', h.length === 1 && gl === 0, `Chat ${h.length}, Glocke ${gl}`);
      if (h.length) { await s.goto(`${BASIS}/?bereich=messenger&ansicht=chats`); await A.angemeldet(s); await id(s, 'chat-' + h[0].chat_id).click(); pruefe('Der Hinweis ist im Chat zu lesen', await warteAuf(() => sichtbar(s.getByText(/gefällt deine Story/).filter({ visible: true }).last()))); }
      await fall('Markierung in Story', 'videos', 'mention', /in einer Story markiert/, () => db(B.c.from('story_tags').insert({ story_id: seine, user_id: ICH })), /G15 Storyziel B/);
      await sql(folgen); await sql(`update profiles set privat=true where id in ('${ICH}','${PARTNER}') returning id`);
      await fall('Folgeanfrage', 'videos', 'folge_anfrage', new RegExp('^' + p + ' .*folgen'), () => db(B.c.from('follows').insert({ follower_id: PARTNER, followee_id: ICH })), new RegExp(KONTO.partner.handle));
      await fall('Folgeanfrage angenommen', 'videos', 'folge_ok', new RegExp('^' + p + ' .*angenommen'), async () => { await db(ich.c.from('follows').insert({ follower_id: ICH, followee_id: PARTNER })); await db(B.c.rpc('folgeanfrage_annehmen', { p_von: ICH })); }, new RegExp(KONTO.partner.handle));
      const inst = (await eins(`insert into instants(absender,bild_pfad,text) values('${PARTNER}','instants/${PARTNER}/g15-4-${Date.now()}.jpg','G15') returning id`)).id; weg.push(`delete from instants where id='${inst}' returning id`);
      await fall('Instant', 'videos', 'instant', /Instant gesendet/, async () => { await sql(`insert into instant_empfaenger(instant_id,empfaenger) values('${inst}','${ICH}') returning instant_id`); await sql(`select mitteilung_anlegen('${ICH}','${PARTNER}','instant','videos','instant','${inst}')::text x`); }, /Diesen Instant einmal ansehen/);
      const cA = await community(ICH, 'G15 Ziel offen', 'public'), cP = await community(ICH, 'G15 Ziel privat', 'private'), cB = await community(PARTNER, 'G15 Ziel fremd', 'private');
      await fall('Beitritt', 'communities', 'beitritt', /beigetreten/, () => db(B.c.from('community_members').insert({ community_id: cA, user_id: PARTNER })), /Thema G15 Ziel offen/);
      await fall('Beitrittsanfrage', 'communities', 'beitritt_anfrage', /möchte „G15 Ziel privat“ beitreten/, () => db(B.c.from('community_beitrittsanfragen').insert({ community_id: cP, user_id: PARTNER })), /Thema G15 Ziel privat/);
      await fall('Beitritt angenommen', 'communities', 'beitritt_ok', /Anfrage für „G15 Ziel fremd“ angenommen/, async () => { await db(ich.c.from('community_beitrittsanfragen').insert({ community_id: cB, user_id: ICH })); await db(B.c.rpc('beitrittsanfrage_annehmen', { p_community: cB, p_user: ICH })); }, /Thema G15 Ziel fremd/);
      await sql(freunde);
      await fall('Freundschaftsanfrage', 'communities', 'freund_anfrage', /befreundet sein/, () => db(B.c.from('freundschaften').insert({ von: PARTNER, an: ICH })), new RegExp(KONTO.partner.handle)); await sql(freunde);
      await fall('Freundschaft angenommen', 'communities', 'freund_ok', /seid jetzt befreundet/, async () => { await db(ich.c.from('freundschaften').insert({ von: ICH, an: PARTNER })); await db(B.c.rpc('freundschaft_annehmen', { p_von: ICH })); }, new RegExp(KONTO.partner.handle));
      const chat = (await eins(`insert into chats(is_group,created_by,bereich) values(false,'${PARTNER}','community') returning id`)).id; weg.push(`delete from chats where id='${chat}' returning id`);
      await sql(`insert into chat_members(chat_id,user_id) values('${chat}','${ICH}'),('${chat}','${PARTNER}') returning user_id`); await sql(`insert into messages(chat_id,sender_id,text) values('${chat}','${PARTNER}','G15 Chatziel') returning id`);
      const zustand = (z, von) => sql(`update chats set anfrage_zustand='${z}',anfrage_von='${von}' where id='${chat}' returning id`);
      await fall('Chat-Anfrage', 'communities', 'anfrage', /möchte mit dir schreiben/, () => zustand('wartet', PARTNER), /G15 Chatziel/);
      await sql(`update chats set anfrage_zustand='offen',anfrage_von='${ICH}' where id='${chat}' returning id`);
      await fall('Chat-Anfrage angenommen', 'communities', 'anfrage_ok', /hat deine Anfrage angenommen/, () => zustand('angenommen', ICH), /G15 Chatziel/);
      for (const [name, art, satz] of [['Messenger-Anfrage', 'messenger_anfrage', /in den Messenger wechseln/], ['Messenger angenommen', 'messenger_ok', /ist jetzt in deinem Messenger/]]) await fall(name, 'communities', art, satz, () => sql(`select mitteilung_anlegen('${ICH}','${PARTNER}','${art}','communities','chat','${chat}')::text x`), /G15 Chatziel/);
      const cc = await communityChatAnlegen(); await fall('@ im Community-Chat', 'communities', 'mention', /in einem Chat erwähnt/, () => schreiben(B, cc, `Hallo ${pruefHandle} G15 Chaterwähnung`), /G15 Chaterwähnung/);
      const kanal = (await eins(`select id from community_channels where community_id='${com}' order by name limit 1`)).id;
      await fall('@ im Unterthema', 'communities', 'mention', /erwähnt/, () => db(B.c.from('community_channel_messages').insert({ channel_id: kanal, sender_id: PARTNER, text: `Hallo ${pruefHandle} G15 Themenziel` })), /Prüfkanal 1/);
      for (const b of ['videos', 'communities']) await fall(`Rechtsmitteilung in der Glocke ${b}`, b, 'system', /G15 Entscheidung/, () => sql(`select rechtsmitteilung('${ICH}','G15 Entscheidung. Details unter Einstellungen → Kontostatus.',null)::text x`), Object.assign(/Kontostatus/, { blatt: 'Kontostatus' }));
    } finally {
      for (const z of privat) await sql(`update profiles set privat=${z.privat} where id='${z.id}' returning id`);
      for (const q of weg.reverse()) await sql(q);
      await sql(`delete from notifications where user_id in ('${ICH}','${PARTNER}') and (text like 'G15 %' or (actor_id in ('${ICH}','${PARTNER}') and created_at > now() - interval '15 minutes')) returning id`);
    }
    return ctx;
  }),
};
A.laufen(GRUPPEN);
