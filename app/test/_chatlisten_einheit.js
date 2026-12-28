/* Messenger-Feedback (Dezember 2026) Kasten 3: Rechenregeln hinter Suche, Reitern, Nachladen und Dokumenten. */
const fs = require('node:fs'), path = require('node:path'), ts = require('typescript');
const Abgleich = require('../../gemeinsam/chatabgleich');
const Krypto = require('../../gemeinsam/krypto');

let ok = 0, alle = 0;
const pruefe = (name, wahr, mehr = '') => { alle++; if (wahr) ok++; console.log(`  ${wahr ? 'OK  ' : 'FEHL'} ${name}${wahr ? '' : ' — ' + mehr}`); };
const gleich = (name, ist, soll) => pruefe(name, JSON.stringify(ist) === JSON.stringify(soll), `${JSON.stringify(ist)} statt ${JSON.stringify(soll)}`);
const lade = (datei, stubs) => {
  const m = { exports: {} };
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', datei), 'utf8'),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
  new Function('require', 'module', 'exports', outputText)((n) => {
    if (n.startsWith('../../gemeinsam/')) return require(path.join(__dirname, '..', n.slice(3)));
    if (n in stubs) return stubs[n];
    throw new Error('Unerwarteter Import ' + n);
  }, m, m.exports);
  return m.exports;
};

const aufrufe = [];
let seiten = [];
const seite = (...a) => { aufrufe.push(a); return Promise.resolve(seiten.shift() ?? []); };
const V = lade('chatverlauf.ts', { './daten': { ladeNachrichten: seite, ladeKanalNachrichten: seite } });
const D = lade('dokument.ts', { 'react-native': { Platform: { OS: 'web' } }, './chatfoto': {}, './supabaseStorage': {} });

const zeit = (n) => new Date(Date.UTC(2026, 11, 1) + n * 60000).toISOString();
const m = (n, mehr) => ({ id: String(n).padStart(8, '0') + '-0000-4000-8000-000000000000', text: 'T' + n, zeitpunkt: zeit(n), ...mehr });
const reihe = (von, bis) => Array.from({ length: bis - von }, (_, i) => m(von + i));

