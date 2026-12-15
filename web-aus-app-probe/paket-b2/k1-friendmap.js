// Punkt 1: Friend-Map im Web (mit Live-CSP). Kachel- und Leaflet-Ladung, Stilwahl, Pin-Klick.
const { mit, BILDER } = require('./cdp');
mit(async (p, ctx, log) => {
  const netz = [];
  p.on('response', r => { if (/leaflet|tile|arcgis/.test(r.url())) netz.push(r.status() + ' ' + r.url().replace(/\/\d+\/\d+\/\d+.*$/, '/…').slice(0, 90)); });
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.mouse.click(117, 32); await p.waitForTimeout(6000);
  await p.screenshot({ path: BILDER + '/10-friendmap.png' });
  const info = await p.evaluate(() => ({ L: !!window.L, karten: document.querySelectorAll('.am-karte').length, kacheln: document.querySelectorAll('.am-karte .leaflet-tile-loaded').length, nadeln: document.querySelectorAll('.am-karte path.leaflet-interactive').length }));
  console.log('INFO', JSON.stringify(info));
  const ebene = p.getByLabel(/Kartenansicht wählen/).first();
  if (await ebene.count()) { await ebene.click(); await p.waitForTimeout(800); await p.getByLabel('Satellit', { exact: true }).first().click(); await p.waitForTimeout(4000); }
  await p.screenshot({ path: BILDER + '/11-friendmap-satellit.png' });
  console.log('Satellit-Kacheln', await p.evaluate(() => [...document.querySelectorAll('.am-karte img.leaflet-tile')].filter(i => /arcgis/.test(i.src)).length));
  console.log([...new Set(netz)].slice(0, 12).join('\n'));
});
