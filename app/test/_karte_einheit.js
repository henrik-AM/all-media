/**
 * Einheitstest Friend-Map-Karte (M23-11) — ohne Datenbank, ohne Netz.
 *
 *   1. Stapeln: jede Nadel genau einmal, Ergebnisse überdecken sich nie,
 *      gleiche Orte bleiben zusammen, die Reihenfolge entscheidet, wer vorn steht.
 *   2. Trennstufe: null nur, wenn auch die größte Stufe nicht trennt.
 *   3. Texte, Grenzen und Bildadressen.
 *   4. Die WebView der App führt denselben Quelltext aus wie die Website.
 *
 * Start:  node test/_karte_einheit.js   (oder npm run test:karte)
 */
const fs = require('fs');
const path = require('path');
const K = require('../../gemeinsam/karte');
const { erzeugen, ZIEL } = require('../tools/karte-quelle');

let fehler = 0, geprueft = 0;
const pruefe = (name, wahr, zusatz = '') => {
  geprueft++;
  if (!wahr) fehler++;
  console.log((wahr ? '  OK   ' : '  FEHL ') + name + (zusatz ? '  — ' + zusatz : ''));
};
const px = (o, z) => {
  const s = Math.sin((o.lat * Math.PI) / 180), w = 256 * 2 ** z;
  return { x: (o.lng / 360 + 0.5) * w, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * w };
};

console.log('1. Stapeln');
let saat = 7;
const zufall = () => (saat = (saat * 16807) % 2147483647) / 2147483647;
const viele = Array.from({ length: 300 }, (_, i) => ({ id: 'p' + i, lat: 47 + zufall() * 8, lng: 6 + zufall() * 9 }));
let doppelt = 0, ueberdeckt = 0;
const start = Date.now();
for (let z = 0; z <= 19; z += 0.5) {
  const g = K.stapeln(viele, z);
  const ids = g.flatMap((s) => s.ids);
  if (ids.length !== 300 || new Set(ids).size !== 300) doppelt++;
  g.forEach((a, i) => g.slice(i + 1).forEach((b) => {
    const p = px(a, z), q = px(b, z);
    const breite = ((a.ids.length > 1 ? K.MASS.stapel : K.MASS.einzeln) + (b.ids.length > 1 ? K.MASS.stapel : K.MASS.einzeln)) / 2;
    if (Math.abs(p.x - q.x) < breite - 0.01 && Math.abs(p.y - q.y) < K.MASS.hoehe - 0.01) ueberdeckt++;
  }));
}
const dauer = Date.now() - start;
pruefe('300 Nadeln, 39 Zoomstufen: jede genau einmal', doppelt === 0, `${doppelt} Stufen falsch`);
pruefe('Keine zwei Ergebnisse überdecken sich', ueberdeckt === 0, `${ueberdeckt} Paare`);
pruefe('Schnell genug zum Mitlaufen beim Kneifen (unter 16 ms je Stufe)', dauer / 39 < 16, `${(dauer / 39).toFixed(1)} ms`);
pruefe('Ganz herausgezoomt ist es ein Stapel', K.stapeln(viele, 0).length === 1);
const drei = [{ id: 'b', lat: 48.1, lng: 11.5 }, { id: 'a', lat: 48.1, lng: 11.5 }, { id: 'c', lat: 53.5, lng: 10 }];
pruefe('Gleicher Ort bleibt bei Stufe 19 zusammen, der andere nicht', JSON.stringify(K.stapeln(drei, 19).map((s) => s.ids)) === '[["b","a"],["c"]]');
pruefe('Wer zuerst kommt, steht vorn', K.stapeln([drei[1], drei[0]], 19)[0].ids[0] === 'a');
pruefe('Ohne Ort keine Nadel', K.stapeln([{ id: 'x', lat: NaN, lng: 3 }, { id: 'y', lat: undefined, lng: 3 }], 4).length === 0);
pruefe('Leere Liste', K.stapeln([], 4).length === 0 && K.stapeln(null, 4).length === 0);

