// Prüfhilfe Paket B Teil 2: an laufendes Chrome (CDP 9333) hängen und app/dist unter https://all-media.app ausliefern.
// Gleiche Herkunft wie Teil 1 nachgestellt: nur statische Dateien ersetzt; /api, /captcha und /lib (Leaflet) gehen live durch.
// Neu: das ausgelieferte HTML trägt die Live-CSP der Website, damit CSP-Verstöße im Bild/Log auffallen.
const fs = require('fs'), path = require('path');
const WT = process.env.WT || path.resolve(__dirname, '../..');
const DIST = WT + '/app/dist';
const { chromium } = require(WT + '/app/node_modules/playwright-core');
const env = Object.fromEntries(fs.readFileSync(WT + '/app/.env.local', 'utf8').split('\n').filter(z => /^[A-Z_]+=/.test(z)).map(z => [z.split('=')[0], z.slice(z.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const typ = { '.js': 'application/javascript', '.html': 'text/html', '.ico': 'image/x-icon', '.png': 'image/png', '.ttf': 'font/ttf', '.json': 'application/json', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.jpg': 'image/jpeg', '.css': 'text/css' };
let CSP = null;
async function liveCsp() {
  if (CSP) return CSP;
  const r = await fetch('https://all-media.app/', { method: 'HEAD' });
  CSP = r.headers.get('content-security-policy');
  return CSP;
}
// Headless: Sitzung per tokenHolen (Admin-Schlüssel bleibt in Node) in den localStorage legen – wie anmelden-headless.js.
async function headlessAnmelden(p) {
  const { tokenHolen } = require(WT + '/app/test/_anmelden');
  const t = await tokenHolen('all.media.prueflauf@web.de', env.AM_PRUEFKONTO_PASS);
  await p.goto('https://all-media.app/', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await p.evaluate(({ s, konto }) => {
    localStorage.setItem('sb-ijztosbjfybdgotpdixw-auth-token', JSON.stringify(s));
    localStorage.setItem('all-media.sitzung.v2', JSON.stringify({ konten: [konto], aktivId: konto.id }));
  }, { s: { ...t, expires_at: Math.floor(Date.now() / 1000) + (t.expires_in || 3600) },
       konto: { id: t.user.id, email: t.user.email, profile: { id: t.user.id, name: 'Henrik Prüfname', handle: 'prueflauf' } } });
}
async function mit(fn, { breite = 390, hoehe = 844 } = {}) {
  // HEADLESS=1: eigenes Headless-Chromium mit demselben Profil (Anmeldung liegt im localStorage).
  // Nötig seit 15.12. nachmittags: das sichtbare Chrome lud keine Seite mehr (auch example.org nicht).
  const HEADLESS = process.env.CDP ? '' : '1';
  const PROFIL = process.env.PROFIL || __dirname + '/../../../paket-b2-profil';
  const ctx = HEADLESS
    ? await chromium.launchPersistentContext(PROFIL, { headless: true, viewport: { width: breite, height: hoehe }, permissions: ['camera', 'microphone'], args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] })
    : (await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 20000 })).contexts()[0];
  const csp = await liveCsp();
  await ctx.unroute(/^https:\/\/all-media\.app\//).catch(() => {});
  await ctx.route(/^https:\/\/all-media\.app\//, async (route) => {
    const u = new URL(route.request().url());
    if (/^\/(api|captcha|lib)\//.test(u.pathname) || u.pathname === '/captcha') return route.continue();
    let datei = path.join(DIST, decodeURIComponent(u.pathname));
    if (!datei.startsWith(DIST) || !fs.existsSync(datei) || fs.statSync(datei).isDirectory()) datei = path.join(DIST, 'index.html');
    const kopf = { 'content-type': typ[path.extname(datei)] || 'application/octet-stream', 'cache-control': 'no-store' };
    if (datei.endsWith('.html') && csp && !process.env.OHNE_CSP) kopf['content-security-policy'] = csp;
    return route.fulfill({ status: 200, body: fs.readFileSync(datei), headers: kopf });
  });
  const p = ctx.pages().find(x => x.url().startsWith('https://all-media.app')) || ctx.pages()[0] || await ctx.newPage();
  await p.setViewportSize({ width: breite, height: hoehe });
  const log = [];
  p.on('console', m => { if (['error', 'warning'].includes(m.type())) log.push(m.type() + ': ' + m.text().slice(0, 240)); });
  p.on('pageerror', e => log.push('PAGEERROR ' + e.message.slice(0, 240)));
  p.on('requestfailed', r => log.push('NETZFEHLER ' + r.failure()?.errorText + ' ' + r.url().slice(0, 120)));
  if (HEADLESS) await headlessAnmelden(p);
  try { await fn(p, ctx, log); console.log('--- Konsole/Netz ---\n' + log.filter(z => !/font-size|GL Driver|WOFF/.test(z)).slice(0, 40).join('\n')); if (HEADLESS) await ctx.close(); process.exit(0); }
  catch (e) { console.error('ABBRUCH', e.message.slice(0, 400)); console.log(log.slice(0, 40).join('\n')); if (HEADLESS) await ctx.close().catch(() => {}); process.exit(1); }
}
module.exports = { mit, env, WT, BILDER: __dirname + '/bilder' };
