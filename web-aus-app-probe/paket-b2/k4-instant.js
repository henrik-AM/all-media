// Punkt 4: Instant im Browser aufnehmen (nicht senden). Prüft das Bildformat gegen den Ordner instants (nur image/jpeg).
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  p.setDefaultTimeout(20000);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).waitFor({ timeout: 60000 });
  await p.waitForTimeout(4000); await p.getByText(/^Instants · /).first().click(); await p.getByText('Instant aufnehmen', { exact: true }).waitFor({ timeout: 30000 });
  await p.getByText('Instant aufnehmen', { exact: true }).click(); await p.waitForTimeout(4000);
  await p.screenshot({ path: BILDER + '/50b-instant-kamera.png' }); console.log('KAMERA', (await p.innerText('body')).replace(/\s+/g, ' ').match(/Einmal im Postfach.{0,300}/)?.[0]);
  await p.getByText('Foto aufnehmen', { exact: true }).click(); await p.waitForTimeout(3000);
  await p.screenshot({ path: BILDER + '/50-instant.png' });
  const r = await p.evaluate(() => [...document.querySelectorAll('img')].map(i => i.src).filter(s => s.startsWith('data:') || s.startsWith('blob:')).map(s => ({ kopf: s.slice(0, 23), laenge: s.length })));
  const fehler = (await p.innerText('body')).match(/[^.\n]*(nicht unterstützt|fehlgeschlagen)[^.\n]*/);
  console.log('BILD', JSON.stringify(r), '| Fehler:', fehler ? fehler[0] : 'keiner', '| Senden-Knopf:', await p.getByText('Instant senden', { exact: true }).count());
});
