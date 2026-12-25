#!/usr/bin/env node
/** OF Allein 16: Rechenregeln des Foto- und Videoeditors (lib/medienBearbeitung.ts), ohne Gerät. */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm');
const m = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/medienBearbeitung.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: m.exports, module: m, Math, Date });
const B = m.exports, K = require('../../gemeinsam/karussell');
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + z}`); };
const nah = (a, b, t = 0.01) => Math.abs(a - b) <= t;

for (const [w, h] of [[3024, 4032], [4032, 3024], [8064, 6048], [640, 480], [1, 1], [5000, 40]])
  for (const drehung of [0, 90, 180, 270]) for (const { key: format } of B.FORMATE) for (const zoom of [1, 2.3, 4, 9]) for (const [x, y] of [[0.5, 0.5], [-3, 7], [1, 0]]) {
    const b = { ...B.BILD_NEUTRAL, format, drehung, zoom, x, y }, a = B.ausschnitt(w, h, b), g = B.gedreht(w, h, drehung);
    const drin = a.originX >= 0 && a.originY >= 0 && a.width >= 1 && a.height >= 1 && a.originX + a.width <= g.w && a.originY + a.height <= g.h;
    const r = B.verhaeltnis(w, h, b), form = a.width < 30 || a.height < 30 || nah(a.width / a.height / r, 1, 0.04);
    if (!drin || !form) pruefe(`Ausschnitt ${w}×${h} ${JSON.stringify(b)}`, false, JSON.stringify(a));
    const c = B.geklemmt(w, h, b), d = B.ausschnitt(w, h, c);
    if (Math.abs(d.originX - a.originX) > 1 || Math.abs(d.originY - a.originY) > 1) pruefe('Klemmen ändert den Ausschnitt nicht', false, JSON.stringify([b, a, d]));
  }
pruefe('Ausschnitt liegt immer im Bild und hat das Format (1440 Fälle)', gut === alle);
const mitte = B.ausschnitt(4000, 3000, { ...B.BILD_NEUTRAL, format: '1:1' });
pruefe('1:1 aus der Mitte', JSON.stringify(mitte) === '{"originX":500,"originY":0,"width":3000,"height":3000}', JSON.stringify(mitte));
let d = { ...B.BILD_NEUTRAL, x: 0.2, y: 0.3, zoom: 2 }; const d1 = B.weiterDrehen(d);
pruefe('Drehen: linke obere Stelle wandert nach rechts oben', nah(d1.x, 0.7) && nah(d1.y, 0.2) && d1.drehung === 90, JSON.stringify(d1));
for (let i = 0; i < 4; i++) d = B.weiterDrehen(d);
pruefe('Viermal drehen ist wieder der Anfang', d.drehung === 0 && nah(d.x, 0.2) && nah(d.y, 0.3), JSON.stringify(d));
pruefe('Unverändert erkannt', B.bildUnveraendert(B.BILD_NEUTRAL) && !B.bildUnveraendert({ ...B.BILD_NEUTRAL, filter: 'sw' }) && !B.bildUnveraendert({ ...B.BILD_NEUTRAL, drehung: 90 }));
pruefe('48-Megapixel-Foto kommt unter die Grenze', 8064 * 6048 * B.passFaktor(8064, 6048) ** 2 <= B.PUNKTE_HOECHSTENS + 1 && B.passFaktor(3000, 4000) === 1);

const marken = [0, 1, 2.002, 3, 4, 9.5];
pruefe('Anfang rastet am nächsten Schlüsselbild ein', B.anfangRasten(marken, 2.4, 10) === 2.002);
pruefe('Anfang lässt mindestens eine Sekunde übrig', B.anfangRasten(marken, 9.6, 10) === 4 && B.anfangRasten(marken, 4, 3.5) === 2.002);
pruefe('Nur ein Schlüsselbild: Anfang bleibt', B.anfangRasten([0], 5, 10) === 0 && B.anfangRasten([], 5, 10) === 0);
pruefe('Ende bleibt zwischen Anfang + 1 s und Länge', B.endeKlemmen(99, 2, 10) === 10 && B.endeKlemmen(0, 2, 10) === 3 && B.endeKlemmen(0, 0, 0.6) === 0.6);
pruefe('Schnitt unverändert erkannt', B.schnittUnveraendert({ von: 0, bis: 10, ohneTon: false }, marken, 10) && !B.schnittUnveraendert({ von: 0, bis: 10, ohneTon: true }, marken, 10) && !B.schnittUnveraendert({ von: 1, bis: 10, ohneTon: false }, marken, 10));
pruefe('Zeittext', B.zeitText(0) === '0:00,0' && B.zeitText(59.96) === '1:00,0' && B.zeitText(754.3) === '12:34,3', B.zeitText(59.96));
const l = K.verschieben([{ id: 'a', url: '1', typ: 'image' }, { id: 'b', url: '2', typ: 'image', bild: { filter: 'sw' }, original: { url: '0' } }], 1, 0);
pruefe('Umordnen nimmt die Bearbeitung mit', l[0].id === 'b' && l[0].bild.filter === 'sw' && l[0].original.url === '0' && !l[1].bild);
pruefe('Ids sind eindeutig', new Set(Array.from({ length: 500 }, B.neueId)).size === 500);
console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
