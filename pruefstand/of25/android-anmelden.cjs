// Meldet das Prüfkonto des eigenen Platzes auf dem Emulator an.
const u = require('./android-ui.cjs');
const T = require('../../app/test/_testpasswoerter'); const { konten } = require('../../app/test/_kontenpool');
module.exports = async () => {
  // Nach dem Gesamtlauf: e16-4 meldet fremde Geräte ab, erst dessen Hinweis wegtippen.
  if (u.elemente().some((e) => e.id === 'sitzung-beendet')) { await u.tipp('zf-abmelden'); await u.warte(2500); }
  if (u.elemente().some((e) => e.id === 'anmelden-weg-email')) await u.tipp('anmelden-weg-email');
  await u.tipp('anmelden-email'); await u.text(konten().pruef);
  await u.tipp('anmelden-passwort'); await u.text(T.PRUEFKONTO_PASS);
  u.sh('input', 'keyevent', '4'); await u.warte(800);
  await u.tipp('anmelden-absenden'); await u.finde('bereich-messenger', 60);
};
if (require.main === module) module.exports().then(() => console.log('angemeldet'));
