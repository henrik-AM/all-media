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

  function anzeigen(einstellungen, id, kanal) {
    var werte = einstellungen || {};
    var global = FRISTEN.includes(werte[GLOBAL]) ? werte[GLOBAL] : 'Aus';
    if (!id) return global;
    var lokal = werte[eintrag(id, kanal)];
    return FRISTEN.includes(lokal) ? lokal : VORGABE + ' · ' + global;
  }

  return { TITEL: TITEL, GLOBAL: GLOBAL, FRISTEN: FRISTEN, VORGABE: VORGABE, INFO: INFO, eintrag: eintrag, anzeigen: anzeigen };
});
