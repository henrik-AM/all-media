// Simulator: Reagiert die App noch, nachdem ein Insight-Blatt offen war? WEG=senden|zurueck|story|chat
const u = require('./ios-ui.cjs');
const weg = process.env.WEG || 'zurueck';
const tipp = (x, y) => u.axe('touch', '-x', String(x), '-y', String(y), '--down', '--up', '--delay', '0.1');
(async () => {
  u.xcrun('terminate', 'host.exp.Exponent'); await u.warte(800); await require('./auf.cjs')(); await u.warte(5000);
  for (let i = 0; i < 5 && !u.elemente().some((e) => e.text === 'VIDEO'); i++) { await u.tipp('Kamera', (e) => e.text === 'Kamera' && e.f.y < 120); await u.warte(1200); }
  await u.tipp('VIDEO'); await u.tipp('Aus der Galerie wählen'); await u.warte(3500); tipp(66, 215);
  await u.finde('Was möchtest du', (e) => /Was möchtest du/.test(e.text), 25); await u.warte(800);
  if (weg === 'nur-blatt') tipp(200, 250);
  else {
    await u.tipp('Als Insight senden', (e) => /Als Insight senden/.test(e.text) && e.typ === 'GenericElement'); await u.warte(1800);
    if (weg === 'zurueck') await u.tipp('Zurück');
    if (weg === 'senden') { u.scroll(200, 700, 200, 300); await u.warte(1200); await u.tipp('Anna', (e) => /Anna Schmidt/.test(e.text) && e.typ === 'GenericElement' && e.f.y > 300); const halt = Number(process.env.SERVER_PID || 0); // eigener Prüfserver: anhalten, damit die Anzeige stehen bleibt
      if (halt) process.kill(halt, 'SIGSTOP');
      try { await u.tipp('senden', (e) => /Person senden/.test(e.text)); if (halt) { await u.warte(2500); u.bild('kamera-anzeige'); console.log(u.elemente().filter((e) => /ochladen/.test(e.text)).map((e) => e.text).join(' / ')); if (process.env.ABBRECHEN) { await u.tipp('Hochladen abbrechen', (e) => e.text === 'Hochladen abbrechen' && e.typ !== 'StaticText'); await u.warte(800); u.bild('kamera-abgebrochen'); } } }
      finally { if (halt) process.kill(halt, 'SIGCONT'); } }
  }
  await u.warte(3500);
  for (let i = 0; i < 3; i++) { await u.tipp('Videos', (e) => /Videos$/.test(e.text) && e.f.y > 760); await u.warte(1000); }
  const lebt = u.elemente().some((e) => e.text === 'Hochformat'); u.bild('kamera-' + weg);
  console.log(`${lebt ? 'OK  ' : 'FEHL'} ${weg}: App reagiert danach`); process.exitCode = lebt ? 0 : 1;
})().catch((e) => { console.log('ABBRUCH', weg, String(e.message).slice(0, 700)); process.exitCode = 1; u.bild('kamera-abbruch'); });
