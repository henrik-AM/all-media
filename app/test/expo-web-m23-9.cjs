#!/usr/bin/env node
/**
 * Messenger-Feedback (Dezember 2026) Kasten 9: Kamera auf der Expo-Website.
 *
 *   npm run test:expo-web-m23-9
 *
 * Die Kamera ist hier eine Zeichenfläche mit bekanntem Muster und Zoom/Licht
 * (kameraErsatz). So lässt sich an den Pixeln der gespeicherten Aufnahme messen,
 * ob Ausschnitt, Verhältnis und Filter der Vorschau entsprechen.
 * NICHT geprüft: echter Blitz, echte Haltung, Objektivwechsel (iPhone).
 */
const A = require('./expo-web-adapter.cjs');
const { id, KONTO, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id;
const sichtbar = (l) => l.isVisible().catch(() => false);

/** Kamera mit Zoom 0,5–4 und Licht. Links oben rot, rechts unten blau, sonst grün. */
const kameraErsatz = ({ breite, hoehe, zoom }) => {
  if (!navigator.mediaDevices) return; // eingebettete Rahmen
  window.__kamera = { gestoppt: 0, gestellt: [], stroeme: 0 };
  navigator.mediaDevices.getUserMedia = async (wunsch) => {
    window.__kamera.stroeme++;
    const c = document.createElement('canvas'); c.width = breite; c.height = hoehe; const x = c.getContext('2d');
    const malen = () => { x.fillStyle = '#20a040'; x.fillRect(0, 0, breite, hoehe); x.fillStyle = '#d02020'; x.fillRect(0, 0, breite / 2, hoehe / 2); x.fillStyle = '#2030d0'; x.fillRect(breite / 2, hoehe / 2, breite / 2, hoehe / 2); };
    malen(); const uhr = setInterval(malen, 50);
    const strom = c.captureStream(20); const spur = strom.getVideoTracks()[0];
    const stand = { zoom: 1, torch: false };
    const vorne = JSON.stringify(wunsch?.video ?? '').includes('user');
    spur.getCapabilities = () => ({ width: { max: breite }, height: { max: hoehe }, facingMode: [vorne ? 'user' : 'environment'], ...(zoom ? { zoom: { min: 0.5, max: 4, step: 0.1 }, torch: true } : {}) });
    spur.getSettings = () => ({ width: breite, height: hoehe, facingMode: vorne ? 'user' : 'environment', ...stand });
    spur.applyConstraints = async (w) => { for (const a of [w, ...(w?.advanced ?? [])]) for (const k of ['zoom', 'torch']) if (a?.[k] !== undefined) stand[k] = a[k]?.ideal ?? a[k]; window.__kamera.gestellt.push({ ...stand }); };
    const stop = spur.stop.bind(spur); spur.stop = () => { clearInterval(uhr); window.__kamera.gestoppt++; stop(); };
    if (wunsch?.audio) { const ac = new AudioContext(); strom.addTrack(ac.createMediaStreamDestination().stream.getAudioTracks()[0]); }
    return strom;
  };
};

async function start(g, { breite = 1280, hoehe = 720, zoom = true, viewport } = {}) {
  const ctx = await A.fenster(g, { permissions: ['camera', 'microphone'], ...(viewport ? { viewport } : {}) });
  // Meldung des Browsers beim Entfernen eines <video>, das gerade anläuft (expo-camera ruft play() ohne catch).
  const push = ctx.protokoll.fehler.push.bind(ctx.protokoll.fehler); ctx.protokoll.fehler.push = (m) => /play\(\) request was interrupted/.test(m) ? 0 : push(m);
  await ctx.addInitScript(kameraErsatz, { breite, hoehe, zoom });
  const s = await ctx.newPage();
  await A.anmelden(s);
  return [ctx, s];
}
const kamera = async (s) => { await A.bereich(s, 'messenger', 'camera'); await bereit(s); };
const bereit = async (s) => { await id(s, 'kamera-ausloeser').waitFor(); await s.waitForFunction(() => [...document.querySelectorAll('video')].some((v) => v.videoWidth > 0)); await s.waitForTimeout(900); };
const kasten = async (s, name) => id(s, name).boundingBox();
const schneiden = (a, b) => a && b && a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;
const stelle = async (s, feld, wert) => { if (!(await sichtbar(id(s, 'kamera-feld')))) await id(s, 'kamera-einstellungen').click(); await id(s, `kamera-${feld}-${wert}`).click(); };
const zu = async (s) => { if (await sichtbar(id(s, 'kamera-feld'))) await id(s, 'kamera-feld-zu').click(); };
/** Maße und Farben der gezeigten Aufnahme. */
const aufnahme = async (s) => {
  await id(s, 'medium-ebene').waitFor();
  return s.evaluate(async () => {
    const f = [...document.querySelectorAll('[data-testid="medium-bild"]')].pop();
    const bild = [...f.querySelectorAll('img')].find((i) => i.src.startsWith('blob:') || i.src.startsWith('data:'));
    const b = new Image(); b.src = bild.src; await b.decode();
    const c = document.createElement('canvas'); c.width = b.naturalWidth; c.height = b.naturalHeight; const x = c.getContext('2d'); x.drawImage(b, 0, 0);
    const p = (u, v) => [...x.getImageData(Math.floor(c.width * u), Math.floor(c.height * v), 1, 1).data].slice(0, 3);
    return { w: c.width, h: c.height, lo: p(0.1, 0.1), ru: p(0.9, 0.9), ro: p(0.9, 0.1), typ: (await (await fetch(bild.src)).blob()).type };
  });
};
const nah = (a, b, t = 0.02) => Math.abs(a / b - 1) < t;
const rot = (c) => c[0] > 150 && c[1] < 90, blau = (c) => c[2] > 150 && c[0] < 90;
const foto = async (s) => { await zu(s); await id(s, 'kamera-ausloeser').click(); return aufnahme(s); };

const gruppen = {
  /** 9.1, 9.2, 9.4, 9.5: Lage, Modus, Vorschau = Aufnahme. */
  async bild(g) {
    const [ctx, s] = await start(g); await kamera(s);
    const fenster = s.viewportSize(), bild = await kasten(s, 'kamera-bild'), leiste = await kasten(s, 'ansicht-camera');
    pruefe('Vorschau beginnt am oberen Rand, hinter der Leiste', bild.y <= 1 && leiste.y < bild.y + bild.height, JSON.stringify(bild));
    const tab = await kasten(s, 'bereich-messenger');
    pruefe('Vorschau reicht bis unten', bild.y + bild.height >= Math.min(tab.y > 200 ? tab.y : fenster.height, fenster.height) - 14, `${bild.y + bild.height} / ${tab.y}`);
    const teile = ['kamera-einstellungen', 'kamera-modus', 'kamera-galerie', 'kamera-ausloeser', 'kamera-drehen', 'kamera-zoom'];
    const lage = {}; for (const t of teile) lage[t] = await kasten(s, t);
    pruefe('Alle Bedienelemente sind da', teile.every((t) => lage[t]), JSON.stringify(lage));
    pruefe('Nichts überdeckt sich', !teile.some((a, i) => teile.slice(i + 1).some((b) => schneiden(lage[a], lage[b]))) && !teile.some((t) => schneiden(lage[t], leiste)), JSON.stringify(lage));
    await s.screenshot({ path: `${process.env.BILDER}/kamera-${g}.png` });
    pruefe('Zugeklappt steht nur „Foto“ da', (await id(s, 'kamera-modus').innerText()).startsWith('Foto') && !(await sichtbar(id(s, 'kamera-modus-video'))));
    await id(s, 'kamera-modus').click();
    const auf = await kasten(s, 'kamera-modus-video'), knopf = await kasten(s, 'kamera-modus');
    pruefe('Antippen klappt „Video“ darüber auf', auf && auf.y + auf.height <= knopf.y + 1 && Math.abs(auf.x - knopf.x) < 4, JSON.stringify([auf, knopf]));
    pruefe('Nur funktionierende Modi', await s.locator('[data-testid^="kamera-modus-"]').filter({ visible: true }).count() === 1);
    await id(s, 'kamera-modus-video').click();
    pruefe('Gewählt: „Video“, Liste zu', (await id(s, 'kamera-modus').innerText()).startsWith('Video') && !(await sichtbar(id(s, 'kamera-modi'))));
    await id(s, 'kamera-modus').click(); await id(s, 'kamera-modus-photo').click(); await s.waitForTimeout(300);
    const vor = await s.evaluate(() => { window.__v = [...document.querySelectorAll('video')].find((v) => v.videoWidth); return window.__kamera.stroeme; });
    const a = await foto(s);
    pruefe('Foto hat den Ausschnitt der Vorschau', nah(a.w / a.h, bild.width / bild.height), `${a.w}×${a.h}, Vorschau ${bild.width}×${bild.height}`);
    pruefe('Foto zeigt dasselbe Muster, ungespiegelt', rot(a.lo) && blau(a.ru), JSON.stringify(a));
    pruefe('Gespeichert als JPEG', a.typ === 'image/jpeg', a.typ);
    pruefe('Während der Aufnahme lief ein Strom durch', (await s.evaluate(() => window.__kamera.stroeme)) === vor);
    return ctx;
  },
  /** 9.6: jede Einstellung wirkt auf die Aufnahme. */
  async einstellungen(g) {
    const [ctx, s] = await start(g); await kamera(s);
    for (const [v, r] of [['4:3', 3 / 4], ['16:9', 9 / 16], ['1:1', 1]]) {
      await stelle(s, 'verhaeltnis', v); await zu(s); await s.waitForTimeout(200);
      const b = await kasten(s, 'kamera-bild'); const soll = b.width > b.height && r !== 1 ? 1 / r : r;
      pruefe(`Vorschau ${v}`, nah(b.width / b.height, soll), JSON.stringify(b));
      const a = await foto(s); pruefe(`Foto ${v}`, nah(a.w / a.h, soll), `${a.w}×${a.h}`);
      await id(s, 'medium-verwerfen').click(); await bereit(s);
      pruefe(`Verwerfen: Kamera wieder da, ${v} gemerkt`, await sichtbar(s.getByText(v, { exact: true }).last()));
    }
    await stelle(s, 'verhaeltnis', 'voll'); await stelle(s, 'blitz', 'on');
    await zu(s); const davor = await s.evaluate(() => window.__kamera.gestellt.length); await foto(s); await s.waitForTimeout(300);
    const licht = await s.evaluate((n) => window.__kamera.gestellt.slice(n).map((x) => x.torch), davor);
    pruefe('Blitz an: Licht geht an und wieder aus', licht.includes(true) && licht.at(-1) === false, JSON.stringify(licht));
    await id(s, 'medium-verwerfen').click(); await bereit(s); await stelle(s, 'blitz', 'off');
    await stelle(s, 'timer', '3'); await zu(s); await id(s, 'kamera-ausloeser').click();
    pruefe('Timer zählt sichtbar', await id(s, 'kamera-zaehler').waitFor({ timeout: 2000 }).then(() => true, () => false));
    await id(s, 'kamera-ausloeser').click(); await s.waitForTimeout(3600);
    pruefe('Zweiter Druck bricht den Timer ab', !(await sichtbar(id(s, 'medium-ebene'))) && !(await sichtbar(id(s, 'kamera-zaehler'))));
    const t0 = Date.now(); await foto(s); pruefe('Timer löst nach 3 s aus', Date.now() - t0 >= 2900, `${Date.now() - t0} ms`);
    await id(s, 'medium-verwerfen').click(); await bereit(s); await stelle(s, 'timer', '0');
    await stelle(s, 'stil', 'sw'); await zu(s);
    pruefe('Gewählter Stil steht bei geschlossenem Feld da', await sichtbar(s.getByText(/S.?W|Schwarz/i).last()));
    await s.screenshot({ path: `${process.env.BILDER}/stand-${g}.png` });
    await id(s, 'kamera-einstellungen').click(); await s.waitForTimeout(200); await s.screenshot({ path: `${process.env.BILDER}/feld-${g}.png` });
    return ctx;
  },
  /** 9.3: beschriftete Stufen wirken so, wie sie heißen. */
  async zoom(g) {
    const [ctx, s] = await start(g); await kamera(s);
    const stufen = await s.locator('[data-testid^="kamera-zoom-stufe-"]').filter({ visible: true }).allInnerTexts();
    pruefe('Bereich 0,5–4: Stufen 0,5 1 2, keine 5 und 10', stufen.join(' ') === '0,5 1 2', stufen.join(' '));
    const wert = () => s.evaluate(() => window.__kamera.gestellt.at(-1)?.zoom);
    for (const t of ['2', '0,5', '1']) {
      const b = await kasten(s, 'kamera-zoom-stufe-' + t), l = await kasten(s, 'kamera-zoom');
      await s.mouse.click(b.x + b.width / 2, l.y + l.height / 2); await s.waitForTimeout(400);
      const w = await wert(); pruefe(`Stufe ${t} stellt die Kamera auf ${t}`, Math.abs(w - Number(t.replace(',', '.'))) < 0.06, String(w));
    }
    if (g === 'handy') {
      const cdp = await ctx.newCDPSession(s); const p = (d) => [{ x: 195 - d, y: 350, id: 0 }, { x: 195 + d, y: 350, id: 1 }];
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p(40) });
      for (const d of [50, 60, 70, 80]) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: p(d) }); await s.waitForTimeout(40); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await s.waitForTimeout(400);
      const w = await wert(); pruefe('Zwei Finger auseinander zoomen hinein', w > 1.3 && w <= 4, String(w));
    }
    await ctx.close(); const [c2, s2] = await start(g, { zoom: false }); await kamera(s2); await s2.waitForTimeout(6500);
    pruefe('Ohne Zoom der Kamera kein Lineal', !(await sichtbar(id(s2, 'kamera-zoom'))));
    await id(s2, 'kamera-einstellungen').click(); pruefe('Ohne Licht kein Blitz im Feld', !(await sichtbar(id(s2, 'kamera-blitz-on'))) && await sichtbar(id(s2, 'kamera-timer-3')));
    return c2;
  },
  /** 9.9, 9.10: ansehen, Weiter, Zielfrage, Rückwege; eigene Story. */
  async ziele(g) {
    const [ctx, s] = await start(g); await kamera(s);
    await stelle(s, 'stil', 'sw'); await foto(s); await s.waitForTimeout(300);
    pruefe('Vollbild: keine Leisten', !(await sichtbar(id(s, 'bereich-messenger'))) && !(await sichtbar(id(s, 'ansicht-camera'))));
    pruefe('Noch keine Zielfrage', !(await sichtbar(id(s, 'ziel-ebene'))));
    await s.screenshot({ path: `${process.env.BILDER}/medium-${g}.png` });
    await id(s, 'medium-weiter').click(); await id(s, 'ziel-ebene').waitFor();
    const e = await kasten(s, 'ziel-ebene'), f = s.viewportSize();
    pruefe('„Was möchtest du damit machen?“ füllt den Bildschirm', await sichtbar(s.getByText('Was möchtest du damit machen?').last()) && e.height >= f.height - 2, JSON.stringify(e));
    await s.screenshot({ path: `${process.env.BILDER}/ziel-${g}.png` });
    await id(s, 'ziel-zurueck').click(); pruefe('Zurück führt zur Aufnahme', await sichtbar(id(s, 'medium-ebene')));
    await id(s, 'medium-weiter').click(); await id(s, 'ziel-insight').click(); await s.waitForTimeout(600);
    await s.keyboard.press('Escape'); await s.waitForTimeout(600);
    pruefe('Insight abgebrochen: Aufnahme noch da', await sichtbar(id(s, 'ziel-ebene')) || await sichtbar(id(s, 'medium-ebene')));
    if (await sichtbar(id(s, 'medium-ebene'))) await id(s, 'medium-weiter').click();
    await id(s, 'ziel-chat').click(); await s.waitForTimeout(1500);
    await s.screenshot({ path: `${process.env.BILDER}/chatwahl-${g}.png` });
    await s.keyboard.press('Escape'); await s.waitForTimeout(600);
    pruefe('Chatauswahl abgebrochen: Aufnahme noch da', await sichtbar(id(s, 'ziel-ebene')) || await sichtbar(id(s, 'medium-ebene')));
    if (await sichtbar(id(s, 'medium-ebene'))) await id(s, 'medium-weiter').click();
    await id(s, 'ziel-story').click(); await id(s, 'story-zurueck').waitFor();
    await id(s, 'story-zurueck').click(); await s.waitForTimeout(500);
    pruefe('Story abgebrochen: Aufnahme noch da', await sichtbar(id(s, 'medium-ebene')) || await sichtbar(id(s, 'ziel-ebene')));
    if (await sichtbar(id(s, 'medium-ebene'))) await id(s, 'medium-weiter').click();
    const vor = Number((await sql(`select count(*)::int n from public.stories where user_id='${ICH}'`))[0].n);
    await id(s, 'ziel-story').click(); await id(s, 'story-zurueck').waitFor();
    await s.screenshot({ path: `${process.env.BILDER}/story-${g}.png` });
    const imEditor = await warteAuf(() => s.evaluate(() => [...document.querySelectorAll('img')].some((i) => i.src.startsWith('blob:') && i.naturalWidth && i.getBoundingClientRect().height > 300)), 4000);
    pruefe('Aufnahme steht in der Story-Bearbeitung', !!imEditor); await s.screenshot({ path: `${process.env.BILDER}/story-${g}.png` });
    await id(s, 'story-ziel-messenger').or(A.idBeginn(s, 'story-ziel-')).first().click();
    const da = await warteAuf(async () => (await sql(`select count(*)::int n from public.stories where user_id='${ICH}'`))[0].n > vor);
    pruefe('Story ist angelegt', !!da);
    await s.waitForTimeout(1200); await A.bereich(s, 'messenger', 'camera');
    pruefe('Nach dem Posten ist die Aufnahme weg, Kamera bereit', await bereit(s).then(() => true, () => false) && !(await sichtbar(id(s, 'medium-ebene'))));
    await sql(`delete from public.stories where user_id='${ICH}' and created_at > now() - interval '10 minutes'; select 1 as ok`);
    return ctx;
  },
  /** 9.8 (Website), 9.9: Video aufnehmen, ansehen, verwerfen. */
  async video(g) {
    const [ctx, s] = await start(g); await kamera(s);
    await id(s, 'kamera-modus').click(); await id(s, 'kamera-modus-video').click(); await stelle(s, 'blitz', 'on'); await stelle(s, 'stil', 'sw'); await zu(s); await s.waitForTimeout(500);
    const b = await kasten(s, 'kamera-bild'); pruefe('Videovorschau hat das Verhältnis der Aufnahme', nah(b.width / b.height, 1280 / 720), JSON.stringify(b));
    const n = await s.evaluate(() => window.__kamera.gestellt.length);
    await id(s, 'kamera-ausloeser').click(); await id(s, 'kamera-laeuft').waitFor(); await s.waitForTimeout(2500);
    pruefe('Licht brennt während der Aufnahme', await s.evaluate((k) => window.__kamera.gestellt.slice(k).at(-1)?.torch, n) === true);
    await s.screenshot({ path: `${process.env.BILDER}/laeuft-${g}.png` });
    await id(s, 'kamera-ausloeser').click(); await id(s, 'medium-ebene').waitFor();
    const v = await warteAuf(() => s.evaluate(() => { const x = [...document.querySelectorAll('[data-testid="medium-bild"] video')].pop(); return x && x.videoWidth && x.currentTime > 0.2 ? { w: x.videoWidth, h: x.videoHeight } : null; }));
    pruefe('Video läuft im Vollbild, volle Größe', v && v.w === 1280 && v.h === 720, JSON.stringify(v));
    await id(s, 'medium-weiter').click(); await id(s, 'ziel-ebene').waitFor();
    pruefe('Video: Chat wird nicht angeboten, Story und Insight schon', !(await sichtbar(id(s, 'ziel-chat'))) && await sichtbar(id(s, 'ziel-story')) && await sichtbar(id(s, 'ziel-insight')));
    // OF Allein 25: Der Sendedialog zeigte ein Video als leeres Bild.
    await id(s, 'ziel-insight').click(); const dialog = id(s, 'insight-vorschau-video'); await dialog.waitFor(); await s.waitForTimeout(1200); const foto = (await dialog.screenshot()).toString('base64');
    const farbe = await s.evaluate(async (b) => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); let weit = 0, hell = 0, dunkel = 255; const d = x.getImageData(0, 0, c.width, c.height).data; for (let n = 0; n < d.length; n += 4) if (n % (c.width * 4) > 80 && n % (c.width * 4) < c.width * 4 - 80 && n > c.width * 80 && n < d.length - c.width * 80) { weit = Math.max(weit, Math.max(d[n], d[n + 1], d[n + 2]) - Math.min(d[n], d[n + 1], d[n + 2])); hell = Math.max(hell, d[n]); dunkel = Math.min(dunkel, d[n]); } return { weit, hell, dunkel }; }, foto);
    pruefe('Insight-Dialog: S/W-Video ist zu sehen und ohne Farbe', farbe.hell - farbe.dunkel > 25 && farbe.weit <= 6, JSON.stringify(farbe));
    const spieler = () => s.evaluate(() => ['medium-bild', 'insight-vorschau-video'].map((n) => { const v = [...document.querySelectorAll(`[data-testid="${n}"] video`)].pop(); return v ? v.paused : null; })); const lage = await spieler(); pruefe('Nur die Dialogvorschau läuft', lage[0] === true && lage[1] === false, JSON.stringify(lage)); await s.screenshot({ path: `${process.env.BILDER}/insight-dialog-${g}.png` });
    await s.keyboard.press('Escape'); await s.waitForTimeout(600); pruefe('Dialog zu: Das Video dahinter läuft weiter', (await spieler())[0] === false, JSON.stringify(await spieler()));
    await s.keyboard.press('Escape'); await s.waitForTimeout(300); pruefe('Escape: zurück zum Video', await sichtbar(id(s, 'medium-ebene')));
    await s.keyboard.press('Escape'); pruefe('Escape: zurück zur Kamera', await bereit(s).then(() => true, () => false));
    return ctx;
  },
  /** 9.10: festes Ziel Chat, keine Frage; Filter im Bild. 9.7: Galerie ohne Quadrat. */
  async chat(g) {
    const [ctx, s] = await start(g); await A.chatOeffnen(s, 'Prüflauf Partner').catch(async () => { await A.idBeginn(s, 'chat-').first().click(); await id(s, 'chat-eingabe').waitFor(); });
    await id(s, 'chat-kamera').click(); await bereit(s);
    await id(s, 'kamera-modus').click(); await s.waitForTimeout(200); pruefe('Im Chat nur Foto', !(await sichtbar(id(s, 'kamera-modus-video'))));
    await stelle(s, 'stil', 'sw'); await foto(s);
    await id(s, 'medium-verwerfen').click(); await bereit(s);
    const datei = await s.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 500; const x = c.getContext('2d'); x.fillStyle = '#d02020'; x.fillRect(0, 0, 1200, 500); return c.toDataURL('image/jpeg').split(',')[1]; });
    const [auswahl] = await Promise.all([s.waitForEvent('filechooser'), id(s, 'kamera-galerie').click()]);
    await auswahl.setFiles({ name: 'breit.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(datei, 'base64') });
    const a = await aufnahme(s); pruefe('Galeriefoto bleibt 1200×500', nah(a.w / a.h, 2.4), `${a.w}×${a.h}`);
    const png = (await s.screenshot()).toString('base64'), mitte = await kasten(s, 'medium-bild');
    const gezeigt = await s.evaluate(async ([p, m]) => { const i = new Image(); i.src = 'data:image/png;base64,' + p; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(Math.round((m.x + m.width / 2) * i.width / innerWidth), Math.round((m.y + m.height / 2) * i.height / innerHeight), 1, 1).data].slice(0, 3); }, [png, mitte]);
    await id(s, 'medium-weiter').click();
    pruefe('Festes Ziel: keine Zielfrage', !(await sichtbar(id(s, 'ziel-ebene'))));
    pruefe('Gesendet: Kamera zu, Chat da', !!(await warteAuf(async () => !(await sichtbar(id(s, 'medium-ebene'))) && await sichtbar(id(s, 'chat-eingabe')))));
    const grau = await warteAuf(() => s.evaluate(() => { for (const i of [...document.querySelectorAll('img')].reverse()) if (i.naturalWidth && Math.abs(i.naturalWidth / i.naturalHeight - 2.4) < 0.1) { const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); try { x.drawImage(i, 0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); } catch { return null; } } return null; }));
    pruefe('S/W: Das rote Bild ist in Vorschau und gesendeter Datei grau', !!grau && [grau, gezeigt].every((f) => Math.max(...f) - Math.min(...f) <= 3), JSON.stringify([grau, gezeigt]));
    pruefe('Gesendetes Bild trägt den Filter wie gezeigt', grau && gezeigt[1] > 60 && grau.every((w, i) => Math.abs(w - gezeigt[i]) < 12), JSON.stringify([grau, gezeigt]));
    await s.screenshot({ path: `${process.env.BILDER}/chat-${g}.png` });
    return ctx;
  },
  /** 9.10: Beitrag. Abbruch im Karussell und Formular führt zur Aufnahme zurück. */
  async beitrag(g) {
    const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-post').click(); await bereit(s);
    await foto(s); await id(s, 'medium-weiter').click();
    const abbruch = s.getByText('Abbrechen', { exact: true }).filter({ visible: true }).last(); await abbruch.waitFor(); await abbruch.click();
    pruefe('Karussell abgebrochen: Aufnahme noch da', await id(s, 'medium-ebene').waitFor().then(() => true, () => false));
    await id(s, 'medium-weiter').click(); await s.getByText('Weiter zur Beschreibung').filter({ visible: true }).last().click(); await id(s, 'formular-beschreibung').waitFor();
    await s.waitForTimeout(500); await s.keyboard.press('Escape'); await s.waitForTimeout(800); await s.screenshot({ path: `${process.env.BILDER}/formularzu-${g}.png` });
    // OF Allein 16: zuerst zur Medienliste, damit Auswahl und Bearbeitung bleiben.
    pruefe('Formular geschlossen: Medienliste und Aufnahme noch da', await (async () => { await id(s, 'medium-bearbeiten-1').waitFor(); await s.getByText('Abbrechen', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'medium-ebene').waitFor(); })().then(() => true, () => false));
    return ctx;
  },
  /** Nichts geht verloren, nichts läuft doppelt (Gegenprüfung Runde 1). */
  async halt(g) {
    const [ctx, s] = await start(g); await kamera(s);
    // Zwei Drücke im selben Augenblick: eine Aufnahme.
    await s.evaluate(() => { window.__bilder = 0; const alt = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function (...a) { window.__bilder++; return alt.apply(this, a); }; });
    const k = await kasten(s, 'kamera-ausloeser'); await s.mouse.dblclick(k.x + 35, k.y + 35, { delay: 5 }); await aufnahme(s);
    pruefe('Doppeldruck nimmt einmal auf', (await s.evaluate(() => window.__bilder)) <= 1, String(await s.evaluate(() => window.__bilder)));
    // Browser-Zurück: Frage → Aufnahme → Sucher.
    await id(s, 'medium-weiter').click(); await id(s, 'ziel-ebene').waitFor(); await s.goBack().catch(() => {}); await s.waitForTimeout(900);
    pruefe('Browser-Zurück: von der Frage zur Aufnahme', await sichtbar(id(s, 'medium-ebene')) && !(await sichtbar(id(s, 'ziel-ebene'))));
    // Posten scheitert: Bearbeitung und Aufnahme kommen zurück.
    await ctx.route('**/rest/v1/stories*', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }) : r.fallback()));
    await id(s, 'medium-weiter').click(); await id(s, 'ziel-story').click(); await id(s, 'story-zurueck').waitFor();
    await s.getByText('Aa', { exact: true }).filter({ visible: true }).last().click(); await s.getByPlaceholder('Text eingeben').fill('bleibt stehen'); await s.getByText('Fertig', { exact: true }).filter({ visible: true }).last().click(); await s.waitForTimeout(300);
    await A.idBeginn(s, 'story-ziel-').first().click(); await s.waitForTimeout(500);
    pruefe('Posten gescheitert: Bearbeitung wieder da, mit Text', await id(s, 'story-zurueck').waitFor().then(() => true, () => false) && await sichtbar(s.getByText('bleibt stehen').last()));
    await id(s, 'story-zurueck').click(); await s.waitForTimeout(600); pruefe('… und die Aufnahme auch', await sichtbar(id(s, 'medium-ebene')) || await sichtbar(id(s, 'ziel-ebene')));
    await ctx.unroute('**/rest/v1/stories*');
    if (await sichtbar(id(s, 'ziel-ebene'))) await id(s, 'ziel-zurueck').click();
    await s.goBack().catch(() => {}); pruefe('Browser-Zurück: von der Aufnahme zum Sucher', await bereit(s).then(() => true, () => false) && !(await sichtbar(id(s, 'medium-ebene'))));
    // Posten scheitert, während schon eine neue Aufnahme offen ist: beide bleiben erhalten.
    await ctx.route('**/rest/v1/stories*', async (r) => { if (r.request().method() !== 'POST') return r.fallback(); await new Promise((x) => setTimeout(x, 6000)); return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }); });
    await foto(s); await id(s, 'medium-weiter').click(); await id(s, 'ziel-story').click(); await id(s, 'story-zurueck').waitFor(); await A.idBeginn(s, 'story-ziel-').first().click(); await s.waitForTimeout(500);
    await A.bereich(s, 'messenger', 'camera'); await bereit(s); await foto(s); await s.waitForTimeout(7000);
    pruefe('Alte Story gescheitert: neue Aufnahme bleibt offen', await sichtbar(id(s, 'medium-ebene')) && !(await sichtbar(id(s, 'story-zurueck'))));
    await id(s, 'medium-verwerfen').click(); pruefe('… danach kommt die alte Story zurück', await id(s, 'story-zurueck').waitFor().then(() => true, () => false));
    await ctx.unroute('**/rest/v1/stories*'); await id(s, 'story-zurueck').click(); await s.waitForTimeout(400); if (await sichtbar(id(s, 'ziel-ebene'))) await id(s, 'ziel-zurueck').click(); await id(s, 'medium-verwerfen').click(); await bereit(s);
    // Zwei gescheiterte Storys hintereinander: beide kommen zurück.
    await ctx.route('**/rest/v1/stories*', async (r) => { if (r.request().method() !== 'POST') return r.fallback(); await new Promise((x) => setTimeout(x, 9000)); return r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }); });
    for (let i = 0; i < 2; i++) { if (i) { await A.bereich(s, 'messenger', 'camera'); await bereit(s); } await foto(s); await id(s, 'medium-weiter').click(); await id(s, 'ziel-story').click(); await id(s, 'story-zurueck').waitFor(); await A.idBeginn(s, 'story-ziel-').first().click(); await s.waitForTimeout(400); }
    let zurueck = 0; for (let i = 0; i < 2; i++) { if (!(await id(s, 'story-zurueck').waitFor({ timeout: 14000 }).then(() => true, () => false))) break; zurueck++; await id(s, 'story-zurueck').click(); await s.waitForTimeout(400); if (await sichtbar(id(s, 'ziel-ebene'))) await id(s, 'ziel-zurueck').click(); await id(s, 'medium-verwerfen').click(); await s.waitForTimeout(300); }
    pruefe('Zwei gescheiterte Storys kommen beide zurück', zurueck === 2, String(zurueck)); await ctx.unroute('**/rest/v1/stories*'); await A.bereich(s, 'messenger', 'camera'); await bereit(s);
    // Teilerfolg im Chatversand: erneutes Senden trifft nur, wer noch nichts hat.
    let sendungen = 0; await ctx.route(/\/rest\/v1\/(messages|rpc\/nachricht_mit_kuverts)/, (r) => (r.request().method() === 'POST' && ++sendungen === 2 ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }) : r.fallback()));
    await foto(s); await id(s, 'medium-weiter').click(); await id(s, 'ziel-chat').click(); await A.idBeginn(s, 'teilen-person-').first().waitFor();
    const an = async (wer) => { for (const i of wer) await A.idBeginn(s, 'teilen-person-').nth(i).click(); await id(s, 'teilen-senden').click(); };
    await an([0, 1]); await warteAuf(() => sendungen >= 2); await s.waitForTimeout(1500); const nachErstem = sendungen;
    await s.goBack().catch(() => {}); await s.waitForTimeout(900); pruefe('Teilerfolg, Blatt zu: Aufnahme noch da', await sichtbar(id(s, 'ziel-ebene')) || await sichtbar(id(s, 'medium-ebene')));
    if (!(await sichtbar(id(s, 'ziel-ebene')))) await id(s, 'medium-weiter').click(); await id(s, 'ziel-chat').click(); await A.idBeginn(s, 'teilen-person-').first().waitFor(); await an([1]);
    await warteAuf(() => sendungen > nachErstem); await s.waitForTimeout(1500); pruefe('Zweiter Versuch sendet nur an den fehlenden Chat', nachErstem === 2 && sendungen === 3, `${nachErstem} → ${sendungen}`);
    await ctx.unroute('**/rest/v1/messages*'); await A.bereich(s, 'messenger', 'camera'); await bereit(s);
    // Stopp, während der Browser noch nach dem Mikrofon fragt.
    await s.evaluate(() => { const alt = navigator.mediaDevices.getUserMedia; navigator.mediaDevices.getUserMedia = async (w) => { if (w?.audio && !w?.video) { await new Promise((r) => setTimeout(r, 1500)); throw new Error('kein Mikro'); } return alt(w); }; window.__starts = 0; const st = MediaRecorder.prototype.start; MediaRecorder.prototype.start = function (...a) { window.__starts++; return st.apply(this, a); }; });
    await id(s, 'kamera-modus').click(); await id(s, 'kamera-modus-video').click(); await s.waitForTimeout(400);
    await id(s, 'kamera-ausloeser').click(); await id(s, 'kamera-laeuft').waitFor(); await id(s, 'kamera-ausloeser').click(); await s.waitForTimeout(300);
    pruefe('Stopp gibt die Kamera sofort frei', !(await sichtbar(id(s, 'kamera-laeuft')))); await s.waitForTimeout(2200);
    pruefe('Stopp während der Mikrofonfrage: keine Aufnahme startet', (await s.evaluate(() => window.__starts)) === 0 && !(await sichtbar(id(s, 'kamera-laeuft'))));
    await s.evaluate(() => { window.__startEcht = MediaRecorder.prototype.start; MediaRecorder.prototype.start = () => { throw new Error('Startfehler'); }; }); await id(s, 'kamera-ausloeser').click(); await s.waitForTimeout(2200);
    pruefe('Startfehler: Kamera ist wieder frei', !(await sichtbar(id(s, 'kamera-laeuft'))) && await sichtbar(id(s, 'kamera-ausloeser'))); await s.evaluate(() => { MediaRecorder.prototype.start = window.__startEcht; });
    await id(s, 'kamera-ausloeser').click(); await s.waitForTimeout(3500); await id(s, 'kamera-ausloeser').click();
    pruefe('Danach geht eine Aufnahme', await id(s, 'medium-ebene').waitFor().then(() => true, () => false));
    // Browser-Zurück im Beitragsformular, auch wenn Videos die erste Ansicht des Verlaufs ist.
    await s.goto(A.BASIS + '/?bereich=videos&ansicht=profile'); await id(s, 'profil-erstellen').waitFor(); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-post').click(); await bereit(s); await foto(s); await id(s, 'medium-weiter').click();
    await s.getByText('Weiter zur Beschreibung').filter({ visible: true }).last().click(); await id(s, 'formular-beschreibung').waitFor(); await s.waitForTimeout(500); await s.goBack().catch(() => {});
    // OF Allein 16: zuerst zur Medienliste, damit Auswahl und Bearbeitung bleiben.
    pruefe('Browser-Zurück im Formular: Medienliste und Aufnahme noch da', await (async () => { await id(s, 'medium-bearbeiten-1').waitFor(); await s.getByText('Abbrechen', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'medium-ebene').waitFor(); })().then(() => true, () => false));
    pruefe('Weiter im Formular, veröffentlichen schließt alles', await (async () => { await id(s, 'medium-weiter').click(); await s.getByText('Weiter zur Beschreibung').filter({ visible: true }).last().click(); await id(s, 'formular-beschreibung').fill('Kasten 9 Prüfung'); await s.getByText('Nein', { exact: true }).filter({ visible: true }).last().click(); await id(s, 'formular-absenden').click(); return !!(await warteAuf(async () => !(await sichtbar(id(s, 'formular-absenden'))) && !(await sichtbar(id(s, 'medium-ebene'))) && await sichtbar(id(s, 'bereich-videos')))); })());
    await sql(`delete from public.posts where user_id='${ICH}' and description='Kasten 9 Prüfung'; select 1 as ok`);
    await A.bereich(s, 'videos', 'profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-post').click(); await bereit(s); await foto(s);
    // Und in der Kamera des Chats.
    await s.goBack().catch(() => {}); await bereit(s); await s.goBack().catch(() => {}); await s.waitForTimeout(700); await A.bereich(s, 'messenger', 'chats'); await A.idBeginn(s, 'chat-').first().click(); await id(s, 'chat-kamera').click(); await bereit(s); await foto(s);
    await s.goBack().catch(() => {}); await s.waitForTimeout(800); pruefe('Browser-Zurück im Chat: Sucher statt verlassener Chat', await sichtbar(id(s, 'kamera-ausloeser')) && !(await sichtbar(id(s, 'medium-ebene'))));
    await s.goBack().catch(() => {}); await s.waitForTimeout(800); pruefe('Noch einmal: Kamera zu, Chat offen', !(await sichtbar(id(s, 'kamera-ausloeser'))) && await sichtbar(id(s, 'chat-eingabe')));
    return ctx;
  },
  /** 9.10 Ortsfoto: KI-Frage zurück → Aufnahme; gescheitert → Aufnahme; gespeichert → weg. */
  async ort(g) {
    const [ctx, s] = await start(g); await A.bereich(s, 'videos', 'home');
    const ort = s.getByText('Hamburg', { exact: true }).filter({ visible: true }).first(); for (let i = 0; i < 15 && !(await sichtbar(ort)); i++) { await s.mouse.move(195, 500); await s.mouse.wheel(0, 500); await s.waitForTimeout(300); }
    await ort.click(); await s.getByText('Alle Fotos ansehen').filter({ visible: true }).last().click(); await s.getByLabel('Foto hinzufügen').filter({ visible: true }).last().click(); await bereit(s); await foto(s);
    const frage = async () => { await id(s, 'medium-weiter').click(); await id(s, 'aktion-nein').waitFor(); await s.waitForTimeout(400); };
    await frage(); await s.goBack().catch(() => {}); pruefe('Browser-Zurück bei der KI-Frage: Aufnahme da', await id(s, 'medium-ebene').waitFor({ timeout: 5000 }).then(() => true, () => false));
    await ctx.route('**/rest/v1/posts*', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Prüffehler"}' }) : r.fallback()));
    await frage(); await id(s, 'aktion-nein').click(); pruefe('Hochladen gescheitert: Aufnahme da', await id(s, 'medium-ebene').waitFor().then(() => true, () => false)); await ctx.unroute('**/rest/v1/posts*');
    let los; const halt = new Promise((x) => { los = x; }); await ctx.route('**/rest/v1/posts*', async (r) => { if (r.request().method() === 'POST') await halt; return r.fallback(); });
    await frage(); await id(s, 'aktion-nein').click(); await s.waitForTimeout(700); await s.goBack().catch(() => {}); await s.waitForTimeout(700);
    pruefe('Zurück während des Hochladens bleibt am Ort', await sichtbar(s.getByLabel('Foto hinzufügen').last())); los(); const da = await warteAuf(async () => (await sql(`select id from public.posts where user_id='${ICH}' and description='Aufnahme an diesem Ort' and created_at > now() - interval '3 minutes'`)).length);
    pruefe('Ortsfoto gespeichert', !!da); await s.waitForTimeout(800); await s.getByLabel('Foto hinzufügen').filter({ visible: true }).last().click(); pruefe('Danach ist die Kamera leer', await bereit(s).then(() => true, () => false) && !(await sichtbar(id(s, 'medium-ebene'))));
    await sql(`delete from public.posts where user_id='${ICH}' and description='Aufnahme an diesem Ort' and created_at > now() - interval '5 minutes'; select 1 as ok`);
    return ctx;
  },
  /** 9.1, 9.2 quer gehaltenes Telefon. */
  async quer(g) {
    if (g !== 'handy') return A.fenster(g);
    const [ctx, s] = await start(g, { viewport: { width: 844, height: 390 } }); await kamera(s);
    const teile = ['kamera-einstellungen', 'kamera-modus', 'kamera-galerie', 'kamera-ausloeser', 'kamera-drehen', 'kamera-zoom']; const lage = {}; for (const t of teile) lage[t] = await kasten(s, t);
    pruefe('Quer: alles sichtbar und im Bild', teile.every((t) => lage[t] && lage[t].y >= 0 && lage[t].y + lage[t].height <= 390), JSON.stringify(lage));
    pruefe('Quer: nichts überdeckt sich', !teile.some((a, i) => teile.slice(i + 1).some((b) => schneiden(lage[a], lage[b]))), JSON.stringify(lage));
    await s.screenshot({ path: `${process.env.BILDER}/quer.png` });
    const b = await kasten(s, 'kamera-bild'), a = await foto(s); pruefe('Quer: Foto quer wie die Vorschau', a.w > a.h && nah(a.w / a.h, b.width / b.height), `${a.w}×${a.h}`);
    return ctx;
  },
};
process.env.BILDER ||= require('node:path').join(A.WURZEL, 'pruefstand/m23-9'); require('node:fs').mkdirSync(process.env.BILDER, { recursive: true });
A.laufen(gruppen);
