#!/usr/bin/env node
/**
 * Codex-Runde 2 und 3, ohne Browser und Datenbank, mit gestellter Uhr:
 * NeueBedingungen (Fassung gilt während der Sitzung), useLiveZuschauer (Ende der Sendung),
 * useKartenNummern (45-Sekunden-Frist), kartenversuche (Kennung bleibt bis zur Bestätigung),
 * zustandBehalten (Likes fehlen: bekannte bleiben).
 */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
let uhrzeit = 1e12, wecker = [], wnr = 0;
Date.now = () => uhrzeit;
const zeitgeber = (wdh) => (f, ms) => { wecker.push({ nr: ++wnr, am: uhrzeit + ms, f, ms: wdh ? ms : 0 }); return wnr; };
const loesche = (nr) => { wecker = wecker.filter((w) => w.nr !== nr); };
const ruhe = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const vor = async (ms) => { const ende = uhrzeit + ms; for (;;) { const w = wecker.filter((x) => x.am <= ende).sort((a, b) => a.am - b.am)[0]; if (!w) break; uhrzeit = w.am; if (w.ms) w.am += w.ms; else loesche(w.nr); w.f(); await ruhe(); } uhrzeit = ende; await ruhe(); };

/** Kleines React: Zustand, Verweise, Effekte mit Abhängigkeiten. */
const macheReact = () => {
  const R = { zellen: [], i: 0, offen: [], neu: () => {}, zelle(f) { const k = R.i++; return (R.zellen[k] ??= f()); } };
  const gleich = (a, b) => a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  Object.assign(R, {
    useRef: (w) => R.zelle(() => ({ current: w })), useContext: (k) => k, useMemo: (f, d) => { const z = R.zelle(() => ({})); if (!gleich(z.d, d)) { z.w = f(); z.d = d; } return z.w; },
    useCallback: (f, d) => R.useMemo(() => f, d), createElement: (typ, props, ...kinder) => ({ typ, props: props ?? {}, kinder }), Fragment: 'F', forwardRef: (f) => f,
    useState: (w) => { const z = R.zelle(() => ({ w: typeof w === 'function' ? w() : w })); return [z.w, (n) => { const neu = typeof n === 'function' ? n(z.w) : n; if (!Object.is(neu, z.w)) { z.w = neu; R.schmutz = true; } }]; },
    useEffect: (f, d) => { const z = R.zelle(() => ({})); if (!d || !gleich(z.d, d)) { z.d = d; R.offen.push(() => { z.weg?.(); z.weg = f(); }); } },
  });
  R.zeichne = (f) => { let aus; do { R.schmutz = false; R.i = 0; aus = f(); const o = R.offen; R.offen = []; o.forEach((e) => e()); } while (R.schmutz); return aus; };
  return R;
};
const laden = (datei, module) => { const m = { exports: {} }; new Function('module', 'exports', 'require', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'console', ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', datei), 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022', jsx: 'react', esModuleInterop: true } }).outputText)(
  m, m.exports, (n) => { for (const [k, v] of Object.entries(module)) if (n === k || n.endsWith(k)) return v; return new Proxy({}, { get: (_o, k) => (k === '__esModule' ? false : k === 'themenStyles' ? () => ({}) : () => ({})) }); }, zeitgeber(false), loesche, zeitgeber(true), loesche, { ...console, warn() {} }); return m.exports; };
const appState = () => { const h = new Set(); return { currentState: 'active', addEventListener: (_n, f) => { h.add(f); return { remove: () => h.delete(f) }; }, wechsel(s) { this.currentState = s; h.forEach((f) => f(s)); }, h }; };
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };

