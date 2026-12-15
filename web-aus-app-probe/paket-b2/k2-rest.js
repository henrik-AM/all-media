// Punkt 2: Datenexport (HTML/JSON), Speicher-Blatt ohne Gerätecache, Chat-Hintergrund mit Foto.
const fs = require('fs');
const { mit, BILDER } = require('./cdp');
const einst = async (p, eintrag) => {
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByText('Einstellungen', { exact: true }).last().click(); await p.waitForTimeout(2500);
  await p.getByText(eintrag, { exact: true }).first().click(); await p.waitForTimeout(2500);
};
mit(async (p) => {
  p.setDefaultTimeout(20000);
  // Datenexport
  await einst(p, 'Meine Daten herunterladen');
  await p.getByTestId('datenexport-start').click();
  await p.getByTestId('datenexport-html').waitFor({ timeout: 90000 });
  for (const f of ['html', 'json']) {
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 20000 }), p.getByTestId('datenexport-' + f).click()]);
    const ziel = __dirname + '/downloads/' + dl.suggestedFilename(); await dl.saveAs(ziel);
    const inhalt = fs.readFileSync(ziel, 'utf8');
    console.log('Export', f, dl.suggestedFilename(), inhalt.length, 'Zeichen', f === 'json' ? 'JSON gültig: ' + (() => { try { JSON.parse(inhalt); return true; } catch { return false; } })() : 'HTML: ' + /<html/i.test(inhalt));
  }
  await p.screenshot({ path: BILDER + '/22-datenexport.png' });
  // Speicher
  await einst(p, 'Speicher verwalten'); await p.waitForTimeout(3000);
  await p.screenshot({ path: BILDER + '/23-speicher.png' });
  const t = await p.innerText('body');
  console.log('Speicher: Gerätebereich weg:', !t.includes('Zwischenspeicher leeren'), '| Fehler:', /konnte nicht geladen/.test(t));
  // Chat-Hintergrund
  await einst(p, 'Chat-Hintergrund');
  await p.screenshot({ path: BILDER + '/24-hintergrund-start.png' });
  const knopf = p.getByText(/Foto/).filter({ hasNotText: 'Vorschau' });
  console.log('Foto-Knöpfe:', await knopf.count(), (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 300));
});
