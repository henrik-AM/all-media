/**
 * Nachholen und Rückwege im Chat (OF Allein 24, Codex Runde 3), ohne Netz und ohne Gerät:
 * Abstand der Wiederholungen, überlappende Bearbeitungen, Tipp auf die Statusleiste (iPhone), Schlösser.
 * React ist nachgebaut; das ersetzt keine Abnahme auf dem Gerät.
 *
 * Start: node test/_nachholen_einheit.js      QUELLE=<Worktree>: gegen einen anderen Stand
 */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const W = process.env.QUELLE || path.join(__dirname, '../..');
const Abgleich = require('../../gemeinsam/chatabgleich'), Erstellen = require('../../gemeinsam/erstellen');
let ok = 0, fehl = 0; console.warn = () => {};
const pruefe = (n, b, i) => { b ? ok++ : fehl++; console.log((b ? '  OK   ' : '  FEHL ') + n + (b ? '' : `  (${String(i).slice(0, 300)})`)); };
const js = (t) => ts.transpileModule(t, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const lies = (d) => fs.readFileSync(path.join(W, 'app', d), 'utf8');
const ruhe = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };

/** Uhr von Hand: Zeit und Zeitgeber laufen nur mit `vor()`. */
const uhrwerk = () => {
  let t = 1e6, nr = 0; const l = new Map();
  const U = {
    Date: { now: () => t }, setTimeout: (f, ms = 0) => { l.set(++nr, { f, um: t + ms }); return nr; }, clearTimeout: (i) => l.delete(i),
    setInterval: (f, ms) => { l.set(++nr, { f, um: t + ms, ms }); return nr; }, clearInterval: (i) => l.delete(i),
    vor: async (ms) => { const bis = t + ms; await ruhe(); for (;;) { const n = [...l].filter(([, z]) => z.um <= bis).sort((a, b) => a[1].um - b[1].um)[0]; if (!n) break; const [i, z] = n; t = Math.max(t, z.um); if (z.ms) z.um += z.ms; else l.delete(i); z.f(); await ruhe(); } t = bis; },
  }; return U;
};
/** Das Nötigste von React: Zustände, Refs, Effekte mit Abhängigkeiten, Neuzeichnen bei setState. */
const reaktion = () => {
  const z = []; let i = 0, neu = true, eff = []; const gleich = (a, b) => a && b && a.length === b.length && a.every((x, k) => Object.is(x, b[k]));
  const merk = (f, d) => { const k = i++; if (!z[k] || !gleich(z[k].d, d)) z[k] = { w: f(), d }; return z[k].w; };
  const R = {
    useState: (a) => { const k = i++; if (!z[k]) { z[k] = { w: typeof a === 'function' ? a() : a }; z[k].s = (w) => { const n = typeof w === 'function' ? w(z[k].w) : w; if (!Object.is(n, z[k].w)) { z[k].w = n; neu = true; } }; } return [z[k].w, z[k].s]; },
    useRef: (a) => { const k = i++; return (z[k] ||= { current: a }); }, useMemo: merk, useCallback: (f, d) => merk(() => f, d),
    useEffect: (f, d) => { const k = i++; if (z[k] && gleich(z[k].d, d)) return; const alt = z[k]; z[k] = { d }; eff.push(() => { alt?.ab?.(); z[k].ab = f(); }); },
  };
  return { R, zeichne: (f) => { let w; for (let n = 0; neu && n < 50; n++) { neu = false; i = 0; eff = []; w = f(); eff.forEach((e) => e()); R.letztes = w; } return R.letztes; }, anstossen: () => { neu = true; } };
};
const suche = (datei, passt) => { const q = ts.createSourceFile(datei, lies(datei), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX); let r; const v = (n) => { if (!r && passt(n, q)) r = n; ts.forEachChild(n, v); }; v(q); return r.getText(q); };
const CHAT = 'screens/messenger/ChatDetailScreen.tsx';

