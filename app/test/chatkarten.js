/** Karten im Chat (gemeinsam/chatkarten.js): Text hin und zurück, Stimmen, Kalender, Erkennung. */
const K = require('../../gemeinsam/chatkarten.js');
let ok = 0, rot = 0;
const p = (name, ist, soll = true) => {
  const gut = JSON.stringify(ist) === JSON.stringify(soll);
  gut ? ok++ : rot++;
  if (!gut) console.log(`✗ ${name}\n   ist  ${JSON.stringify(ist)}\n   soll ${JSON.stringify(soll)}`);
};
const d = (...x) => new Date(...x);

const poll = { frage: ' Pizza\noder  Pasta? ', antworten: ['Pizza', 'Pas\nta', ' '], mehrfach: true };
const t = K.abstimmungAlsText(poll);
p('Abstimmung hin und zurück', K.ausText(t), { art: 'abstimmung', frage: 'Pizza oder Pasta?', antworten: ['Pizza', 'Pas ta'], mehrfach: true });
p('eine Antwort zu wenig', Boolean(K.abstimmungPruefen({ frage: 'a', antworten: ['x', ' '] }).fehler));
p('dreizehn zu viel', Boolean(K.abstimmungPruefen({ frage: 'a', antworten: [...'abcdefghijklm'] }).fehler));
p('zwölf gehen', K.ausText(K.abstimmungAlsText({ frage: 'a', antworten: [...'abcdefghijkl'] })).antworten.length, 12);
p('doppelte Antwort', Boolean(K.abstimmungPruefen({ frage: 'a', antworten: ['X', 'x'] }).fehler));
p('Antwort heißt wie der Schalter', K.ausText(K.abstimmungAlsText({ frage: 'a', antworten: ['x', 'Mehrere Antworten möglich'] })), { art: 'abstimmung', frage: 'a', antworten: ['x', 'Mehrere Antworten möglich'], mehrfach: false });
for (const s of ['', null, '📊', '📊 Abstimmung: a', '📊 Abstimmung: a\n• x', '📊 Abstimmung: a\nx\ny', '📅 Ereignis: a', '📅 Ereignis: a\nBeginn: 31.02.2027, 10:00 Uhr (UTC+01:00)', 'x\n📊 Abstimmung: a\n• x\n• y']) p(`keine Karte: ${JSON.stringify(s)}`, K.ausText(s), null);

const e = { name: 'Grillen\nim Park', beginn: d(2027, 6, 24, 18, 0), ende: d(2027, 6, 24, 22, 30), ort: 'Stadtpark; Eingang, Nord', info: 'Zeile 1\nOrt: Falle\n\nZeile 3' };
const z = K.ausText(K.ereignisAlsText(e));
p('Ereignis hin und zurück', [z.name, +z.beginn, +z.ende, z.ort, z.info, z.abgesagt], ['Grillen im Park', +e.beginn, +e.ende, e.ort, e.info, false]);
p('Ereignis nur Pflicht', K.ausText(K.ereignisAlsText({ name: 'a', beginn: e.beginn })).ende, null);
p('abgesagt', K.ausText(K.ereignisAlsText({ ...e, abgesagt: true })).abgesagt);
p('Ende vor Beginn', Boolean(K.ereignisPruefen({ ...e, ende: e.beginn }).fehler));
p('andere Zeitzone, gleicher Moment', K.ausText('📅 Ereignis: a\nBeginn: 01.01.2027, 01:30 Uhr (UTC-03:30)').beginn.toISOString(), '2027-01-01T05:00:00.000Z');
p('Vorschau', [K.vorschau(t), K.vorschau('Hallo')], ['📊 Abstimmung: Pizza oder Pasta?', null]);
p('Köpfe wie in der Datenbank', [t, K.ereignisAlsText(e), K.ereignisAlsText({ ...e, abgesagt: true })].every((x) => /^(📊 Abstimmung: |📅 Ereignis: |📅 Abgesagt: )/u.test(x)));