console.log('2. Trennstufe');
const t = K.trennZoom([drei[0], drei[2]], 2, 19);
pruefe('München und Hamburg trennen sich', t > 2 && K.stapeln([drei[0], drei[2]], t).length === 2 && K.stapeln([drei[0], drei[2]], t - 0.25).length === 1, String(t));
pruefe('Derselbe Ort trennt sich nie', K.trennZoom(drei.slice(0, 2), 4, 19) === null);
pruefe('Nur bei der letzten Stufe getrennt zählt als getrennt', K.trennZoom([drei[0], drei[2]], 19, 19) === 19);

const grenze = [{ id: 'fidschi', lat: -17, lng: 179.99 }, { id: 'taveuni', lat: -17, lng: -179.99 }];
pruefe('Über die Datumsgrenze hinweg sind Nachbarn ein Stapel', [179, -179, 539].every((m) => K.stapeln(grenze, 4, m).length === 1) && K.trennZoom(grenze, 4, 19, 180) > 10);
pruefe('Der Stapel liegt dort und nicht auf der anderen Seite der Welt', Math.abs(Math.abs(K.stapeln(grenze, 4, 179)[0].lng) - 180) < 0.02);

console.log('3. Texte, Grenzen, Bilder');
pruefe('„Anna und 3 weitere“', K.stapelName('Anna Schmidt', 4) === 'Anna und 3 weitere');
pruefe('Einzeln steht der ganze Name', K.stapelName('Anna Schmidt', 1) === 'Anna Schmidt');
pruefe('„Dr. Müller“ wird nicht zu „Dr.“', K.stapelName('Dr. Müller', 2) === 'Dr. Müller und 1 weitere');
pruefe('Ohne Namen kein Absturz', K.stapelName(null, 2) === ' und 1 weitere' && K.kurzname(undefined) === '');
for (const [b, h] of [[358, 320], [390, 844], [844, 390], [1440, 900]]) {
  const welt = 256 * 2 ** K.mindestZoom(b, h);
  pruefe(`Rahmen ${b}×${h}: die Welt füllt ihn ganz`, welt >= Math.max(b, h) && welt < Math.max(b, h) * 1.02, welt.toFixed(0));
}
pruefe('Rahmen ohne Größe: Stufe 0', K.mindestZoom(0, 0) === 0);
pruefe('Nur Netzadressen als Bild', K.bildPruefen('https://medien.all-media.app/a.jpg?t=1') !== '' &&
  ['javascript:alert(1)', 'data:text/html,x', 'https://x/"onerror=', '', null, 5].every((u) => K.bildPruefen(u) === ''));

console.log('4. App und Website');
const datei = fs.readFileSync(ZIEL, 'utf8');
pruefe('karteQuelle.ts passt zu gemeinsam/karte.js', datei === erzeugen(), 'sonst: node tools/karte-quelle.js');
const text = JSON.parse(datei.slice(datei.indexOf('= ') + 2).trim().slice(0, -1));
const fremd = {};
new Function('module', 'globalThis', text)(undefined, fremd);
pruefe('Der eingebettete Text rechnet dasselbe', JSON.stringify(fremd.Karte.stapeln(viele, 6)) === JSON.stringify(K.stapeln(viele, 6)));
pruefe('Er kann den Skriptblock nicht beenden', !/<\/script|<!--/i.test(text));
for (const d of ['KarteWeb.tsx', 'KarteWeb.web.tsx']) {
  const q = fs.readFileSync(path.join(__dirname, '../components', d), 'utf8');
  pruefe(`${d} baut nichts selbst`, !/L\.(map|marker|circleMarker|tileLayer)\(/.test(q));
}

console.log(`\n  ${geprueft - fehler} von ${geprueft} Prüfungen bestanden`);
process.exit(fehler ? 1 : 0);