(async () => {
  { // ---- NeueBedingungen
    const R = macheReact(), A = appState(), client = {}; let antwort = { ok: true, liste: [] }, fragen = 0, haengt = null;
    const Einwilligung = { offen: () => { fragen++; return haengt ? new Promise((ok) => { haengt.push(ok); }) : Promise.resolve(antwort); } };
    const { NeueBedingungen } = laden('components/NeueBedingungen.tsx', { react: Object.assign(R, { default: R }), 'react-native': { AppState: A, View: 'View', ScrollView: 'S' }, '/einwilligung': Einwilligung,
      SupabaseContext: { useSupabase: () => ({ supabase: client }) }, AuthContext: { AuthContext: { user: { id: 'u' } } }, 'constants/design': { useFarbthema() {}, colors: {}, radius: {}, spacing: {}, typography: {}, themenStyles: () => ({}) } });
    const bild = () => R.zeichne(() => NeueBedingungen({ children: 'APP' })); const offen = () => { const b = bild(); return b.kinder.includes('APP') ? 'app' : b.props.liste ? 'blatt' : 'leer'; };
    offen(); await ruhe(); pruefe('Nichts offen: Die App ist da', offen() === 'app');
    antwort = { ok: true, liste: [{ dokument: 'nutzungsbedingungen', version: 3 }] };
    await vor(5 * 60000 + 1); pruefe('Fassung gilt während der Sitzung: spätestens nach fünf Minuten das Blatt', offen() === 'blatt', offen());
    antwort = { ok: false, liste: [] }; await vor(5 * 60000); pruefe('Netz weg beim Nachsehen: Das Blatt bleibt', offen() === 'blatt');
    bild().props.fertig(); antwort = { ok: true, liste: [] }; pruefe('Zugestimmt: App wieder da', offen() === 'app');
    A.wechsel('background'); await vor(20000); antwort = { ok: true, liste: [{ dokument: 'x', version: 1 }] }; let f = fragen; A.wechsel('active'); await ruhe(); pruefe('Kurz weg (unter einer Minute): keine zusätzliche Frage', fragen === f);
    A.wechsel('background'); await vor(120000); A.wechsel('active'); await ruhe(); pruefe('Rückkehr: Das Blatt steht sofort da', offen() === 'blatt');
    // Eine Frage ist unterwegs, dann wird zugestimmt: Die alte Antwort holt das Blatt nicht zurück.
    haengt = []; await vor(5 * 60000); bild().props.fertig(); offen(); haengt.forEach((ok) => ok(antwort)); await ruhe(); pruefe('Alte Antwort nach dem Zustimmen zählt nicht', offen() === 'app', offen());
    f = fragen; A.wechsel('background'); await vor(30 * 60000); pruefe('Im Hintergrund wird nicht gefragt', fragen === f);
  }
  { // ---- useLiveZuschauer
    wecker = []; const R = macheReact(), A = appState(); let zahl = 3, stufe = 'laeuft', fehler = null;
    const client = { rpc: async (n) => (fehler ? { data: null, error: fehler } : { data: n === 'stream_zuschauen' ? zahl : stufe, error: null }) };
    const { useLiveZuschauer } = laden('lib/liveZuschauer.ts', { react: R, 'react-native': { AppState: A }, 'expo-crypto': { randomUUID: () => 'p' } });
    const stand = () => R.zeichne(() => useLiveZuschauer(client, 's'));
    stand(); await ruhe(); pruefe('Läuft: Zahl und Stufe', stand().zahl === 3 && stand().stufe === 'laeuft');
    zahl = null; stufe = 'unterbrochen'; await vor(4000); pruefe('Lebenszeichen fehlt: unterbrochen, keine Zahl', stand().zahl === null && stand().stufe === 'unterbrochen');
    stufe = 'beendet'; await vor(4000); pruefe('Beendet', stand().stufe === 'beendet');
    fehler = { message: 'Netz' }; await vor(20000); pruefe('Netz weg: beendet bleibt beendet', stand().stufe === 'beendet');
  }
  { // ---- useKartenNummern
    wecker = []; const R = macheReact(), A = appState(); const ich = 'aaaaaaaa-0000-4000-8000-000000000001'; let geben = () => Promise.resolve({ [ich]: '+49 1' });
    const { useKartenNummern } = laden('lib/useKartenNummern.ts', { react: R, 'react-native': { AppState: A }, aktionen: { kartenNummern: () => geben() } });
    const client = {}, liste = [{ id: ich, kontakt: {} }]; const nr = () => R.zeichne(() => useKartenNummern(client, true, liste))[ich];
    nr(); await ruhe(); pruefe('Nummer steht an der Karte', nr() === '+49 1');
    geben = () => new Promise(() => {}); await vor(44000); pruefe('Nächste Frage hängt: bis 45 s gilt die Bestätigung', nr() === '+49 1');
    await vor(1500); pruefe('… danach ist die Nummer weg', nr() === undefined);
    geben = () => Promise.resolve({}); await vor(30000); pruefe('Widerrufen: bleibt weg', nr() === undefined);
  }
  { // ---- kartenversuche
    const speicher = new Map(); const AS = { getItem: async (k) => speicher.get(k) ?? null, setItem: async (k, v) => { speicher.set(k, v); }, removeItem: async (k) => { speicher.delete(k); } };
    const { kartenversuche } = laden('lib/kartenversuche.ts', { 'async-storage': { default: AS, __esModule: true }, 'expo-crypto': { randomUUID: () => 'neu' } });
    await kartenversuche('ich', 'anna').merken('c1', 'k1'); uhrzeit += 9 * 86400000;
    pruefe('Nach neun Tagen und Neustart: dieselbe Kennung', (await kartenversuche('ich', 'anna').offen('c1')) === 'k1');
    pruefe('Andere Person, anderer Chat: keine', (await kartenversuche('ich', 'ben').offen('c1')) === null && (await kartenversuche('ich', 'anna').offen('c2')) === null);
    await kartenversuche('ich', 'anna').fertig('c1'); pruefe('Bestätigt: Kennung weg', (await kartenversuche('ich', 'anna').offen('c1')) === null);
  }
  { // ---- zustandBehalten
    const q = fs.readFileSync(path.join(__dirname, '../contexts/DatenContext.tsx'), 'utf8'), a = q.indexOf('function zustandBehalten'), b = q.indexOf('\n}\n', a) + 2;
    const behalten = new Function(ts.transpileModule(q.slice(a, b), { compilerOptions: { target: 'es2022' } }).outputText + ';return zustandBehalten')();
    const alt = { ichId: 'u', chats: [1], posts: [{ id: 'p', liked: true, saved: true, likes: 4 }], videos: [], clips: [] };
    const neu = { ichId: 'u', zustandFehlt: true, chats: [1, 2], posts: [{ id: 'p', liked: false, saved: false, likes: 5 }, { id: 'n', liked: false, saved: false, likes: 0 }], videos: [], clips: [] };
    const e = behalten(neu, alt);
    pruefe('Likes fehlen: bekannte bleiben an, Zahlen und Chats sind neu', e.posts[0].liked && e.posts[0].saved && e.posts[0].likes === 5 && e.chats.length === 2 && !e.posts[1].liked);
    pruefe('Anderes Konto: nichts wird übernommen', !behalten({ ...neu, ichId: 'v' }, alt).posts[0].liked);
    pruefe('Alles da: der neue Stand gilt', !behalten({ ...neu, zustandFehlt: false }, alt).posts[0].liked);
  }
  console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
