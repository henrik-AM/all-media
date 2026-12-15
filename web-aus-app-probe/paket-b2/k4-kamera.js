// Punkt 4: Kamera-Tab im Browser (Chrome mit Fake-Kamera/-Mikro, Erlaubnis automatisch).
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.mouse.click(219, 32); await p.waitForTimeout(6000);
  await p.screenshot({ path: BILDER + '/40-kamera.png' });
  console.log(JSON.stringify(await p.evaluate(() => ({ videos: [...document.querySelectorAll('video')].map(v => ({ w: v.videoWidth, h: v.videoHeight, spielt: !v.paused, quelle: !!v.srcObject })) }))));
  console.log('Text:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 200));
});
