(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Darstellung = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHRIFT_KEY = 'schriftgroesse';
  // Die bisherigen Werte Klein, Mittel und Groß bleiben gültig.
  const STUFEN = Object.freeze(['Sehr klein', 'Klein', 'Mittel', 'Groß', 'Sehr groß']);
  const FAKTOREN = [0.85, 0.925, 1, 1.125, 1.25];

  function stufe(wert) {
    const index = STUFEN.indexOf(wert);
    return index < 0 ? 2 : index;
  }

  function faktor(wert) {
    return FAKTOREN[stufe(wert)];
  }

  return { SCHRIFT_KEY, STUFEN, stufe, faktor };
});
