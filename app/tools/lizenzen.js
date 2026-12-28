#!/usr/bin/env node
/**
 * Lizenzhinweise aus dem erzeugen, was wirklich ausgeliefert wird (OF Allein 24).
 *
 *   npm run lizenzen             schreibt gemeinsam/lizenzen.js neu (~20 s)
 *   npm run lizenzen -- --pruefen   baut genauso, vergleicht nur; Ausgang 1 bei Abweichung
 *
 * Nach jeder neuen oder aktualisierten Abhängigkeit laufen lassen; test/_lizenzen_einheit.js
 * wird sonst rot. gemeinsam/lizenzen.js nie von Hand ändern.
 *
 * Quelle ist nicht package-lock.json: Dort stehen Hunderte Bauwerkzeuge, die kein
 * Nutzer bekommt. Gezählt wird
 *   1. jede Datei aus den Quellkarten der Bündel für Website, iOS und Android,
 *   2. jedes Paket mit eigenem nativen Code (landet im App-Paket, nicht im Bündel),
 *   3. was als Kopie im Repo liegt und mitgeht (BEIGELEGT unten).
 * NICHT enthalten: fremde Bibliotheken, die erst Xcode/Gradle holt (Pods, Maven).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const APP = path.join(__dirname, '..');
const WURZEL = path.join(APP, '..');
const ZIEL = path.join(WURZEL, 'gemeinsam', 'lizenzen.js');
const json = (d) => JSON.parse(fs.readFileSync(d, 'utf8'));
const text = (d) => fs.readFileSync(path.join(WURZEL, d), 'utf8');

/** Lizenzen, bei denen Hinweis, Lizenztext und Quelltext-Link genügen. Alles andere bricht ab. */
const ERLAUBT = ['MIT', 'ISC', '0BSD', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'MPL-2.0', 'OFL-1.1', 'Unlicense'];

const version = (datei, muster) => {
  const t = text(datei).match(muster);
  if (!t) throw new Error(`Fassung in ${datei} nicht gefunden`);
  return t[1];
};
/** Kopien im Repo und Schriften/Code, die in einem Paket stecken, ohne eigenes package.json. */
const BEIGELEGT = () => {
  const leaflet = version('web/public/lib/leaflet-1.9.4/leaflet.js', /Leaflet (\d+\.\d+\.\d+)/);
  const supabase = fs.readdirSync(path.join(WURZEL, 'web/public/lib')).map((d) => /^supabase-(.+)\.js$/.exec(d)?.[1]).find(Boolean);
  const zxing = require(path.join(APP, 'node_modules/zxing-wasm/dist/cjs/reader/index.js')).ZXING_CPP_COMMIT;
  if (!/^[0-9a-f]{40}$/.test(zxing)) throw new Error('Commit von ZXing-C++ nicht gefunden');
  // Der Text liegt nur im Quelltext des Pakets, nicht in der installierten Fassung: bei neuer Fassung nachsehen.
  const wasm = json(path.join(APP, 'node_modules/zxing-wasm/package.json')).version;
  if (wasm !== '3.1.3') throw new Error(`zxing-wasm ${wasm}: src/cpp/LICENSE dieser Fassung mit app/tools/lizenztexte/ZXingWasm.cpp.LICENSE vergleichen, dann hier eintragen`);
  return [
    { name: 'Inter', version: '', lizenz: 'OFL-1.1', url: 'https://github.com/rsms/inter', text: text('web/public/lib/inter/LICENSE') },
    { name: 'Leaflet', version: leaflet, lizenz: 'BSD-2-Clause', url: `https://github.com/Leaflet/Leaflet/tree/v${leaflet}`, text: text('web/public/lib/leaflet-1.9.4/LICENSE') },
    { name: 'jsQR', version: '', lizenz: 'Apache-2.0', url: 'https://github.com/cozmo/jsQR', text: text('web/public/jsQR.LICENSE') },
    // Steckt als WebAssembly in zxing-wasm und damit in barcode-detector. Lizenztext von genau diesem Commit
    // verglichen (28.12.2026): der übliche Apache-Text wie bei jsQR, ohne NOTICE-Datei.
    { name: 'ZXing-C++', version: zxing.slice(0, 12), lizenz: 'Apache-2.0', url: `https://github.com/zxing-cpp/zxing-cpp/tree/${zxing}`, text: text('web/public/jsQR.LICENSE') },
    // Ebenfalls in diesem WebAssembly; eigene Lizenz neben der MIT-Lizenz des Pakets (README, „Licenses“).
    { name: 'zxing-wasm (ZXingWasm.cpp)', version: wasm, lizenz: 'Apache-2.0', url: `https://github.com/Sec-ant/zxing-wasm/tree/v${wasm}/src/cpp`, text: text('app/tools/lizenztexte/ZXingWasm.cpp.LICENSE') },
    { name: 'TweetNaCl.js', version: '', lizenz: 'Unlicense', url: 'https://github.com/dchest/tweetnacl-js', text: text('gemeinsam/tweetnacl.LICENSE') },
    { name: '@supabase/supabase-js', version: supabase, lizenz: 'MIT', url: `https://github.com/supabase/supabase-js/tree/v${supabase}`, text: text('app/node_modules/@supabase/supabase-js/LICENSE') },
    // Die Symbolschrift steckt in @expo/vector-icons.
    { name: 'Ionicons', version: '', lizenz: 'MIT', url: 'https://github.com/ionic-team/ionicons', text: MIT('Copyright (c) 2015-present Ionic (http://ionic.io/)') },
  ];
};
const MIT = (wer) => `MIT License\n\n${wer}\n\n${text('app/node_modules/react-native/LICENSE').replace(/^[\s\S]*?(?=Permission is hereby)/, '')}`;