async function takt() {
  console.log('Takt: Nachholen mit wachsendem Abstand');
  const effekt = suche(CHAT, (n, q) => ts.isArrowFunction(n) && ts.isCallExpression(n.parent) && n.parent.expression.getText(q) === 'useEffect' && n.getText(q).includes('let erfolgreicheSchluesselId'));
  const lauf = async (scheitert) => {
    const U = uhrwerk(); let offen = false, alt = 0, abruf = 0, klingel;
    const abh = {
      supabase: {}, ichId: 'ich', chat: { id: 'c' }, istKanal: true, messagesRef: { current: [{ id: '1' }] }, CURRENT_USER_ID: 'me', ...U, console: { warn() {} },
      ChatAbgleich: { ...Abgleich, klingelHoeren: (_c, _t, f, v) => { klingel = f; v(true); return () => {}; } }, AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
      ladeChatStand: async () => { abruf++; return 'gleich'; }, ladeKanalNachrichten: async () => [{ id: '1' }], setMessages() {}, setGeladen() {}, nachUnten() {}, kartenNachsehen() {}, Aktion: {}, meinSchluessel: async () => null,
      altesFaellig: () => offen, altesNachsehen: async () => { alt++; offen = scheitert(U.Date.now()); return !offen; }, fensterGeaendert: async () => null,
    };
    const stop = new Function(...Object.keys(abh), `${js('const effekt = ' + effekt)}; return effekt();`)(...Object.values(abh));
    await ruhe(); return { U, klingel: () => klingel(), stop, zahl: () => alt, abrufe: () => abruf };
  };
  const a = await lauf(() => true); a.klingel(); await a.U.vor(0); await a.U.vor(600000);
  pruefe('Scheitert es dauernd, höchstens 16 Versuche in 10 Minuten', a.zahl() >= 8 && a.zahl() <= 16, `${a.zahl()} Versuche, ${a.abrufe()} Abrufe`);
  const vor = a.zahl(); a.klingel(); await a.U.vor(0); pruefe('Eine neue Klingel sieht trotzdem sofort nach', a.zahl() === vor + 1, a.zahl() - vor); a.stop();
  let bis = 0; const b = await lauf((t) => t < bis); bis = b.U.Date.now() + 5000; b.klingel(); await b.U.vor(0); await b.U.vor(13000);
  pruefe('Nach kurzem Ausfall ist es binnen 13 s nachgeholt', b.zahl() >= 2 && !b.stop(), b.zahl());
  const da = b.zahl(); const c = await lauf(() => false); c.klingel(); await c.U.vor(0); const n = c.zahl(); await c.U.vor(600000); pruefe('Ohne Fehler fragt nichts nach', c.zahl() === n && da > 0, c.zahl() - n); c.stop();
}

async function bearbeiten() {
  console.log('Bearbeiten: zwei gleichzeitig');
  const senden = suche(CHAT, (n, q) => ts.isVariableDeclaration(n) && n.name.getText(q) === 'send');
  const stelle = senden.slice(senden.indexOf('    if (bearbeitet) {'), senden.indexOf('    // Der Entwurf sollte erst geplant'));
  const lauf = () => {
    const ref = { current: [{ id: '1', text: 'Alt' }] }, warten = [];
    const abh = { messagesRef: ref, setBearbeitet() {}, setDraft() {}, onNotice() {}, istKanal: false, bearbeitungen: { current: new Map() },
      setMessages: (f) => { ref.current = f(ref.current); }, aktionen: { nachrichtBearbeiten: (_i, _t, zurueck) => new Promise((r) => warten.push((gut) => { if (!gut) zurueck(); r(); })) } };
    const f = new Function(...Object.keys(abh), `return async (bearbeitet, text) => { ${js(stelle.replace(/return;\s*}\s*$/, 'return; }')) } }`)(...Object.values(abh));
    return { ref, text: () => ref.current[0].text, tippe: (t) => void f(ref.current[0], t), fertig: async (i, gut) => { warten[i](gut); await ruhe(); } };
  };
  for (const [name, folge, soll] of [
    ['Beide scheitern der Reihe nach: Der alte Text steht', [[0, false], [1, false]], 'Alt'], ['Beide scheitern umgekehrt: Der alte Text steht', [[1, false], [0, false]], 'Alt'],
    ['Erste gespeichert, zweite scheitert: Der erste Text steht', [[0, true], [1, false]], 'Eins'], ['Erste scheitert, zweite gespeichert: Der zweite Text steht', [[0, false], [1, true]], 'Zwei'],
  ]) { const l = lauf(); l.tippe('Eins'); l.tippe('Zwei'); for (const [i, g] of folge) await l.fertig(i, g); pruefe(name, l.text() === soll, l.text()); }
  const l = lauf(); l.tippe('Eins'); await l.fertig(0, false); pruefe('Eine allein scheitert: Der alte Text steht', l.text() === 'Alt' && !l.ref.current[0].bearbeitet, l.text());
  l.tippe('Eins'); l.ref.current = [{ id: '1', text: '', zurueckgenommen: true }]; await l.fertig(1, false); pruefe('Inzwischen gelöscht: Der Text kommt nicht zurück', l.text() === '', l.text());
}