(async () => {
  console.log('Abgleich mit nachgeladenem Verlauf');
  const F = Abgleich.VERLAUF_FENSTER;
  const ids = (l) => l.map((x) => x.id);
  const lang = reihe(0, F + 300);
  gleich('Takt behält Älteres, neue Nachricht hängt an', ids(Abgleich.nachrichtenAbgleichen(lang, reihe(301, F + 301))), ids(reihe(0, F + 301)));
  gleich('Nicht volles Fenster = ganzer Verlauf: Geleertes verschwindet', ids(Abgleich.nachrichtenAbgleichen(lang, reihe(F + 200, F + 300))), ids(reihe(F + 200, F + 300)));
  gleich('Ohne gemeinsame Nachricht keine Lücke', ids(Abgleich.nachrichtenAbgleichen(reihe(0, 10), reihe(900, 900 + F))), ids(reihe(900, 900 + F)));
  gleich('Im Fenster gelöscht bleibt gelöscht', Abgleich.nachrichtenAbgleichen(lang, reihe(299, F + 300).filter((x) => x.text !== 'T400')).some((x) => x.text === 'T400'), false);
  const senden = m(9999, { id: 'lokal-1', lokal: true, zeitpunkt: undefined });
  gleich('Noch nicht Gesendetes bleibt am Ende', Abgleich.nachrichtenAbgleichen([...lang, senden], reihe(300, F + 300)).at(-1).id, 'lokal-1');

  console.log('Nachladen');
  gleich('Älteste Stelle überspringt Lokales', V.aeltesteStelle([senden, m(5)]), { id: m(5).id, zeitpunkt: zeit(5) });
  seiten = [reihe(F, 2 * F), reihe(100, F)]; aufrufe.length = 0;
  let r = await V.aeltereLaden({}, 'ich', { chatId: 'c', kanal: false }, m(2 * F), () => false);
  gleich('Zwei Seiten, aufsteigend, Ende erkannt', [r.nachrichten.length, r.nachrichten[0].id, r.ende, aufrufe.length], [2 * F - 100, m(100).id, true, 2]);
  seiten = [reihe(F, 2 * F), reihe(0, F)]; aufrufe.length = 0;
  r = await V.aeltereLaden({}, 'ich', { chatId: 'c', kanal: false }, m(2 * F), (s) => s.some((x) => x.id === m(F + 3).id));
  gleich('Hört auf, sobald das Ziel da ist', [aufrufe.length, r.ende], [1, false]);

  console.log('Änderungen im alten Teil');
  let zeilen = [];
  const kette = { from: () => kette, select: () => kette, eq: () => kette, gte: () => kette, lt: () => kette, order: () => kette, range: () => Promise.resolve({ data: zeilen, error: null }) };
  const dbZeile = (x) => ({ id: x.id, edited_at: x.bearbeitet ? 'x' : null, deleted_at: x.zurueckgenommen ? 'x' : null, vom_ersteller: x.vomErsteller ?? null, reaktion_am: x.reaktionAm ?? null });
  const da = reihe(100, F + 200), ort = { chatId: 'c', kanal: false };
  zeilen = reihe(100, 200).map(dbZeile);
  let a = await V.altesAbgleichen(kette, 'ich', ort, da, null, () => false);
  const basis = a.stand;
  gleich('Unverändert: kein neuer Abruf', (await V.altesAbgleichen(kette, 'ich', ort, da, basis, () => false)).neu, undefined);
  aufrufe.length = 0; zeilen = reihe(100, 201).map(dbZeile);
  gleich('Neue Nachricht verschiebt das Fenster: nichts nachgeladen', [(await V.altesAbgleichen(kette, 'ich', ort, [...da, m(F + 200)], basis, () => false)).neu, aufrufe.length], [undefined, 0]);
  zeilen = reihe(100, 200).filter((x) => x.text !== 'T150').map((x) => dbZeile(x.text === 'T160' ? { ...x, zurueckgenommen: true } : x));
  const weg160 = m(160, { zurueckgenommen: true, text: '' });
  for (const [wann, vor] of [['beim ersten Blick', null], ['später', basis]]) {
    seiten = [reihe(50, 161).map((x) => (x.id === weg160.id ? weg160 : x))];
    a = await V.altesAbgleichen(kette, 'ich', ort, da, vor, () => false);
    const mitDavor = [...reihe(0, 100), ...da];
    gleich(`Rücknahme und Löschen ${wann}: am Platz ersetzt, davor Geladenes bleibt`, a.neu(mitDavor).map((x) => x.id + x.text), mitDavor.filter((x) => x.text !== 'T150').map((x) => x.id + (x.text === 'T160' ? '' : x.text)));
  }
  gleich('Inzwischen geleert: Altes kommt nicht zurück', ids(a.neu(reihe(F + 190, F + 200))), ids(reihe(F + 190, F + 200)));
  gleich('Kurzer Verlauf: nichts zu tun', (await V.altesAbgleichen(kette, 'ich', ort, reihe(0, 10), null, () => false)).stand, null);
  const drei = [m(1), m(2, { bearbeitet: true, bearbeitetAm: 'x' }), m(3, { zurueckgenommen: true })], alsStand = (l) => new Map(l.map((x) => { const z = dbZeile(x); return [z.id, { bearbeitet: z.edited_at ?? '', zurueck: z.deleted_at ?? '', vomErsteller: !!z.vom_ersteller, reaktion: z.reaktion_am ?? '' }]; }));
  gleich('Stand passt, Rücknahme und Löschen fallen auf', [V.standPasst(alsStand(drei), [...drei, senden]), V.standPasst(alsStand([{ ...m(1), zurueckgenommen: true }, ...drei.slice(1)]), drei), V.standPasst(alsStand(drei.slice(1)), drei)], [true, false, false]);
  gleich('Neue Reaktion fällt auf, eine schon gezeigte nicht', [V.standPasst(alsStand([{ ...m(1), reaktionAm: 'r' }, ...drei.slice(1)]), drei), V.standPasst(alsStand([{ ...m(1), reaktionAm: 'r' }, ...drei.slice(1)]), [{ ...m(1), reaktionAm: 'r' }, ...drei.slice(1)])], [false, true]);
  { // Gründer und Absender löschen zugleich: Die Anzeige folgt dem, der gewonnen hat.
    const weg = (v) => [m(1, { zurueckgenommen: true, vomErsteller: v || undefined })];
    gleich('Wer gelöscht hat, fällt in beide Richtungen auf', [[true, false], [false, true], [true, true]].map(([db, zeigt]) => V.standPasst(alsStand(weg(db)), weg(zeigt), alsStand(weg(zeigt)))), [false, false, true]);
  }
  gleich('Zweite Bearbeitung fällt schon beim ersten Blick auf', V.standPasst(alsStand(drei), [m(1), m(2, { bearbeitet: true, bearbeitetAm: 'w' }), drei[2]]), false);
  gleich('Nach dem Leeren zählt nur Neues', [ids(V.nachLeeren(drei, Date.parse(zeit(2)))), V.nachLeeren(drei, undefined).length], [[m(3).id], 3]);

  console.log('Suche');
  const texte = [m(1, { text: 'Café am Fluss' }), m(2, { text: 'cafe' }), m(3, { text: '', media: 'file', datei: { name: 'Café.pdf' } }), m(4, { text: 'CAFE', zurueckgenommen: true }), m(5, { text: 'cafe', kuvertFehlt: true }), m(6, { text: 'Tee' })];
  gleich('Ohne Groß/klein und Akzente, auch Dateiname, jüngste zuerst', V.treffer(texte, ' CAFÉ ').map((x) => x.id), [m(3).id, m(2).id, m(1).id]);
  gleich('Leere Suche findet nichts', V.treffer(texte, '  '), []);
  gleich('Sonderzeichen sind Text, kein Muster', V.treffer([m(1, { text: 'a.b' }), m(2, { text: 'axb' })], 'a.b').length, 1);

  console.log('Links und Reiter');
  gleich('Satzzeichen weg, E-Mail kein Link, doppelt einmal', V.linksAus('Sieh https://a.de/x. und www.b.org, a@b.de, https://a.de/x'), ['https://a.de/x', 'www.b.org']);
  gleich('Klammer', V.linksAus('(https://a.de/x) https://a.de/f_(b)'), ['https://a.de/x', 'https://a.de/f_(b)']);
  gleich('Dateiname ist kein Link', V.linksAus('siehe rechnung.pdf und z.B. morgen'), []);
  gleich('Reiter je Art', [{ media: 'file', text: 'https://a.de' }, { media: 'image', text: 'https://a.de' }, { media: 'sticker' }, { geteilt: { kind: 'clip' } }, { zurueckgenommen: true, media: 'image' }, { text: 'nur Text' }].map((x) => V.reiterVon(m(1, { text: '', ...x }))), [['doks'], ['medien', 'links'], [], ['medien'], [], []]);
  const mz = m(1, { text: '', media: 'image', zeitpunkt: '2025-03-05T10:00:00Z' });
  gleich('Monat, Zahl und Absender treffen', ['märz 2025', '05.03.2025', 'anna', 'anna märz', 'april', 'bernd'].map((s) => V.reiterTrifft(mz, 'Anna', s)), [true, true, true, true, false, false]);

  console.log('Dokumente');
  const b = (s) => new Uint8Array(Buffer.from(s, 'latin1'));
  gleich('PDF am Inhalt erkannt, nicht am Namen', [D.dokumentArt('x.txt', b('%PDF-1.7')), D.dokumentArt('x.pdf', b('<html>'))], ['pdf', 'andere']);
  gleich('HTML und SVG werden nie angezeigt', [D.dokumentArt('x.html', b('<script>')), D.dokumentArt('x.svg', b('<svg/>'))], ['andere', 'andere']);
  gleich('Office braucht die echte Kennung', [D.dokumentArt('x.docx', b('PK\x03\x04')), D.dokumentArt('x.docx', b('<html>'))], ['office', 'andere']);
  gleich('Text mit Nullbytes ist keiner', [D.dokumentArt('x.txt', b('hallo')), D.dokumentArt('x.txt', b('a\0b'))], ['text', 'andere']);
  gleich('Name ohne Pfad und Richtungszeichen', [D.sichererName('../../a\u202Efdp.exe'), D.sichererName(''), D.sichererName('.x'), D.sichererName('ä'.repeat(200) + '.pdf').length], ['_.._afdp.exe', 'Datei', 'x', 100]);
  gleich('UTF-8, Latin-1 und Emoji', [D.textAus(new Uint8Array(Buffer.from('Grüße 😀'))).text, D.textAus(b('Gr\xfc\xdfe')).text], ['Grüße 😀', 'Grüße']);
  gleich('Sehr langer Text wird gekürzt', (() => { const t = D.textAus(b('x'.repeat(D.TEXT_ZEICHEN + 5))); return [t.text.length, t.gekuerzt]; })(), [D.TEXT_ZEICHEN, true]);
  const inhalt = b('Hallo'), paket = Krypto.dokumentEinpacken(inhalt);
  gleich('Behälter hin und zurück', Buffer.from(Krypto.dokumentAuspacken(paket)).toString(), 'Hallo');

  let abrufe = 0; globalThis.fetch = async () => { abrufe++; return { ok: true, arrayBuffer: async () => paket.buffer.slice(paket.byteOffset, paket.byteOffset + paket.byteLength) }; };
  const zwei = await Promise.all([D.dokumentOeffnen('n1', 'http://x/a.dok.jpg', null, 'a.txt'), D.dokumentOeffnen('n1', 'http://x/a.dok.jpg', null, 'a.txt')]);
  const runde = D.dokumentRunde(); D.dokumenteVergessen(); abrufe = 0;
  gleich('Nach Kontowechsel: kein Abruf mehr, nichts abgelegt', [await D.dokumentOeffnen('n2', 'http://x/a.dok.jpg', null, 'a.txt', false, runde).catch((e) => e.message), abrufe], ['Das Konto wurde gewechselt.', 0]);
  abrufe = 1;
  gleich('Schnell zweimal geöffnet: ein Abruf, eine Adresse', [abrufe, zwei[0].uri === zwei[1].uri], [1, true]);

  console.log(`\n  ${ok} von ${alle} Prüfungen bestanden`);
  process.exit(ok === alle ? 0 : 1);
})();