/** Nächstes package.json mit Name und Fassung über einer Datei. */
function paketZu(datei) {
  for (let d = path.dirname(datei); d.includes('node_modules'); d = path.dirname(d)) {
    const p = path.join(d, 'package.json');
    if (!fs.existsSync(p)) continue;
    const j = json(p);
    if (j.name && j.version) return { ordner: d, j };
  }
  return null;
}

function link(j) {
  let u = (j.repository && (j.repository.url || j.repository)) || j.homepage || '';
  if (/^[\w.-]+\/[\w.-]+$/.test(u)) u = 'https://github.com/' + u;
  u = u.replace(/^git\+/, '').replace(/^(git|ssh):\/\/(git@)?/, 'https://').replace(/\.git$/, '');
  // MPL verlangt den Quelltext genau dieser Fassung.
  if (j.name === 'mediabunny') u += `/tree/v${j.version}`;
  return u;
}

function lizenztext(ordner, j) {
  const dateien = fs.readdirSync(ordner).filter((d) => /^(licen[sc]e|copying|notice|copyrightnotice)(\.(md|txt))?$/i.test(d)).sort();
  if (dateien.length) return dateien.map((d) => fs.readFileSync(path.join(ordner, d), 'utf8')).join('\n\n');
  // Teilpakete von Meta und Expo liegen teils ohne Lizenzdatei bei; es gilt die ihres gemeinsamen Repos.
  if (/github\.com\/(react|facebook)\/(react-native|metro)/.test(link(j))) return text('app/node_modules/react-native/LICENSE');
  if (/github\.com\/expo\/expo$/.test(link(j))) return text('app/node_modules/expo/LICENSE');
  throw new Error(`${j.name}@${j.version}: keine Lizenzdatei. Text von Hand klären.`);
}

