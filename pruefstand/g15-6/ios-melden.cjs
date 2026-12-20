/**
 * G15-6 iOS (eigenes Prüfgerät „All-Media Claude E16-4“, Expo Go, Metro 8098,
 * LOKALE Supabase). B (Partnerkonto) ist angemeldet und meldet A's Beitrag
 * und Story mit „Mein Gesicht ohne Erlaubnis“; danach „Meine Meldungen“.
 * Start: scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/g15-6/ios-melden.cjs
 */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const u = require('./ios-ui.cjs');
const { konten } = require('../../app/test/_kontenpool');
const k = konten();
const st = Date.now().toString(36);
const T_POST = `iOS G15-6 ${st}`;
const GRUND = 'Mein Gesicht ohne Erlaubnis';
let n = 0;
const GESAMT = 11;
const ok = (t) => console.log(`OK ${++n} · ${t}`);
const sql = (b) => {
  const db = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((x) => x.startsWith('supabase_db_'));
  return execFileSync('docker', ['exec', db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAqc', b]).toString().trim();
};
const a = k.pruefId;
const b = k.partnerId;
const aufraeumen = [];

async function neuStarten() {
  try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
  u.xcrun('openurl', 'exp://127.0.0.1:8098');
  await u.finde('Leiste', (e) => e.text.endsWith(', Videos') || e.text === 'Videos', 150);
  await u.warte(2000);
  await u.tipp('Videos', (e) => (e.text.endsWith(', Videos') || e.text === 'Videos') && e.f.y > 700);
  await u.warte(2500);
}

/** Im offenen Melden-Blatt den Grund suchen (ggf. scrollen). */
async function grundFinden() {
  for (let i = 0; i < 6; i++) {
    const e = u.elemente().find((x) => x.text && x.text.includes(GRUND) && u.sichtbar?.(x) !== false && x.f.y > 150 && x.f.y < 740);
    if (e) return e;
    u.scroll(200, 650, 200, 350);
    await u.warte(700);
  }
  throw new Error('Grund nicht gefunden\n' + u.liste());
}

async function meldenAbsenden(name) {
  const g = await grundFinden();
  u.bild(name + '-kategorien');
  u.axe('touch', '-x', String(Math.round(g.f.x + g.f.width / 2)), '-y', String(Math.round(g.f.y + g.f.height / 2)), '--down', '--up', '--delay', '0.12');
  await u.warte(1000);
  await u.tipp('Textfeld', (e) => e.typ === 'TextArea' && e.text.includes('Was ist daran'), 30);
  u.text('Das bin ich, ohne meine Erlaubnis.');
  await u.warte(500);
  await u.tipp('Häkchen', (e) => e.text.includes('nach bestem Wissen'));
  await u.warte(400);
  u.bild(name + '-details');
  await u.tipp('Senden', (e) => e.text === 'Senden' && e.typ === 'Button');
  await u.finde('Bestätigung', (e) => e.text.includes('deine Meldung ist angekommen'), 40);
  u.bild(name + '-bestaetigung');
  await u.tipp('Fertig', (e) => e.text === 'Fertig');
  await u.warte(800);
}

(async () => {
  assert.match(process.env.SUPABASE_URL, /127\.0\.0\.1|localhost/);
  const folgte = sql(`select count(*) from public.follows where follower_id='${b}' and followee_id='${a}'`) !== '0';
  try {
    // Eigener Medienbeleg für A (lokal), damit Beitrag und Story ein Bild tragen.
    const pfad = `posts/${a}-ios156-${st}.png`;
    sql(`insert into public.medien_objekte(pfad,owner_id,typ,bytes,sha256) values('${pfad}','${a}','image/png',10,repeat('c',64))`);
    aufraeumen.push(`delete from public.medien_objekte where pfad='${pfad}'`);
    const media = sql(`select public.medien_adresse('${pfad}')`);
    assert.ok(media, 'keine Medienadresse');
    const post = sql(`insert into public.posts(user_id,kind,media_url,description) values('${a}','post','${media}','${T_POST}') returning id`).split('\n')[0];
    aufraeumen.push(`delete from public.posts where id='${post}'`);
    const story = sql(`insert into public.stories(user_id,media_type,media_url,caption,in_videos,in_messenger) values('${a}','image','${media}','iOS Story ${st}',true,true) returning id`).split('\n')[0];
    aufraeumen.push(`delete from public.stories where id='${story}'`);
    if (!folgte) {
      sql(`insert into public.follows(follower_id,followee_id) values('${b}','${a}') on conflict do nothing`);
      aufraeumen.push(`delete from public.follows where follower_id='${b}' and followee_id='${a}'`);
    }
    aufraeumen.unshift(`delete from public.reports where target_id in ('${post}','${story}')`);
    aufraeumen.unshift(`delete from public.notifications where target_id in (select id from public.reports where target_id in ('${post}','${story}'))`);

    await neuStarten();
    await u.finde('Beitrag', (e) => e.text.includes(T_POST), 40);
    const karte = u.elemente().find((e) => e.text && e.text.includes(T_POST));
    // „Mehr“ im Kopf derselben Karte: der nächste über dem Beschreibungstext.
    const mehr = u.elemente().filter((e) => e.text === 'Mehr' && e.f.y < karte.f.y).sort((x, y) => y.f.y - x.f.y)[0];
    assert.ok(mehr, 'Mehr nicht gefunden\n' + u.liste());
    u.axe('touch', '-x', String(Math.round(mehr.f.x + mehr.f.width / 2)), '-y', String(Math.round(mehr.f.y + mehr.f.height / 2)), '--down', '--up', '--delay', '0.12');
    await u.warte(800);
    await u.tipp('Melden', (e) => e.text === 'Melden');
    await u.finde('Beitrag melden', (e) => e.text === 'Beitrag melden', 20);
    ok('Beitrag melden öffnet das Blatt');
    await meldenAbsenden('01-beitrag');
    ok('Beitrag: Grund gewählt, begründet, Eingangsbestätigung im Blatt');
    const z = sql(`select kategorie||'|'||target_type||'|'||ziel_profil from public.reports where reported_by='${b}' and target_id='${post}'`);
    assert.equal(z, `eigenes_gesicht|post|${a}`);
    ok('Beitrag: gespeichert mit eigenes_gesicht, Beitrag, Konto A');

    // Story
    await neuStarten();
    const name = sql(`select name from public.profiles where id='${a}'`).split(' ')[0];
    await u.tipp('Story-Kachel', (e) => e.text === name || e.text.startsWith(name + ','), 40);
    await u.warte(1500);
    const mehrS = u.elemente().filter((e) => e.text === 'Mehr').sort((x, y) => x.f.y - y.f.y)[0];
    assert.ok(mehrS, 'Mehr in Story fehlt\n' + u.liste());
    u.axe('touch', '-x', String(Math.round(mehrS.f.x + mehrS.f.width / 2)), '-y', String(Math.round(mehrS.f.y + mehrS.f.height / 2)), '--down', '--up', '--delay', '0.12');
    await u.warte(800);
    await u.tipp('Story melden', (e) => e.text.includes('Story melden') && e.typ === 'GenericElement');
    await u.finde('Story melden Titel', (e) => e.text === 'Story melden' && e.typ === 'Heading', 20);
    ok('Story melden öffnet das Blatt');
    await meldenAbsenden('02-story');
    const zs = sql(`select kategorie||'|'||target_type from public.reports where reported_by='${b}' and target_id='${story}'`);
    assert.equal(zs, 'eigenes_gesicht|story');
    ok('Story: gespeichert mit eigenes_gesicht');

    // R1/B4 + Bildanhang: Nachrichten im Chat A↔B (lokal angelegt).
    const chat = sql(`insert into public.chats(is_group,created_by) values(false,'${a}') returning id`).split('\n')[0];
    aufraeumen.push(`delete from public.chats where id='${chat}'`);
    aufraeumen.unshift(`delete from public.reports where target_id in (select id from public.messages where chat_id='${chat}')`);
    aufraeumen.unshift(`delete from public.notifications where target_id in (select r.id from public.reports r join public.messages m on m.id=r.target_id where m.chat_id='${chat}')`);
    sql(`insert into public.chat_members(chat_id,user_id) values('${chat}','${a}'),('${chat}','${b}') on conflict do nothing`);
    const T_TXT = `iOS Text ${st}`;
    sql(`insert into public.messages(chat_id,sender_id,text) values('${chat}','${a}','${T_TXT}')`);
    sql(`insert into public.messages(chat_id,sender_id,text,media_url,media_type) values('${chat}','${a}','','${media}','image')`);
    const T_STORY = `iOS Story-Antwort ${st}`;
    sql(`insert into public.messages(chat_id,sender_id,text,reply_to_story) values('${chat}','${a}','${T_STORY}','${story}')`);
    const lang = (e, dy = 0) => u.axe('touch', '-x', String(Math.round(e.f.x + e.f.width / 2)), '-y', String(Math.round(e.f.y + e.f.height / 2 + dy)), '--down', '--up', '--delay', '0.9');
    const chatOeffnen = async () => {
      try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
      u.xcrun('openurl', 'exp://127.0.0.1:8098');
      await u.finde('Leiste', (e) => e.text.endsWith(', Messenger'), 150);
      await u.warte(2500);
      await u.tipp('Messenger', (e) => e.text.endsWith(', Messenger') && e.f.y > 700);
      await u.warte(2000);
      await u.tipp('Chat', (e) => e.text.includes(T_TXT) || (e.text.includes('Henrik Prüfname') && e.f.y > 380), 30);
      await u.warte(2500);
    };
    await chatOeffnen();
    let txt = await u.finde('Textnachricht', (e) => e.text.includes(T_TXT) && e.f.y > 100, 30);
    lang(txt);
    await u.warte(1200);
    await u.tipp('Melden', (e) => /(^|, )Melden\b/.test(e.text) && !e.text.includes('melden') && e.f.y > 580, 30);
    await u.finde('Nachricht melden', (e) => e.text === 'Nachricht melden', 20);
    for (let i = 0; i < 3; i++) { u.scroll(200, 650, 200, 350); await u.warte(600); }
    u.bild('04-textnachricht-melden');
    assert.ok(!u.elemente().some((e) => e.text && e.text.includes('Mein Gesicht ohne')), 'Textnachricht bietet Gesicht-Grund');
    assert.ok(u.elemente().some((e) => e.text && e.text.includes('Private Daten oder Fotos')), 'übrige Gründe fehlen');
    ok('Textnachricht: Gesicht-Grund fehlt, übrige Gründe da');
    await chatOeffnen();
    const sa = await u.finde('Story-Antwort', (e) => e.text.includes(T_STORY) && e.f.y > 100, 30);
    lang(sa);
    await u.warte(1200);
    await u.tipp('Melden', (e) => /(^|, )Melden\b/.test(e.text) && !e.text.includes('melden') && e.f.y > 580, 30);
    await u.finde('Nachricht melden', (e) => e.text === 'Nachricht melden', 20);
    for (let i = 0; i < 3; i++) { u.scroll(200, 650, 200, 350); await u.warte(600); }
    u.bild('04b-storyantwort-melden');
    assert.ok(!u.elemente().some((e) => e.text && e.text.includes('Mein Gesicht ohne')), 'Story-Antwort bietet Gesicht-Grund');
    assert.ok(u.elemente().some((e) => e.text && e.text.includes('Private Daten oder Fotos')), 'übrige Gründe fehlen');
    ok('Antwort auf eine Story: Gesicht-Grund fehlt (gemeldet wird die Antwort)');
    await chatOeffnen();
    txt = await u.finde('Textnachricht', (e) => e.text.includes(T_TXT) && e.f.y > 100, 30);
    lang(txt, 110);
    await u.warte(1200);
    u.bild('05-bild-langdruck');
    await u.tipp('Melden', (e) => /(^|, )Melden\b/.test(e.text) && !e.text.includes('melden') && e.f.y > 580, 30);
    await u.finde('Nachricht melden', (e) => e.text === 'Nachricht melden', 20);
    ok('Langes Drücken auf den Bildanhang öffnet das Menü mit Melden');
    await meldenAbsenden('06-bildnachricht');
    const zm = sql(`select r.kategorie||'|'||r.target_type||'|'||r.ziel_profil from public.reports r join public.messages m on m.id=r.target_id where r.reported_by='${b}' and m.chat_id='${chat}'`);
    assert.equal(zm, `eigenes_gesicht|message|${a}`);
    ok('Bildnachricht gemeldet mit eigenes_gesicht');

    // Meine Meldungen
    try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
    await neuStarten();
    await u.tipp('Einstellungen', (e) => e.text.endsWith(', Einstellungen') || e.text === 'Einstellungen', 40);
    await u.warte(1500);
    for (let i = 0; i < 60 && !u.elemente().some((e) => e.text === 'Meine Meldungen' && e.f.y > 150 && e.f.y < 700); i++) {
      // Kleine, langsame Schritte: ein Wischer mit Schwung sprang über den Eintrag.
      u.axe('swipe', '--start-x', '200', '--start-y', '600', '--end-x', '200', '--end-y', '500', '--duration', '1.0');
      await u.warte(900);
    }
    await u.warte(1200);
    await u.tipp('Meine Meldungen', (e) => (e.text === 'Meine Meldungen' || e.text.startsWith('Meine Meldungen,')) && e.f.y < 720);
    await u.finde('Eintrag', (e) => e.text.includes(`Beitrag · ${GRUND}`), 30);
    await u.warte(1200);
    u.bild('03-meine-meldungen');
    assert.ok(u.elemente().some((e) => e.text.includes(`Story · ${GRUND}`)), 'Story-Eintrag fehlt');
    ok('Meine Meldungen nach Neustart: Beitrag · und Story · Mein Gesicht ohne Erlaubnis');
    const glocke = sql(`select count(*) from public.notifications where user_id='${b}' and art='system' and target_id in (select id from public.reports where reported_by='${b}' and (target_id in ('${post}','${story}') or target_id in (select id from public.messages where chat_id='${chat}')))`);
    assert.equal(glocke, '3');
    ok('Eingangsbestätigung je Meldung als Mitteilung (3)');
  } finally {
    for (const s of aufraeumen) {
      try { sql(s); } catch (e) { console.error('Aufräumen', s, e.message); }
    }
  }
  console.log(`${n}/${GESAMT} iOS-Prüfungen`);
  if (n !== GESAMT) process.exitCode = 1;
})().catch((e) => {
  console.error('FEHL', e.message);
  console.log(`${n}/${GESAMT} iOS-Prüfungen`);
  process.exitCode = 1;
});
