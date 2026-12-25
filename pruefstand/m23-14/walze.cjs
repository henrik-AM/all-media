/** Drehwalze am iPhone: Antippen und Ziehen in Ereignis (Beginn, Ende) und Bildschirmzeit (Dauer, begrenzt). */
const G = require('./geraet.cjs');
const CHAT = '902a1b9f-7310-4bf7-a5b1-a11ee15d35d7';
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ' — ' + z}`); };
const mitte = async (id) => { const w = await G.finde(id); if (!w) throw new Error('fehlt ' + id + '\n' + G.liste()); return { x: w.x + w.b / 2, y: w.y + w.h / 2 }; };
const wert = async (id) => Number(((await G.finde(id)).text.match(/(\d+)\s*$/) ?? [])[1]);
const tippe = async (id, d) => { const m = await mitte(id); G.punkt(m.x, m.y + 40 * d); await G.warte(1400); };
const ziehe = async (id, zeilen) => { const m = await mitte(id); G.axe('swipe', '--start-x', String(Math.round(m.x)), '--start-y', String(Math.round(m.y)), '--end-x', String(Math.round(m.x)), '--end-y', String(Math.round(m.y - 40 * zeilen)), '--duration', '1.2'); await G.warte(1600); };
async function walze(name, id, n, anzeige) {
  for (const d of [1, -1, 2]) { const v = await wert(id); await tippe(id, d); const w = await wert(id); pruefe(`${name}: Tipp ${d}`, w === v + d, `${v} → ${w}`); }
  const v = await wert(id); await ziehe(id, -2); const w = await wert(id);
  pruefe(`${name}: Ziehen rastet ein`, w < v && w >= v - 4, `${v} → ${w}`);
  if (anzeige) pruefe(`${name}: Anzeige gleich Walze`, (await G.finde(anzeige)).text.includes(String(w).padStart(2, '0')), `${(await G.finde(anzeige)).text} / ${w}`);
}
(async () => {
  await G.oeffnen(); await G.finde('bereich-messenger', 30000);
  const z = await G.finde('gearshape.fill', 1500); if (z && z.y > 130) { G.axe('swipe', '--start-x', String(z.x + z.b / 2), '--start-y', String(z.y + z.h / 2), '--end-x', '200', '--end-y', '50', '--duration', '1.2'); await G.warte(1200); }
  if (process.env.NUR !== 'zeit') {
    await G.tipp('chat-' + CHAT, 30000); await G.tipp('chat-anhang'); await G.tipp('anhang-planen'); await G.tipp('senden-uhr'); await G.warte(900);
    await walze('Später senden, Minute', 'senden-walze-min', 60, 'senden-uhr'); G.bild('walze-gezogen');
    await G.oeffnen(); await G.tipp('chat-' + CHAT, 30000); await G.tipp('chat-anhang'); await G.tipp('anhang-ereignis'); await G.tipp('ereignis-ende');
    for (const n of ['beginn', 'ende']) { await G.tipp(n + '-uhr'); await G.warte(900); await G.rolle(n + '-walze-min'); await walze('Ereignis ' + n, n + '-walze-min', 60, n + '-uhr'); G.bild('walze-ereignis-' + n); }
  }
  await G.oeffnen(); await G.finde('chat-' + CHAT, 30000); await G.tipp('bereich-settings');
  const reiter = (n) => (e) => e.text === n && e.y > 110 && e.y < 160; await G.tipp(reiter('Datenschutz')); await G.tipp(reiter('Bildschirmzeit')); await G.warte(1000); await G.tipp('einstellung-bildschirmzeit-Pausen-Erinnerung');
  const an = async () => (await G.finde('bz-pause')).text.includes('| 1'); if (!(await an())) await G.tipp('bz-pause');
  await G.rolle('bz-feld-pause'); await G.tipp('bz-feld-pause'); await G.warte(900); G.axe('swipe', '--start-x', '25', '--start-y', '720', '--end-x', '25', '--end-y', '400', '--duration', '1.2'); await G.warte(1200);
  await tippe('bz-walze-pause-min', 2); await tippe('bz-walze-pause-min', 2); await walze('Bildschirmzeit Dauer', 'bz-walze-pause-min', 60);
  await tippe('bz-walze-pause-std', 1); pruefe('Bildschirmzeit: Stunde angetippt', (await wert('bz-walze-pause-std')) >= 1); G.bild('walze-bildschirmzeit');
  G.axe('swipe', '--start-x', '25', '--start-y', '400', '--end-x', '25', '--end-y', '780', '--duration', '0.6'); await G.warte(1200); if (await an()) await G.tipp('bz-pause');
  console.log(`${gut} von ${alle} bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.log('ABBRUCH', e.message.slice(0, 1500)); process.exit(1); });
