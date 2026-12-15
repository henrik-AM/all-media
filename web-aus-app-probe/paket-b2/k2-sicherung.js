// Punkt 2: Chat-Verlauf sichern im Browser – Datei herunterladen, wieder einlesen, mit Schlüssel öffnen.
const fs = require('fs');
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  p.setDefaultTimeout(15000);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.getByText('Einstellungen', { exact: true }).last().click(); await p.waitForTimeout(2500);
  await p.getByText('Chat-Verlauf sichern', { exact: true }).first().click(); await p.waitForTimeout(2000);
  await p.getByText('Sicherung erstellen', { exact: true }).click(); await p.waitForTimeout(1500);
  await p.getByText('Test Nutzer', { exact: true }).last().click(); await p.waitForTimeout(5000);
  const text = await p.innerText('body');
  const schluessel = (text.match(/Wiederherstellungsschlüssel\s*\n+\s*([^\n]+)/) || [])[1]?.trim();
  console.log('Schlüssel gelesen:', !!schluessel, schluessel ? schluessel.length + ' Zeichen' : '');
  const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), p.getByText('Verschlüsselte Datei speichern').click()]);
  const ziel = __dirname + '/downloads/' + dl.suggestedFilename(); await dl.saveAs(ziel);
  console.log('Download:', dl.suggestedFilename(), fs.statSync(ziel).size, 'Bytes');
  await p.waitForTimeout(1000);
  await p.screenshot({ path: BILDER + '/20-sicherung-gespeichert.png' });
  console.log('Meldung:', (await p.innerText('body')).includes('Die Datei liegt in deinen Downloads.'));
  // Wiederherstellen
  await p.getByLabel('Zurück').last().click().catch(() => {}); await p.waitForTimeout(1500);
  if (!(await p.getByText('Sicherung wiederherstellen', { exact: true }).count())) { await p.getByText('Chat-Verlauf sichern', { exact: true }).first().click(); await p.waitForTimeout(1500); }
  await p.getByText('Sicherung wiederherstellen', { exact: true }).click(); await p.waitForTimeout(1000);
  const [wahl] = await Promise.all([p.waitForEvent('filechooser'), p.getByText('Sicherungsdatei auswählen').click()]);
  await wahl.setFiles(ziel); await p.waitForTimeout(2000);
  await p.getByLabel('Wiederherstellungsschlüssel').fill(schluessel || '');
  await p.getByText('Verlauf wiederherstellen', { exact: true }).click(); await p.waitForTimeout(3000);
  await p.screenshot({ path: BILDER + '/21-sicherung-wiederhergestellt.png' });
  console.log('Verlauf offen:', (await p.innerText('body')).includes('Gesicherter Verlauf'));
});
