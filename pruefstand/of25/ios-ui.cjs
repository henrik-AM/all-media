const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { baumAbflachen } = require('../../app/tools/ui-sichtbar');
const id = process.env.IOS_ID || '5453D173-7080-4986-8A0D-B0765EDC1841';
const metro = 'exp://127.0.0.1:' + (process.env.EXPO_PORT || 8171) + '';
const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tue = (cmd, args, opt = {}) => execFileSync(cmd, args, { timeout: 20000, encoding: 'utf8', maxBuffer: 64e6, ...opt });
const xcrun = (aktion, ...args) => tue('xcrun', ['simctl', aktion, id, ...args]);
const axe = (aktion, ...args) => tue('axe', [aktion, ...args, '--udid', id]);
const elemente = () => baumAbflachen(JSON.parse(axe('describe-ui')));
const sichtbar = (e) => e.f.y + e.f.height / 2 >= 0 && e.f.y + e.f.height / 2 < 855;
const bild = (name) => tue('xcrun', ['simctl', 'io', id, 'screenshot', path.join(__dirname, 'ios', name + '.png')]);
const liste = () => elemente().filter((e) => sichtbar(e) && e.text && e.typ !== 'Application')
  .map((e) => [e.typ, e.text, Math.round(e.f.y)].join(' ')).join('\n');
async function finde(name, filter = (e) => e.text === name, limit = 24) {
  for (let versuch = 0; versuch < limit; versuch++) {
    let eintrag;
    try {
      eintrag = elemente().find((e) => filter(e) && sichtbar(e));
    } catch {}
    if (eintrag) return eintrag;
    // Systemfragen (Kamera, Fotos, Mikrofon) bejahen; Expo Go fragt je Projekt noch einmal.
    try { const ja = elemente().find((e) => e.typ === 'Button' && /^(Erlauben|Zugriff auf alle Fotos erlauben|Allow|OK)$/.test(e.text)); if (ja) axe('touch', '-x', String(Math.round(ja.f.x + ja.f.width / 2)), '-y', String(Math.round(ja.f.y + ja.f.height / 2)), '--down', '--up', '--delay', '0.12'); } catch {}
    await warte(400);
  }
  throw new Error(`${name} fehlt\n${liste()}`);
}
async function tipp(name, filter, limit) {
  const { f } = await finde(name, filter, limit);
  axe('touch', '-x', String(Math.round(f.x + f.width / 2)), '-y', String(Math.round(f.y + f.height / 2)), '--down', '--up', '--delay', '0.12');
  await warte(400);
}
const text = (input) => tue('axe', ['type','--stdin','--udid',id], { input, stdio: ['pipe', 'ignore', 'ignore'] });
const scroll = (x1,y1,x2,y2) => axe('swipe','--start-x',String(x1),'--start-y',String(y1),'--end-x',String(x2),'--end-y',String(y2),'--duration','0.4');
async function starten() {
  xcrun('openurl', metro);
  await warte(1000);
  for (const weg of ['Continue', 'Close']) {
    if (elemente().some((e) => e.text === weg && e.typ === 'Button' && sichtbar(e))) await tipp(weg, (e) => e.text === weg && e.typ === 'Button');
  }
}
module.exports = { bild, elemente, liste, tipp, text, finde, xcrun, scroll, warte, axe, starten, id };