async function statusleiste() {
  console.log('Statusleiste (iPhone): Suchsprung');
  const lauf = async (os) => {
    const U = uhrwerk(), { R, zeichne } = reaktion(), spruenge = [], m = { exports: {} };
    const stubs = { react: R, 'react-native': { Platform: { OS: os }, FlatList: {} }, './chatverlauf': { aelteresFenster: () => 0, treffer: (l, t) => l.filter((x) => x.text.includes(t)), LANGER_VERLAUF: 2500, ALTES_PAUSE_MS: 60000 } };
    new Function('require', 'module', 'exports', 'Date', 'setTimeout', 'clearTimeout', js(lies('lib/useChatVerlauf.ts')))((n) => stubs[n] ?? Abgleich, m, m.exports, U.Date, U.setTimeout, U.clearTimeout);
    const messages = Array.from({ length: 100 }, (_, i) => ({ id: 'n' + i, text: i === 50 ? 'Nadel' : 'Heu' }));
    const p = { client: null, ichId: 'ich', ort: { chatId: 'c', kanal: false }, geladen: true, messages, messagesRef: { current: messages }, setMessages() {}, listRef: { current: { scrollToIndex: (o) => spruenge.push(o.index), scrollToOffset() {}, getNativeScrollRef: () => null, getScrollResponder: () => null } } };
    const h = () => zeichne(() => m.exports.useChatVerlauf(p)); const roll = (y) => h().liste.onScroll({ nativeEvent: { contentOffset: { y }, contentSize: { height: 9000 }, layoutMeasurement: { height: 800 } } });
    h(); roll(8200); await U.vor(4000); return { U, h, roll, spruenge };
  };
  const a = await lauf('ios'); a.h().sucheOeffnen(); a.h().suche.suchen('Nadel'); a.h(); for (let y = 7800; y >= 4200; y -= 400) { a.roll(y); await a.U.vor(16); } a.h(); await a.U.vor(1500); a.h();
  pruefe('Tipp auf die Statusleiste während der Suche: kein Sprung zum Treffer', a.spruenge.length === 0, a.spruenge.join());
  a.h().suche.weiter(1); await a.U.vor(200); pruefe('… der Pfeil führt weiter hin', a.spruenge.includes(50), a.spruenge.join());
  const b = await lauf('ios'); b.h().sucheOeffnen(); b.h().suche.suchen('Nadel'); b.h(); await b.U.vor(400); const vorher = b.spruenge.length; for (const y of [8000, 7000, 6000, 5000, 4500]) b.roll(y); await b.U.vor(1000);
  pruefe('Ohne Tipp springt die Suche, und der eigene Sprung bricht sich nicht ab', vorher > 0 && b.spruenge.length > vorher, `${vorher} ${b.spruenge.length}`);
  const c = await lauf('ios'); c.roll(7800); await c.U.vor(500); c.roll(7850); pruefe('Einzelner Satz beim Nachmessen: Die Liste folgt weiter', c.h().darfAnsEnde());
  const d = await lauf('ios'); for (const y of [7800, 7400, 7000, 6600]) d.roll(y); await d.U.vor(1000); pruefe('Hochgerollt ohne Finger: Nichts zieht ans Ende', !d.h().darfAnsEnde());
}

async function schloesser() {
  console.log('Schlösser: späterer Ladefehler');
  const U = uhrwerk(), { R, zeichne, anstossen } = reaktion(); let abruf = 0, kaputt = false; const db = { a: true };
  const abh = { ...R, ...U, useSupabase: () => ({ supabase: db }), useDaten: () => ({ ichId: 'ich' }), Erstellen: { ...Erstellen, zusatzLaden: async () => { abruf++; return kaputt ? { bild: {}, kanal: {} } : { bild: {}, kanal: Object.fromEntries(Object.keys(db).map((k) => [k, { id: k, privat: true }])) }; } } };
  const hook = new Function(...Object.keys(abh), `${js('const ' + suche('screens/communities/CommunityDetailScreen.tsx', (n, q) => ts.isVariableDeclaration(n) && n.name.getText(q) === 'useUnterthemen'))}; return useUnterthemen;`)(...Object.values(abh));
  let com = { id: 'c', unterthemen: [{ id: 'a' }] }; const h = () => zeichne(() => hook(com));
  h(); await U.vor(100); pruefe('Fehlendes Schloss kommt nach', h()[0].privat === true);
  kaputt = true; db.b = true; com = { id: 'c', unterthemen: [{ id: 'a' }, { id: 'b' }] }; anstossen(); h(); await U.vor(100); h(); kaputt = false; await U.vor(4100); const l = h();
  pruefe('Neues Unterthema nach weiterem Ladefehler: Auch sein Schloss kommt', l[1].privat === true && l[0].privat === true, JSON.stringify(l));
  const n = abruf; await U.vor(60000); h(); pruefe('Danach fragt nichts mehr nach', abruf === n, abruf - n);
  kaputt = true; db.d = true; com = { id: 'c', unterthemen: [...com.unterthemen, { id: 'd' }] }; anstossen(); h(); await U.vor(120000); h(); pruefe('Bleibt es kaputt, höchstens fünf Versuche', abruf - n === 5, abruf - n);
}

(async () => {
  for (const t of [takt, bearbeiten, statusleiste, schloesser]) try { await t(); } catch (e) { pruefe(`${t.name} läuft durch`, false, e.stack); }
  console.log(`\n${ok} von ${ok + fehl} Prüfungen bestanden`); process.exit(fehl ? 1 : 0);
})();
