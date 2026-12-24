// Antwortfeld im echten Safari des Simulators: node safari.cjs <port> <name>. Safari gibt Seiteninhalte nicht an axe weiter: Tippen nach Bild, Bewertung am Bild.
const u = require('./ios-ui.cjs'); const a = require('./aufbau.cjs'); const [port, name] = process.argv.slice(2);
const druck = (x, y) => u.axe('touch', '-x', String(x), '-y', String(y), '--down', '--up', '--delay', '0.1');
const taste = () => u.elemente().find((e) => /^(Leerzeichen|space)$/i.test(e.text || ''));
(async () => { a.weg(a.T); await a.story(a.T, 'eins', { vor: 900 }); await a.story(a.T, 'zwei', { vor: 800 });
  try { u.xcrun('terminate', 'com.apple.mobilesafari'); } catch {} u.xcrun('openurl', `http://127.0.0.1:${port}/an?konto=pruef`); await u.warte(Number(process.env.START || 9000)); u.bild(name + '-start');
  druck(...(process.env.KACHEL || '127,171').split(',')); await u.warte(1500); u.bild(name + '-offen'); druck(...(process.env.FELD || '140,740').split(',')); await u.warte(2500); u.bild(name); const t = taste(); console.log(t ? 'OK   Tastatur offen, ab ' + Math.round(t.f.y) : 'FEHL Tastatur');
  druck(200, 230); await u.warte(1200); u.bild(name + '-zu'); console.log(!taste() ? 'OK   Tippen aufs Bild schließt' : 'FEHL Tippen aufs Bild');
})().catch((e) => console.log('rror', e.message)).finally(() => a.weg(a.T));
