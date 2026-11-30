/**
 * All Media — Spenden-PIN und Zahlungsmethoden, wie App und Website sie
 * beide prüfen (Feedback 21.09.2026, Kasten 13.2 und 13.3).
 *
 * WARUM ES DAS GIBT
 *
 * Henrik am 21.09.2026: „Zahlungsmethode für den Spenden-Code (PayPal, Apple
 * Pay, Google Pay, Kreditkarte o. ä.). Gespendet wird über einen
 * personalisierten Code, den der Nutzer selbst festlegt."
 *
 * Bis zum 29.09.2026 war „Spendencode" in beiden Oberflächen ein Formular,
 * das „gespeichert" meldete und nichts speicherte, und eine Spende war ein
 * INSERT in `donations`, das jeder angemeldete Nutzer ohne jede Bestätigung
 * absetzen konnte.
 *
 * WAS DER CODE IST — DIE SPENDEN-PIN
 *
 * Das Handbuch sagt nur „Geld senden/spenden → unter Einstellungen
 * (persönlicher Code)" und „Spendencode → Profil Verknüpfung mit Bankkarte
 * oder PayPal". Henrik hat am 01.10.2026 entschieden, was das heißt: „Es soll
 * eine geheime PIN sein, die der Nutzer selbst festlegt. Der Vorteil: die
 * Person muss nicht jedes Mal ihre Zahlungsmethode und Verifizierung
 * hinterlegen, sondern das ist einmal gespeichert, und sie aktiviert es mit
 * der PIN jedes Mal." Und: „Es darf auch Spenden-PINs doppelt geben … wie zum
 * Beispiel ein Handy-Entsperrcode."
 *
 * Also: die Oberfläche sagt überall „Spenden-PIN". Sie gibt die einmal
 * gespeicherte Zahlungsmethode für jede Spende frei, liegt in der Datenbank
 * nur als Hash (bcrypt) und muss NICHT eindeutig sein — zwei Konten dürfen
 * dieselbe PIN haben, so wie zwei Handys denselben Entsperrcode. Bis Schema
 * 77 lehnte die Datenbank eine schon benutzte PIN mit „vergeben" ab; das
 * verriet nebenbei, dass irgendein anderes Konto genau diese PIN hat. Der
 * Grund und seine Meldung sind deshalb hier gestrichen.
 *
 * Die Namen im Code (codePruefe, spendencode_setzen …) bleiben, damit
 * Datenbank, Prüfläufe und beide Oberflächen nicht auseinanderlaufen.
 *
 * WER DIESELBE REGEL KENNT
 *
 * `public.spendencode_normal`, `public.spendencode_gueltig` und die
 * Prüfungen der Tabelle `zahlungsmethoden` in
 * SUPABASE_SCHEMA_72_zahlung_spendencode.sql. Wer hier etwas ändert, ändert
 * es dort mit.
 *
 * WAS HIER BEWUSST NICHT STEHT
 *
 * Keine Kartennummer, keine Prüfziffer, kein CVC. Eine Karte wird nur mit
 * den letzten vier Ziffern und dem Ablaufdatum vermerkt; die ganze Nummer
 * gibt der Nutzer später beim Zahlungsdienst ein, nie bei uns.
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    // Node und Metro.
    module.exports = factory();
  } else {
    // Browser: als eigenes <script> eingebunden.
    global.Zahlung = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // ------------------------------------------------------------ Spenden-PIN --

  var CODE_MIN = 6;
  var CODE_MAX = 16;
  var CODE_REGEL_TEXT =
    'Sechs bis sechzehn Zeichen, nur Buchstaben A–Z und Ziffern. Groß- und Kleinschreibung zählt nicht.';

  /*
   * Was beim Festlegen über der Eingabe steht — in App und Website derselbe
   * Satz (Henrik 01.10.2026: geheim, selbst festgelegt, wie ein
   * Entsperrcode, gibt die gespeicherte Zahlungsmethode frei).
   */
  var PIN_ERKLAERUNG =
    'Deine Spenden-PIN ist geheim — nur du kennst sie, wie den Entsperrcode deines Handys. ' +
    'Sie gibt deine gespeicherte Zahlungsmethode für jede Spende frei. So hinterlegst du deine Zahlungsdaten nur einmal.';

  /** Leerzeichen und Bindestriche fallen weg — wie in `spendencode_normal`. */
  function roh(eingabe) {
    return (typeof eingabe === 'string' ? eingabe : '').replace(/[\s-]/g, '');
  }

  /**
   * Die Form, in der der Code verglichen wird: ohne Leerzeichen und
   * Bindestriche, in Großbuchstaben. Nur ASCII — `'ß'.toUpperCase()` wäre in
   * JavaScript „SS", in Postgres „ß"; deshalb sind Umlaute gar nicht erst
   * erlaubt, dann rechnen beide Seiten gleich.
   */
  function codeNormal(eingabe) {
    return roh(eingabe).toUpperCase();
  }

  /** Gibt null zurück, wenn die Form passt, sonst den Grund auf Deutsch. */
  function codePruefe(eingabe) {
    var r = roh(eingabe);
    if (!r) return 'Bitte eine Spenden-PIN eingeben';
    if (!/^[A-Za-z0-9]+$/.test(r)) return 'Nur Buchstaben A–Z und Ziffern, keine Umlaute oder Sonderzeichen';
    if (r.length < CODE_MIN) return 'Mindestens ' + CODE_MIN + ' Zeichen';
    if (r.length > CODE_MAX) return 'Höchstens ' + CODE_MAX + ' Zeichen';
    return null;
  }

  // --------------------------------------------------------------- Beträge --

  /** 0,50 € bis 1.000 € — dieselben Grenzen wie in `spende_senden`. */
  var MIN_CENT = 50;
  var MAX_CENT = 100000;

  function betragPruefe(cent) {
    if (!Number.isFinite(cent) || Math.round(cent) !== cent) return 'Bitte einen gültigen Betrag eingeben';
    if (cent < MIN_CENT || cent > MAX_CENT) return 'Bitte einen Betrag zwischen 0,50 € und 1.000 € eingeben';
    return null;
  }

  function euro(cent) {
    return (cent / 100).toFixed(2).replace('.', ',') + ' €';
  }

  // ----------------------------------------------------- Zahlungsmethoden --

  var ANBIETER = [
    { id: 'paypal', name: 'PayPal' },
    { id: 'apple_pay', name: 'Apple Pay' },
    { id: 'google_pay', name: 'Google Pay' },
    { id: 'karte', name: 'Kredit- oder Debitkarte' },
  ];

  function anbieterName(id) {
    for (var i = 0; i < ANBIETER.length; i++) if (ANBIETER[i].id === id) return ANBIETER[i].name;
    return 'Zahlungsmethode';
  }

  /**
   * Welcher Browser? Nur so weit, wie es für Apple Pay und Google Pay zählt.
   * Chrome auf dem iPhone meldet sich als „CriOS", Edge und Opera tragen
   * „Chrome" im Namen, sind es aber nicht.
   */
  function browserErkennen(ua) {
    var t = typeof ua === 'string' ? ua : '';
    if (/CriOS\//.test(t)) return 'chrome';
    if (/Edg\/|EdgiOS|OPR\/|SamsungBrowser|FxiOS|Firefox\//.test(t)) return 'andere';
    if (/Chrome\//.test(t)) return 'chrome';
    if (/Safari\//.test(t) && /Apple|Macintosh|iPhone|iPad/.test(t)) return 'safari';
    return 'andere';
  }

  /**
   * Ist diese Zahlungsart HIER nutzbar? (Vorbehalt 13.2, 24.09.2026)
   *
   *   umgebung.os       'ios' | 'android' | 'web'
   *   umgebung.browser  'safari' | 'chrome' | 'andere'  (nur auf der Website)
   *
   * Apple Pay nur in der iOS-App und in Safari, Google Pay nur in der
   * Android-App und in Chrome. PayPal und Karte gehen überall.
   */
  function verfuegbar(anbieter, umgebung) {
    var u = umgebung || {};
    if (anbieter === 'apple_pay') return u.os === 'ios' || (u.os === 'web' && u.browser === 'safari');
    if (anbieter === 'google_pay') return u.os === 'android' || (u.os === 'web' && u.browser === 'chrome');
    return anbieter === 'paypal' || anbieter === 'karte';
  }

  function anbieterFuer(umgebung) {
    return ANBIETER.filter(function (a) {
      return verfuegbar(a.id, umgebung);
    });
  }

  /**
   * Die PayPal-Adresse, wie sie gespeichert wird: zwei Zeichen, drei
   * Sternchen, die Domain. Aus „max.mustermann@web.de" wird
   * „ma***@web.de". Die volle Adresse verlässt das Gerät nicht.
   * Gibt null zurück, wenn es keine E-Mail-Adresse ist.
   */
  function paypalMaskieren(mail) {
    var m = (typeof mail === 'string' ? mail : '').trim().toLowerCase();
    if (!/^[^@\s*]+@[^@\s]+\.[^@\s]+$/.test(m)) return null;
    var teile = m.split('@');
    return teile[0].slice(0, 2) + '***@' + teile[1];
  }

  /** „MM/JJ" oder „MM/JJJJ" → { monat, jahr } oder null. */
  function ablaufLesen(text) {
    // E16-5: auch „12-30“, „12.30“, „12 30“ und „1230“ — wie Nutzer es tippen.
    var t = (typeof text === 'string' ? text : '').trim().replace(/\s*[-./\s]\s*/g, '/');
    if (/^\d{4}$/.test(t)) t = t.slice(0, 2) + '/' + t.slice(2);
    var m = /^(\d{1,2})\/(\d{2}|\d{4})$/.exec(t);
    if (!m) return null;
    var monat = Number(m[1]);
    var jahr = Number(m[2].length === 2 ? '20' + m[2] : m[2]);
    if (monat < 1 || monat > 12 || jahr < 2020 || jahr > 2100) return null;
    return { monat: monat, jahr: jahr };
  }

  /** Ist die Karte abgelaufen? Gilt bis zum Ende des Ablaufmonats. */
  function abgelaufen(monat, jahr, jetzt) {
    var d = jetzt || new Date();
    var j = d.getFullYear();
    var mo = d.getMonth() + 1;
    return jahr < j || (jahr === j && monat < mo);
  }

  /**
   * Ein frei gewählter Name für die Methode, etwa „Sparkasse privat".
   * Fünf Ziffern am Stück sind verboten — sonst ließe sich hier doch eine
   * Kartennummer ablegen. Dieselbe Prüfung steht als CHECK in der Tabelle.
   */
  function anzeigenamePruefe(name) {
    var n = typeof name === 'string' ? name.trim() : '';
    if (n.length > 40) return 'Höchstens 40 Zeichen';
    if (/[0-9]{5,}/.test(n.replace(/[\s-]/g, ''))) return 'Bitte keine Kartennummer eingeben — nur einen Namen';
    return null;
  }

  /**
   * Aus dem Formular die Zeile für `zahlungsmethoden` bauen.
   * Gibt { zeile } oder { fehler } zurück. Die Eingabe `nummer` gibt es
   * absichtlich nicht: gefragt wird nur nach den letzten vier Ziffern.
   */
  function methodeBauen(anbieter, eingabe, umgebung, jetzt) {
    var e = eingabe || {};
    if (!ANBIETER.some(function (a) { return a.id === anbieter; })) return { fehler: 'Bitte eine Zahlungsart wählen' };
    if (umgebung && !verfuegbar(anbieter, umgebung)) {
      return { fehler: anbieterName(anbieter) + ' ist auf diesem Gerät nicht verfügbar' };
    }
    var nameFehler = anzeigenamePruefe(e.anzeigename);
    if (nameFehler) return { fehler: nameFehler };
    var zeile = {
      anbieter: anbieter,
      anzeigename: (e.anzeigename || '').trim() || anbieterName(anbieter),
      letzte4: null,
      ablauf_monat: null,
      ablauf_jahr: null,
      paypal_maskiert: null,
    };
    if (anbieter === 'paypal') {
      var maske = paypalMaskieren(e.email);
      if (!maske) return { fehler: 'Bitte die E-Mail-Adresse deines PayPal-Kontos eingeben' };
      zeile.paypal_maskiert = maske;
    }
    if (anbieter === 'karte') {
      var l4 = (e.letzte4 || '').replace(/\s/g, '');
      if (!/^\d{4}$/.test(l4)) return { fehler: 'Bitte genau die letzten vier Ziffern der Karte eingeben' };
      var ab = ablaufLesen(e.ablauf);
      if (!ab) return { fehler: 'Bitte das Ablaufdatum als MM/JJ eingeben' };
      if (abgelaufen(ab.monat, ab.jahr, jetzt)) return { fehler: 'Diese Karte ist abgelaufen' };
      zeile.letzte4 = l4;
      zeile.ablauf_monat = ab.monat;
      zeile.ablauf_jahr = ab.jahr;
    }
    return { zeile: zeile };
  }

  /** Eine Zeile zum Anzeigen: „Visa privat · •••• 4242 · 08/28". */
  function methodeText(m) {
    if (!m) return '';
    var teile = [m.anzeigename || anbieterName(m.anbieter)];
    if (m.anbieter === 'karte' && m.letzte4) teile.push('•••• ' + m.letzte4);
    if (m.anbieter === 'karte' && m.ablauf_monat && m.ablauf_jahr) {
      teile.push(String(m.ablauf_monat).padStart(2, '0') + '/' + String(m.ablauf_jahr).slice(-2));
    }
    if (m.anbieter === 'paypal' && m.paypal_maskiert) teile.push(m.paypal_maskiert);
    if (m.anzeigename && m.anzeigename !== anbieterName(m.anbieter)) teile.splice(1, 0, anbieterName(m.anbieter));
    return teile.join(' · ');
  }

  // ------------------------------- Seite „Zahlungsmethoden“ (E16-5, 26.11.) --
  /*
   * Henrik am 16.11.2026 (Einstellungsfeedback, Q13): „Am Anfang eine Seite,
   * die schon aktuell hinterlegte Zahlungsmethoden anzeigt mit ihren
   * Hintergrundinformationen. Wenn noch keine Spenden-PIN erstellt wurde, soll
   * dieses nur als Hinweis auftauchen … mit Optionen ‚jetzt anlegen‘, ‚später‘.
   * Auf der Seite soll auch der Button ‚Zahlungsmethode hinzufügen‘ sein."
   *
   * Was App und Website auf dieser Seite gleich zeigen, steht hier: die Zeilen
   * der Einzelheiten, der Ablaufstand einer Karte, warum eine Zahlungsart hier
   * nicht geht, was beim Entfernen passiert und was ein Fehler beim Speichern
   * heißt. Die Oberflächen bauen daraus nur noch Darstellung.
   */

  /** Was noch nicht angeschlossen ist — steht auf der Seite, nicht versteckt. */
  var ANBINDUNG_TEXT =
    'Noch ist kein Zahlungsdienst angeschlossen. Deine Methode wird gespeichert und bei Spenden vermerkt — abgebucht wird noch nichts.';

  var PIN_HINWEIS_TITEL = 'Noch keine Spenden-PIN';
  var PIN_HINWEIS_TEXT = 'Ohne Spenden-PIN kannst du nicht spenden. Du kannst sie jetzt oder später festlegen.';
  /** So lange bleibt der Hinweis nach „Später“ weg (je Konto, je Gerät). */
  var PIN_SPAETER_TAGE = 7;
  var PIN_SPAETER_SCHLUESSEL = 'am-spendenpin-spaeter:';

  /** Darf der Hinweis jetzt erscheinen? `spaeterBis`: gespeicherte Zahl (ms) oder null. */
  function pinHinweisZeigen(status, spaeterBis, jetzt) {
    if (!status || status.gesetzt) return false;
    var t = (jetzt || new Date()).getTime();
    var bis = Number(spaeterBis);
    return !(Number.isFinite(bis) && bis > t);
  }

  /** Bis wann „Später“ gilt — als Zahl zum Speichern. */
  function pinSpaeterBis(jetzt) {
    return (jetzt || new Date()).getTime() + PIN_SPAETER_TAGE * 24 * 60 * 60 * 1000;
  }

  /** 'abgelaufen' | 'bald' (dieser oder nächster Monat) | null. */
  function ablaufStand(m, jetzt) {
    if (!m || m.anbieter !== 'karte' || !m.ablauf_monat || !m.ablauf_jahr) return null;
    if (abgelaufen(m.ablauf_monat, m.ablauf_jahr, jetzt)) return 'abgelaufen';
    var d = jetzt || new Date();
    var jetztNr = d.getFullYear() * 12 + d.getMonth(); // Monat 0-basiert
    var abNr = m.ablauf_jahr * 12 + (m.ablauf_monat - 1);
    return abNr - jetztNr <= 1 ? 'bald' : null;
  }

  var ABLAUF_TEXT = { abgelaufen: 'Abgelaufen — für Spenden nicht nutzbar', bald: 'Läuft bald ab' };

  function datumText(iso) {
    var d = iso ? new Date(iso) : null;
    if (!d || isNaN(d.getTime())) return '';
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
  }

  /** Überschrift einer Karte: der eigene Name, sonst die Art. */
  function methodeTitel(m) {
    if (!m) return '';
    return m.anzeigename || anbieterName(m.anbieter);
  }

  /** Kurzzeile unter dem Titel: „Karte •••• 4242 · gültig bis 08/28“. */
  function methodeKurz(m) {
    if (!m) return '';
    if (m.anbieter === 'karte') {
      var t = 'Karte •••• ' + (m.letzte4 || '????');
      if (m.ablauf_monat && m.ablauf_jahr) {
        t += ' · gültig bis ' + String(m.ablauf_monat).padStart(2, '0') + '/' + String(m.ablauf_jahr).slice(-2);
      }
      return t;
    }
    if (m.anbieter === 'paypal') return 'PayPal · ' + (m.paypal_maskiert || '');
    return anbieterName(m.anbieter) + ' · über dieses Gerät';
  }

  /** Die Hintergrundinformationen einer Methode als Zeilen { label, wert }. */
  function methodeDetails(m, jetzt) {
    if (!m) return [];
    var z = [{ label: 'Art', wert: anbieterName(m.anbieter) }, { label: 'Name', wert: methodeTitel(m) }];
    if (m.anbieter === 'karte') {
      z.push({ label: 'Karte endet auf', wert: m.letzte4 || '–' });
      if (m.ablauf_monat && m.ablauf_jahr) {
        var st = ablaufStand(m, jetzt);
        z.push({
          label: 'Gültig bis',
          wert: String(m.ablauf_monat).padStart(2, '0') + '/' + m.ablauf_jahr + (st ? ' (' + (st === 'abgelaufen' ? 'abgelaufen' : 'läuft bald ab') + ')' : ''),
        });
      }
    }
    if (m.anbieter === 'paypal') z.push({ label: 'PayPal-Konto', wert: m.paypal_maskiert || '–' });
    if (m.anbieter === 'apple_pay' || m.anbieter === 'google_pay') {
      z.push({ label: 'Gerät', wert: m.anbieter === 'apple_pay' ? 'iPhone oder Safari' : 'Android oder Chrome' });
    }
    var am = datumText(m.created_at);
    if (am) z.push({ label: 'Hinzugefügt am', wert: am });
    var verw = ablaufStand(m, jetzt) === 'abgelaufen' ? 'Für Spenden nicht nutzbar (abgelaufen)' : m.standard ? 'Standard für Spenden' : 'Wählbar beim Spenden';
    z.push({ label: 'Verwendung', wert: verw });
    z.push({ label: 'Gespeichert', wert: 'Nur diese Angaben — keine Kartennummer, kein Prüfcode, kein Passwort' });
    return z;
  }

  /** Alle Zahlungsarten, auch die hier nicht nutzbaren — mit Grund. */
  function anbieterAuswahl(umgebung) {
    return ANBIETER.map(function (a) {
      var ok = !umgebung || verfuegbar(a.id, umgebung);
      var grund = null;
      if (!ok && a.id === 'apple_pay') grund = 'Nur in der iPhone-App oder in Safari';
      if (!ok && a.id === 'google_pay') grund = 'Nur in der Android-App oder in Chrome';
      return { id: a.id, name: a.name, verfuegbar: ok, grund: grund };
    });
  }

  /** Was beim Entfernen passiert — steht vor dem Bestätigen da. */
  function entfernenFolge(m, liste) {
    if (!m) return '';
    var rest = (liste || []).filter(function (x) { return x.id !== m.id; });
    if (!rest.length) return 'Danach ist keine Zahlungsmethode mehr hinterlegt. Zum Spenden brauchst du dann eine neue.';
    if (!m.standard) return '„' + methodeTitel(m) + '“ wird entfernt. Dein Standard bleibt.';
    var neu = nachfolger(m, liste);
    return '„' + methodeTitel(m) + '“ ist dein Standard. Danach wird „' + methodeTitel(neu) + '“ Standard.';
  }

  /**
   * Wer nach dem Entfernen von `m` Standard wird: die jüngste nutzbare übrige,
   * sonst die jüngste übrige. Der Auslöser zahlungsmethode_nachher() nimmt nur
   * die jüngste — die Oberflächen stellen deshalb vorher selbst um (E16-5 R3).
   */
  function nachfolger(m, liste) {
    var rest = (liste || []).filter(function (x) { return !m || x.id !== m.id; });
    var sortiert = rest.slice().sort(function (a, b) {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
    return sortiert.filter(function (x) { return nutzbar(x); })[0] || sortiert[0] || null;
  }

  /** Muss vor dem Entfernen von `m` ein anderer Standard gesetzt werden? Gibt dessen id oder null. */
  function vorherUmstellen(m, liste) {
    if (!m || !m.standard) return null;
    var rest = (liste || []).filter(function (x) { return x.id !== m.id; });
    var juengste = rest.slice().sort(function (a, b) {
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    })[0];
    var n = nachfolger(m, liste);
    return n && juengste && n.id !== juengste.id ? n.id : null;
  }

  /** Fehler der Datenbank beim Anlegen/Ändern verständlich machen. */
  function speicherFehlerText(fehler) {
    var t = String((fehler && (fehler.message || fehler)) || '');
    var code = fehler && fehler.code;
    if (/Höchstens zehn/i.test(t)) return 'Du hast schon zehn Zahlungsmethoden. Entferne zuerst eine.';
    // R3: Bei Zeitüberschreitung kann es trotzdem angekommen sein — nicht „nichts gespeichert“ behaupten.
    if (/Failed to fetch|Network|fetch failed|timeout/i.test(t)) return 'Keine Antwort vom Server. Bitte zuerst in der Liste nachsehen, ob es gespeichert wurde, bevor du es erneut versuchst.';
    if (code === '23514' || /check constraint/i.test(t)) return 'Die Angaben passen nicht. Bitte prüfen — gespeichert wurde nichts.';
    if (code === '42501' || /permission|row-level/i.test(t)) return 'Das darf dieses Konto nicht. Gespeichert wurde nichts.';
    return 'Speichern hat nicht geklappt. Gespeichert wurde nichts.';
  }

  /** Darf diese Methode Standard werden bzw. beim Spenden genutzt werden? Abgelaufene Karten nicht. */
  function nutzbar(m, jetzt) {
    return !!m && ablaufStand(m, jetzt) !== 'abgelaufen';
  }

  /** Welche Methode beim Spenden vorgewählt ist: der Standard, sonst die erste nutzbare. */
  function vorwahl(liste, jetzt) {
    var l = liste || [];
    var st = l.filter(function (m) { return m.standard && nutzbar(m, jetzt); })[0];
    var erste = l.filter(function (m) { return nutzbar(m, jetzt); })[0];
    // Keine nutzbare Methode: nichts vorwählen (die Datenbank meldet dann verständlich „abgelaufen“).
    return (st || erste || {}).id || null;
  }

  var NACHLADEN_TEXT = 'Gespeichert. Die Liste konnte gerade nicht neu geladen werden — bitte die Seite erneut öffnen.';

  /** Laden der Seite gescheitert — nie den rohen Serverfehler zeigen. */
  function ladeFehlerText(fehler) {
    var t = String((fehler && (fehler.message || fehler)) || '');
    if (/angemeldet/i.test(t)) return t;
    if (/timeout|Failed to fetch|Network|fetch failed|Gateway|50[234]/i.test(t)) {
      return 'Der Server antwortet gerade nicht. Deine Zahlungsmethoden sind nicht verloren — bitte gleich erneut versuchen.';
    }
    return 'Deine Zahlungsmethoden konnten nicht geladen werden. Bitte erneut versuchen.';
  }

  // ------------------------------------------------ Antworten der Datenbank --

  /**
   * `spende_senden`, `spendencode_setzen` und `spendencode_entfernen`
   * antworten mit { ok, grund }. Hier steht, was der Nutzer davon liest.
   */
  var GRUENDE = {
    nicht_angemeldet: 'Dafür musst du angemeldet sein',
    kein_code: 'Du hast noch keine Spenden-PIN festgelegt',
    falscher_code: 'Die Spenden-PIN stimmt nicht',
    gesperrt: 'Zu viele falsche Versuche — bitte in 15 Minuten erneut probieren',
    zu_viele_versuche: 'Zu viele Versuche — bitte in einer Stunde erneut probieren',
    ungueltig: CODE_REGEL_TEXT,
    bisher_falsch: 'Die bisherige Spenden-PIN stimmt nicht',
    neu_anmelden: 'Bitte bestätige zuerst dein Passwort',
    keine_zahlungsmethode: 'Bitte zuerst eine Zahlungsmethode hinterlegen',
    methode_unbekannt: 'Diese Zahlungsmethode gibt es nicht mehr',
    methode_abgelaufen: 'Die Karte ist abgelaufen — bitte eine andere Zahlungsmethode wählen',
    betrag: 'Bitte einen Betrag zwischen 0,50 € und 1.000 € eingeben',
    selbst: 'An dich selbst geht keine Spende',
    empfaenger: 'Dieses Profil gibt es nicht mehr',
    // Schema 101: Konten, die noch auf die Zustimmung der Eltern warten, spenden nicht.
    nicht_freigegeben: 'Dein Konto wartet noch auf die Zustimmung deiner Eltern',
  };

  function grundText(grund, verbleibend) {
    var text = GRUENDE[grund] || 'Das hat nicht geklappt';
    if (grund === 'falscher_code' && typeof verbleibend === 'number' && verbleibend > 0) {
      text += ' — noch ' + verbleibend + (verbleibend === 1 ? ' Versuch' : ' Versuche');
    }
    return text;
  }

  return {
    CODE_MIN: CODE_MIN,
    CODE_MAX: CODE_MAX,
    CODE_REGEL_TEXT: CODE_REGEL_TEXT,
    PIN_ERKLAERUNG: PIN_ERKLAERUNG,
    codeNormal: codeNormal,
    codePruefe: codePruefe,
    MIN_CENT: MIN_CENT,
    MAX_CENT: MAX_CENT,
    betragPruefe: betragPruefe,
    euro: euro,
    ANBIETER: ANBIETER,
    anbieterName: anbieterName,
    browserErkennen: browserErkennen,
    verfuegbar: verfuegbar,
    anbieterFuer: anbieterFuer,
    paypalMaskieren: paypalMaskieren,
    ablaufLesen: ablaufLesen,
    abgelaufen: abgelaufen,
    anzeigenamePruefe: anzeigenamePruefe,
    methodeBauen: methodeBauen,
    methodeText: methodeText,
    ANBINDUNG_TEXT: ANBINDUNG_TEXT,
    PIN_HINWEIS_TITEL: PIN_HINWEIS_TITEL,
    PIN_HINWEIS_TEXT: PIN_HINWEIS_TEXT,
    PIN_SPAETER_TAGE: PIN_SPAETER_TAGE,
    PIN_SPAETER_SCHLUESSEL: PIN_SPAETER_SCHLUESSEL,
    pinHinweisZeigen: pinHinweisZeigen,
    pinSpaeterBis: pinSpaeterBis,
    ablaufStand: ablaufStand,
    ABLAUF_TEXT: ABLAUF_TEXT,
    methodeTitel: methodeTitel,
    methodeKurz: methodeKurz,
    methodeDetails: methodeDetails,
    anbieterAuswahl: anbieterAuswahl,
    entfernenFolge: entfernenFolge,
    speicherFehlerText: speicherFehlerText,
    ladeFehlerText: ladeFehlerText,
    nutzbar: nutzbar,
    nachfolger: nachfolger,
    vorherUmstellen: vorherUmstellen,
    vorwahl: vorwahl,
    NACHLADEN_TEXT: NACHLADEN_TEXT,
    grundText: grundText,
  };
});
