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
// OF Allein 29: stufenlos zwischen 0,5 und 1. Nachgerechnet wie CameraSessionManager.updateZoom, als Vielfaches des Hauptobjektivs.
const IOS = { art: 'ios', weit: true }, E = K.zoomStart(IOS);
const TYP = 'AVCaptureDeviceTypeBuiltIn';
/** neu = Standardkamera ist schon die Verbundkamera (Hauptobjektiv ab Faktor 2); max = Höchstfaktor des Geräts. */
const bild = ({ wert, weit }, neu, max) => { const min = weit ? 1 : neu ? 2 : 1; return (min * Math.pow(max / min, wert)) / (weit || neu ? 2 : 1); };
for (const max of [60, 124, 190]) for (const neu of [true, false]) {
  const name = `iPhone ${neu ? 'neu' : 'alt'}, max ${max}`;
  let vor = 0, ok = true, war = true, unter = [];
  for (let p = 0; p <= 1.0001; p += 0.005) { const w = K.zoomWert(IOS, p, war); war = w.weit; const b = bild(w, neu, max); if (b < vor * 0.93 || b < 0.4999 || w.wert < 0 || w.wert > 1) ok = false; vor = b; if (w.weit) unter.push(b); }
  pruefe(`${name}: von 0,5 an stufenlos, Sprung an der 1 höchstens 7 % zurück`, ok);
  pruefe(`${name}: 0,5 ist genau 0,5, 1 ist genau 1`, nah(bild(K.zoomWert(IOS, 0), neu, max), 0.5, 1e-9) && nah(bild(K.zoomWert(IOS, E), neu, max), 1, 1e-9));
  pruefe(`${name}: 0,6 · 0,7 · 0,8 sind erreichbar`, [0.6, 0.7, 0.8].every((z) => unter.some((b) => nah(b, z, 0.01))), unter.map((b) => b.toFixed(2)).join(' '));
  pruefe(`${name}: weit endet zwischen 0,85 und 1,07`, unter.at(-1) > 0.85 && unter.at(-1) < 1.07, unter.at(-1));
}
gleich('Beschriftung dazwischen ist als ungefähr gekennzeichnet', K.zoomWert(IOS, E * Math.log2(1.2)).text, 'etwa 0,6×');
pruefe('Objektiv flattert an der 1 nicht', !K.zoomWert(IOS, E - 0.01, false).weit && K.zoomWert(IOS, E - 0.01, true).weit && K.zoomWert(IOS, E - 0.03, false).weit && !K.zoomWert(IOS, E, true).weit);
gleich('Im Spiel vor der Grenze steht genau 1×', K.zoomWert(IOS, E - 0.01, false), { wert: 0, weit: false, text: '1×' });
pruefe('Aufnahme im Weiten bleibt weit', K.zoomWert(IOS, K.zoomHalten(IOS, 0.9, true), true).weit && K.zoomHalten(IOS, 0.1, true) === 0.1);
pruefe('Aufnahme mit Hauptobjektiv bleibt dort', !K.zoomWert(IOS, K.zoomHalten(IOS, 0, false), false).weit && K.zoomHalten(IOS, 0.8, false) === 0.8);
gleich('Ohne Ultraweit hält nichts an', K.zoomHalten({ art: 'ios', weit: false }, 0.1, false), 0.1);
pruefe('Zwei Finger: halber Abstand führt von 1 auf 0,5', nah(K.zoomGriff(IOS, E, 0.5), 0, 1e-9) && nah(K.zoomGriff(IOS, 0, 2), E, 1e-9));
pruefe('Zwei Finger über die 1 hinweg, hin und zurück', nah(K.zoomGriff(IOS, K.zoomGriff(IOS, 0.1, 4), 1 / 4), 0.1, 1e-9) && K.zoomGriff(IOS, 0.1, 4) > E);
gleich('Ohne Ultraweitwinkel kein weites Objektiv', K.weitLinse([TYP + 'WideAngleCamera', TYP + 'DualCamera']), null);
gleich('Dreifachkamera vor Ultraweit', K.weitLinse([TYP + 'UltraWideCamera', TYP + 'TripleCamera', TYP + 'DualWideCamera']), TYP + 'TripleCamera');
gleich('Zweifachkamera vor Ultraweit', K.weitLinse([TYP + 'UltraWideCamera', TYP + 'DualWideCamera']), TYP + 'DualWideCamera');
gleich('Sonst Ultraweit selbst', K.weitLinse([TYP + 'UltraWideCamera', TYP + 'WideAngleCamera']), TYP + 'UltraWideCamera');

// OF Allein 29: Lage des Geräts. iPhone: links gekippt (Ladebuchse rechts) heißt x = -1; Android misst umgekehrt.
gleich('iPhone: hoch, links, rechts, kopf', [[0, -1], [-1, 0], [1, 0], [0, 1]].map(([x, y]) => K.lageGrad(x, y, 0, 'ios', 5)), [0, 90, -90, 180]);
gleich('Android: dieselben Lagen', [[0, 1], [1, 0], [-1, 0], [0, -1]].map(([x, y]) => K.lageGrad(x, y, 0, 'android', 5)), [0, 90, -90, 180]);
gleich('Flach oder schräg: bisherige Lage', [[0, 0], [0.6, -0.6], [-0.7, -0.7]].map(([x, y]) => K.lageGrad(x, y, 0, 'ios', 90)), [90, 90, 90]);
gleich('Android: weit nach hinten gelehnt kippt wie das Foto, flach nicht, knapp über 45° schon', [[0.5, 0.1, 0.85], [0.1, 0.1, 0.98], [0.72, 0.69, 0], [0.69, 0.72, 0]].map(([x, y, z]) => K.lageGrad(x, y, z, 'android', 0)), [90, 0, 90, 0]);
for (const grad of [0, 90, -90]) {
  const f = K.ebene(390, 844, grad), m = [f.left + f.width / 2, f.top + f.height / 2];
  pruefe(`Ebene ${grad}°: deckt gedreht genau die Bühne`, nah(m[0], 195) && nah(m[1], 422) && (grad ? f.width === 844 && f.height === 390 : f.width === 390 && f.height === 844), JSON.stringify(f));
}
gleich('Ränder links gekippt: oben liegt links', K.raender(60, 34, 90), { oben: 0, rechts: 34, unten: 0, links: 60 });
gleich('Ränder rechts gekippt: oben liegt rechts', K.raender(60, 34, -90), { oben: 0, rechts: 60, unten: 0, links: 34 });
gleich('Ränder hoch', K.raender(60, 34, 0), { oben: 60, rechts: 0, unten: 34, links: 0 });
gleich('Fingerweg entlang der Bedienung', [0, 90, -90].map((g) => K.wegEntlang(3, 7, g)), [3, 7, -7]);
console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`);
process.exit(gut === alle ? 0 : 1);
