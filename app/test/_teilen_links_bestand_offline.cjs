'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { bestandSichern, aufraeumen } = require('./_teilen_links_bestand.cjs');
const kopie = x => structuredClone(x);
function attrappe({ fehlt = false, menge = 3, fehler = {} } = {}) {
  const stand = {
    visibility_settings: fehlt ? [] : [{ user_id: 'partner', bereich: 'story', stufe: 'alle', updated_at: 'vorher' }],
    profiles: [{ id: 'partner', story_in_videos: true }],
    stories: Array.from({ length: menge }, (_, i) => ({ id: 's' + String(i).padStart(4, '0'), user_id: 'partner', in_videos: i % 2 === 0, in_messenger: i % 3 === 0 || i % 2 !== 0 })),
  };
  const aufrufe = [], db = {
    async rpc(name) {
      assert.equal(name, 'meine_daten');
      aufrufe.push('auskunft');
      return { data: { profil: { id: 'partner' }, storys: kopie(stand.stories) } };
    },
    auth: { async signOut() { aufrufe.push('abmelden'); if (fehler.abmelden) throw Error('lokal'); return {}; } },
    from(t) {
      let op = 'select', werte, spalten = '*', einzeln = false, bereich;
      const filter = {};
      const q = {
        select(s) { spalten = s; return q; },
        eq(k, v) { filter[k] = v; return q; },
        order() { return q; }, range(a, b) { bereich = [a, b]; return q; },
        maybeSingle() { einzeln = true; return q; },
        update(v) { op = 'update'; werte = v; return q; },
        upsert(v) { op = 'upsert'; werte = v; return q; },
        delete() { op = 'delete'; return q; },
        async then(resolve, reject) {
          try {
            const schritt = t + ':' + op + (filter.id ? ':' + filter.id : '');
            aufrufe.push(schritt);
            if (fehler[schritt] === 'throw') throw Error('lokal');
            if (fehler[schritt] === 'error') return resolve({ data: null, error: {} });
            const passt = r => Object.entries(filter).every(([k, v]) => r[k] === v);
            let rows = stand[t].filter(passt);
            if (op === 'delete') stand[t] = stand[t].filter(r => !passt(r));
            if (op === 'update') rows.forEach(r => Object.assign(r, werte));
            if (op === 'upsert') stand[t] = [kopie(werte)];
            // Schema 68: beide Restore-Trigger können alle Videoziele zurücknehmen.
            if ((t === 'visibility_settings' && op === 'upsert' && werte.stufe !== 'alle') ||
                (t === 'profiles' && op === 'update' && !werte.story_in_videos)) {
              stand.profiles[0].story_in_videos = false;
              stand.stories.filter(r => r.in_videos).forEach(r => Object.assign(r, { in_videos: false, in_messenger: true }));
            }
            if (bereich) rows = rows.slice(bereich[0], bereich[1] + 1);
            const auswahl = rows.map(r => spalten === '*' ? kopie(r) : Object.fromEntries(spalten.split(',').map(k => [k, r[k]])));
            resolve({ data: op === 'select' ? (einzeln ? auswahl[0] || null : auswahl) : null });
          } catch (e) { reject(e); }
        },
      };
      return q;
    },
  };
  return { db, stand, aufrufe, fehler };
}
function veraendern(a) {
  a.stand.visibility_settings = [{ user_id: 'partner', bereich: 'story', stufe: 'niemand', updated_at: 'nachher' }];
  a.stand.profiles[0].story_in_videos = false;
  a.stand.stories.forEach(r => Object.assign(r, { in_videos: false, in_messenger: true }));
  a.stand.stories.push({ id: 'temp', user_id: 'partner', in_videos: false, in_messenger: true });
}
const optionen = (a, vorher, browser) => ({ eigner: a.db, fremder: a.db, userId: 'partner', storyId: 'temp', vorher, browser });
for (const fehlt of [false, true]) test('Exakte Restaurierung einschließlich Triggerfolgen, Sichtbarkeitszeile fehlt=' + fehlt, async () => {
  const a = attrappe({ fehlt, menge: 1003 });
  const vorher = await bestandSichern(a.db, 'partner');
  assert.equal(vorher.storys.length, 1003, 'Paginierung über API-Zeilenlimit');
  veraendern(a);
  assert.deepEqual(await aufraeumen(optionen(a, vorher)), []);
  assert.deepEqual(await bestandSichern(a.db, 'partner'), vorher);
  assert.equal(a.aufrufe.filter(x => x === 'abmelden').length, 2);
});
test('Nicht-alle-Restaurierung löst Trigger aus; Storys erst danach zurücksetzen', async () => {
  const a = attrappe();
  a.stand.visibility_settings[0].stufe = 'alle_bis_auf';
  a.stand.profiles[0].story_in_videos = false;
  const vorher = await bestandSichern(a.db, 'partner');
  veraendern(a);
  assert.deepEqual(await aufraeumen(optionen(a, vorher)), []);
  assert.deepEqual(await bestandSichern(a.db, 'partner'), vorher);
});
test('Browserfehler verhindert keine Restaurierung und keine Abmeldung', async () => {
  const a = attrappe(), vorher = await bestandSichern(a.db, 'partner');
  veraendern(a);
  assert.deepEqual(await aufraeumen(optionen(a, vorher, { close: async () => { throw Error('lokal'); } })), ['Browser schließen']);
  assert.deepEqual(await bestandSichern(a.db, 'partner'), vorher);
  assert.equal(a.aufrufe.filter(x => x === 'abmelden').length, 2);
});
for (const art of ['throw', 'error']) test('Unabhängige Aufräumschritte und Fehlersammlung bei ' + art, async () => {
  const a = attrappe(), vorher = await bestandSichern(a.db, 'partner');
  veraendern(a);
  Object.assign(a.fehler, { 'stories:delete:temp': art, 'visibility_settings:upsert': art, 'profiles:update:partner': art, 'stories:update:s0000': art, abmelden: true });
  const probleme = await aufraeumen(optionen(a, vorher));
  for (const label of ['Temporäre Story löschen', 'Story-Restprüfung', 'Sichtbarkeit restaurieren', 'Profil-Schalter restaurieren', 'Story-Schalter restaurieren: s0000', 'Sichtbarkeit-Restprüfung', 'Profil-Restprüfung', 'Vollständige Story-Restprüfung', 'Eigner abmelden', 'Fremdes Konto abmelden']) assert.ok(probleme.includes(label), label);
  assert.ok(a.aufrufe.includes('stories:update:s0002'), 'Nachfolgende Storys restauriert');
  assert.equal(a.aufrufe.filter(x => x === 'abmelden').length, 2);
});
test('Stille RLS-Nullwirkung wird durch vollständige Restprüfung erkannt', async () => {
  const a = attrappe(), vorher = await bestandSichern(a.db, 'partner');
  veraendern(a);
  const from = a.db.from.bind(a.db);
  a.db.from = t => {
    const q = from(t);
    if (t === 'profiles') q.update = () => ({ eq: async () => ({ data: null }) });
    return q;
  };
  assert.ok((await aufraeumen(optionen(a, vorher))).includes('Profil-Restprüfung'));
});
test('Fehlgeschlagene Sicherung bricht vor jeder Sichtbarkeitsänderung ab', async () => {
  const a = attrappe({ fehler: { 'stories:select': 'throw' } });
  await assert.rejects(() => bestandSichern(a.db, 'partner'));
  assert.ok(a.aufrufe.every(x => !/update|upsert|delete/.test(x)));
});

