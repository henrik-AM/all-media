// G15-2, Rest: Meldegrund „Zu jung“, Datum berichtigen und Warten-Bildschirm mit offener Tastatur.
// Aufruf: node alter-nativ-rest.cjs ios|android  [zeigen]
// iOS = Prüfkonto, Android (EMULATOR) = Partnerkonto des eigenen Platzes, darum gleichzeitig möglich.
// Der Ausgangszustand des Kontos (konto_alter) wird am Ende wiederhergestellt.
const path = require('node:path');
const art = process.argv[2]; const ios = art === 'ios';
const u = require(`../g15-4/${art}-ui.cjs`);
const { frage } = require('../../app/test/_aufraeumen');
const W = require('../../app/test/_wegwerfkonto'); const { konten } = require('../../app/test/_kontenpool'); const T = require('../../app/test/_testpasswoerter');
const P = konten(); const ich = ios ? { id: P.pruefId, mail: P.pruef, pass: T.PRUEFKONTO_PASS } : { id: P.partnerId, mail: P.partner, pass: T.TESTKONTO_PASS };
let gut = 0, alle = 0; const ok = (t, w, d = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${t} ${w ? '' : d}`); };
const alles = () => { try { return u.elemente().map((e) => `${e.text || ''} ${e.info || ''}`).join('\n'); } catch { return ''; } };
const text = async (re, sek = 20) => { const e = Date.now() + sek * 1000; do { if (re.test(alles())) return true; await u.warte(400); } while (Date.now() < e); return false; };
const db = async (f, sek = 12) => { const e = Date.now() + sek * 1000; for (;;) { const w = await f(); if (w || Date.now() > e) return w; await u.warte(400); } };
const passt = (re) => (e) => re.test(e.text || '') || re.test(e.info || '');
const knopf = (re) => (e) => passt(re)(e) && e.typ !== 'Application' && e.typ !== 'StaticText';
const tipp = (re, sek = 20) => ios ? u.tipp(String(re), knopf(re), sek * 2) : u.tipp(passt(re), sek);
const wisch = (runter) => ios ? u.scroll(200, runter ? 440 : 250, 200, runter ? 300 : 440) : u.sh('input', 'swipe', '540', runter ? '1700' : '900', '540', runter ? '900' : '1700', '400');
const tastaturWeg = () => { if (!ios) u.sh('input', 'keyevent', '4'); };
async function fuelle(re, wert) {
  if (ios) { await u.tipp(String(re), (e) => /TextField|TextArea/.test(e.typ) && re.test(e.text || ''), 30); await require('../g15-4/ios-tippen.cjs').tippen(wert); }
  else { await u.tipp((e) => e.art === 'EditText' && (re.test(e.text) || re.test(e.info))); await u.text(wert); tastaturWeg(); await u.warte(500); }
}
const bild = (n) => { const fs = require('node:fs'); u.bild('g152-' + n); const von = path.join(__dirname, '../g15-4', art, `g152-${n}.png`); fs.mkdirSync(path.join(__dirname, art), { recursive: true }); fs.renameSync(von, path.join(__dirname, art, n + '.png')); };
const neustart = async () => { if (ios) { try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} } else u.beenden(); await u.warte(1200); await u.starten(); };
const stand = async (id) => (await frage(`select public.konto_stand('${id}') s`))[0].s;
const istDa = (re) => re.test(alles());
async function anmelden() {
  await neustart(); await text(/Einstellungen|E-Mail/, 90); await u.warte(1500);
  if (istDa(/Einstellungen/)) return;
  if (ios) return require('../g15-4/ios-anmelden.cjs')('pruef');
  await u.tipp('anmelden-weg-email'); await u.tipp('anmelden-email'); await u.text(ich.mail); await u.tipp('anmelden-passwort'); await u.text(ich.pass); tastaturWeg(); await u.warte(800); await u.tipp('anmelden-absenden'); await u.finde('bereich-messenger', 60);
}
const NAME = ios ? 'David König' : 'Anna Schmidt', KOPF = new RegExp('^' + NAME), MELDEN = new RegExp(NAME.split(' ')[0] + '.*melden$');
(async () => {
  W.nurLokal(); let eltern; const [vorher] = await frage(`select geburtsdatum::text d,status,land,mindestalter,eltern_id from public.konto_alter where user_id='${ich.id}'`);
  const nr = '+49155' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
  try {
    await anmelden(); await text(KOPF, 30);
    if (ios) { u.axe('swipe', '--start-x', '35', '--start-y', '633', '--end-x', '375', '--end-y', '180', '--duration', '1.2', '--delta', '5'); await u.warte(800); }
    await tipp(ios ? /ansehen, David König, / : /^Anna Schmidt, /); await u.warte(2000);
    if (process.argv[3] === 'zeigen') { console.log(u.liste()); return; }
    await tipp(KOPF); await u.warte(1500); for (let n = 0; n < 12 && !u.elemente().some((e) => MELDEN.test(`${e.text || ''}`) && (ios ? e.f.y < 760 : e.y < 2260)); n++) { ios ? u.scroll(200, 700, 200, 300) : u.sh('input', 'swipe', '540', '1800', '540', '900', '300'); await u.warte(400); }
    await u.warte(1200); await tipp(MELDEN); if (!(await text(/Worum geht es/, 6))) await tipp(MELDEN); await text(/Worum geht es/);
    for (let n = 0; n < 12 && !u.elemente().some((e) => /^Zu jung für All Media/.test(`${e.text || e.info || ''}`) && (ios ? e.f.y < 760 : e.y < 2000)); n++) { ios ? u.scroll(200, 700, 200, 500) : u.sh('input', 'swipe', '540', '1900', '540', '1400', '300'); await u.warte(400); }
    bild('melden-grund'); await tipp(/^Zu jung für All Media/); ok('Meldegrund wählbar', await text(/Grund:/)); bild('melden-details');
    if (ios) { await u.tipp('Text', (e) => /TextArea|TextField/.test(e.typ), 30); await require('../g15-4/ios-tippen.cjs').tippen('Wirkt sehr jung'); } else { await u.tipp('melden-text'); await u.text('Wirkt sehr jung'); tastaturWeg(); await u.warte(600); } if (ios) { u.scroll(200, 440, 200, 250); await u.warte(600); }
    if (ios) await tipp(/bestem Wissen und Gewissen/); else await u.tipp('melden-haken'); bild('melden-ausgefuellt'); if (ios) await tipp(/^Senden$/); else await u.tipp('melden-senden');
    ok('Meldung gespeichert', !!(await db(async () => (await frage(`select 1 from public.reports where reported_by='${ich.id}' and kategorie='zu_jung' and target_type='user'`))[0])));
    // A12: Datum berichtigen, Tastatur offen
    eltern = await W.anlegen(frage, 'ne'); await frage(`update public.profiles set phone='${nr}' where id='${eltern.id}' returning id`);
    await frage(`insert into public.alter_pruefungen(user_id,vorher,begruendung) values('${ich.id}','frei','Prüflauf: Eine Person nennt eine 5. Klasse.') returning id`); await frage(`update public.konto_alter set status='alter_pruefen' where user_id='${ich.id}' returning user_id`);
    await neustart(); await text(/Wir prüfen dein Alter/, 60); await u.warte(1500); await tipp(/^Mein Geburtsdatum war falsch$/);
    const jahr = new Date().getFullYear() - 13; const feldOhneZurueck = async (re, wert) => { await u.tipp(ios ? String(re) : (e) => e.art === 'EditText' && (re.test(e.text) || re.test(e.info)), ios ? (e) => /TextField|TextArea/.test(e.typ) && re.test(e.text || '') : 20, 30); if (ios) await require('../g15-4/ios-tippen.cjs').tippen(wert); else await u.text(wert); };
    await feldOhneZurueck(/Richtiges Geburtsdatum/, `0101${jahr}`); await feldOhneZurueck(/Telefonnummer deines/, nr); bild('berichtigen-tastatur'); await tipp(/^Elternteil fragen$/);
    ok('Mit offener Tastatur abgeschickt: wartet auf Elternteil', !!(await db(async () => { const [z] = await frage(`select status,eltern_id from public.konto_alter where user_id='${ich.id}'`); return z.status === 'wartet' && z.eltern_id === eltern.id; }))); ok('Warten-Bildschirm', await text(/Warte auf Zustimmung/)); bild('wartet');
    // Warten-Bildschirm mit Eingabefeld, Tastatur offen
    await frage(`update public.konto_alter set eltern_id=null where user_id='${ich.id}' returning user_id`); await neustart(); ok('Ohne Elternteil: Eingabefeld', await text(/Zustimmung nötig/, 60)); await u.warte(1500);
    await feldOhneZurueck(/Telefonnummer deines/, nr); bild('warten-tastatur'); await tipp(/^Anfrage senden$/);
    ok('Mit offener Tastatur angefragt', !!(await db(async () => (await frage(`select eltern_id from public.konto_alter where user_id='${ich.id}'`))[0].eltern_id === eltern.id)));
  } catch (e) { ok('Lauf', false, e.message.slice(0, 2200)); bild('fehler-rest'); }
  finally {
    await frage(`delete from public.alter_pruefungen where user_id='${ich.id}' returning id`); await frage(`delete from public.moderation_protokoll where wer='${ich.id}' and was='alter_selbst_berichtigt' returning nr`);
    await frage(`delete from public.notifications where target_id in (select id from public.reports where reported_by='${ich.id}' and kategorie='zu_jung') returning id`); await frage(`delete from public.reports where reported_by='${ich.id}' and kategorie='zu_jung' returning id`);
    if (vorher) await frage(`update public.konto_alter set geburtsdatum='${vorher.d}',status='${vorher.status}',land='${vorher.land}',mindestalter=${vorher.mindestalter},eltern_id=${vorher.eltern_id ? `'${vorher.eltern_id}'` : 'null'} where user_id='${ich.id}' returning user_id`);
    if (eltern) await W.weg(frage, eltern.id);
  }
  console.log(`${gut} von ${alle} bestanden`); process.exit(gut === alle ? 0 : 1);
})();
