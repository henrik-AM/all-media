#!/usr/bin/env node
/**
 * Codex Runde 1 zu OF Allein 22 und 15, ohne Browser und Datenbank:
 * useListensprung (Grenze, Kennung statt Platz, Abbruch) und useLiveUmfrage (alte Stimmantwort öffnet nichts wieder).
 */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const React = {
  useRef: (w) => React.zelle(() => ({ current: w })), useCallback: (f) => f, useEffect: () => {},
  useState: (w) => { const z = React.zelle(() => ({ w })); return [z.w, (n) => { z.w = n; }]; },
  zellen: [], nr: 0, zelle(neu) { const i = React.nr++; return (React.zellen[i] ??= neu()); },
};
const laden = (datei) => { const m = { exports: {} }; new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', datei), 'utf8'), { compilerOptions: { module: 'commonjs', target: 'es2022' } }).outputText)(m, m.exports, (n) => n === 'react' ? React : {}); return m.exports; };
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
  pruefe('Liste ordnet sich neu: Der Sprung landet auf derselben Kennung', ziele.at(-1) === 'b40' && ziele.length === 2, ziele.join());
  misst = false; ziele = []; sprung.springen('b40'); sprung.abbrechen(); await warte(300);
  pruefe('Selbst ziehen bricht ab', ziele.length === 1, ziele.length);
  ziele = []; sprung.springen('b40'); eintraege = eintraege.filter((e) => e.id !== 'b40'); neu(); await warte(300);
  pruefe('Ziel verschwindet: kein Sprung auf den Nachbarn', ziele.length === 1, ziele.join());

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