test('Verdeckte abgelaufene Video-Story führt zum Abbruch VOR jeder Änderung', async () => {
  const a = attrappe(), from = a.db.from.bind(a.db);
  a.db.from = t => {
    const q = from(t);
    if (t === 'stories') q.range = () => ({ then: resolve => resolve({ data: [] }) });
    return q;
  };
  await assert.rejects(() => bestandSichern(a.db, 'partner'), /Nicht restaurierbare/);
  assert.ok(a.aufrufe.every(x => !/update|upsert|delete/.test(x)));
});
test('Vollständiger Vergleich erkennt auch verdeckte abgelaufene Storys', async () => {
  const a = attrappe(), vorher = await bestandSichern(a.db, 'partner');
  veraendern(a);
  a.stand.stories.push({ id: 'verdeckt', user_id: 'partner', in_videos: false, in_messenger: true });
  assert.ok((await aufraeumen(optionen(a, vorher))).includes('Vollständige Story-Restprüfung'));
});

test('Hängendes Browser-Schließen beginnt erst nach Restaurierung und beiden Abmeldungen', async () => {
  const a = attrappe(), vorher = await bestandSichern(a.db, 'partner');
  veraendern(a);
  let schliessenFertig, begonnen;
  const browserBegonnen = new Promise(resolve => { begonnen = resolve; });
  const fertig = aufraeumen(optionen(a, vorher, { close: () => {
    begonnen();
    return new Promise(resolve => { schliessenFertig = resolve; });
  } }));
  await browserBegonnen;
  assert.deepEqual(await bestandSichern(a.db, 'partner'), vorher);
  assert.equal(a.aufrufe.filter(x => x === 'abmelden').length, 2);
  schliessenFertig();
  assert.deepEqual(await fertig, []);
});
