/** Kleines Offenes Feedback Kasten 2 auf dem iPhone-Simulator. Start: metro.sh <Logordner>, dann lauf.sh */
process.env.EXPO_PORT ||= '8141';
process.env.BILD_ORDNER ||= __dirname;
const G = require('../m23-14/geraet.cjs');
const P = require('../../app/test/_kontenpool').konten();
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const wie = (w) => fetch('http://127.0.0.1:54341/__wie/' + w);
const istChat = (e) => /^chat-[0-9a-f]{8}-/.test(e.id);
const keineTreffer = async () => !(await G.finde(G.enthaelt('Keine Treffer'), 800));
const hin = async () => {
  await G.oeffnen(); await G.finde('bereich-messenger', 30000);
  const z = await G.finde('gearshape.fill', 1500);
  if (z) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '40', '--end-y', '600', '--duration', '1.2'); await G.warte(1000); }
  await G.tipp('bereich-messenger'); await G.finde('chatfilter-all', 20000);
};
(async () => {
  await wie('gut'); await G.oeffnen(); await G.anmelden(P.pruef, require('../../app/test/_testpasswoerter').PRUEFKONTO_PASS);
  await wie('warten'); await hin();
  pruefe('Ladehinweis statt „Keine Treffer“', !!(await G.finde('chatliste-laedt', 8000)) && await keineTreffer(), G.liste()); G.bild('laedt');
  await wie('gut'); pruefe('Danach stehen die Chats da', !!(await G.finde(istChat, 20000)), G.liste()); G.bild('da');
  await wie('kaputt'); await hin();
  pruefe('Nach Fehler „Erneut versuchen“', !!(await G.finde('chatliste-nochmal', 20000)) && await keineTreffer(), G.liste()); G.bild('fehler');
  await wie('gut'); await G.tipp('chatliste-nochmal');
  pruefe('Erneut versuchen holt die Chats', !!(await G.finde(istChat, 20000)), G.liste());
  await wie('leer'); await hin();
  pruefe('Ganz ohne Chats: „Noch keine Chats“', !!(await G.finde(G.enthaelt('Noch keine Chats'), 20000)) && await keineTreffer(), G.liste()); G.bild('leer');
  await G.tipp('chatfilter-groups'); pruefe('Filter Gruppen: „Noch keine Gruppen“', !!(await G.finde(G.enthaelt('Noch keine Gruppen'), 5000)), G.liste());
  await wie('gut');
  console.log(`\n${gut} von ${alle} bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
})().catch(async (e) => { console.log('ABBRUCH', String(e.message).slice(0, 2500)); try { G.bild('abbruch'); } catch {} await wie('gut').catch(() => {}); process.exitCode = 2; });
