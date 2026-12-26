/**
 * Prüfadapter für die Expo-Website (Paket E, 21.12.2026).
 *
 * Gegenstück zu _konto.js/_kennungen.js/_warten.js der alten Website: Die alten Läufe
 * hängen an window.Anmeldung, #ids und .klassen aus web/public. Hier zählen nur testIDs
 * der App (auf dem Web `data-testid`) und das, was ein Mensch sieht.
 *
 * Start aus dem Worktree, gegen die lokale Supabase:
 *   ALL_MEDIA_EXPO_WEB=1 scripts/lokale-supabase/pruefen-lokal.sh -- node test/expo-web-abnahme.cjs
 * app/dist muss gegen dieselbe Supabase gebaut sein; sonst bricht starten() ab.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { resolve, join } = require('node:path');
const { chromium } = require('playwright-core');
const { konten } = require('./_kontenpool');
const { TESTKONTO_PASS, PRUEFKONTO_PASS } = require('./_testpasswoerter');

const WURZEL = resolve(__dirname, '../..');
const BASIS = (process.env.BASIS || 'http://localhost:3200').replace(/\/$/, '');
const SUPABASE = process.env.SUPABASE_URL;
const EDGE_PORT = Number(process.env.EDGE_PORT || 54397);
const POOL = konten();
const KONTO = {
  pruef: { email: POOL.pruef, passwort: PRUEFKONTO_PASS, id: POOL.pruefId, handle: POOL.pruefHandle },
  partner: { email: POOL.partner, passwort: TESTKONTO_PASS, id: POOL.partnerId, handle: POOL.partnerHandle },
};
const GROESSEN = {
  handy: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
  desktop: { viewport: { width: 1440, height: 900 } },
};
const BILD = fs.readFileSync(join(__dirname, '_testbild.png'));

let browser, deno, zu = false;
const BILDER = process.env.BILDER || join(WURZEL, 'pruefstand/expo-web');
async function starten() {
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(SUPABASE || '')) throw new Error('Nur gegen die lokale Supabase (pruefen-lokal.sh).');
  const js = join(WURZEL, 'app/dist/_expo/static/js/web');
  if (!fs.readdirSync(js).some((d) => fs.readFileSync(join(js, d), 'utf8').includes(SUPABASE))) {
    throw new Error('app/dist ist nicht gegen ' + SUPABASE + ' gebaut.');
  }
  const seite = await (await fetch(BASIS)).text();
  if (!seite.includes('/_expo/static/')) throw new Error(BASIS + ' liefert nicht die Expo-Website (ALL_MEDIA_EXPO_WEB=1 fehlt).');
  // Die Edge Function läuft echt unter Deno; lokal fehlt nur der Bunny-Schlüssel.
  deno = spawn('deno', ['eval', `const s = Deno.serve; Deno.serve = (h) => s({ hostname: '127.0.0.1', port: ${EDGE_PORT} }, h);
    await import('./supabase/functions/medien-unterschreiben/index.ts');`], {
    cwd: WURZEL, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, BUNNY_TOKEN_KEY: 'offline', MEDIEN_WEB_TEST_ORIGIN: BASIS },
  });
  await new Promise((ok, fail) => {
    const uhr = setTimeout(() => fail(new Error('Edge Function startet nicht')), 20000);
    deno.on('exit', (code) => fail(new Error('Edge Function beendet: ' + code)));
    for (const strom of [deno.stdout, deno.stderr]) strom.on('data', (d) => { if (/Listening/.test(d)) { clearTimeout(uhr); ok(); } });
  });
  browser = await chromium.launch({ args: ['--disable-background-networking', ...(process.env.CHROME_ARGS || '').split(' ').filter(Boolean)] });
}
const schliessen = () => Promise.all(browser.contexts().map((c) => c.close().catch(() => {})));
/** Bild jeder offenen Seite, dazu Adresse und sichtbare testIDs. */
async function bilder(name) {
  fs.mkdirSync(BILDER, { recursive: true }); let nr = 0;
  for (const c of browser.contexts()) for (const s of c.pages()) {
    const datei = join(BILDER, `${name}-${++nr}.png`);
    await s.screenshot({ path: datei, timeout: 5000 }).catch(() => {});
    const ids = await s.locator('[data-testid]').filter({ visible: true }).evaluateAll((e) => [...new Set(e.map((x) => x.dataset.testid))].slice(0, 40)).catch(() => []);
    console.log(`       Bild ${datei}\n       ${s.url()}\n       sichtbar: ${ids.join(' ')}`);
  }
}
async function beenden() { zu = true; await browser?.close().catch(() => {}); deno?.removeAllListeners('exit'); deno?.kill(); }

