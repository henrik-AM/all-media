/** OF Allein 21 am Gerät, lokale Supabase mit Schema 198: Stern und Weiterleiten im Unterthema, Walze, eigenes Profil, Zuschauerzahl auf beiden Seiten, Insight-Versand (Android). */
const { execFileSync } = require('node:child_process');
process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs');
const { konten } = require('../../app/test/_kontenpool');
const P = konten(), ICH = P.pruefId, DU = P.partnerId;
const u = (n) => `21210000-0000-4000-8000-0000000${P.platz}00${String(n).padStart(2, '0')}`;
const GR = u(1), COMM = u(3), KANAL = u(4), TEXT = u(5), ORTN = u(6), ORT = u(7), KONT = u(8), STREAM = u(9);
const sql = (s) => execFileSync('docker', ['exec', '-i', 'supabase_db_lokale-supabase', 'psql', '-U', 'postgres', '-Atqc', s], { encoding: 'utf8' }).trim();
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + String(z).slice(0, 1200)}`); };
const bis = async (f, ms = 15000) => { const e = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await G.warte(400); } };
/** Das zweite Konto, mit seinen eigenen Rechten. */
const partner = (befehl) => sql(`begin; select set_config('request.jwt.claims', '{"sub":"${DU}","role":"authenticated"}', true); set local role authenticated; ${befehl}; commit`).split('\n').pop();
const weg = () => sql(`delete from posts where id='${STREAM}' or (user_id='${ICH}' and title in ('Livestream','Livestream-Aufzeichnung')); delete from communities where id='${COMM}'; delete from chats where id='${GR}'; delete from places where id='${ORT}'; update profiles set live=null where id='${ICH}'`);
const bestand = () => { weg(); sql(`insert into places(id,name) values('${ORT}','OF21 Ort');
  insert into chats(id,is_group,name,bereich,created_by) values('${GR}',true,'AA Gruppe 21','messenger','${ICH}');
  insert into chat_members(chat_id,user_id) values('${GR}','${ICH}'),('${GR}','${DU}');
  insert into communities(id,name,visibility,created_by) values('${COMM}','AA Community 21','public','${ICH}');
  insert into community_members(community_id,user_id) values('${COMM}','${ICH}'),('${COMM}','${DU}') on conflict do nothing;
  insert into community_channels(id,community_id,slug,name) values('${KANAL}','${COMM}','ort','ort');
  insert into community_channel_messages(id,channel_id,sender_id,text,place_id,contact_user_id) values('${TEXT}','${KANAL}','${DU}','Unterthema Text',null,null),('${ORTN}','${KANAL}','${DU}','','${ORT}',null),('${KONT}','${KANAL}','${DU}','Kontakt',null,'${DU}')`); };
const zahnrad = async () => { const z = !G.ANDROID && (await G.finde('gearshape.fill', 1500)); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(800); } };
const start = async (bereich) => { await G.oeffnen(); await G.finde('bereich-' + bereich, 30000); await zahnrad(); await G.tipp('bereich-' + bereich); await G.warte(1300); };
const kanalAuf = async () => { await start('communities'); await G.rolle('community-' + COMM); await G.tipp('community-' + COMM); await G.tipp('unterthema-' + KANAL, 15000); await G.finde('chat-eingabe', 15000); await G.warte(1800); };
const lang = async (was) => { const e = await G.finde(was); if (!e) throw new Error('fehlt\n' + G.liste()); const x = String(Math.round(e.x + e.b / 2)), y = String(Math.round(e.y + e.h / 2)); if (G.ANDROID) G.adb('shell', 'input', 'swipe', x, y, x, y, '900'); else G.axe('touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.9'); await G.warte(1000); };
const sieht = async (t, ms = 9000) => !!(await G.finde(G.enthaelt(t), ms));
const zurueckTaste = () => G.adb('shell', 'input', 'keyevent', '4');
const eintrag = () => Number(sql(`select count(*) from stream_zuschauer where post_id='${STREAM}' and user_id='${ICH}'`));

const W = {
  async kanal() {
    const sterne = () => Number(sql(`select count(*) from kanalnachricht_sterne where user_id='${ICH}' and message_id='${TEXT}'`)), an = (sp) => Number(sql(`select count(*) from messages where chat_id='${GR}' and ${sp}`));
    await kanalAuf(); await lang(G.enthaelt('Unterthema Text')); await G.tipp(G.enthaelt('Mit Stern markieren')); pruefe('Stern gespeichert', !!(await bis(() => sterne() === 1))); await G.warte(700); G.bild('stern');
    for (const [name, was, sp] of [['Text', G.enthaelt('Unterthema Text'), `text='Unterthema Text'`], ['Standort', G.enthaelt('Standort OF21 Ort'), `place_id='${ORT}'`], ['Kontakt', (e) => e.text.includes(P.partnerHandle), `contact_user_id='${DU}'`]]) {
      await G.warte(1500); await lang(was); const da = await sieht('Weiterleiten', 5000); pruefe(`${name}: langes Drücken öffnet das Menü`, da, G.liste()); if (!da) { await kanalAuf(); continue; } if (name === 'Standort') G.bild('menue-standort');
      await G.tipp(G.enthaelt('Weiterleiten')); await G.rolle('weiterleiten-' + GR); await G.tipp('weiterleiten-' + GR); await G.tipp((e) => /An \d+ Chats? weiterleiten/.test(e.text)); pruefe(`${name}: weitergeleitet`, !!(await bis(() => an(sp) === 1)), G.liste());
    }
    await kanalAuf(); await lang(G.enthaelt('Unterthema Text')); pruefe('Nach Neustart: Stern da', await sieht('Markierung entfernen')); await G.tipp(G.enthaelt('Markierung entfernen')); pruefe('Stern entfernt', !!(await bis(() => sterne() === 0)));
  },
  async walze() {
    await kanalAuf(); await G.tipp('chat-anhang'); await G.tipp('anhang-ereignis'); await G.tipp('beginn-uhr'); await G.warte(900); const id = 'beginn-walze-min'; await G.rolle(id);
    const wert = async () => Number(((await G.finde(id)).text.match(/(\d+)\s*$/) ?? [])[1]), zeile = G.ANDROID ? 40 * 2.625 : 40; const m = await G.finde(id), x = m.x + m.b / 2, y = m.y + m.h / 2;
    const v = await wert(); G.punkt(x, y + (v < 59 ? zeile : -zeile)); await G.warte(1400); const w = await wert(); pruefe('Walze: Antippen stellt um eins', w === v + (v < 59 ? 1 : -1), `${v} → ${w}`);
    const rauf = w > 30 ? 1 : -1, a = [x, y, x, y + rauf * 3 * zeile].map((n) => String(Math.round(n))); if (G.ANDROID) G.adb('shell', 'input', 'swipe', ...a, '900'); else G.axe('swipe', '--start-x', a[0], '--start-y', a[1], '--end-x', a[2], '--end-y', a[3], '--duration', '1.2');
    await G.warte(1800); const z = await wert(); pruefe('Walze: Ziehen rastet ein, Anzeige gleich', z !== w && Math.abs(z - w) <= 5 && (await G.finde('beginn-uhr')).text.includes(String(z).padStart(2, '0')), `${w} → ${z} / ${(await G.finde('beginn-uhr')).text}`); G.bild('walze');
  },
  async galerie() { execFileSync('/opt/homebrew/share/android-commandlinetools/platform-tools/adb', ['-s', 'emulator-5554', 'push', __dirname + '/bunt.jpg', '/sdcard/Pictures/of21.jpg'], { stdio: 'ignore' }); G.adb('shell', 'touch /sdcard/Pictures/of21.jpg; content call --uri content://media --method scan_volume --arg external_primary'); await G.warte(2000); process.env.GALERIE = '1'; await W.insight(); G.adb('shell', 'rm', '/sdcard/Pictures/of21.jpg'); },
  async profil() {
    await start('messenger'); await G.tipp('ansicht-profile'); await G.warte(1200); await G.tipp((e) => /Profil bearbeiten/.test(e.text)); const name = sql(`select name from profiles where id='${ICH}'`);
    pruefe('Profil bearbeiten zeigt den eigenen Namen', await sieht(name), G.liste()); G.bild('profil');
  },
  async live() {
    await start('videos'); await G.tipp('ansicht-profile'); await G.tipp('profil-erstellen'); await G.tipp('erstellen-punkt-livestream');
    const pid = await bis(() => sql(`select id from posts where user_id='${ICH}' and title='Livestream' and format='live'`), 25000); const rein = () => partner(`select stream_zuschauen('${pid}')`), raus = () => partner(`select stream_zuschauen('${pid}', true)`);
    // Android: Die Sendeuhr tickt, uiautomator liefert keine Ansicht. Dort Bilder, auf dem iPhone auch der Text.
    const zeigt = async (n, bildname) => { if (G.ANDROID) { await G.warte(6000); G.bild(bildname); return true; } const w = await sieht(n + ' Zuschauer', 9000); G.bild(bildname); return w; };
    pruefe('Gastgeber: 0' + (G.ANDROID ? ' (Bild)' : ''), await zeigt(0, 'live-0')); pruefe('Zweites Konto sieht zu: 1 in der Datenbank', rein() === '1'); const takt = setInterval(rein, 5000);
    try { pruefe('Gastgeber: 1' + (G.ANDROID ? ' (Bild)' : ''), await zeigt(1, 'live-1')); } finally { clearInterval(takt); } raus(); pruefe('Gastgeber: wieder 0' + (G.ANDROID ? ' (Bild)' : ''), await zeigt(0, 'live-wieder-0'));
    if (!G.ANDROID) { await G.tipp('live-umfrage-knopf'); await G.tipp('abstimmung-frage'); await G.schreibe('wer gewinnt'); await G.tipp('abstimmung-antwort-0'); await G.schreibe('anna'); await G.tipp('abstimmung-antwort-1'); await G.schreibe('hurensohn'); await G.tipp('karte-senden'); if (!(await sieht('geht hier nicht', 4000)) && (await G.finde('karte-senden', 800))) await G.tipp('karte-senden');
      pruefe('Beleidigende Antwort: Satz im Blatt', await sieht('geht hier nicht'), G.liste()); G.bild('live-filter'); pruefe('… nichts gespeichert', sql(`select count(*) from stream_umfragen where post_id='${pid}'`) === '0'); }
  },
  async zuschauer() {
    const wort = 'sendung' + P.platz + (Date.now() % 1000); sql(`insert into posts(id,user_id,kind,format,title) values('${STREAM}','${DU}','clip','live','${wort}')`);
    await start('videos'); await G.tipp('ansicht-search'); await G.tipp('suche-feld'); await G.schreibe(wort); await G.warte(1500); if (G.ANDROID && /mInputShown=true/.test(G.adb('shell', 'dumpsys', 'input_method'))) { zurueckTaste(); await G.warte(900); }
    const k = await G.finde((e) => e.text.includes(wort) && !/Field|EditText/.test(e.typ), 15000); if (!k) throw new Error('Kachel fehlt\n' + G.liste()); if (!G.ANDROID) { await G.tipp((e) => e.typ === 'Button' && /^(Suchen|search|Search)$/.test(e.text) && e.y > 500); await G.warte(900); } const k2 = await G.finde((e) => e.text.includes(wort) && !/Field|EditText/.test(e.typ)); console.log('  Kachel', JSON.stringify(k2)); G.punkt(k2.x + Math.min(k2.b / 2, 120), k2.y + Math.min(k2.h / 2, 40)); await G.warte(700); /* Die Mitte liegt auf dem iPhone hinter der Tastatur. */ pruefe('Zuschauer liest „1 sieht zu“', await sieht('1 sieht zu', 12000), G.liste()); G.bild('zuschauer'); pruefe('Gastgeber bekommt 1', partner(`select stream_zuschauen('${STREAM}')`) === '1');
    if (G.ANDROID) G.adb('shell', 'input', 'keyevent', '3'); else { G.tue('xcrun', ['simctl', 'launch', G.SIM, 'com.apple.Preferences']); await G.warte(1500); G.bild('hintergrund'); } const seit = Date.now(); pruefe('App im Hintergrund: Gastgeber sieht spätestens nach 22 Sekunden 0', !!(await bis(() => partner(`select stream_zuschauen('${STREAM}')`) === '0', 22000))); console.log(`  0 nach ${Math.round((Date.now() - seit) / 1000)} s, Eintrag ${eintrag()}`);
  },
  /** Gegenprobe ohne unsere App: Macht die Kamera-App des Emulators auch schwarze Fotos? */
  async emulatorkamera() {
    const holen = (von, nach) => execFileSync('/opt/homebrew/share/android-commandlinetools/platform-tools/adb', ['-s', 'emulator-5554', 'pull', von, __dirname + '/android/' + nach], { stdio: 'ignore' });
    G.adb('root'); await G.warte(3000); for (const p of [8171, 3200, 54321]) G.adb('reverse', `tcp:${p}`, `tcp:${p}`);
    const neueste = (ordner) => G.adb('shell', `find ${ordner} -name '*.jpg' -mmin -3 -size +4k -printf '%T@ %p\\n' 2>/dev/null | sort -rn | cut -d' ' -f2-`).trim().split('\n').filter(Boolean);
    G.adb('shell', 'am', 'start', '-a', 'android.media.action.STILL_IMAGE_CAMERA'); await G.warte(5000); const s = await G.finde((e) => /shutter/i.test(e.id), 5000); if (s) { G.punkt(s.x + s.b / 2, s.y + s.h / 2); await G.warte(5000); }
    const k = neueste('/sdcard'); console.log('  Kamera-App', k.slice(0, 3).join(' ')); if (k[0]) holen(k[0], 'emulatorkamera-foto.jpg');
    await start('messenger'); await G.tipp('ansicht-camera'); await G.finde('kamera-ausloeser', 20000); await G.warte(6000); await G.tipp('kamera-ausloeser'); await G.finde('medium-bild', 25000); await G.warte(800);
    const r = neueste('/data/data/host.exp.exponent'); console.log('  Unsere App', r.join('\n    ')); r.slice(0, 3).forEach((d, i) => holen(d, `roh-${i}.jpg`)); pruefe('Dateien zum Vergleich geholt', k.length > 0 && r.length > 0);
  },
  async insight() {
    if (!G.ANDROID) return; const vorher = new Set(sql(`select id from insights where sender_id='${ICH}'`).split('\n')); G.adb('shell', 'pm', 'grant', 'host.exp.exponent', 'android.permission.CAMERA');
    await start('messenger'); await G.tipp('ansicht-camera'); await G.finde('kamera-ausloeser', 20000); await G.warte(7000); G.bild('insight-vorschau'); if (process.env.GALERIE) { await G.tipp('kamera-galerie'); await G.warte(3500); G.bild('galerie'); const p = await G.finde((e) => /^(Photo taken|Foto aufgenommen|Photo|Foto)/.test(e.text) && e.b > 200 && e.h > 200, 6000); if (!p) throw new Error('Galerie\n' + G.liste()); const erste = G.elemente().filter((e) => /^(Photo taken|Foto aufgenommen|Photo|Foto)/.test(e.text) && e.b > 200 && e.h > 200)[0]; G.punkt(erste.x + erste.b / 2, erste.y + erste.h / 2); await G.warte(1500); const f = await G.finde((e) => /^(Done|Fertig|Add|Hinzufügen)/.test(e.text), 2500); if (f) G.punkt(f.x + f.b / 2, f.y + f.h / 2); } else await G.tipp('kamera-ausloeser'); await G.finde('medium-bild', 25000); await G.warte(800); G.bild('insight-foto'); await G.tipp('medium-weiter'); await G.tipp('ziel-insight', 15000);
    await G.warte(1500); G.bild('insight-blatt'); const name = sql(`select name from profiles where id='${DU}'`); if (!(await G.finde((e) => /^An 1 Person/.test(e.text), 1500))) { for (let i = 0; i < 4; i++) { G.wische(0.75, 0.45); await G.warte(700); } await G.tipp((e) => e.typ === 'ViewGroup' && e.text.includes(name) && e.y > 300); } G.bild('insight-wahl');
    await G.tipp((e) => /An \d+ Person(en)? senden/.test(e.text)); pruefe('Insight gesendet: Meldung', await sieht('Insight gesendet', 25000), G.liste()); G.bild('insight-gesendet');
    const neu = sql(`select id||' '||coalesce(media_url,'') from insights where sender_id='${ICH}'`).split('\n').filter((z) => !vorher.has(z.split(' ')[0])); pruefe('Steht beim Empfänger mit Bild', neu.length === 1 && /media\//.test(neu[0]), neu.join()); const pfad = (neu[0] || '').split('/public/media/')[1]; if (pfad) { const r = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/media/${pfad}`, { headers: { apikey: process.env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` } }); const b = Buffer.from(await r.arrayBuffer()); require('node:fs').writeFileSync(__dirname + '/android/insight-datei.jpg', b); pruefe('Gesendete Datei ist ein Bild', r.ok && b.length > 1000 && b[0] === 0xff && b[1] === 0xd8, `${r.status} ${b.length}`); }
    pruefe('Danach reagiert die Kamera', !!(await G.finde('kamera-ausloeser', 10000)));
  },
};
(async () => {
  bestand(); const kontakt = sql(`insert into contacts(user_id,contact_id) values('${ICH}','${DU}') on conflict do nothing returning id`); process.on('exit', () => { if (kontakt) sql(`delete from contacts where id='${kontakt}'`); });
  await G.oeffnen(); const pw = require('../../app/test/_testpasswoerter'); await G.anmelden(P.pruef, pw.PRUEFKONTO_PASS);
  for (const n of process.env.NUR.split(',')) { console.log('\n' + n); try { await W[n](); } catch (e) { pruefe(n + ' läuft durch', false, String(e.message)); try { G.bild('abbruch-' + n); } catch { /* egal */ } } }
  weg(); console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = gut === alle ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); process.exitCode = 2; });
