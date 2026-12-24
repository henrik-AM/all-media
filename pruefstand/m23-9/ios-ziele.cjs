// Kasten 9, iOS: Filter im Chatfoto; Beitrag mit Abbruch in Karussell und Formular.
const u = require('./ios-ui.cjs');
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + z}`); };
const da = (re) => u.elemente().some((e) => re.test(e.text) && e.f.y >= 0 && e.f.y < 855);
const tipp = (re) => u.tipp(String(re), (e) => re.test(e.text) && !/StaticText|Application/.test(e.typ));
const xy = (x, y) => u.axe('touch', '-x', String(x), '-y', String(y), '--down', '--up', '--delay', '0.1');
const galerie = async () => { await tipp(/^Aus der Galerie/); await u.warte(3500); xy(66, 360); await u.finde('Verwerfen', (e) => /verwerfen/i.test(e.text), 30); await u.warte(900); };
(async () => {
  try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} await u.warte(800); await require('./auf.cjs')(); await u.warte(5000);
  if (da(/^Bildschirmzeit meiner/)) { await tipp(/^Zurück/); await u.warte(900); }
  for (let i = 0; i < 6 && !u.elemente().some((e) => e.text === 'Kamera' && e.f.y < 120); i++) { await u.tipp('Messenger', (e) => /Messenger$/.test(e.text) && e.f.y > 760); await u.warte(1500); }
  await u.tipp('Chats', (e) => /^Chats/.test(e.text) && e.f.y < 120); await u.warte(1500);
  await u.tipp('Anna', (e) => /Anna/.test(e.text) && e.f.y > 180 && e.typ !== 'StaticText'); await u.warte(2500);
  await tipp(/^Kamera|Foto aufnehmen|Kamera öffnen/); await u.warte(2500);
  await tipp(/^Kamera-Einstellungen/); await tipp(/^Stile Sepia/); await tipp(/^Einstellungen schließen/);
  await galerie(); u.bild('sepia-vorher'); await tipp(/^Weiter/); for (let i = 0; i < 30 && da(/verwerfen/i); i++) await u.warte(1000); await u.warte(2500); u.bild('sepia-chat');
  pruefe('Foto mit Filter gesendet', !da(/verwerfen|Kamera schließen/i), u.liste().slice(0, 300));
  await u.tipp('x', (e) => /Zurück/.test(e.text) && e.f.y < 130); await u.warte(1200);
  await u.tipp('Videos', (e) => /Videos$/.test(e.text) && e.f.y > 760); await u.warte(1500); await u.tipp('Profil', (e) => /^Profil/.test(e.text) && e.f.y < 120); await u.warte(2000);
  await tipp(/rstellen/); await u.warte(1500); u.bild('erstellen'); await u.tipp('Beitrag', (e) => /Beitrag$/.test(e.text) && e.f.y > 250 && e.typ !== 'StaticText'); await u.warte(2500);
  await galerie(); await tipp(/^Weiter/); await u.warte(2000); u.bild('karussell'); await tipp(/^Abbrechen/); await u.warte(1800); u.bild('nach-karussell'); pruefe('Karussell abgebrochen: Aufnahme da', da(/verwerfen/i), u.liste().slice(0, 400));
  await tipp(/^Weiter/); await u.warte(1500); await tipp(/^Weiter zur Beschreibung/); await u.warte(2000); u.bild('formular'); await tipp(/^(Schließen|Zurück|Fertig)$/); await u.warte(1800); u.bild('nach-formular'); pruefe('Formular geschlossen: Aufnahme da', da(/verwerfen/i), u.liste().slice(0, 400));
  await tipp(/verwerfen/i); await u.warte(1500); await tipp(/^Kamera schließen/); await u.warte(1200); pruefe('Kamera zu, App reagiert', da(/Videos$/));
})().catch((e) => { pruefe('läuft durch', false, e.message.slice(0, 900)); u.bild('abbruch'); }).finally(() => { console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1; });
