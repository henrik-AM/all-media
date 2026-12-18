/**
 * All Media — KI-Kennzeichnung (Kasten G15-5, Schema 171).
 *
 * Nur Texte und die Übersetzung der Formularauswahl. Was als KI-Konto gilt,
 * entscheidet die Datenbank (ki_konten(), Schema 171): mindestens SCHWELLE
 * veröffentlichte, nicht ausgeblendete KI-Beiträge in den letzten TAGE Tagen
 * (Henrik, 17.12.2026). SCHWELLE und TAGE stehen hier nur für die Erklärung.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.KiKennzeichnung = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHWELLE = 3;
  var TAGE = 30;

  var FRAGE = 'Mit KI erstellt oder verändert?';
  var NEIN = 'Nein';
  var JA = 'Ja, als KI-generiert kennzeichnen';
  var AUSWAHL = [NEIN, JA];

  /** Formularwert → boolean. Unbekannt heißt nein (Vorgabe der Auswahl). */
  function ausAuswahl(wert) {
    return wert === JA;
  }

  var LABEL = 'KI-generiert';
  var KONTO_LABEL = 'KI-Konto';

  var BEITRAG_ERKLAERUNG =
    'Dieser Beitrag ist als KI-generiert gekennzeichnet: Bild, Video oder Ton wurden ganz oder teilweise mit künstlicher Intelligenz erstellt oder verändert.';

  function kontoErklaerung() {
    return 'Dieses Konto hat in den letzten ' + TAGE + ' Tagen mindestens ' + SCHWELLE +
      ' als KI-generiert gekennzeichnete Beiträge veröffentlicht. Das Label fällt weg, sobald es weniger sind.';
  }

  /** Text für die Beitragsoptionen (nur eigene Beiträge). */
  function optionText(kiGeneriert) {
    return kiGeneriert ? 'KI-Kennzeichnung entfernen' : 'Als KI-generiert kennzeichnen';
  }

  /** Moderation (fremder Beitrag): Label setzen oder entfernen. */
  function moderationText(kiGeneriert) {
    return kiGeneriert ? 'Moderation: KI-Label entfernen' : 'Moderation: als KI-generiert kennzeichnen';
  }

  var MODERATION_BESTAETIGEN = 'Moderation: KI-Label bestätigen';

  var VON_MODERATION =
    'Die Moderation hat diesen Beitrag als KI-generiert gekennzeichnet. Wenn das falsch ist, wende dich über den „Hilfebereich“ in den Einstellungen an uns.';

  return {
    SCHWELLE: SCHWELLE,
    TAGE: TAGE,
    FRAGE: FRAGE,
    NEIN: NEIN,
    JA: JA,
    AUSWAHL: AUSWAHL,
    ausAuswahl: ausAuswahl,
    LABEL: LABEL,
    KONTO_LABEL: KONTO_LABEL,
    BEITRAG_ERKLAERUNG: BEITRAG_ERKLAERUNG,
    kontoErklaerung: kontoErklaerung,
    optionText: optionText,
    moderationText: moderationText,
    MODERATION_BESTAETIGEN: MODERATION_BESTAETIGEN,
    VON_MODERATION: VON_MODERATION,
  };
});
