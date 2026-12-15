// Punkt 1: gesendeten Ort im Testpaar-Chat antippen → StandortAnsicht mit KarteWeb (Nadel, Werkzeuge).
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  p.setDefaultTimeout(15000);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).fill('Test Nutzer'); await p.waitForTimeout(1500);
  await p.getByText('Test Nutzer', { exact: true }).first().click(); await p.waitForTimeout(5000);
  await p.getByText('Marienplatz', { exact: true }).last().click(); await p.waitForTimeout(5000);
  await p.screenshot({ path: BILDER + '/16-standortansicht.png' });
  console.log(JSON.stringify(await p.evaluate(() => ({ karten: document.querySelectorAll('.am-karte').length, kacheln: document.querySelectorAll('.am-karte .leaflet-tile-loaded').length, nadeln: document.querySelectorAll('.am-karte path.leaflet-interactive').length, schild: [...document.querySelectorAll('.am-karte .pin-label')].map(e => e.textContent) }))));
});
