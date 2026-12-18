/**
 * G15-5 iOS, Runde-1-Korrekturen (eigenes Prüfgerät, Zweitkonto B angemeldet,
 * LOKALE Supabase): geteilte Community-Karte je Beitrag, Moderationsoption
 * (B lokal Moderator), Story-Betrachter mit KI-Label.
 * Start: scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/g15-5/ios-ki2.cjs
 */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const u = require('./ios-ui.cjs');
const { createClient } = require('../../app/node_modules/@supabase/supabase-js');
const { konten } = require('../../app/test/_kontenpool');
const T = require('../../app/test/_testpasswoerter');
const k = konten();
const st = Date.now().toString(36);
const T_KI = `iOS2 KI ${st}`;
const T_VGL = `iOS2 Vergleich ${st}`;
const KANAL = '55555555-a11e-4d1a-8000-000000000001';
let n = 0;
const GESAMT = 7;
const ok = (t) => console.log(`OK ${++n} · ${t}`);
const posts = [], msgs = [], storys = [];
let vorher = null; // R2/6: Ausgangszustand Moderator/Geburtsdatum
const sql = (b) => {
  const db = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((x) => x.startsWith('supabase_db_'));
  return execFileSync('docker', ['exec', db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAqc', b]).toString();
};
const alle = () => u.elemente().filter((e) => e.text);
const tippXY = (x, y) => u.axe('touch', '-x', String(Math.round(x)), '-y', String(Math.round(y)), '--down', '--up', '--delay', '0.12');
async function client(mail, pass) {
  const c = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: mail, password: pass });
  if (error) throw error;
  return c;
}
async function neuStarten() {
  try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {}
  u.xcrun('openurl', 'exp://127.0.0.1:8096');
  await u.finde('Leiste', (e) => e.text.endsWith(', Videos') && e.f.y > 700, 120);
  await u.warte(3000);
}

(async () => {
  assert.match(process.env.SUPABASE_URL, /127\.0\.0\.1|localhost/);
  const A = await client(k.pruef, T.PRUEFKONTO_PASS);
  const B = await client(k.partner, T.TESTKONTO_PASS);
  try {
    const media = sql(`select media_url from public.posts where user_id='${k.partnerId}' and media_url is not null order by created_at desc limit 1`).trim();
    for (const [t, ki] of [[T_VGL, false], [T_KI, true]]) {
      const { data, error } = await A.from('posts').insert({ user_id: k.pruefId, kind: 'post', description: t, ki_generiert: ki }).select('id').single();
      if (error) throw error;
      posts.push(data.id);
      const m = await A.from('community_channel_messages').insert({ channel_id: KANAL, sender_id: k.pruefId, text: '', shared_post_id: data.id }).select('id').single();
      if (m.error) throw m.error;
      msgs.push(m.data.id);
    }

    // 1) Geteilte Karte im Community-Chat (B)
    await neuStarten();
    tippXY(250, 785);
    await u.warte(2000);
    await u.tipp('Design Systeme', (e) => e.text.includes('Design Systeme') && e.f.y > 100);
    await u.warte(2500);
    await u.tipp('Allgemein', (e) => /Allgemein/.test(e.text) && e.f.y > 100);
    await u.warte(4000);
    u.bild('20-b-community-geteilt');
    const karten = alle().filter((e) => /^Geteilter Beitrag/.test(e.text));
    const kiK = karten.filter((e) => e.text.includes(T_KI));
    const vK = karten.filter((e) => e.text.includes(T_VGL));
    console.log(karten.map((e) => e.text).join('\n'));
    assert.ok(kiK.length >= 1 && kiK.every((e) => e.text.includes('KI-generiert'))); ok('Geteilte KI-Karte trägt „KI-generiert“');
    assert.ok(vK.length >= 1 && vK.every((e) => !e.text.includes('KI-generiert'))); ok('Geteilte Vergleichskarte ohne Label');

    // 2) Moderation (B lokal Moderator) am Vergleichsbeitrag
    vorher = sql(`select (exists(select 1 from public.moderatoren where user_id='${k.partnerId}'))::text||'|'||coalesce((select geburtsdatum::text from public.profiles where id='${k.partnerId}'),'')`).trim();
    sql(`insert into public.moderatoren(user_id) values('${k.partnerId}') on conflict do nothing;update public.profiles set geburtsdatum='1990-01-01' where id='${k.partnerId}' and geburtsdatum is null;`);
    assert.equal((await B.rpc('ist_moderator')).data, true); ok('B lokal Moderator');
    // Karte öffnen → Einzelansicht des Vergleichsbeitrags
    const vk = vK[vK.length - 1];
    tippXY(vk.f.x + vk.f.width / 2, vk.f.y + Math.min(vk.f.height / 2, 120));
    await u.warte(4000);
    await u.tipp('Mehr', (e) => e.text === 'Mehr');
    await u.warte(2000);
    u.bild('21-b-moderation-option');
    await u.tipp('Moderation', (e) => /^Moderation: als KI-generiert kennzeichnen/.test(e.text));
    await u.warte(3000);
    u.bild('22-b-nach-moderation');
    const [z] = sql(`select ki_generiert||'|'||coalesce(ki_von,'') from public.posts where id='${posts[0]}'`).trim().split('\n');
    assert.equal(z, 'true|moderation'); ok('Moderation über iOS-Oberfläche gesetzt');
    assert.ok(alle().some((e) => /^KI-generiert\. Dieser Beitrag/.test(e.text))); ok('Einzelansicht zeigt danach das Label');

    // 3) Story mit KI-Label (B, eigene Story aus KI-Beitrag)
    const s = await B.from('stories').insert({ user_id: k.partnerId, media_url: media || null, media_type: 'image', caption: '', in_videos: true, in_messenger: true, ki_generiert: true }).select('id').single();
    if (s.error) throw s.error;
    storys.push(s.data.id);
    await neuStarten();
    tippXY(150, 785);
    await u.warte(2500);
    const eig = await u.finde('Deine Story', (e) => /Deine Story$/.test(e.text) && e.f.y < 260, 30);
    tippXY(eig.f.x + eig.f.width / 2, eig.f.y + 30);
    await u.warte(3000);
    u.bild('23-b-story-ki');
    assert.ok(alle().some((e) => /^KI-generiert/.test(e.text))); ok('Story-Betrachter zeigt „KI-generiert“');
    tippXY(26, 72);
    await u.warte(800);
    ok('Ablauf vollständig');
  } finally {
    if (vorher) {
      const [warMod, geb] = vorher.split('|');
      if (warMod !== 'true') sql(`delete from public.moderatoren where user_id='${k.partnerId}'`);
      if (!geb) sql(`update public.profiles set geburtsdatum=null where id='${k.partnerId}'`);
    }
    if (storys.length) await B.from('stories').delete().in('id', storys);
    // Als postgres: die eigene Löschregel der Kanalnachrichten greift hier nicht zuverlässig.
    if (msgs.length) sql(`delete from public.community_channel_messages where id in (${msgs.map((x) => `'${x}'`).join(',')})`);
    if (posts.length) sql(`delete from public.posts where id in (${posts.map((x) => `'${x}'`).join(',')})`);
    console.log(`G15-5 iOS R1: ${n}/${GESAMT}`);
    if (n !== GESAMT) process.exitCode = 1;
  }
})().catch((e) => { console.error(e.message.slice(0, 2500)); process.exitCode = 1; });
