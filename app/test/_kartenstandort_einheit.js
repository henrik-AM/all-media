/** Friend-Map: gemeinsame Regeln für echte Standorte (Kasten 12), ohne Netz. Start: node test/_kartenstandort_einheit.js */
const assert = require('node:assert/strict');
const K = require('../../gemeinsam/karten-standort');

let n = 0;
const pruefe = (name, tun) => { tun(); n++; console.log('OK    ' + name); };
const JETZT = Date.UTC(2026, 11, 24, 12);
const vor = (min) => JETZT - min * 60000;

pruefe('Unter 18 ohne „bis ich ausschalte“, höchstens 24 Stunden', () => {
  assert.ok(K.dauernFuer(true).every((d) => d.minuten !== null && d.minuten <= 1440));
  assert.ok(K.dauernFuer(false).some((d) => d.minuten === null));
});
pruefe('Ungefähr verrät die Stelle nicht', () => {
  const a = K.runden({ lat: 50.12345, lng: 8.67891 }, false), b = K.runden({ lat: 50.1101, lng: 8.6812 }, false);
  assert.deepEqual(a, b);
  assert.deepEqual(a, { lat: 50.1, lng: 8.7 });
});
pruefe('Genau auf vier Stellen', () => assert.deepEqual(K.runden({ lat: 50.123456, lng: 8.654321 }, true), { lat: 50.1235, lng: 8.6543 }));
pruefe('Geschrieben wird selten', () => {
  const da = { lat: 50, lng: 8 }, weg = { lat: 50.01, lng: 8 };
  assert.ok(K.sollSchreiben(null, da, JETZT));
  assert.ok(!K.sollSchreiben({ ...da, um: vor(1) }, da, JETZT));
  assert.ok(K.sollSchreiben({ ...da, um: vor(1) }, weg, JETZT));
  assert.ok(!K.sollSchreiben({ ...da, um: vor(0.2) }, weg, JETZT));
  assert.ok(K.sollSchreiben({ ...da, um: vor(5) }, da, JETZT));
});
pruefe('Alter lesbar', () => {
  assert.equal(K.vorText(20), 'gerade eben');
  assert.equal(K.vorText(5 * 60), 'vor 5 Min.');
  assert.match(K.vorText(3 * 3600), /vor 3 Std/);
});
pruefe('Eltern lesen die Einstellung, keinen Ort', () => {
  assert.match(K.elternText({ aktiv: false, stufe: 'alle' }, 'Alle'), /aus|nicht/i);
  const an = K.elternText({ aktiv: true, genau: false, bis: new Date(JETZT).toISOString(), stufe: 'alle' }, 'Alle');
  assert.match(an, /ungefähr/i);
  assert.ok(!/undefined|null/.test(an));
});
console.log(`${n}/${n} grün`);
