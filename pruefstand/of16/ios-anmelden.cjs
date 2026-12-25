const u = require('./ios-ui.cjs');
const { loeschen, tippen } = require('./ios-tippen.cjs');
const T = require('../../app/test/_testpasswoerter');
const { konten } = require('../../app/test/_kontenpool');
module.exports = async function anmelden(wer) {
  const k = konten(); const mail = wer === 'pruef' ? k.pruef : k.partner; const pass = wer === 'pruef' ? T.PRUEFKONTO_PASS : T.TESTKONTO_PASS;
  const felder = () => u.elemente().filter((e) => e.typ === 'TextField').sort((a, b) => a.f.y - b.f.y);
  if (!felder().length) { await u.tipp('E-Mail', (e) => e.text.endsWith('E-Mail') && e.typ === 'GenericElement'); await u.warte(1000); }
  for (const [i, wert] of [[0, mail], [1, pass]]) {
    const f = felder()[i].f;
    u.axe('touch', '-x', String(Math.round(f.x + f.width - 20)), '-y', String(Math.round(f.y + f.height / 2)), '--down', '--up', '--delay', '0.1');
    await u.warte(500); await loeschen(30); await tippen(wert);
  }
  console.log('Mail stimmt:', felder()[0].text.endsWith(mail));
  await u.tipp('Anmelden', (e) => e.text === 'Anmelden' && e.typ !== 'StaticText');
  await u.finde('Videos', (e) => e.text.includes('Videos'), 25);
};
if (require.main === module) module.exports(process.argv[2]).then(() => console.log('angemeldet'), (e) => { console.log(String(e.message).slice(0, 200)); process.exitCode = 1; });
