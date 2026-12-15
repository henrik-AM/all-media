require('./cdp')(async (p) => {
  await p.setViewportSize({ width: 390, height: 844 });
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(6000);
  await p.getByText('Messenger', { exact: true }).last().click(); await p.waitForTimeout(4000);
  const ziel = p.getByText(/Test Nutzer|Testpaar/).first();
  console.log('Treffer', await ziel.count());
  await ziel.click(); await p.waitForTimeout(5000);
  await p.screenshot({ path: process.env.S + '/bilder/a6-chat.png' });
  const feld = p.locator('textarea, input[type=text], [contenteditable=true]').filter({ visible: true }).last();
  await feld.click(); await feld.fill(process.env.TEXT);
  await p.keyboard.press('Enter'); await p.waitForTimeout(5000);
  await p.screenshot({ path: process.env.S + '/bilder/a7-gesendet.png' });
  console.log((await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 400));
});
