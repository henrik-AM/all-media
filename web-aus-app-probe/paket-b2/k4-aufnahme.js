// Punkt 4: Kamera im Browser – Foto auslösen, Video 3 s aufnehmen. Ergebnis-Blob wird mitgeschnitten
// und gegen die MP4-Regel des Medienspeichers geprüft (web/server/bunny.js: ftyp + Marke). Nichts wird veröffentlicht.
const { mit, BILDER } = require('./cdp');
mit(async (p, ctx) => {
  await p.addInitScript(() => { const alt = URL.createObjectURL; window.__blobs = []; URL.createObjectURL = (b) => { const u = alt.call(URL, b); if (b instanceof Blob) window.__blobs.push({ u, b }); return u; }; });
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(7000);
  await p.mouse.click(219, 32); await p.waitForTimeout(5000);
  const ausloeser = async () => { const box = await p.evaluate(() => { const v = document.querySelector('video'); return null; }); await p.mouse.click(195, 723); };
  // Foto
  await ausloeser(); await p.waitForTimeout(4000);
  await p.screenshot({ path: BILDER + '/41-foto-danach.png' });
  console.log('Nach Foto:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 160));
  console.log('Fotoformat:', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('img')].map(i => i.src).filter(s => s.startsWith('data:')).map(s => s.slice(0, 23)))));
  // zurück zur Kamera
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(6000);
  await p.mouse.click(219, 32); await p.waitForTimeout(5000);
  await p.getByText('VIDEO', { exact: true }).click(); await p.waitForTimeout(1500);
  await ausloeser(); await p.waitForTimeout(3500);
  await p.screenshot({ path: BILDER + '/42-video-laeuft.png' });
  await ausloeser(); await p.waitForTimeout(4000);
  await p.screenshot({ path: BILDER + '/43-video-danach.png' });
  const info = await p.evaluate(async () => {
    const v = window.__blobs.filter(x => /^video\//.test(x.b.type)).pop();
    if (!v) return { blobs: window.__blobs.map(x => x.b.type) };
    const k = new Uint8Array(await v.b.slice(0, 12).arrayBuffer());
    const t = (a, z) => String.fromCharCode(...k.slice(a, z));
    return { typ: v.b.type, bytes: v.b.size, ftyp: t(4, 8), marke: t(8, 12) };
  });
  const regel = /^(isom|iso[2-9]|mp4[12]|avc1|M4[AV] |dash|MSNV)$/;
  console.log('Video:', JSON.stringify(info), '| Server-Regel video/mp4:', info.ftyp === 'ftyp' && regel.test(info.marke || ''));
  console.log('Nach Video:', (await p.innerText('body')).replace(/\s+/g, ' ').slice(0, 160));
});
