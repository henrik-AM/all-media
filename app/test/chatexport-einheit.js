#!/usr/bin/env node
/** Kasten 5 (Dezember 2026): Text und ZIP von „Chat exportieren“, Regeln der Kontaktangaben. Ohne Netz. */
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { execFileSync } = require('node:child_process');
const X = require('../../gemeinsam/chatexport'), K = require('../../gemeinsam/kontaktangaben'), Karten = require('../../gemeinsam/chatkarten');
let ok = 0, rot = 0;
const pruefe = (name, gut, mehr = '') => { gut ? ok++ : rot++; console.log(`${gut ? '  ok  ' : ' FEHL '} ${name}${gut ? '' : ' — ' + mehr}`); };
const t = (min) => new Date(2025, 5, 1, 10, min).toISOString();
const m = (id, text, mehr = {}) => ({ id, chatId: 'c', senderId: 'du', text, zeitpunkt: t(Number(id)), time: '', ...mehr });
const alle = [
  m('1', 'Erste Zeile\nZweite: Zeile\u2028Dritte 😀'), m('2', 'Weg', { zurueckgenommen: true }), m('3', 'Frist', { selbstloeschungAm: t(59) }),
  m('4', 'Antwort', { senderId: 'me', antwortAuf: { id: '2', text: 'Weg', autor: 'Du' } }), m('5', 'Antwort zwei', { zitat: { id: '1', text: 'x', autor: 'x' } }),
  m('6', 'x', { kontakt: { id: 'p', name: 'Pia Probe', handle: '@pia' } }), m('7', Karten.abstimmungAlsText({ frage: 'Wann?', antworten: ['Heute', 'Morgen'] })),
  m('8', 'rund', { media: 'sticker', mediaUrl: 'u' }), m('9', '', { anruf: { art: 'video', status: 'beendet', dauer: 60 } }),
  m('10', 'Plan.pdf', { media: 'file', mediaUrl: 'u', datei: { name: 'Plan.pdf', groesse: 3 } }), m('11', 'Lokal', { lokal: true }),
  m('12', X.NICHT_LESBAR, { kuvertFehlt: true }), m('13', '', { hinweis: 'datenschutz_an' }), m('14', '', { hinweis: 'story_like' }),
  m('15', '', { geteilt: { weg: true } }), m('16', 'Ort', { standort: { name: 'Café Probe', koordinaten: '1,2' } }), m('17', '', { hinweis: 'standortanfrage' }),
  m('18', Karten.ereignisAlsText({ name: 'Fest', beginn: new Date(2026, 1, 1, 18, 0), ort: 'Halle' })),
];
const { liste, selbstloeschend } = X.auswahl(alle);
pruefe('Zurückgenommenes, Lokales und Selbstlöschendes fehlen', !liste.some((n) => ['2', '3', '11'].includes(n.id)) && selbstloeschend === 1);
const namen = { me: 'Ich Selbst', du: 'Du Dort' };
const text = X.text(liste, { chatname: 'Du Dort', gruppe: false, gegenueber: 'Du Dort', name: (i) => namen[i], dateien: { 10: 'Medien/0001 Plan.pdf', 8: 'fehlt' },
  stand: { stimmen: { 7: [{ userId: 'me', auswahl: [1] }] }, anfragen: {} }, hinweise: X.hinweise({ selbstloeschend: 1, unlesbar: 1, fehlend: 2, ohneMedien: 0 }) });
const hat = (name, s) => pruefe(name, text.includes(s), text);
hat('Zeile mit Datum, Zeit, Name', '[01.06.2025, 10:01] Du Dort: Erste Zeile\n    Zweite: Zeile\n    Dritte 😀');
pruefe('Zurückgenommenes auch nicht im Zitat', !/Weg/.test(text)); hat('… nur als fehlend vermerkt', '[Antwort auf eine Nachricht, die nicht enthalten ist]\n    Antwort');
hat('Zitat der enthaltenen Nachricht', '[Antwort auf Du Dort: „Erste Zeile Zweite: Zeile'); hat('Kontaktkarte ohne Nummer', '[Kontakt] Pia Probe @pia');
hat('Abstimmung mit Stimmen', '- Morgen (1 Stimme)'); hat('Sticker, Datei fehlt', '[Sticker] (nicht mehr vorhanden)'); hat('Dokument mit Pfad', '[Datei: Plan.pdf] Medien/0001 Plan.pdf');
hat('Unlesbares benannt', '[' + X.NICHT_LESBAR + ']'); hat('Datenschutzhinweis', 'erweiterten Chat-Datenschutz eingeschaltet]'); hat('Geteilter Beitrag weg', '[Geteilter Beitrag, nicht mehr verfügbar]');
hat('Standort', '[Standort] Café Probe, 1,2'); hat('Ereignis', 'Ereignis: Fest'); hat('Hinweis auf Selbstlöschendes', '1 selbstlöschende Nachricht ist nicht enthalten.'); hat('Mehrzahl', '2 Dateien sind nicht enthalten, weil sie nicht mehr abrufbar sind.');
pruefe('Kein undefined, null, [object', !/undefined|null|\[object|Invalid/.test(text), text);
pruefe('Jede Nachricht genau eine Zeile am Rand', text.split('\n').filter((z) => /^\[\d\d\.\d\d\.\d{4}, /.test(z)).length === liste.length);
pruefe('UTF-8 wie Node, halbes Zeichen ersetzt', Buffer.from(X.utf8('äß😀€\ud800x')).equals(Buffer.from('äß😀€\ud800x', 'utf8')));
pruefe('CRC32 der Prüfzahl', X.crc32(Buffer.from('123456789')) === 0xcbf43926);
pruefe('Vorsicht bei Datum', K.geburtstagAusEingabe('31.02.2000') === null || !K.geburtstagAusEingabe('31.02.2000'), String(K.geburtstagAusEingabe('31.02.2000')));
(async () => {
  const teile = [], zip = X.zip((b) => { teile.push(Buffer.from(b)); });
  const bild = require('node:crypto').randomBytes(70000);
  await zip.datei('Medien/0001 Grüße 😀.jpg', bild, t(1)); await zip.datei('Medien/leer.bin', new Uint8Array(0), t(2)); await zip.datei('Chat.txt', X.utf8(text), t(3)); await zip.ende();
  const ordner = fs.mkdtempSync(path.join(os.tmpdir(), 'zip-')), datei = path.join(ordner, 'a.zip'); fs.writeFileSync(datei, Buffer.concat(teile));
  pruefe('unzip -t', /No errors detected/.test(execFileSync('unzip', ['-t', datei]).toString()));
  const r = JSON.parse(execFileSync('python3', ['-I', '-c', 'import zipfile,sys,json,hashlib\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps([[i.filename,i.file_size,i.date_time[0],hashlib.md5(z.read(i)).hexdigest()] for i in z.infolist()]))', datei]).toString());
  const md5 = (b) => require('node:crypto').createHash('md5').update(b).digest('hex');
  pruefe('Umlaut und Emoji im Namen, Inhalt gleich, Jahr stimmt', r[0][0] === 'Medien/0001 Grüße 😀.jpg' && r[0][3] === md5(bild) && r[0][2] === 2025 && r[2][3] === md5(Buffer.from(X.utf8(text))), JSON.stringify(r));
  pruefe('Größe stimmt', zip.groesse() === fs.statSync(datei).size); fs.rmSync(ordner, { recursive: true });
  console.log(`\n${ok}/${ok + rot} bestanden`); process.exit(rot ? 1 : 0);
})();
