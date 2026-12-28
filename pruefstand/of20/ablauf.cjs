/** OF Allein 20 am Gerät, lokale Supabase: Foto und Anruf vor der Annahme, erste Nachricht mit veralteter Anzeige, veraltetes Ereignis, Vorschlag trotz Sperre. */
const { execFileSync, spawn } = require('node:child_process');
process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs');
const { konten } = require('../../app/test/_kontenpool');
const P = konten(), ICH = P.pruefId, DU = P.partnerId;
const u = (n) => `20200000-0000-4000-8000-0000000${P.platz}00${String(n).padStart(2, '0')}`;
const ZW = u(1), GR = u(2), COMM = u(3), KANAL = u(4), FOTO = u(5), EREIGNIS = u(6);
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
const meine = () => Number(sql(`select count(*) from messages where chat_id='${ZW}' and sender_id='${ICH}'`));
const weg = () => sql(`delete from blocks where user_id in ('${ICH}','${DU}') and blocked_user_id in ('${ICH}','${DU}'); delete from communities where id='${COMM}';
  delete from chats c where c.id='${GR}' or (not c.is_group and exists (select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists (select 1 from chat_members where chat_id=c.id and user_id='${DU}'))`);
const TEXT = (n) => `📅 Ereignis: ${n}\nBeginn: 26.12.2030, 18:00 Uhr (UTC+01:00)`;
const NURTEXT = 'Vor der Annahme geht nur eine Textnachricht';
const bestand = () => { weg(); sql(`insert into chats(id,is_group,name,bereich,created_by) values('${ZW}',false,null,'messenger','${ICH}'),('${GR}',true,'AA Gruppe 20','messenger','${ICH}');
  insert into chat_members(chat_id,user_id) select c, x from unnest(array['${ZW}','${GR}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) x;
  update chats set anfrage_zustand='wartet', anfrage_von='${ICH}' where id='${ZW}';
  insert into messages(id,chat_id,sender_id,text,media_type) values('${FOTO}','${GR}','${ICH}','Ein Foto','image');
  insert into communities(id,name,visibility,created_by) values('${COMM}','AA Community 20','public','${ICH}');
  insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing;
  insert into community_channels(id,community_id,slug,name) values('${KANAL}','${COMM}','ort','ort');
  insert into community_channel_messages(id,channel_id,sender_id,text) values('${EREIGNIS}','${KANAL}','${ICH}','${TEXT('Treffen')}')`); };
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(800); } };
const chatAuf = async (c) => { await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); await G.tipp('bereich-messenger'); await G.tipp('ansicht-chats'); await G.warte(1200); await G.rolle('chat-' + c); await G.tipp('chat-' + c); await G.finde('chat-eingabe', 15000); await G.warte(1800); };
const kanalAuf = async () => { await G.oeffnen(); await G.finde('bereich-communities', 30000); await zahnrad(); await G.tipp('bereich-communities'); await G.warte(1500); await G.rolle('community-' + COMM); await G.tipp('community-' + COMM); await G.tipp('unterthema-' + KANAL, 15000); await G.finde('chat-eingabe', 15000); await G.warte(1800); };
const tastaturZu = async () => { if (G.ANDROID && /mInputShown=true/.test(G.adb('shell', 'dumpsys', 'input_method'))) { G.adb('shell', 'input', 'keyevent', '4'); await G.warte(900); } };
const lang = async (e) => { const x = String(Math.round(e.x + e.b / 2)), y = String(Math.round(e.y + e.h / 2)); if (G.ANDROID) G.adb('shell', 'input', 'swipe', x, y, x, y, '900'); else G.axe('touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.9'); await G.warte(900); };
const sieht = async (t, ms = 9000) => !!(await G.finde(G.enthaelt(t), ms));

