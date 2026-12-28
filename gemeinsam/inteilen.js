/**
 * Eine Abfrage mit `.in(…)` für beliebig viele Kennungen, in Teilen zu hundert.
 *
 * Ab etwa 250 Kennungen wird die Adresse zu lang, und der Server lehnt sie ab. Ein Chat lädt
 * 500 Nachrichten: Reaktionen und Kuverts fehlten dann ganz, und jeder Abruf wiederholte sich
 * erst rund 7 s lang (27.12.2026).
 *
 * Ein gescheiterter Teil wird einmal wiederholt. Gewollt eins: Danach entscheidet, wer fragt.
 * Scheitert er wieder, steht der Fehler in `error`, und in `data` nur, was die anderen geliefert
 * haben. Wer `error` nicht auswertet, hält eine Lücke für „nichts da“; deshalb steht sie
 * zusätzlich im Protokoll.
 *
 * `ordnung`: Kann eine Kennung mehrere Zeilen haben (Reaktionen, Mitglieder, Stimmen), hier die
 * Spalten des Primärschlüssels nennen. Der Server liefert je Antwort höchstens 1000 Zeilen und
 * verschweigt den Rest; so wird jeder Teil seitenweise bis zum Ende gelesen.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.InTeilen = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var GROESSE = 100;
  var SEITE = 1000;
  function nochmal(frage) {
    return Promise.resolve(frage()).then(function (a) { return a && a.error ? frage() : a; });
  }
  function blaettern(teil, abfrage, ordnung, ab, bisher) {
    return nochmal(function () {
      return ordnung.reduce(function (q, spalte) { return q.order(spalte); }, abfrage(teil)).range(ab, ab + SEITE - 1);
    }).then(function (a) {
      if (a && a.error) return { data: bisher, error: a.error };
      var neu = (a && a.data) || [];
      var alle = bisher.concat(neu);
      return neu.length < SEITE ? { data: alle, error: null } : blaettern(teil, abfrage, ordnung, ab + SEITE, alle);
    });
  }
  function inTeilen(ids, abfrage, ordnung) {
    var teile = [];
    for (var i = 0; i < ids.length; i += GROESSE) teile.push(ids.slice(i, i + GROESSE));
    return Promise.all(teile.map(function (t) {
      return ordnung ? blaettern(t, abfrage, ordnung, 0, []) : nochmal(function () { return abfrage(t); });
    })).then(function (antworten) {
      var data = [], error = null;
      antworten.forEach(function (a) {
        if (a && a.error) error = error || a.error;
        data = data.concat((a && a.data) || []);
      });
      if (error) console.warn('Abfrage in Teilen unvollständig:', error.message || error);
      return { data: data, error: error };
    });
  }
  return { inTeilen: inTeilen, GROESSE: GROESSE, SEITE: SEITE };
});
