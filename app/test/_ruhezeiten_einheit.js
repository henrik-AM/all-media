/**
 * E16-8 (Q33): Ruhezeiten — Lesen, Schreiben, über Mitternacht, Wirkung auf
 * Ton/Vibration (hinweisAn). Reine Rechnung aus gemeinsam/mitteilungseinstellungen.js,
 * dieselbe für App (App.tsx mitteilungHinweisen) und Website (app.js mitteilungHinweisen).
 *
 * Start: node test/_ruhezeiten_einheit.js
 */
const M = require('../../gemeinsam/mitteilungseinstellungen');

let geprueft = 0;
let fehler = 0;
const pruefe = (name, ok, info) => {
  geprueft++;
  if (!ok) fehler++;
  console.log(`  ${ok ? 'OK  ' : 'FEHL'} ${name}${info ? `  — ${info}` : ''}`);
};

// 11.12.2026 ist ein Freitag (Gerätezeit).
const fr = (h, m = 0) => new Date(2026, 11, 11, h, m);
const sa = (h, m = 0) => new Date(2026, 11, 12, h, m);
const mo = (h, m = 0) => new Date(2026, 11, 14, h, m);

console.log('1. Lesen und Schreiben');
pruefe('„Aus“ und leer → keine', M.ruhezeitenLesen('Aus').length === 0 && M.ruhezeitenLesen(undefined).length === 0);
pruefe('alte Wahl „23 – 8 Uhr“ wird übernommen', JSON.stringify(M.ruhezeitenLesen('23 – 8 Uhr')) === JSON.stringify([{ von: '23:00', bis: '08:00', tage: [1, 2, 3, 4, 5, 6, 7] }]));
pruefe('kaputtes JSON → keine', M.ruhezeitenLesen('[{').length === 0);
pruefe('ungültige Einträge fallen weg', M.ruhezeitenLesen(JSON.stringify([{ von: '22:00', bis: '22:00', tage: [1] }, { von: '9:5', bis: '10:00', tage: [1] }, { von: '12:00', bis: '13:00', tage: [2] }])).length === 1);
let wurf = '';
try { M.ruhezeitenSchreiben([{ von: '22:00', bis: '07:00', tage: [] }]); } catch (e) { wurf = e.message; }
pruefe('Schreiben ohne Tag wirft', wurf.includes('Tag'), wurf);
wurf = '';
try { M.ruhezeitenSchreiben(Array.from({ length: 7 }, () => ({ von: '01:00', bis: '02:00', tage: [1] }))); } catch (e) { wurf = e.message; }
pruefe('mehr als 6 Ruhezeiten wirft', wurf.includes('6'), wurf);
const zwei = [{ von: '22:00', bis: '07:00', tage: [1, 2, 3, 4, 5] }, { von: '13:00', bis: '14:30', tage: [6, 7] }];
const text = M.ruhezeitenSchreiben(zwei);
pruefe('mehrere Ruhezeiten: Hin und zurück gleich', JSON.stringify(M.ruhezeitenLesen(text)) === JSON.stringify(zwei), text);
pruefe('Wert in der Liste', M.ruhezeitenWert(text) === '2 Ruhezeiten' && M.ruhezeitenWert('Aus') === 'Aus');
pruefe('Text', M.ruhezeitText(zwei[0]) === '22:00–07:00 · Mo–Fr' && M.ruhezeitText(zwei[1]) === '13:00–14:30 · Wochenende');

console.log('2. Wann gilt sie (Gerätezeit)');
pruefe('Fr 23:00 in Mo–Fr 22–7', M.ruhezeitAktiv(zwei, fr(23)));
pruefe('Sa 06:00: begann Fr → gilt noch', M.ruhezeitAktiv(zwei, sa(6)));
pruefe('Sa 23:00: Sa nicht gewählt → nicht', !M.ruhezeitAktiv(zwei, sa(23)));
pruefe('Mo 06:00: begann So → nicht (So nicht gewählt)', !M.ruhezeitAktiv(zwei, mo(6)));
pruefe('Sa 13:30: zweite Ruhezeit', M.ruhezeitAktiv(zwei, sa(13, 30)));
pruefe('Sa 14:30: Ende ausgeschlossen', !M.ruhezeitAktiv(zwei, sa(14, 30)));
pruefe('Fr 21:59: noch nicht', !M.ruhezeitAktiv(zwei, fr(21, 59)));

console.log('3. Wirkung auf Ton und Vibration');
const e = { ruhezeiten: text };
pruefe('in der Ruhezeit kein Ton', !M.hinweisAn(e, 'toene', 'messenger', fr(23)));
pruefe('in der Ruhezeit keine Vibration', !M.hinweisAn(e, 'vibration', 'videos', fr(23)));
pruefe('Vorschau bleibt', M.hinweisAn(e, 'vorschau', 'messenger', fr(23)));
pruefe('außerhalb: Ton an', M.hinweisAn(e, 'toene', 'communities', fr(12)));
pruefe('Schalter aus bleibt aus', !M.hinweisAn({ ...e, toene: 'aus' }, 'toene', 'messenger', fr(12)));
pruefe('ohne Ruhezeiten wie bisher', M.hinweisAn({}, 'toene', 'messenger', fr(23)));

console.log(`\n${geprueft - fehler} von ${geprueft} Pruefungen bestanden`);
process.exit(fehler ? 1 : 0);
