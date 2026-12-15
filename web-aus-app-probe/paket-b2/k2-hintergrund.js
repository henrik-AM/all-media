// Punkt 2: Chat-Hintergrund – eigenes Foto im Browser wählen (ImagePicker → Manipulator → data:-Adresse), nicht speichern.
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  p.setDefaultTimeout(20000);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByText('Einstellungen', { exact: true }).last().click(); await p.waitForTimeout(2500);
  await p.getByText('Chat-Hintergrund', { exact: true }).first().click(); await p.waitForTimeout(2500);
  const [wahl] = await Promise.all([p.waitForEvent('filechooser'), p.getByText('Eigenes Foto wählen', { exact: true }).click()]);
  await wahl.setFiles(__dirname + '/downloads/hintergrund.jpg'); await p.waitForTimeout(5000);
  await p.screenshot({ path: BILDER + '/25-hintergrund-foto.png' });
  const t = await p.innerText('body');
  console.log('Fehlertext:', /konnte nicht geöffnet|zu groß/.test(t), '| Vorschau-Hintergrundbild:', await p.evaluate(() => [...document.querySelectorAll('img,[style]')].some(e => /data:image\/jpeg/.test(e.getAttribute('src') || e.getAttribute('style') || ''))));
});
