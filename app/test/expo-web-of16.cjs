#!/usr/bin/env node
/**
 * OF Allein 16: Foto- und Videoeditor vor dem Veröffentlichen, auf der Expo-Website mit zwei Konten.
 *
 *   npm run test:expo-web-of16
 *
 * Gemessen wird an der Datei, die das zweite Konto geladen hat: Ausschnitt, Farben je
 * Ecke, EXIF und Ort, Länge, Tonspur. Die Prüfmedien erzeugt _of16_medien.cjs.
 */
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const A = require('./expo-web-adapter.cjs');
const { erzeugen, lesen, ecken } = require('./_of16_medien.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;
const ICH = KONTO.pruef.id, BILDER = process.env.BILDER || path.join(A.WURZEL, 'pruefstand/of16/web');
const TMP = path.join(require('node:os').tmpdir(), 'am-of16-' + (process.env.AM_PLATZ || 1)), M = erzeugen(TMP);
fs.mkdirSync(BILDER, { recursive: true });
const sichtbar = (l) => l.isVisible().catch(() => false);
const nah = (a, b, t = 0.02) => Math.abs(a / b - 1) < t;
const summe = (b) => createHash('sha256').update(b).digest('hex');
const bild = (s, n, g) => s.screenshot({ path: path.join(BILDER, `${n}-${g}.png`) });

/** Leere Kamera: ein grünes Bild. Alle Medien kommen über den Galerieknopf. */
const kameraErsatz = () => {
  if (!navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia = async (w) => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d');
    const uhr = setInterval(() => { x.fillStyle = '#208040'; x.fillRect(0, 0, 640, 480); }, 60);
    const strom = c.captureStream(15), t = strom.getVideoTracks()[0], stop = t.stop.bind(t); t.stop = () => { clearInterval(uhr); stop(); };
    if (w?.audio) strom.addTrack(new AudioContext().createMediaStreamDestination().stream.getAudioTracks()[0]);
    return strom;
  };
};
async function start(g, konto) {
  const ctx = await A.fenster(g, { permissions: ['camera', 'microphone'] });
  const push = ctx.protokoll.fehler.push.bind(ctx.protokoll.fehler);
  ctx.protokoll.fehler.push = (m) => (/play\(\) request was interrupted|play\(\) failed/.test(m) ? 0 : push(m));
  await ctx.addInitScript(kameraErsatz);
  // Was wirklich hochgeladen wird, Byte für Byte.
  ctx.hoch = [];
  await ctx.route('**/api/hochladen/datei*', async (r) => { ctx.hoch.push({ typ: r.request().headers()['content-type'], summe: summe(r.request().postDataBuffer() ?? Buffer.alloc(0)) }); return r.fallback(); });
  const s = await ctx.newPage(); await A.anmelden(s, konto); return [ctx, s];
}
const erstellen = async (s, punkt) => {
  await s.goto(BASIS + '/?bereich=videos&ansicht=profile'); await id(s, 'profil-erstellen').click(); await id(s, 'erstellen-punkt-' + punkt).click(); await id(s, 'kamera-galerie').waitFor();
};
const waehlen = async (s, knopf, dateien) => { const [w] = await Promise.all([s.waitForEvent('filechooser'), knopf.click()]); await w.setFiles(dateien); };
const ausGalerie = (s, datei) => waehlen(s, id(s, 'kamera-galerie'), datei);
const mass = async (s, name) => { const b = await id(s, name).boundingBox(); return b.width / b.height; };
/** Erst wenn die Vorschau steht, lässt sich „Übernehmen“ drücken. */
const editor = async (s, oeffner) => { await id(s, oeffner).click(); await s.waitForFunction(() => { const k = [...document.querySelectorAll('[data-testid="editor-fertig"]')].pop(); return k && k.getAttribute('aria-disabled') !== 'true' && !k.disabled; }); await s.waitForTimeout(250); };
const uebernehmen = async (s) => { await id(s, 'editor-fertig').click(); await id(s, 'medien-editor').waitFor({ state: 'hidden' }); await s.waitForTimeout(250); };
const formular = async (s, wort, ki = 'Nein') => { await id(s, 'formular-beschreibung').fill(wort); await text(s, ki).click(); };
async function beitrag(s, wort) {
  await id(s, 'formular-absenden').click();
  const b = await warteAuf(async () => (await sql(`select id, kind, media_url, medien, duration, ki_generiert, kapitel from public.posts where user_id='${ICH}' and description='${wort}'`))[0], 30000);
  if (!b) throw new Error('nicht veröffentlicht: ' + (await id(s, 'formular-fehler').innerText().catch(() => '')));
  await id(s, 'formular-absenden').waitFor({ state: 'hidden' }); return b;
}
/** Dieselbe Datei, wie das zweite Konto sie lädt, wenn es den Beitrag öffnet. */
async function alsPartner(g, b, anzahl = 1) {
  const [ctx, s] = await start(g, KONTO.partner); const namen = (b.medien?.length ? b.medien.map((m) => m.url) : [b.media_url]).map((u) => u.split('/').pop()), da = {};
  s.on('response', async (r) => { const n = namen.find((x) => r.url().includes(x)); if (n && r.ok() && r.request().method() === 'GET' && !da[n]) da[n] = r.url(); });
  await s.goto(`${BASIS}/?beitrag=${b.id}`);
  const post = id(s, 'beitrag-' + b.id);
  // Geladen heißt nicht zu sehen: Das Medium muss die Mitte der Fläche wirklich ausfüllen.
  const zuSehen = (i) => warteAuf(() => post.evaluate((e, tag) => { const k = e.querySelector('[aria-label="Nächstes Medium"]').getBoundingClientRect(); return [...e.querySelectorAll(tag)].some((m) => { const r = m.getBoundingClientRect(); return r.height > 200 && r.x < innerWidth / 2 && r.right > innerWidth / 2 && r.y < k.y && r.bottom > k.y - 100; }); }, b.medien[i].typ === 'video' ? 'video' : 'img'), 6000);
  if (anzahl > 1) { await post.waitFor(); let n = (await zuSehen(0)) ? 1 : 0; for (let i = 1; i < anzahl; i++) { await post.getByLabel('Nächstes Medium').click(); await s.waitForTimeout(700); if (await zuSehen(i)) n++; } pruefe('Karussell: jedes Medium ist zu sehen', n === anzahl, `${n} von ${anzahl}`);
    // Vollbild öffnet beim gezeigten Medium; einmal zurückblättern, wieder vor, Video abspielen.
    await post.getByLabel('Medien im Vollbild öffnen').click(); await text(s, 'Vollbild schließen').waitFor(); await s.waitForTimeout(700);
    const gross = (tag) => warteAuf(() => s.evaluate((t) => [...document.querySelectorAll(t)].some((m) => { const r = m.getBoundingClientRect(), o = document.elementFromPoint(innerWidth / 2, r.y + r.height / 2); return r.height > 300 && r.x < innerWidth / 2 && r.right > innerWidth / 2 && !!o && [...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].some((d) => d.contains(m) && d.contains(o)); }), tag), 6000);
    const v3 = await gross('video'); await bild(s, 'partner-vollbild', g); await s.getByLabel('Vorheriges Medium').last().click(); await s.waitForTimeout(700); const v2 = await gross('img'); await s.getByLabel('Nächstes Medium').last().click(); await s.waitForTimeout(700);
    await s.getByLabel('Video abspielen').last().click(); const laeuft = await warteAuf(() => s.evaluate(() => [...document.querySelectorAll('video')].some((x) => !x.paused && x.currentTime > 0.3)), 6000);
    pruefe('Vollbild: Video, Bild davor, Video spielt', v3 && v2 && laeuft, JSON.stringify([v3, v2, laeuft])); await text(s, 'Vollbild schließen').click(); }
  await warteAuf(async () => namen.every((n) => da[n]), 15000); await s.waitForTimeout(600); await bild(s, `partner-${b.kind}`, g);
  const dateien = [];
  for (const n of namen) {
    if (!da[n]) { dateien.push(null); continue; }
    const f = path.join(TMP, `partner-${n}`); fs.writeFileSync(f, Buffer.from(await (await fetch(da[n])).arrayBuffer())); dateien.push(f);
  }
  await ctx.close(); return dateien;
}
const weg = (wort) => sql(`delete from public.posts where user_id='${ICH}' and description='${wort}'; select 1 as ok`);

const gruppen = {
  async foto(g) {
    const wort = `OF16 Foto ${g} ${Date.now()}`, [ctx, s] = await start(g); await erstellen(s, 'post');
    await ausGalerie(s, M.falsch); await s.waitForTimeout(900);
    pruefe('Ungültiges Foto: Meldung, Kamera bleibt', await sichtbar(s.getByText('Dieses Medium ließ sich nicht öffnen').last()) && !(await sichtbar(id(s, 'medium-ebene'))));
    await ausGalerie(s, M.gedreht); await id(s, 'medium-bearbeiten').waitFor();
    pruefe('EXIF-gedrehtes Foto steht aufrecht (3:4)', nah(await mass(s, 'medium-bild'), 3 / 4), String(await mass(s, 'medium-bild')));
    await editor(s, 'medium-bearbeiten');
    for (const [f, r] of [['1:1', 1], ['4:5', 0.8], ['9:16', 9 / 16], ['16:9', 16 / 9], ['original', 0.75]]) { await id(s, 'editor-format-' + f).click(); await s.waitForTimeout(120); pruefe(`Vorschau ${f}`, nah(await mass(s, 'editor-bild'), r), String(await mass(s, 'editor-bild'))); }
    await id(s, 'editor-drehen').click(); await id(s, 'editor-filter-sw').click(); await id(s, 'editor-abbrechen').click(); await s.waitForTimeout(300);
    pruefe('Abbrechen: Foto unverändert', nah(await mass(s, 'medium-bild'), 3 / 4));
    await editor(s, 'medium-bearbeiten');
    pruefe('Nach Abbruch beginnt der Editor neu', nah(await mass(s, 'editor-bild'), 3 / 4) && (await id(s, 'editor-filter-keiner').getAttribute('aria-selected')) !== 'false');
    await s.goBack().catch(() => {}); await s.waitForTimeout(500);
    pruefe('Browser-Zurück schließt nur den Editor', await sichtbar(id(s, 'medium-ebene')) && !(await sichtbar(id(s, 'medien-editor'))));
    // Drehen, quadratisch, hineinzoomen und nach links oben schieben.
    await editor(s, 'medium-bearbeiten'); await id(s, 'editor-drehen').click(); await id(s, 'editor-format-1:1').click();
    for (let i = 0; i < 4; i++) await id(s, 'editor-groesser').click();
    const b = await id(s, 'editor-bild').boundingBox(); await s.mouse.move(b.x + 20, b.y + 20); await s.mouse.down(); await s.mouse.move(b.x + b.width - 10, b.y + b.height - 10, { steps: 8 }); await s.mouse.up();
    await bild(s, 'editor-foto', g); await uebernehmen(s);
    pruefe('Vorschau zeigt das Ergebnis', nah(await mass(s, 'medium-bild'), 1));
    await editor(s, 'medium-bearbeiten'); pruefe('Bearbeitung gemerkt', (await id(s, 'editor-zoom').innerText()) === '2,4×' && nah(await mass(s, 'editor-bild'), 1), await id(s, 'editor-zoom').innerText());
    await id(s, 'editor-abbrechen').click();
    await id(s, 'medium-weiter').click(); await id(s, 'medium-bearbeiten-1').waitFor(); pruefe('Karussell kennt die Bearbeitung', await sichtbar(id(s, 'medium-bearbeitet-1')));
    await editor(s, 'medium-bearbeiten-1'); pruefe('Dort weiter änderbar', (await id(s, 'editor-zoom').innerText()) === '2,4×');
    await id(s, 'editor-original').click(); await id(s, 'editor-drehen').click(); await id(s, 'editor-format-1:1').click(); await uebernehmen(s);
    await text(s, 'Weiter zur Beschreibung').click(); await formular(s, wort, 'Ja, als KI-generiert kennzeichnen');
    await s.goBack().catch(() => {}); await s.waitForTimeout(500); pruefe('Zurück aus dem Formular: Medien noch da, bearbeitet', await sichtbar(id(s, 'medium-bearbeitet-1')));
    await text(s, 'Weiter zur Beschreibung').click(); pruefe('Eingaben noch da', await warteAuf(async () => (await id(s, 'formular-beschreibung').inputValue()) === wort, 3000), await id(s, 'formular-beschreibung').inputValue());
    const p = await beitrag(s, wort); pruefe('KI-Kennzeichnung gespeichert, obwohl zurückgegangen', p.ki_generiert === true, JSON.stringify(p));
    const [f] = await alsPartner(g, p); const x = f && lesen(f);
    pruefe('Zweites Konto lädt das bearbeitete Bild (1:1)', x && x.w === x.h && x.w >= 890, JSON.stringify(x));
    pruefe('Um 90° gedreht: Ecken gelb rot blau grün', f && ecken(f) === 'gelb rot blau gruen', f && ecken(f));
    pruefe('Kein EXIF, kein Ort', x && !x.exif && !x.ort, JSON.stringify(x));
    await weg(wort); return ctx;
  },
  async karussell(g) {
    const wort = `OF16 Karussell ${g} ${Date.now()}`, [ctx, s] = await start(g); await erstellen(s, 'post'); await ausGalerie(s, M.gross);
    await id(s, 'medium-weiter').click({ timeout: 30000 }); await id(s, 'medium-bearbeiten-1').waitFor();
    const dazu = () => text(s, 'Bilder und Videos hinzufügen'); await waehlen(s, dazu(), [M.hoch, M.falsch, M.clip]); await id(s, 'medium-bearbeiten-3').waitFor({ timeout: 20000 });
    pruefe('Ungültige Datei wird genannt, die übrigen kommen an', await sichtbar(s.getByText('Ein Bild ließ sich nicht öffnen.')) && !(await sichtbar(id(s, 'medium-bearbeiten-4'))));
    const webm = path.join(TMP, 'clip.webm'); if (!fs.existsSync(webm)) require('node:child_process').execFileSync('ffmpeg', ['-v', 'error', '-i', M.clip, '-t', '2', '-c:v', 'libvpx', '-b:v', '300k', '-an', '-y', webm]);
    await waehlen(s, dazu(), [webm]); pruefe('WebM: schon bei der Auswahl genannt, nicht erst nach dem Bearbeiten', !!(await warteAuf(() => sichtbar(s.getByText(/Format WebM\. Das lässt sich nicht hochladen/)))) && !(await sichtbar(id(s, 'medium-bearbeiten-4')))); await bild(s, 'webm', g);
    pruefe('Videolänge stimmt (Browser nennt Sekunden)', await sichtbar(s.getByText('3. Video · 0:12,0')));
    await editor(s, 'medium-bearbeiten-2'); await id(s, 'editor-format-16:9').click(); await id(s, 'editor-filter-warm').click(); await uebernehmen(s);
    await editor(s, 'medium-bearbeiten-3'); await id(s, 'editor-ton').click(); await bild(s, 'editor-video', g); await uebernehmen(s);
    await s.getByLabel('Medium 2 nach vorn').filter({ visible: true }).click(); await s.waitForTimeout(200);
    pruefe('Bearbeitung wandert mit', await sichtbar(id(s, 'medium-bearbeitet-1')) && !(await sichtbar(id(s, 'medium-bearbeitet-2'))) && await sichtbar(id(s, 'medium-bearbeitet-3')));
    await editor(s, 'medium-bearbeiten-1'); pruefe('Umgeordnetes Bild hat sein Rezept', nah(await mass(s, 'editor-bild'), 16 / 9)); await id(s, 'editor-abbrechen').click();
    await editor(s, 'medium-bearbeiten-2'); pruefe('Das andere Bild ist unberührt', nah(await mass(s, 'editor-bild'), 4 / 3)); await s.keyboard.press('Escape'); await s.waitForTimeout(400);
    pruefe('Escape schließt nur den Editor', await sichtbar(id(s, 'medium-bearbeiten-1')) && !(await sichtbar(id(s, 'medien-editor')))); await bild(s, 'karussell', g);
    await text(s, 'Weiter zur Beschreibung').click(); await formular(s, wort); const p = await beitrag(s, wort);
    pruefe('Reihenfolge gespeichert', p.medien.map((m) => m.typ).join() === 'image,image,video', JSON.stringify(p.medien));
    const f = await alsPartner(g, p, 3), x = f.map((d) => d && lesen(d));
    pruefe('Zweites Konto: Bild 1 ist der 16:9-Zuschnitt', x[0] && nah(x[0].w / x[0].h, 16 / 9), JSON.stringify(x[0]));
    pruefe('Bild 2 ist das unbearbeitete Querformat', x[1] && nah(x[1].w / x[1].h, 4 / 3) && ecken(f[1]) === 'rot gruen gelb blau', JSON.stringify(x[1]));
    pruefe('Kein Bild trägt EXIF oder Ort', x[0] && x[1] && !x[0].exif && !x[1].exif, JSON.stringify(x));
    pruefe('Video ohne Tonspur, volle Länge', x[2] && !x[2].ton && nah(x[2].sekunden, 12), JSON.stringify(x[2]));
    await weg(wort); return ctx;
  },
  async video(g) {
    let wort = `OF16 Reel ${g} ${Date.now()}`; const [ctx, s] = await start(g); await erstellen(s, 'reels');
    { const webm = path.join(TMP, 'reel.webm'); require('node:child_process').execFileSync('ffmpeg', ['-v', 'error', '-i', M.reel, '-t', '2', '-c:v', 'libvpx', '-b:v', '300k', '-an', '-y', webm]); await ausGalerie(s, webm); pruefe('WebM aus der Galerie: Satz, Kamera bleibt offen', !!(await warteAuf(() => sichtbar(s.getByText(/Format WebM\. Das lässt sich nicht hochladen/)))) && await sichtbar(id(s, 'kamera-galerie'))); }
    await ausGalerie(s, M.reel); await id(s, 'medium-bearbeiten').waitFor();
    pruefe('Hochkant-Video steht hochkant', nah(await mass(s, 'medium-bild'), 9 / 16));
    await editor(s, 'medium-bearbeiten'); pruefe('Zeiten der ganzen Aufnahme', (await id(s, 'editor-zeiten').innerText()) === '0:00,0 – 0:12,0', await id(s, 'editor-zeiten').innerText());
    const v = await id(s, 'editor-von').boundingBox(), e = await id(s, 'editor-bis').boundingBox(), breit = e.x - v.x - v.width;
    const zieh = async (b, dx) => { await s.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await s.mouse.down(); await s.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 10 }); await s.mouse.up(); await s.waitForTimeout(150); };
    await zieh(v, (breit * 3.3) / 12); await zieh(e, (-breit * 4) / 12); const z = await id(s, 'editor-zeiten').innerText();
    pruefe('Anfang rastet auf 3 s, Ende bei etwa 8 s', /^0:03,0 – 0:0(7,9|8,[01])$/.test(z), z);
    await id(s, 'editor-von').press('ArrowRight'); pruefe('Pfeiltaste: nächste Schnittstelle', (await id(s, 'editor-zeiten').innerText()).startsWith('0:04,0')); await id(s, 'editor-von').press('ArrowLeft');
    await id(s, 'editor-video').click(); await s.waitForTimeout(6500);
    const lauf = await s.evaluate(() => { const x = [...document.querySelectorAll('[data-testid="editor-video"] video')].pop(); return { t: x.currentTime, laeuft: !x.paused, r: x.videoWidth / x.videoHeight }; });
    pruefe('Vorschau läuft nur im Ausschnitt', lauf.laeuft && lauf.t >= 2.7 && lauf.t <= 8.4, JSON.stringify(lauf)); await bild(s, 'editor-schnitt', g);
    await id(s, 'editor-abbrechen').click(); await editor(s, 'medium-bearbeiten'); pruefe('Abbrechen verwirft den Schnitt', (await id(s, 'editor-zeiten').innerText()) === '0:00,0 – 0:12,0');
    await zieh(await id(s, 'editor-von').boundingBox(), (breit * 3) / 12); await zieh(await id(s, 'editor-bis').boundingBox(), (-breit * 4) / 12); await id(s, 'editor-ton').click(); await uebernehmen(s);
    await editor(s, 'medium-bearbeiten'); pruefe('Schnitt gemerkt, Original noch da', (await id(s, 'editor-zeiten').innerText()).startsWith('0:03,0') && await sichtbar(s.getByText('Ton entfernt'))); await id(s, 'editor-abbrechen').click();
    await id(s, 'medium-weiter').click(); await formular(s, wort); await s.goBack().catch(() => {}); await id(s, 'medium-bearbeiten').waitFor(); pruefe('Zurück aus dem Formular: geschnittenes Video noch da', true);
    await id(s, 'medium-weiter').click(); pruefe('Eingaben noch da', await warteAuf(async () => (await id(s, 'formular-beschreibung').inputValue()) === wort, 3000), await id(s, 'formular-beschreibung').inputValue());
    let p = await beitrag(s, wort), [f] = await alsPartner(g, p), x = f && lesen(f);
    pruefe('Zweites Konto: rund 5 s, ohne Ton, hochkant', x && Math.abs(x.sekunden - 5) < 0.3 && !x.ton && nah(x.w / x.h, 9 / 16), JSON.stringify(x));
    pruefe('Kein Ort in der Datei', x && !x.ort, JSON.stringify(x)); pruefe('Länge am Beitrag ist die geschnittene, keine Kapitel', p.duration === '0:05' && !(p.kapitel ?? []).length, JSON.stringify([p.duration, p.kapitel])); await weg(wort);
    // Unbearbeitet: „Übernehmen“ ohne Änderung schickt die Originaldatei.
    wort = `OF16 Quer ${g} ${Date.now()}`; await erstellen(s, 'landscape'); await ausGalerie(s, M.clip); await id(s, 'medium-bearbeiten').waitFor(); await editor(s, 'medium-bearbeiten');
    await id(s, 'editor-ton').click(); await uebernehmen(s); await editor(s, 'medium-bearbeiten'); await id(s, 'editor-original').click(); await uebernehmen(s);
    ctx.hoch.length = 0; await id(s, 'medium-weiter').click(); await formular(s, wort); p = await beitrag(s, wort);
    pruefe('Zurück zum Original: hochgeladen wird Byte für Byte die gewählte Datei', ctx.hoch[0]?.summe === summe(fs.readFileSync(M.clip)), JSON.stringify(ctx.hoch)); await weg(wort);
    return ctx;
  },
  async grenzen(g) {
    const [ctx, s] = await start(g); await erstellen(s, 'reels'); await ausGalerie(s, M.kaputt); await s.waitForTimeout(900);
    pruefe('Beschädigtes Video wird abgelehnt', !(await sichtbar(id(s, 'medium-ebene'))) && await sichtbar(s.getByText(/Videolänge konnte nicht/).last()));
    await ausGalerie(s, M.schwer); await id(s, 'medium-weiter').click(); await s.waitForTimeout(400);
    pruefe('Über 50 MB: Hinweis vor dem Formular', await sichtbar(s.getByText(/zu groß \(63 MB.*Kürze es/).last()) && !(await sichtbar(id(s, 'formular-beschreibung'))));
    await editor(s, 'medium-bearbeiten'); await id(s, 'editor-ton').click(); await id(s, 'editor-fertig').click(); await id(s, 'editor-fehler').waitFor(); pruefe('Nur stumm reicht nicht: Fehler im Editor', /zu groß/.test(await id(s, 'editor-fehler').innerText()));
    const e = await id(s, 'editor-bis').boundingBox(), v = await id(s, 'editor-von').boundingBox(); await s.mouse.move(e.x + 10, e.y + 20); await s.mouse.down(); await s.mouse.move(e.x + 10 - (e.x - v.x) * 0.5, e.y + 20, { steps: 8 }); await s.mouse.up(); await uebernehmen(s);
    await id(s, 'medium-weiter').click(); pruefe('Gekürzt geht es weiter', await id(s, 'formular-beschreibung').waitFor().then(() => true, () => false));
    await erstellen(s, 'reels'); await ausGalerie(s, M.stumm); await editor(s, 'medium-bearbeiten'); pruefe('Video ohne Ton: Knopf gesperrt und benannt', await sichtbar(s.getByText('Kein Ton')) && (await id(s, 'editor-ton').getAttribute('aria-disabled')) === 'true');
    // Scheitert die Ausgabe, bleibt alles stehen und der zweite Versuch gelingt.
    await id(s, 'editor-von').press('ArrowRight'); await s.evaluate(() => { const alt = URL.createObjectURL; URL.createObjectURL = () => { URL.createObjectURL = alt; throw new Error('Prüffehler'); }; });
    await id(s, 'editor-fertig').click(); await id(s, 'editor-fehler').waitFor(); pruefe('Fehlschlag: Meldung, Editor bleibt', /unverändert/.test(await id(s, 'editor-fehler').innerText()) && (await id(s, 'editor-zeiten').innerText()).startsWith('0:01,0'));
    await uebernehmen(s); pruefe('Zweiter Versuch gelingt', await sichtbar(id(s, 'medium-ebene')));
    // Chat und Story behalten ihren kurzen Weg.
    await s.goto(BASIS + '/?bereich=messenger&ansicht=camera'); await id(s, 'kamera-galerie').waitFor(); await ausGalerie(s, M.hoch); await id(s, 'medium-ebene').waitFor(); pruefe('Messenger-Kamera ohne „Bearbeiten“', !(await sichtbar(id(s, 'medium-bearbeiten'))));
    return ctx;
  },
};
A.laufen(gruppen);
