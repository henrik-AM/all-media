/**
 * All Media — Sicherheit: Spenden-PIN, Entsperrcode, Passwort, Zwei-Faktor
 * und Geräte (Einstellungen 16.11., Kasten 4 / E16-4).
 *
 * WARUM ES DAS GIBT
 *
 * Henrik (Q12, Q14, Q21): Spenden-PIN, Sicherheits-/Entsperrcode und
 * „Passwort ändern“ sollen nach demselben Schema aufgebaut sein — „eine ganz
 * klare Struktur, wo man seinen Spenden PIN angeben muss, den PIN wiederholen
 * muss, so wie bei einer hochqualitativen Seite, wo man ein Passwort
 * hinterlegen muss“. Damit App und Website dasselbe Schema zeigen, stehen
 * Schritte, Regeln und Sätze hier und nicht zweimal.
 *
 * WAS HIER STEHT
 *
 *   ARTEN         die drei Geheimnisse mit Namen, Regel und Prüfung
 *   schritte()    welche Schritte ein Ablauf hat (bisher → neu + Wiederholung)
 *   wiederholung  „stimmen die beiden Eingaben überein?“ — eine Regel für alle
 *   INFO          die Info-i-Texte (Kontakte abgleichen, Bildschirmsperre, …)
 *   geraetAus()   aus dem User-Agent einer Sitzung „iPhone · App“ machen
 *   zeitText()    „gerade aktiv“, „vor 3 Std.“, „am 12.11.“
 *   totpPruefe()  sechs Ziffern aus der Authenticator-App
 *
 * Läuft unverändert in Node (Prüfläufe, Server), Metro (App) und im Browser
 * (window.Sicherheit). Liest window.Zahlung, window.Bildschirmzeit und
 * window.Passwort bzw. require() — die Regeln selbst bleiben dort.
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    // Node und Metro.
    module.exports = factory(require('./zahlung'), require('./bildschirmzeit'), require('./passwort'));
  } else {
    // Browser: als eigenes <script> nach zahlung.js, bildschirmzeit.js, passwort.js.
    global.Sicherheit = factory(global.Zahlung, global.Bildschirmzeit, global.Passwort);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Zahlung, Bildschirmzeit, Passwort) {
  'use strict';

  /*
   * Die drei Geheimnisse. `pruefe` gibt einen Satz zurück oder null; `gleich`
   * vergleicht zwei Eingaben so, wie der Server sie speichert (die Spenden-PIN
   * ohne Leerzeichen und groß, der Entsperrcode ohne äußere Leerzeichen, das
   * Passwort genau).
   */
  var ARTEN = {
    spendenpin: {
      name: 'Spenden-PIN',
      neu: 'Neue Spenden-PIN',
      wdh: 'Spenden-PIN wiederholen',
      bisher: 'Bisherige Spenden-PIN',
      regel: Zahlung ? Zahlung.CODE_REGEL_TEXT : '6 bis 16 Zeichen, Buchstaben und Ziffern',
      pruefe: function (w) {
        return Zahlung ? Zahlung.codePruefe(w) : null;
      },
      gleich: function (a, b) {
        return Zahlung ? Zahlung.codeNormal(a) === Zahlung.codeNormal(b) : a === b;
      },
      laenge: 24,
    },
    entsperrcode: {
      name: 'Entsperrcode',
      neu: 'Neuer Entsperrcode',
      wdh: 'Entsperrcode wiederholen',
      bisher: 'Bisheriger Entsperrcode',
      regel: Bildschirmzeit ? Bildschirmzeit.ENTSPERRCODE_REGEL : 'Mindestens 4 Zeichen',
      pruefe: function (w) {
        return Bildschirmzeit ? Bildschirmzeit.entsperrcodePruefen(w) : null;
      },
      gleich: function (a, b) {
        return String(a || '').trim() === String(b || '').trim();
      },
      laenge: 64,
    },
    passwort: {
      name: 'Passwort',
      neu: 'Neues Passwort',
      wdh: 'Neues Passwort wiederholen',
      bisher: 'Bisheriges Passwort',
      regel: Passwort ? Passwort.REGEL_TEXT : 'Mindestens 10 Zeichen',
      pruefe: function (w) {
        return Passwort ? Passwort.pruefe(w) : null;
      },
      gleich: function (a, b) {
        return a === b;
      },
      laenge: 128,
    },
  };

  var NICHT_GLEICH = 'Die beiden Eingaben stimmen nicht überein';

  /**
   * Prüft den zweiten Schritt: Regel erfüllt, Wiederholung gleich. Gibt den
   * ersten Fehler als Satz zurück oder null. Für die Spenden-PIN als
   * Entsperrcode (Kopplung) gilt zusätzlich deren Regel — wer koppelt, muss
   * beide erfüllen.
   */
  function neuPruefe(art, neu, wdh, zusatzArt) {
    var a = ARTEN[art];
    if (!a) return 'Unbekannte Art';
    if (!neu) return 'Bitte ' + a.neu + ' eingeben';
    var regel = a.pruefe(neu);
    if (regel) return regel;
    if (zusatzArt && ARTEN[zusatzArt]) {
      var zusatz = ARTEN[zusatzArt].pruefe(neu);
      if (zusatz) return zusatz;
    }
    if (!a.gleich(neu, wdh)) return NICHT_GLEICH;
    return null;
  }

  /*
   * Die Schritte eines Ablaufs. Henrik (Q14): „erst dann soll man im ersten
   * Schritt den vorherigen Code eingeben und im zweiten Schritt das neue …
   * wiederholen“. Wer noch nichts gesetzt hat, sieht nur den zweiten.
   *   'bisher'    den bisherigen Code (oder das Passwort) bestätigen
   *   'passwort'  Code vergessen: stattdessen das Passwort
   *   'neu'       neu + Wiederholung
   */
  function schritte(gesetzt, vergessen) {
    if (!gesetzt) return ['neu'];
    return [vergessen ? 'passwort' : 'bisher', 'neu'];
  }

  function schrittText(index, anzahl) {
    return anzahl > 1 ? 'Schritt ' + (index + 1) + ' von ' + anzahl : '';
  }

  /*
   * Kopplung (Henrik Q12/Q14, Schema 87): ohne eigenen Entsperrcode entsperrt
   * die Spenden-PIN die Bildschirmzeit. „gekoppelt“ heißt also: Spenden-PIN
   * gesetzt, kein eigener Code.
   */
  function kopplung(stand) {
    var pin = Boolean(stand && stand.pinGesetzt);
    var eigen = Boolean(stand && stand.eigenerCode);
    if (eigen) return 'eigen';
    if (pin) return 'gekoppelt';
    return 'keiner';
  }

  var KOPPLUNG_TEXT = {
    gekoppelt: 'Deine Spenden-PIN ist auch dein Entsperrcode. Änderst du sie, ändert sich beides.',
    eigen: 'Du hast einen eigenen Entsperrcode. Spenden-PIN und Entsperrcode sind getrennt.',
    keiner: 'Noch kein Code festgelegt. Leg eine Spenden-PIN oder einen eigenen Entsperrcode fest.',
    eltern:
      'Hinweis: Dein Code entsperrt auch die Bildschirmzeit der Kinderkonten, die du verwaltest.',
  };

  /*
   * Info-i (Henrik Q29, Q30): „ein kleines Info i im Kreis …, welches Nutzer,
   * die den Punkt nicht verstehen, sich kurz die Definition durchlesen
   * können“. Schlüssel = Einstellungsschlüssel.
   */
  var INFO = {
    gemeinsameFreunde:
      'Gemeinsame Freunde: Auf Profilen unter Videos siehst du, mit wem ihr beide befreundet seid. Befreundet heißt: Ihr folgt euch gegenseitig. ' +
      'Aus heißt: Du siehst keine gemeinsamen Freunde und wirst anderen dort nicht genannt. Private Profile und Blockierungen gelten immer.',
    nummerWeitergeben:
      'Nummer in Kontaktkarten: Teilt ein Kontakt, der deine Telefonnummer hat, dich als Kontakt im Messenger, steht deine Nummer mit auf der Karte. ' +
      'Aus heißt: Die Karte zeigt nur Name und Benutzername. Schaltest du es aus, verschwindet die Nummer auch aus Karten, die schon verschickt sind.',
    kontakteAbgleich:
      'Kontakte abgleichen: All Media liest die Telefonnummern aus deinem Adressbuch, um dir Personen vorzuschlagen, die du kennst. ' +
      'Gespeichert wird nur ein Abgleichswert der Nummern, keine Namen. Ausschalten löscht die gespeicherten Nummern sofort. ' +
      'Einschalten geht nur in der App, weil ein Browser das Adressbuch nicht lesen kann.',
    bildschirmsperre:
      'Bildschirmsperre: Beim Öffnen von All Media und wenn die App länger als 30 Sekunden im Hintergrund war, fragt sie nach Face ID, Touch ID oder deinem Gerätecode. ' +
      'So kann niemand, der dein entsperrtes Handy in der Hand hat, deine Chats lesen. ' +
      'Ein- und ausschalten geht nur in der App. Auf der Website gibt es diese Sperre nicht; dort schützt dich dein Passwort und die Zwei-Faktor-Anmeldung.',
    zweiFaktor:
      'Zwei-Faktor-Anmeldung: Beim Anmelden brauchst du neben deinem Passwort einen 6-stelligen Code aus einer Authenticator-App ' +
      '(z. B. Google Authenticator, Microsoft Authenticator, 1Password, Apple Passwörter). ' +
      'Wer dein Passwort kennt, kommt ohne dein Handy nicht in dein Konto.',
    geraete:
      'Geräte: Hier siehst du jedes Handy und jeden Browser, auf dem du gerade angemeldet bist. ' +
      'Kennst du ein Gerät nicht, melde es ab — es verliert sofort den Zugriff und muss sich neu anmelden.',
  };

  // ------------------------------------------------------------ Zwei-Faktor --

  function totpNormal(eingabe) {
    return String(eingabe || '').replace(/\D/g, '');
  }

  function totpPruefe(eingabe) {
    return /^\d{6}$/.test(totpNormal(eingabe)) ? null : 'Der Code hat 6 Ziffern';
  }

  /** Supabase antwortet auf Englisch; die üblichen Fälle auf Deutsch. */
  function mfaFehler(meldung) {
    var m = String(meldung || '');
    if (/invalid totp|invalid code|code.*(invalid|incorrect)/i.test(m)) return 'Der Code stimmt nicht. Prüf die Uhrzeit deines Handys und nimm den aktuellen Code.';
    if (/expired|challenge.*not found/i.test(m)) return 'Der Code ist abgelaufen. Gib den aktuellen Code ein.';
    if (/aal2|assurance/i.test(m)) return 'Bestätige zuerst mit dem Code aus deiner Authenticator-App.';
    if (/too many|rate limit/i.test(m)) return 'Zu viele Versuche. Warte kurz und versuch es noch einmal.';
    if (/maximum.*factors|too many.*factors/i.test(m)) return 'Du hast schon die höchste Zahl an Authenticator-Apps verknüpft.';
    if (/friendly name.*exists|already exists/i.test(m)) return 'Diesen Namen gibt es schon. Wähle einen anderen.';
    return m || 'Das hat nicht geklappt.';
  }

  /*
   * Den Schlüssel in Vierergruppen zeigen — so lässt er sich abtippen, wenn
   * Scannen nicht geht (QR-Code auf demselben Handy).
   */
  function schluesselGruppen(geheim) {
    return String(geheim || '').replace(/\s+/g, '').replace(/(.{4})/g, '$1 ').trim();
  }

  // ---------------------------------------------------------------- Geräte --

  /**
   * Aus dem User-Agent einer Sitzung eine lesbare Zeile. Die App meldet sich
   * mit „Expo“/„okhttp“/„CFNetwork“ oder dem React-Native-Kennzeichen.
   */
  function geraetAus(ua) {
    var s = String(ua || '');
    var app = /okhttp|CFNetwork|Expo|ExpoGo|ReactNative|Darwin\//i.test(s) && !/Mozilla\/5\.0 \(/.test(s.replace(/Expo.*$/, ''));
    var system = /iPhone/i.test(s)
      ? 'iPhone'
      : /iPad/i.test(s)
        ? 'iPad'
        : /Android/i.test(s) || /okhttp/i.test(s)
          ? 'Android'
          : /Mac OS X|Macintosh|Darwin/i.test(s)
            ? app ? 'iPhone' : 'Mac'
            : /Windows/i.test(s)
              ? 'Windows'
              : /Linux/i.test(s)
                ? 'Linux'
                : '';
    if (app) return { name: (system || 'Handy') + ' · App', art: 'app' };
    var browser = /Edg\/|EdgiOS\//.test(s)
      ? 'Edge'
      : /OPR\//.test(s)
        ? 'Opera'
        : /Firefox\/|FxiOS\//.test(s)
          ? 'Firefox'
          : /Chrome\/|CriOS\//.test(s)
            ? 'Chrome'
            : /Safari\//.test(s)
              ? 'Safari'
              : /node|undici/i.test(s)
                ? 'Programmzugriff'
                : 'Browser';
    if (browser === 'Programmzugriff') return { name: 'Programmzugriff', art: 'programm' };
    return { name: browser + (system ? ' auf ' + system : '') + ' · Website', art: 'web' };
  }

  function zweistellig(n) {
    return (n < 10 ? '0' : '') + n;
  }

  /** „gerade aktiv“, „vor 5 Min.“, „vor 3 Std.“, „gestern“, „am 12.11.2026“. */
  function zeitText(iso, jetzt) {
    var t = Date.parse(iso || '');
    if (isNaN(t)) return '';
    var j = typeof jetzt === 'number' ? jetzt : Date.now();
    var min = Math.floor((j - t) / 60000);
    if (min < 5) return 'gerade aktiv';
    if (min < 60) return 'vor ' + min + ' Min.';
    var std = Math.floor(min / 60);
    if (std < 24) return 'vor ' + std + ' Std.';
    if (std < 48) return 'gestern';
    var d = new Date(t);
    return 'am ' + zweistellig(d.getDate()) + '.' + zweistellig(d.getMonth() + 1) + '.' + d.getFullYear();
  }

  /** Eine Zeile der Geräteliste aus einer Zeile von meine_geraete(). */
  function geraetZeile(s, jetzt) {
    var g = geraetAus(s && s.user_agent);
    var zuletzt = (s && (s.zuletzt || s.refreshed_at || s.updated_at || s.created_at)) || null;
    return {
      id: s && s.id,
      name: g.name,
      art: g.art,
      aktuell: Boolean(s && s.aktuell),
      zweiFaktor: (s && s.aal) === 'aal2',
      neben: s && s.aktuell ? 'Dieses Gerät' : zeitText(zuletzt, jetzt),
      seit: s && s.created_at ? 'angemeldet ' + zeitText(s.created_at, jetzt).replace(/^gerade aktiv$/, 'gerade eben') : '',
    };
  }

  var GERAETE_TEXT = {
    verknuepfen:
      'So verknüpfst du ein weiteres Gerät: Öffne dort die All-Media-App oder die Website und melde dich mit deinem Konto an. ' +
      'Ist die Zwei-Faktor-Anmeldung an, fragt das neue Gerät zusätzlich nach dem Code aus deiner Authenticator-App. ' +
      'Danach steht es hier in der Liste.',
    abmelden: 'Abmelden',
    alleAndern: 'Alle anderen Geräte abmelden',
    abgemeldet: 'Gerät abgemeldet. Es hat keinen Zugriff mehr.',
    alleAbgemeldet: 'Alle anderen Geräte sind abgemeldet.',
    leer: 'Nur dieses Gerät ist angemeldet.',
  };

  return {
    ARTEN: ARTEN,
    NICHT_GLEICH: NICHT_GLEICH,
    neuPruefe: neuPruefe,
    schritte: schritte,
    schrittText: schrittText,
    kopplung: kopplung,
    KOPPLUNG_TEXT: KOPPLUNG_TEXT,
    INFO: INFO,
    totpNormal: totpNormal,
    totpPruefe: totpPruefe,
    mfaFehler: mfaFehler,
    schluesselGruppen: schluesselGruppen,
    geraetAus: geraetAus,
    zeitText: zeitText,
    geraetZeile: geraetZeile,
    GERAETE_TEXT: GERAETE_TEXT,
  };
});
