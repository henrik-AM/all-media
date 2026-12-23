// G15-2 A1 auf iOS (Simulator): neutrale Altersabfrage, Frist hält über den App-Neustart (Schlüsselbund).
// Meldet das Prüfkonto ab. Es wird kein Konto angelegt.
const u = require('./ios-ui.cjs'); const { tippen, loeschen } = require('./ios-tippen.cjs');
const { frage } = require('../../app/test/_mitteilungen_bestand.cjs');
let gut = 0, alle = 0; const ok = (t, w, d = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${t} ${w ? '' : d}`); };
const zahl = async () => +(await frage('select count(*) n from auth.users'))[0].n;
const texte = () => { try { return u.elemente().map((e) => e.text || '').join('\n'); } catch { return ''; } };
const warteText = async (re, sek = 60) => { const e = Date.now() + sek * 1000; while (Date.now() < e) { if (re.test(texte())) return true; await u.warte(600); } return false; };
const knopf = (re) => (e) => re.test(e.text || '') && e.typ !== 'Application';
const tastaturFrei = (e) => e.f.y > 60 && e.f.y + e.f.height < 520;
async function feld(re, wert, leer = 0) {
  const f = (e) => e.typ === 'TextField' && re.test(e.text || '');
  for (let i = 0; i < 8; i++) { const e = u.elemente().find(f); if (e && tastaturFrei(e)) break; const hoch = !e || e.f.y > 300; u.scroll(20, hoch ? 450 : 250, 20, hoch ? 300 : 400); await u.warte(500); }
  await u.tipp(String(re), f); if (leer) await loeschen(leer); await tippen(wert);
}
async function senden() { for (let i = 0; i < 8; i++) { const e = u.elemente().find((x) => /^Registrieren$/.test(x.text || '') && x.typ !== 'StaticText'); if (e && e.f.y > 60 && e.f.y + e.f.height < 520) break; u.scroll(20, 450, 20, 250); await u.warte(500); } await u.tipp('Registrieren', (e) => /^Registrieren$/.test(e.text || '') && e.typ !== 'StaticText'); await u.warte(1200); }
async function formular(datum) {
  await warteText(/E-Mail/); await u.tipp('E-Mail', (e) => e.text.endsWith('E-Mail') && e.typ === 'GenericElement'); await u.warte(1200);
  for (let i = 0; i < 5 && !u.elemente().some((e) => /Noch kein Konto/.test(e.text || '') && e.f.y < 800); i++) { u.scroll(20, 600, 20, 350); await u.warte(400); }
  await u.tipp('Noch kein Konto', knopf(/Noch kein Konto/)); await u.warte(800);
  await feld(/^E-Mail/, 'paket-e-ohne@all-media.app'); await feld(/^Benutzername/, 'pk' + String(Date.now()).slice(-6)); await feld(/^Telefonnummer( \||$)/, '+4915123456789'); await feld(/^Geburtsdatum/, datum); await feld(/^Passwort/, 'Nur-ein-Test-1!');
}
// Die gemerkte Frist gilt 24 h: Schlüsselbund NUR dieses Prüfgeräts leeren, sonst startet der Lauf mit Hinweis.
const leeren = () => u.xcrun('keychain', 'reset');
(async () => {
  const vor = await zahl(), kind = `1204${new Date().getFullYear() - 14}`;
  try {
    try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} leeren(); await u.warte(1000); await u.starten(); await warteText(/Einstellungen|E-Mail/, 90); await u.warte(2000);
    if (process.argv[2] === 'zeigen') { console.log(u.liste()); return; }
    if (/Einstellungen/.test(texte())) {
      await u.tipp('Einstellungen', knopf(/Einstellungen$/)); await u.warte(1500);
      for (let i = 0; i < 30 && !u.elemente().some((e) => e.text === 'Abmelden' && e.f.y > 100 && e.f.y < 740); i++) { u.scroll(200, 700, 200, 150); await u.warte(250); }
      await u.tipp('Abmelden', knopf(/^Abmelden$/)); await u.warte(1500); if (!/E-Mail/.test(texte())) await u.tipp('Abmelden', (e) => e.text === 'Abmelden' && e.typ === 'Button');
    }
    await formular(kind); ok('Vor dem Absenden kein Hinweis', !/deines Elternteils|Zustimmung eines Elternteils/.test(texte()));
    await senden(); ok('Nach dem Absenden Hinweis und Elternfeld', await warteText(/Telefonnummer deines Elternteils/, 8), u.liste()); u.bild('07-altershinweis');
    await feld(/^Geburtsdatum/, '12041990', 10); await senden(); ok('Älteres Datum abgewiesen', await warteText(/vor Kurzem ein Geburtsdatum/, 8), u.liste());
    u.xcrun('terminate', 'host.exp.Exponent'); await u.warte(1500); await u.starten(); await formular('12041990'); await senden(); ok('Nach App-Neustart weiter abgewiesen', await warteText(/vor Kurzem ein Geburtsdatum/, 8), u.liste()); u.bild('08-nach-neustart');
  } catch (e) { ok('Lauf', false, e.message.slice(0, 2500)); u.bild('fehler-alter'); }
  leeren(); ok('Kein Konto angelegt', (await zahl()) === vor); console.log(`${gut} von ${alle} bestanden`); process.exit(gut === alle ? 0 : 1);
})();
