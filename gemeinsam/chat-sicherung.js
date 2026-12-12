(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./tweetnacl'), require('./krypto'));
  else global.ChatSicherung = factory(global.nacl, global.Krypto);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (nacl, krypto) {
  'use strict';
  var FORMAT = 'all-media-chat-sicherung';
  var MAX_DATEI = 2 * 1024 * 1024;
  var UMFANG = 'Die Datei enthält bis zu 500 lesbare Textnachrichten aus einem Messenger-Chat. Anhänge, selbstlöschende und zurückgenommene Nachrichten bleiben draußen.';
  var WIEDERHERSTELLUNG = 'Datei und Wiederherstellungsschlüssel getrennt aufbewahren. Beim Wiederherstellen öffnest du den Verlauf in deinem Konto als gesicherte Kopie.';

  function bytes(text) {
    var kodiert = encodeURIComponent(text);
    var einzeln = kodiert.match(/%[\dA-F]{2}|./g) || [];
    return Uint8Array.from(einzeln, function (zeichen) {
      return zeichen[0] === '%' ? parseInt(zeichen.slice(1), 16) : zeichen.charCodeAt(0);
    });
  }

  function text(daten) {
    return decodeURIComponent(Array.from(daten, function (wert) {
      return '%' + wert.toString(16).padStart(2, '0');
    }).join(''));
  }

  function erstellen(konto, chat, nachrichten) {
    if (!konto || !nachrichten.length) throw new Error('In diesem Chat gibt es keine sicherbaren Textnachrichten.');
    var inhalt = JSON.stringify({ konto: konto, chat: chat, zeitpunkt: new Date().toISOString(), nachrichten: nachrichten });
    if (inhalt.length > MAX_DATEI / 2) throw new Error('Der Verlauf ist zu groß für eine Sicherungsdatei.');
    var schluessel = nacl.randomBytes(nacl.secretbox.keyLength);
    var nonce = nacl.randomBytes(nacl.secretbox.nonceLength);
    var chiffre = nacl.secretbox(bytes(inhalt), nonce, schluessel);
    var datei = JSON.stringify({ format: FORMAT, version: 1, nonce: krypto.zuBase64(nonce), chiffre: krypto.zuBase64(chiffre) });
    if (datei.length > MAX_DATEI) throw new Error('Der Verlauf ist zu groß für eine Sicherungsdatei.');
    return { datei: datei, schluessel: krypto.zuBase64(schluessel) };
  }

  function oeffnen(konto, datei, code) {
    if (!konto) throw new Error('Melde dich zum Wiederherstellen an.');
    if (typeof datei !== 'string' || datei.length > MAX_DATEI) throw new Error('Die Sicherungsdatei ist zu groß.');
    var paket;
    var inhalt;
    try {
      paket = JSON.parse(datei);
      if (paket.format !== FORMAT || paket.version !== 1) throw new Error();
      var schluessel = krypto.ausBase64(code.trim());
      var nonce = krypto.ausBase64(paket.nonce);
      var klar = nacl.secretbox.open(krypto.ausBase64(paket.chiffre), nonce, schluessel);
      if (!klar) throw new Error();
      inhalt = JSON.parse(text(klar));
      if (typeof inhalt.chat !== 'string' || typeof inhalt.zeitpunkt !== 'string' ||
          !Array.isArray(inhalt.nachrichten) || !inhalt.nachrichten.length || inhalt.nachrichten.length > 500 ||
          inhalt.nachrichten.some(function (n) {
            return typeof n.text !== 'string' || typeof n.absender !== 'string' || typeof n.zeit !== 'string';
          })) throw new Error();
    } catch (_) {
      throw new Error('Datei oder Wiederherstellungsschlüssel sind ungültig.');
    }
    if (inhalt.konto !== konto) throw new Error('Diese Sicherung gehört zu einem anderen Konto.');
    return inhalt;
  }

  return { MAX_DATEI: MAX_DATEI, UMFANG: UMFANG, WIEDERHERSTELLUNG: WIEDERHERSTELLUNG, erstellen: erstellen, oeffnen: oeffnen };
});
