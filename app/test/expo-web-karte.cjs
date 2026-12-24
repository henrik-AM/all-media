/**
 * Friend-Map im Browser (M23-11): Verhalten, nicht Quelltext.
 *
 *   npm run test:expo-web-karte           (baut app/dist gegen die lokale Supabase)
 *
 * Leaflet kommt sonst fest von https://all-media.app; hier liefert der Lauf
 * dieselbe Datei aus web/public/lib. Kacheln sind einfarbig blau.
 * GEGENPROBE=1 nimmt Leaflet die Grenzen weg: dann muss „rand“ rot sein. KACHELN=echt lädt
 * echte Kacheln (nur für Bilder zum Ansehen).
 *
 * Drei Nadeln werden in der Antwort der Datenbank verschoben (gleicher Ort,
 * Nachbarort); geschrieben wird nur beim eigenen Prüfkonto: ein Kontaktbild
 * und die Standort-Sichtbarkeit, beides am Ende wie vorher.
 */
const fs = require('node:fs');
const { join } = require('node:path');
const { PNG } = require('pngjs');
const A = require('./expo-web-adapter.cjs');
const { id, text, KONTO, BASIS, sql, pruefe, warteAuf } = A;

const ICH = KONTO.pruef.id;
const LEAFLET = join(A.WURZEL, 'web/public/lib/leaflet-1.9.4');
const BILDER = process.env.BILDER || join(A.WURZEL, 'pruefstand/m23-11');
const ECHT = process.env.KACHELN === 'echt';
const ANNA = '11111111-a11e-4d1a-8000-000000000001', CLARA = '11111111-a11e-4d1a-8000-000000000003', DAVID = '11111111-a11e-4d1a-8000-000000000004';
const einfarbig = (r, g, b, seite = 256) => {
  const p = new PNG({ width: seite, height: seite });
  for (let i = 0; i < p.data.length; i += 4) p.data.set([r, g, b, 255], i);
  return PNG.sync.write(p);
};
const BLAU = einfarbig(40, 90, 200), ROT = einfarbig(230, 20, 20, 64);

const bild = async (s, name) => { fs.mkdirSync(BILDER, { recursive: true }); await s.screenshot({ path: join(BILDER, name + '.png') }); };
const karte = (s) => id(s, 'karte-web');
const knopf = (s, name) => s.getByLabel(name, { exact: typeof name === 'string' }).filter({ visible: true }).last();
const nadel = (s, name) => karte(s).locator(`.karte-nadel[aria-label="${name}"]`);
const ruhe = async (s) => { await s.waitForTimeout(450); await s.waitForFunction(() => !document.querySelector('.leaflet-zoom-anim .leaflet-tile-container.leaflet-zoom-animated:not([style])')).catch(() => {}); await s.waitForTimeout(250); };

/**
 * Wie viele Punkte die Karte oben oder unten über das Ende der Welt hinausragt.
 * Aus Lage und Nummer der Kacheln gerechnet, also unabhängig von Farbe und Ladestand.
 */
const ueberstand = (s) => karte(s).evaluate((k) => {
  const r = k.getBoundingClientRect(); let max = -1e9;
  for (const t of k.querySelectorAll('img.leaflet-tile')) {
    const m = t.src.match(/\/(\d+)\/(\d+)\/(\d+)(\.png)?$/); if (!m) continue;
    const [z, y] = [Number(m[1]), m[4] ? Number(m[3]) : Number(m[2])], b = t.getBoundingClientRect();
    const oben = b.top - y * b.height, unten = oben + 2 ** z * b.height;
    max = Math.max(max, oben - r.top, r.bottom - unten);
  }
  return max;
});
/** In Ruhe muss jede Stelle eine geladene Kachel tragen (Blau), sonst fehlt etwas. */
async function leer(s) {
  const p = PNG.sync.read(await s.screenshot({ clip: await karte(s).boundingBox() }));
  let n = 0, alle = 0;
  for (let y = 100; y < p.height - 30; y += 9) for (let x = 6; x < p.width * 0.8; x += 9) {
    const i = (y * p.width + x) * 4; alle++;
    if ([[0xaa, 0xd3, 0xdf], [0xdd, 0xdd, 0xdd]].some((f) => f.every((w, j) => Math.abs(p.data[i + j] - w) < 3))) n++;
  }
  return n / alle;
}
/** Höchstens ein Punkt Rundung. */
const randOk = (...w) => w.every((x) => x > -1e8 && x <= 1.5);
async function ziehen(s, dx, dy) {
  const k = await karte(s).boundingBox(), x = k.x + k.width * 0.3, y = k.y + k.height / 2;
  await s.mouse.move(x, y); await s.mouse.down();
  await s.mouse.move(x + dx / 2, y + dy / 2, { steps: 6 }); await s.mouse.move(x + dx, y + dy, { steps: 6 });
  const mitten = await ueberstand(s);
  await s.mouse.up(); await ruhe(s);
  return Math.max(mitten, await ueberstand(s));
}
/** Zwei Finger über das DevTools-Protokoll; liefert den größten Überstand unterwegs. */
async function kneifen(s, von, bis, mitteY = 0.5) {
  const cdp = await s.context().newCDPSession(s), k = await karte(s).boundingBox();
  const mx = k.x + k.width * 0.4, my = k.y + k.height * mitteY;
  const punkte = (a) => [{ x: mx, y: my - a, id: 1 }, { x: mx, y: my + a, id: 2 }];
  let grau = -1e9;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: punkte(von) });
  for (let i = 1; i <= 10; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: punkte(von + ((bis - von) * i) / 10) });
    await s.waitForTimeout(30);
    if (i % 5 === 0) grau = Math.max(grau, await ueberstand(s));
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await ruhe(s);
  return Math.max(grau, await ueberstand(s));
}
const nadeln = (s) => karte(s).locator('.karte-nadel').evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')));
/** Abstand zweier Kacheln gleicher Stufe sagt, wie weit hineingezoomt ist. */
const stufe = (s) => karte(s).evaluate((k) => {
  const c = [...k.querySelectorAll('.leaflet-tile-container')].filter((x) => x.children.length).pop();
  const t = c?.querySelector('img'); if (!t) return -1;
  const url = t.src.match(/\/(\d+)\/\d+\/\d+(\.png)?$/);
  return Number(url?.[1]) + Math.log2(t.getBoundingClientRect().width / 256);
});

