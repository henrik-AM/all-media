// Punkt 2: Beitrag „Herunterladen" (useAktionen.medienSichern) im Browser – fetch der Medienadresse → Blob → Download.
const fs = require('fs');
const { mit, BILDER } = require('./cdp');
mit(async (p, ctx) => {
  p.setDefaultTimeout(20000);
  const netz = [];
  p.on('response', r => { if (/medien\.all-media|supabase\.co\/storage|b-cdn|bunny/.test(r.url())) netz.push(r.status() + ' ' + r.request().method() + ' ' + r.url().replace(/\?.*/, '').slice(0, 90)); });
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByText('Videos', { exact: true }).last().click(); await p.waitForTimeout(6000);
  const mehr = p.getByLabel('Mehr', { exact: true });
  console.log('Mehr-Knöpfe:', await mehr.count());
  for (let i = 0; i < Math.min(6, await mehr.count()); i++) {
    await mehr.nth(i).click({ force: true }); await p.waitForTimeout(2000);
    if (await p.getByText('Herunterladen', { exact: true }).count()) {
      await p.screenshot({ path: BILDER + '/26-beitrag-optionen.png' });
      const ereignis = Promise.race([p.waitForEvent('download', { timeout: 30000 }).then(d => ['download', d]), ctx.waitForEvent('page', { timeout: 30000 }).then(t => ['tab', t])]);
      await p.getByText('Herunterladen', { exact: true }).last().click();
      const [art, dl] = await ereignis;
      if (art === 'tab') { await dl.waitForLoadState().catch(() => {}); console.log('Rückfall neuer Tab:', dl.url().replace(/\?.*/, '')); await dl.close(); await p.screenshot({ path: BILDER + '/27-beitrag-tab.png' }); break; }
      const ziel = __dirname + '/downloads/' + dl.suggestedFilename(); await dl.saveAs(ziel);
      const kopf = fs.readFileSync(ziel).subarray(0, 12).toString('hex');
      console.log('Download:', dl.suggestedFilename(), fs.statSync(ziel).size, 'Bytes, Kopf', kopf);
      await p.waitForTimeout(1500); await p.screenshot({ path: BILDER + '/27-beitrag-geladen.png' });
      break;
    }
    await p.keyboard.press('Escape'); await p.getByText('Abbrechen', { exact: true }).last().click({ timeout: 2000 }).catch(() => {}); await p.waitForTimeout(800);
  }
  console.log([...new Set(netz)].slice(-6).join('\n'));
});
