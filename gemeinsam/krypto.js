/**
 * All Media — Ende-zu-Ende-Verschlüsselung, die Rechenschicht.
 *
 * WARUM ES DAS GIBT
 *
 * Im Anrufbildschirm und im Kontaktprofil stand „Ende-zu-Ende-verschlüsselt",
 * und verschlüsselt wurde nichts. Das ist der letzte offene Punkt aus dem
 * Handbuch-Abgleich und der mit dem größten rechtlichen Gewicht: ein Satz,
 * der dem Nutzer etwas zusichert, war schlicht unwahr.
 *
 * WARUM IN `gemeinsam/`
 *
 * Krypto darf es nicht zweimal geben. Zwei Fassungen laufen auseinander, und
 * beim Verschlüsseln heißt „auseinander" nicht „sieht anders aus", sondern
 * „die andere Seite kann es nicht mehr lesen". Diese Datei läuft unverändert
 * in Node (Prüfläufe, Server), in Metro (App) und im Browser (Website).
 *
 * WAS SIE NICHT TUT
 *
 * Sie kennt weder Supabase noch SecureStore noch localStorage. Sie rechnet
 * nur. Wo ein Schlüssel liegt, entscheidet jede Seite selbst — in der App
 * `app/lib/krypto.ts`, im Browser `web/public/krypto.js`.
 *
 * DAS VERFAHREN
 *
 * NaCl, also X25519 für den Schlüsseltausch und XSalsa20-Poly1305 für den
 * Inhalt (`tweetnacl.js` daneben, reines JavaScript, gemeinfrei). Kein
 * natives Modul — sonst liefe es in Expo Go nicht.
 *
 * Je Nachricht ein frischer Sitzungsschlüssel; der Text wird einmal damit
 * verschlossen. Dieser Sitzungsschlüssel wird dann für jedes Gerät, das
 * mitlesen darf, einzeln in ein Kuvert gelegt. Das ist der Grund, warum eine
 * Person zugleich App und Website benutzen kann und warum Gruppen ohne einen
 * zweiten Mechanismus funktionieren: mehr Geräte heißt mehr Kuverts, nicht
 * mehr Chiffren.
 *
 * WAS DAMIT AUSDRÜCKLICH NICHT ZUGESICHERT IST
 *
 * - Wer mit wem schreibt, wann und wie oft, steht weiter unverschlüsselt in
 *   der Datenbank. Verschlüsselt ist der Inhalt, nicht die Beziehung.
 * - Es gibt keine Vorwärtssicherheit. Wer den Gerätschlüssel bekommt, kann
 *   alle alten Nachrichten dieses Geräts lesen. Signal löst das mit Double
 *   Ratchet; das ist ein eigenes Vorhaben.
 * - Die öffentlichen Schlüssel kommen vom Server. Wer den Server beherrscht,
 *   kann einen eigenen Schlüssel unterschieben. Dagegen hilft nur ein
 *   Vergleich der Sicherheitsnummer von Hand — `sicherheitsnummer()` bildet
 *   sie über ALLE Geräte einer Person; `paarSicherheitsnummer` bindet beide
 *   Konten. Die Kontaktinfos zeigen dieselbe gemeinsame Vergleichsnummer.
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    // Node und Metro.
    module.exports = factory(require('./tweetnacl'));
  } else {
    // Browser: tweetnacl.js liegt als eigenes <script> davor.
    global.Krypto = factory(global.nacl);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (nacl) {
  'use strict';

  /**
   * Die Fassung des Verfahrens.
   *
   * Sie steht an jeder Nachricht. Wer später etwas ändert — anderes Verfahren,
   * andere Reihenfolge —, zählt hoch und lässt alte Nachrichten mit der alten
   * Zahl lesbar. Ohne diese Zahl wäre jede Änderung am Format ein stiller
   * Datenverlust.
   */
  var VERSION = 2;

  // ------------------------------------------------------------- Zufall --

  /**
   * Die Zufallsquelle setzen.
   *
   * tweetnacl findet sie im Browser (`crypto.getRandomValues`) und in Node
   * (`crypto.randomBytes`) allein. React Native hat keine von beiden — dort
   * reicht die App `expo-crypto` durch. Ohne Quelle wirft tweetnacl „no PRNG",
   * und das ist richtig so: lieber ein Fehler als ein vorhersagbarer
   * Schlüssel.
   */
  function zufallsquelleSetzen(fn) {
    nacl.setPRNG(fn);
  }

  /** Prüft, ob überhaupt eine Zufallsquelle da ist — vor dem ersten Schlüssel. */
  function zufallBereit() {
    try {
      nacl.randomBytes(1);
      return true;
    } catch (e) {
      return false;
    }
  }

  // -------------------------------------------------------------- Base64 --

  /*
   * Eigene Base64-Umrechnung, weil keine der vorhandenen überall da ist:
   * `Buffer` gibt es nur in Node, `atob`/`btoa` nur im Browser, und React
   * Native hat mal das eine und mal das andere. Dreißig Zeilen sind billiger
   * als eine Fallunterscheidung, die auf einer der drei Seiten schiefgeht.
   */
  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function zuBase64(bytes) {
    var aus = '';
    var i;
    for (i = 0; i + 2 < bytes.length; i += 3) {
      var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
      aus += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
    }
    var rest = bytes.length - i;
    if (rest === 1) {
      var a = bytes[i] << 16;
      aus += B64[(a >> 18) & 63] + B64[(a >> 12) & 63] + '==';
    } else if (rest === 2) {
      var b = (bytes[i] << 16) | (bytes[i + 1] << 8);
      aus += B64[(b >> 18) & 63] + B64[(b >> 12) & 63] + B64[(b >> 6) & 63] + '=';
    }
    return aus;
  }

  function ausBase64(text) {
    var sauber = String(text || '').replace(/[^A-Za-z0-9+/]/g, '');
    var laenge = Math.floor((sauber.length * 3) / 4);
    var bytes = new Uint8Array(laenge);
    var p = 0;
    for (var i = 0; i < sauber.length; i += 4) {
      var n =
        (B64.indexOf(sauber[i]) << 18) |
        (B64.indexOf(sauber[i + 1]) << 12) |
        ((B64.indexOf(sauber[i + 2]) & 63) << 6) |
        (B64.indexOf(sauber[i + 3]) & 63);
      if (p < laenge) bytes[p++] = (n >> 16) & 255;
      if (p < laenge) bytes[p++] = (n >> 8) & 255;
      if (p < laenge) bytes[p++] = n & 255;
    }
    return bytes;
  }

  /*
   * UTF-8 von Hand, aus demselben Grund: `TextEncoder` fehlt in manchen
   * React-Native-Fassungen. Ein Umlaut oder ein Emoji darf beim Verschlüsseln
   * nicht kaputtgehen — genau das passiert bei einer byteweisen Umrechnung.
   */
  function zuBytes(text) {
    var s = unescape(encodeURIComponent(String(text == null ? '' : text)));
    var bytes = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  }

  function ausBytes(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }

  // ---------------------------------------------------------- Schlüssel --

  /**
   * Ein Schlüsselpaar für dieses Gerät erzeugen.
   *
   * Der geheime Teil verlässt das Gerät nie. Der öffentliche geht in die
   * Tabelle `krypto_schluessel`, damit andere an ihn heranschreiben können.
   */
  function schluesselpaarErzeugen() {
    var paar = nacl.box.keyPair();
    return {
      oeffentlich: zuBase64(paar.publicKey),
      geheim: zuBase64(paar.secretKey),
    };
  }

  /**
   * Der Fingerabdruck eines öffentlichen Schlüssels — acht Vierergruppen.
   *
   * Er ist die einzige Möglichkeit, den Schlüsseltausch zu prüfen, ohne dem
   * Server zu glauben. Deshalb steht er im Kontaktprofil und nicht in einem
   * Entwicklermenü.
   */
  function fingerabdruck(oeffentlich) {
    var summe = nacl.hash(ausBase64(oeffentlich));
    var ziffern = '';
    for (var i = 0; i < 16; i++) ziffern += ('0' + summe[i].toString(16)).slice(-2);
    return (ziffern.toUpperCase().match(/.{4}/g) || []).join(' ');
  }

  /**
   * Die Sicherheitsnummer einer PERSON — über alle ihre Geräte zugleich
   * (Sicherheitsprüfung 16.10.2026, AR-04).
   *
   * WARUM NICHT MEHR DER EINE SCHLÜSSEL
   *
   * Bis dahin zeigte das Kontaktprofil den Fingerabdruck des JÜNGSTEN
   * Schlüssels. Verschlossen wird aber für ALLE Geräte des Gegenübers. Wer
   * einen eigenen Schlüssel für das Konto unterbringt — mit einem
   * `created_at` in der Vergangenheit —, bekam ein Kuvert für jede Nachricht,
   * und die Nummer blieb dieselbe. Ein Vergleich von Hand fiel positiv aus
   * und bewies nichts.
   *
   * Jetzt gehen alle Schlüssel in eine Nummer ein: sortiert (die Reihenfolge
   * aus der Datenbank darf keine Rolle spielen, App und Website müssen
   * dieselbe Nummer zeigen), doppelte nur einmal, dann gemeinsam gehasht.
   * Kommt ein Gerät dazu oder fällt eins weg, ändert sich die Nummer — genau
   * das soll ein Vergleich sehen.
   *
   * Mit genau einem Schlüssel ist die Nummer dieselbe wie `fingerabdruck`
   * dieses Schlüssels: wer früher verglichen hat und nur ein Gerät benutzt,
   * sieht keine neue Nummer.
   *
   * Gibt `{ nummer, geraete }` zurück oder `null`, wenn es keinen Schlüssel gibt.
   */
  function sicherheitsnummer(oeffentliche) {
    var schon = {};
    var liste = [];
    (oeffentliche || []).forEach(function (k) {
      var text = String(k || '');
      if (!text || schon[text]) return;
      if (ausBase64(text).length !== 32 || zuBase64(ausBase64(text)) !== text) {
        throw new Error('Ungültiger Geräteschlüssel');
      }
      schon[text] = true;
      liste.push(text);
    });
    if (!liste.length) return null;
    liste.sort();

    var teile = liste.map(ausBase64);
    var laenge = teile.reduce(function (summe, t) {
      return summe + t.length;
    }, 0);
    var alles = new Uint8Array(laenge);
    var p = 0;
    teile.forEach(function (t) {
      alles.set(t, p);
      p += t.length;
    });

    var summe = nacl.hash(alles);
    var ziffern = '';
    for (var i = 0; i < 16; i++) ziffern += ('0' + summe[i].toString(16)).slice(-2);
    return {
      nummer: (ziffern.toUpperCase().match(/.{4}/g) || []).join(' '),
      geraete: liste.length,
    };
  }

  /** Gemeinsame Referenz: beide Konten sehen dieselbe Nummer samt Gerätezahl.
   * Kontozuordnung gehört in den Hash: vertauschte Schlüssel sind nicht gleich.
   */
  function paarSicherheitsnummer(kontoA, schluesselA, kontoB, schluesselB) {
    if (!kontoA || !kontoB || kontoA === kontoB) return null;
    var seiten = [[String(kontoA), schluesselA], [String(kontoB), schluesselB]];
    var geraete = 0;
    for (var i = 0; i < seiten.length; i++) {
      var liste = Array.from(new Set(seiten[i][1] || [])).sort();
      if (!sicherheitsnummer(liste)) return null;
      geraete += liste.length;
      seiten[i][1] = liste;
    }
    seiten.sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
    var summe = nacl.hash(zuBytes(JSON.stringify(['AllMedia-Paar-1', seiten])));
    var ziffern = '';
    for (var j = 0; j < 16; j++) ziffern += ('0' + summe[j].toString(16)).slice(-2);
    return { nummer: ziffern.toUpperCase().match(/.{4}/g).join(' '), geraete: geraete };
  }

  /** Format 2 bindet die Chiffre an ihre unveränderliche Nachrichtenidentität
   * und den Antwort-/Zitatbezug. Format 1 bleibt als ungebundener Altbestand lesbar.
   */
  function kontextAusZeile(z) {
    return { id: z.id, chatId: z.chat_id || z.chatId, senderId: z.sender_id || z.senderId,
      antwortAuf: z.reply_to || z.antwortAufId || null, zitatVon: z.quote_of || z.zitatVonId || null, zeit: z.krypto_gesendet_am || z.gesendetAm, empfangenAm: z.created_at || z.zeitpunkt };
  }
  function kontextText(k) {
    if (!k || !k.id || !k.chatId || !k.senderId || !k.zeit || !Number.isFinite(Date.parse(k.zeit))) throw new Error('Nachrichtenkontext fehlt');
    return JSON.stringify([String(k.id), String(k.chatId), String(k.senderId), k.antwortAuf || null, k.zitatVon || null, new Date(k.zeit).toISOString()]);
  }
  var FORMAT2 = 'AllMedia-Kontext-2:';
  function inhaltPacken(text, kontext) {
    return zuBytes(kontext ? FORMAT2 + JSON.stringify({ kontext: kontextText(kontext), text: String(text) }) : text);
  }
  function inhaltOeffnen(klar, version, kontext) {
    var text = ausBytes(klar);
    if (Number(version) === 1) return text.indexOf(FORMAT2) === 0 ? null : text;
    if (Number(version) !== 2 || text.indexOf(FORMAT2) !== 0) return null;
    var p = JSON.parse(text.slice(FORMAT2.length));
    if (kontext && kontext.empfangenAm && (!Number.isFinite(Date.parse(kontext.empfangenAm)) || Math.abs(Date.parse(kontext.empfangenAm) - Date.parse(kontext.zeit)) > 300000)) return null;
    return p.kontext === kontextText(kontext) && typeof p.text === 'string' ? p.text : null;
  }

  /** Lokaler Schlüssel als unabhängige Referenz; Serverlisten allein beweisen
   * nicht, dass darin nur berechtigte Geräte stehen.
   */
  function vergleichstext(paar, lokal, eigene, fremde) {
    function liste(paare) { return Array.from(new Set(paare)).sort().map(fingerabdruck); }
    if (!eigene.includes(lokal)) throw new Error('Das lokale Gerät fehlt in der registrierten Geräteliste');
    var ich = liste(eigene), du = liste(fremde);
    return 'Gemeinsame Sicherheitsnummer (' + paar.geraete + ' Geräteschlüssel):\n' + paar.nummer +
      '\n\nLokaler Fingerabdruck dieses Geräts:\n' + fingerabdruck(lokal) +
      '\n\nDeine registrierten Geräteschlüssel (' + ich.length + '):\n' + ich.join('\n') +
      '\n\nGeräteschlüssel des Gegenübers (' + du.length + '):\n' + du.join('\n') +
      '\n\nVergleicht jeden Eintrag mit dem lokalen Fingerabdruck auf dem zugehörigen Gerät. ' +
      'Ein unbekannter Eintrag ist dadurch nicht bestätigt; schreibt dann nicht weiter. ' +
      'Die gemeinsame Nummer muss auf beiden Geräten gleich sein. Allein beweist das nicht, ' +
      'dass alle Geräte berechtigt sind: ein beiden Seiten gleich gezeigtes Zusatzgerät fällt beim bloßen Nummernvergleich nicht auf.';
  }

  // -------------------------------------------------------- Verschließen --

  /**
   * Einen Text verschließen.
   *
   * `empfaenger` ist die Liste aller Geräte, die mitlesen dürfen — die des
   * Gegenübers **und** die eigenen. Die eigenen gehören zwingend dazu: sonst
   * kann man seine eigene Nachricht am zweiten Gerät nicht mehr lesen. Beim
   * Aufrufer liegt es, diese Liste vollständig zu füllen; hier wird sie nur
   * abgearbeitet.
   *
   * Rückgabe passt eins zu eins auf die Datenbankspalten:
   *   { version, chiffre, nonce, absender, kuverts: [{ schluesselId, nonce, chiffre }] }
   *
   * `vorgabe` (22.12.2026) ist ein Sitzungsschlüssel aus `sitzungErzeugen()`,
   * mit dem schon das Foto dieser Nachricht verschlossen wurde. Ohne Vorgabe
   * entsteht er wie bisher hier. Nie denselben für zwei Nachrichten nehmen.
   */
  function verschluesseln(text, meinGeheim, empfaenger, kontext, vorgabe) {
    var liste = empfaenger || [];
    if (!liste.length) throw new Error('Kein Empfängerschlüssel — nichts zu verschließen');

    var sitzung = vorgabe ? ausBase64(vorgabe) : nacl.randomBytes(nacl.secretbox.keyLength);
    if (sitzung.length !== nacl.secretbox.keyLength) throw new Error('Sitzungsschlüssel ungültig');
    var nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
    var chiffre = nacl.secretbox(inhaltPacken(text, kontext), nonce, sitzung);

    var geheim = ausBase64(meinGeheim);
    var meinOeffentlich = zuBase64(nacl.box.keyPair.fromSecretKey(geheim).publicKey);

    var kuverts = [];
    for (var i = 0; i < liste.length; i++) {
      var kn = nacl.randomBytes(nacl.box.nonceLength);
      var kc = nacl.box(sitzung, kn, ausBase64(liste[i].oeffentlich), geheim);
      kuverts.push({
        schluesselId: liste[i].id,
        nonce: zuBase64(kn),
        chiffre: zuBase64(kc),
      });
    }

    return {
      version: kontext ? VERSION : 1,
      chiffre: zuBase64(chiffre),
      nonce: zuBase64(nonce),
      absender: meinOeffentlich,
      kuverts: kuverts,
    };
  }

  /**
   * Einen Text wieder öffnen.
   *
   * `kuvert` ist das Kuvert, das für **meinen** Gerätschlüssel bestimmt war;
   * welches das ist, entscheidet die Abfrage, nicht diese Funktion.
   *
   * Gibt `null` zurück, wenn es nicht aufgeht — kein Wurf. Eine Nachricht von
   * einem Gerät, dessen Schlüssel man nicht mehr hat, ist ein normaler
   * Zustand und darf die ganze Chatliste nicht zum Absturz bringen. Die
   * Oberfläche zeigt dann „Diese Nachricht lässt sich auf diesem Gerät nicht
   * lesen" statt eines leeren Bildschirms.
   */
  function entschluesseln(nachricht, kuvert, meinGeheim) {
    try {
      if (!nachricht || !kuvert || !meinGeheim) return null;
      if (![1, 2].includes(Number(nachricht.version))) return null;

      var geheim = ausBase64(meinGeheim);
      var sitzung = nacl.box.open(
        ausBase64(kuvert.chiffre),
        ausBase64(kuvert.nonce),
        ausBase64(nachricht.absender),
        geheim
      );
      if (!sitzung) return null;

      var klar = nacl.secretbox.open(
        ausBase64(nachricht.chiffre),
        ausBase64(nachricht.nonce),
        sitzung
      );
      if (!klar) return null;

      return inhaltOeffnen(klar, nachricht.version, nachricht.kontext);
    } catch (e) {
      return null;
    }
  }

  /**
   * Eine verschlüsselte Nachricht mit neuem Text verschließen — fürs
   * Bearbeiten (Kasten 27, 06.10.2026).
   *
   * Der Sitzungsschlüssel der Nachricht wird aus MEINEM Kuvert geholt und
   * wiederverwendet, nur der Inhalt wird neu verschlossen (frische Nonce).
   * Damit passen alle vorhandenen Kuverts weiter, und es muss keins
   * ausgetauscht werden.
   *
   * Warum nicht neu verschlüsseln wie beim Senden: das ergäbe einen neuen
   * Sitzungsschlüssel und damit neue Kuverts. Die alten lassen sich aber
   * nicht entfernen — auf `message_keys` gibt es keine Löschregel (Schema
   * 31), das DELETE trifft still null Zeilen, und das Einfügen der neuen
   * scheitert dann am Primärschlüssel. Die App tat genau das: erst wurde
   * die neue Chiffre gespeichert, dann scheiterten die Kuverts — und die
   * bearbeitete Nachricht war für alle unlesbar.
   *
   * `absender` bleibt, wie er ist: die Kuverts sind mit ihm verschlossen.
   * Gibt `{ chiffre, nonce }` zurück oder `null`, wenn mein Kuvert nicht
   * aufgeht (dann kann dieses Gerät die Nachricht auch nicht lesen).
   */
  function umschliessen(text, nachricht, kuvert, meinGeheim) {
    try {
      if (!nachricht || !kuvert || !meinGeheim) return null;
      if (![1, 2].includes(Number(nachricht.version))) return null;
      var sitzung = nacl.box.open(
        ausBase64(kuvert.chiffre),
        ausBase64(kuvert.nonce),
        ausBase64(nachricht.absender),
        ausBase64(meinGeheim)
      );
      if (!sitzung) return null;
      if (Number(nachricht.version) === 2 && entschluesseln(nachricht, kuvert, meinGeheim) === null) return null;
      var nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
      var chiffre = nacl.secretbox(inhaltPacken(text, Number(nachricht.version) === 2 ? nachricht.kontext : null), nonce, sitzung);
      return { chiffre: zuBase64(chiffre), nonce: zuBase64(nonce) };
    } catch (e) {
      return null;
    }
  }

  /**
   * Ein Kuvert für ein weiteres Gerät (geplante Nachrichten, Schema 192): Wer
   * sich zwischen Planen und Zustellen anmeldet, hat sonst keins. Geht nur auf
   * dem Gerät, das verschlossen hat, denn `absender` steht in der Nachricht.
   */
  function kuvertNachlegen(kuvert, absender, meinGeheim, oeffentlich) {
    try {
      var geheim = ausBase64(meinGeheim);
      if (zuBase64(nacl.box.keyPair.fromSecretKey(geheim).publicKey) !== absender) return null;
      var sitzung = nacl.box.open(ausBase64(kuvert.chiffre), ausBase64(kuvert.nonce), ausBase64(absender), geheim);
      if (!sitzung) return null;
      var nonce = nacl.randomBytes(nacl.box.nonceLength);
      return { nonce: zuBase64(nonce), chiffre: zuBase64(nacl.box(sitzung, nonce, ausBase64(oeffentlich), geheim)) };
    } catch (e) {
      return null;
    }
  }

  // ----------------------------------------------- Fotos im Zweierchat --

  /*
   * Ein Chat-Foto verschließen (Henrik, 22.12.2026: Zweierchats verschlüsselt).
   *
   * Die Datei wird mit dem SITZUNGSSCHLÜSSEL DERSELBEN NACHRICHT verschlossen,
   * mit eigener Zufalls-Nonce. Damit braucht es weder eine neue Spalte noch
   * neue Kuverts: wer den Text öffnen kann, kann das Foto öffnen — und sonst
   * niemand. Bearbeiten (`umschliessen`) behält den Schlüssel, und der
   * Meldebeleg (`sitzung`) öffnet auch das gemeldete Foto.
   *
   * Aufbau der Datei: 'AMF1' | Nonce (24) | secretbox(Kennzeichen + Bytes).
   * Das Kennzeichen enthält die Nachrichten-ID: ein Textinhalt lässt sich
   * nicht als Datei unterschieben und eine Datei nicht als Text.
   *
   * Der Name endet auf '.amk.jpg'. '.amk' sagt der Anzeige, dass die Bytes
   * verschlossen sind; '.jpg' muss sein, weil Bunny den CORS-Kopf nur bei
   * bekannten Endungen schickt und der Browser die Bytes per fetch holt.
   */
  var DATEI_MAGIE = [0x41, 0x4d, 0x46, 0x31]; // AMF1
  var DATEI_ENDUNG = '.amk.jpg';
  var DATEI_TYP = 'application/octet-stream';
  /** Mehr Bytes, als die Verschlüsselung höchstens dazulegt. */
  var DATEI_ZUSCHLAG = 256;

  function dateiKennzeichen(nachrichtId) {
    if (!nachrichtId) throw new Error('Nachrichtenkennung fehlt');
    return zuBytes('AllMedia-Datei-1:' + String(nachrichtId).toLowerCase() + '\n');
  }

  function sitzungErzeugen() {
    return zuBase64(nacl.randomBytes(nacl.secretbox.keyLength));
  }

  /** Der Sitzungsschlüssel einer Nachricht aus meinem Kuvert, oder null. */
  function sitzungHolen(nachricht, kuvert, meinGeheim) {
    var beleg = meldebeleg(nachricht, kuvert, meinGeheim);
    return beleg ? beleg.sitzung : null;
  }

  function dateiVerschliessen(bytes, sitzung, nachrichtId) {
    if (!bytes || !bytes.length) throw new Error('Die Datei ist leer');
    var schluessel = ausBase64(sitzung);
    if (schluessel.length !== nacl.secretbox.keyLength) throw new Error('Sitzungsschlüssel ungültig');
    var kopf = dateiKennzeichen(nachrichtId);
    var klar = new Uint8Array(kopf.length + bytes.length);
    klar.set(kopf, 0);
    klar.set(bytes, kopf.length);
    var nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
    var zu = nacl.secretbox(klar, nonce, schluessel);
    var aus = new Uint8Array(DATEI_MAGIE.length + nonce.length + zu.length);
    aus.set(DATEI_MAGIE, 0);
    aus.set(nonce, DATEI_MAGIE.length);
    aus.set(zu, DATEI_MAGIE.length + nonce.length);
    return aus;
  }

  /** Gibt die Bytes zurück oder null (falscher Schlüssel, verändert, fremde Nachricht) — kein Wurf. */
  function dateiOeffnen(bytes, sitzung, nachrichtId) {
    try {
      var ab = DATEI_MAGIE.length + nacl.secretbox.nonceLength;
      if (!bytes || bytes.length <= ab) return null;
      for (var i = 0; i < DATEI_MAGIE.length; i++) if (bytes[i] !== DATEI_MAGIE[i]) return null;
      var klar = nacl.secretbox.open(bytes.subarray(ab), bytes.subarray(DATEI_MAGIE.length, ab), ausBase64(sitzung));
      if (!klar) return null;
      var kopf = dateiKennzeichen(nachrichtId);
      if (klar.length <= kopf.length) return null;
      for (var j = 0; j < kopf.length; j++) if (klar[j] !== kopf[j]) return null;
      return klar.slice(kopf.length);
    } catch (e) {
      return null;
    }
  }

  /** Beginnt die Datei mit dem Kopf eines verschlossenen Fotos? Mehr kann der Server nicht prüfen. */
  function istVerschlosseneBytes(b) {
    if (!b || b.length <= DATEI_MAGIE.length + nacl.secretbox.nonceLength + nacl.secretbox.overheadLength) return false;
    for (var i = 0; i < DATEI_MAGIE.length; i++) if (b[i] !== DATEI_MAGIE[i]) return false;
    return true;
  }

  /** Zeigt diese Adresse (auch unterschrieben) oder dieser Pfad auf ein verschlossenes Foto? */
  function istVerschlosseneDatei(adresse) {
    return /\.amk\.jpg$/i.test(String(adresse || '').split(/[?#]/)[0]);
  }

  // ------------------------------------ Dokumente in Gruppen und Unterthemen --

  /*
   * Messenger-Feedback (Dezember 2026), Kasten 3: Dokumente werden wirklich
   * übertragen. Im Zweierchat verschlossen wie ein Foto (oben). In Gruppen und
   * Unterthemen, deren Texte offen sind, liegt das Dokument offen — aber in
   * einem Behälter: 'AMD1' | Bytes. So bleibt es beim Medienspeicher immer
   * application/octet-stream und wird dort nie als Seite, Skript oder Bild
   * ausgeliefert, egal was jemand hochlädt. Name und Art stehen in der Nachricht.
   * '.jpg' am Ende aus demselben Grund wie oben (CORS bei Bunny).
   */
  var DOKUMENT_MAGIE = [0x41, 0x4d, 0x44, 0x31]; // AMD1
  var DOKUMENT_ENDUNG = '.dok.jpg';

  function dokumentEinpacken(bytes) {
    if (!bytes || !bytes.length) throw new Error('Die Datei ist leer');
    var aus = new Uint8Array(DOKUMENT_MAGIE.length + bytes.length);
    aus.set(DOKUMENT_MAGIE, 0);
    aus.set(bytes, DOKUMENT_MAGIE.length);
    return aus;
  }

  /** Beginnt die Datei mit dem Kopf eines offenen Dokuments? */
  function istDokumentBytes(b) {
    if (!b || b.length <= DOKUMENT_MAGIE.length) return false;
    for (var i = 0; i < DOKUMENT_MAGIE.length; i++) if (b[i] !== DOKUMENT_MAGIE[i]) return false;
    return true;
  }

  /** Die Bytes des Dokuments oder null — kein Wurf. */
  function dokumentAuspacken(bytes) {
    return istDokumentBytes(bytes) ? bytes.slice(DOKUMENT_MAGIE.length) : null;
  }

  /** Zeigt diese Adresse auf ein offenes Dokument? */
  function istDokumentDatei(adresse) {
    return /\.dok\.jpg$/i.test(String(adresse || '').split(/[?#]/)[0]);
  }

  /** Endung für application/octet-stream nach dem Kopf der Datei (Server). */
  function behaelterEndung(bytes) {
    return istDokumentBytes(bytes) ? DOKUMENT_ENDUNG : DATEI_ENDUNG;
  }

  // ------------------------------------------------------ Meldebeleg --

  /*
   * Eine verschlüsselte Nachricht melden (Kasten RS 3, Schema 102).
   *
   * Der Betreiber darf Chats nicht lesen (Fernmeldegeheimnis, TDDDG § 3) —
   * und kann es bei Ende-zu-Ende-Verschlüsselung auch nicht. Wer eine
   * Nachricht meldet, gibt deshalb selbst frei: den Klartext GENAU DIESER
   * einen Nachricht und ihren Sitzungsschlüssel. Mit beiden kann ein
   * Moderator prüfen, dass der gemeldete Text wirklich so verschickt wurde
   * (die Chiffre liegt auf dem Server) — ohne dass irgendeine andere
   * Nachricht des Chats lesbar wird: jede Nachricht hat ihren eigenen
   * Sitzungsschlüssel (siehe `verschluesseln`).
   *
   * NIE der Gerätschlüssel: mit dem ließe sich jedes Kuvert dieses Geräts
   * öffnen, also der ganze Chatverlauf.
   */

  /**
   * Den Beleg einer Nachricht bilden, die dieses Gerät öffnen kann.
   *
   * `nachricht` = { version, chiffre, nonce, absender }, `kuvert` = mein
   * Kuvert dieser Nachricht, `meinGeheim` = mein Gerätschlüssel (bleibt hier).
   * Gibt `{ text, sitzung }` zurück (sitzung = Base64 des 32-Byte-
   * Sitzungsschlüssels) oder null, wenn die Nachricht nicht aufgeht.
   */
  function meldebeleg(nachricht, kuvert, meinGeheim) {
    try {
      if (!nachricht || !kuvert || !meinGeheim) return null;
      if (![1, 2].includes(Number(nachricht.version))) return null;
      var sitzung = nacl.box.open(
        ausBase64(kuvert.chiffre),
        ausBase64(kuvert.nonce),
        ausBase64(nachricht.absender),
        ausBase64(meinGeheim)
      );
      if (!sitzung) return null;
      var klar = nacl.secretbox.open(ausBase64(nachricht.chiffre), ausBase64(nachricht.nonce), sitzung);
      if (!klar) return null;
      var text = inhaltOeffnen(klar, nachricht.version, nachricht.kontext);
      return text === null ? null : { text: text, sitzung: zuBase64(sitzung) };
    } catch (e) {
      return null;
    }
  }

  /**
   * Stimmt ein Beleg? `verschlossen` = { chiffre, nonce } wie auf dem Server
   * gespeichert (messages.chiffre, messages.krypto_nonce), `sitzung` aus dem
   * Beleg, `text` der gemeldete Klartext.
   *
   * true nur, wenn die Chiffre mit genau diesem Schlüssel aufgeht UND genau
   * diesen Text ergibt. Alles andere — falscher Schlüssel, veränderter Text,
   * kaputte Eingabe — ist false, nie ein Wurf.
   */
  function belegPruefen(verschlossen, sitzung, text) {
    try {
      if (!verschlossen || !verschlossen.chiffre || !verschlossen.nonce || !sitzung) return false;
      var schluessel = ausBase64(sitzung);
      if (schluessel.length !== nacl.secretbox.keyLength) return false;
      var nonce = ausBase64(verschlossen.nonce);
      if (nonce.length !== nacl.secretbox.nonceLength) return false;
      var klar = nacl.secretbox.open(ausBase64(verschlossen.chiffre), nonce, schluessel);
      if (!klar) return false;
      var offen = ausBytes(klar);
      if (offen.indexOf(FORMAT2) === 0) offen = JSON.parse(offen.slice(FORMAT2.length)).text;
      return offen === String(text == null ? '' : text);
    } catch (e) {
      return false;
    }
  }

  // ------------------------------------------------------ Absender prüfen --

  /**
   * Prüft, ob der Absenderschlüssel einer Nachricht zu ihrem Absender gehört
   * (Sicherheitsprüfung 16.10.2026, AR-04).
   *
   * WARUM
   *
   * `entschluesseln` öffnet das Kuvert mit `absender_schluessel` — und der
   * steht an der Nachricht selbst. Wer in die Datenbank schreiben kann, legt
   * sich ein eigenes Paar an, verschließt damit eine Nachricht „von A" und
   * setzt seinen eigenen öffentlichen Schlüssel als Absender: sie geht auf,
   * und B sieht sie ohne jeden Hinweis als echt. Prüfbar ist das nur gegen
   * die Schlüssel, die A tatsächlich angemeldet hat (`krypto_schluessel`).
   *
   * WIE
   *
   * `holen(paare)` bekommt `[{ userId, schluessel }]` und liefert die Paare,
   * die es in `krypto_schluessel` gibt, als `[{ user_id, oeffentlich }]` —
   * jede Seite auf ihrem Weg (App direkt, Website über ihren Server). Gefragt
   * wird gezielt nach diesen Paaren statt nach allen Schlüsseln der Konten:
   * die Prüfkonten haben über tausend, und PostgREST gibt nicht mehr heraus.
   *
   * Das Ergebnis wird gemerkt, denn der Chat sieht alle vier Sekunden nach
   * (Kasten 27). Auch bekannte Paare werden frühestens
   * nach `nachladenMs` noch einmal gefragt — ein gerade erst angemeldetes
   * Gerät soll nicht dauerhaft als „nicht prüfbar" stehen bleiben, und eine
   * gefälschte Nachricht soll nicht bei jedem Nachsehen eine Abfrage kosten.
   *
   * `pruefen(paare)` gibt je Paar `true` (bekannt), `false` (nicht bekannt —
   * die Blase zeigt „nicht prüfbar") oder `null` (Schlüssel gerade nicht
   * ladbar — die Blase warnt, der Text bleibt lesbar).
   */
  function absenderPruefer(holen, optionen) {
    var nachladenMs = (optionen && optionen.nachladenMs) || 60000;
    var gemerkt = {};

    function kennung(p) {
      return String(p.userId) + '|' + String(p.schluessel);
    }

    function pruefen(paare) {
      var liste = paare || [];
      var jetzt = Date.now();
      var fragen = [];
      var schon = {};
      liste.forEach(function (p) {
        if (!p || !p.userId || !p.schluessel) return;
        var k = kennung(p);
        var e = gemerkt[k];
        var faellig = !e || jetzt - e.zeit > nachladenMs;
        if (faellig && !schon[k]) {
          schon[k] = true;
          fragen.push({ userId: p.userId, schluessel: p.schluessel });
        }
      });

      var weg = fragen.length
        ? Promise.resolve()
            .then(function () {
              // Die API nimmt höchstens 200 Paare an; auch lange Verläufe
              // vollständig prüfen, ohne lange URL-Filter zu erzeugen.
              var ergebnis = [];
              return fragen.reduce(function (weg, _, i) {
                if (i % 100) return weg;
                return weg.then(function () { return holen(fragen.slice(i, i + 100)); })
                  .then(function (teil) {
                    if (!Array.isArray(teil)) throw new Error('Absenderliste nicht ladbar');
                    ergebnis = ergebnis.concat(teil);
                  });
              }, Promise.resolve()).then(function () { return ergebnis; });
            })
            .then(function (gefunden) {
              var da = {};
              (gefunden || []).forEach(function (g) {
                da[String(g.user_id) + '|' + String(g.oeffentlich)] = true;
              });
              fragen.forEach(function (p) {
                var k = kennung(p);
                gemerkt[k] = { bekannt: Boolean(da[k]), zeit: jetzt };
              });
            })
            .catch(function () {
              // Eine fällige, nicht ladbare Bestätigung liefert kein Vertrauen.
              fragen.forEach(function (p) { delete gemerkt[kennung(p)]; });
            })
        : Promise.resolve();

      return weg.then(function () {
        return liste.map(function (p) {
          if (!p || !p.userId || !p.schluessel) return null;
          var e = gemerkt[kennung(p)];
          return e ? e.bekannt : null;
        });
      });
    }

    return { pruefen: pruefen };
  }

  // ------------------------------------------------------------ Sendeweg --

  /**
   * Die Meldung, wenn eine Nachricht verschlüsselt hinausgehen müsste und es
   * gerade nicht kann. Wortgleich in App und Website, deshalb hier.
   */
  var MELDUNG_NICHT_VERSCHLUESSELT =
    'Die Nachricht ließ sich gerade nicht verschlüsseln und wurde nicht gesendet. ' +
    'Bitte versuch es noch einmal.';

  /**
   * Die Meldung, wenn ein Chat, der keine Gruppe ist, mehr als zwei
   * Mitglieder hat. Wortgleich in App und Website, deshalb hier.
   */
  var MELDUNG_SENDEZEIT = 'Die Sendezeit stimmt nicht. Bitte prüfe die Geräteuhr und sende die Nachricht erneut.';
  function sendezeitFehler(fehler) {
    return Boolean(fehler && fehler.code === '23514' && /messages_krypto_stimmig/.test(fehler.message || ''));
  }

  var MELDUNG_NUR_ZU_ZWEIT =
    'Dieser Chat ist keine Gruppe, hat aber mehr als zwei Mitglieder. ' +
    'Damit niemand unbemerkt mitliest, wurde die Nachricht nicht gesendet.';

  /**
   * Hat ein Chat, der keine Gruppe ist, mehr als zwei Mitglieder?
   *
   * WARUM DAS EINE SPERRE IST (Sicherheitsprüfung 16.10.2026,
   * „Schlüssel-Unterschiebung" im Datenbankbericht)
   *
   * Verschlossen wird für alle Geräte aller Mitglieder. Wer sich in einen
   * fremden Zweierchat einträgt — Selbsteintrag in `chat_members`, oder ein
   * UPDATE auf `chat_id` —, bekäme so jede künftige Nachricht mit eigenem
   * Kuvert geliefert, ohne dass einer der beiden es merkt. Ein Zweierchat
   * mit drei Mitgliedern ist also kein Altbestand, mit dem man leben kann,
   * sondern genau das Bild eines Mitlesers. Nicht für ihn verschlüsseln,
   * sondern gar nicht senden — auch keinen Klartext, denn den läse er
   * ebenso.
   */
  function zuVieleMitglieder(fakten) {
    var f = fakten || {};
    return !f.istGruppe && (f.mitglieder || []).length > 2;
  }

  /**
   * Wie eine Nachricht in diesem Chat hinausgeht — verschlossen, offen oder
   * gar nicht (Sicherheitsprüfung 16.10.2026, AR-05).
   *
   * WARUM ES DAS GIBT
   *
   * Bis dahin fiel jede Nachricht still auf Klartext zurück, sobald
   * irgendetwas auf dem Weg zur Chiffre fehlte: der eigene Schlüssel ließ sich
   * nicht lesen, die Schlüsselabfrage scheiterte an einer kurzen Netzstörung,
   * oder ein Server antwortete einfach mit einer leeren Liste. Das
   * Kontaktprofil sagte weiter „Ende-zu-Ende", und keiner der beiden sah einen
   * Unterschied. Wer den Server beherrscht, brauchte für ein Downgrade nur
   * die Schlüsselliste leer zu lassen.
   *
   * DIE REGEL
   *
   * Ein Chat, der keine Gruppe ist und mehr als zwei Mitglieder hat, nimmt
   * gar nichts an (`zuVieleMitglieder`).
   *
   * Klartext nur dort, wo Verschlüsselung gar nicht vorgesehen ist: in einer
   * Gruppe, und in einem Chat zu zweit, dessen Gegenüber nie ein Gerät
   * angemeldet hat UND in dem noch nie verschlüsselt geschrieben wurde. Ist
   * eins von beidem anders, MUSS verschlossen werden — und geht das nicht,
   * wird abgelehnt statt still offen gesendet. Lieber eine Nachricht, die
   * nicht ankommt und das sagt, als eine, die ankommt und dabei etwas
   * Falsches behauptet.
   *
   * WARUM HIER UND NICHT JE SEITE
   *
   * Die App fragt Supabase selbst, die Website fragt ihren Server — die
   * Fakten kommen also auf zwei Wegen. Die Entscheidung darüber darf es aber
   * nur einmal geben, sonst verschlüsselt die eine Seite, wo die andere schon
   * Klartext schickt.
   *
   * `fakten`:
   *   istGruppe           — chats.is_group
   *   mitglieder          — alle user_id aus chat_members
   *   ichId               — das eigene Konto
   *   schluessel          — [{ id, user_id, oeffentlich }] der Mitglieder
   *   schonVerschluesselt — gibt es im Chat eine Nachricht mit krypto > 0?
   *   gemerkt             — hat dieses Gerät den Chat schon verschlüsselt erlebt?
   *   meiner              — { id, oeffentlich } des eigenen Geräts oder null
   *
   * Rückgabe:
   *   { art: 'offen' }
   *   { art: 'verschliessen', empfaenger: [{ id, oeffentlich }] }
   *   { art: 'ablehnen', meldung }
   */
  function sendeweg(fakten) {
    var f = fakten || {};
    if (f.istGruppe === true) return { art: 'offen' };
    if (f.istGruppe !== false || !Array.isArray(f.mitglieder) ||
        !Array.isArray(f.schluessel) || typeof f.schonVerschluesselt !== 'boolean' ||
        !f.ichId || f.mitglieder.indexOf(f.ichId) === -1 || f.mitglieder.length < 2) {
      return { art: 'ablehnen', meldung: MELDUNG_NICHT_VERSCHLUESSELT };
    }
    if (zuVieleMitglieder(f)) return { art: 'ablehnen', meldung: MELDUNG_NUR_ZU_ZWEIT };

    var mitglieder = f.mitglieder || [];
    var ich = f.ichId;

    // Nur Schlüssel von Mitgliedern. Liefert eine Abfrage mehr — falscher
    // Filter, fremder Server —, bekommt dieser Fremde trotzdem kein Kuvert.
    var schluessel = (f.schluessel || []).filter(function (s) {
      return s && s.id && s.oeffentlich && mitglieder.indexOf(s.user_id) !== -1;
    });
    var fremde = schluessel.filter(function (s) {
      return s.user_id !== ich;
    });

    var vorgesehen = fremde.length > 0 || Boolean(f.schonVerschluesselt) || Boolean(f.gemerkt);
    if (!vorgesehen) return { art: 'offen' };

    /*
     * Vorgesehen, aber nicht machbar: kein eigener Schlüssel (Schlüsselkette
     * nicht lesbar, Anmeldung beim Server gescheitert) oder kein Gerät des
     * Gegenübers in der Antwort, obwohl der Chat schon verschlüsselt war.
     * Genau hier fiel es bis zum 16.10.2026 still auf Klartext.
     */
    if (!f.meiner || !f.meiner.id || !f.meiner.oeffentlich || !fremde.length) {
      return { art: 'ablehnen', meldung: MELDUNG_NICHT_VERSCHLUESSELT };
    }

    var empfaenger = [];
    var schon = {};
    function dazu(s) {
      if (schon[s.id]) return;
      schon[s.id] = true;
      empfaenger.push({ id: s.id, oeffentlich: s.oeffentlich });
    }
    schluessel.forEach(dazu);
    /*
     * Das eigene Gerät gehört immer dazu. Die Abfrage gibt höchstens 1000
     * Schlüssel heraus (PostgREST); bei einem Konto mit sehr vielen Geräten
     * fiel das eigene sonst hinten herunter, und man konnte die eigene
     * Nachricht nicht mehr lesen.
     */
    dazu({ id: f.meiner.id, oeffentlich: f.meiner.oeffentlich });

    return { art: 'verschliessen', empfaenger: empfaenger };
  }

  return {
    VERSION: VERSION,
    kontextAusZeile: kontextAusZeile,
    MELDUNG_NICHT_VERSCHLUESSELT: MELDUNG_NICHT_VERSCHLUESSELT,
    MELDUNG_NUR_ZU_ZWEIT: MELDUNG_NUR_ZU_ZWEIT,
    MELDUNG_SENDEZEIT: MELDUNG_SENDEZEIT,
    sendezeitFehler: sendezeitFehler,
    zuVieleMitglieder: zuVieleMitglieder,
    sendeweg: sendeweg,
    absenderPruefer: absenderPruefer,
    zufallsquelleSetzen: zufallsquelleSetzen,
    zufallBereit: zufallBereit,
    schluesselpaarErzeugen: schluesselpaarErzeugen,
    fingerabdruck: fingerabdruck,
    sicherheitsnummer: sicherheitsnummer,
    paarSicherheitsnummer: paarSicherheitsnummer,
    vergleichstext: vergleichstext,
    verschluesseln: verschluesseln,
    entschluesseln: entschluesseln,
    umschliessen: umschliessen,
    kuvertNachlegen: kuvertNachlegen,
    DATEI_ENDUNG: DATEI_ENDUNG,
    DATEI_TYP: DATEI_TYP,
    DOKUMENT_ENDUNG: DOKUMENT_ENDUNG,
    dokumentEinpacken: dokumentEinpacken,
    dokumentAuspacken: dokumentAuspacken,
    istDokumentBytes: istDokumentBytes,
    istDokumentDatei: istDokumentDatei,
    behaelterEndung: behaelterEndung,
    DATEI_ZUSCHLAG: DATEI_ZUSCHLAG,
    sitzungErzeugen: sitzungErzeugen,
    sitzungHolen: sitzungHolen,
    dateiVerschliessen: dateiVerschliessen,
    dateiOeffnen: dateiOeffnen,
    istVerschlosseneDatei: istVerschlosseneDatei,
    istVerschlosseneBytes: istVerschlosseneBytes,
    meldebeleg: meldebeleg,
    belegPruefen: belegPruefen,
    zuBase64: zuBase64,
    ausBase64: ausBase64,
  };
});
