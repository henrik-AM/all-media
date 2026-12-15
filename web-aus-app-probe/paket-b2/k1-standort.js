// Punkt 1: „Standort senden" im Testpaar-Chat (Test Nutzer = test@, eigenes Testkonto) und Vorschaukarte im Verlauf.
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  const netz = [];
  p.on('response', r => { if (/nominatim/.test(r.url())) netz.push(r.status() + ' ' + r.request().method() + ' ' + r.url().slice(0, 80)); });
  p.setDefaultTimeout(15000);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).fill('Test Nutzer'); await p.waitForTimeout(1500);
  await p.getByText('Test Nutzer', { exact: true }).first().click(); await p.waitForTimeout(5000);
  await p.getByLabel('Anhang', { exact: true }).first().click(); await p.waitForTimeout(1200);
  await p.getByText('Standort', { exact: true }).first().click(); await p.waitForTimeout(5000);
  await p.screenshot({ path: BILDER + '/12-standortwahl.png' });
  console.log('Senden frei vor Suche:', await p.evaluate(() => { const b = [...document.querySelectorAll('[aria-label="Diesen Ort senden"]')].pop(); return b ? b.getAttribute('aria-disabled') !== 'true' : null; }));
  await p.getByPlaceholder('Ort oder Adresse suchen').fill('Marienplatz München');
  await p.getByLabel('Suchen', { exact: true }).click(); await p.waitForTimeout(4000);
  await p.screenshot({ path: BILDER + '/13-standort-treffer.png' });
  const treffer = p.locator('[aria-label*="Marienplatz"]').first();
  await treffer.click(); await p.waitForTimeout(4000);
  await p.screenshot({ path: BILDER + '/14-standort-gewaehlt.png' });
  if (process.env.SENDEN) {
    await p.getByLabel('Diesen Ort senden').last().click(); await p.waitForTimeout(6000);
    await p.screenshot({ path: BILDER + '/15-standort-im-chat.png' });
    console.log('Vorschaukarten im Verlauf:', await p.evaluate(() => document.querySelectorAll('.am-karte').length));
  }
  console.log(netz.join('\n'));
});
