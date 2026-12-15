// Anmeldung in der neuen Web-App über die Oberfläche (echtes Turnstile, Kästchen per Maus) – wie neu1.js aus Teil 1.
const { mit, env, BILDER } = require('./cdp');
mit(async (p) => {
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(8000);
  if (await p.getByText('Test Nutzer').count()) { console.log('schon angemeldet'); return; }
  p.setDefaultTimeout(20000); await p.getByText('E-Mail', { exact: true }).click(); await p.waitForTimeout(800);
  await p.getByPlaceholder('E-Mail').last().fill(process.env.KONTO || 'all.media.prueflauf@web.de');
  await p.getByPlaceholder('Passwort').fill(env[process.env.PASS_VAR || 'AM_PRUEFKONTO_PASS']);
  await p.getByPlaceholder('Passwort').press('Enter');
  await p.waitForTimeout(1500);
  const knopf = p.getByText(/^Anmelden$/).last();
  if (await knopf.count()) { try { await knopf.click({ timeout: 3000 }); } catch {} }
  await p.waitForTimeout(6000);
  await p.screenshot({ path: BILDER + '/00-captcha.png' });
  const box = await p.evaluate(() => { const e = document.querySelector('[data-testid="captcha-widget"]'); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  console.log('Captcha-Box', JSON.stringify(box));
  if (box) {
    const kx = box.x + 30, ky = box.y + box.height / 2;
    await p.mouse.move(kx - 50, ky + 40); await p.waitForTimeout(300);
    await p.mouse.move(kx, ky, { steps: 10 }); await p.waitForTimeout(250);
    await p.mouse.click(kx, ky);
  }
  for (let i = 0; i < 30 && !(await p.getByText('Test Nutzer').count()); i++) await p.waitForTimeout(2000);
  await p.screenshot({ path: BILDER + '/00-angemeldet.png' });
  console.log('angemeldet:', await p.getByText('Test Nutzer').count() > 0);
});
