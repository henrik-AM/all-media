// Punkt 4: Push-to-Talk-Format im Browser. expo-audio (Web) nutzt MediaRecorder mit den Optionen aus
// PushToTalk.tsx (web: audio/mp4, 128 kbit/s). Hier dieselben Optionen mit Fake-Mikrofon, 2 s,
// Ergebnis gegen die audio/mp4-Regel des Medienspeichers (web/server/bunny.js) geprüft. Nichts wird gesendet.
const { mit } = require('./cdp');
mit(async (p) => {
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(5000);
  const r = await p.evaluate(async () => {
    const unterstuetzt = MediaRecorder.isTypeSupported('audio/mp4');
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    const rec = new MediaRecorder(s, unterstuetzt ? { mimeType: MediaRecorder.isTypeSupported('audio/mp4;codecs=mp4a.40.2') ? 'audio/mp4;codecs=mp4a.40.2' : 'audio/mp4', bitsPerSecond: 128000 } : { bitsPerSecond: 128000 });
    const teile = []; rec.ondataavailable = e => teile.push(e.data);
    const fertig = new Promise(f => rec.onstop = f);
    rec.start(); await new Promise(f => setTimeout(f, 2000)); rec.stop(); await fertig;
    s.getTracks().forEach(t => t.stop());
    const b = new Blob(teile, { type: rec.mimeType });
    const k = new Uint8Array(await b.slice(0, 12).arrayBuffer());
    const t = (a, z) => String.fromCharCode(...k.slice(a, z));
    return { unterstuetzt, typ: rec.mimeType, bytes: b.size, ftyp: t(4, 8), marke: t(8, 12) };
  });
  console.log(JSON.stringify(r), '| Server-Regel audio/mp4:', r.ftyp === 'ftyp' && /^(isom|iso[2-9]|mp4[12]|avc1|M4[AV] |dash|MSNV)$/.test(r.marke));
});
