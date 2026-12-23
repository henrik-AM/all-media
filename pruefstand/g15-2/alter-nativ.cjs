// G15-2 V3, A5.2 und A12 in der App. Aufruf: node alter-nativ.cjs ios|android  [zeigen]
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
(async () => {
  W.nurLokal(); let kind; const [vorher] = await frage(`select geburtsdatum::text d,status,land,mindestalter from public.konto_alter where user_id='${ich.id}'`);
  try {
    await anmelden(); if (process.argv[3] === 'zeigen') { console.log(u.liste()); return; }
    // Das Expo-Zahnrad liegt sonst auf dem Zurück-Knopf der Blätter.
    if (ios) { u.axe('swipe', '--start-x', '35', '--start-y', '633', '--end-x', '375', '--end-y', '180', '--duration', '1.2', '--delta', '5'); await u.warte(800); }
    // A5.2: Elternteil ohne Datum — Blatt über dem Zustimmungsfenster (auf iOS ein Fenster über dem anderen)
    kind = await W.anlegen(frage, 'nk');
    await frage(`delete from public.konto_alter where user_id='${ich.id}' returning user_id`);
    await frage(`update public.konto_alter set status='wartet',geburtsdatum=(now()-interval '12 years 40 days')::date,mindestalter=16,eltern_id='${ich.id}' where user_id='${kind.id}' returning user_id`);
    ok('Elternblatt erscheint', await text(/Zustimmung als Elternteil/, 60));
    await tipp(/^Zustimmen$/); ok('Ohne eigenes Datum keine Zustimmung', await text(/Mein Geburtsdatum eintragen/) && await stand(kind.id) === 'wartet'); bild('eltern-ohne-datum');
    await tipp(/^Mein Geburtsdatum eintragen$/); ok('Eingabe liegt sichtbar über dem Elternblatt', await text(/Trag dein Geburtsdatum einmal ein/, 10)); 
    await fuelle(/Geburtsdatum|TT\.MM/, '02051985'); await tipp(/^Weiter$/); ok('Fragt vor dem Festschreiben nach', await text(/02\.05\.1985 richtig/)); bild('datum-frage');
    await tipp(/^Ja, speichern$/); ok('Danach fest', await text(/Dein Geburtsdatum steht fest/)); bild('datum-fest');
    ok('In der Datenbank', (await frage(`select geburtsdatum::text d from public.konto_alter where user_id='${ich.id}'`))[0]?.d === '1985-05-02');
    await tipp(/^Zurück$/); await u.warte(1000); await tipp(/^Zustimmen$/); ok('Mit Datum: Kind ist frei', await db(async () => await stand(kind.id) === 'frei'));
    // V3: Einstellungen zeigen es nur noch an
    await u.warte(1000); await tipp(/Einstellungen$/); await u.warte(1200); await tipp(/^Geburtsdatum/); ok('Einstellungen: nur Anzeige', await text(/02\.05\.1985/) && !istDa(/Trag dein Geburtsdatum/)); await tipp(/^Zurück$/); await u.warte(800);
    // A12: Moderation pausiert (hier per Datenbank; der Moderationsweg selbst läuft in expo-web-alter.cjs)
    await frage(`insert into public.alter_pruefungen(user_id,vorher,begruendung) values('${ich.id}','frei','Prüflauf: Eine Person nennt eine 5. Klasse.') returning id`);
    await frage(`update public.konto_alter set status='alter_pruefen' where user_id='${ich.id}' returning user_id`);
    if (ios) { u.xcrun('launch', 'com.apple.Preferences'); await u.warte(1500); u.xcrun('launch', 'host.exp.Exponent'); } else { u.sh('input', 'keyevent', '3'); await u.warte(1500); /* App-Wechsler: der Startbefehl öffnet nur das Expo-Menü */ u.sh('input', 'keyevent', '187'); await u.warte(1500); u.sh('input', 'keyevent', '187'); }
    ok('Laufende App sperrt beim Zurückkehren', await text(/Wir prüfen dein Alter/, 15)); if (!istDa(/Wir prüfen dein Alter/)) { await neustart(); await text(/Wir prüfen dein Alter/, 60); }
    ok('Grund steht da', istDa(/5\. Klasse/)); bild('gesperrt');
    await fuelle(/Stellungnahme|Warum stimmt/, 'Ich bin erwachsen'); if (ios) bild('tastatur'); await tipp(/^Stellungnahme senden$/);
    ok('Stellungnahme gespeichert', !!(await db(async () => (await frage(`select antwort from public.alter_pruefungen where user_id='${ich.id}'`))[0]?.antwort))); ok('Zeigt „angekommen“', await text(/Stellungnahme ist angekommen/)); bild('angekommen');
    await tipp(/^Mein Geburtsdatum war falsch$/); ok('Weg zum richtigen Datum', await text(/Elternteil fragen/)); bild('berichtigen');
    await frage(`update public.konto_alter set status='frei' where user_id='${ich.id}' returning user_id`); await frage(`delete from public.alter_pruefungen where user_id='${ich.id}' returning id`);
    ok('Nach der Freigabe öffnet die App von selbst', await text(/Einstellungen/, 40));
  } catch (e) { ok('Lauf', false, e.message.slice(0, 1800)); bild('fehler'); }
  finally {
    await frage(`delete from public.alter_pruefungen where user_id='${ich.id}' returning id`);
    if (vorher) await frage(`insert into public.konto_alter(user_id,geburtsdatum,land,mindestalter,status) values('${ich.id}','${vorher.d}','${vorher.land}',${vorher.mindestalter},'${vorher.status}') on conflict (user_id) do update set geburtsdatum=excluded.geburtsdatum,status=excluded.status,land=excluded.land,mindestalter=excluded.mindestalter returning user_id`);
    if (kind) await W.weg(frage, kind.id);
  }
  console.log(`${gut} von ${alle} bestanden`); process.exit(gut === alle ? 0 : 1);
})();
