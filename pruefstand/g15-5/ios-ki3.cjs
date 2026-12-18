/**
 * G15-5 iOS, Runde-2-Korrekturen (eigenes Prüfgerät, Zweitkonto B, LOKAL):
 * Ortsfoto fragt sichtbar nach der Herkunft, Moderation bestätigt ein
 * Autorenlabel, Story aus Beitrag verweist auf ihn (Label abgeleitet).
 * Start: scripts/lokale-supabase/pruefen-lokal.sh -- node ../pruefstand/g15-5/ios-ki3.cjs
 */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const u = require('./ios-ui.cjs');
const { createClient } = require('../../app/node_modules/@supabase/supabase-js');
const { konten } = require('../../app/test/_kontenpool');
const T = require('../../app/test/_testpasswoerter');
const k = konten();
const st = Date.now().toString(36);
const T_KI = `iOS3 KI ${st}`;
let n = 0;
const GESAMT = 6;
const ok = (t) => console.log(`OK ${++n} · ${t}`);
const posts = [], storys = [];
let vorher = null;
const start = new Date().toISOString();
const sql = (b) => {
  const db = execFileSync('docker', ['ps', '--format', '{{.Names}}']).toString().split('\n').find((x) => x.startsWith('supabase_db_'));
  return execFileSync('docker', ['exec', db, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-tAqc', b]).toString().trim();
};
const alle = () => u.elemente().filter((e) => e.text);
const tippXY = (x, y) => u.axe('touch', '-x', String(Math.round(x)), '-y', String(Math.round(y)), '--down', '--up', '--delay', '0.12');
const einfuegen = async (w) => {
  execFileSync('xcrun', ['simctl', 'pbcopy', u.id], { input: w });
  await u.warte(300);
  u.axe('key-combo', '--modifiers', '227', '--key', '25');
  await u.warte(1500);
};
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
async function suche(wort) {
  tippXY(150, 785);
  await u.warte(1500);
  await u.tipp('Suche', (e) => e.text === 'Suche' && e.f.y < 120);
  await u.warte(1000);
  await u.tipp('Suchfeld', (e) => e.typ === 'TextField');
  await einfuegen(wort);
  await u.warte(2000);
}

(async () => {
  assert.match(process.env.SUPABASE_URL, /127\.0\.0\.1|localhost/);
  const A = await client(k.pruef, T.PRUEFKONTO_PASS);
  const B = await client(k.partner, T.TESTKONTO_PASS);
  try {
    // 1) Moderation bestätigt Autorenlabel
    const p = await A.from('posts').insert({ user_id: k.pruefId, kind: 'post', description: T_KI, ki_generiert: true }).select('id').single();
    if (p.error) throw p.error;
    posts.push(p.data.id);
    vorher = sql(`select (exists(select 1 from public.moderatoren where user_id='${k.partnerId}'))::text||'|'||coalesce((select geburtsdatum::text from public.profiles where id='${k.partnerId}'),'')`);
    sql(`insert into public.moderatoren(user_id) values('${k.partnerId}') on conflict do nothing;update public.profiles set geburtsdatum='1990-01-01' where id='${k.partnerId}' and geburtsdatum is null;`);
    await neuStarten();
    await suche('prueflauf');
    await u.tipp('@prueflauf', (e) => /(^|, )@prueflauf(,|$)/.test(e.text));
    await u.warte(3500);
    const kachel = alle().find((e) => e.typ === 'Group' && e.text === 'KI-generiert');
    tippXY(kachel.f.x + 30, kachel.f.y + 30);
    await u.warte(3500);
    await u.tipp('Mehr', (e) => e.text === 'Mehr');
    await u.warte(2000);
    u.bild('30-b-moderation-bestaetigen');
    await u.tipp('bestätigen', (e) => /^Moderation: KI-Label bestätigen/.test(e.text));
    await u.warte(3000);
    assert.equal(sql(`select ki_von from public.posts where id='${posts[0]}'`), 'moderation'); ok('iOS: Moderation bestätigt Autorenlabel');
    const weg = await A.rpc('ki_kennzeichnung_setzen', { p_beitrag: posts[0], p_ki: false });
    assert.match(weg.error?.message || '', /Moderation/); ok('Autor kann bestätigtes Label nicht entfernen');

    // 2) Ortsfoto mit sichtbarer Auswahl
    await neuStarten();
    await suche('Zugspitze');
    await u.tipp('Standort Zugspitze', (e) => /, Zugspitze, .*Beiträge$/.test(e.text));
    await u.warte(2500);
    await u.tipp('Ortsname', (e) => e.text === 'Zugspitze' && e.f.y > 100);
    await u.warte(2500);
    // Der schwebende Expo-Go-Knopf (Zahnrad) liegt genau über dem Plus — wegschieben.
    if (alle().some((e) => e.text === 'gearshape.fill' && e.f.y < 120)) {
      u.axe('drag', '--start-x', '365', '--start-y', '87', '--end-x', '365', '--end-y', '620', '--duration', '1.2');
      await u.warte(1200);
    }
    await u.tipp('Foto hinzufügen', (e) => e.text === 'Foto hinzufügen');
    await u.warte(3000);
    await u.tipp('Galerie', (e) => e.text === 'Aus der Galerie wählen');
    await u.warte(5000);
    tippXY(201, 216);
    await u.warte(4000);
    tippXY(370, 803);
    await u.warte(4000);
    u.bild('31-b-ortsfoto-frage');
    const frage = alle().some((e) => /Mit KI erstellt oder verändert/.test(e.text));
    assert.ok(frage, 'Herkunftsfrage nicht sichtbar'); ok('iOS: Ortsfoto zeigt die Herkunftsfrage');
    await u.tipp('Ja', (e) => /Ja, als KI-generiert kennzeichnen/.test(e.text));
    await u.warte(12000);
    const ort = sql(`select id||'|'||ki_generiert from public.posts where user_id='${k.partnerId}' and description='Aufnahme an diesem Ort' and created_at>'${start}' order by created_at desc limit 1`);
    const [ortId, ortKi] = ort.split('|');
    if (ortId) posts.push(ortId);
    assert.equal(ortKi, 'true'); ok('iOS: Ortsfoto mit KI-Label gespeichert');

    // 3) Story aus diesem Beitrag
    await neuStarten();
    tippXY(150, 785);
    await u.warte(1500);
    await u.tipp('Profil', (e) => e.text === 'Profil' && e.f.y < 120);
    await u.warte(3000);
    await u.tipp('Beitrag 1', (e) => e.text === 'Beitrag 1 öffnen');
    await u.warte(3500);
    await u.tipp('Mehr', (e) => e.text === 'Mehr');
    await u.warte(1500);
    await u.tipp('Story', (e) => /Zu Story hinzufügen/.test(e.text));
    await u.warte(4000);
    const s = sql(`select id||'|'||coalesce(ki_beitrag::text,'')||'|'||ki_generiert from public.stories where user_id='${k.partnerId}' and created_at>'${start}' order by created_at desc limit 1`);
    const [sId, sBezug, sKi] = s.split('|');
    if (sId) storys.push(sId);
    assert.ok(sBezug === ortId && sKi === 'true', s); ok('iOS: Story verweist auf Beitrag, Label abgeleitet');
    await neuStarten();
    tippXY(150, 785);
    await u.warte(2500);
    const eig = await u.finde('Deine Story', (e) => /Deine Story$/.test(e.text) && e.f.y < 260, 30);
    tippXY(eig.f.x + eig.f.width / 2, eig.f.y + 30);
    await u.warte(3000);
    u.bild('32-b-story-aus-beitrag');
    assert.ok(alle().some((e) => /^KI-generiert/.test(e.text))); ok('iOS: Story-Betrachter zeigt das Label');
    tippXY(26, 72);
  } finally {
    if (vorher) {
      const [warMod, geb] = vorher.split('|');
      if (warMod !== 'true') sql(`delete from public.moderatoren where user_id='${k.partnerId}'`);
      if (!geb) sql(`update public.profiles set geburtsdatum=null where id='${k.partnerId}'`);
    }
    if (storys.length) sql(`delete from public.stories where id in (${storys.map((x) => `'${x}'`).join(',')})`);
    if (posts.length) sql(`delete from public.posts where id in (${posts.map((x) => `'${x}'`).join(',')})`);
    console.log(`G15-5 iOS R2: ${n}/${GESAMT}`);
    if (n !== GESAMT) process.exitCode = 1;
  }
})().catch((e) => { console.error(e.message.slice(0, 2500)); process.exitCode = 1; });
