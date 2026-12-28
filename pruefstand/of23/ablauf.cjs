/** OF Allein 23 am Gerät, lokale Supabase mit Schema 200: Reagieren, Bearbeiten, Zurücknehmen und Antworten im Unterthema. Das zweite Konto handelt mit eigenen Rechten in der Datenbank. */
const { execFileSync } = require('node:child_process');
process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs');
const { konten } = require('../../app/test/_kontenpool');
const P = konten(), ICH = P.pruefId, DU = P.partnerId;
const u = (n) => `23230000-0000-4000-8000-0000000${P.platz}00${String(n).padStart(2, '0')}`;
const COMM = u(1), KANAL = u(2), FREMD = u(3), EIGEN = u(4), ORTN = u(5), ORT = u(6);
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 1200)}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
const partner = (befehl) => sql(`begin; select set_config('request.jwt.claims', '{"sub":"${DU}","role":"authenticated"}', true); set local role authenticated; ${befehl}; commit`);
const weg = () => sql(`delete from communities where id='${COMM}'; delete from places where id='${ORT}'`);
const bestand = () => { weg(); sql(`insert into places(id,name) values('${ORT}','OF23 Ort');
  insert into communities(id,name,visibility,created_by) values('${COMM}','AA Community 23','public','${DU}');
  insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing;
  insert into community_channels(id,community_id,slug,name) values('${KANAL}','${COMM}','runde','runde');
  insert into community_channel_messages(id,channel_id,sender_id,text,place_id,created_at) values('${FREMD}','${KANAL}','${DU}','Text vom Partner',null,now()-interval '3 minutes'),('${EIGEN}','${KANAL}','${ICH}','eigener satz',null,now()-interval '2 minutes'),('${ORTN}','${KANAL}','${ICH}','','${ORT}',now()-interval '1 minute')`); };
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(700); } };
const kanalAuf = async () => { await G.oeffnen(); await G.finde('bereich-communities', 30000); await zahnrad(); await G.tipp('bereich-communities'); await G.warte(1300); await G.rolle('community-' + COMM); await G.tipp('community-' + COMM); await G.tipp('unterthema-' + KANAL, 15000); await G.finde('chat-eingabe', 15000); await G.warte(1800); };
const lang = async (was) => { const e = await G.finde(was); if (!e) throw new Error('fehlt\n' + G.liste()); const x = String(Math.round(e.x + e.b / 2)), y = String(Math.round(e.y + e.h / 2)); if (G.ANDROID) G.adb('shell', 'input', 'swipe', x, y, x, y, '900'); else G.axe('touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.9'); await G.warte(1000); };
const sieht = async (t, ms = 9000) => !!(await G.finde(G.enthaelt(t), ms));
const reaktion = () => sql(`select emoji from kanalnachricht_reaktionen where message_id='${FREMD}' and user_id='${ICH}'`);
const W = {
  async kanal() {
    await kanalAuf();
    await lang(G.enthaelt('Text vom Partner')); G.bild('menue'); pruefe('Fremde Nachricht: kein Bearbeiten, aber Melden', !(await sieht('Bearbeiten', 800)) && (await sieht('Melden')));
    await G.tipp(G.enthaelt('👍')); pruefe('Reaktion gespeichert', !!(await bis(() => reaktion() === '👍')));
    partner(`insert into kanalnachricht_reaktionen(message_id,user_id,emoji) values('${FREMD}','${DU}','👍')`); await G.warte(5000); G.bild('reaktion');
    await lang(G.enthaelt('Text vom Partner')); await G.tipp(G.enthaelt('😂')); pruefe('Reaktion gewechselt', !!(await bis(() => reaktion() === '😂')));
    await G.warte(1200); await lang(G.enthaelt('eigener satz')); await G.tipp(G.enthaelt('Bearbeiten')); await G.tipp('chat-eingabe'); await G.schreibe(' neu'); await G.tipp('chat-senden');
    pruefe('Bearbeitet gespeichert', !!(await bis(() => /neu/.test(sql(`select text from community_channel_messages where id='${EIGEN}' and edited_at is not null`)))), sql(`select text from community_channel_messages where id='${EIGEN}'`));
    pruefe('„bearbeitet“ steht da', await sieht('bearbeitet')); G.bild('bearbeitet');
    partner(`insert into community_channel_messages(channel_id,sender_id,text,reply_to) values('${KANAL}','${DU}','Antwort vom Partner','${EIGEN}')`); pruefe('Antwort des anderen Kontos kommt an', await sieht('Antwort vom Partner', 12000));
    await kanalAuf();
    for (const [name, was, m] of [['Text', (e) => /eigener satz/.test(e.text) && !/Antwort/.test(e.text) && (!G.ANDROID || /bearbeitet/.test(e.text)), EIGEN], ['Standort', G.enthaelt('OF23 Ort'), ORTN]]) {
      await lang(was); await G.tipp(G.enthaelt('Zurücknehmen')); pruefe(`${name}: zurückgenommen`, !!(await bis(() => sql(`select count(*) from community_channel_messages where id='${m}' and deleted_at is not null and text='' and place_id is null`) === '1'))); await G.warte(1500);
    }
    pruefe('Hinweis steht da', await sieht('Diese Nachricht wurde zurückgenommen')); pruefe('Kein Inhalt mehr zu sehen', !(await sieht('OF23 Ort', 1500))); G.bild('zurueckgenommen');
    partner(`select kanal_nachricht_zuruecknehmen('${DU}','${FREMD}')`); pruefe('Zurücknehmen des anderen Kontos kommt ohne Neuladen an', !!(await bis(async () => !(await sieht('Text vom Partner', 300))))); pruefe('Keine Reaktion mehr an Zurückgenommenem', !(await sieht('😂', 800)) && !(await sieht('👍', 800))); G.bild('beide-zurueck');
    await kanalAuf(); pruefe('Nach Neustart weiter weg', (await sieht('Diese Nachricht wurde zurückgenommen')) && !(await sieht('OF23 Ort', 1000)));
  },
  // Die Community gehört jetzt dem Konto am Gerät; das andere ist Mitglied und schreibt.
  async gruender() {
    const L = 'Für alle löschen', knopf = (e) => String(e.text ?? '').toLowerCase().includes(L.toLowerCase()), m = u(7);
    const stand = () => sql(`select concat_ws(',', text='', deleted_at is not null, vom_ersteller) from community_channel_messages where id='${m}'`);
    bestand(); sql(`update communities set created_by='${ICH}' where id='${COMM}'; insert into community_channel_messages(id,channel_id,sender_id,text) values('${m}','${KANAL}','${DU}','Fremder Satz')`);
    await kanalAuf(); await lang(G.enthaelt('Fremder Satz')); pruefe('Menü: Für alle löschen, kein Zurücknehmen', (await sieht(L)) && !(await sieht('Zurücknehmen', 800))); G.bild('gruender-menue');
    await G.tipp(knopf); pruefe('Rückfrage erscheint', await sieht('Nachricht löschen?')); G.bild('gruender-frage');
    await G.tipp((e) => /^abbrechen$/i.test(e.text ?? '')); await G.warte(1000); pruefe('Abbrechen löscht nichts', stand() === 'f,f');
    await lang(G.enthaelt('Fremder Satz')); await G.tipp(knopf); await sieht('Nachricht löschen?'); await G.tipp(knopf);
    pruefe('Gelöscht, mit Vermerk', !!(await bis(() => stand() === 't,t,t')), stand());
    pruefe('Text nennt den Ersteller', (await sieht('vom Ersteller der Community gelöscht')) && !(await sieht('Fremder Satz', 800))); G.bild('gruender-geloescht');
    await lang(G.enthaelt('eigener satz')); pruefe('Eigene Nachricht: Zurücknehmen, kein Löschen', (await sieht('Zurücknehmen')) && !(await sieht(L, 800)));
    bestand(); await kanalAuf(); await lang(G.enthaelt('Text vom Partner')); pruefe('Nur Mitglied: kein Löschen', (await sieht('Melden')) && !(await sieht(L, 800)));
    sql(`update communities set created_by='${DU}' where id='${COMM}'`); partner(`select kanal_nachricht_zuruecknehmen('${DU}','${EIGEN}')`);
    await kanalAuf(); pruefe('Als Absender: vom Ersteller gelöscht, nicht zurückgenommen', (await sieht('vom Ersteller der Community gelöscht')) && !(await sieht('zurückgenommen', 800))); G.bild('gruender-absender');
  },
};
(async () => {
  bestand(); await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(P.pruef, pw.PRUEFKONTO_PASS);
  for (const n of process.env.NUR.split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message)); try { console.log('Zeilen:', G.elemente().filter((x) => /^community-|AA Community/.test(x.id + x.text)).map((x) => [x.typ, x.id, x.text.slice(0, 40), Math.round(x.y), Math.round(x.h)].join(' ')).join('\n  ') || 'keine'); } catch { /* egal */ } try { G.bild('abbruch-' + n); } catch { /* egal */ } } }
  weg(); console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); process.exitCode = 2; });
