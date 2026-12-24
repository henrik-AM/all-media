#!/usr/bin/env node
/** Kasten 9 (24.12.2026): Rechenregeln der Kamera (lib/kameraRegeln.ts), ohne Gerät. */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript'), vm = require('node:vm');
const m = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/kameraRegeln.ts'), 'utf8'),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, { exports: m.exports, module: m, Math });
const K = m.exports;
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + z}`); };
const nah = (a, b, t = 0.01) => Math.abs(a - b) <= t;
const gleich = (n, a, b) => pruefe(n, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} statt ${JSON.stringify(b)}`);

for (const [w, h] of [[390, 844], [430, 932], [360, 640], [844, 390], [1440, 900]]) for (const v of K.VERHAELTNISSE) {
  const r = K.rahmen(w, h, v, 60);
  pruefe(`Rahmen ${v} liegt in ${w}×${h}`, r.x >= -0.01 && r.y >= -0.01 && r.x + r.w <= w + 0.01 && r.y + r.h <= h + 0.01, JSON.stringify(r));
  const soll = { voll: w / h, '4:3': w > h ? 4 / 3 : 3 / 4, '16:9': w > h ? 16 / 9 : 9 / 16, '1:1': 1 }[v];
  pruefe(`Rahmen ${v} hat das Verhältnis (${w}×${h})`, nah(r.w / r.h, soll), r.w / r.h);
}
for (const [w, h, r] of [[3024, 4032, 390 / 844], [4032, 3024, 844 / 390], [3024, 4032, 1], [640, 480, 9 / 16]]) {
  const z = K.zuschnitt(w, h, r);
  pruefe(`Zuschnitt ${w}×${h} auf ${r.toFixed(2)}`, nah(z.width / z.height, r) && z.originX + z.width <= w && z.originY + z.height <= h && (z.width === w || z.height === h), JSON.stringify(z));
}
gleich('Passt es schon, wird nicht geschnitten', K.zuschnitt(3000, 4000, 0.75), null);
pruefe('Quer gehalten: Querbild behält quer', nah(K.zielVerhaeltnis(4032, 3024, 3 / 4, true), 4 / 3));
pruefe('Hoch gehalten: Hochbild bleibt hoch', nah(K.zielVerhaeltnis(3024, 4032, 3 / 4, true), 3 / 4));
pruefe('Browser: Vorschau gilt wie gezeigt', nah(K.zielVerhaeltnis(640, 480, 390 / 844, false), 390 / 844));

const text = (z) => K.zoomMarken(z).map((x) => x.text).join(' ');
gleich('iPhone mit Ultraweit: 0,5 und 1', text({ art: 'ios', weit: true }), '0,5 1');
gleich('iPhone ohne Ultraweit: nur 1', text({ art: 'ios', weit: false }), '1');
gleich('Android: nur 1', text({ art: 'android' }), '1');
gleich('Browser 0,5–10: alle Stufen', text({ art: 'web', min: 0.5, max: 10 }), '0,5 1 2 5 10');
gleich('Browser 1–4: 5 und 10 fehlen', text({ art: 'web', min: 1, max: 4 }), '1 2');
for (const z of [{ art: 'web', min: 0.5, max: 10 }, { art: 'web', min: 100, max: 400 }]) for (const x of K.zoomMarken(z)) {
  const w = K.zoomWert(z, x.p), b = z.min >= 100 ? 100 : 1;
  pruefe(`Browser ${z.min}–${z.max}: Stufe ${x.text} wirkt als ${x.text}`, nah(w.wert / b, Number(x.text.replace(',', '.'))) && w.text === x.text + '×', JSON.stringify(w));
}
for (const z of [{ art: 'ios', weit: true }, { art: 'ios', weit: false }, { art: 'android' }]) {
  gleich(`${z.art} ${z.weit ?? ''}: Start ist 1×`, K.zoomWert(z, K.zoomStart(z)).text, '1×');
  gleich(`${z.art} ${z.weit ?? ''}: Start heißt Gerätewert 0`, K.zoomWert(z, K.zoomStart(z)).wert, 0);
}
gleich('iPhone ganz links: Ultraweit', K.zoomWert({ art: 'ios', weit: true }, 0), { wert: 0, weit: true, text: '0,5×' });
for (const z of [{ art: 'ios', weit: true }, { art: 'android' }, { art: 'web', min: 1, max: 8 }]) {
  let vor = -1, ok = true;
  for (let p = K.zoomStart(z); p <= 1; p += 0.02) { const { wert } = K.zoomWert(z, p); if (wert < vor || (z.art !== 'web' && (wert < 0 || wert > 1))) ok = false; vor = wert; }
  pruefe(`${z.art}: weiter rechts heißt nie weniger`, ok);
  const s = K.zoomStart(z);
  pruefe(`${z.art}: Finger auseinander zoomt hinein, zusammen zurück`, K.zoomGriff(z, s, 1.5) > s && nah(K.zoomGriff(z, K.zoomGriff(z, s, 1.5), 1 / 1.5), s));
}
gleich('Blitz iPhone hinten Foto', K.blitzWahl('ios', false, false, false), ['off', 'on', 'auto']);
gleich('Blitz iPhone vorne Foto', K.blitzWahl('ios', false, true, false), ['off', 'on', 'auto']);
gleich('Blitz Android vorne Foto ohne Automatik', K.blitzWahl('android', false, true, false), ['off', 'on']);
gleich('Video hinten: aus/an', K.blitzWahl('ios', true, false, false), ['off', 'on']);
gleich('Video vorne: kein Licht', K.blitzWahl('ios', true, true, false), []);
gleich('Browser ohne Licht: nichts', K.blitzWahl('web', false, false, false), []);
gleich('Symbole folgen der Haltung', ['portrait', 'landscapeLeft', 'landscapeRight'].map((h) => K.symbolGrad(h, 5)), [0, 90, -90]);
gleich('Unbekannte Haltung dreht nichts', K.symbolGrad('flach', 90), 90);
console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`);
process.exit(gut === alle ? 0 : 1);
