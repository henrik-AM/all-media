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

  const DARSTELLUNGS_KEYS = ['theme', SCHRIFT_KEY];

  function schreibwache() {
    let version = 0;
    const offen = new Map();
    return {
      stand: () => version,
      schreibt: (key) => offen.has(key),
      beginnen(key) {
        if (!DARSTELLUNGS_KEYS.includes(key)) return () => {};
        const nr = ++version;
        offen.set(key, nr);
        return () => {
          if (offen.get(key) === nr) offen.delete(key);
          version++;
        };
      },
      darfLesen: (vorher) => vorher === version && offen.size === 0,
    };
  }

  function darstellungBeibehalten(neu, aktuell) {
    const werte = { ...neu };
    for (const key of DARSTELLUNGS_KEYS) {
      if (aktuell?.[key] === undefined) delete werte[key];
      else werte[key] = aktuell[key];
    }
    return werte;
  }

  return { SCHRIFT_KEY, STUFEN, stufe, faktor, schreibwache, darstellungBeibehalten };
});
