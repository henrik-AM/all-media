/**
 * „In Fotos speichern“ über mehrere Abschnitte (OF Allein 22): Kommt ein Foto an, während der
 * Verlauf noch rückwärts gelesen wird, landet es trotzdem in der Galerie, genau einmal.
 * Der echte Hook aus lib/fotosSichern.ts, Gerät und Datenbank sind Attrappen.
 */
const path = require('path'), fs = require('fs'), Module = require('module');
const ts = require('typescript');
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const minute = 60_000, start = Date.parse('2026-12-01T00:00:00Z'), zeit = (n) => new Date(start + n * minute).toISOString();
const foto = (id, n) => ({ id, senderId: 'du', media: 'image', mediaUrl: `https://x/${id}.jpg`, zeitpunkt: zeit(n), zeit: zeit(n) });

// Neueste zuletzt. Ein Abschnitt liest zwei Nachrichten, wie sonst 100.000.
const verlauf = [foto('a', 10), foto('b', 200), foto('c', 400), foto('d', 600)];
let gelesen = 0; const defekt = new Set();
const galerie = [], speicher = { 'fotosSichern:ich': JSON.stringify({ chat: { seit: zeit(0), fertig: [] } }) };
let effekte = [], refs = [], r = 0, takt = null, beimLesen = null;
const attrappen = {
  '@react-native-async-storage/async-storage': { default: { getItem: async (k) => speicher[k] ?? null, setItem: async (k, w) => { speicher[k] = w; } }, __esModule: true },
  react: { useRef: (w) => (refs[r] ??= { current: w }, refs[r++]), useSyncExternalStore: (_a, lesen) => lesen(), useEffect: (f, abh) => effekte.push([f, abh]) },
  'react-native': { AppState: { currentState: 'active' }, Platform: { OS: 'ios' } },
  './chatfoto': {}, './medien': { frischeAdresse: async (_c, u) => u },
  './chatverlauf': {
    aeltesteStelle: (a) => a[0]?.id,
    aeltereLaden: async (_c, _i, _o, vor, genug) => {
      gelesen++;
      const bis = vor ? verlauf.findIndex((m) => m.id === vor) : verlauf.length, von = Math.max(0, bis - 2);
      const nachrichten = verlauf.slice(von, bis); genug(nachrichten); beimLesen?.(vor); return { nachrichten, ende: von === 0 };
    },
  },
  'expo-media-library': { getPermissionsAsync: async () => ({ granted: true }), Asset: { create: async (u) => { galerie.push(u); } } },
  'expo-file-system': { Paths: { cache: '' }, File: class { constructor(_c, n) { this.uri = n; } static async downloadFileAsync(_u, ziel) { if (defekt.has(ziel.uri)) throw new Error('defekt'); return ziel; } delete() {} } },
};
const voll = path.join(__dirname, '../lib/fotosSichern.ts'), m = new Module(voll); m.filename = voll; m.paths = Module._nodeModulePaths(path.dirname(voll));
const echt = m.require.bind(m); m.require = (n) => attrappen[n] ?? echt(n);
m._compile(ts.transpileModule(fs.readFileSync(voll, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, voll);
global.setInterval = (f) => { takt = f; return 0; }; global.clearInterval = () => {};
const client = { from: () => ({ select: () => ({ eq: () => ({ eq: () => ({ single: async () => ({ data: { is_locked: false, chats: { datenschutz: false } }, error: null }) }) }) }) }) };
const ruhe = async () => { for (let i = 0; i < 200; i++) await new Promise((ok) => setImmediate(ok)); };
let alt = [], ich = 'ich';
/** Einmal rendern: Nur Effekte mit neuen Abhängigkeiten laufen, wie in React. */
const zeigen = async () => {
  effekte = []; r = 0; m.exports.useFotosSichern(client, ich, chats);
  effekte.forEach(([f, abh], i) => { if (!alt[i] || abh.some((x, j) => !Object.is(x, alt[i][j]))) { alt[i] = abh; f(); } }); await ruhe();
};
let chats = [{ id: 'chat', letzteNachricht: verlauf.at(-1) }];

(async () => {
  await zeigen(); // liest die Einstellung
  // Während der zweite, letzte Abschnitt liest, ist „neu“ schon da und in der Liste.
  let kam = false;
  beimLesen = (vor) => { if (!vor && !kam) { kam = true; verlauf.push(foto('neu', 700)); chats = [{ id: 'chat', letzteNachricht: verlauf.at(-1) }]; } };
  await zeigen(); await zeigen(); // zwei Abschnitte, der zweite schon mit der neuen Liste
  for (let i = 0; i < 8; i++) { await zeigen(); takt(); await ruhe(); }
  const wie = (n) => galerie.filter((u) => u === `foto-${n}.jpg`).length;
  pruefe('Alte Fotos aus beiden Abschnitten sind gesichert, jedes einmal', ['a', 'b', 'c', 'd'].every((n) => wie(n) === 1), galerie.join());
  pruefe('Das Foto, das währenddessen kam, ist gesichert, genau einmal', wie('neu') === 1, galerie.join());
  const vorher = galerie.length, l = gelesen; for (let i = 0; i < 3; i++) { await zeigen(); takt(); await ruhe(); }
  pruefe('Danach ist Ruhe', galerie.length === vorher && gelesen === l && !JSON.parse(speicher['fotosSichern:ich']).chat.lauf, speicher['fotosSichern:ich']);
  // Ein altes Foto, das nie gelingt: drei Versuche, dann liest die App den langen Verlauf nicht immer wieder.
  speicher['fotosSichern:ich2'] = JSON.stringify({ chat: { seit: zeit(0), fertig: [] } }); defekt.add('foto-a.jpg'); ich = 'ich2'; console.warn = () => {};
  for (let i = 0; i < 20; i++) { await zeigen(); takt(); await ruhe(); } const ab = gelesen; for (let i = 0; i < 6; i++) { await zeigen(); takt(); await ruhe(); }
  pruefe('Ein Foto, das nie gelingt, hält das Lesen nicht in Gang', gelesen === ab, `${gelesen - ab} weitere Durchgänge`);
  console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exitCode = gut === alle ? 0 : 1;
})();