const einfach = K.ausText(K.abstimmungAlsText({ frage: 'a', antworten: ['x', 'y'] }));
p('Einfachwahl: nur die erste, Unbekanntes nicht', K.werten(einfach, [{ userId: 'a', auswahl: [0, 1] }, { userId: 'b', auswahl: [7] }, { userId: 'c', auswahl: [1] }], 'c'), { je: [['a'], ['c']], meine: [1], personen: 2 });
p('Mehrfachwahl', K.werten(K.ausText(t), [{ userId: 'a', auswahl: [0, 1, 1] }], 'a'), { je: [['a'], ['a']], meine: [0, 1], personen: 1 });
p('Tippen einfach, mehrfach, zurück', [K.tippen(einfach, [0], 1), K.tippen(K.ausText(t), [1], 0), K.tippen(einfach, [1], 1), K.tippen(z, [0], 2)], [[1], [0, 1], [], [2]]);

const ics = K.alsIcs({ ...z, name: 'Größe, Maß; \\ 😀'.repeat(8) }, 'abc', new Date(1.75e12).toISOString(), d(1.8e12));
p('Kalender: Zeilen ≤ 75 Byte', ics.split('\r\n').every((x) => Buffer.byteLength(x) <= 75));
p('Kalender: UTC und Maske', ics.includes(`DTSTART:${e.beginn.toISOString().replace(/[-:]|\.000/g, '')}`) && ics.includes('LOCATION:Stadtpark\\; Eingang\\, Nord') && ics.includes('UID:abc@all-media.app'));
p('Kalender: Fassung vom Stand der Nachricht', [ics.includes('SEQUENCE:50000000'), K.alsIcs(z, 'x').includes('SEQUENCE:0')], [true, true]);
p('Kalender: Absage', K.alsIcs({ ...z, abgesagt: true }, 'x').includes('STATUS:CANCELLED'));

const a = { id: '1', zustand: 'offen', angelegt: new Date(0).toISOString() };
p('Anfrage läuft nach 24 Stunden ab', [K.anfrageZustand(a, 864e5 - 1), K.anfrageZustand(a, 864e5)], ['offen', 'abgelaufen']);
p('Anfrage angenommen', K.anfrageSatz({ ...a, zustand: 'angenommen', minuten: 60 }, true, 'Bo').stand, 'Angenommen, 1 Stunde');

const bezug = d(2026, 11, 25, 10, 0); // Freitag
const tele = (s) => K.erkennen(s, bezug).filter((x) => x.art === 'telefon').map((x) => x.nummer);
p('Nummern', [tele('Ruf 0151 23456789 an'), tele('+49 (0)30 / 123-4567.'), tele('(0221) 123456'), tele('0049 151 2345678')], [['015123456789'], ['+49301234567'], ['0221123456'], ['00491512345678']]);
p('Keine Nummern', ['Bestellung 4711123456', '01.02.2027', '0,50 €', 'DE02 1203 0000 0000 2020 51', 'https://x.de/0151234567', 'a0151234567', '10.000.000', '0:0'].map(tele), Array(8).fill([]));
const ter = (s) => K.erkennen(s, bezug).filter((x) => x.art === 'termin').map((x) => [x.text, x.beginn.toLocaleString('sv').slice(0, 16), x.ende ? x.ende.toLocaleString('sv').slice(0, 16) : null, x.mitUhrzeit]);
p('Datum mit Uhrzeit', ter('Treffen am 24.07.2027 um 18:30 Uhr?'), [['24.07.2027 um 18:30 Uhr', '2027-07-24 18:30', null, true]]);
p('Datum ohne Jahr → nächstes', ter('am 3.1., 18 Uhr'), [['3.1., 18 Uhr', '2027-01-03 18:00', null, true]]);
p('Jahr nicht mit Uhrzeit verwechseln', ter('24.12. 18 Uhr'), [['24.12. 18 Uhr', '2026-12-24 18:00', null, true]]);
p('Uhrzeit mit Punkt nach dem Tag', ter('24.12. 18.30 Uhr'), [['24.12. 18.30 Uhr', '2026-12-24 18:30', null, true]]);
p('Eine Uhrzeit gehört zu einem Tag', ter('24.12. um 18 Uhr, 25.12.').map((x) => [x[0], x[3]]), [['24.12. um 18 Uhr', true], ['25.12.', false]]);
p('Monatsname, von bis', ter('5. März 2027 von 18 bis 20 Uhr'), [['5. März 2027 von 18 bis 20 Uhr', '2027-03-05 18:00', '2027-03-05 20:00', true]]);
p('über Mitternacht', ter('31.12.2026 22:00-02:00')[0].slice(1, 3), ['2026-12-31 22:00', '2027-01-01 02:00']);
p('morgen ab der Nachricht', ter('Morgen um 8 Uhr'), [['Morgen um 8 Uhr', '2026-12-26 08:00', null, true]]);
p('Wochentag', ter('Freitagabend 20 Uhr')[0]?.[1], '2027-01-01 20:00');
p('Uhrzeit vor dem Tag', ter('um 18 Uhr am 24.07.2027')[0]?.slice(0, 2), ['um 18 Uhr am 24.07.2027', '2027-07-24 18:00']);
p('Nur Datum', ter('bis 01.02.2027')[0]?.[3], false);
p('Kein Termin', ['Guten Morgen, 8 Uhr war früh', 'morgen', 'Version 3.5', '18 Uhr', '31.02.2027', 'Freitag', '12.50 Euro am Montag'].map(ter), Array(7).fill([]));
p('Nummer und Termin nebeneinander', K.erkennen('24.07.2027 18:00, Tel. 030 1234567', bezug).map((x) => x.art), ['termin', 'telefon']);
p('Ereignis aus Nachricht', (({ name, beginn }) => [name, +beginn])(K.ereignisAus('Kino am 24.07.2027 um 18 Uhr', bezug)), ['Kino', +d(2027, 6, 24, 18)]);
p('Ereignis nur mit Uhrzeit', K.ereignisAus('Kino am 24.07.2027', bezug), null);
p('Karte ist keine Vorlage', K.ereignisAus(K.ereignisAlsText(e), bezug), null);
const lang = Date.now(); K.erkennen('0'.repeat(2500) + ' 1.'.repeat(800), bezug); p('Lange Texte schnell', Date.now() - lang < 300);

