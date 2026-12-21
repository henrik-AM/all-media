/**
 * Offlinetest (21.12.2026): Die App-Anmeldung darf nicht an /api/konfiguration
 * hängen. Fiel diese Abfrage aus, lief signInWithPassword ohne Token los und
 * Supabase meldete „no captcha_token found“ (Fotoordner Claude 21.12.26).
 *
 * Prüft lib/captcha.ts mit ausgefallenem Netz:
 *   1. ohne eingebackenen Schlüssel → kein Widget, undefined (alter Fehlerweg)
 *   2. mit STANDARD_SITE_KEY eingebacken → Widget wird geöffnet, Token kommt an
 *   3. CaptchaHost.tsx backt den Schlüssel wirklich ein (Quelltext)
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

let ok = 0;
let fehler = 0;
const pruefe = (bedingung, text) => {
  if (bedingung) { ok++; console.log('  ✓', text); } else { fehler++; console.log('  ✗', text); }
};

function ladeCaptcha() {
  const quelle = fs.readFileSync(path.join(__dirname, '..', 'lib', 'captcha.ts'), 'utf8');
  const js = ts.transpileModule(quelle, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const modul = { exports: {} };
  const anfragen = [];
  const fakeRequire = (name) => {
    if (name === './medien') return { medienServerBasis: () => 'https://all-media.app' };
    throw new Error('unerwarteter Import ' + name);
  };
  const netzWeg = async (url) => { anfragen.push(url); throw new TypeError('Network request failed'); };
  new Function('require', 'module', 'exports', 'fetch', 'process', js)(fakeRequire, modul, modul.exports, netzWeg, { env: {} });
  return { m: modul.exports, anfragen };
}

(async () => {
  console.log('Captcha-Schlüssel ohne Netz');

  {
    const { m, anfragen } = ladeCaptcha();
    let geoeffnet = false;
    m.captchaAnzeigerSetzen(async () => { geoeffnet = true; return 'tok'; });
    const t = await m.captchaHolen();
    pruefe(t === undefined && !geoeffnet && anfragen.length === 1, 'ohne Schlüssel: alter Fehlerweg nachgestellt (kein Widget, kein Token)');
  }

  {
    const { m, anfragen } = ladeCaptcha();
    pruefe(/^0x4[A-Za-z0-9_-]{20,}$/.test(m.STANDARD_SITE_KEY), 'STANDARD_SITE_KEY hat Turnstile-Form');
    m.captchaSchluesselEinbacken(m.STANDARD_SITE_KEY);
    let sitekey = null;
    let adresse = null;
    m.captchaAnzeigerSetzen(async (a, sk) => { adresse = a; sitekey = sk; return 'tok-123'; });
    const t = await m.captchaHolen();
    pruefe(t === 'tok-123', 'mit Schlüssel: Token trotz ausgefallener Konfigurationsabfrage');
    pruefe(sitekey === m.STANDARD_SITE_KEY && adresse === 'https://all-media.app/captcha', 'Widget mit Schlüssel und /captcha-Seite geöffnet');
    pruefe(anfragen.length === 0, 'keine Abfrage an /api/konfiguration mehr');
  }

  {
    const host = fs.readFileSync(path.join(__dirname, '..', 'components', 'CaptchaHost.tsx'), 'utf8');
    pruefe(/captchaSchluesselEinbacken\(\s*process\.env\.EXPO_PUBLIC_TURNSTILE_SITE_KEY\s*\|\|\s*STANDARD_SITE_KEY\s*\)/.test(host), 'CaptchaHost.tsx (App) backt den Schlüssel ein');
    const web = fs.readFileSync(path.join(__dirname, '..', 'components', 'CaptchaHost.web.tsx'), 'utf8');
    pruefe(!/STANDARD_SITE_KEY/.test(web), 'Web-Host unverändert (kein „captcha-aus“-Weg dort)');
  }

  console.log(`\n${ok} bestanden, ${fehler} fehlgeschlagen`);
  process.exit(fehler ? 1 : 0);
})();
