#!/usr/bin/env node
/**
 * Lizenzhinweise (OF Allein 24) ohne Netz und Datenbank: Passt gemeinsam/lizenzen.js noch
 * zu dem, was installiert ist und eingebunden wird? Rot heißt meist: `npm run lizenzen`.
 * Den vollen Vergleich mit den gebauten Bündeln macht `npm run lizenzen -- --pruefen`.
 */
const fs = require('fs');
const path = require('path');
const L = require('../../gemeinsam/lizenzen');
const { ERLAUBT } = require('../tools/lizenzen');
const APP = path.join(__dirname, '..');
const WURZEL = path.join(APP, '..');
let gut = 0, alle = 0;
const pruefe = (n, ok, extra = '') => { alle++; if (ok) gut++; else process.exitCode = 1; console.log(`  ${ok ? 'OK  ' : 'FEHL'} ${n}${ok || !extra ? '' : '  — ' + extra}`); };

const liste = L.liste();
const namen = new Set(liste.map((l) => l.name));
pruefe('Einträge eindeutig', liste.length > 50 && new Set(liste.map((l) => l.id)).size === liste.length, String(liste.length));
pruefe('Jeder mit Link und Lizenztext', liste.every((l) => /^https:\/\/\S+$/.test(l.url) && l.text.length > 200), liste.filter((l) => l.text.length <= 200).map((l) => l.id).join());
pruefe('Nur Lizenzen, denen ein Hinweis genügt', liste.every((l) => ERLAUBT.includes(l.lizenz)), liste.filter((l) => !ERLAUBT.includes(l.lizenz)).map((l) => l.id).join());

const m = liste.find((l) => l.name === 'mediabunny');
pruefe('mediabunny: MPL-2.0, Text, Quelltext genau dieser Fassung', !!m && m.lizenz === 'MPL-2.0' && /Mozilla Public License/.test(m.text) && m.url === `https://github.com/Vanilagy/mediabunny/tree/v${m.version}`, m?.url);

const zx = liste.find((l) => l.name === 'ZXing-C++');
const commit = require('../node_modules/zxing-wasm/dist/cjs/reader/index.js').ZXING_CPP_COMMIT;
pruefe('ZXing-C++ (in zxing-wasm): Apache-2.0, Text, Quelltext genau des gebundenen Commits', !!zx && zx.lizenz === 'Apache-2.0' && /Apache License/.test(zx.text) && zx.url.endsWith('/tree/' + commit), zx?.url);
const zw = liste.find((l) => l.name === 'zxing-wasm (ZXingWasm.cpp)'), zwFassung = require('../node_modules/zxing-wasm/package.json').version;
pruefe('ZXingWasm.cpp: eigene Apache-2.0-Lizenz mit den drei Urhebern, Quelltext genau der gebundenen Fassung', !!zw && zw.lizenz === 'Apache-2.0' && zw.version === zwFassung && ['Nu-book Inc.', 'Axel Waggershauser', 'Ze-Zheng Wu'].every((w) => zw.text.includes(w)) && zw.url.endsWith(`/tree/v${zwFassung}/src/cpp`), zw?.url);

// Installierte Fassungen laut package-lock (die Kopien im Repo stehen dort nicht).
const lock = JSON.parse(fs.readFileSync(path.join(APP, 'package-lock.json'), 'utf8')).packages;
const fassungen = {};
for (const [k, v] of Object.entries(lock)) if (k) (fassungen[k.split('node_modules/').pop()] ??= []).push(v.version);
const kopie = new Set(fs.readdirSync(path.join(WURZEL, 'web/public/lib')).map((d) => /^supabase-(.+)\.js$/.exec(d)).filter(Boolean).map((t) => '@supabase/supabase-js@' + t[1]));
const alt = liste.filter((l) => fassungen[l.name] && !kopie.has(l.id) && !fassungen[l.name].includes(l.version));
pruefe('Fassungen wie installiert', !alt.length, alt.map((l) => `${l.id} statt ${fassungen[l.name]}`).join(', '));

// Jede eingebundene Abhängigkeit steht drin.
const quellen = [];
const gehen = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) gehen(p); else if (/\.(tsx?|js)$/.test(e.name) && !e.name.endsWith('.d.ts')) quellen.push(p); } };
['components', 'constants', 'contexts', 'lib', 'screens'].forEach((d) => gehen(path.join(APP, d)));
gehen(path.join(WURZEL, 'gemeinsam')); quellen.push(path.join(APP, 'App.tsx'), path.join(APP, 'index.ts'));
const direkt = Object.keys(JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')).dependencies);
const text = quellen.filter((q) => !q.endsWith('lizenzen.js')).map((q) => fs.readFileSync(q, 'utf8')).join('\n');
const benutzt = direkt.filter((n) => new RegExp(`(from|require\\(|import\\(|import)\\s*['"]${n.replace(/[/.]/g, '\\$&')}(/[^'"]*)?['"]`).test(text));
pruefe('Alle eingebundenen Pakete stehen drin', benutzt.length > 20 && benutzt.every((n) => namen.has(n)), benutzt.filter((n) => !namen.has(n)).join());
pruefe('Beigelegtes steht drin', ['Inter', 'Leaflet', 'jsQR', 'TweetNaCl.js', 'Ionicons'].every((n) => namen.has(n)));

const lies = (d) => fs.readFileSync(path.join(WURZEL, d), 'utf8');
pruefe('App und Website haben den Eintrag', [lies('app/screens/profile/SettingsScreen.tsx'), lies('web/public/app.js')].every((t) => /label: 'Lizenzhinweise'[^\n]*rechtstext: 'lizenzen'/.test(t)));
console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`);
