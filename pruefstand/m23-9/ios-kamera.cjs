// Kasten 9 im iOS-Simulator: Lage der Bedienung, Galerie ohne Quadrat, Ansehen → Weiter → Ziele, alle Rückwege, Chat.
const u = require('./ios-ui.cjs');
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + z}`); };
const da = (re) => u.elemente().some((e) => re.test(e.text) && e.f.y >= 0 && e.f.y < 855);
const tipp = (re) => u.tipp(String(re), (e) => re.test(e.text) && !/StaticText|Application/.test(e.typ));
const xy = (x, y) => u.axe('touch', '-x', String(x), '-y', String(y), '--down', '--up', '--delay', '0.1');
const galerie = async () => { await tipp(/^Aus der Galerie/); await u.warte(3500); xy(66, 360); await u.finde('Verwerfen', (e) => /verwerfen/i.test(e.text), 30); await u.warte(900); };
(async () => {
  try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} await u.warte(800); await require('./auf.cjs')(); await u.warte(5000);
  if (u.elemente().some((e) => e.text === 'gearshape.fill' && e.f.y < 200)) await u.axe('swipe', '--start-x', '375', '--start-y', '85', '--end-x', '40', '--end-y', '500', '--duration', '1.2'); await u.warte(500);
  if (da(/^Bildschirmzeit meiner/)) { await tipp(/^Zurück/); await u.warte(900); }
  for (let i = 0; i < 6 && !u.elemente().some((e) => e.text === 'Kamera' && e.f.y < 120); i++) { await u.tipp('Messenger', (e) => /Messenger$/.test(e.text) && e.f.y > 760); await u.warte(1500); }
  await u.tipp('Kamera', (e) => e.text === 'Kamera' && e.f.y < 120); await u.warte(2500); u.bild('kamera');
  await tipp(/^Kamera-Einstellungen/); await u.warte(600); u.bild('feld');
  for (const t of ['Blitz Automatisch', 'Verhältnis 1:1', 'Timer 3 s', 'Stile Sepia']) await tipp(new RegExp('^' + t)); await tipp(/^Einstellungen schließen/); await u.warte(500); u.bild('stand');
  pruefe('Stand sichtbar', ['Blitz auto', '1:1', '3 s', 'Sepia'].every((t) => u.elemente().some((e) => e.text.includes(t))));
  await tipp(/^Modus Foto/); await u.warte(500); u.bild('modi'); pruefe('Nur „Video“ klappt auf', da(/^Video$/) && !da(/Zeitraffer|Panorama|Porträt/));
  await tipp(/^Modus Foto/);
  await galerie(); u.bild('medium');
  const m = u.elemente().find((e) => /Deine Aufnahme/.test(e.text)); pruefe('Aufnahme im Vollbild, ohne Leisten', !da(/^Einstellungen$/) && !da(/^Videos$/), u.liste());
  await tipp(/^Weiter/); await u.finde('Frage', (e) => /Was möchtest du/.test(e.text)); await u.warte(500); u.bild('ziel');
  await tipp(/^Zurück/); await u.warte(600); pruefe('Zurück: Aufnahme', da(/verwerfen/i) && !da(/Was möchtest du/)); await tipp(/^Weiter/); await u.warte(600);
  await tipp(/Als Insight senden/); await u.warte(1800); u.bild('insight'); await tipp(/^Zurück/); await u.warte(1500); pruefe('Insight abgebrochen: Frage und Aufnahme da', da(/Was möchtest du/));
  await tipp(/An einen Chat/); await u.warte(2500); u.bild('chatwahl'); pruefe('Chatauswahl liegt sichtbar über der Kamera', !da(/^,? ?Als Insight senden/) || da(/Senden|Suchen|Teilen/i));
  await u.tipp('zu', (e) => /^(Schließen|Zurück|Fertig|Abbrechen)$/.test(e.text) && e.typ !== 'StaticText').catch(() => xy(200, 90)); await u.warte(1500); pruefe('Chatauswahl abgebrochen: Aufnahme da', da(/Was möchtest du/), u.liste().slice(0, 400));
  await tipp(/Zu deiner Story/); await u.warte(2000); u.bild('story'); await tipp(/^Zurück zur Aufnahme/); await u.warte(1200); pruefe('Story abgebrochen: Aufnahme da', da(/Was möchtest du|verwerfen/i));
  if (da(/Was möchtest du/)) await tipp(/^Zurück/); await u.warte(500); await tipp(/verwerfen/i); await u.warte(1500); pruefe('Verworfen: Kamera da', da(/Foto aufnehmen/));
  // Chat: festes Ziel.
  await u.tipp('Chats', (e) => /^Chats/.test(e.text) && e.f.y < 120); await u.warte(1500);
  await u.tipp('Partner', (e) => /Prüflauf|Partner|Anna/.test(e.text) && e.f.y > 180 && e.typ !== 'StaticText'); await u.warte(2500);
  await tipp(/^Kamera|Foto aufnehmen|Kamera öffnen/); await u.warte(2500); u.bild('chat-kamera'); pruefe('Chat: Kamera mit Schließen', da(/Kamera schließen/));
  await galerie(); await tipp(/^Weiter/); await u.warte(1000); pruefe('Chat: keine Zielfrage', !da(/Was möchtest du/));
  for (let i = 0; i < 30 && da(/verwerfen/i); i++) await u.warte(1000); await u.warte(1500); u.bild('chat-gesendet'); pruefe('Chat: gesendet, Kamera zu', !da(/verwerfen|Kamera schließen/i));
  await u.tipp('x', (e) => /Zurück/.test(e.text) && e.f.y < 130); await u.warte(1200); await u.tipp('Videos', (e) => /Videos$/.test(e.text) && e.f.y > 760); await u.warte(1200); pruefe('App reagiert danach', da(/Hochformat/));
})().catch((e) => { pruefe('läuft durch', false, e.message.slice(0, 900)); u.bild('abbruch'); }).finally(() => { console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1; });
