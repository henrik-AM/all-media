const u = require('./ios-ui.cjs');
(async () => {
  if (process.argv[2] === 'start') { await u.starten(); await u.warte(Number(process.argv[3] || 60000)); }
  console.log(u.liste());
  if (process.argv[4]) u.bild(process.argv[4]);
})().catch((e) => { console.error(e.message); process.exit(1); });
