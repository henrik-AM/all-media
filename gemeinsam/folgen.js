/**
 * Folgen und Folgeanfragen — eine Regel für App und Website.
 *
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6). Henrik (Q54/Q74): „Achte
 * zudem darauf, dass die Einstellung auch in der App wirklich was bewirkt,
 * also, dass das Profil wirklich privat oder nicht privat umgestellt wird.“
 *
 * Seit Schema 150 trägt `follows` die Spalte `angenommen`. Folgt jemand einem
 * privaten Profil, setzt der Auslöser folgen_vorgaben die Zeile auf
 * `angenommen = false` — das ist eine Folgeanfrage, die der Inhaber mit
 * folgeanfrage_annehmen() annimmt oder durch Löschen der Zeile ablehnt.
 * Was angenommen ist, entscheidet allein die Datenbank; hier steht nur, was
 * die Oberfläche daraus macht.
 *
 * Zustände je Person (aus meiner Sicht als Folgende/r):
 *
 *   folgen     keine Zeile
 *   angefragt  Zeile da, noch nicht angenommen (Antippen zieht zurück)
 *   gefolgt    Zeile da und angenommen
 *
 * UMD-Hülle wie freundschaft.js; eingetragen in UMD_BAUSTEINE
 * (app/test/_modulquelle.js) und web/public/index.html (`window.Folgen`).
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.Folgen = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Info-i an „Privates Profil“ (Videos und Communitys, App und Website). */
  var ERKLAERUNG_PRIVAT =
    'Privat: Nur Personen, deren Folgeanfrage du annimmst, sehen deine Beiträge, Reposts und ' +
    'Storys in Videos und Communitys. Dein Name und Profilbild bleiben auffindbar. Wechselst du auf ' +
    'öffentlich, werden offene Anfragen angenommen.';

  /** Statt Raster/Reposts/Highlights auf einem fremden privaten Profil. */
  var HINWEIS_PRIVAT = 'Dieses Konto ist privat. Folge dem Konto, um Beiträge und Storys zu sehen.';

  var LEER_ANFRAGEN = 'Keine offenen Folgeanfragen.';
  var GESENDET = 'Folgeanfrage gesendet';

  /** Aus einer Zeile { angenommen } (oder null) der Zustand. */
  function ausZeile(zeile) {
    if (!zeile) return 'folgen';
    return zeile.angenommen === false ? 'angefragt' : 'gefolgt';
  }

  /**
   * Aus den eigenen Zeilen { followee_id, angenommen } zwei Listen:
   * wem ich folge (angenommen) und wen ich angefragt habe (offen).
   * Fehlt `angenommen` (altes Schema), gilt die Zeile als angenommen.
   */
  function teilen(zeilen) {
    var gefolgt = [];
    var angefragt = [];
    (zeilen || []).forEach(function (z) {
      if (!z || !z.followee_id) return;
      if (z.angenommen === false) angefragt.push(z.followee_id);
      else gefolgt.push(z.followee_id);
    });
    return { gefolgt: gefolgt, angefragt: angefragt };
  }

  function knopfText(z) {
    if (z === 'gefolgt') return 'Gefolgt';
    if (z === 'angefragt') return 'Angefragt';
    return 'Folgen';
  }

  /** Umrandet statt gefüllt: es steht schon etwas. */
  function leise(z) {
    return z === 'gefolgt' || z === 'angefragt';
  }

  /** Die Meldung nach dem Antippen — aus dem Zustand, den die Datenbank zurückgab. */
  function meldung(vorher, nachher, name) {
    var n = name || 'der Person';
    if (nachher === 'angefragt') return GESENDET;
    if (nachher === 'gefolgt') return 'Du folgst ' + n;
    if (vorher === 'angefragt') return 'Folgeanfrage zurückgezogen';
    return n + ' nicht mehr gefolgt';
  }

  /**
   * Darf ich die Inhalte eines Profils sehen? Nur Anzeige — die Datenbank
   * liefert sie ohnehin nicht (privat_nur_follower, Schema 150).
   */
  function inhaltSichtbar(privat, eigen, zustand) {
    return Boolean(eigen) || !privat || zustand === 'gefolgt';
  }

  /** Mitteilungstexte (Schema 150). Gleicher Satz in App und Website. */
  function mitteilungText(art, name) {
    var n = name || 'Jemand';
    if (art === 'folge_anfrage') return n + ' möchte dir folgen.';
    if (art === 'folge_ok') return n + ' hat deine Folgeanfrage angenommen.';
    return '';
  }

  /** Fehlt Spalte oder Funktion aus Schema 150? */
  function fehltSchema(fehler) {
    if (!fehler) return false;
    var code = String(fehler.code || '');
    var text = String(fehler.message || '');
    if (code === '42703' || code === 'PGRST202' || code === '42883' || code === 'PGRST204') {
      return /angenommen|folgeanfrage_annehmen/.test(text) || !text;
    }
    return false;
  }

  return {
    ERKLAERUNG_PRIVAT: ERKLAERUNG_PRIVAT,
    HINWEIS_PRIVAT: HINWEIS_PRIVAT,
    LEER_ANFRAGEN: LEER_ANFRAGEN,
    GESENDET: GESENDET,
    ausZeile: ausZeile,
    teilen: teilen,
    knopfText: knopfText,
    leise: leise,
    meldung: meldung,
    inhaltSichtbar: inhaltSichtbar,
    mitteilungText: mitteilungText,
    fehltSchema: fehltSchema,
  };
});