function sammeln() {
  const aus = fs.mkdtempSync(path.join(os.tmpdir(), 'lizenzen-'));
  const pakete = new Map();
  const dazu = (gefunden, wo) => {
    if (!gefunden) throw new Error('Kein Paket zu ' + wo);
    pakete.set(`${gefunden.j.name}@${gefunden.j.version}`, gefunden);
  };
  try {
    execFileSync('npx', ['--no-install', 'expo', 'export', '--platform', 'all', '--source-maps', '--no-bytecode', '--output-dir', aus], {
      cwd: APP, stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, EXPO_NO_DOTENV: '1', EXPO_PUBLIC_WEBSITE_PAKET_D: '1', EXPO_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:1', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'x' },
    });
    for (const platt of ['web', 'ios', 'android']) {
      const js = path.join(aus, '_expo/static/js', platt);
      const karten = fs.readdirSync(js).filter((d) => d.endsWith('.map'));
      if (!karten.length) throw new Error('Keine Quellkarte für ' + platt);
      for (const s of karten.flatMap((k) => { const m = json(path.join(js, k)); return m.sources || m.sections.flatMap((x) => x.map.sources); })) {
        const i = s.indexOf('/node_modules/');
        if (i >= 0 && !s.includes('\0')) dazu(paketZu(path.join(APP, s.slice(i))), s);
      }
    }
  } finally { fs.rmSync(aus, { recursive: true, force: true }); }

  const nm = path.join(APP, 'node_modules');
  const lock = json(path.join(APP, 'package-lock.json')).packages;
  for (const [k, v] of Object.entries(lock)) {
    if (!k || v.dev || v.devOptional) continue;
    const ordner = path.join(APP, k);
    if (!fs.existsSync(ordner)) continue; // nur für andere Rechner
    if (fs.existsSync(path.join(ordner, 'expo-module.config.json')) || fs.readdirSync(ordner).some((d) => d.endsWith('.podspec'))) dazu(paketZu(path.join(ordner, 'x')), k);
  }
  // barcode-detector bringt zxing-wasm schon eingebaut mit; die Quellkarte nennt es nicht.
  if ([...pakete.keys()].some((k) => k.startsWith('barcode-detector@'))) dazu(paketZu(path.join(nm, 'zxing-wasm/x')), 'zxing-wasm');

  const liste = [...pakete.values()].map(({ ordner, j }) => ({ name: j.name, version: j.version, lizenz: j.license, url: link(j), text: lizenztext(ordner, j) })).concat(BEIGELEGT());
  for (const e of liste) {
    if (!ERLAUBT.includes(e.lizenz)) throw new Error(`${e.name}@${e.version}: Lizenz „${e.lizenz}“ verlangt mehr als einen Hinweis oder ist unbekannt. Erst klären.`);
    if (!/^https:\/\//.test(e.url)) throw new Error(`${e.name}: kein Link zum Quelltext (${e.url})`);
  }
  return liste.sort((a, b) => a.name.replace(/^@/, '').localeCompare(b.name.replace(/^@/, ''), 'en') || a.version.localeCompare(b.version, 'en'));
}

function datei(liste) {
  const texte = [];
  const zeilen = liste.map((e) => {
    const t = e.text.replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trim();
    let nr = texte.indexOf(t);
    if (nr < 0) nr = texte.push(t) - 1;
    return '    ' + JSON.stringify([e.name, e.version, e.lizenz, e.url, nr]);
  });
  return `/**
 * ERZEUGT von app/tools/lizenzen.js (npm run lizenzen) — nicht von Hand ändern.
 * Offene Software, die App und Website ausliefern, mit Lizenztext und Quelle.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.Lizenzen = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var TITEL = 'Lizenzhinweise';
  var EINLEITUNG = 'All Media nutzt offene Software. Danke an alle, die daran arbeiten. Tippe auf einen Namen für den Lizenztext und den Quelltext.';
  // Name, Fassung, Lizenz, Quelltext, Nummer in TEXTE
  var LISTE = [
${zeilen.join(',\n')}
  ];
  var TEXTE = [
${texte.map((t) => '    ' + JSON.stringify(t)).join(',\n')}
  ];
  function liste() {
    return LISTE.map(function (e) {
      return { id: e[0] + '@' + e[1], name: e[0], version: e[1], lizenz: e[2], url: e[3], text: TEXTE[e[4]] };
    });
  }
  return { TITEL: TITEL, EINLEITUNG: EINLEITUNG, liste: liste };
});
`;
}

module.exports = { ERLAUBT };
if (require.main === module) {
  const neu = datei(sammeln());
  const anzahl = (neu.match(/^    \["/gm) || []).length;
  if (process.argv.includes('--pruefen')) {
    const gleich = fs.existsSync(ZIEL) && fs.readFileSync(ZIEL, 'utf8') === neu;
    console.log(gleich ? `Lizenzhinweise aktuell (${anzahl} Einträge)` : 'Lizenzhinweise VERALTET: npm run lizenzen');
    process.exit(gleich ? 0 : 1);
  }
  fs.writeFileSync(ZIEL, neu);
  console.log(`${anzahl} Einträge, ${Math.round(neu.length / 1024)} KB → gemeinsam/lizenzen.js`);
}
