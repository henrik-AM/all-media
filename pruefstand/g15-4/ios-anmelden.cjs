const u = require('./ios-ui.cjs');
const T = require('../../app/test/_testpasswoerter');
const { konten } = require('../../app/test/_kontenpool');
module.exports = async function anmelden(wer) {
  const k = konten();
  const mail = wer === 'pruef' ? k.pruef : k.partner;
  const pass = wer === 'pruef' ? T.PRUEFKONTO_PASS : T.TESTKONTO_PASS;
  // axe type tippt US-Tastencodes, das Gerät hat deutsche Belegung („@“ → „"“).
  // Darum über die Zwischenablage des Geräts einfügen (Cmd+V).
  const { tippen, loeschen } = require('./ios-tippen.cjs');
  const einfuegen = async (wert) => { await loeschen(40); await tippen(wert); };
  try { await u.tipp(', E-Mail', (e) => e.text.endsWith('E-Mail') && e.typ === 'GenericElement', 5); await u.warte(1500); } catch (e) { console.log('E-Mail-Wahl nicht nötig'); }
  await u.tipp('E-Mail', (e) => e.typ === 'TextField' && ((e.f.y > 300 && e.f.y < 380) || e.text.startsWith('E-Mail')));
  // axe type verschluckt gelegentlich ein Zeichen: nachlesen, bis zu 3 Versuche.
  for (let v = 0; v < 3; v++) {
    await einfuegen(mail);
    const f = u.elemente().find((e) => e.typ === 'TextField' && e.text.includes('@'));
    if (f && f.text.endsWith(mail)) break;
    console.log('      E-Mail wiederholt: ' + (f ? f.text : '?'));
  }
  await u.tipp('Passwort', (e) => e.typ === 'TextField' && e.text === 'Passwort');
  await einfuegen(pass);
  await u.tipp('Anmelden', (e) => e.text === 'Anmelden' && e.typ !== 'StaticText');
  await u.finde('Videos', (e) => e.text.includes('Videos'), 60);
};
if (require.main === module) module.exports(process.argv[2]).then(() => console.log('angemeldet'));
