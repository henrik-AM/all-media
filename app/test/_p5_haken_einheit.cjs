#!/usr/bin/env node
/**
 * Codex Runde 1 zu OF Allein 22 und 15, ohne Browser und Datenbank:
 * useListensprung (Grenze, Kennung statt Platz, Abbruch) und useLiveUmfrage (alte Stimmantwort öffnet nichts wieder).
 */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const React = {
  useRef: (w) => React.zelle(() => ({ current: w })), useCallback: (f) => f, useEffect: () => {}, useMemo: (f) => f(),
  useState: (w) => { const z = React.zelle(() => ({ w })); return [z.w, (n) => { z.w = n; }]; },
  zellen: [], nr: 0, zelle(neu) { const i = React.nr++; return (React.zellen[i] ??= neu()); },
};
const laden = (datei) => { const m = { exports: {} }; new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', datei), 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022' } }).outputText)(m, m.exports, (n) => n === 'react' ? React : n === 'react-native' ? { Platform: { OS: laden.os ?? 'ios' } } : {}); return m.exports; };
const zeichnen = (f) => { React.nr = 0; return f(); };
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const { useListensprung } = laden('listensprung.ts');
  let eintraege = [...Array(50)].map((_, i) => ({ id: 'b' + i })), misst = false, ziele = [], sprung, gemessen = 5, schritt = 0;
  const liste = { current: { scrollToOffset: () => {}, scrollToIndex: ({ index }) => { ziele.push(eintraege[index].id); if (!misst && gemessen < index) sprung.onScrollToIndexFailed({ index, averageItemLength: 100, highestMeasuredFrameIndex: (gemessen += schritt) }); } } };
  const neu = () => { sprung = zeichnen(() => useListensprung(liste, eintraege)); };
  neu(); sprung.springen('b40'); await warte(1800);
  pruefe('Misst die Liste nie: Schluss nach 11 Versuchen', ziele.length === 11, ziele.length);
  ziele = []; schritt = 2; sprung.springen('b40'); await warte(2600);
  pruefe('Misst die Liste langsam weiter: Der Sprung kommt an', ziele.length > 12 && gemessen >= 40, `${ziele.length} Versuche, gemessen ${gemessen}`);
  gemessen = 5; schritt = 0; ziele = []; sprung.springen('b40'); await warte(50); eintraege = [{ id: 'neu' }, ...eintraege]; neu(); misst = true; await warte(200);
  pruefe('Liste ordnet sich neu: Der Sprung landet auf derselben Kennung', ziele.length === 3 && ziele.every((z) => z === 'b40'), ziele.join());
  misst = false; ziele = []; sprung.springen('b40'); sprung.abbrechen(); await warte(300);
  pruefe('Selbst ziehen bricht ab', ziele.length === 1, ziele.length);
  ziele = []; sprung.springen('b40'); eintraege = eintraege.filter((e) => e.id !== 'b40'); neu(); await warte(300);
  pruefe('Ziel verschwindet: kein Sprung auf den Nachbarn', ziele.length === 1, ziele.join());

  // OF Allein 25: Nach der Landung hält der Beitrag seinen Platz, bis jemand selbst rollt.
  for (const os of ['ios', 'android', 'web']) {
    laden.os = os; const { useListensprung: haken } = laden('listensprung.ts'), nach = os === 'android' ? 8 : 1;
    eintraege = [...Array(50)].map((_, i) => ({ id: 'b' + i })); misst = true; React.zellen = [];
    const auf = () => { sprung = zeichnen(() => haken(liste, eintraege)); }; auf();
    ziele = []; sprung.springen('b40'); await warte(1300);
    pruefe(`${os}: nach der Landung ${nach}-mal nachgefasst, dann Ruhe`, ziele.length === 1 + nach, ziele.length);
    ziele = []; sprung.nachmessen(); await warte(1300); pruefe(`${os}: Darüber lädt etwas nach, der Beitrag wird wieder angesprungen`, ziele.length === 1 + nach && ziele.every((z) => z === 'b40'), ziele.join());
    ziele = []; sprung.nachmessen(); sprung.abbrechen(); sprung.nachmessen(); await warte(300); pruefe(`${os}: Wer selbst zieht, wird danach nicht zurückgeholt`, !ziele.length, ziele.join());
    ziele = []; sprung.springen('b40'); eintraege = eintraege.filter((e) => e.id !== 'b40'); auf(); await warte(50); ziele = []; sprung.nachmessen(); await warte(300); pruefe(`${os}: Beitrag verschwindet nach der Landung, kein Sprung auf den Nachbarn`, !ziele.length, ziele.join());
    pruefe(`${os}: Rad, Finger und Tasten brechen nur im Browser ab`, ['onWheel', 'onPointerDown', 'onTouchMove', 'onKeyDown'].every((k) => (k in sprung.griffe) === (os === 'web')));
    const jetzt = Date.now; ziele = []; eintraege = [...Array(50)].map((_, i) => ({ id: 'b' + i })); auf(); sprung.springen('b40'); await warte(1300); ziele = []; Date.now = () => jetzt() + 16000; sprung.nachmessen(); await warte(200); Date.now = jetzt; pruefe(`${os}: nach 5 s wird nichts mehr verschoben`, !ziele.length, ziele.join());
  }

  React.zellen = [];
  const { useLiveUmfrage } = laden('liveUmfrage.ts');
  const offen = { id: 'u', frage: 'F', antworten: ['a', 'b'], beendet: false, eigene: 0, gesamt: 1, stimmen: [1, 0] }, zu = { ...offen, beendet: true };
  let antwortStimme;
  const client = { rpc: (n) => n === 'stream_umfrage_stimmen' ? new Promise((ok) => { antwortStimme = () => ok({ data: offen }); }) : Promise.resolve({ data: zu }) };
  const haken = () => zeichnen(() => useLiveUmfrage(client, 'p'));
  const lauf = haken().stimmen('u', '0'); await warte(5);
  // Eine zweite Aktion startet später und antwortet zuerst: beendet.
  await haken().beenden('u'); pruefe('Neuerer Stand: beendet', haken().umfrage?.beendet === true);
  antwortStimme(); await lauf; await warte(5);
  pruefe('Alte Stimmantwort öffnet die beendete Abstimmung nicht wieder', haken().umfrage?.beendet === true);
  console.log(`\n${gut} von ${alle} Prüfungen bestanden`); process.exit(gut === alle ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
