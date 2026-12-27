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
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.InTeilen = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var GROESSE = 100;
  function inTeilen(ids, abfrage) {
    var teile = [];
    for (var i = 0; i < ids.length; i += GROESSE) teile.push(ids.slice(i, i + GROESSE));
    return Promise.all(teile.map(function (t) {
      return Promise.resolve(abfrage(t)).then(function (a) { return a && a.error ? abfrage(t) : a; });
    })).then(function (antworten) {
      var data = [], error = null;
      antworten.forEach(function (a) {
        if (a && a.error) error = error || a.error;
        else data = data.concat((a && a.data) || []);
      });
      if (error) console.warn('Abfrage in Teilen unvollständig:', error.message || error);
      return { data: data, error: error };
    });
  }
  return { inTeilen: inTeilen, GROESSE: GROESSE };
});
