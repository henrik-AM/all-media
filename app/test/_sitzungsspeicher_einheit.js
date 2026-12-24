/**
 * Anmeldung im Schlüsselbund (app/lib/sitzungsspeicher.ts). OF Allein 1.
 * Stellt „User interaction is not allowed" (iPhone gesperrt) nach.
 *
 * Start: node test/_sitzungsspeicher_einheit.js
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');

let ok = 0;
let alle = 0;
const pruefe = (name, wahr, zusatz = '') => {
  alle++;
  if (wahr) ok++;
  console.log(`  ${wahr ? 'OK  ' : 'FEHL'} ${name}${wahr || !zusatz ? '' : ` — ${zusatz}`}`);
};
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ein Gerät: Schlüsselbund mit Zugriffsklassen wie auf iOS, dazu AppState. */
function geraet() {
  const bund = new Map();
  const g = { bund, gesperrt: false, defekt: false, horcher: new Set(), schreibFehlerNach: Infinity };
  const zu = (klasse) => { if (g.gesperrt && klasse !== 'AFU') throw new Error("Calling the 'getValueWithKeyAsync' function has failed → Caused by: User interaction is not allowed."); if (g.defekt) throw new Error('Schlüsselbund defekt'); };
  const store = {
    AFTER_FIRST_UNLOCK: 'AFU',
    isAvailableAsync: async () => true,
    getItemAsync: async (k) => { const e = bund.get(k); if (!e) { if (g.defekt) zu(); return null; } zu(e.klasse); return e.wert; },
    setItemAsync: async (k, wert, o) => { if (g.schreibFehlerNach-- <= 0) throw new Error('voll'); if (bund.has(k)) zu(bund.get(k).klasse); bund.set(k, { wert, klasse: o?.keychainAccessible ?? 'WU' }); },
    deleteItemAsync: async (k) => { bund.delete(k); },
  };
  g.AppState = { currentState: 'active', addEventListener: (_, f) => { g.horcher.add(f); return { remove: () => g.horcher.delete(f) }; } };
  g.zustand = (z) => { g.AppState.currentState = z; for (const f of [...g.horcher]) f(z); };
  const js = ts.transpileModule(fs.readFileSync(process.env.SITZUNGSSPEICHER || path.join(__dirname, '../lib/sitzungsspeicher.ts'), 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022', esModuleInterop: true } }).outputText;
  const modul = { exports: {} };
  const attrappen = { 'expo-secure-store': store, 'react-native': { AppState: g.AppState }, '@react-native-async-storage/async-storage': { __esModule: true, default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } } };
  new Function('require', 'module', 'exports', js)((n) => attrappen[n], modul, modul.exports);
  g.speicher = modul.exports.sitzungsspeicher;
  return g;
}
const alt = (g, wert) => { const n = Math.ceil(wert.length / 1800); for (let i = 0; i < n; i++) g.bund.set(`sb.${i}`, { wert: wert.slice(i * 1800, (i + 1) * 1800), klasse: 'WU' }); g.bund.set('sb', { wert: String(n), klasse: 'WU' }); };

(async () => {
  const still = console.error;
  const gemeldet = [];
  console.error = (...a) => gemeldet.push(a.join(' '));
  const LANG = 'x'.repeat(4000) + 'ende';

  let g = geraet();
  alt(g, LANG);
  g.gesperrt = true;
  g.zustand('background');
  let antwort = 'offen';
  g.speicher.getItem('sb').then((w) => { antwort = w; });
  await warte(50);
  pruefe('Gesperrt: meldet nicht „keine Anmeldung"', antwort === 'offen', String(antwort));
  g.zustand('inactive');
  await warte(20);
  pruefe('Zwischenzustand reicht nicht', antwort === 'offen');
  g.gesperrt = false;
  g.zustand('active');
  await warte(50);
  pruefe('Nach dem Entsperren kommt die Anmeldung', antwort === LANG);
  pruefe('Kein Fehler gemeldet', gemeldet.length === 0, gemeldet[0]);
  pruefe('Kein Lauscher bleibt hängen', g.horcher.size === 0);

  await g.speicher.setItem('sb', LANG + '2');
  pruefe('Neu geschrieben: ab erster Entsperrung lesbar', [...g.bund.values()].every((e) => e.klasse === 'AFU'));
  g.gesperrt = true;
  g.zustand('background');
  pruefe('Gesperrt lesbar nach dem Umstellen', (await g.speicher.getItem('sb')) === LANG + '2');
  await g.speicher.setItem('sb', LANG + '3');
  pruefe('Gesperrt schreibbar nach dem Umstellen', (await g.speicher.getItem('sb')) === LANG + '3');

  g = geraet();
  alt(g, LANG);
  g.gesperrt = true;
  g.zustand('background');
  let fertig = false;
  g.speicher.setItem('sb', 'neu').then(() => { fertig = true; });
  await warte(30);
  pruefe('Gesperrt schreiben wartet, alter Stand bleibt', !fertig && g.bund.get('sb').wert === '3' && g.bund.has('sb.2'));
  g.gesperrt = false;
  g.zustand('active');
  await warte(50);
  pruefe('Danach geschrieben, Reste weg', fertig && (await g.speicher.getItem('sb')) === 'neu' && !g.bund.has('sb.1') && !g.bund.has('sb.2'));

  g = geraet();
  alt(g, LANG);
  g.schreibFehlerNach = 0;
  await g.speicher.setItem('sb', 'neu');
  pruefe('Schreibfehler zu Beginn: alte Anmeldung bleibt', (await g.speicher.getItem('sb')) === LANG);

  g = geraet();
  g.defekt = true;
  pruefe('Anderer Fehler: sofort null, kein Warten', (await Promise.race([g.speicher.getItem('sb'), warte(200).then(() => 'hängt')])) === null);

  g = geraet();
  await g.speicher.setItem('sb', LANG);
  await g.speicher.removeItem('sb');
  pruefe('Abmelden räumt alles weg', g.bund.size === 0);

  console.error = still;
  console.log(`\n${ok}/${alle} Prüfungen`);
  process.exitCode = ok === alle ? 0 : 1;
})();
