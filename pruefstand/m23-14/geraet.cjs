// Bedienung über testIDs, gleich auf iPhone (axe) und Android (adb). PLATTFORM=ios|android
const { execFileSync } = require('node:child_process');
const path = require('node:path'), fs = require('node:fs');
const ANDROID = process.env.PLATTFORM === 'android';
const SIM = process.env.IOS_ID || '5453D173-7080-4986-8A0D-B0765EDC1841';
const ADB = '/opt/homebrew/share/android-commandlinetools/platform-tools/adb', SERIAL = process.env.ANDROID_SERIE || 'emulator-5554';
const PORT = process.env.EXPO_PORT || 8131;
const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
const tue = (c, a, o = {}) => execFileSync(c, a, { timeout: 60000, encoding: 'utf8', maxBuffer: 5e7, stdio: ['ignore', 'pipe', 'ignore'], ...o });
const adb = (...a) => tue(ADB, ['-s', SERIAL, ...a]), axe = (...a) => tue('axe', [...a, '--udid', SIM]);
const B = ANDROID ? { b: 1080, h: 2400 } : { b: 402, h: 874 };
function elemente() {
  if (ANDROID) {
    adb('shell', 'uiautomator', 'dump', '/sdcard/ui.xml'); const xml = adb('shell', 'cat', '/sdcard/ui.xml');
    const w = (s, n) => (new RegExp(` ${n}="([^"]*)"`).exec(s)?.[1] ?? '').replace(/&#10;/g, '\n').replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
    return [...xml.matchAll(/<node [^>]*>/g)].map(([s]) => { const [x, y, r, u] = w(s, 'bounds').match(/-?\d+/g).map(Number); return { id: w(s, 'resource-id'), text: [w(s, 'content-desc'), w(s, 'text')].filter(Boolean).join(' | '), typ: w(s, 'class').split('.').pop(), an: w(s, 'enabled') === 'true', x, y, b: r - x, h: u - y }; });
  }
  const flach = []; const lauf = (xs) => { for (const k of xs) { const f = k.frame; if (f?.width > 0) flach.push({ id: k.AXUniqueId ?? '', text: [k.AXLabel, k.AXValue].filter(Boolean).join(' | '), typ: k.type, an: k.enabled !== false, x: f.x, y: f.y, b: f.width, h: f.height }); lauf(k.children ?? []); } };
  lauf(JSON.parse(axe('describe-ui'))); return flach;
}
const drin = (e) => e.b > 0 && e.y + e.h / 2 > 0 && e.y + e.h / 2 < B.h;
const passt = (w) => (typeof w === 'function' ? w : (e) => e.id === w);
async function finde(was, ms = 12000) { const ende = Date.now() + ms; do { let e; try { e = elemente().filter((x) => drin(x) && passt(was)(x)).pop(); } catch { /* Baum im Umbau */ } if (e) return e; await warte(300); } while (Date.now() < ende); return null; }
const punkt = (x, y) => (ANDROID ? adb('shell', 'input', 'tap', String(Math.round(x)), String(Math.round(y))) : axe('touch', '-x', String(Math.round(x)), '-y', String(Math.round(y)), '--down', '--up', '--delay', '0.12'));
async function tipp(was, ms) { const e = await finde(was, ms); if (!e) throw new Error(`fehlt: ${was}\n${liste()}`); punkt(e.x + e.b / 2, e.y + e.h / 2); await warte(700); return e; }
const mit = (t) => (e) => e.text === t, enthaelt = (t) => (e) => e.text.includes(t);
function wische(von, bis) { const a = [B.b / 2, B.h * von, B.b / 2, B.h * bis].map((n) => String(Math.round(n))); if (ANDROID) adb('shell', 'input', 'swipe', ...a, '700'); else axe('swipe', '--start-x', a[0], '--start-y', a[1], '--end-x', a[2], '--end-y', a[3], '--duration', '0.8'); }
/** Rollt, bis das Ziel weit genug im Bild steht. */
async function rolle(was, von = 0.75, bis = 0.45, mal = 10, unten = 0.93) { for (let i = 0; i < mal; i++) { const e = await finde(was, 800); if (e && e.y > B.h * 0.1 && e.y + e.h < B.h * unten) return e; wische(von, bis); await warte(700); } throw new Error(`nicht zu errollen: ${was}\n${liste()}`); }
const bild = (n) => { const d = path.join(process.env.BILD_ORDNER || __dirname, ANDROID ? 'android' : 'ios'); fs.mkdirSync(d, { recursive: true }); const f = path.join(d, n + '.png'); if (ANDROID) fs.writeFileSync(f, execFileSync(ADB, ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { maxBuffer: 5e7 })); else tue('xcrun', ['simctl', 'io', SIM, 'screenshot', f]); };
const liste = () => { try { return elemente().filter((e) => drin(e) && (e.text || e.id)).map((e) => `${e.typ} [${e.id}] ${e.text} @${Math.round(e.x)},${Math.round(e.y)}`).join('\n').slice(0, 5000); } catch (e) { return e.message; } };
/** Nur Kleinbuchstaben ohne y/z, Ziffern, Leerzeichen und Punkt: gleich auf US- und deutscher Belegung. */
const schreibe = async (t) => { if (ANDROID) adb('shell', 'input', 'text', t.replace(/ /g, '%s')); else await tasten(t); await warte(500); };
async function oeffnen() {
  const url = `exp://127.0.0.1:${PORT}`;
  if (ANDROID) { adb('shell', 'am', 'force-stop', 'host.exp.exponent'); await warte(2500); adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url); }
  else { try { tue('xcrun', ['simctl', 'terminate', SIM, 'host.exp.Exponent']); } catch { /* lief nicht */ } tue('xcrun', ['simctl', 'openurl', SIM, url]); }
  for (let i = 0; i < 40; i++) {
    await warte(1500); if (ANDROID && i % 10 === 9) adb('shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', url); let da = []; try { da = elemente(); } catch { continue; }
    const k = da.find((e) => /^(Öffnen|Open|Continue|Close|Wait|Warten)$/.test(e.text) && drin(e)); if (k) { punkt(k.x + k.b / 2, k.y + k.h / 2); continue; }
    if (da.some((e) => /anmelden-|bereich-messenger/.test(e.id))) return;
  }
  throw new Error('App startet nicht\n' + liste());
}
/** Deutsche Belegung über HID-Codes: `axe type` und `axe key` kommen im Simulator nicht zuverlässig an. */
const CODE = { ...Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((z, i) => [z, 4 + i])), y: 29, z: 28, ...Object.fromEntries([...'1234567890'].map((z, i) => [z, 30 + i])), ' ': 44, '.': 55, ',': 54, '-': 56, '#': 49, '+': 48 };
async function tasten(t) { axe('key-sequence', '--keycodes', [...t].map((z) => CODE[z]).join(',')); await warte(400); }
async function anmelden(mail, pass) {
  // iPhone: Dort kann noch das Konto eines anderen Prüfplatzes angemeldet sein, darum immer neu.
  if (ANDROID && await finde('bereich-messenger', 1500)) return;
  if (!ANDROID) { // Tippen verliert dort Zeichen: die Sitzung ablegen, wie tools/app-anmelden.js es tut.
    execFileSync('node', ['tools/app-anmelden.js'], { cwd: path.join(__dirname, '../../app'), env: { ...process.env, AM_TEST_MAIL: mail, AM_TEST_PASS: pass }, stdio: ['ignore', 'ignore', 'inherit'] });
    // Expo Go liest je nach Konto einen anderen Ordner: die Sitzung in jeden legen.
    try { tue('xcrun', ['simctl', 'terminate', SIM, 'host.exp.Exponent']); } catch { /* lief nicht */ } await warte(800); tue('xcrun', ['simctl', 'keychain', SIM, 'reset']);
    const c = tue('xcrun', ['simctl', 'get_app_container', SIM, 'host.exp.Exponent', 'data']).trim();
    const alle = execFileSync('find', [c, '-name', 'manifest.json', '-path', '*RCTAsync*'], { encoding: 'utf8' }).trim().split('\n').map((f) => ({ f, d: JSON.parse(fs.readFileSync(f, 'utf8')) }));
    const neu = alle.filter((x) => x.d['sb-127-auth-token']).sort((a, b) => fs.statSync(b.f).mtimeMs - fs.statSync(a.f).mtimeMs)[0].d;
    for (const x of alle) { for (const k of ['sb-127-auth-token', 'all-media.sitzung.v2']) x.d[k] = neu[k]; fs.writeFileSync(x.f, JSON.stringify(x.d)); }
    await oeffnen(); if (!(await finde('bereich-messenger', 20000))) throw new Error('Anmeldung\n' + liste()); return;
  }
  await tipp('anmelden-weg-email');
  for (const [feld, wert] of [['anmelden-email', mail], ['anmelden-passwort', pass]]) {
    await tipp(feld); await warte(1200);
    // Unter Last verschluckt oder verdoppelt der Emulator Zeichen: nachzählen, sonst leeren und neu.
    for (let n = 0; n < 4; n++) {
      if (n) { adb('shell', 'input', 'keyevent', '123'); for (let i = 0; i < 4; i++) adb('shell', 'input', 'keyevent', ...Array(15).fill('67')); await warte(500); }
      adb('shell', 'input', 'text', wert.replace(/([&;()<>|*?$!'"\\ ])/g, '\\$1')); await warte(700);
      const t = elemente().find((e) => e.id === feld)?.text.split(' | ').pop() ?? ''; if (feld === 'anmelden-email' ? t === wert : t.length === wert.length) break; console.log(`  ${feld}: ${t.length} statt ${wert.length} Zeichen, noch einmal`);
    }
    await warte(500);
  }
  if (ANDROID) { adb('shell', 'input', 'keyevent', '4'); await warte(800); }
  await tipp('anmelden-absenden'); if (!(await finde('bereich-messenger', 40000))) throw new Error('Anmeldung\n' + liste());
}
module.exports = { ANDROID, SIM, B, adb, axe, tue, warte, elemente, finde, tipp, punkt, mit, enthaelt, wische, rolle, bild, liste, schreibe, oeffnen, anmelden };