const W = {
  async weiterleiten() {
    await chatAuf(GR); await lang(await G.finde((e) => e.text.includes('Foto') && e.text.includes(':'))); await G.tipp(G.enthaelt('Weiterleiten')); await G.warte(900);
    const z = await G.finde('weiterleiten-' + ZW, 8000); pruefe('Foto: wartende Anfrage ist gesperrt und sagt warum', !!z && z.text.includes(NURTEXT), G.liste()); G.bild('weiterleiten');
    if (z) { G.punkt(z.x + z.b / 2, z.y + z.h / 2); await G.warte(700); } pruefe('Antippen wählt es nicht', await sieht('Wähle mindestens einen Chat', 3000)); pruefe('Nichts gesendet', meine() === 0);
  },
  async anruf() {
    await chatAuf(ZW); await G.tipp('chat-kopf-name'); await G.finde(G.enthaelt('Audioanruf'), 12000); await G.warte(700); await G.tipp(G.enthaelt('Audioanruf'));
    pruefe('Anruf aus der Kontaktinfo: Grund', await sieht('Schreib zuerst eine Nachricht'), G.liste()); G.bild('anruf');
    pruefe('Kein Anrufbildschirm, keine Zeile', !(await sieht('Vorschau: Sprache', 1500)) && meine() === 0, String(meine())); pruefe('App nimmt danach Tipps an', !!(await G.tipp(G.enthaelt('Videoanruf'), 6000).catch(() => null)) && (await sieht('Schreib zuerst eine Nachricht')) && meine() === 0);
  },
  async erste() {
    await chatAuf(ZW); await G.tipp('chat-eingabe'); await G.schreibe('zu spaet'); const knopf = await G.finde('chat-senden'); // Ort vorher holen: Sonst sperrt die Klingel das Feld vor dem Tipp.
    // Das andere Gerät ist mitten im Senden: Die Klingel kommt erst mit dem commit, dieses Gerät tippt vorher und wartet in der Datenbank.
    const anderes = spawn('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-qc', `begin; select set_config('request.jwt.claims', '{"sub":"${ICH}","role":"authenticated"}', true); insert into messages(chat_id,sender_id,text) values('${ZW}','${ICH}','anderes geraet'); select pg_sleep(2.5); commit`], { stdio: 'ignore' });
    await G.warte(500); G.punkt(knopf.x + knopf.b / 2, knopf.y + knopf.h / 2); await new Promise((ok) => (anderes.exitCode !== null ? ok() : anderes.on('exit', ok)));
    pruefe('Veraltetes Gerät liest, worauf es wartet', await sieht('Warte, bis die Anfrage angenommen'), G.liste()); G.bild('erste'); pruefe('Nichts dazugekommen', meine() === 1, String(meine()));
    sql(`delete from messages where chat_id='${ZW}'; delete from intern.anfrage_verbraucht where chat_id='${ZW}'`); await tastaturZu(); await chatAuf(ZW); await G.tipp('chat-eingabe'); await G.schreibe('meine eine'); await G.tipp('chat-senden'); pruefe('Die eine Nachricht geht', !!(await bis(() => meine() === 1)), String(meine())); await G.warte(1500); await tastaturZu(); G.bild('erste-gesendet');
    sql(`update chats set anfrage_zustand='angenommen' where id='${ZW}'`); await chatAuf(ZW); await G.tipp('chat-kopf-name'); await G.finde(G.enthaelt('Audioanruf'), 12000); await G.warte(700); await G.tipp(G.enthaelt('Audioanruf'));
    pruefe('Nach der Annahme startet der Anruf', (await sieht('Sprachanruf gestartet')) || (await sieht('gestartet', 1000)), G.liste()); G.bild('anruf-geht'); pruefe('… und steht im Chat', !!(await bis(() => sql(`select count(*) from messages where chat_id='${ZW}' and anruf_art='audio'`) === '1')));
  },
  async ereignis() {
    await kanalAuf(); await G.tipp('ereignis-aendern'); await G.finde('ereignis-name'); await G.warte(700);
    sql(`update community_channel_messages set text='${TEXT('Neuer')}', edited_at=now() where id='${EREIGNIS}'`);
    await G.tipp('ereignis-name'); await G.schreibe('alt'); await tastaturZu(); await G.tipp('karte-senden'); if (!(await sieht('inzwischen geändert', 4000)) && (await G.finde('karte-senden', 800))) await G.tipp('karte-senden');
    pruefe('Veraltetes Ereignis: Satz im Blatt', await sieht('inzwischen geändert'), G.liste()); G.bild('ereignis'); pruefe('Neuere Fassung steht noch', sql(`select text from community_channel_messages where id='${EREIGNIS}'`) === TEXT('Neuer'));
  },
  async markierung() {
    const wort = P.partnerHandle.slice(1);
    const tippe = async () => { await chatAuf(GR); await G.tipp('chat-eingabe'); if (G.ANDROID) G.adb('shell', 'input', 'text', '@' + wort); else { await G.tipp((e) => e.id === 'more'); await G.tipp((e) => e.text === '@' && e.y > 500); await G.tipp((e) => e.id === 'more'); await G.schreibe(wort); } await G.warte(2500); };
    await tippe(); const name = sql(`select name from profiles where id='${DU}'`); const da = () => G.finde((e) => e.text.includes(name + ' markieren'), 4000); const vorher = !!(await da()); G.bild('markierung-frei');
    sql(`insert into blocks(user_id,blocked_user_id,bereich) values('${DU}','${ICH}','messenger')`); await tippe(); const nachher = (await da()) ? 1 : 0; G.bild('markierung-gesperrt');
    pruefe('Vorschlag nur ohne Blockierung', vorher && nachher === 0, `${vorher} ${nachher}`); sql(`delete from blocks where user_id='${DU}' and blocked_user_id='${ICH}'`);
  },
};
(async () => {
  process.on('exit', weg); for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(143));
  bestand(); await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(P.pruef, pw.PRUEFKONTO_PASS);
  for (const n of process.env.NUR.split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message).slice(0, 2500)); try { G.bild('abbruch-' + n); } catch { /* egal */ } } }
  weg(); console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); process.exitCode = 2; });
