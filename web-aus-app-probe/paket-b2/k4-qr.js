// Punkt 4: QR-Scanner im Browser. Fake-Kamera zeigt einen fremden QR-Code (example.org) –
// (Die Kamera liefert ein Canvas mit qr-fremd.png – Chromes Datei-Kamera hängt beim CDP-Anhängen.)
// erwartet: „Das ist kein All-Media-Code". Es wird nichts gesendet.
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  p.setDefaultTimeout(15000);
  const bild = 'data:image/png;base64,' + require('fs').readFileSync(__dirname + '/qr-fremd.png').toString('base64');
  await p.addInitScript((src) => {
    const alt = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => {
      if (!c || !c.video) return alt(c);
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 480;
      const g = cv.getContext('2d'); const img = new Image(); img.src = src;
      const malen = () => { g.fillStyle = '#fff'; g.fillRect(0, 0, 640, 480); if (img.complete) g.drawImage(img, 80, 0, 480, 480); requestAnimationFrame(malen); };
      malen();
      return cv.captureStream(15);
    };
  }, bild);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(7000);
  await p.getByPlaceholder(/Suche hier nach deinen Chats/).waitFor({ timeout: 60000 });
  await p.locator('[aria-label="Neu"]').first().click(); await p.waitForTimeout(1500);
  await p.screenshot({ path: BILDER + '/44-neu-menue.png' });
  await p.getByText(/Kontakt hinzufügen/).first().click(); await p.waitForTimeout(1500);
  await p.getByText('Code scannen', { exact: true }).click();
  let gelesen = false;
  for (let i = 0; i < 20 && !gelesen; i++) { await p.waitForTimeout(1000); gelesen = (await p.innerText('body')).includes('kein All-Media-Code'); if (i === 2) await p.screenshot({ path: BILDER + '/45-qr-scanner.png' }); }
  await p.screenshot({ path: BILDER + '/46-qr-ergebnis.png' });
  console.log('Fremder Code erkannt und abgewiesen:', gelesen);
});
