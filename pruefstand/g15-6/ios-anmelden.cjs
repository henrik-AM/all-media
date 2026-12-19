const u = require('./ios-ui.cjs');
const T = require('../../app/test/_testpasswoerter');
const { konten } = require('../../app/test/_kontenpool');
module.exports = async function anmelden(wer) {
  const k = konten();
  const mail = wer === 'pruef' ? k.pruef : k.partner;
  const pass = wer === 'pruef' ? T.PRUEFKONTO_PASS : T.TESTKONTO_PASS;
  // axe type tippt US-Tastencodes, das Gerät hat deutsche Belegung („@“ → „"“).
  // Darum über die Zwischenablage des Geräts einfügen (Cmd+V).
  const einfuegen = async (wert) => {
    require('node:child_process').execFileSync('xcrun', ['simctl', 'pbcopy', u.id], { input: wert });
    await u.warte(300);
    u.axe('key-combo', '--modifiers', '227', '--key', '4');
    u.axe('key', '42');
    u.axe('key-combo', '--modifiers', '227', '--key', '25');
    await u.warte(600);
  };
  try { await u.tipp(', E-Mail', (e) => e.text.endsWith('E-Mail') && e.typ === 'GenericElement', 5); await u.warte(1500); } catch (e) { console.log('E-Mail-Wahl nicht nötig'); }
  await u.tipp('E-Mail', (e) => e.typ === 'TextField' && e.f.y < 430 && e.f.y > 350);
  await einfuegen(mail);
  await u.tipp('Passwort', (e) => e.typ === 'TextField' && e.f.y > 430 && e.f.y < 500);
  await einfuegen(pass);
  await u.tipp('Anmelden', (e) => e.text === 'Anmelden' && e.typ !== 'StaticText');
  await u.finde('Videos', (e) => e.text.includes('Videos'), 60);
};
if (require.main === module) module.exports(process.argv[2]).then(() => console.log('angemeldet'));
