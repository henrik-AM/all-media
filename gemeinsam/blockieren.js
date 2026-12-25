/**
 * Blockieren je Bereich — eine Regel für App und Website
 * (Einstellungsfeedback 11.26, Kasten 6.4 (E16-6), Schema 149).
 *
 * Henrik (Q27/Q32/Q39): „Falls ein Kontakt aus Messenger blockiert werden
 * soll und dieser auch unter Videos/Communitys geaddet ist, soll die Option
 * zusätzlich auftauchen, ihn auch dort zu sperren."
 *
 * Seit Schema 149 trägt jede Zeile in `blocks` ihren Bereich (messenger,
 * videos, communitys). Durchgesetzt wird die Sperre in der Datenbank; hier
 * steht nur, was das Blatt „<Name> blockieren" zeigt: welche Bereiche, mit
 * welcher Begründung, welcher Satz zur Wirkung und welche Meldung danach.
 *
 * UMD-Hülle wie freundschaft.js; eingetragen in UMD_BAUSTEINE
 * (app/test/_modulquelle.js) und web/public/index.html (`window.Blockieren`).
 */

(function (global, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    global.Blockieren = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Reihenfolge im Blatt und in den Bereichs-Chips. */
  var BEREICHE = ['messenger', 'videos', 'communitys'];

  var NAME = {
    messenger: 'Messenger',
    videos: 'Videos',
    communitys: 'Communitys',
  };

  /*
   * Was die Sperre im jeweiligen Bereich bewirkt — so, wie Schema 149 sie
   * durchsetzt (darf_schreiben nach Chat-Bereich; feed_rang, Reaktionen,
   * Kommentare, Markieren unter Videos; Freundschaft, Beitritt, Einladung,
   * Push-to-Talk unter Communitys).
   */
  var WIRKUNG = {
    messenger: 'Ihr könnt euch im Messenger nicht mehr schreiben oder anrufen. Die Person verschwindet aus deinen Kontakten, samt allem, was du dort eingetragen hast.',
    videos: 'Ihr seht eure Beiträge nicht mehr im Feed und könnt nicht mehr reagieren, kommentieren oder euch markieren. Du folgst der Person nicht mehr.',
    communitys: 'Keine Nachrichten in Community-Chats, kein Push-to-Talk, keine Einladung zwischen euch. Eine Freundschaft und offene Beitrittsanfragen zwischen euch enden.',
  };

  /*
   * Was jede Blockierung zusätzlich tut, egal in welchem Bereich: die
   * Auslöser auf `blocks` (Schema 97, 98, 131) und blockiert_zwischen für
   * Medien und Vorschläge kennen den Bereich nicht. Steht im Blatt, damit
   * niemand glaubt, die anderen Bereiche blieben ganz unberührt.
   */
  var IMMER =
    // E16-6 (Gegenprüfung R1-10, Schema 153): Freundschaft und Beitrittsanfragen enden nur bei einer Communitys-Sperre.
    'Jede Blockierung beendet außerdem „Enge Freunde" zwischen euch und sperrt Instants, Vorschläge und geteilte Medien.';

  function istBereich(b) {
    return BEREICHE.indexOf(b) >= 0;
  }

  /** Nur gültige Bereiche, jeder einmal, in fester Reihenfolge. */
  function bereinigen(liste) {
    var roh = Array.isArray(liste) ? liste : [];
    return BEREICHE.filter(function (b) {
      return roh.indexOf(b) >= 0;
    });
  }

  /** Aus Zeilen {blocked_user_id, bereich} wird {id: [bereiche]}. */
  function ausZeilen(zeilen) {
    var raus = {};
    (zeilen || []).forEach(function (z) {
      if (!z || !z.blocked_user_id) return;
      var b = z.bereich || 'messenger';
      if (!istBereich(b)) return;
      var liste = raus[z.blocked_user_id] || (raus[z.blocked_user_id] = []);
      if (liste.indexOf(b) < 0) liste.push(b);
    });
    Object.keys(raus).forEach(function (id) {
      raus[id] = bereinigen(raus[id]);
    });
    return raus;
  }

  /**
   * Die Begründung je Bereich aus den Fakten der Datenbank:
   *   { kontakt, ichFolge, folgtMir, befreundet, gemeinsameCommunity }
   * Kein Grund → null (der Bereich erscheint dann nur, wenn er Einstieg ist
   * oder dort schon blockiert ist).
   */
  function gruende(f) {
    f = f || {};
    var videos = null;
    if (f.ichFolge && f.folgtMir) videos = 'ihr folgt euch';
    else if (f.folgtMir) videos = 'folgt dir';
    else if (f.ichFolge) videos = 'du folgst';
    var communitys = null;
    if (f.befreundet) communitys = 'befreundet in Communitys';
    else if (f.gemeinsameCommunity) communitys = 'gemeinsame Community';
    return {
      messenger: f.kontakt ? 'Messenger-Kontakt' : null,
      videos: videos,
      communitys: communitys,
    };
  }

  /**
   * Welche Zeilen das Blatt zeigt: der Einstieg immer, die anderen, wenn
   * dort eine Beziehung besteht oder schon blockiert ist.
   */
  function sichtbareBereiche(einstieg, begruendung, aktuell) {
    var schon = bereinigen(aktuell);
    var g = begruendung || {};
    return BEREICHE.filter(function (b) {
      return b === einstieg || !!g[b] || schon.indexOf(b) >= 0;
    });
  }

  /** Vorauswahl: bestehende Sperren; ohne Sperre der Einstiegsbereich. */
  function vorauswahl(einstieg, aktuell) {
    var schon = bereinigen(aktuell);
    if (schon.length) return schon;
    return istBereich(einstieg) ? [einstieg] : [];
  }

  /** Unterzeile einer Bereichszeile: Begründung und/oder „blockiert". */
  function zeilenHinweis(bereich, begruendung, aktuell) {
    var teile = [];
    var g = (begruendung || {})[bereich];
    if (g) teile.push(g);
    if (bereinigen(aktuell).indexOf(bereich) >= 0) teile.push('blockiert');
    return teile.join(' · ');
  }

  /** Beschriftung des Hauptknopfs. */
  function knopfText(aktuell) {
    return bereinigen(aktuell).length ? 'Speichern' : 'Blockieren';
  }

  /** „Messenger, Videos" — für Chips und Meldungen. */
  function namen(liste) {
    return bereinigen(liste)
      .map(function (b) {
        return NAME[b];
      })
      .join(', ');
  }

  /** Meldung nach dem Speichern. */
  function meldung(name, vorher, nachher) {
    var n = name || 'Person';
    var v = bereinigen(vorher);
    var a = bereinigen(nachher);
    if (!a.length) return v.length ? n + ' ist nicht mehr blockiert' : 'Nichts geändert';
    if (v.join() === a.join()) return 'Nichts geändert';
    return n + ' blockiert: ' + namen(a);
  }

  /** Titel des Blatts. */
  function titel(name) {
    return (name || 'Person') + ' blockieren';
  }

  /** Leertext der Liste je Bereich (null = alle Bereiche). */
  function leertext(bereich) {
    if (bereich === 'messenger') return 'Du hast im Messenger niemanden blockiert.';
    if (bereich === 'videos') return 'Du hast unter Videos niemanden blockiert.';
    if (bereich === 'communitys') return 'Du hast unter Communitys niemanden blockiert.';
    return 'Du hast niemanden blockiert.';
  }

  return {
    BEREICHE: BEREICHE,
    NAME: NAME,
    WIRKUNG: WIRKUNG,
    IMMER: IMMER,
    istBereich: istBereich,
    bereinigen: bereinigen,
    ausZeilen: ausZeilen,
    gruende: gruende,
    sichtbareBereiche: sichtbareBereiche,
    vorauswahl: vorauswahl,
    zeilenHinweis: zeilenHinweis,
    knopfText: knopfText,
    namen: namen,
    meldung: meldung,
    titel: titel,
    leertext: leertext,
  };
});
