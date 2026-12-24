// Kasten 9, iOS: Ortsfoto. KI-Frage schließen führt zur Aufnahme zurück, veröffentlichen schließt alles.
const u = require('./ios-ui.cjs');
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + z}`); };
const da = (re) => u.elemente().some((e) => re.test(e.text) && e.f.y >= 0 && e.f.y < 855);
const tipp = (re) => u.tipp(String(re), (e) => re.test(e.text) && !/StaticText|Application/.test(e.typ));
const xy = (x, y) => u.axe('touch', '-x', String(x), '-y', String(y), '--down', '--up', '--delay', '0.1');
const galerie = async () => { await tipp(/^Aus der Galerie/); await u.warte(3500); xy(66, 360); await u.finde('Verwerfen', (e) => /verwerfen/i.test(e.text), 30); await u.warte(900); };
(async () => {
  try { u.xcrun('terminate', 'host.exp.Exponent'); } catch {} await u.warte(800); await require('./auf.cjs')(); await u.warte(5000);
  if (da(/^Bildschirmzeit meiner/)) { await tipp(/^Zurück/); await u.warte(900); }
  for (let i = 0; i < 6 && !da(/^Hochformat$/); i++) { await u.tipp('Videos', (e) => /Videos$/.test(e.text) && e.f.y > 760); await u.warte(1200); }
  await u.tipp('Home', (e) => e.text === 'Home' && e.f.y < 120); await u.warte(1500);
  const ort = () => u.elemente().find((e) => /^Clara Weber, Hamburg/.test(e.text) && e.f.y > 140 && e.f.y < 700); for (let i = 0; i < 14 && !ort(); i++) { u.scroll(200, 600, 200, 300); await u.warte(700); }
  await u.warte(2500); const o = ort(); if (!o) throw Error('Ort fehlt'); xy(Math.round(o.f.x + 20), Math.round(o.f.y + o.f.height - 6)); await u.warte(2000);
  for (let i = 0; i < 8 && !da(/^Alle Fotos ansehen/); i++) { u.scroll(200, 600, 200, 400); await u.warte(500); }
  await u.tipp('Alle Fotos', (e) => /^Alle Fotos ansehen/.test(e.text)); await u.warte(1200); await tipp(/^Foto hinzufügen/); await u.warte(2500);
  await galerie(); await tipp(/^Weiter/); await u.warte(2000); u.bild('ort-frage'); pruefe('KI-Frage offen', da(/Nein(,|$)/), u.liste().slice(0, 300));
  await u.tipp('zu', (e) => /^(Schließen|Zurück|Abbrechen)$/.test(e.text) && e.f.y > 200).catch(() => xy(200, 150)); await u.warte(2500); u.bild('ort-zurueck'); pruefe('Frage geschlossen: Aufnahme da', da(/verwerfen/i), u.liste().slice(0, 300));
  await tipp(/^Weiter/); await u.warte(2000); await tipp(/Nein(,|$)/); await u.warte(6000); u.bild('ort-fertig'); pruefe('Veröffentlicht: Ortsseite da, bedienbar', da(/^Alle Fotos$/) && !da(/verwerfen/i));
  await tipp(/^Foto hinzufügen/); await u.warte(2500); pruefe('Kamera danach leer', da(/Foto aufnehmen/) && !da(/verwerfen/i)); await tipp(/^Kamera schließen/); await u.warte(900);
})().catch((e) => { pruefe('läuft durch', false, e.message.slice(0, 900)); u.bild('abbruch'); }).finally(() => { console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1; });
