/**
 * OF Allein 29 am Gerät: Die Kamerabedienung dreht sich mit, und gedreht trifft jeder Knopf und das Lineal.
 * Android: Lagesensor des Emulators. iPhone-Simulator: hat weder Kamera noch Sensor; die Messwerte kommen über
 * den Debugger von Metro in das echte Sensormodul, die App selbst hat dafür keinen Schalter.
 */
process.env.EXPO_PORT ||= '8173'; process.env.BILD_ORDNER = __dirname;
const G = require('../m23-14/geraet.cjs'), { execFileSync } = require('node:child_process');
const K = require('../../app/test/_kontenpool').konten(), { PRUEFKONTO_PASS } = require('../../app/test/_testpasswoerter');
const ANDROID = process.env.PLATTFORM === 'android', B = ANDROID ? { b: 1080, h: 2400 } : { b: 402, h: 874 };
const ADB = '/opt/homebrew/share/android-commandlinetools/platform-tools/adb';
let gut = 0, alle = 0; const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : '  — ' + String(z).replace(/\s+/g, ' ').slice(0, 700)}`); };
const LAGEN = { hoch: [0, -1], links: [-1, 0], rechts: [1, 0], flach: [0, 0] };
async function auswerten(ausdruck) {
  const ziele = await (await fetch(`http://127.0.0.1:${process.env.EXPO_PORT}/json/list`)).json();
  const z = ziele.filter((x) => /iPhone|All-Media Test/i.test(`${x.deviceName} ${x.title}`)).pop() ?? ziele.pop(); if (!z) throw Error('kein Debugger-Ziel');
  const ws = new (require('../../app/node_modules/ws'))(z.webSocketDebuggerUrl, { origin: 'http://127.0.0.1:' + process.env.EXPO_PORT }); await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(Error('Debugger zu')); });
  const antwort = new Promise((ok) => { ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id === 1) ok(d.result); }; });
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: ausdruck, returnByValue: true } })); const r = await antwort; ws.close();
  if (r?.exceptionDetails) throw Error(JSON.stringify(r.exceptionDetails).slice(0, 300)); return r?.result?.value;
}
const lage = async (name) => {
  const [x, y] = LAGEN[name];
  if (ANDROID) execFileSync(ADB, ['-s', process.env.ANDROID_SERIE || 'emulator-5554', 'emu', 'sensor', 'set', 'acceleration', `${-x * 9.81}:${-y * 9.81}:${name === 'flach' ? 9.81 : 0}`]);
  else await auswerten(`globalThis.expo.modules.ExponentAccelerometer.emit('accelerometerDidUpdate', {x:${x},y:${y},z:0,timestamp:0}); 1`);
  await G.warte(900);
};
const e = async (id, ms = 8000) => { const x = await G.finde(id, ms); if (!x) throw Error(`fehlt: ${id}\n${G.liste()}`); return x; };
const mitte = (x) => [x.x + x.b / 2, x.y + x.h / 2];
const schneiden = (a, b) => a.x < b.x + b.b - 2 && b.x < a.x + a.b - 2 && a.y < b.y + b.h - 2 && b.y < a.y + a.h - 2;
const TEILE = ['kamera-einstellungen', 'kamera-modus', 'kamera-galerie', 'kamera-ausloeser', 'kamera-drehen', 'kamera-zoom'];
/** Auf Android einzelne Schritte: `input swipe` verliert unter Last den letzten Weg (gemessen in linealtreu). */
const ziehen = (x1, y1, x2, y2) => {
  if (!ANDROID) return wisch(x1, y1, x2, y2);
  const f = (art, t) => G.adb('shell', 'input', 'motionevent', art, String(Math.round(x1 + (x2 - x1) * t)), String(Math.round(y1 + (y2 - y1) * t)));
  f('DOWN', 0); for (const t of [0.3, 0.7, 1]) f('MOVE', t); f('UP', 1);
};
const wisch = (x1, y1, x2, y2) => { const a = [x1, y1, x2, y2].map((n) => String(Math.round(n))); if (ANDROID) G.adb('shell', 'input', 'swipe', ...a, '900'); else G.axe('swipe', '--start-x', a[0], '--start-y', a[1], '--end-x', a[2], '--end-y', a[3], '--duration', '0.9'); };
/** Wert des Lineals, wie ihn die Bedienhilfen nennen: „1×“ oder Prozent. */
const zoomText = async () => (await e('kamera-zoom')).text;
const ansehen = async (name, art) => {
  const quer = name !== 'hoch'; await e('medium-bild', 25000); G.bild(`${art}-${name}`);
  const w = await e('medium-weiter'); pruefe(`${art} ${name}: „Weiter“ steht ${quer ? 'gekippt' : 'aufrecht'}`, (w.h > w.b) === quer, JSON.stringify(w));
  await G.tipp('medium-weiter'); await e('ziel-ebene'); await G.warte(400); G.bild(`${art}-ziel-${name}`); const z = [await e('ziel-insight'), await e('ziel-story'), await e('ziel-chat')];
  pruefe(`${art} ${name}: drei Ziele im Bild, nichts überdeckt sich`, z.every((k) => k.x >= 0 && k.y >= 0 && k.x + k.b <= B.b + 1 && k.y + k.h <= B.h + 1) && !schneiden(z[0], z[1]) && !schneiden(z[1], z[2]), JSON.stringify(z));
  if (name === 'links') { await lage('hoch'); const k = await e('ziel-insight'); pruefe(`${art}: offen, Gerät wieder hoch: Ansicht dreht zurück`, k.b > k.h); G.bild(`${art}-zurueckgedreht`); await lage('links'); }
  await G.tipp('ziel-zurueck'); await G.tipp('medium-verwerfen'); pruefe(`${art} ${name}: Verwerfen führt zum Sucher`, !!(await G.finde('kamera-ausloeser', 8000))); await G.warte(1500);
};
/** Eigenschaften der echten CameraView aus dem React-Baum; `linsen` meldet ihr Objektive, wie expo-camera es täte. */
const kamera = (linsen) => auswerten(`(() => { const h = globalThis.__REACT_DEVTOOLS_GLOBAL_HOOK__; let p, ton = null;
  const geh = (f) => { for (; f; f = f.sibling) { const q = f.memoizedProps; if (q && q.onAvailableLensesChanged && q.facing && 'selectedLens' in q && !p) p = q; if (q && q.testID === 'filter-ton') ton = JSON.stringify(q.style); geh(f.child); } };
  for (const id of h.renderers.keys()) for (const r of h.getFiberRoots(id)) geh(r.current); if (!p) return null;
  const l = ${JSON.stringify(linsen ?? null)}; if (l) p.onAvailableLensesChanged({ lenses: l.map((t) => ({ deviceType: 'AVCaptureDeviceTypeBuiltIn' + t, localizedName: t })) });
  return JSON.stringify({ zoom: p.zoom, linse: p.selectedLens ?? null, ton }); })()`).then((t) => JSON.parse(t));
