(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.ChatHintergrund = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHLUESSEL = 'chatHintergrund';
  var MOTIVE = ['System', 'Hell', 'Dunkel', 'Farbverlauf', 'Foto'];
  var MAX_FOTO = 180000;

  function normalisieren(wert) {
    var eintrag = wert;
    if (typeof wert === 'string') {
      try { eintrag = JSON.parse(wert); }
      catch (_) { eintrag = { motiv: wert }; }
    }
    eintrag = eintrag || {};
    var foto = typeof eintrag.foto === 'string' && eintrag.foto.length <= MAX_FOTO &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(eintrag.foto)
      ? eintrag.foto : '';
    var motiv = MOTIVE.includes(eintrag.motiv) ? eintrag.motiv : 'System';
    if (motiv === 'Foto' && !foto) motiv = 'System';
    return {
      motiv: motiv,
      foto: motiv === 'Foto' ? foto : '',
      zuschnitt: eintrag.zuschnitt === 'contain' ? 'contain' : 'cover',
      abdunkeln: [0, 0.25, 0.5].includes(eintrag.abdunkeln) ? eintrag.abdunkeln : 0.25,
    };
  }

  return { SCHLUESSEL: SCHLUESSEL, MOTIVE: MOTIVE, MAX_FOTO: MAX_FOTO, normalisieren: normalisieren };
});
