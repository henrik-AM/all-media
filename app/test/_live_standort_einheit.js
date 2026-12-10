const { test } = require('node:test');
const assert = require('node:assert/strict');
const { freigeben, vorKontowechsel } = require('../../gemeinsam/live-standort');

test('Ortungsaussetzer sendet keine veralteten Koordinaten und beendet die Freigabe', async (t) => {
  let zeit = 0;
  let takt;
  let melden;
  let aussetzer;
  const daten = [];
  const beendet = [];
  const ablauf = [];
  t.mock.method(Date, 'now', () => zeit);
  t.mock.method(global, 'setInterval', (callback) => {
    takt = callback;
    return 'takt';
  });
  t.mock.method(global, 'clearInterval', () => { takt = null; });
  const stopp = freigeben({
    minuten: 15,
    start: async () => 'freigabe',
    schreiben: async (_, position) => { daten.push(position); return true; },
    beenden: async (id) => { beendet.push(id); },
    beobachten: async (position, _fehler, signalWeg) => {
      melden = position;
      aussetzer = signalWeg;
      return () => ablauf.push('Ortung beendet');
    },
    melden: (status) => ablauf.push(status),
  });
  await new Promise(setImmediate);
  melden({ lat: 50, lng: 8 });
  await new Promise(setImmediate);
  assert.deepEqual(daten, [{ lat: 50, lng: 8 }]);
  zeit = 5000;
  aussetzer();
  zeit = 20000;
  takt();
  assert.equal(daten.length, 1);
  melden({ lat: 51, lng: 9 });
  await new Promise(setImmediate);
  assert.equal(daten.length, 2);
  aussetzer();
  zeit = 50000;
  takt();
  await stopp();
  assert.deepEqual(beendet, ['freigabe']);
  assert.deepEqual(ablauf, ['aktiv', 'Ortung beendet', 'fehler']);
});

test('Kontowechsel wartet auf die Bestätigung der alten Freigabe', async () => {
  const reihenfolge = [];
  freigeben({
    minuten: 15,
    start: async () => 'freigabe',
    schreiben: async () => true,
    beenden: async () => {
      await new Promise(setImmediate);
      reihenfolge.push('beendet');
    },
    beobachten: async () => () => reihenfolge.push('Ortung beendet'),
    melden: () => {},
  });
  await new Promise(setImmediate);
  await vorKontowechsel();
  reihenfolge.push('Konto gewechselt');
  assert.deepEqual(reihenfolge, ['Ortung beendet', 'beendet', 'Konto gewechselt']);
});
