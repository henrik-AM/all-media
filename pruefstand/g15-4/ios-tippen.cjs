// Tippen auf dem eigenen Gerät: Tastaturereignisse (Cmd+V, Backspace) kommen
// hier nicht an, nur `axe type`. „@“ fällt dabei weg → über die Bildschirmtaste.
const u = require('./ios-ui.cjs');
async function loeschen(anzahl) {
  const taste = await u.finde('delete', (e) => e.typ === 'Button' && /^delete$/i.test(e.text || ''), 10);
  const x = String(Math.round(taste.f.x + taste.f.width / 2)), y = String(Math.round(taste.f.y + taste.f.height / 2));
  for (let i = 0; i < anzahl; i++) u.axe('touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.05');
  await u.warte(300);
}
async function tippen(wert) {
  const teile = wert.split('@');
  for (let i = 0; i < teile.length; i++) {
    if (teile[i]) u.text(teile[i]);
    if (i < teile.length - 1) await u.tipp('@', (e) => e.typ === 'Button' && e.text === '@');
  }
  await u.warte(300);
}
module.exports = { loeschen, tippen };
