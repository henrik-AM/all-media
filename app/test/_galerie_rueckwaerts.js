/**
 * Fotos in die Galerie (OF Allein 22): Nach dem Entsperren eines Chats zählen alle
 * Nachrichten seit dem Einschalten, nicht nur die jüngsten 500. Ohne Datenbank.
 */
const assert = require('node:assert/strict');
const R = require('../../gemeinsam/chateinstellungen');

const t0 = Date.parse('2026-12-01T00:00:00Z');
const zeit = (min) => new Date(t0 + min * 60000).toISOString();
const m = (n, mehr = {}) => ({ id: `n${n}`, senderId: 'anna', zeitpunkt: zeit(n), media: 'image', mediaUrl: 'x', ...mehr });
let n = 0;
const pruefe = (name, tun) => { tun(); n++; console.log(`  OK   ${name}`); };
const alle = Array.from({ length: 1400 }, (_, i) => m(i + 1));
const sichern = (stand, liste, kaputt = []) => {
  let s = stand; const gesichert = [];
  for (const f of R.fotosZuSichern(liste, s, 'me')) { if (kaputt.includes(f.id)) continue; gesichert.push(f.id); s = R.fotoGesichert(s, f.id); }
  return { s, gesichert };
};
const start = { seit: zeit(0), fertig: [] };

pruefe('1400 Fotos: alle, älteste zuerst, keines doppelt', () => {
  const { gesichert } = sichern(start, alle);
  assert.equal(new Set(gesichert).size, 1400); assert.equal(gesichert[0], 'n1');
});
pruefe('Abbruch nach 1200: der Rest fehlt noch, nichts Doppeltes', () => {
  let s = start;
  for (const f of alle.slice(0, 1200)) s = R.fotoGesichert(s, f.id);
  assert.deepEqual(R.fotosZuSichern(alle, s, 'me').map((f) => f.id), alle.slice(1200).map((f) => f.id));
});
pruefe('Nach dem Durchgang rückt der Beginn vor, die Liste wird kurz', () => {
  const s = R.fotosGeprueft(alle, sichern(start, alle).s, 'me');
  assert.equal(s.seit, zeit(1390)); assert.equal(s.fertig.length, 10);
  assert.equal(R.fotosZuSichern(alle, s, 'me').length, 0);
});
pruefe('Ein fehlgeschlagenes Foto hält den Beginn auf', () => {
  const s = R.fotosGeprueft(alle, sichern(start, alle, ['n700']).s, 'me');
  assert.ok(Date.parse(s.seit) < t0 + 700 * 60000);
  assert.deepEqual(R.fotosZuSichern(alle, s, 'me').map((f) => f.id), ['n700']);
});
pruefe('Verspätete Nachricht kurz vor der jüngsten zählt noch', () => {
  const s = R.fotosGeprueft(alle, sichern(start, alle).s, 'me');
  assert.deepEqual(R.fotosZuSichern([...alle, m(1395.5)], s, 'me').map((f) => f.id), ['n1395.5']);
});
pruefe('Der Beginn geht nie zurück, ohne Nachrichten bleibt alles', () => {
  const spaet = { seit: zeit(9999), fertig: ['a'] };
  assert.equal(R.fotosGeprueft(alle, spaet, 'me'), spaet); assert.equal(R.fotosGeprueft([], start, 'me'), start);
});
pruefe('Eigene und selbstlöschende Fotos bleiben draußen', () => {
  assert.equal(R.fotosZuSichern([m(1, { senderId: 'me' }), m(2, { selbstloeschungAm: zeit(9) })], start, 'me').length, 0);
});
console.log(`${n} von 7 bestanden`);
