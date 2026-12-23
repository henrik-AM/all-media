// G15-4 auf Android (EMULATOR, kein Gerät): dieselben Aussagen wie mitteilungen-ios.cjs.
// Ton und Vibration kommen aus dem Systemprotokoll (dumpsys), nicht aus der App.
// Aufruf: … pruefen-lokal.sh -- node ../pruefstand/g15-4/mitteilungen-android.cjs [signale stumm ausnahme neustart]
const u = require('./android-ui.cjs');
const F = require('../../app/test/_mitteilungen_bestand.cjs');
const { M, db, frage, pruefId, partnerId, gruppeName, comName, pruefHandle } = F;
let gut = 0, alle = 0, partner;
const ok = (t, w, d = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${t} ${w ? '' : d}`); };
const bis = async (f, sek = 12) => { const e = Date.now() + sek * 1000; do { if (await f()) return true; await u.warte(400); } while (Date.now() < e); return false; };
const wert = async (k) => (await frage(`select wert from user_settings where user_id='${pruefId}' and schluessel='${k}'`))[0]?.wert;
const gespeichert = (k, w) => bis(async () => (await wert(k)) === w);
const uid = () => u.sh('dumpsys', 'package', u.APP).match(/(?:userId|appId)=(\d+)/)[1];
let UID;
/** Zeitstempel aller Töne und Vibrationen der App. */
function spur() {
  const a = u.sh('dumpsys', 'audio');
  const eigene = new Set([...a.matchAll(new RegExp(`new player piid:(\\d+) uid/pid:${UID}/`, 'g'))].map((m) => m[1]));
  return {
    ton: [...a.matchAll(/^(\S+ \S+) player piid:(\d+) event:started/gm)].filter((m) => eigene.has(m[2])).map((m) => m[1]),
    vib: [...new Set([...u.sh('dumpsys', 'vibrator_manager').matchAll(new RegExp(`^\\s*(\\d\\d-\\d\\d \\S+) \\|.*uid=${UID},`, 'gm'))].map((m) => m[1]))],
  };
}
const neu = (vor, nach) => [nach.ton.filter((t) => !vor.ton.includes(t)).length, nach.vib.filter((t) => !vor.vib.includes(t)).length];
const schreiben = (B, chat, text) => db(B.c.from('messages').insert({ chat_id: chat, sender_id: B.me, text }));
async function einstellungen(titel) { // Reiter „Messenger“/„Videos“/„Communitys“ oben in den Einstellungen
  await u.tipp('bereich-settings');
  for (let i = 0; i < 6; i++) {
    const r = u.elemente().find((e) => (e.info === titel || e.text === titel) && e.y > 200 && e.y < 460 && e.x > 40 && e.x < 1040);
    if (r) { u.sh('input', 'tap', String(Math.round(r.x)), String(Math.round(r.y))); await u.warte(1200); return; }
    u.sh('input', 'swipe', '900', '345', '350', '345', '300'); await u.warte(500);
  }
  throw Error('Reiter ' + titel + '\n' + u.liste());
}
const zeile = async (b, label) => { const id = `einstellung-${b}-${label}`; const e = await u.rolle(id); u.sh('input', 'tap', String(e.x1 + 200), String(Math.round(e.y))); await u.warte(700); }; // links: mittig liegt das „i“
async function wahl(b, label, w) {
  await zeile(b, label); await u.tipp((e) => e.art !== 'TextView' && (e.info === w || e.info.startsWith(w + '.')) && e.y > 700);
  await u.finde((e) => e.id === `einstellung-${b}-${label}` && e.info.endsWith(', ' + w));
}
const zu = async () => { u.sh('input', 'keyevent', '4'); await u.warte(500); if (u.elemente().some((e) => e.id === 'blatt-zurueck')) await u.tipp('blatt-zurueck'); };
async function stumm(name, such) { await u.tipp('Hinzufügen'); await u.tipp('suche-feld'); await u.text(such); u.sh('input', 'keyevent', '66'); await u.tipp(name + ' stummschalten'); }
async function entstummen(name) { if (!u.elemente().some((e) => e.info === name + ' entstummen')) await u.tipp('Stummliste anzeigen'); await u.tipp(name + ' entstummen'); }

const GRUPPEN = {
  async signale({ B, testChat, communityChatAnlegen }) {
    const reihe = (t) => u.finde((e) => e.id === 'chat-' + testChat && e.info.includes(t), 25);
    await einstellungen('Messenger');
    for (const l of ['Nachrichten-Töne', 'Vibration', 'Vorschau anzeigen']) await wahl('messenger', l, 'Aus');
    ok('Vorschau, Ton und Vibration aus gespeichert', await gespeichert('vorschau:messenger', 'Aus') && await gespeichert('toene:messenger', 'Aus') && await gespeichert('vibration:messenger', 'Aus'));
    await u.tipp('bereich-messenger'); let vor = spur(); await schreiben(B, testChat, 'G15 stumm');
    const z = await reihe('Neue Nachricht'); ok('Vorschau aus verbirgt den Text', !z.info.includes('G15 stumm')); await u.warte(2500);
    ok('Aus: weder Ton noch Vibration', String(neu(vor, spur())) === '0,0', String(neu(vor, spur()))); u.bild('01-vorschau-aus');
    await einstellungen('Messenger'); for (const l of ['Nachrichten-Töne', 'Vibration', 'Vorschau anzeigen']) await wahl('messenger', l, 'An');
    await u.tipp('bereich-messenger'); vor = spur(); await schreiben(B, testChat, 'G15 laut'); await reihe('G15 laut'); await u.warte(2500);
    ok('An: Text, ein Ton und eine Vibration', String(neu(vor, spur())) === '1,1', String(neu(vor, spur())));
    const chat = await communityChatAnlegen(); await u.warte(2500); vor = spur();
    await schreiben(B, chat, `Hallo ${pruefHandle} G15 Erwähnung`); await u.warte(20000);
    ok('Erwähnung in Chat und Glocke: ein Hinweis, nicht zwei', String(neu(vor, spur())) === '1,1', String(neu(vor, spur())));
  },
  async stumm({ B, gruppe, com, sprechen }) {
    await einstellungen('Messenger'); await zeile('messenger', 'Mitteilungen stummschalten'); await stumm(gruppeName, 'E16');
    ok('Gruppe stumm', await gespeichert(M.stummSchluessel('messenger', 'g', gruppe), 'an')); u.bild('02-gruppe-stumm');
    const vor = spur(); await schreiben(B, gruppe, 'G15 stumme Gruppe'); await u.warte(5000); ok('Stumme Gruppe: kein Signal', String(neu(vor, spur())) === '0,0');
    await entstummen(gruppeName); ok('Gruppe entstummt', await gespeichert(M.stummSchluessel('messenger', 'g', gruppe), 'aus')); await zu();
    await einstellungen('Videos'); await zeile('videos', 'Mitteilungen stummschalten'); await stumm(partner, partner);
    ok('Profil in Videos stumm', await gespeichert(M.stummSchluessel('videos', 'p', partnerId), 'an')); await entstummen(partner);
    ok('Profil in Videos entstummt', await gespeichert(M.stummSchluessel('videos', 'p', partnerId), 'aus')); await zu();
    await einstellungen('Communitys'); await zeile('communitys', 'Mitteilungen stummschalten'); await stumm(comName, 'E16'); await gespeichert(M.stummSchluessel('communities', 'c', com), 'an');
    ok('Stumme Community: kein Push-to-Talk', (await sprechen(1)).length === 0); await entstummen(comName); await gespeichert(M.stummSchluessel('communities', 'c', com), 'aus');
    ok('Entstummt: genau einmal', (await sprechen(2)).length === 1); await zu();
  },
  async ausnahme({ sprechen }) {
    await einstellungen('Communitys'); await zeile('communitys', 'Stummgeschaltete Profile'); await stumm(partner, partner); await u.warte(1200);
    ok('Global stummes Profil: kein Push-to-Talk', (await sprechen(3)).length === 0); await entstummen(partner); await u.warte(1200); await zu();
    await zeile('communitys', 'Push-to-Talk-Benachrichtigungen'); await u.tipp('stufe-alle_bis_auf'); await u.warte(800);
    for (let i = 0; i < 6 && !u.elemente().some((e) => e.id === 'suche-feld' && e.y < 2200); i++) { u.sh('input', 'swipe', '540', '1900', '540', '1600', '400'); await u.warte(400); } await u.tipp('suche-feld'); await u.text(partner); u.sh('input', 'keyevent', '66'); await u.warte(500);
    const da = () => u.elemente().find((e) => e.info.includes(partner) && e.y < 2250 && e.art !== 'EditText');
    for (let i = 0; i < 4 && !da(); i++) { u.sh('input', 'swipe', '540', '1900', '540', '1300', '400'); await u.warte(500); }
    await u.tipp((e) => e.info.includes(partner) && e.art !== 'EditText');
    ok('Ausnahme gespeichert', await bis(async () => (await frage(`select 1 from visibility_exceptions where user_id='${pruefId}' and bereich='ptt'`)).length === 1)); u.bild('03-ptt-ausnahme');
    ok('Ausgenommen: keine Zustellung', (await sprechen(4)).length === 0);
    for (let i = 0; i < 4 && !u.elemente().some((e) => e.id === 'stufe-alle' && e.y > 900); i++) { u.sh('input', 'swipe', '540', '1100', '540', '1700', '400'); await u.warte(400); }
    await u.tipp('stufe-alle'); await u.warte(1200); ok('Alle: genau einmal', (await sprechen(5)).length === 1); await zu();
  },
  async sperre() { // Profilglocke des Partners, dann Bereich Videos gesperrt, dann wieder frei
    const schl = 'vg:' + partnerId, posts = [];
    const alt = (await frage(`select wert from user_settings where user_id='${pruefId}' and schluessel='${schl}'`))[0]?.wert;
    const zahl = async () => +(await frage(`select count(*) n from notifications where user_id='${pruefId}' and actor_id='${partnerId}' and art='profil_beitrag'`))[0].n;
    const beitrag = async (t) => { posts.push((await frage(`insert into posts(user_id,kind,description) values('${partnerId}','post','${t}') returning id`))[0].id); await u.warte(800); };
    const glocke = async () => { await u.tipp('bereich-videos', 60); await u.tipp('ansicht-profile'); await u.tipp('profil-glocke'); await u.warte(2500); const n = u.elemente().filter((e) => e.art !== 'TextView' && /veröffentlicht|gepostet|Beitrag/.test(e.info) && e.info.includes(partner)).length; return n; };
    try {
      await frage(`delete from notifications where user_id='${pruefId}' and actor_id='${partnerId}' and art='profil_beitrag' returning id`);
      await frage(`insert into user_settings(user_id,schluessel,wert) values('${pruefId}','${schl}','an') on conflict(user_id,schluessel) do update set wert='an' returning user_id`);
      await beitrag('G15 Glocke eins'); const a = [await zahl(), await glocke()]; u.bild('05-profilglocke'); ok('Profilglocke an: genau eine Zeile', String(a) === '1,1', String(a) + '\n' + u.liste()); await zu();
      await frage(`insert into blocks(user_id,blocked_user_id,bereich) values('${pruefId}','${partnerId}','videos') returning user_id`);
      await beitrag('G15 Glocke zwei'); u.beenden(); await u.starten(); const b = [await zahl(), await glocke()]; u.bild('06-gesperrt'); ok('In Videos gesperrt: nichts Neues (frühere Zeile bleibt)', String(b) === '1,1', String(b)); await zu();
      await frage(`delete from blocks where user_id='${pruefId}' and blocked_user_id='${partnerId}' and bereich='videos' returning user_id`);
      await beitrag('G15 Glocke drei'); const c = await zahl(); ok('Entsperrt: wieder genau eine neue Zeile', c === 2, String(c));
    } finally {
      await frage(`delete from blocks where user_id='${pruefId}' and blocked_user_id='${partnerId}' and bereich='videos' returning user_id`);
      for (const p of posts) await frage(`delete from posts where id='${p}' returning id`);
      await frage(`delete from notifications where user_id='${pruefId}' and actor_id='${partnerId}' and art='profil_beitrag' returning id`);
      await frage(alt == null ? `delete from user_settings where user_id='${pruefId}' and schluessel='${schl}' returning user_id` : `update user_settings set wert='${alt}' where user_id='${pruefId}' and schluessel='${schl}' returning user_id`);
    }
  },
  async neustart({ sprechen }) {
    await einstellungen('Communitys'); await wahl('communitys', 'Vorschau anzeigen', 'Aus'); await gespeichert('vorschau:communities', 'Aus');
    u.beenden(); ok('App beendet: serverseitig zugestellt', (await sprechen(6)).length === 1); await u.starten();
    await u.tipp('bereich-communities', 60); await u.tipp('ansicht-profile'); await u.tipp('profil-glocke');
    await u.finde((e) => e.info.includes('Neue Mitteilung') || e.text === 'Neue Mitteilung'); u.bild('04-nach-neustart'); ok('Nach Neustart in der Glocke, ohne Inhalt', true); await zu();
  },
};
(async () => {
  UID = uid(); partner = (await frage(`select name from profiles where id='${partnerId}'`))[0].name;
  for (const n of process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(GRUPPEN)) {
    const t = Date.now(); console.log('\n' + n); const f = await F.aufbauen();
    try { u.beenden(); await u.starten(); await u.finde('bereich-settings', 60); await u.warte(2500); await GRUPPEN[n](f); } catch (e) { ok(n + ' läuft durch', false, e.message.slice(0, 2500)); u.bild('fehler-' + n); } finally { await f.ende(); }
    console.log(`(${Math.round((Date.now() - t) / 1000)} s)`);
  }
  console.log(`${gut} von ${alle} Android-Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})();
