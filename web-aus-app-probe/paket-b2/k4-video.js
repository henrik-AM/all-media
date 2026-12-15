// Punkt 4: Feedvideo (Videoflaeche/expo-video) im Browser – läuft die Wiedergabe, Fehler beim play()?
const { mit, BILDER } = require('./cdp');
mit(async (p) => {
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 }); await p.waitForTimeout(8000);
  await p.getByText('Videos', { exact: true }).last().click(); await p.waitForTimeout(4000);
  await p.mouse.click(Number(process.env.RX || 143), 32); await p.waitForTimeout(5000);
  let info = [];
  for (let i = 0; i < 8; i++) {
    info = await p.evaluate(() => [...document.querySelectorAll('video')].map(v => ({ src: (v.currentSrc || '').replace(/\?.*/, '').slice(-50), t: Math.round(v.currentTime * 10) / 10, paused: v.paused, muted: v.muted, state: v.readyState, err: v.error && v.error.code })));
    if (info.some(v => v.t > 0.5)) break;
    await p.mouse.wheel(0, 700); await p.waitForTimeout(3000);
  }
  await p.screenshot({ path: BILDER + '/47-feedvideo.png' });
  console.log('VIDEOS', JSON.stringify(info));
});
