/** Kleines Offenes Feedback Kasten 1 am iPhone-Simulator, lokale Supabase, Prüfplatz 2. NUR=instants,profil,anfrage,meldung */
process.env.EXPO_PORT ||= '8141'; process.env.BILD_ORDNER ||= __dirname;
const { execFileSync } = require('node:child_process'), { randomUUID } = require('node:crypto');
const G = require('../m23-14/geraet.cjs');
const P = require('../../app/test/_kontenpool').konten(), ICH = P.pruefId, DU = P.partnerId;
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(300); } };
const wie = (w) => fetch('http://127.0.0.1:54341/__wie/' + w);
/** Fehlen zählt nur, wenn der Anker in derselben Ansicht steht. */
const ohne = (t, anker) => { try { const e = G.elemente(); return e.some((x) => x.id === anker) && !e.some((x) => x.text === t); } catch { return false; } };
const zahnrad = async () => { const z = await G.finde('gearshape.fill', 1500); if (z) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '40', '--end-y', '600', '--duration', '1.2'); await G.warte(1000); } };
const auf = async () => { await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); };
const frueher = () => sql(`delete from chats c where not c.is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id='${DU}')`);
const neu = () => { const c = randomUUID(); sql(`insert into chats(id,is_group,bereich,created_by) values('${c}',false,'messenger','${DU}'); insert into chat_members(chat_id,user_id) values('${c}','${DU}'),('${c}','${ICH}'); insert into messages(chat_id,sender_id,text) values('${c}','${DU}','Hallo, kennen wir uns?')`); sql(`update chats set anfrage_zustand='wartet', anfrage_von='${DU}' where id='${c}'`); return c; };
const zustand = (c) => sql(`select anfrage_zustand from chats where id='${c}'`);
const W = {
  async instants() {
    await wie('warten'); await auf(); await G.tipp('bereich-messenger'); const vor = await G.finde('instants-filter', 20000); await G.warte(1500);
    pruefe('Vorher ist die Storyleiste leer', !G.elemente().some((e) => e.id.startsWith('story-'))); G.bild('instants-vorher');
    await wie('gut'); pruefe('Storys kommen', !!(await G.finde((e) => e.id.startsWith('story-'), 20000)), G.liste()); await G.warte(1200);
    const nach = await G.finde('instants-filter'); G.bild('instants-nachher');
    pruefe('Der Knopf bleibt stehen', vor && nach && Math.abs(vor.y - nach.y) < 1 && Math.abs(vor.h - nach.h) < 1, `${vor?.y}/${vor?.h} → ${nach?.y}/${nach?.h}`); console.log(`     y ${vor?.y} → ${nach?.y}`);
  },
  async profil() {
    for (const b of ['videos', 'communities']) {
      const hin = async () => { await auf(); await G.tipp('bereich-' + b, 20000); await G.tipp('ansicht-profile', 20000); };
      await wie('warten'); await hin(); pruefe(b + ': Ladehinweis', !!(await G.finde('eigenes-profil-laedt', 6000)), G.liste()); G.bild('profil-laedt-' + b);
      await wie('kaputt'); await hin(); pruefe(b + ': nach Fehler „Erneut versuchen“', !!(await G.finde('eigenes-profil-nochmal', 20000)), G.liste()); G.bild('profil-fehler-' + b);
      await wie('gut'); await G.tipp('eigenes-profil-nochmal'); pruefe(b + ': danach steht das Profil da', !!(await G.finde('profil-einstellungen', 20000)) && !(await G.finde('eigenes-profil-nochmal', 800)), G.liste()); G.bild('profil-da-' + b);
    }
  },
  async anfrage() {
    const hin = async (c) => { await auf(); await G.tipp('bereich-messenger'); await G.tipp('chat-' + c, 30000); if (!(await G.finde(G.mit('Annehmen'), 15000))) throw new Error('Anfrage fehlt\n' + G.liste()); };
    frueher(); let c = neu(); await hin(c); await G.warte(12000);
    pruefe('Gegenprobe: ohne Antwort bleibt die Frage stehen', zustand(c) === 'wartet' && !!(await G.finde(G.mit('Annehmen'), 800)) && !!(await G.finde(G.mit('Ablehnen'), 800))); G.bild('anfrage-offen');
    await G.tipp('chat-eingabe'); await G.schreibe('ja vom training'); await G.tipp('chat-senden');
    pruefe('Antwort nimmt in der Datenbank an', !!(await bis(() => zustand(c) === 'angenommen')), zustand(c)); const t = Date.now();
    pruefe('Danach sind die Knöpfe ohne Neuladen weg', !!(await bis(() => ohne('Annehmen', 'chat-eingabe') && ohne('Ablehnen', 'chat-eingabe'), 15000)), G.liste()); console.log(`     nach ${Date.now() - t} ms`); G.bild('anfrage-beantwortet');
    frueher(); c = neu(); await hin(c); await G.warte(3000); sql(`update chats set anfrage_zustand='angenommen' where id='${c}'`);
    pruefe('Annahme auf einem anderen Gerät kommt an', !!(await bis(() => ohne('Annehmen', 'chat-eingabe'), 15000)), G.liste());
  },
  async meldung() {
    await auf(); await G.tipp('bereich-videos'); await G.tipp('ansicht-profile', 20000); const z = await G.finde((e) => /Beiträge/.test(e.text) && e.b < 200, 20000); if (!z) throw new Error('Zahl fehlt\n' + G.liste());
    const tipp = () => G.punkt(z.x + z.b / 2, z.y + z.h / 2), steht = () => G.elemente().some((e) => /Deine Beiträge stehen darunter/.test(e.text));
    tipp(); const a = Date.now(); await G.warte(1300); tipp(); const t = Date.now(); let zuletzt = 0, weg = 0;
    while (Date.now() - t < 6000 && !weg) { const v = Date.now() - t, da = steht(); if (da) zuletzt = v; else weg = Date.now() - t; if (da && v > 900 && v < 1500) G.bild('meldung'); }
    console.log(`     zweiter Tipp ${t - a} ms nach dem ersten, zuletzt gesehen ab ${zuletzt} ms, weg bis ${weg} ms`);
    pruefe('Zweiter Tipp fiel in die erste Meldung', t - a < 2100, t - a); pruefe('Zweite Meldung steht länger als die Restzeit der ersten', zuletzt > 2000 - (t - a) + 500, zuletzt); pruefe('Danach ist sie weg', weg > 0);
  },
};
(async () => {
  process.on('exit', () => frueher()); for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(143));
  await wie('gut'); frueher(); await G.oeffnen(); await G.anmelden(P.pruef, require('../../app/test/_testpasswoerter').PRUEFKONTO_PASS);
  for (const n of (process.env.NUR || 'instants,profil,anfrage,meldung').split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message).slice(0, 2500)); G.bild('abbruch-' + n); } await wie('gut'); }
  console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); G.bild('abbruch'); process.exitCode = 2; });
