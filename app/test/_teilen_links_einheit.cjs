const { test } = require('node:test');
const assert = require('node:assert/strict');
const L = require('../../gemeinsam/teilen-links');
const { WEBSITE } = require('../../gemeinsam/erstellen');
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
test('HTTPS und dieselbe Basis für alle vier Linktexte', () => {
  assert.equal(L.profilLink('@Anna'), WEBSITE + '/anna');
  assert.equal(L.storyLink(id.toUpperCase()), WEBSITE + '/story/' + id);
  assert.equal(L.beitragLink('a&b'), WEBSITE + '/?beitrag=a%26b');
  assert.equal(L.einladungText(), 'Komm zu All Media: ' + WEBSITE);
});
test('Registrierungsregel: 3–24 Zeichen, keine doppelten Punkte oder Randzeichen', () => {
  for (const n of ['abc','a_b','a.b','a'.repeat(24)]) assert.ok(L.handleGueltig(n));
  for (const n of ['ab','a'.repeat(25),'a..b','_ab','ab.','a/b','a-b','äbc',null]) assert.ok(!L.handleGueltig(n));
});
test('Infrastruktur und alle recht-Pfade reserviert, auch normalisiert', () => {
  for (const n of ['lib','gemeinsam','api','recht','rechtliches','captcha','reset-password','impressum','datenschutz','kinderschutz','konto-loeschen','.well-known','story']) {
    assert.ok(L.reserviert('@' + n.toUpperCase()));
    assert.equal(L.pfadFrei(n), false); assert.equal(L.zielAus('/' + n), null);
    if (L.handleGueltig(n)) {
      assert.equal(L.profilLink(n), WEBSITE + '/?profil=' + n);
      assert.deepEqual(L.zielAus('/', '?profil=' + n), { art: 'profil', id: n });
    } else assert.equal(L.profilLink(n), '');
  }
});
test('UUID-Form und ungültige Pfade', () => {
  assert.ok(L.storyIdGueltig(id));
  for (const n of ['123', id + 'x', id.replace('-', ''), '../abc']) {
    assert.ok(!L.storyIdGueltig(n)); assert.equal(L.zielAus('/story/' + n), null);
  }
  for (const p of ['/@anna','/ anna','/abc/def','/abc/','/a..b','/abc.js/x']) assert.equal(L.zielAus(p), null);
});
test('Pfad und Query führen zum gleichen Ziel; keine offenen Redirects', () => {
  assert.deepEqual(L.zielAus('/anna'), { art: 'profil', id: 'anna' });
  assert.deepEqual(L.zielAus('/', '?profil=anna'), L.zielAus('/anna'));
  assert.deepEqual(L.zielAus('/', '?story=' + id), L.zielAus('/story/' + id));
  assert.equal(L.zielAus('/', '?profil=https://evil.invalid'), null);
});

test('Alle Einträge aus web/public bleiben vor Profilpfaden geschützt', () => {
  const fs = require('node:fs');
  for (const n of fs.readdirSync(require('node:path').resolve(__dirname, '../../web/public'))) {
    assert.equal(L.pfadFrei(n), false, n);
    if (L.handleGueltig(n)) assert.equal(L.profilLink(n), WEBSITE + '/?profil=' + n.toLowerCase());
  }
});
