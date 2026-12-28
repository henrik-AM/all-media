/** Kasten 5 am Gerät, lokale Supabase, Prüfplatz 1: Details, Bearbeiten, Teilen, Export, Vorjahre. PLATTFORM=ios|android NUR=… */
const { execFileSync } = require('node:child_process');
const G = require('./geraet.cjs');
const { konten, PLAETZE } = require('../../app/test/_kontenpool'); // Jedes Gerät hat seinen Prüfplatz (AM_PLATZ) und dessen Prüfkonto.
const P = konten(), ICH = P.pruefId, DU = P.partnerId, ER = PLAETZE[P.platz === 1 ? 3 : 4].pruefId;
const CHAT = `05000000-0000-4000-8000-0000000${P.platz}0001`, GRUPPE = `05000000-0000-4000-8000-0000000${P.platz}0002`;
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
const jahr = new Date().getFullYear() - 1;
function bestand() {
  sql(`delete from chats where id in ('${CHAT}','${GRUPPE}'); delete from chats c where not is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id in ('${DU}','${ER}'));
    delete from kontakt_bilder where owner_id='${ICH}'; delete from contacts where user_id='${ICH}' and contact_id in ('${DU}','${ER}');
    insert into contacts(user_id,contact_id,status,herkunft) values('${ICH}','${DU}','friend','nummer'),('${ICH}','${ER}','friend','nummer');
    insert into chats(id,is_group,name,created_by) values('${CHAT}',false,null,'${ICH}'),('${GRUPPE}',true,'Kastengruppe Geraet','${ICH}');
    insert into chat_members(chat_id,user_id) select c,u from unnest(array['${CHAT}','${GRUPPE}']::uuid[]) c, unnest(array['${ICH}','${DU}']::uuid[]) u on conflict do nothing;
    insert into messages(chat_id,sender_id,text,created_at) values('${CHAT}','${DU}','Hallo Paar',now()),('${GRUPPE}','${DU}','Grüße aus Köln 😀',now()),('${GRUPPE}','${DU}','Altes Wort','${jahr}-06-01T10:00:00Z');`);
}
const FOTO = require('node:fs').readFileSync(require('node:path').join(__dirname, 'ios/export.png'));
/** Ein echtes Foto in die Gruppe; der Dienstschlüssel kommt aus pruefen-lokal.sh. */
async function fotoLegen() {
  const pfad = `messages/${DU}-k5-geraet.png`, k = process.env.SUPABASE_SERVICE_ROLE_KEY, basis = 'http://127.0.0.1:54321/storage/v1/object';
  const r = await fetch(`${basis}/media/${pfad}`, { method: 'POST', headers: { apikey: k, Authorization: `Bearer ${k}`, 'Content-Type': 'image/png', 'x-upsert': 'true' }, body: FOTO }); if (!r.ok) throw new Error('Foto ' + r.status);
  sql(`insert into messages(chat_id,sender_id,text,media_type,media_url) values('${GRUPPE}','${DU}','Foto','image','${basis}/public/media/${pfad}')`);
}
const strich = () => sql(`select coalesce(geleert_bis::text,'') from chat_members where chat_id='${GRUPPE}' and user_id='${ICH}'`);
const zurueck = () => G.tipp((e) => /^Zurück/.test(e.text) || e.id === 'blatt-zurueck');
// Der Expo-Knopf schwebt über der App und fängt Tipps ab: nach oben in die Kopfzeile ziehen.
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(1200); } };
const info = async (chat) => { await G.oeffnen(); await G.finde('bereich-messenger', 30000); await zahnrad(); await G.tipp('chat-' + chat, 30000); await G.tipp('chat-kopf-name'); await G.finde('info-liste'); await G.warte(1500); };
const zeile = async (t) => { await G.rolle((e) => e.text === t || e.text.startsWith(t + ',') || e.text.startsWith(t + ' |')); await G.warte(900); return G.tipp((e) => e.text === t || e.text.startsWith(t + ',') || e.text.startsWith(t + ' |')); };
// Das Teilen-Blatt des iPhones steht nicht im Bedienbaum: feste Stellen.
const teilblattZu = async () => { if (G.ANDROID) G.adb('shell', 'input', 'keyevent', '4'); else G.punkt(200, 300); await G.warte(2000); };
const W = {
  async kontakt() {
    await info(CHAT); await G.tipp(G.mit('Bearbeiten')); await G.finde('kontakt-spitzname'); G.bild('bearbeiten');
    await G.rolle('kontakt-notiz', 0.6, 0.4, 10, 0.75); await G.tipp('kontakt-notiz'); await G.warte(1500); G.bild('bearbeiten-tastatur');
    const n = await G.finde('kontakt-notiz'), k = await G.finde('kontakt-speichern'); pruefe('Notizfeld über dem Fuß sichtbar', n && k && n.y < k.y, JSON.stringify([n, k])); await G.schreibe('probe notiz 5');
    await G.tipp('kontakt-speichern'); if (await G.finde('kontakt-speichern', 1500)) await G.tipp('kontakt-speichern', 2000).catch(() => {});
    pruefe('Notiz gespeichert', !!(await bis(() => sql(`select notiz from contacts where user_id='${ICH}' and contact_id='${DU}'`) === 'probe notiz 5')), sql(`select notiz from contacts where user_id='${ICH}' and contact_id='${DU}'`));
    await G.warte(1500); await zeile('Kontaktdetails'); pruefe('Details zeigen die Notiz', !!(await G.finde(G.enthaelt('Kontakt seit')))); G.bild('details');
  },
  async teilen() {
    await info(CHAT); await zeile('Kontakt teilen'); await G.finde('teilen-senden'); await G.warte(1200); G.bild('teilen');
    await G.tipp('kontakt-teilen-geraet'); await G.warte(2500); G.bild('teilen-geraet'); await teilblattZu(); await info(CHAT); await zeile('Kontakt teilen'); await G.finde('teilen-senden'); await G.warte(1200);
    await G.tipp((e) => e.id === 'teilen-person-' + ER); await G.warte(800); G.bild('teilen-person'); console.log('    Knopf:', (await G.finde('teilen-senden'))?.text); await G.rolle('teilen-gruppe-' + GRUPPE, 0.7, 0.5, 10, 0.84); await G.tipp('teilen-gruppe-' + GRUPPE); G.bild('teilen-wahl'); console.log('    Knopf:', (await G.finde('teilen-senden'))?.text); await G.tipp('teilen-senden');
    pruefe('Karte an Person und Gruppe', !!(await bis(() => sql(`select count(*) from messages where contact_user_id='${DU}' and sender_id='${ICH}' and created_at > now() - interval '3 minutes'`) === '2', 20000))); await G.warte(1500); G.bild('teilen-danach');
  },
  /** Antwort verloren und App neu gestartet: noch einmal teilen schickt dieselbe Karte. Ein Auslöser hält das Speichern 5 s auf, in dieser Zeit endet die App. */
  async neustart() {
    const karten = () => sql(`select count(*) from messages where contact_user_id='${DU}' and sender_id='${ICH}' and chat_id='${GRUPPE}'`), beenden = () => (G.ANDROID ? G.adb('shell', 'am', 'force-stop', 'host.exp.exponent') : G.tue('xcrun', ['simctl', 'terminate', G.SIM, 'host.exp.Exponent']));
    const waehlen = async () => { await info(CHAT); await zeile('Kontakt teilen'); await G.finde('teilen-senden'); await G.warte(1200); await G.rolle('teilen-gruppe-' + GRUPPE, 0.7, 0.5, 10, 0.84); await G.tipp('teilen-gruppe-' + GRUPPE); };
    sql(`delete from messages where contact_user_id='${DU}' and sender_id='${ICH}'`); await waehlen();
    sql(`create or replace function public.k5_langsam() returns trigger language plpgsql as $f$ begin if new.contact_user_id is not null then perform pg_sleep(5); end if; return new; end $f$; create trigger k5_langsam before insert on public.messages for each row execute function public.k5_langsam()`);
    try { await G.tipp('teilen-senden'); await G.warte(1200); beenden(); const vor = karten(); pruefe('App endet, bevor die Antwort da ist', vor === '0', vor); await bis(() => karten() === '1', 15000); }
    finally { sql('drop trigger if exists k5_langsam on public.messages; drop function if exists public.k5_langsam()'); }
    pruefe('Server hat die Karte trotzdem', karten() === '1', karten());
    await waehlen(); await G.tipp('teilen-senden'); await G.warte(6000); G.bild('neustart-danach'); pruefe('Nach dem Neustart noch einmal geteilt: weiter eine Karte', karten() === '1', karten());
  },
  async export() {
    await fotoLegen(); await info(GRUPPE); await zeile('Chat exportieren'); await G.finde('chatexport-mit'); G.bild('export'); await G.tipp('chatexport-mit');
    pruefe('ZIP fertig', !!(await G.finde('chatexport-fertig', 30000)), G.liste()); G.bild('export-fertig'); await zipPruefen();
    await G.tipp('chatexport-sichern'); await G.warte(3500); G.bild('export-teilenblatt'); await teilblattZu(); G.bild('export-abgebrochen');
    if (!G.ANDROID) pruefe('Abbruch steht im Blatt', !!(await G.finde('chatexport-fehler')), G.liste()); else pruefe('Blatt steht nach dem Teilen noch', !!(await G.finde('chatexport-sichern')), G.liste());
  },
  async vorjahre() {
    // Liegt die Datei eines früheren Laufs noch da, fragt iOS „Ersetzen?“. Den Dialog liest axe nicht, also vorher weg damit.
    if (!G.ANDROID) execFileSync('find', [require('node:path').join(require('node:os').homedir(), 'Library/Developer/CoreSimulator/Devices', G.SIM, 'data/Containers/Shared/AppGroup'), '-path', '*File Provider Storage*', '-name', 'All Media Chat Kastengruppe Geraet *.zip', '-delete']);
    await info(GRUPPE); await zeile('Speicher verwalten'); await G.tipp('chatspeicher-export', 20000); await G.tipp('chatexport-ohne'); await G.finde('chatexport-fertig', 30000);
    pruefe('Vor dem Sichern kein Leeren', !(await G.finde('chatexport-weiter', 800))); await G.tipp('chatexport-sichern'); await G.warte(3500);
    if (!G.ANDROID) {
      await teilblattZu(); pruefe('Abgebrochen: nichts geleert, kein Knopf', !!(await G.finde('chatexport-fehler')) && !(await G.finde('chatexport-weiter', 800)) && !strich()); G.bild('vorjahre-abbruch');
      await G.tipp('chatexport-sichern'); await G.warte(3000); G.punkt(157, 778); await G.warte(4500); G.bild('vorjahre-dateien'); G.punkt(355, 100); await G.warte(3000); G.bild('vorjahre-gesichert');
    } else await teilblattZu();
    pruefe('Nach dem Sichern noch nichts geleert', !strich()); await G.tipp('chatexport-weiter'); await G.warte(500); G.bild('vorjahre-bestaetigen'); await G.tipp('chatexport-leeren');
    pruefe('Nach eigener Bestätigung geleert', !!(await bis(() => strich())) && !!(await G.finde('chatexport-geleert'))); G.bild('vorjahre-geleert');
  },
  /** Befunde der Gegenprüfung: Klartext verschwindet, veraltete Datei geht nicht raus. */
  async klartext() {
    const zu = async () => { if (G.ANDROID) G.adb('shell', 'input', 'keyevent', '4'); else G.punkt(200, 150); await G.warte(1800); };
    const bereit = async () => { await info(GRUPPE); await zeile('Chat exportieren'); await G.tipp('chatexport-ohne'); await G.finde('chatexport-fertig', 30000); };
    await bereit(); pruefe('ZIP liegt vor dem Schließen da', !!zipOrt()); await zu();
    pruefe('Geschlossen ohne Teilen: ZIP ist weg', !(await G.finde('chatexport-fertig', 800)) && !zipOrt(), zipOrt());
    const spaet = sql(`insert into messages(chat_id,sender_id,text) values('${GRUPPE}','${DU}','Spaet') returning id`).split('\n')[0]; await bereit();
    sql(`update messages set deleted_at=now(), text='' where id='${spaet}'`); await G.tipp('chatexport-sichern');
    pruefe('Danach zurückgenommen: Datei verworfen, kein Teilen-Blatt', !!(await G.finde('chatexport-fehler', 10000)) && !!(await G.finde('chatexport-ohne')) && !zipOrt(), G.liste()); G.bild('export-veraltet'); await zu();
    await bereit(); sql(`update chat_members set is_locked=true where chat_id='${GRUPPE}' and user_id='${ICH}'`); await G.tipp('chatexport-sichern', 3000).catch(() => {}); await G.warte(2500); G.bild('export-inzwischen-gesperrt'); await zu();
    pruefe('Inzwischen gesperrt, nie geteilt: ZIP ist weg', !zipOrt()); sql(`update chat_members set is_locked=false where chat_id='${GRUPPE}' and user_id='${ICH}'`);
    if (G.ANDROID) { await bereit(); await G.tipp('chatexport-sichern'); await G.warte(3500); await teilblattZu(); await zu(); pruefe('Android nach dem Teilen: ZIP bleibt für die andere App noch lesbar', !!zipOrt()); }
  },
};
function zipOrt() {
  if (G.ANDROID) return G.adb('shell', 'su 0 find /data/data/host.exp.exponent/cache -name "*.zip" -path "*export*"').trim().split('\n')[0];
  const c = G.tue('xcrun', ['simctl', 'get_app_container', G.SIM, 'host.exp.Exponent', 'data']).trim(); return execFileSync('find', [c, '-name', '*.zip', '-path', '*export*'], { encoding: 'utf8' }).trim().split('\n')[0];
}
async function zipPruefen() {
  const fs = require('node:fs'), path = require('node:path'), ziel = path.join(require('node:os').tmpdir(), `k5-${process.pid}.zip`); let quelle;
  if (G.ANDROID) { quelle = G.adb('shell', 'su 0 find /data/data/host.exp.exponent/cache -name "*.zip" -path "*export*"').trim().split('\n')[0]; if (!quelle) return pruefe('ZIP auf dem Gerät gefunden', false); fs.writeFileSync(ziel, execFileSync('/opt/homebrew/share/android-commandlinetools/platform-tools/adb', ['-s', process.env.ANDROID_SERIE || 'emulator-5554', 'exec-out', `su 0 cat "${quelle}"`], { maxBuffer: 5e7 })); }
  else { const c = G.tue('xcrun', ['simctl', 'get_app_container', G.SIM, 'host.exp.Exponent', 'data']).trim(); quelle = execFileSync('find', [c, '-name', '*.zip', '-path', '*export*'], { encoding: 'utf8' }).trim().split('\n')[0]; if (!quelle) return pruefe('ZIP auf dem Gerät gefunden', false); fs.copyFileSync(quelle, ziel); }
  const t = execFileSync('unzip', ['-t', ziel], { encoding: 'utf8' }), chat = execFileSync('unzip', ['-p', ziel, 'Chat.txt'], { encoding: 'utf8' });
  pruefe('ZIP vom Gerät fehlerfrei, Umlaut und Emoji stimmen', /No errors/.test(t) && chat.includes('Grüße aus Köln 😀') && chat.includes('Altes Wort'), chat);
  const bildName = (t.match(/Medien\/\d+\.png/) || [])[0]; pruefe('Foto liegt Byte für Byte in der Datei', !!bildName && execFileSync('unzip', ['-p', ziel, bildName], { maxBuffer: 5e7 }).equals(FOTO), t); console.log('    ' + path.basename(quelle) + '\n' + t.split('\n').slice(1, -2).join('\n')); fs.rmSync(ziel);
}
(async () => {
  // Auch bei Abbruch: Kontakte und Chats dieses Laufs wieder weg, sonst stören sie fremde Läufe.
  process.on('exit', () => sql(`delete from chats where id in ('${CHAT}','${GRUPPE}'); delete from chats c where not is_group and exists(select 1 from chat_members where chat_id=c.id and user_id='${ICH}') and exists(select 1 from chat_members where chat_id=c.id and user_id in ('${DU}','${ER}')); delete from kontakt_bilder where owner_id='${ICH}'; delete from contacts where user_id='${ICH}' and contact_id in ('${DU}','${ER}')`));
  for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => process.exit(143));
  bestand(); await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(P.pruef, pw.PRUEFKONTO_PASS);
  for (const n of (process.env.NUR || 'kontakt,teilen,export,vorjahre').split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message).slice(0, 2500)); G.bild('abbruch-' + n); } }
  console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); G.bild('abbruch'); process.exitCode = 2; });
