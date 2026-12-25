#!/usr/bin/env node
/** OF Allein 15: Regeln in gemeinsam/story.js und ihr Gleichstand mit Schema 194. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('../../gemeinsam/story');
const schema = fs.readFileSync(path.join(__dirname, '../../SUPABASE_SCHEMA_194_videos_story_umfrage_freunde.sql'), 'utf8');

const t0 = Date.parse('2026-12-25T10:00:00Z');
const story = { id: 'a1', own: true, mediaUri: 'x', aufgenommen: new Date(t0).toISOString(), bis: new Date(t0 + 864e5).toISOString() };

test('Bearbeitbar nur eigen, fertig gepostet und in der ersten Stunde', () => {
  assert.equal(S.bearbeitbar(story, t0 + 59 * 60e3), true);
  assert.equal(S.bearbeitbar(story, t0 + 60 * 60e3), false);
  assert.equal(S.bearbeitbar({ ...story, own: false }, t0), false);
  assert.equal(S.bearbeitbar({ ...story, id: 'neu-123' }, t0), false);
  assert.equal(S.bearbeitbar({ ...story, aufgenommen: undefined }, t0), false);
  assert.equal(S.bearbeitbar({ ...story, bis: new Date(t0 + 60e3).toISOString() }, t0 + 120e3), false);
  assert.equal(S.bearbeitbar(null, t0), false);
});
test('Der geladene Stand kommt unverändert an', () => {
  const roh = [{ id: 'a1', user_id: 'ich', media_url: 'x', created_at: story.aufgenommen, in_videos: true, bearbeitet_am: '2026-12-25T10:05:00.123456+00:00' }];
  assert.equal(S.listenBilden({ roh, ichId: 'ich' }).messenger.find((s) => s.id === 'a1').bearbeitetAm, '2026-12-25T10:05:00.123456+00:00');
});
test('Schema 194 kennt dieselben Filter, Schriften, Farben und Grenzen', () => {
  const liste = (werte) => `array[${werte.map((w) => `'${w}'`).join(',')}]`;
  assert.ok(schema.includes(liste(S.FILTER_SCHLUESSEL)), 'Filter');
  assert.ok(schema.includes(liste(S.SCHRIFTEN.map((s) => s.key))), 'Schriften');
  assert.ok(schema.includes(liste(S.FARBEN)), 'Farben');
  assert.ok(schema.includes(`order by nr limit ${S.TEXTE_HOECHSTENS}) t`), 'Texte');
  assert.ok(schema.includes(`E' \\t\\n\\r'), ${S.TEXT_LAENGE})`), 'Textlänge');
  assert.ok(schema.includes(`order by min(x.nr) limit ${S.MARKIERUNGEN_HOECHSTENS}) q`), 'Markierungen');
  assert.equal(S.BEARBEITEN_MS, 3600e3);
  assert.ok(schema.includes("p_erstellt + interval '1 hour'"));
});
