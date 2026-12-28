/** OF Allein 14 am Gerät, lokale Supabase, Prüfplatz 1: im Unterthema planen, ansehen, ändern, zustellen bei beendeter App, gescheitert, löschen. PLATTFORM=ios|android NUR=… */
const { execFileSync } = require('node:child_process');
process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs');
const { PLAETZE } = require('../../app/test/_kontenpool'); // Beide Geräte laufen zugleich, darum je ein eigener Platz.
const P = PLAETZE[G.ANDROID ? 2 : 1], ICH = P.pruefId, DU = P.partnerId;
const n0 = G.ANDROID ? '2' : '1', C = `14140000-0000-4000-8000-00000000000${n0}`, K = `14140000-0000-4000-8000-00000000001${n0}`;
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
const plan = () => sql(`select text || '|' || extract(epoch from faellig)::bigint || '|' || version from intern.geplante_kanalnachrichten where channel_id='${K}'`);
const zahl = () => sql(`select count(*) from community_channel_messages where channel_id='${K}'`);
const weg = () => sql(`delete from communities where id='${C}'`);
const bestand = () => { weg(); sql(`insert into communities(id,name,visibility,created_by) values('${C}','AA Plan Community','public','${DU}');
  insert into community_members(community_id,user_id) values('${C}','${ICH}'),('${C}','${DU}') on conflict do nothing;
  insert into community_channels(id,community_id,slug,name) values('${K}','${C}','plaene','plaene');`); };
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(1200); } };
const communityAuf = async () => { await G.oeffnen(); await G.finde('bereich-communities', 30000); await zahnrad(); await G.tipp('bereich-communities'); await G.warte(1500); await G.rolle('community-' + C); await G.tipp('community-' + C); await G.finde('unterthema-' + K); await G.warte(800); };
const kanalAuf = async () => { await communityAuf(); await G.tipp('unterthema-' + K); await G.finde('chat-eingabe'); await G.warte(1500); };
const appZu = () => { if (G.ANDROID) G.adb('shell', 'am', 'force-stop', 'host.exp.exponent'); else G.tue('xcrun', ['simctl', 'terminate', G.SIM, 'host.exp.Exponent']); };
const tastaturZu = async () => { if (G.ANDROID && /mInputShown=true/.test(G.adb('shell', 'dumpsys', 'input_method'))) { G.adb('shell', 'input', 'keyevent', '4'); await G.warte(900); } };
const speichern = async () => { await G.tipp('geplant-speichern'); if (await G.finde('geplant-speichern', 1500)) await G.tipp('geplant-speichern', 2000).catch(() => {}); };
/** Walze antippen, bis die Anzeige stimmt; höchstens zwei Zeilen je Tipp, wie ein Finger. */
async function drehe(teil, soll, n) {
  for (let i = 0; i < 45; i++) {
    const uhr = (await G.finde('senden-uhr')).text.match(/(\d\d):(\d\d)/), ist = Number(uhr[teil === 'std' ? 1 : 2]); if (ist === soll) return;
    let w8 = soll - ist; if (teil === 'std' && Math.abs(w8) > n / 2) w8 = -Math.sign(w8); w8 = Math.max(-2, Math.min(2, w8));
    const w = await G.finde('senden-walze-' + teil); G.punkt(w.x + w.b / 2, w.y + w.h / 2 + (w.h / 5) * w8); await G.warte(650);
  }
  throw new Error('Walze ' + teil + ' erreicht ' + soll + ' nicht');
}
let ziel;
const W = {
  async planen() {
    await kanalAuf(); await G.tipp('chat-eingabe'); await G.schreibe('plan im kanal'); await tastaturZu();
    await G.tipp('chat-anhang'); await G.finde('anhang-planen'); await G.warte(600); G.bild('menue'); await G.tipp('anhang-planen'); await G.finde('geplant-text'); await G.warte(800); G.bild('planen');
    pruefe('Entwurf steht im Blatt', (await G.finde('geplant-text')).text.includes('plan im kanal'), G.liste());
    await speichern(); pruefe('Leiste im Unterthema', !!(await G.finde('chat-geplant', 15000)), G.liste()); await G.warte(1200); G.bild('leiste'); pruefe('Plan gespeichert, noch nichts gesendet', /^plan im kanal\|/.test(plan()) && zahl() === '0', plan());
  },
  async aendern() {
    await kanalAuf(); await G.tipp('chat-geplant', 15000); pruefe('Nach Neustart lesbar', !!(await G.finde(G.enthaelt('plan im kanal'))), G.liste()); G.bild('liste');
    await G.tipp('geplant-aendern'); await G.tipp('senden-uhr'); await G.finde('senden-walze-min'); await G.warte(500);
    ziel = new Date(Date.now() + 150000); ziel.setSeconds(0, 0); await drehe('std', ziel.getHours(), 24); await drehe('min', ziel.getMinutes(), 60);
    // Zog sich das Drehen hin, nur die Minuten nachstellen.
    if (ziel - Date.now() < 25000) { ziel = new Date(Math.ceil((Date.now() + 45000) / 60000) * 60000); await drehe('std', ziel.getHours(), 24); await drehe('min', ziel.getMinutes(), 60); }
    if (!/Heute/.test((await G.finde('geplant-wann')).text)) { await G.tipp('senden-tag'); await G.tipp('tag-' + ziel.getDate()); }
    G.bild('aendern'); await G.tipp('geplant-speichern'); await G.finde('geplant-aendern', 15000); const z = plan().split('|'); pruefe('Neue Zeit gespeichert', z[1] === String(ziel / 1000) && z[2] === '2', z + ' ' + ziel.toISOString());
  },
  async zustellung() {
    if (!ziel) throw new Error('kein Zeitpunkt: „aendern“ lief nicht durch');
    appZu(); pruefe('Vorher keine Nachricht', zahl() === '0'); await bis(() => zahl() !== '0', ziel - Date.now() + 20000);
    const [n, v] = sql(`select count(*), max(extract(epoch from created_at)) from community_channel_messages where channel_id='${K}'`).split('|'); pruefe('App beendet: pünktlich genau eine', n === '1' && Math.abs(v - ziel / 1000) < 5, `${n} ${v} ${ziel / 1000}`);
    await kanalAuf(); pruefe('Danach im Verlauf, Leiste weg', !!(await G.finde(G.enthaelt('plan im kanal'))) && !(await G.finde('chat-geplant', 1500)), G.liste()); G.bild('zugestellt');
  },
  async gescheitert() {
    sql(`delete from intern.geplante_kanalnachrichten where channel_id='${K}'; insert into intern.geplante_kanalnachrichten(sender_id,id,channel_id,faellig,text,zustand,grund) values('${ICH}',gen_random_uuid(),'${K}',now() - interval '1 hour','kam nicht an','gescheitert','kanal')`);
    await communityAuf(); pruefe('Zeichen am Unterthema', !!(await G.finde(G.ANDROID ? 'unterthema-geplant-offen' : (e) => e.id === 'unterthema-geplant-offen' || (e.id === 'unterthema-' + K && /nicht gesendet/.test(e.text)), 8000)), G.liste()); G.bild('unterthemen');
    await G.tipp('unterthema-' + K); await G.tipp('chat-geplant', 15000); pruefe('Satz im Blatt', !!(await G.finde(G.enthaelt('In diesem Unterthema'))), G.liste()); await G.warte(500); G.bild('gescheitert');
  },
  async loeschen() {
    if (!(await G.finde('geplant-loeschen', 1500))) { sql(`insert into intern.geplante_kanalnachrichten(sender_id,id,channel_id,faellig,text) values('${ICH}',gen_random_uuid(),'${K}',now() + interval '1 day','doch nicht')`); await kanalAuf(); await G.tipp('chat-geplant', 15000); }
    await G.tipp('geplant-loeschen'); await G.finde('geplant-loeschen-ja'); await G.warte(500); G.bild('loeschen'); await G.tipp('geplant-loeschen-ja');
    pruefe('Gelöscht, Liste leer', !!(await G.finde('geplant-leer')) && plan() === '', plan()); await G.tipp('blatt-zurueck'); await G.warte(1200); G.bild('leer');
    pruefe('App nimmt danach Tipps an', !!(await G.tipp('chat-anhang')) && !!(await G.finde('anhang-planen')));
  },
};
(async () => {
  process.on('exit', weg); for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(143));
  bestand(); await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(P.pruef, pw.PRUEFKONTO_PASS);
  for (const n of (process.env.NUR || 'planen,aendern,zustellung,gescheitert,loeschen').split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message).slice(0, 2000)); G.bild('abbruch-' + n); } }
  weg(); console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2000)); G.bild('abbruch'); process.exitCode = 2; });
