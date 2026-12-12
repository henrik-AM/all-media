(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.Nachrichtenfrist = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var GLOBAL = 'nachrichtenFrist';
  var TITEL = 'Selbstlöschende Nachrichten';
  var FRISTEN = ['Aus', 'Nach 24 Stunden', 'Nach 7 Tagen', 'Nach 90 Tagen'];
  var VORGABE = 'Kontovorgabe';
  var INFO = 'Die Frist gilt ab Versand für deine neuen Nachrichten und blendet sie nach Ablauf für alle aus. Bereits gesendete Nachrichten behalten ihre bisherige Frist.';

  function eintrag(id, kanal) {
    return id ? (kanal ? 'kanalFrist:' : GLOBAL + ':') + id : GLOBAL;
  }

  function anzeigen(einstellungen, id, kanal, kontovorgabeErlaubt) {
    var werte = einstellungen || {};
    var global = FRISTEN.includes(werte[GLOBAL]) ? werte[GLOBAL] : 'Aus';
    if (!id) return global;
    var lokal = werte[eintrag(id, kanal)];
    return FRISTEN.includes(lokal) ? lokal : kanal || kontovorgabeErlaubt === false ? 'Aus' : VORGABE + ' · ' + global;
  }

  function sichtbar(nachricht, jetzt) {
    var ablauf = Date.parse(nachricht.selbstloeschungAm || '');
    return !Number.isFinite(ablauf) || ablauf > jetzt;
  }

  function faelligeEntfernen(nachrichten, jetzt) {
    if (nachrichten.every(function (n) { return sichtbar(n, jetzt); })) return nachrichten;
    return nachrichten.filter(function (n) { return sichtbar(n, jetzt); });
  }

  function beiAblauf(nachrichten, aufruf) {
    var timer;
    function planen() {
      var jetzt = Date.now();
      var zeit = nachrichten.reduce(function (frueh, n) {
        var ablauf = Date.parse(n.selbstloeschungAm || '');
        return Number.isFinite(ablauf) ? Math.min(frueh, ablauf) : frueh;
      }, Infinity);
      if (zeit === Infinity) return;
      var warten = zeit - jetzt;
      timer = setTimeout(warten > 3600000 ? planen : aufruf, Math.max(0, Math.min(warten, 3600000)));
    }
    planen();
    return function () { clearTimeout(timer); };
  }

  return {
    TITEL: TITEL, GLOBAL: GLOBAL, FRISTEN: FRISTEN, VORGABE: VORGABE, INFO: INFO,
    eintrag: eintrag, anzeigen: anzeigen, faelligeEntfernen: faelligeEntfernen, beiAblauf: beiAblauf,
  };
});
