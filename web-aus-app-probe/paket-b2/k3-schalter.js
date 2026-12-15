// Punkt 3c: Bildschirmsperre-Schalter selbst antippen (Konto kurz auf 'an'), Meldung lesen, aufräumen.
const { mit, BILDER, WT } = require('./cdp');
const { frage } = require(WT + '/app/test/_aufraeumen');
const ICH = '62616c1d-82e2-4ee4-aab9-950e40e438a4';
mit(async (p) => {
  await frage(`insert into public.user_settings (user_id, schluessel, wert) values ('${ICH}', 'bildschirmsperre', 'an') on conflict (user_id, schluessel) do update set wert = excluded.wert`);
  try {
    await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(8000);
    await p.getByText('Einstellungen', { exact: true }).last().click(); await p.waitForTimeout(2500);
    const box = await p.evaluate(() => {
      const zeile = [...document.querySelectorAll('div')].find(d => d.textContent.trim() === 'Bildschirmsperre' && d.children.length === 0);
      let e = zeile; for (let i = 0; i < 6 && e; i++) { e = e.parentElement; const s = e && e.querySelector('[role="switch"], input[type="checkbox"]'); if (s) { const r = s.getBoundingClientRect(); s.scrollIntoView({ block: 'center' }); const r2 = s.getBoundingClientRect(); return { x: r2.x + r2.width / 2, y: r2.y + r2.height / 2, tag: s.tagName, label: s.getAttribute('aria-label') }; } }
      return null;
    });
    console.log('Schalter:', JSON.stringify(box));
    if (box) { await p.mouse.click(box.x, box.y); await p.waitForTimeout(1500); }
    await p.screenshot({ path: BILDER + '/33-sperre-schalter.png' });
    const t = await p.innerText('body');
    console.log('Meldung:', /Die Bildschirmsperre stellst du in der App ein/.test(t), '| DB:', JSON.stringify(await frage(`select wert from public.user_settings where user_id='${ICH}' and schluessel='bildschirmsperre'`)));
  } finally {
    await frage(`delete from public.user_settings where user_id='${ICH}' and schluessel='bildschirmsperre'`);
  }
});