async function start(g) {
  const ctx = await A.fenster(g);
  // CSP bleibt scharf. Leaflet kommt wie live von derselben Herkunft: nur die feste Adresse im Bündel wird örtlich.
  await ctx.route((u) => u.href.startsWith(BASIS) && u.pathname.endsWith('.js') && !u.pathname.startsWith('/lib/'), async (r) => {
    const a = await r.fetch(), t = await a.text();
    return r.fulfill({ status: a.status(), contentType: 'application/javascript', body: t.replace(/(`\$\{[^}]{1,60}\}|[\w$.]{1,40}\+")(?=\/lib\/leaflet-1\.9\.4\/)/g, (m) => (m[0] === '`' ? '`' : '"') + BASIS) });
  });
  await ctx.route('**/lib/leaflet-1.9.4/**', (r) => {
    const datei = join(LEAFLET, r.request().url().split('/').pop());
    if (process.env.GEGENPROBE && datei.endsWith('leaflet.js')) return r.fulfill({ contentType: 'application/javascript', body: fs.readFileSync(datei, 'utf8') +
      '\n;L.Map.prototype._limitCenter=function(c){return c};L.Map.prototype.panInsideBounds=function(){return this};L.Map.Drag.prototype._onPreDragLimit=function(){};' });
    return r.fulfill({ path: datei, contentType: datei.endsWith('.css') ? 'text/css' : 'application/javascript' });
  });
  await ctx.route(/tile\.openstreetmap\.org|arcgisonline\.com|opentopomap\.org/, (r) => (ECHT ? r.continue() : r.fulfill({ body: BLAU, contentType: 'image/png' })));
  // Ausgedachte Orte: Clara und David am selben Fleck, Anna gut 20 km daneben. Wer was sieht, prüft _probe186.js.
  await ctx.route('**/rest/v1/rpc/karte_standorte_lesen', (r) => r.fulfill({ json: [[CLARA, 50.81, 9.995], [DAVID, 50.81, 9.995], [ANNA, 50.654, 10.268],
    ...[[2, 53.384, 11.542], [5, 49.484, 7.538], [6, 48.704, 11.178]].map(([nr, lat, lng]) => [ANNA.slice(0, -1) + nr, lat, lng])]
    .map(([user_id, lat, lng]) => ({ user_id, lat, lng, genau: true, vor_sekunden: 300 })) }));
  await ctx.route('**/storage/v1/**', (r) => (/t=kaputt/.test(r.request().url()) ? r.fulfill({ status: 404, body: '' }) : /m23-11/.test(r.request().url()) && r.request().method() === 'GET' ? r.fulfill({ body: ROT, contentType: 'image/png' }) : r.fallback()));
  const s = await ctx.newPage();
  await s.addInitScript({ content: `(function(module){${fs.readFileSync(join(A.WURZEL, 'gemeinsam/karte.js'), 'utf8')}\n}).call(window);window.__karteTest=window.Karte;window.__bild='${A.SUPABASE}/storage/v1/object/public/media/avatars/m23-11.png'` });
  await A.anmelden(s);
  await A.bereich(s, 'messenger', 'friendmap');
  await warteAuf(async () => (await karte(s).locator('.karte-nadel').count()) > 0);
  await ruhe(s);
  return [ctx, s];
}

const GRUPPEN = {
  async rand(g) {
    const [ctx, s] = await start(g);
    const fenster = async (wo) => {
      const oben = await ziehen(s, 0, 260), unten = await ziehen(s, 0, -400), weiter = await ziehen(s, 0, -400);
      pruefe(`${wo}: Schieben endet oben und unten am Weltrand`, randOk(oben, unten, weiter), [oben, unten, weiter].map((x) => x.toFixed(1)).join(' '));
      pruefe(`${wo}: danach überall Kacheln`, (await leer(s)) < 0.01);
      for (let i = 0; i < 7; i++) await knopf(s, 'Herauszoomen').click();
      await ruhe(s);
      const r = await karte(s).boundingBox(), soll = Math.log2(Math.max(r.width, r.height) / 256), ist = await stufe(s);
      pruefe(`${wo}: sieben schnelle Tipps auf Minus kommen bei der kleinsten Stufe an`, Math.abs(ist - soll) < 0.1, `${ist.toFixed(2)} statt ${soll.toFixed(2)}`);
      const klein = await ueberstand(s), schub = Math.max(await ziehen(s, 0, 300), await ziehen(s, 0, -300));
      pruefe(`${wo}: kleinste Stufe füllt den Rahmen`, randOk(klein, schub), `${klein.toFixed(1)} ${schub.toFixed(1)}`);
      // Eine Stufe hinein: hier liegt der Rand außerhalb des Bildes und wird erst durch Schieben erreicht.
      await knopf(s, 'Hineinzoomen').click(); await ruhe(s);
      const nah = []; for (const dy of [350, 350, -350, -350, -350]) nah.push(await ziehen(s, 0, dy));
      pruefe(`${wo}: hineingezoomt endet das Schieben ebenso am Rand`, randOk(...nah) && Math.max(...nah) > -2, nah.map((x) => x.toFixed(1)).join(' '));
      const seitlich = Math.max(await ziehen(s, -170, 0), await ziehen(s, -170, 0), await ziehen(s, -170, 0));
      pruefe(`${wo}: seitlich läuft die Welt weiter, Nadeln bleiben`, randOk(seitlich) && (await leer(s)) < 0.01 && (await nadeln(s)).length > 0);
    };
    await fenster('Fenster');
    if (g !== 'desktop') {
      for (let i = 0; i < 2; i++) await knopf(s, 'Hineinzoomen').click();
      await ruhe(s);
      await ziehen(s, 0, 400);
      const k = await kneifen(s, 110, 20, 0.45);
      pruefe('Auch während des Kneifens am Rand bleibt die Welt im Rahmen', randOk(k), k.toFixed(1));
    }
    await bild(s, `rand-fenster-${g}`);
    await knopf(s, 'Karte im Vollbild').click(); await ruhe(s);
    await fenster('Vollbild');
    await bild(s, `rand-vollbild-${g}`);
    if (g !== 'desktop') {
      await knopf(s, 'Hineinzoomen').click(); await ruhe(s); await ziehen(s, 0, 500);
      const kv = await kneifen(s, 150, 25, 0.5);
      pruefe('Kneifen im Vollbild hält den Rand', randOk(kv), kv.toFixed(1));
    }
    // Größenwechsel mitten im Zoom: jedes Bild messen, nicht erst nach der Ruhe.
    const wechsel = [];
    for (const name of ['Vollbild verlassen', 'Karte im Vollbild', 'Vollbild verlassen', 'Karte im Vollbild']) {
      await knopf(s, 'Hineinzoomen').click(); await ruhe(s);
      wechsel.push(await s.evaluate(async (n) => {
        const k = document.querySelector('[data-testid="karte-web"]');
        const da = (l) => [...document.querySelectorAll(`[aria-label="${l}"]`)].filter((x) => x.offsetParent).pop();
        da('Herauszoomen').click();
        await new Promise((r) => setTimeout(r, 60));
        const mitten = !!k.querySelector('.leaflet-zoom-anim'); da(n).click();
        let max = -1e9, ohne = 0;
        for (const ende = performance.now() + 700; performance.now() < ende;) {
          await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
          const r = k.getBoundingClientRect(); let gemessen = 0;
          for (const t of k.querySelectorAll('img.leaflet-tile')) {
            const m = t.src.match(/\/(\d+)\/(\d+)\/(\d+)(\.png)?$/), b = t.getBoundingClientRect(); if (!m) continue; gemessen++;
            const oben = b.top - (m[4] ? +m[3] : +m[2]) * b.height; max = Math.max(max, oben - r.top, r.bottom - oben - 2 ** m[1] * b.height);
          }
          if (!gemessen) ohne++;
        }
        return { mitten, max, ohne };
      }, name));
      await ruhe(s);
    }
    // Fenster wächst, während der Finger am Weltrand zieht; danach zieht er weiter.
    const gross = s.viewportSize(), k0 = await karte(s).boundingBox(), zx = k0.x + 60, zy = k0.y + k0.height * 0.4;
    await s.setViewportSize({ width: gross.width, height: gross.height - 260 }); await ruhe(s);
    for (let i = 0; i < 6; i++) await knopf(s, 'Herauszoomen').click(); await ruhe(s);
    await s.mouse.move(zx, zy); await s.mouse.down(); await s.mouse.move(zx, zy - 60, { steps: 4 });
    await s.setViewportSize(gross); await s.waitForTimeout(250);
    const zug = []; for (const dy of [-120, -200, 80, 200]) { await s.mouse.move(zx, zy + dy, { steps: 3 }); zug.push(await ueberstand(s)); }
    await s.mouse.up(); await ruhe(s); zug.push(await ueberstand(s));
    pruefe('Fenster wächst mitten im Ziehen: der Rand hält', randOk(...zug), zug.map((x) => x.toFixed(1)).join(' '));
    pruefe('Vollbildwechsel mitten im Zoom: in keinem Bild Grau', wechsel.every((w) => w.mitten && w.ohne === 0 && randOk(w.max)), JSON.stringify(wechsel));
    return ctx;
  },
  async vollbild(g) {
    const [ctx, s] = await start(g);
    const vorher = await karte(s).boundingBox(), leiste = await id(s, 'ansicht-friendmap').boundingBox();
    pruefe('Im Fenster beginnt die Karte unter der Leiste', vorher.y >= leiste.y + leiste.height);
    await knopf(s, 'Karte im Vollbild').click(); await ruhe(s);
    const k = await karte(s).boundingBox();
    pruefe('Im Vollbild läuft sie bis ganz nach oben', k.y <= 0.5 && k.x < vorher.x && k.width > vorher.width, `y=${k.y}`);
    const l = await id(s, 'ansicht-friendmap').boundingBox(), plus = await knopf(s, 'Hineinzoomen').boundingBox();
    pruefe('Knöpfe liegen unter der Leiste, nicht dahinter', plus.y >= l.y + l.height, `${plus.y} ≥ ${l.y + l.height}`);
    await bild(s, `vollbild-${g}`);
    await id(s, 'ansicht-chats').click();
    pruefe('Die Leiste bleibt bedienbar', await warteAuf(async () => (await karte(s).count()) === 0 || !(await karte(s).isVisible())));
    // Wegwechseln mitten in Zoom und Schwenk: die Karte darf dabei nichts werfen (pageerror-Prüfung am Ende).
    for (const n of [30, 120, 220]) {
      await id(s, 'ansicht-friendmap').click(); await knopf(s, 'Hineinzoomen').waitFor(); await ruhe(s);
      await s.evaluate(async (ms) => { [...document.querySelectorAll('[aria-label="Hineinzoomen"]')].filter((x) => x.offsetParent).pop().click(); await new Promise((r) => setTimeout(r, ms)); document.querySelector('[data-testid="ansicht-chats"]').click(); }, n);
      await s.waitForTimeout(450);
    }
    pruefe('Nach drei Abbrüchen mitten im Zoom kein Fehler', ctx.protokoll.fehler.length === 0, ctx.protokoll.fehler.join(' | ').slice(0, 300));
    await id(s, 'ansicht-friendmap').click(); await ruhe(s);
    await knopf(s, 'Karte im Vollbild').click(); await knopf(s, 'Vollbild verlassen').click(); await ruhe(s);
    const danach = await karte(s).boundingBox();
    pruefe('Zurück im Fenster steht sie wie vorher', Math.abs(danach.y - vorher.y) < 1 && Math.abs(danach.height - vorher.height) < 1);
    return ctx;
  },
  async nadeln(g) {
    await sql(`delete from kontakt_bilder where owner_id='${ICH}'`);
    await sql(`insert into kontakt_bilder(owner_id,kontakt_id,media_url) values ('${ICH}','${ANNA}','${A.SUPABASE}/storage/v1/object/public/media/avatars/m23-11.png')`);
    try {
      const [ctx, s] = await start(g);
      await id(s, 'friendmap-liste').getByText('Anna Schmidt').click(); await ruhe(s);
      const da = await nadel(s, 'Anna Schmidt').count();
      pruefe('Tipp auf den Kontakt zoomt zu ihm, die Karte springt nicht zurück', da === 1 && (await stufe(s)) > 15.5, `Stufe ${(await stufe(s)).toFixed(1)}`);
      const k = await karte(s).boundingBox(), n = await nadel(s, 'Anna Schmidt').locator('.karte-bild').first().boundingBox();
      pruefe('Anna steht in der Mitte', Math.abs(n.x + n.width / 2 - k.x - k.width / 2) < 4 && Math.abs(n.y + n.height / 2 - k.y - k.height / 2) < 4);
      const foto = await nadel(s, 'Anna Schmidt').locator('img').evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false);
      const quelle = () => nadel(s, 'Anna Schmidt').locator('img').evaluateAll((l) => l.map((i) => i.src).join());
      pruefe('Mein eigenes Kontaktbild steckt in der Nadel, nicht das Profilbild', foto && /\/m23-11\.png/.test(await quelle()), await quelle());
      const name = await nadel(s, 'Anna Schmidt').locator('.karte-name').innerText();
      pruefe('Darunter stehen Name und Alter des Orts', name === 'Anna Schmidt\nvor 5 Min.', JSON.stringify(name));
      await bild(s, `nadel-${g}`);
      await s.waitForTimeout(3000);
      pruefe('Drei Sekunden später steht der Ausschnitt noch', (await stufe(s)) > 15.5 && (await nadel(s, 'Anna Schmidt').count()) === 1);
      // Neu unterschriebene Adresse, dann Ausfall: dieselbe Nadel, das Foto bleibt durchgehend stehen.
      const wechsel = await s.evaluate(async () => {
        const L = window.L, K = window.__karteTest;
        const kasten = document.createElement('div'); kasten.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px;z-index:9'; document.body.appendChild(kasten);
        const g = K.erstellen(L, kasten, { start: { lat: 50, lng: 10, zoom: 6 }, stil: { url: '/leer/{z}/{x}/{y}.png', quelle: '', maxZoom: 19 }, personen: true }, () => {});
        const setze = (bild, wer = '') => g.nadelnSetzen([{ id: 'a', name: 'Anna', lat: 50, lng: 10, bild, initialen: 'A' }], wer, null);
        const warte = (ms) => new Promise((r) => setTimeout(r, ms));
        const adresse = window.__bild; setze(adresse + '?t=1'); await warte(500);
        const n = kasten.querySelector('.karte-nadel'); n.focus(); let luecke = 0, bilder = 0;
        const zaehler = setInterval(() => { bilder++; if (!kasten.querySelector('.karte-nadel img')?.complete) luecke++; }, 4);
        setze(adresse + '?t=2', 'a'); await warte(600); const zwei = kasten.querySelector('.karte-nadel img').src;
        setze(adresse + '?t=kaputt', 'a'); await warte(400); clearInterval(zaehler);
        const r = { gleiche: kasten.querySelector('.karte-nadel') === n, fokus: document.activeElement === n, zwei: /t=2$/.test(zwei), nochDa: !!kasten.querySelector('.karte-nadel img'), luecke, bilder };
        setze(adresse.replace('m23-11', 'm23-11-fehlt') + '?t=kaputt'); await warte(300);
        r.andere = !kasten.querySelector('.karte-nadel img'); g.entfernen(); kasten.remove(); return r;
      });
      pruefe('Neue Unterschrift: Nadel, Fokus und Foto bleiben ohne Lücke', wechsel.gleiche && wechsel.fokus && wechsel.zwei && wechsel.nochDa && wechsel.luecke === 0 && wechsel.bilder > 50, JSON.stringify(wechsel));
      pruefe('Ein anderes Foto, das nicht lädt, macht Platz für die Initialen', wechsel.andere);
      await id(s, 'friendmap-liste').getByText('Elif Yilmaz').click(); await ruhe(s);
      const elif = nadel(s, 'Elif Yilmaz');
      pruefe('Ohne Bild stehen die Initialen', (await elif.count()) === 1 && (await elif.locator('img').count()) === 0 && (await elif.locator('.karte-bild').first().innerText()) === 'EY');
      return ctx;
    } finally { await sql(`delete from kontakt_bilder where owner_id='${ICH}'`); }
  },
  async stapel(g) {
    const [ctx, s] = await start(g);
    for (let i = 0; i < 6; i++) await knopf(s, 'Herauszoomen').click();
    await ruhe(s);
    const klein = await nadeln(s);
    pruefe('Herausgezoomt: ein Stapel „… und N weitere“', klein.length === 1 && /^\S.* und \d+ weitere$/.test(klein[0]), klein.join(' | '));
    pruefe('Höchstens drei Bilder im Stapel', (await karte(s).locator('.karte-stapel .karte-bild').count()) === 3);
    await bild(s, `stapel-${g}`);
    const vorher = await stufe(s);
    await karte(s).locator('.karte-stapel').first().click(); await ruhe(s);
    const danach = await nadeln(s);
    pruefe('Antippen zoomt hinein und trennt', (await stufe(s)) > vorher && danach.length > 1, `${vorher.toFixed(1)} → ${(await stufe(s)).toFixed(1)}: ${danach.join(' | ')}`);
    await bild(s, `stapel-getrennt-${g}`);
    await id(s, 'friendmap-liste').getByText('Clara Weber').click(); await ruhe(s);
    const fleck = nadel(s, 'Clara und 1 weitere');
    pruefe('Clara und David am selben Ort bleiben ein Stapel, Clara vorn', (await fleck.count()) === 1, (await nadeln(s)).join(' | '));
    await fleck.click();
    pruefe('Untrennbar: die Liste geht auf', await warteAuf(() => text(s, '2 Personen an diesem Ort').isVisible().catch(() => false)));
    await s.waitForTimeout(500); await bild(s, `stapel-liste-${g}`);
    await text(s, 'David König').click(); await ruhe(s);
    for (const [taste, name] of [['Enter', 'Enter'], [' ', 'Leertaste']]) {
      await nadel(s, 'David und 1 weitere').focus(); await s.keyboard.press(taste === ' ' ? 'Space' : taste);
      pruefe(`${name} auf dem Stapel öffnet die Liste`, await warteAuf(() => text(s, '2 Personen an diesem Ort').isVisible().catch(() => false), 4000));
      await text(s, 'David König').click(); await ruhe(s);
    }
    pruefe('David gewählt: er steht vorn', await warteAuf(async () => (await nadel(s, 'David und 1 weitere').count()) === 1, 4000), (await nadeln(s)).join(' | '));
    return ctx;
  },
  async bedienung(g) {
    const [ctx, s] = await start(g);
    const lage = async () => { const k = await karte(s).boundingBox(); return JSON.stringify([k.x, k.y, k.width, k.height, await s.evaluate(() => window.scrollY + ',' + [...document.querySelectorAll('*')].reduce((n, e) => n + (e.closest('.am-karte') ? 0 : e.scrollTop), 0)), await s.evaluate(() => window.visualViewport.scale)]); };
    const vorher = await lage(), z0 = await stufe(s), k = await karte(s).boundingBox();
    const x = k.x + k.width * 0.25, y = k.y + k.height * 0.8;
    await ziehen(s, 0, -120); await ziehen(s, 0, 120);
    pruefe('Schieben bewegt die Seite nicht', (await lage()) === vorher);
    await s.mouse.move(x, y); await s.mouse.wheel(0, -400); await ruhe(s);
    const z1 = await stufe(s);
    pruefe('Mausrad zoomt die Karte, nicht die Seite', z1 > z0 && (await lage()) === vorher, `${z0.toFixed(1)} → ${z1.toFixed(1)}`);
    if (g === 'desktop') await s.mouse.dblclick(x, y); else { await s.touchscreen.tap(x, y); await s.waitForTimeout(90); await s.touchscreen.tap(x, y); }
    await ruhe(s); const z2 = await stufe(s);
    pruefe('Doppeltipp zoomt eine Stufe', z2 > z1 + 0.5 && (await lage()) === vorher, `${z1.toFixed(1)} → ${z2.toFixed(1)}`);
    if (g !== 'desktop') {
      await kneifen(s, 100, 30, 0.6); const z3 = await stufe(s);
      await kneifen(s, 30, 100, 0.6); const z4 = await stufe(s);
      pruefe('Zwei Finger zoomen hinaus und hinein, die Seite steht', z3 < z2 - 0.5 && z4 > z3 + 0.5 && (await lage()) === vorher, [z2, z3, z4].map((z) => z.toFixed(1)).join(' → '));
    }
    await knopf(s, 'Hineinzoomen').click(); await ruhe(s); await knopf(s, 'Herauszoomen').click(); await ruhe(s);
    pruefe('Knöpfe lassen die Seite stehen', (await lage()) === vorher);
    const spalte = async () => JSON.stringify(await Promise.all(['Hineinzoomen', 'Herauszoomen', 'Karte im Vollbild', /^Kartenansicht wählen/].map((n) => knopf(s, n).boundingBox())));
    const zu = await spalte();
    await knopf(s, /^Kartenansicht wählen/).click(); await text(s, 'Gelände').waitFor();
    pruefe('Das Ansichtsfenster verschiebt die Knöpfe nicht', (await spalte()) === zu);
    const f = await text(s, 'Gelände').boundingBox(), eb = await knopf(s, /^Kartenansicht wählen/).boundingBox();
    pruefe('Es steht links neben der Spalte, ganz in der Karte', f.x + f.width <= eb.x && f.y > k.y && f.y + f.height <= k.y + k.height);
    await bild(s, `ansichtsfenster-${g}`);
    for (const ansicht of ['Satellit', 'Gelände', 'Standard']) {
      if (!(await text(s, 'Satellit').count()) || ansicht !== 'Satellit') await knopf(s, /^Kartenansicht wählen/).click().catch(() => {});
      await s.getByLabel(ansicht, { exact: true }).filter({ visible: true }).last().click();
      pruefe(`Ansicht ${ansicht} gewählt`, await warteAuf(async () => (await knopf(s, `Kartenansicht wählen, gerade ${ansicht}`).count()) === 1, 4000));
    }
    const liste = id(s, 'friendmap-liste'), lb = await liste.boundingBox();
    pruefe('Unter der Karte bleibt Platz für die Liste', lb.height >= 150, `${Math.round(lb.height)} px`);
    await s.mouse.move(lb.x + 60, lb.y + 60); await s.mouse.wheel(0, 300); await s.waitForTimeout(300);
    pruefe('Die Liste scrollt, die Karte steht', JSON.stringify(await karte(s).boundingBox()) === JSON.stringify(k));
    return ctx;
  },
  /* Geteilter Bildschirm, flaches Fenster: Knöpfe nebeneinander, nichts abgeschnitten. */
  async flach(g) {
    const [ctx, s] = await start(g);
    const breite = s.viewportSize().width;
    for (const h of [420, 340]) {
      await s.setViewportSize({ width: breite, height: h }); await s.waitForTimeout(500); await ruhe(s);
      const k = await karte(s).boundingBox(), drin = (b) => b.x >= k.x && b.y >= k.y && b.x + b.width <= k.x + k.width && b.y + b.height <= k.y + k.height;
      const kn = await Promise.all(['Hineinzoomen', 'Herauszoomen', 'Karte im Vollbild', /^Kartenansicht wählen/].map((n) => knopf(s, n).boundingBox()));
      await knopf(s, /^Kartenansicht wählen/).click(); await text(s, 'Gelände').waitFor();
      const fe = await Promise.all(['Standard', 'Satellit', 'Gelände'].map((n) => s.getByLabel(n, { exact: true }).filter({ visible: true }).last().boundingBox()));
      pruefe(`Fensterhöhe ${h}: alle Knöpfe und Ansichten ganz in der Karte`, kn.every(drin) && fe.every(drin), `Karte ${JSON.stringify(k)} Knöpfe ${kn.map(drin)} Ansichten ${fe.map((b) => drin(b) || JSON.stringify(b))}`);
      await bild(s, `flach-${h}-${g}`);
      await s.getByLabel('Standard', { exact: true }).filter({ visible: true }).last().click();
    }
    // Flachster Rahmen: ein Stapel zeigt nach dem Tipp Nadeln im Bild oder die Liste, nie eine leere Karte.
    const flachTest = await s.evaluate(async () => {
      const alle = [];
      for (const [name, b] of [['knapp', [50.0005, 10]], ['nebeneinander', [50, 10.02]], ['übereinander', [50.02, 10]], ['schräg', [50.01, 10.01]], ['weit', [54, 14]]]) {
        const kasten = document.createElement('div'); kasten.style.cssText = 'position:fixed;left:0;top:0;width:340px;height:120px;z-index:9'; document.body.appendChild(kasten);
        let liste = false;
        const g = window.__karteTest.erstellen(window.L, kasten, { start: { lat: 51, lng: 11, zoom: 2 }, stil: { url: '/leer/{z}/{x}/{y}.png', quelle: '', maxZoom: 19 }, personen: true }, (m) => { liste = m.type === 'stapel'; });
        g.nadelnSetzen([{ id: 'a', name: 'Anna', lat: 50, lng: 10 }, { id: 'b', name: 'Bob', lat: b[0], lng: b[1] }], '', null);
        kasten.querySelector('.karte-stapel').click(); await new Promise((r) => setTimeout(r, 700));
        const r = kasten.getBoundingClientRect(), ganz = (n) => { const q = n.getBoundingClientRect(); return q.x >= r.x && q.right <= r.right && q.y >= r.y && q.bottom <= r.bottom; };
        const drin = [...kasten.querySelectorAll('.karte-nadel')].filter((n) => ganz(n.querySelector('.karte-bild')) && ganz(n.querySelector('.karte-name'))).length;
        alle.push({ name, liste, drin }); g.entfernen(); kasten.remove();
      }
      // Zwei Finger aufgesetzt, nicht bewegt, Karte weg: am Dokument darf kein Lauscher bleiben.
      const an = new Set(), add = document.addEventListener, rem = document.removeEventListener;
      document.addEventListener = function (t, f, o) { if (/touch|pointer/.test(t)) an.add(t + '|' + f); return add.call(this, t, f, o); };
      document.removeEventListener = function (t, f, o) { an.delete(t + '|' + f); return rem.call(this, t, f, o); };
      const kasten = document.createElement('div'); kasten.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:300px'; document.body.appendChild(kasten);
      const g = window.__karteTest.erstellen(window.L, kasten, { start: { lat: 51, lng: 11, zoom: 4 }, stil: { url: '/leer/{z}/{x}/{y}.png', quelle: '', maxZoom: 19 }, personen: true }, () => {});
      const e = { type: 'touchstart', touches: [{ clientX: 100, clientY: 100 }, { clientX: 200, clientY: 200 }], preventDefault() {}, stopPropagation() {} };
      g.map.touchZoom._onTouchStart(e); const waehrend = an.size;
      g.entfernen(); kasten.remove(); document.addEventListener = add; document.removeEventListener = rem;
      return { alle, waehrend, danach: an.size };
    });
    pruefe('120 Punkte hoch: Tipp auf den Stapel zeigt ganze Nadeln samt Namen oder die Liste', flachTest.alle.every((a) => a.liste || a.drin === 2), JSON.stringify(flachTest.alle));
    pruefe('Abbau mit zwei ruhenden Fingern lässt keine Lauscher am Dokument', flachTest.waehrend > 0 && flachTest.danach === 0, `${flachTest.waehrend} → ${flachTest.danach}`);
    /* Der Baustein allein, für Augenblicke, die ein Finger nicht sicher trifft. */
    const augenblicke = await s.evaluate(async () => {
      const warte = (ms) => new Promise((r) => setTimeout(r, ms)), r = {}, fehler = [];
      const fang = (e) => fehler.push(e.message); window.addEventListener('error', fang);
      const neu = (h, zoom, max = 19) => {
        const k = document.createElement('div'); k.style.cssText = `position:fixed;left:0;top:0;width:340px;height:${h}px;z-index:9`; document.body.appendChild(k);
        return [k, window.__karteTest.erstellen(window.L, k, { start: { lat: 51, lng: 11, zoom }, stil: { url: '/leer/{z}/{x}/{y}.png', quelle: '', maxZoom: max }, personen: true }, () => {})];
      };
      const rand = (m) => { const o = m.project([85.0511287798, 0]).y - m.getPixelBounds().min.y, u = m.getPixelBounds().max.y - m.project([-85.0511287798, 0]).y; return Math.max(o, u); };
      { // Nachgleiten zum Weltrand, das Fenster wächst
        const [k, g] = neu(200, 2); g.map.panBy([0, 500], { animate: true, duration: 0.8 }); await warte(50);
        k.style.height = '400px'; g.groesse(); r.gleiten = rand(g.map); for (let i = 0; i < 12; i++) { await warte(50); r.gleiten = Math.max(r.gleiten, rand(g.map)); } g.entfernen(); k.remove();
      }
      { // Gelände (bis 17) mitten im Zoom von 18 auf 19
        const [k, g] = neu(300, 18); g.zoomEin(); await warte(80); r.mitten = g.map._animatingZoom;
        g.stilSetzen({ url: '/leer2/{z}/{x}/{y}.png', quelle: '', maxZoom: 17 }); await warte(500); r.stufe = g.map.getZoom(); g.entfernen(); k.remove();
      }
      { // Mausrad, dann sofort weg; Wischen, loslassen, sofort weg
        const [k, g] = neu(300, 5); k.dispatchEvent(new WheelEvent('wheel', { deltaY: -200, clientX: 50, clientY: 50, bubbles: true })); g.entfernen(); k.remove();
        const [k2, g2] = neu(300, 5); const maus = (n, y, ziel) => ziel.dispatchEvent(new MouseEvent(n, { clientX: 100, clientY: y, button: 0, buttons: 1, bubbles: true }));
        maus('mousedown', 50, k2.querySelector('.leaflet-map-pane')); for (let y = 60; y < 200; y += 20) { maus('mousemove', y, k2.querySelector('.leaflet-map-pane')); await warte(12); } maus('mouseup', 200, k2.querySelector('.leaflet-map-pane')); g2.entfernen(); k2.remove();
      }
      { // Enter trennt den Stapel: der Fokus geht zur Nadel mit Anna
        const [k, g] = neu(300, 4); g.nadelnSetzen([{ id: 'a', name: 'Anna', lat: 50, lng: 10 }, { id: 'b', name: 'Bob', lat: 51, lng: 12 }], '', null);
        const n = k.querySelector('.karte-stapel'); n.focus(); n.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await warte(700);
        r.fokus = document.activeElement?.getAttribute('aria-label'); g.entfernen(); k.remove();
      }
      { // iOS-WebView: Berührungen, dazu nur Klicks mit pointerType „mouse“, kein dblclick
        const [k, g] = neu(300, 5), z = [g.map.getZoom()];
        const tipp = async (x) => { const t = [{ clientX: x, clientY: 80 }]; for (const [n, l] of [['touchstart', t], ['touchend', []]]) { const e = new Event(n, { bubbles: true }); e.touches = l; e.changedTouches = t; k.dispatchEvent(e); await warte(30); } k.dispatchEvent(new PointerEvent('click', { detail: 1, pointerType: 'mouse', clientX: x, clientY: 80, bubbles: true })); };
        await tipp(80); await warte(100); await tipp(82); await warte(700); z.push(g.map.getZoom());
        await tipp(80); await warte(600); await tipp(80); await warte(500); z.push(g.map.getZoom());
        await tipp(80); await warte(60); await tipp(220); await warte(700); z.push(g.map.getZoom()); r.doppel = z.map((x) => Math.round(x * 10) / 10).join(); g.entfernen(); k.remove();
      }
      await warte(400); window.removeEventListener('error', fang); r.fehler = fehler; return r;
    });
    pruefe('Fenster wächst beim Nachgleiten: der Rand hält', augenblicke.gleiten <= 1.5, String(augenblicke.gleiten));
    pruefe('Gelände mitten im Zoom gewählt: höchstens Stufe 17', augenblicke.mitten && augenblicke.stufe <= 17, JSON.stringify(augenblicke));
    pruefe('Abbau direkt nach Mausrad und nach schnellem Wischen wirft nichts', augenblicke.fehler.length === 0, augenblicke.fehler.join(' | '));
    pruefe('Enter trennt den Stapel, der Fokus steht auf der Nadel des Vordersten', augenblicke.fokus === 'Anna', String(augenblicke.fokus));
    pruefe('Doppeltipp wie in der iOS-WebView: genau eine Stufe; zu langsam oder zu weit auseinander: keine', augenblicke.doppel === '5,6,6,6', augenblicke.doppel);
    // Karte lädt noch (Leaflet kommt spät), der Kontakt wird schon angetippt.
    await s.setViewportSize({ width: breite, height: 844 });
    await ctx.route('**/lib/leaflet-1.9.4/leaflet.js', async (r) => { await new Promise((w) => setTimeout(w, 3000)); return r.fallback(); });
    await s.reload({ waitUntil: 'domcontentloaded' }); await id(s, 'bereich-messenger').waitFor({ timeout: 20000 }); await A.bereich(s, 'messenger', 'friendmap');
    await id(s, 'friendmap-liste').getByText('Elif Yilmaz').click();
    const vorDemAufbau = (await karte(s).locator('.karte-nadel').count()) === 0;
    await karte(s).locator('.karte-nadel').first().waitFor(); await ruhe(s); await ruhe(s);
    pruefe('Tipp vor dem Aufbau der Karte wird nachgeholt', vorDemAufbau && (await stufe(s)) > 15.5 && (await nadel(s, 'Elif Yilmaz').count()) === 1, `vorher ${vorDemAufbau}, Stufe ${(await stufe(s)).toFixed(1)}`);
    return ctx;
  },
  /* Dieselbe Komponente für Orte (Explorer): Punkt mit Schild, keine Profilbilder, kein Stapel. */
  async orte(g) {
    const [ctx, s] = await start(g);
    await A.bereich(s, 'videos', 'search');
    await s.locator('input').filter({ visible: true }).first().fill('Hamburger Hafen');
    await s.waitForTimeout(800);
    // Die Trefferliste baut sich beim Laden noch um; ein Tipp in diesem Augenblick geht ins Leere.
    for (let i = 0; i < 3 && !(await knopf(s, 'Karte öffnen').isVisible().catch(() => false)); i++) {
      await s.getByText('Hamburger Hafen').filter({ visible: true }).last().click().catch(() => {});
      await knopf(s, 'Karte öffnen').waitFor({ timeout: 4000 }).catch(() => {});
    }
    await knopf(s, 'Karte öffnen').waitFor(); await ruhe(s);
    const schild = () => karte(s).locator('.pin-label').allInnerTexts();
    pruefe('Vorschau zeigt den Ort mit Schild und ohne Knöpfe', (await schild()).join() === 'Hamburger Hafen' && (await s.getByLabel('Hineinzoomen').filter({ visible: true }).count()) === 0);
    await knopf(s, 'Karte öffnen').click(); await knopf(s, 'Hineinzoomen').waitFor(); await ruhe(s);
    pruefe('Kartenansicht: Punkte statt Profilbilder, Ort beschriftet', (await schild()).join() === 'Hamburger Hafen' && (await karte(s).locator('path.leaflet-interactive').count()) > 1 && (await karte(s).locator('.karte-nadel').count()) === 0);
    await bild(s, `orte-${g}`);
    await s.getByLabel(/ auf der Karte zeigen$/).filter({ visible: true }).nth(1).click(); await ruhe(s);
    pruefe('Tipp auf einen anderen Ort zoomt dorthin', (await stufe(s)) > 15.5, (await stufe(s)).toFixed(1));
    return ctx;
  },
  /* F-01 (M23-11.8): der Weg zu den ausgewählten Kontakten, bis in die Datenbank und zurück. */
  async ausgewaehlte(g) {
    const stand = () => sql(`select to_jsonb(v) z from visibility_settings v where user_id='${ICH}' and bereich='standort'`);
    const personen = () => sql(`select to_jsonb(v) z from visibility_exceptions v where user_id='${ICH}' and bereich='standort'`);
    const alt = await stand(), altP = await personen();
    const zurueck = async () => {
      await sql(`delete from visibility_exceptions where user_id='${ICH}' and bereich='standort'`);
      await sql(`delete from visibility_settings where user_id='${ICH}' and bereich='standort'`);
      for (const [t, z] of [...alt.map((r) => ['visibility_settings', r.z]), ...altP.map((r) => ['visibility_exceptions', r.z])]) await sql(`insert into ${t} select * from jsonb_populate_record(null::${t}, '${JSON.stringify(z).replace(/'/g, "''")}'::jsonb)`);
    };
    try {
      const [ctx, s] = await start(g);
      await text(s, 'Sichtbar für').click();
      await id(s, 'stufe-niemand_bis_auf').click();
      await s.getByPlaceholder('Kontakt suchen …').filter({ visible: true }).fill('Anna Schmidt');
      await s.getByText('Anna Schmidt', { exact: true }).filter({ visible: true }).last().click();
      pruefe('Auswahl steht in der Datenbank', await warteAuf(async () => (await personen()).some((r) => JSON.stringify(r.z).includes(ANNA)), 15000), JSON.stringify(await personen()));
      await s.reload({ waitUntil: 'domcontentloaded' }); await id(s, 'bereich-messenger').waitFor({ timeout: 20000 });
      await A.bereich(s, 'messenger', 'friendmap');
      const link = id(s, 'friendmap-ausgewaehlte');
      await link.waitFor(); await link.scrollIntoViewIfNeeded(); await bild(s, `ausgewaehlte-link-${g}`); await link.click();
      pruefe('„Ausgewählte Kontakte bearbeiten“ öffnet die Personenliste mit der Auswahl', await warteAuf(() => text(s, /Nur diese Personen\s+·\s+1/).isVisible().catch(() => false)));
      await s.waitForTimeout(500); await bild(s, `ausgewaehlte-blatt-${g}`);
      return ctx;
    } finally { await zurueck(); }
  },
};
A.GROESSEN.klein = { viewport: { width: 375, height: 667 }, hasTouch: true, isMobile: true };
A.laufen(GRUPPEN);
