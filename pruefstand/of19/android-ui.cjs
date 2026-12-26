// Bedienhilfen für den Android-Emulator (AllMediaAndroid, Expo Go 58, Metro 8171).
// Nur über testID/Beschriftung aus uiautomator, nie feste Koordinaten.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const ADB = (process.env.ANDROID_HOME || '/opt/homebrew/share/android-commandlinetools') + '/platform-tools/adb';
const APP = 'host.exp.exponent';
const adb = (...a) => execFileSync(ADB, ['-e', ...a], { encoding: 'utf8', timeout: 40000, maxBuffer: 5e7 });
const sh = (...a) => adb('shell', ...a);
const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
const klar = (t) => t.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function elemente() {
  // Bei laufender Uhr oder laufendem Balken schreibt uiautomator nichts: nie die alte Ansicht lesen.
  try { if (!/dumped/.test(sh('rm -f /sdcard/g154.xml; uiautomator dump /sdcard/g154.xml'))) return []; } catch { return []; }
  const xml = adb('exec-out', 'cat', '/sdcard/g154.xml');
  return [...xml.matchAll(/<node [^>]*>/g)].map(([n]) => {
    // Enthält der Wert ein ", schreibt uiautomator das Attribut in einfachen Hochkommas.
    const g = (k) => { const m = n.match(new RegExp(' ' + k + `=(?:"([^"]*)"|'([^']*)')`)); return klar(m ? m[1] ?? m[2] : ''); };
    const [x1, y1, x2, y2] = (g('bounds').match(/\d+/g) || [0, 0, 0, 0]).map(Number);
    return { id: g('resource-id'), text: g('text'), info: g('content-desc'), art: g('class').split('.').pop(), x: (x1 + x2) / 2, y: (y1 + y2) / 2, y1, y2, x1, x2 };
  });
}
const liste = () => elemente().filter((e) => e.text || e.info || e.id).map((e) => `${e.id} | ${e.text} | ${e.info} | ${Math.round(e.y)}`).join('\n');
const passt = (was) => typeof was === 'function' ? was : (e) => e.id === was || e.text === was || e.info === was;
async function finde(was, sek = 20) {
  // Expo Go fragt je Projekt nach, auch wenn Android die Erlaubnis schon hat.
  const frage = () => { const k = elemente().find((e) => e.id === 'android:id/button1' && /ALLOW/i.test(e.text)); if (k) sh('input', 'tap', String(k.x), String(k.y)); };

  const ende = Date.now() + sek * 1000; let e;
  do { e = elemente().filter(passt(was)).pop(); if (e) return e; frage(); await warte(300); } while (Date.now() < ende);
  throw Error(`${was} fehlt\n${liste()}`);
}
async function tipp(was, sek) { const e = await finde(was, sek); sh('input', 'tap', String(Math.round(e.x)), String(Math.round(e.y))); await warte(600); return e; }
/** Nach unten (oder oben) blättern, bis das Element frei über der Leiste steht. */
async function rolle(was, max = 25) {
  for (let i = 0; i < max; i++) {
    const e = elemente().find((x) => passt(was)(x) && x.y > 420 && x.y < 2050 && x.y2 - x.y1 > 60); if (e) return e;
    sh('input', 'swipe', '540', '1700', '540', '900', '500'); await warte(500);
  }
  throw Error(`${was} nicht erblättert\n${liste()}`);
}
async function text(wert) { sh('input', 'text', wert.replace(/([^\w@.-])/g, '\\$1')); await warte(700); }
const bild = (name) => { const d = path.join(__dirname, 'android'); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, name + '.png'), execFileSync(ADB, ['-e', 'exec-out', 'screencap', '-p'], { maxBuffer: 5e7 })); };
/** Direkt nach force-stop geht ein Start gelegentlich verloren: prüfen, ob die App vorn ist. */
async function starten() {
  for (let i = 0; i < 4; i++) {
    await warte(1500);
    sh('am', 'start', '-a', 'android.intent.action.VIEW', '-d', 'exp://127.0.0.1:8171', APP);
    await warte(3500);
    if (new RegExp('ResumedActivity.*' + APP).test(sh('dumpsys', 'activity', 'activities'))) return;
    console.log('     App-Start wiederholt');
  }
  throw Error('App startet nicht');
}
const beenden = () => sh('am', 'force-stop', APP);
module.exports = { APP, adb, sh, warte, elemente, liste, finde, tipp, rolle, text, bild, starten, beenden };
