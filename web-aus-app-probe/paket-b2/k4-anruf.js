// Punkt 4: Anruf im Browser – Sprachanruf im Testpaar-Chat starten, CallScreen ansehen, auflegen.
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  p.setDefaultTimeout(20000);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).waitFor({ timeout: 60000 });
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).fill('Test Nutzer'); await p.waitForTimeout(1500);
  await p.getByText('Test Nutzer', { exact: true }).first().click(); await p.waitForTimeout(4000);
  await p.locator('[aria-label="Sprachanruf starten"]').first().click(); await p.waitForTimeout(4000);
  await p.screenshot({ path: BILDER + '/48-anruf.png' });
  console.log('TEXT', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 250));
  const auflegen = p.locator('[aria-label*="uflegen"], [aria-label*="beenden"]').first();
  if (await auflegen.count()) { await auflegen.click(); await p.waitForTimeout(3000); }
  await p.screenshot({ path: BILDER + '/49-anruf-im-chat.png' });
  console.log('NACH', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 250));
});
