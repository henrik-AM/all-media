/**
 * Offline: Welche WebView-Nachrichten nimmt die App-Captcha-Prüfung an?
 * (components/CaptchaHost.tsx, nachrichtVonCaptchaSeite)
 *
 * iOS und die alte Android-Bridge melden die volle Seitenadresse
 * (…/captcha), die moderne Android-Bridge (WebMessageListener,
 * react-native-webview 14) nur die Herkunft. Beides muss durchgehen,
 * Präfix-Täuschungen und fremde Frames nicht (Codex-Review P5, 10.12.2026).
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

const quelle = fs.readFileSync(path.join(__dirname, '..', 'components', 'CaptchaHost.tsx'), 'utf8');
const treffer = quelle.match(/export function nachrichtVonCaptchaSeite[\s\S]*?\n}\n/);
if (!treffer) {
  console.log('FEHL nachrichtVonCaptchaSeite nicht gefunden');
  process.exit(1);
}
const js = ts.transpileModule(treffer[0], { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const modul = { exports: {} };
new Function('exports', 'module', js)(modul.exports, modul);
const pruefe = modul.exports.nachrichtVonCaptchaSeite;

const H = 'https://all-media.app';
const faelle = [
  [H + '/captcha', true, 'iOS / alte Android-Bridge: volle Captcha-Adresse'],
  [H, true, 'moderne Android-Bridge: nur Herkunft'],
  [H + '/captcha?v=1', true, 'Captcha-Seite mit Abfrage'],
  [H + '/captcha#x', true, 'Captcha-Seite mit Anker'],
  [H + '/', false, 'Startseite ist nicht die Captcha-Seite'],
  [H + '/captcha-seite.js', false, 'Datei mit gleichem Präfix'],
  ['https://all-media.app.evil.invalid', false, 'Täuschende Herkunft'],
  ['https://all-media.app.evil.invalid/captcha', false, 'Täuschende Herkunft mit Pfad'],
  ['http://all-media.app', false, 'HTTP statt HTTPS'],
  ['https://all-media.app:8443', false, 'Fremder Port'],
  ['about:srcdoc', false, 'Turnstile-iframe direkt'],
  ['https://challenges.cloudflare.com', false, 'Cloudflare-Frame direkt'],
  ['', false, 'Leere Adresse'],
];
let ok = 0;
for (const [url, soll, name] of faelle) {
  const ist = pruefe(url, H);
  if (ist === soll) ok++;
  console.log(`${ist === soll ? 'OK  ' : 'FEHL'} ${name} — ${JSON.stringify(url)} → ${ist}`);
}
console.log(`\n${ok}/${faelle.length} Prüfungen bestanden`);
process.exit(ok === faelle.length ? 0 : 1);
