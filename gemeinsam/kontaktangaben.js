/**
 * Eigene Angaben zu einem Kontakt (Messenger-Feedback Dezember 2026, Kasten 5,
 * Schema 191): Geburtstag, E-Mail, Adresse, Firma, Notiz, eigener Name.
 *
 * Nur das eigene Konto sieht sie. Hier stehen Prüfung und Schreibweise, damit
 * das Blatt denselben Fehler nennt, den sonst erst die Datenbank meldet.
 * Geburtstag in der Datenbank: JJJJ-MM-TT, ohne Jahr --MM-TT.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.Kontaktangaben = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var NUR_DU = 'Nur du siehst diese Angaben, auch nicht die Person selbst.';
  var KEIN_KONTAKT = 'Diese Person steht nicht in deinen Kontakten. Eigene Angaben gehen erst, wenn du sie als Kontakt hast.';
  var ENTFERNEN_FRAGE =
    'Dein Name für die Person, deine Angaben und dein Kontaktbild werden gelöscht. Sie sieht deine Telefonnummer dann nicht mehr. Der Chat bleibt.';

  // Grenzen wie contacts_angaben_check.
  var LAENGEN = { spitzname: 80, geburtstag: 10, email: 254, adresse: 300, firma: 120, notiz: 2000 };

  function zwei(n) { return (n < 10 ? '0' : '') + n; }

  /** „3.7.1990“, „03.07.“ → Datenbankform; '' = leer; null = kein Datum. */
  function geburtstagAusEingabe(text, heute) {
    var t = String(text || '').trim();
    if (!t) return '';
    var m = /^(\d{1,2})\s*\.\s*(\d{1,2})\s*\.?\s*(\d{4})?$/.exec(t);
    if (!m) return null;
    var tag = Number(m[1]), monat = Number(m[2]), jahr = m[3] ? Number(m[3]) : null;
    // Ohne Jahr zählt ein Schaltjahr, sonst ginge der 29. Februar nicht.
    var d = new Date(Date.UTC(jahr || 2000, monat - 1, tag));
    if (d.getUTCMonth() !== monat - 1 || d.getUTCDate() !== tag) return null;
    if (jahr !== null && (jahr < 1900 || d.getTime() > (heute || Date.now()))) return null;
    return (jahr === null ? '-' : String(jahr)) + '-' + zwei(monat) + '-' + zwei(tag);
  }

  /** Datenbankform → „03.07.1990“ bzw. „03.07.“ */
  function geburtstagAnzeige(wert) {
    var m = /^(\d{4}|-)-(\d{2})-(\d{2})$/.exec(String(wert || ''));
    return m ? m[3] + '.' + m[2] + '.' + (m[1] === '-' ? '' : m[1]) : '';
  }

  /**
   * Eingaben prüfen und in die Form der Datenbank bringen.
   * Ergebnis: { fehler: null | { feld, text }, werte }.
   */
  function pruefen(eingabe, heute) {
    var e = eingabe || {}, werte = {}, fehler = null;
    function melde(feld, text) { if (!fehler) fehler = { feld: feld, text: text }; }
    Object.keys(LAENGEN).forEach(function (k) { werte[k] = String(e[k] || '').trim(); });
    // Der Profilname ist kein eigener Name: Ändert ihn die Person, soll er folgen.
    if (e.profilname && werte.spitzname === String(e.profilname).trim()) werte.spitzname = '';
    var g = geburtstagAusEingabe(werte.geburtstag, heute);
    if (g === null) melde('geburtstag', 'Geburtstag bitte als TT.MM.JJJJ oder TT.MM. eingeben.');
    else werte.geburtstag = g;
    if (werte.email && !/^[^\s@]+@[^\s@]+$/.test(werte.email)) melde('email', 'Diese E-Mail-Adresse ist nicht vollständig.');
    var NAMEN = { spitzname: 'Der Name', email: 'Die E-Mail', adresse: 'Die Adresse', firma: 'Die Firma', notiz: 'Die Notiz' };
    Object.keys(NAMEN).forEach(function (k) {
      // Wie char_length in Postgres: ein Emoji ist ein Zeichen.
      if (Array.from(werte[k]).length > LAENGEN[k]) melde(k, NAMEN[k] + ' darf höchstens ' + LAENGEN[k] + ' Zeichen haben.');
    });
    return { fehler: fehler, werte: werte };
  }

  return {
    NUR_DU: NUR_DU, KEIN_KONTAKT: KEIN_KONTAKT, ENTFERNEN_FRAGE: ENTFERNEN_FRAGE, LAENGEN: LAENGEN,
    geburtstagAusEingabe: geburtstagAusEingabe, geburtstagAnzeige: geburtstagAnzeige, pruefen: pruefen,
  };
});
