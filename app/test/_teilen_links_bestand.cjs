/** Bestandsschutz für den ausschließlich vom Manager aktivierten Live-Lauf.
 * Keine Anmeldung, kein Reset; separat mit rein lokalen Attrappen prüfbar.
 */
'use strict';
const assert = require('node:assert/strict');
function daten(r, text) { assert.ok(!r.error, text); return r.data; }
async function storySchalter(db, userId) {
  const alle = [], seite = 500;
  for (let ab = 0; ; ab += seite) {
    const zeilen = daten(await db.from('stories').select('id,in_videos,in_messenger')
      .eq('user_id', userId).order('id').range(ab, ab + seite - 1), 'Story-Schalter lesen');
    assert.ok(Array.isArray(zeilen), 'Story-Bestand fehlt');
    alle.push(...zeilen);
    if (zeilen.length < seite) return alle;
  }
}
async function alleStorySchalter(db, userId) {
  // SELECT stories blendet abgelaufene Storys ohne Highlight sogar für den Eigner aus.
  // Bestehende eigene Datenauskunft (Schema 103) erfasst auch diese Triggerziele.
  // Nur im Speicher; weder Export noch sonstige Auskunftsdaten protokollieren/speichern.
  const auskunft = daten(await db.rpc('meine_daten'), 'Vollständigen eigenen Story-Bestand lesen');
  assert.equal(auskunft?.profil?.id, userId, 'Datenauskunft gehört nicht zum Partner');
  assert.ok(Array.isArray(auskunft.storys) && auskunft.storys.length < 50000, 'Story-Auskunft fehlt oder erreicht Exportlimit');
  return auskunft.storys.map(s => {
    assert.equal(s.user_id, userId, 'Fremde Story in eigener Auskunft');
    assert.ok(typeof s.in_videos === 'boolean' && typeof s.in_messenger === 'boolean', 'Story-Schalter fehlen');
    return { id: s.id, in_videos: s.in_videos, in_messenger: s.in_messenger };
  }).sort((a, b) => a.id.localeCompare(b.id));
}
async function bestandSichern(db, userId) {
  const sichtbarkeit = daten(await db.from('visibility_settings').select('*')
    .eq('user_id', userId).eq('bereich', 'story').maybeSingle(), 'Sichtbarkeit sichern');
  const profil = daten(await db.from('profiles').select('story_in_videos')
    .eq('id', userId).maybeSingle(), 'Profil-Schalter sichern');
  assert.ok(profil && typeof profil.story_in_videos === 'boolean', 'Profil-Schalter fehlt');
  const storys = await alleStorySchalter(db, userId);
  const lesbar = new Set((await storySchalter(db, userId)).map(s => s.id));
  // Verdeckte Videozeilen träfe der Definer-Trigger, UPDATE/RLS könnte sie nicht
  // restaurieren. Dann sicher VOR dem ersten Schreiben abbrechen, kein Schema nötig.
  assert.ok(storys.every(s => !s.in_videos || lesbar.has(s.id)), 'Nicht restaurierbare verdeckte Video-Story: keine Sichtbarkeit ändern');
  return { sichtbarkeit, profil, storys };
}
async function aufraeumen({ browser, eigner, fremder, userId, storyId, vorher }) {
  const probleme = [];
  async function versuch(name, fn) {
    try { await fn(); } catch { probleme.push(name); }
  }
  // Jeder Schritt läuft auch nach Fehlern weiter, einschließlich aller Vergleiche.
  if (eigner && storyId) {
    await versuch('Temporäre Story löschen', async () => {
      daten(await eigner.from('stories').delete().eq('id', storyId).eq('user_id', userId), 'Story löschen');
    });
    await versuch('Story-Restprüfung', async () => {
      const rest = daten(await eigner.from('stories').select('id').eq('id', storyId), 'Story-Restprüfung');
      assert.deepEqual(rest, []);
    });
  }
  if (eigner && vorher) {
    // Erst Stufe (Trigger!), dann Profil (Trigger!), zuletzt sämtliche Storyziele.
    await versuch('Sichtbarkeit restaurieren', async () => {
      const q = eigner.from('visibility_settings');
      daten(await (vorher.sichtbarkeit ? q.upsert(vorher.sichtbarkeit, { onConflict: 'user_id,bereich' })
        : q.delete().eq('user_id', userId).eq('bereich', 'story')), 'Sichtbarkeit restaurieren');
    });
    await versuch('Profil-Schalter restaurieren', async () => {
      daten(await eigner.from('profiles').update(vorher.profil).eq('id', userId), 'Profil restaurieren');
    });
    for (const zeile of vorher.storys) {
      await versuch('Story-Schalter restaurieren: ' + zeile.id, async () => {
        daten(await eigner.from('stories').update({ in_videos: zeile.in_videos, in_messenger: zeile.in_messenger })
          .eq('id', zeile.id).eq('user_id', userId), 'Story restaurieren');
      });
    }
    await versuch('Sichtbarkeit-Restprüfung', async () => {
      const neu = daten(await eigner.from('visibility_settings').select('*').eq('user_id', userId)
        .eq('bereich', 'story').maybeSingle(), 'Sichtbarkeit prüfen');
      assert.deepEqual(neu, vorher.sichtbarkeit);
    });
    await versuch('Profil-Restprüfung', async () => {
      const neu = daten(await eigner.from('profiles').select('story_in_videos').eq('id', userId).maybeSingle(), 'Profil prüfen');
      assert.deepEqual(neu, vorher.profil);
    });
    await versuch('Vollständige Story-Restprüfung', async () => {
      assert.deepEqual(await alleStorySchalter(eigner, userId), vorher.storys);
    });
  }
  await versuch('Eigner abmelden', async () => { if (eigner) daten(await eigner.auth.signOut({ scope: 'local' }), 'Eigner abmelden'); });
  await versuch('Fremdes Konto abmelden', async () => { if (fremder) daten(await fremder.auth.signOut({ scope: 'local' }), 'Fremdes Konto abmelden'); });
  // Selbst ein hängendes Browser-Schließen darf die Datenrestaurierung nicht verzögern.
  await versuch('Browser schließen', async () => { await browser?.close(); });
  return probleme;
}
module.exports = { bestandSichern, aufraeumen };
