// Generelles Feedback (Dezember 2026) Kasten 2, A4 (Schema 181): Altkonto ohne Geburtsdatum in der App.
// Aufruf: node altkonto-nativ.cjs ios|android. Ausgangszustand des Prüfkontos wird wiederhergestellt.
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
  W.nurLokal(); const [vorher] = await frage(`select geburtsdatum::text d,status from public.konto_alter where user_id='${ich.id}'`);
  const feld = async (wert) => { await u.tipp(ios ? 'Geburtsdatum' : (e) => e.art === 'EditText', ios ? (e) => /TextField|TextArea/.test(e.typ) : 20, 30); if (ios) await require('../g15-4/ios-tippen.cjs').tippen(wert); else await u.text(wert); };
  try {
    await anmelden();
    await frage(`update public.konto_alter set status='ohne_datum',geburtsdatum=null where user_id='${ich.id}' returning user_id`);
    await neustart(); ok('Altkonto sieht „Geburtsdatum fehlt“', await text(/Geburtsdatum fehlt/, 90)); await u.warte(1500);
    ok('Abmelden und Konto löschen erreichbar', istDa(/Abmelden/) && istDa(/Konto löschen/)); bild('altkonto');
    // Kaltstart ohne Netz: Der gemerkte Sperrstand gilt, die leere App erscheint nicht.
    await feld('14031980'); bild('altkonto-ausgefuellt'); await tipp(/^Speichern$/);
    ok('Datum gespeichert, wieder in der App', await text(/Messenger/, 30) && !istDa(/Geburtsdatum fehlt/)); bild('altkonto-offen');
    const [z] = await frage(`select geburtsdatum::text d,public.konto_stand('${ich.id}') s from public.konto_alter where user_id='${ich.id}'`); ok('In der Datenbank frei mit Datum', z.d === '1980-03-14' && z.s === 'frei', JSON.stringify(z));
  } catch (e) { ok('Lauf', false, e.message.slice(0, 2200)); bild('fehler-altkonto'); }
  finally { if (vorher) await frage(`update public.konto_alter set geburtsdatum=${vorher.d ? `'${vorher.d}'` : 'null'},status='${vorher.status}' where user_id='${ich.id}' returning user_id`); }
  console.log(`${gut} von ${alle} bestanden`); process.exit(gut === alle ? 0 : 1);
})();