const gruppen = {
  async lagen() {
    for (const name of ['hoch', 'links', 'rechts', 'flach', 'hoch']) {
      await lage(name); G.bild(`sucher-${name}`); const l = {}; for (const t of TEILE) { const x = await G.finde(t, 2500); if (x) l[t] = x; }
      // Ohne Kamera (Simulator) gibt es kein Lineal.
      const da = TEILE.filter((t) => l[t]); const soll = ANDROID ? TEILE.length : TEILE.length - (l['kamera-zoom'] ? 0 : 1);
      pruefe(`${name}: alle Knöpfe da, im Bild, nichts überdeckt sich`, da.length === soll && da.every((t) => l[t].x >= 0 && l[t].y >= 0 && l[t].x + l[t].b <= B.b + 1 && l[t].y + l[t].h <= B.h + 1) && !da.some((a, i) => da.slice(i + 1).some((b) => schneiden(l[a], l[b]))), JSON.stringify(l));
      const quer = name === 'links' || name === 'rechts' || name === 'flach', m = l['kamera-modus'], a = l['kamera-ausloeser'];
      pruefe(`${name}: Modusknopf steht ${quer ? 'gekippt' : 'aufrecht'}, Auslöser am unteren Ende`, (m.h > m.b) === quer && mitte(a)[1] > B.h * 0.7, JSON.stringify([m, a]));
      const [g, d] = [mitte(l['kamera-galerie']), mitte(l['kamera-drehen'])];
      // Links gekippt liegt die obere Kante der Bedienung am rechten Bildschirmrand, rechts gekippt am linken. Flach gilt die Lage davor (rechts).
      pruefe(`${name}: Reihenfolge der Knöpfe folgt der Drehung`, name === 'links' ? g[0] > d[0] + 50 * (B.b / 402) : quer ? d[0] > g[0] + 50 * (B.b / 402) : d[0] > g[0], JSON.stringify([g, d]));
    }
  },
  async bedienen() {
    for (const name of ['links', 'rechts']) {
      await lage(name); await G.tipp('kamera-einstellungen'); await e('kamera-feld'); G.bild(`feld-${name}`);
      await G.tipp('kamera-stil-sw'); await G.tipp('kamera-feld-zu'); pruefe(`${name}: Einstellung gewählt und geschlossen`, !(await G.finde('kamera-feld', 800)) && !!(await G.finde(G.enthaelt('S/W'), 2000)), G.liste()); G.bild(`sw-${name}`);
      await G.tipp('kamera-modus'); await G.tipp('kamera-modus-video'); pruefe(`${name}: Modus gewechselt`, /Video/.test((await e('kamera-modus')).text)); await G.warte(1200); await G.tipp('kamera-modus'); await G.tipp('kamera-modus-photo'); await G.warte(1200);
      await G.tipp('kamera-einstellungen'); await G.tipp('kamera-stil-keiner'); await G.tipp('kamera-feld-zu');
    }
  },
  /** Lineal entlang der gedrehten Bedienung ziehen: hinein und zurück. */
  async lineal() {
    for (const name of ['hoch', 'links', 'rechts']) {
      await lage(name); const l = await e('kamera-zoom'), [x, y] = mitte(l), lang = Math.max(l.b, l.h);
      const ort = (a) => name === 'hoch' ? [x + a * lang, y] : name === 'links' ? [x, y + a * lang] : [x, y - a * lang];
      ziehen(...ort(-0.3), ...ort(0.3)); await G.warte(700); const hoch = Number.parseInt(await zoomText().then((t) => t.match(/(\d+) Prozent/)?.[1] ?? '0'), 10); G.bild(`zoom-${name}`);
      pruefe(`${name}: Ziehen nach rechts zoomt hinein`, hoch > 65 && hoch < 95, `${hoch} · ${await zoomText()}`);
      ziehen(...ort(0.3), ...ort(-0.6)); await G.warte(700); pruefe(`${name}: Ziehen nach links zurück auf 1×`, /1×/.test(await zoomText()), await zoomText());
    }
  },
  /** Foto ansehen, Zielfrage, Verwerfen in jeder Lage. Der Emulator malt sein Foto immer hochkant, darum hier kein Seitenverhältnis. */
  async aufnahme() { for (const name of ['links', 'rechts', 'hoch']) { await lage(name); await G.tipp('kamera-ausloeser'); await ansehen(name, 'foto'); } },
  /** Ein Querbild aus der Galerie (medien/quer.png von OF 25, 1200×500 o. ä.) füllt quer gehalten die Länge des Geräts. */
  async galerie() {
    const quer = require('node:path').join(__dirname, '../of25/medien/quer.png');
    if (ANDROID) { G.adb('push', quer, '/sdcard/Pictures/of29-quer.png'); G.adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Pictures/of29-quer.png'); await G.warte(1500); }
    else { execFileSync('xcrun', ['simctl', 'addmedia', G.SIM, quer]); await G.warte(2500); }
    for (const name of ['links', 'rechts']) {
      await lage(name); await G.tipp('kamera-galerie'); await G.warte(3500); G.bild(`auswahl-${name}`);
      const ja = G.elemente().find((x) => /^(Erlauben|Vollen Zugriff erlauben|Zugriff auf alle Fotos erlauben|Allow|Allow all|OK)$/.test(x.text)); if (ja) { G.punkt(...mitte(ja)); await G.warte(3000); }
      if (ANDROID) { const k = G.elemente().filter((x) => /(Photo|Foto|Media) taken|aufgenommen/i.test(x.text)).sort((a, b) => a.y - b.y || a.x - b.x)[0]; if (!k) throw Error('Auswahl: ' + G.liste()); G.punkt(...mitte(k)); await G.warte(1500); const f = G.elemente().find((x) => /^(Done|Fertig|Add|Hinzufügen)/.test(x.text)); if (f) G.punkt(...mitte(f)); }
      else G.punkt(66, 215);
      const m = await e('medium-bild', 25000); await G.warte(600);
      pruefe(`${name}: Querbild liegt der Länge nach`, m.h > m.b * 1.2 && (m.h > B.h * 0.95 || m.b > B.b * 0.95), JSON.stringify(m)); await ansehen(name, 'galerie');
    }
  },
  /** Nur iPhone: unter 1 stufenlos mit dem weiten Objektiv, ab 1 das Hauptobjektiv; S/W mischt im Sucher. */
  async weit() {
    if (ANDROID) return; await lage('hoch'); const TRIPEL = 'AVCaptureDeviceTypeBuiltInTripleCamera';
    await kamera(['WideAngleCamera', 'UltraWideCamera', 'TripleCamera', 'TelephotoCamera']); await G.warte(700); const z0 = await kamera();
    pruefe('Start: Hauptobjektiv, Zoom 0', z0.zoom === 0 && z0.linse === null, JSON.stringify(z0)); pruefe('Lineal nennt 0,5 und 1', !!(await G.finde('kamera-zoom-stufe-0,5', 2000)) || /0,5/.test(G.liste())); G.bild('weit-start');
    const l = await e('kamera-zoom'), y = l.y + l.h / 2, x = (p) => l.x + l.b * p; const werte = [];
    for (const p of [0.01, 0.08, 0.15, 0.22, 0.3, 0.6]) { G.punkt(x(p), y); await G.warte(700); werte.push({ p, ...(await kamera()), text: await zoomText() }); if (p === 0.08) G.bild('weit-0,6'); } console.log('     ' + JSON.stringify(werte));
    pruefe('Ganz links: genau 0,5', werte[0].zoom === 0 && werte[0].linse === TRIPEL && /0,5×/.test(werte[0].text), JSON.stringify(werte[0]));
    pruefe('0,08 · 0,15 · 0,22: drei Zwischenstufen mit steigendem Zoom im weiten Objektiv', werte.slice(1, 4).every((w, i) => w.linse === TRIPEL && w.zoom > werte[i].zoom && /etwa 0,[6-9]/.test(w.text)), JSON.stringify(werte));
    pruefe('Ab 1 Hauptobjektiv: genau 1, danach hinein', werte[4].linse === null && werte[4].zoom === 0 && /1×/.test(werte[4].text) && werte[5].linse === null && werte[5].zoom > 0, JSON.stringify(werte.slice(4)));
    G.punkt(x(0.3), y); await G.warte(600); await G.tipp('kamera-einstellungen'); await G.tipp('kamera-stil-sw'); await G.tipp('kamera-feld-zu'); const t = await kamera(); pruefe('S/W im Sucher: Mischmodus statt Tönung', /saturation/.test(t.ton ?? '') && !/0\.55/.test(t.ton), t.ton);
    await G.tipp('kamera-einstellungen'); await G.tipp('kamera-stil-keiner'); await G.tipp('kamera-feld-zu'); await G.tipp('kamera-drehen'); await G.warte(900); const v = await kamera(['WideAngleCamera', 'TrueDepthCamera']); await G.warte(600); pruefe('Frontkamera: kein weites Objektiv, kein 0,5', v.linse === null && !(await G.finde('kamera-zoom-stufe-0,5', 800)), JSON.stringify(v)); await G.tipp('kamera-drehen');
  },
  /** Gegenprüfung 1: Die neu aufgebaute Kamera kennt die Querlage nicht mehr. Flach abgelegt steht darum auch die Bedienung wieder hoch. */
  async neuaufbau() {
    for (const danach of ['flach', 'links']) {
      await lage('links'); await G.tipp('kamera-ausloeser'); await e('medium-weiter', 25000); await lage(danach); pruefe(`${danach}: Aufnahme bleibt quer stehen`, ((w) => w.h > w.b)(await e('medium-weiter')));
      await G.tipp('medium-verwerfen'); await e('kamera-ausloeser'); await G.warte(1500); const m = await e('kamera-modus'); G.bild(`neuaufbau-${danach}`); pruefe(`${danach}: neuer Sucher steht ${danach === 'flach' ? 'hoch' : 'quer'}`, (m.b > m.h) === (danach === 'flach'), JSON.stringify(m));
    }
    await lage('hoch');
  },
  /** Gegenprüfung 1: Gerät mitten im Ziehen gedreht, das Lineal springt nicht. Nur Android kann den Finger einzeln steuern. */
  async zugdrehen() {
    if (!ANDROID) return; await lage('hoch'); const l = await e('kamera-zoom'), y = l.y + l.h / 2, finger = (art, x) => G.adb('shell', 'input', 'motionevent', art, String(Math.round(x)), String(Math.round(y)));
    const proz = async () => Number((await zoomText()).match(/(\d+) Prozent/)?.[1] ?? 0);
    finger('DOWN', l.x + l.b * 0.2); finger('MOVE', l.x + l.b * 0.4); finger('MOVE', l.x + l.b * 0.6); await G.warte(500); const vor = await proz(); await lage('links'); finger('MOVE', l.x + l.b * 0.61); await G.warte(500); const nach = await proz(); finger('UP', l.x + l.b * 0.61); await lage('hoch');
    pruefe('Drehen im Zug: Zoom bleibt', vor > 50 && Math.abs(nach - vor) <= 4, `${vor} → ${nach}`);
  },
  /** Gegenprüfung 1: Auslösen direkt nach dem Objektivwechsel klappt; der Auslöser wartet ihn ab. */
  async wechsel() {
    if (ANDROID) return; await lage('hoch'); await kamera(['WideAngleCamera', 'UltraWideCamera', 'DualWideCamera']); await G.warte(700);
    const l = await e('kamera-zoom'), a = mitte(await e('kamera-ausloeser')); G.punkt(l.x + l.b * 0.1, l.y + l.h / 2); G.punkt(...a); const m = await G.finde('medium-weiter', 15000); pruefe('Foto direkt nach dem Wechsel auf 0,6', !!m, G.liste()); if (m) { await G.tipp('medium-verwerfen'); const n = await e('kamera-zoom'); await G.warte(900); G.punkt(n.x + n.b * 0.3, n.y + n.h / 2); await G.warte(700); } // zurück auf 1 für die nächste Gruppe
  },
  /** Lineal sechsmal hochkant, Finger in gemessenen Schritten statt `input swipe`: zeigt, ob die App oder der Wisch Weg verliert. */
  async linealtreu() {
    if (!ANDROID) return; await lage('hoch'); const l = await e('kamera-zoom'), y = l.y + l.h / 2, x = (p) => l.x + l.b * p; const aus = [];
    const finger = (art, p) => G.adb('shell', 'input', 'motionevent', art, String(Math.round(x(p))), String(Math.round(y)));
    for (let i = 0; i < 6; i++) {
      finger('DOWN', 0.2); for (const p of [0.4, 0.6, 0.8]) finger('MOVE', p); finger('UP', 0.8); await G.warte(400); const a = await zoomText();
      finger('DOWN', 0.8); for (const p of [0.5, 0.2, 0.01]) finger('MOVE', p); finger('UP', 0.01); await G.warte(400); const b = await zoomText();
      wisch(x(0.2), y, x(0.8), y); await G.warte(600); wisch(x(0.8), y, x(-0.1), y); await G.warte(700); aus.push([a, b, await zoomText()].map((t) => t.replace('Zoom, ', ''))); if (!/1×/.test(aus[i][2])) { G.punkt(x(0.01), y); await G.warte(500); }
    }
    console.log('     Schritte hinein | Schritte zurück | input swipe zurück: ' + JSON.stringify(aus));
    pruefe('Sechsmal: Schritte treffen 80 % und 1×', aus.every(([a, b]) => /(79|80|81) Prozent/.test(a) && /1×/.test(b)), JSON.stringify(aus));
  },
  /** Gegenprüfung 2: Baut das Gerät um, wartet der Auslöser auf die Meldung der Objektive; ein abgebrochener Countdown stört den nächsten Versuch nicht. */
  async umbau() {
    if (ANDROID) return; await lage('hoch'); const ALT = ['WideAngleCamera', 'UltraWideCamera']; await kamera(ALT); await G.warte(700);
    const l = await e('kamera-zoom'), y = l.y + l.h / 2, a = mitte(await e('kamera-ausloeser'));
    G.punkt(l.x + l.b * 0.1, y); await kamera(ALT); G.punkt(l.x + l.b * 0.3, y); await kamera(ALT); await G.warte(300);
    G.punkt(l.x + l.b * 0.1, y); G.punkt(...a); await G.warte(1900); pruefe('Umbau läuft noch: nichts aufgenommen', !(await G.finde('medium-weiter', 300))); await kamera(ALT); pruefe('Umbau gemeldet: Foto kommt', !!(await G.finde('medium-weiter', 8000)), G.liste()); await G.tipp('medium-verwerfen'); await G.warte(1000);
    // Gegenprüfung 3: hin und zurück, zwei Umbauten. Die erste Meldung gibt den Auslöser noch nicht frei.
    { const n = await e('kamera-zoom'), ny = n.y + n.h / 2; G.punkt(n.x + n.b * 0.3, ny); await G.warte(400); await kamera(ALT); await G.warte(300); G.punkt(n.x + n.b * 0.1, ny); G.punkt(n.x + n.b * 0.3, ny); G.punkt(...a); await kamera(ALT); await G.warte(900); pruefe('Zwei Wechsel, eine Meldung: noch kein Foto', !(await G.finde('medium-weiter', 300))); await kamera(ALT); pruefe('Zweite Meldung: Foto kommt', !!(await G.finde('medium-weiter', 8000)), G.liste()); await G.tipp('medium-verwerfen'); await G.warte(1000); }
    await G.tipp('kamera-einstellungen'); await G.tipp('kamera-timer-3'); await G.tipp('kamera-feld-zu'); G.punkt(...a); await G.warte(500); G.punkt(...a); await G.warte(200); G.punkt(...a); pruefe('Abgebrochen und neu ausgelöst: genau ein Foto', !!(await G.finde('medium-weiter', 12000))); await G.tipp('medium-verwerfen'); await G.warte(3500); pruefe('Danach kein zweites', !(await G.finde('medium-weiter', 500)) && !!(await G.finde('kamera-ausloeser', 2000)));
    await G.tipp('kamera-einstellungen'); await G.tipp('kamera-timer-0'); await G.tipp('kamera-feld-zu'); const n = await e('kamera-zoom'); G.punkt(n.x + n.b * 0.3, n.y + n.h / 2); await G.warte(500);
  },
  /** Kamera ohne Leisten: aus dem Erstellen-Menü und im Fenster über dem Chat. Schließen muss in jeder Lage gehen. */
  async fenster() {
    for (const [ort, auf] of [['erstellen', async () => { await G.tipp('bereich-videos'); await G.tipp('ansicht-profile'); await G.tipp('profil-erstellen'); await G.tipp('erstellen-punkt-post'); }],
      ['chat', async () => { await G.tipp('bereich-messenger'); await G.tipp('ansicht-chats'); await G.warte(1200); await G.tipp((x) => /^chat-[0-9a-f]{8}-/.test(x.id) && x.y > B.h * 0.15 && x.y + x.h < B.h * 0.8, 15000); await G.tipp('chat-kamera', 15000); }]]) for (const name of ['links', 'rechts']) {
      await lage('hoch'); if (!(await G.finde('kamera-schliessen', 800))) await auf(); await e('kamera-ausloeser', 15000); await G.warte(1500); await lage(name); G.bild(`${ort}-${name}`);
      const l = {}; for (const t of ['kamera-schliessen', ...TEILE]) { const x = await G.finde(t, 2500); if (x) l[t] = x; } const da = Object.keys(l);
      pruefe(`${ort} ${name}: alle Knöpfe im Bild, nichts überdeckt sich`, da.length === TEILE.length + 1 && da.every((t) => l[t].x >= 0 && l[t].y >= 0 && l[t].x + l[t].b <= B.b + 1 && l[t].y + l[t].h <= B.h + 1) && !da.some((a, i) => da.slice(i + 1).some((b) => schneiden(l[a], l[b]))), JSON.stringify(l));
      await G.tipp('kamera-schliessen'); await G.warte(1000); pruefe(`${ort} ${name}: Schließen geht`, !(await G.finde('kamera-ausloeser', 800)));
      if (ort === 'chat' && name === 'links') await G.tipp('chat-kamera', 8000);
    }
  },
  /** Während eines Videos bleibt die Bedienung stehen, danach holt sie die Lage nach. Bei laufender Uhr gibt es auf Android keinen Ansichtsbaum: Bild ansehen. */
  async video() {
    await lage('hoch'); await G.tipp('kamera-modus'); await G.tipp('kamera-modus-video'); await G.warte(2500);
    for (const [von, zu] of [['hoch', 'links'], ['links', 'links'], ['rechts', 'rechts']]) {
      await lage(von); const k = mitte(await e('kamera-ausloeser')); G.punkt(...k); await G.warte(2500); await lage(zu); G.bild(`video-laeuft-${von}-${zu}`); await G.warte(800); G.punkt(...k);
      await e('medium-bild', 25000); await G.warte(1200); const w = await e('medium-weiter'); pruefe(`Video ${von} begonnen, ${zu} beendet: danach gilt die neue Lage`, w.h > w.b, JSON.stringify(w)); G.bild(`video-${von}-${zu}`); if (von === zu) { await G.tipp('medium-weiter'); await G.warte(1500); G.bild(`video-ziel-${zu}`); await G.tipp('ziel-zurueck'); } await G.tipp('medium-verwerfen'); await G.warte(2500);
    }
    await lage('hoch'); await G.tipp('kamera-modus'); await G.tipp('kamera-modus-photo');
  },
};
(async () => {
  await G.oeffnen(); await G.anmelden(K.pruef, PRUEFKONTO_PASS);
  await G.tipp('bereich-messenger'); await G.tipp('ansicht-camera'); await e('kamera-ausloeser', 20000); await G.warte(3000);
  for (const n of (process.env.NUR || Object.keys(gruppen).join(',')).split(',')) { console.log(`== ${n}`); try { await gruppen[n](); } catch (f) { pruefe(`${n} läuft durch`, false, f.message); try { G.bild('abbruch-' + n); } catch {} } }
})().catch((f) => pruefe('startet', false, f.message)).finally(async () => { await lage('hoch').catch(() => {}); console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1; });
