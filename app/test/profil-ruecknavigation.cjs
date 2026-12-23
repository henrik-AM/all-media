// Führt die tatsächlichen JSX-Handler aus App.tsx aus; kein nativer Renderer.
// Die Gegenprobe mit APP_QUELLE=<alter Stand> muss die verlorene Rückkehr finden.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const ts = require('typescript');
const Rueckweg = require('./_rueckweg');

const quelle = fs.readFileSync(process.env.APP_QUELLE || path.join(__dirname, '../App.tsx'), 'utf8');
const baum = ts.createSourceFile('App.tsx', quelle, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
function handler(komponente, prop, werte) {
  const treffer = [];
  function suchen(k) {
    if ((ts.isJsxOpeningElement(k) || ts.isJsxSelfClosingElement(k)) && k.tagName.getText(baum) === komponente) {
      const a = k.attributes.properties.find(p => ts.isJsxAttribute(p) && p.name.getText(baum) === prop);
      if (a?.initializer?.expression) treffer.push(a.initializer.expression.getText(baum));
    }
    ts.forEachChild(k, suchen);
  }
  suchen(baum);
  assert.equal(treffer.length, 1, `${komponente}.${prop}: genau ein Handler`);
  const js = ts.transpileModule(`(${treffer[0]})`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
  return vm.runInNewContext(js, werte);
}

/** Wie `setOverlay` in App.tsx: der Rückweg wird zentral eingetragen (lib/rueckweg.ts). */
const buehne = (start) => {
  const b = { overlay: start ? Rueckweg.naechsteAnsicht(null, start) : null };
  b.setOverlay = (next) => {
    b.overlay = typeof next === 'function' ? next(b.overlay) : Rueckweg.naechsteAnsicht(b.overlay, next);
  };
  b.ruf = (komponente, prop, ...werte) => handler(komponente, prop, { daten: { chatsNeuLaden() {}, users: {}, communities: [], places: [] }, stories: [], storiesVideosAlle: [], ...b, setOverlay: b.setOverlay })(...werte);
  return b;
};

let bestanden = 0;
const pruefe = (was, fn) => { fn(); bestanden++; console.log(`OK ${was}`); };
const chat = { id: 'c1', name: 'Anna', userId: 'u1', isGroup: false };
const gruppe = { id: 'g1', name: 'Gruppe', isGroup: true, memberIds: ['u1'] };

for (const [art, oeffnen, screen] of [
  ['followers', 'onOpenFollowers', 'FollowersScreen'],
  ['following', 'onOpenFollowing', 'FollowingScreen'],
]) {
  pruefe(`${art}: ursprüngliches Profil vollständig wiederhergestellt`, () => {
    // Auch zusätzliche Profilinformationen müssen beim Zurück erhalten bleiben.
    const b = buehne({ kind: 'profile', userId: 'nicht-vorgeladene-person', variant: 'oeffentlich', versatz: 37 });
    const profil = b.overlay;
    b.ruf('UserProfileScreen', oeffnen, profil.userId);
    assert.equal(b.overlay.kind, art);
    assert.equal(b.overlay.userId, profil.userId);
    b.ruf(screen, 'onBack');
    assert.equal(b.overlay, profil, `${art}: Rückkehr zum selben Profil statt zur Suche`);
  });
  pruefe(`${art}: direkte eigene Liste schließt normal`, () => {
    const b = buehne({ kind: art, userId: 'me' });
    b.ruf(screen, 'onBack');
    assert.equal(b.overlay, null);
  });
}

// Kasten 1.1: jede Unterseite der Kontaktinfo führt zu derselben Kontaktinfo zurück.
for (const [was, ziel, screen, prop] of [
  ['öffentliches Profil', { kind: 'profile', userId: 'u1', variant: 'oeffentlich' }, 'UserProfileScreen', 'onBack'],
  ['Anruf', { kind: 'call', userId: 'u1', art: 'audio' }, 'CallScreen', 'onClose'],
  ['Story', { kind: 'story', story: { id: 's1' } }, 'StoryViewerScreen', 'onClose'],
  ['gemeinsame Gruppe', { kind: 'chat', chat: gruppe }, 'ChatDetailScreen', 'onBack'],
  ['Gruppeninfo', { kind: 'gruppe', chat: gruppe }, 'GroupSettingsScreen', 'onBack'],
  ['Explorer', { kind: 'explorer', ziel: { art: 'hashtag', wert: '#a' } }, 'ExplorerScreen', 'onBack'],
  ['Querformat-Video', { kind: 'clip', clipId: 'q1' }, 'ClipPlayerScreen', 'onBack'],
  ['Kamera', { kind: 'camera', zielStory: true }, null, 'onClose'],
  ['Community', { kind: 'community', communityId: 'k1' }, 'CommunityDetailScreen', 'onBack'],
  ['Profilbild', { kind: 'avatarViewer', userId: 'u1', name: 'Anna' }, 'AvatarViewerScreen', 'onBack'],
]) {
  pruefe(`Kontaktinfo → ${was} → Zurück`, () => {
    const b = buehne({ kind: 'chat', chat });
    b.setOverlay({ kind: 'profile', userId: 'u1', variant: 'kontakt' });
    const info = b.overlay;
    info.merk.y = 420;
    b.setOverlay(ziel);
    assert.equal(b.overlay.kind, ziel.kind);
    if (screen) b.ruf(screen, prop); else b.setOverlay(b.overlay.zurueck ?? null);
    assert.equal(b.overlay, info);
    assert.equal(b.overlay.merk.y, 420, 'Scrollstelle bleibt gemerkt');
  });
}

pruefe('Gruppeninfo → Mitglied → Zurück, Zurück in die Gruppe', () => {
  const b = buehne({ kind: 'chat', chat: gruppe });
  const offen = b.overlay;
  b.ruf('ChatDetailScreen', 'onOpenGroupSettings', gruppe.id);
  const info = b.overlay;
  b.ruf('GroupSettingsScreen', 'onOpenMitglied', 'u1', 'oeffentlich');
  assert.equal(b.overlay.userId, 'u1');
  b.ruf('UserProfileScreen', 'onBack');
  assert.equal(b.overlay, info);
  b.ruf('GroupSettingsScreen', 'onBack');
  assert.equal(b.overlay, offen);
});
pruefe('Gruppeninfo aus der Chatliste führt in die Chatliste zurück', () => {
  const b = buehne({ kind: 'gruppe', chat: gruppe });
  b.ruf('GroupSettingsScreen', 'onBack');
  assert.equal(b.overlay, null);
});
pruefe('Community-Chat-Info führt in ihren Chat zurück', () => {
  const b = buehne({ kind: 'chat', chat });
  const offen = b.overlay;
  b.ruf('ChatDetailScreen', 'onOpenChatInfo');
  assert.equal(b.overlay.kind, 'communityChatInfo');
  b.setOverlay(b.overlay.zurueck ?? null);
  assert.equal(b.overlay, offen);
});

// Regeln ohne Bildschirm.
const { naechsteAnsicht, chatInKette, ansichtSchluessel, kette, zurueckVor } = Rueckweg;
pruefe('„Nachricht“ in der Info springt in den offenen Chat statt einen zweiten zu stapeln', () => {
  const c = naechsteAnsicht(null, { kind: 'chat', chat, kanalCommunity: { id: 'k' } });
  const info = naechsteAnsicht(c, { kind: 'profile', userId: 'u1', variant: 'kontakt' });
  const wieder = naechsteAnsicht(info, { kind: 'chat', chat, kanalCommunity: undefined });
  assert.equal(kette(wieder).length, 1);
  assert.equal(wieder.merk.nr, c.merk.nr);
  assert.equal(wieder.kanalCommunity.id, 'k', 'fehlende Angaben überschreiben nichts');
});
pruefe('Doppelt angetippt stapelt nicht, Kontakt- und öffentliches Profil sind zwei Ansichten', () => {
  const info = naechsteAnsicht(null, { kind: 'profile', userId: 'u1', variant: 'kontakt' });
  const eins = naechsteAnsicht(info, { kind: 'profile', userId: 'u1', variant: 'oeffentlich' });
  const zwei = naechsteAnsicht(eins, { kind: 'profile', userId: 'u1', variant: 'oeffentlich' });
  assert.equal(kette(zwei).length, 2);
  assert.notEqual(ansichtSchluessel(info), ansichtSchluessel(eins));
});
pruefe('Anfrage-Stand wird in der ganzen Kette nachgezogen, der Rest bleibt derselbe', () => {
  const c = naechsteAnsicht(null, { kind: 'chat', chat });
  const p = naechsteAnsicht(c, { kind: 'profile', userId: 'u1', variant: 'kontakt' });
  const neu = chatInKette(p, 'c1', { requestState: 'accepted' });
  assert.equal(neu.zurueck.chat.requestState, 'accepted');
  assert.equal(neu.merk, p.merk);
  assert.equal(chatInKette(p, 'fremd', { requestState: 'accepted' }), p);
});
pruefe('Verworfene Story überspringt Kamera und Bearbeitung', () => {
  const s = naechsteAnsicht(null, { kind: 'story', story: { id: 's' } });
  const e = naechsteAnsicht(naechsteAnsicht(s, { kind: 'camera', zielStory: true }), { kind: 'storyEditor', uri: 'x' });
  assert.equal(zurueckVor(e, ['storyEditor', 'camera']), s);
  assert.equal(zurueckVor(e, ['storyEditor', 'camera', 'story']), null);
});
pruefe('null schließt alles', () => assert.equal(naechsteAnsicht(naechsteAnsicht(null, { kind: 'contacts' }), null), null));

console.log(`${bestanden}/${bestanden} Prüfungen bestanden`);
