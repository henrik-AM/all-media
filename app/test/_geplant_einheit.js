/**
 * Geplante Nachrichten ohne Server: Zeitpunkte in mehreren Zeitzonen samt
 * Umstellung und das Kuvert für ein später angemeldetes Gerät.
 */
const path = require('path'), fs = require('fs'), Module = require('module'), { execFileSync } = require('child_process');
const W = path.join(__dirname, '../..');
const ts = require(path.join(W, 'app/node_modules/typescript'));
let gut = 0, alle = 0;
const pruefe = (n, w, z = '') => { alle++; if (w) gut++; console.log(`  ${w ? 'OK  ' : 'FEHL'} ${n}${w ? '' : ` — ${z}`}`); };
const laden = (datei) => {
  const voll = path.join(W, 'app', datei);
  const m = new Module(voll); m.filename = voll; m.paths = Module._nodeModulePaths(path.dirname(voll));
  m._compile(ts.transpileModule(fs.readFileSync(voll, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, voll);
  return m.exports;
};
const { planzeitFehler, planzeitText, doppelteUhrzeit } = laden('lib/planzeit.ts');

if (process.argv[2] === 'zone') {
  const [, , , j, mo, t, h, mi] = process.argv.map(Number);
  const d = new Date(j, mo - 1, t, h, mi);
  console.log(JSON.stringify({ beide: doppelteUhrzeit(d), von: doppelteUhrzeit(new Date(d.getTime() + 3600000)), iso: d.toISOString(), text: planzeitText(d, new Date(2027, 0, 1)), spaeter: planzeitText(new Date(d.getTime() + 3600000), new Date(2027, 0, 1)) }));
  process.exit(0);
}
const zone = (tz, ...teile) => JSON.parse(execFileSync(process.execPath, [__filename, 'zone', ...teile.map(String)], { env: { ...process.env, TZ: tz } }));

console.log('\n1. Zeitpunkte');
const B = 'Europe/Berlin';
pruefe('Winterzeit', zone(B, 2027, 1, 15, 18, 30).iso === '2027-01-15T17:30:00.000Z');
pruefe('Sommerzeit', zone(B, 2027, 7, 15, 18, 30).iso === '2027-07-15T16:30:00.000Z');
const luecke = zone(B, 2027, 3, 28, 2, 30);
pruefe('28.03.2027 02:30 gibt es nicht: gezeigt und gesendet wird 03:30', luecke.iso === '2027-03-28T01:30:00.000Z' && /03:30 Uhr$/.test(luecke.text), JSON.stringify(luecke));
const doppelt = zone(B, 2027, 10, 31, 2, 30);
pruefe('31.10.2027 02:30 gibt es zweimal: Anzeige unterscheidet sie', /02:30 Uhr \(Sommerzeit\)$/.test(doppelt.text) && /02:30 Uhr \(Winterzeit\)$/.test(doppelt.spaeter), JSON.stringify(doppelt));
pruefe('… und beide sind wählbar, von jeder aus', [doppelt.beide, doppelt.von].every((b) => JSON.stringify(b) === '["2027-10-31T00:30:00.000Z","2027-10-31T01:30:00.000Z"]') && zone(B, 2027, 10, 31, 18, 30).beide === null, JSON.stringify(doppelt));
const insel = ['2027-04-03T14:45:00.000Z', '2027-04-03T15:15:00.000Z'];
pruefe('Lord-Howe-Insel, 30 Minuten: 01:45 gibt es zweimal', JSON.stringify(zone('Australia/Lord_Howe', 2027, 4, 4, 1, 45).beide) === JSON.stringify(insel), JSON.stringify(zone('Australia/Lord_Howe', 2027, 4, 4, 1, 45)));
pruefe('Sonst steht kein Zusatz da', /18:30 Uhr$/.test(zone(B, 2027, 10, 31, 18, 30).text) && /01:30 Uhr$/.test(zone(B, 2027, 10, 31, 1, 30).text));
pruefe('New York und Kolkata', zone('America/New_York', 2027, 7, 15, 18, 30).iso === '2027-07-15T22:30:00.000Z' && zone('Asia/Kolkata', 2027, 7, 15, 18, 30).iso === '2027-07-15T13:00:00.000Z');
const jetzt = new Date(2026, 11, 31, 22, 0);
pruefe('Heute und Morgen, auch über den Jahreswechsel', planzeitText(new Date(2026, 11, 31, 23, 5), jetzt) === 'Heute, 23:05 Uhr' && planzeitText(new Date(2027, 0, 1, 0, 5), jetzt) === 'Morgen, 00:05 Uhr' && /^Sa?\S*,? 0?2\.01\.2027/.test(planzeitText(new Date(2027, 0, 2, 9, 0), jetzt)), planzeitText(new Date(2027, 0, 2, 9, 0), jetzt));
pruefe('Vergangenheit, jetzt und über ein Jahr gehen nicht', [new Date(jetzt - 1), jetzt, new Date(2028, 0, 2), new Date(NaN)].every((d) => planzeitFehler(d, jetzt)) && planzeitFehler(new Date(2027, 11, 30), jetzt) === null);

console.log('\n2. Kuvert nachlegen');
const K = require(path.join(W, 'gemeinsam/krypto.js'));
K.zufallsquelleSetzen((x, n) => { x.set(require('crypto').randomBytes(n)); });
const [a, b, neu, fremd] = Array.from({ length: 4 }, () => K.schluesselpaarErzeugen());
const kontext = { id: 'n1', chatId: 'c1', senderId: 'a', zeit: '2027-07-15T16:30:00.000Z' };
const p = K.verschluesseln('Geheimer Plan', a.geheim, [{ id: 'A', oeffentlich: a.oeffentlich }, { id: 'B', oeffentlich: b.oeffentlich }], kontext);
const kopf = { version: p.version, chiffre: p.chiffre, nonce: p.nonce, absender: p.absender, kontext };
const n = K.kuvertNachlegen(p.kuverts[0], p.absender, a.geheim, neu.oeffentlich);
pruefe('Neues Gerät liest mit nachgelegtem Kuvert', K.entschluesseln(kopf, n, neu.geheim) === 'Geheimer Plan');
pruefe('Ein anderes Gerät nicht', K.entschluesseln(kopf, n, fremd.geheim) === null);
pruefe('Nur das verschließende Gerät kann nachlegen', K.kuvertNachlegen(p.kuverts[1], p.absender, b.geheim, neu.oeffentlich) === null);
pruefe('Kaputtes Kuvert ergibt null', K.kuvertNachlegen(p.kuverts[1], p.absender, a.geheim, neu.oeffentlich) === null);
pruefe('Andere Sendezeit öffnet nicht', K.entschluesseln({ ...kopf, kontext: { ...kontext, zeit: '2027-07-15T16:31:00.000Z' } }, p.kuverts[1], b.geheim) === null);
const z = (min) => K.entschluesseln({ ...kopf, kontext: { ...kontext, empfangenAm: new Date(Date.parse(kontext.zeit) + min * 60000).toISOString() } }, p.kuverts[1], b.geheim);
pruefe('Späte Zustellung mit 4 Minuten Abstand geht auf, 6 nicht', z(4) === 'Geheimer Plan' && z(6) === null);

console.log('\n3. Fehlersätze');
const quelle = fs.readFileSync(path.join(W, 'app/lib/useChatKarten.ts'), 'utf8').match(/export const satzVon = [\s\S]*?;\n/)[0];
const satzVon = new Function(ts.transpileModule(quelle.replace('export ', '') + 'return satzVon;', { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText)();
pruefe('Grenze von 100 Plänen: der Satz der Datenbank kommt an', satzVon({ code: '54000', message: 'Du hast schon 100 Nachrichten geplant.' }, 'sonst') === 'Du hast schon 100 Nachrichten geplant.');
pruefe('Technische Fehler bleiben verborgen', satzVon({ code: '42501', message: 'permission denied for table x' }, 'sonst') === 'sonst' && satzVon({ code: '23514', message: 'violates check x' }, 'sonst') === 'sonst');

// Verlorene Antworten (lib/planversuche.ts): je Kennung alle Fassungen, bis feststeht, was daraus wurde.
{
  const { planversuche, gleich } = laden('lib/planversuche.ts'); const v = planversuche('ich', 'chat'), A = { text: 'A', wann: 1 }, B = { text: 'B', wann: 2 };
  v.merken('a', A); v.merken('b', B);
  pruefe('Danach B geplant: A bleibt offen', v.fuerText('A')?.id === 'a' && v.fuerText('B')?.id === 'b');
  v.klar('b'); pruefe('B geklärt: A bleibt offen, auch nach dem Verlassen des Chats', !v.fuerText('B') && planversuche('ich', 'chat').fuerText('A')?.id === 'a');
  pruefe('Anderer Chat und anderes Konto kennen sie nicht', !planversuche('ich', 'x').fuerText('A') && !planversuche('du', 'chat').fuerText('A'));
  v.merken('c', { text: 'im Blatt geändert', wann: 3 }); pruefe('Gebunden an den gesendeten Text, nicht an den Entwurf', !v.fuerText('Entwurf'));
  const vorher = v.fuerId('a'); v.merken('a', { text: 'A2', wann: 1 }); pruefe('Beide Fassungen einer Kennung', v.fuerId('a').fassungen.length === 2 && v.fuerText('A2').id === 'a' && vorher.fassungen.length === 1);
  v.ohne('a', vorher); pruefe('Abgelehnte Fassung zählt nicht', !v.fuerText('A2') && v.fuerText('A').id === 'a');
  v.merken('a', A); pruefe('Derselbe Versuch steht einmal da', v.fuerId('a').fassungen.length === 1 && gleich(v.fuerId('a').fassungen[0], A)); v.klar('a'); v.klar('c');
}
console.log(`\n  ${gut} von ${alle} Prüfungen bestanden`);
process.exitCode = gut === alle ? 0 : 1;
