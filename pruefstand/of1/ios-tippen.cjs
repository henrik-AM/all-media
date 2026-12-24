// Tippen auf dem Gerät mit deutscher Belegung: `axe type` schickt US-Tastencodes.
const u = require('./ios-ui.cjs');
const DE = { y: 'z', z: 'y', Y: 'Z', Z: 'Y', '-': '/', '_': '?', '/': '&', '+': ']', '?': '_', ':': '>', ';': '<', '#': '\\', "'": '|', '=': ')', '(': '*', ')': '(', '&': '^', '"': '@' };
async function loeschen(anzahl) { for (let i = 0; i < anzahl; i++) u.axe('key', '42'); await u.warte(200); }
async function tippen(wert) {
  const teile = wert.split('@');
  for (let i = 0; i < teile.length; i++) {
    if (teile[i]) u.text([...teile[i]].map((z) => DE[z] ?? z).join(''));
    if (i < teile.length - 1) u.axe('key-combo', '--modifiers', '226', '--key', '15');
  }
  await u.warte(300);
}
module.exports = { loeschen, tippen };