/** Browserfenster mit örtlichem Turnstile-Ersatz und ohne Cloud-Medien. */
async function fenster(groesse = 'handy', optionen = {}) {
  const ctx = await browser.newContext({ ...GROESSEN[groesse], serviceWorkers: 'block', acceptDownloads: true, locale: 'de-DE', ...optionen });
  ctx.setDefaultTimeout(12000);
  ctx.protokoll = { anfragen: [], fehler: [], csp: [], fremd: [] };
  await ctx.route((url) => !url.href.startsWith(BASIS) && !url.href.startsWith(SUPABASE), (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === 'challenges.cloudflare.com') return route.fulfill({ contentType: 'application/javascript',
      body: "window.turnstile={render:(el,o)=>{setTimeout(()=>o.callback('lokal-turnstile'),0);return 'x'},remove(){},reset(){},execute(){}}" });
    if (url.hostname === 'medien.all-media.app') return route.fulfill({ body: BILD, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': BASIS } });
    if (url.hostname === 'api.pwnedpasswords.com') return route.fulfill({ contentType: 'text/plain', body: '' });
    ctx.protokoll.fremd.push(url.origin);
    return route.abort();
  });
  await ctx.route('**/functions/v1/medien-unterschreiben', async (route) => {
    const a = route.request();
    const antwort = await fetch(`http://127.0.0.1:${EDGE_PORT}/medien-unterschreiben`, { method: a.method(),
      headers: { ...a.headers(), origin: BASIS }, body: a.method() === 'POST' ? a.postData() : undefined })
      .catch((e) => { if (zu) return null; throw e; }); // Beim Beenden noch offene Anfrage: kein Fehler des Laufs.
    if (!antwort) return;
    return route.fulfill({ status: antwort.status, headers: Object.fromEntries(antwort.headers), body: Buffer.from(await antwort.arrayBuffer()) });
  });
  ctx.on('request', (r) => ctx.protokoll.anfragen.push({ url: r.url(), method: r.method(), body: r.postData()?.slice(0, 2000) }));
  ctx.on('page', (s) => {
    s.on('pageerror', (e) => ctx.protokoll.fehler.push(e.message));
    s.on('console', (m) => { /* Leaflet und Songbilder kommen fest von all-media.app, lokal eine fremde Herkunft: dort prüft sie expo-web-turnstile.cjs */ if (/Content Security Policy/.test(m.text()) && !/'https:\/\/all-media\.app\/(lib|sounds)\//.test(m.text())) ctx.protokoll.csp.push(m.text().slice(0, 300)); });
  });
  return ctx;
}

/** Nur Sichtbares: react-native-web hält verdeckte Ansichten im Baum. */
const id = (seite, name) => seite.getByTestId(name).filter({ visible: true }).last();
const idBeginn = (seite, anfang) => seite.locator(`[data-testid^="${anfang}"]`).filter({ visible: true });
const text = (seite, wert, exact = true) => seite.getByText(wert, { exact }).filter({ visible: true }).last();

const angemeldet = (seite) => id(seite, 'bereich-messenger').waitFor({ timeout: 20000 });
async function anmelden(seite, konto = KONTO.pruef, { oeffnen = true, pfad = '/', fertig = 'bereich-messenger' } = {}) {
  if (oeffnen) await seite.goto(BASIS + pfad, { waitUntil: 'domcontentloaded' });
  await id(seite, 'anmelden-weg-email').click();
  await id(seite, 'anmelden-email').fill(konto.email);
  await id(seite, 'anmelden-passwort').fill(konto.passwort);
  await id(seite, 'anmelden-absenden').click();
  // Ein geteilter Link landet ohne Tableiste direkt am Ziel.
  await id(seite, fertig).waitFor({ timeout: 20000 });
}
async function bereich(seite, name, ansicht) {
  await id(seite, 'bereich-' + name).click();
  if (ansicht) await id(seite, 'ansicht-' + ansicht).click();
}
async function chatOeffnen(seite, name) {
  await idBeginn(seite, 'chat-').filter({ hasText: name }).first().click();
  await id(seite, 'chat-eingabe').waitFor();
}
/** Welches Konto ist aktiv? Aus der gespeicherten Sitzung, nicht aus der Anzeige. */
const aktivesKonto = (seite) => seite.evaluate(() => JSON.parse(localStorage.getItem('all-media-sitzung') || 'null')?.user?.id ?? null);

const sql = async (s) => { const r = await require('./_aufraeumen').frage(s); if (!Array.isArray(r)) throw new Error('SQL: ' + JSON.stringify(r).slice(0, 200)); return r; };
let gut = 0, alle = 0;
const pruefe = (name, wahr, zusatz = '') => { alle++; if (wahr) gut++; console.log(`  ${wahr ? 'OK  ' : 'FEHL'} ${name}${!wahr && zusatz ? '  — ' + zusatz : ''}`); };
const warteAuf = async (f, ms = 12000) => { const ende = Date.now() + ms; for (;;) { const w = await f(); if (w || Date.now() > ende) return w; await new Promise((r) => setTimeout(r, 150)); } };

/** Fährt die Gruppen je Fenstergröße. Eine Gruppe liefert ihren Browserkontext zurück. */
async function laufen(gruppen) {
  try {
    const wahl = (process.env.NUR || Object.keys(gruppen).join(',')).split(',');
    const fehlt = wahl.filter((n) => !gruppen[n]); if (fehlt.length) throw new Error('Unbekannte Gruppe: ' + fehlt);
    await starten();
    for (const g of (process.env.GROESSE || 'handy,desktop').split(',')) for (const n of wahl) {
      console.log(`\n${n} · ${g}`); const start = Date.now();
      try {
        const ctx = await gruppen[n](g);
        pruefe('Keine ungefangenen Fehler und keine CSP-Sperren', !ctx.protokoll.fehler.length && !ctx.protokoll.csp.length, [...ctx.protokoll.fehler, ...ctx.protokoll.csp].slice(0, 3).join(' | ').slice(0, 500));
      } catch (e) { pruefe(`${n} läuft durch`, false, String(e.message).split('\n').slice(0, 4).join(' ')); await bilder(`${n}-${g}`); }
      finally { await schliessen(); }
      console.log(`  (${((Date.now() - start) / 1000).toFixed(1)} s)`);
    }
    console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`); process.exitCode = alle && gut === alle ? 0 : 1;
  } catch (e) { console.error('ABBRUCH', e.message); process.exitCode = 2; }
  await beenden(); setTimeout(() => process.exit(), 500).unref();
}

/** Karte offline: Leaflet aus node-seitigem Bestand (wie live von derselben Herkunft), leere Kacheln. */
async function karteOertlich(ctx) {
  await ctx.route((u) => u.href.startsWith(BASIS) && u.pathname.endsWith('.js') && !u.pathname.startsWith('/lib/'), async (r) => {
    const a = await r.fetch(), t = await a.text();
    return r.fulfill({ status: a.status(), contentType: 'application/javascript', body: t.replace(/(`\$\{[^}]{1,60}\}|[\w$.]{1,40}\+")(?=\/lib\/leaflet-1\.9\.4\/)/g, (m) => (m[0] === '`' ? '`' : '"') + BASIS) });
  });
  await ctx.route('**/lib/leaflet-1.9.4/**', (r) => {
    const datei = join(WURZEL, 'web/public/lib/leaflet-1.9.4', r.request().url().split('/').pop());
    return r.fulfill({ path: datei, contentType: datei.endsWith('.css') ? 'text/css' : 'application/javascript' });
  });
  await ctx.route(/tile\.openstreetmap\.org|arcgisonline\.com|opentopomap\.org/, (r) => r.fulfill({ body: BILD, contentType: 'image/png' }));
}

module.exports = { BASIS, SUPABASE, WURZEL, BILD, KONTO, GROESSEN, starten, schliessen, bilder, sql, pruefe, warteAuf, laufen, beenden, fenster, id, idBeginn, text,
  karteOertlich, angemeldet, anmelden, bereich, chatOeffnen, aktivesKonto };
