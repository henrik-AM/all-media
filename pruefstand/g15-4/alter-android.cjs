// G15-2 A1 auf Android (EMULATOR): neutrale Altersabfrage, Gerät merkt sich die Frist auch nach Neustart.
// Meldet das Prüfkonto ab. Es wird kein Konto angelegt.
const u = require('./android-ui.cjs');
const { frage } = require('../../app/test/_mitteilungen_bestand.cjs');
let gut = 0, alle = 0; const ok = (t, w, d = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${t} ${w ? '' : d}`); };
const da = (re) => u.elemente().some((e) => re.test(e.text + ' ' + e.info));
const zahl = async () => +(await frage('select count(*) n from auth.users'))[0].n;
const feld = async (was, wert) => { let e; for (let i = 0; i < 8 && !(e = u.elemente().find((x) => x.art === 'EditText' && (x.id === was || x.info === was))); i++) { u.sh('input', 'swipe', '540', '1500', '540', '1000', '300'); await u.warte(400); } if (!e) throw Error(was + ' fehlt\n' + u.liste()); u.sh('input', 'tap', String(Math.round(e.x)), String(Math.round(e.y))); await u.warte(400); u.sh('input', 'keyevent', 'KEYCODE_MOVE_END'); u.sh('input', 'keyevent', ...Array(30).fill('67')); await u.text(wert); u.sh('input', 'keyevent', '4'); await u.warte(500); };
const senden = async () => { await u.rolle('anmelden-absenden', 6).catch(() => {}); await u.tipp('anmelden-absenden'); await u.warte(1500); };
const fehler = async () => { for (let i = 0; i < 8; i++) { const e = u.elemente().find((x) => x.id === 'anmelden-fehler'); if (e) return e.text; u.sh('input', 'swipe', '540', '900', '540', '1500', '300'); await u.warte(400); } return ''; };
const formular = async (datum) => { await u.tipp('anmelden-weg-email', 60); await u.tipp((e) => /Noch kein Konto/.test(e.text + e.info)); await feld('anmelden-email', 'paket-e-ohne@all-media.app'); await feld('anmelden-passwort', 'Nur-ein-Test-1!'); await feld('Benutzername', 'paketeohne' + String(Date.now()).slice(-6)); await feld('Telefonnummer', '+4915123456789'); await feld('Geburtsdatum', datum); };
(async () => {
  const vor = await zahl(), kind = `1204${new Date().getFullYear() - 14}`;
  try {
    u.beenden(); await u.starten(); await u.warte(12000);
    if (u.elemente().some((e) => e.id === 'bereich-settings')) { await u.tipp('bereich-settings'); await u.rolle('Abmelden', 60); await u.tipp('Abmelden'); await u.warte(1500); if (!u.elemente().some((e) => e.id.startsWith('anmelden-'))) await u.tipp((e) => /^Abmelden$/i.test(e.text || e.info)); }
    await formular(kind); ok('Vor dem Absenden kein Hinweis', !da(/Zustimmung eines Elternteils|deines Elternteils/));
    await senden(); let hinweis = false; for (let i = 0; i < 8 && !(hinweis = da(/Telefonnummer deines Elternteils/)); i++) { u.sh('input', 'swipe', '540', i < 4 ? '1500' : '900', '540', i < 4 ? '1000' : '1400', '300'); await u.warte(400); }
    ok('Nach dem Absenden Hinweis und Elternfeld', hinweis, u.liste()); u.bild('07-altershinweis');
    await feld('Geburtsdatum', '12041990'); await senden(); const f = await fehler(); ok('Älteres Datum abgewiesen', /vor Kurzem ein Geburtsdatum/.test(f), f);
    u.beenden(); await u.starten(); await formular('12041990'); await senden(); const n = await fehler(); ok('Nach App-Neustart weiter abgewiesen', /vor Kurzem ein Geburtsdatum/.test(n), n); u.bild('08-nach-neustart');
  } catch (e) { ok('Lauf', false, e.message.slice(0, 2500)); u.bild('fehler-alter'); }
  ok('Kein Konto angelegt', (await zahl()) === vor); console.log(`${gut} von ${alle} bestanden`); process.exit(gut === alle ? 0 : 1);
})();
