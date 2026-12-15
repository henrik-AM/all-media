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
async function mit(fn, { breite = 390, hoehe = 844 } = {}) {
  const b = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 20000 });
  const ctx = b.contexts()[0];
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
  try { await fn(p, ctx, log); console.log('--- Konsole/Netz ---\n' + log.filter(z => !/font-size|GL Driver|WOFF/.test(z)).slice(0, 40).join('\n')); process.exit(0); }
  catch (e) { console.error('ABBRUCH', e.message.slice(0, 400)); console.log(log.slice(0, 40).join('\n')); process.exit(1); }
}
module.exports = { mit, env, WT, BILDER: __dirname + '/bilder' };