// Kasten 7: Sticker und GIFs aus der Suche.
for (const f of ['rund', 'kreis', 'eckig']) p(`Sticker ${f}`, [K.stickerForm(K.stickerAlsText(f)), K.vorschau(K.stickerAlsText(f))], [f, '🏷️ Sticker']);
p('Unbekannte Form wird abgerundet', K.stickerForm(K.stickerAlsText('stern')), 'rund');
for (const s of ['Sticker', '🏷️ Sticker · Stern', '🏷️ Stickern', '😀', '', null]) p(`kein Sticker ${s}`, K.stickerForm(s), null);
const gif = { titel: 'Hallo\nWelt', url: 'https://static.klipy.com/ii/ab/c-d_1.gif', breite: 220, hoehe: 124 };
p('GIF hin und zurück', K.gifAus(K.gifAlsText(gif)), { ...gif, titel: 'Hallo Welt' });
p('GIF in der Vorschau ohne Adresse', K.vorschau(K.gifAlsText(gif)), '🎞️ GIF');
p('GIF ist keine Karte', K.ausText(K.gifAlsText(gif)), null);
for (const url of ['http://static.klipy.com/a.gif', 'https://static.klipy.com.boese.example/a.gif', 'https://boese.example/static.klipy.com/a.gif', 'https://static.klipy.com@boese.example/a.gif',
  'https://api.klipy.com/a.gif', 'https://static.klipy.com/a.gif?x=1', 'https://static.klipy.com/a.svg', 'https://static.klipy.com/../a.gif', 'https://static.klipy.com:8443/a.gif', 'javascript:alert(1)', null]) {
  p(`fremde Adresse ${url}`, [K.gifAlsText({ ...gif, url }), K.gifAus(`🎞️ GIF: a\n${url}\n10 × 10`)], ['', null]);
}
for (const m of ['0 × 10', '10 × 5000', '10x10', '', '10 × 10\nmehr']) p(`falsche Größe ${JSON.stringify(m)}`, K.gifAus(`🎞️ GIF: a\n${gif.url}\n${m}`), null);

console.log(`${ok} von ${ok + rot} Prüfungen bestanden`);
process.exit(rot ? 1 : 0);
