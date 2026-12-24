// Tippen auf dem eigenen Gerät: Tastaturereignisse (Cmd+V, Backspace) kommen
// hier nicht an, nur `axe type`. „@“ fällt dabei weg → über die Bildschirmtaste.
const u = require('./ios-ui.cjs');
async function loeschen(anzahl) {
  // Ohne Bildschirmtastatur (Mac-Tastatur verbunden, US-Belegung): Rücktaste als HID-Code.
  let taste; try { taste = await u.finde('delete', (e) => e.typ === 'Button' && /^delete$/i.test(e.text || ''), 4); } catch { for (let i = 0; i < anzahl; i++) u.axe('key', '42'); await u.warte(300); return; }
  const x = String(Math.round(taste.f.x + taste.f.width / 2)), y = String(Math.round(taste.f.y + taste.f.height / 2));
  for (let i = 0; i < anzahl; i++) u.axe('touch', '-x', x, '-y', y, '--down', '--up', '--delay', '0.05');
  await u.warte(300);
}
async function tippen(wert) {
  const teile = wert.split('@');
  for (let i = 0; i < teile.length; i++) {
    if (teile[i]) u.text(teile[i]);
    if (i < teile.length - 1) { try { await u.tipp('@', (e) => e.typ === 'Button' && e.text === '@', 4); } catch { u.axe('key-combo', '--modifiers', '225', '--key', '31'); } }
  }
  await u.warte(300);
}
module.exports = { loeschen, tippen };
