/**
 * Eigener Standort auf der Friend-Map (Messenger-Feedback Dezember 2026,
 * Kasten 12). Reine Rechnung für App, Website und Prüfläufe.
 *
 * Dieselben Regeln stehen in Schema 186 und gelten dort verbindlich; hier
 * verhindern sie nur, dass Unnötiges überhaupt gesendet wird. Vor allem
 * verlässt bei „Ungefähr“ der genaue Ort das Gerät nicht.
 */
(function (wurzel, bauen) {
  if (typeof module === 'object' && module.exports) module.exports = bauen();
  else wurzel.KartenStandort = bauen();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** `null`: läuft, bis man es beendet. Unter 18 lehnt die Datenbank das ab. */
  var DAUERN = [
    { minuten: 60, label: '1 Stunde' },
    { minuten: 480, label: '8 Stunden' },
    { minuten: 1440, label: '24 Stunden' },
    { minuten: null, label: 'Bis ich es beende' },
  ];
  function dauernFuer(unter18) {
    return DAUERN.filter(function (d) { return d.minuten !== null || !unter18; });
  }

  /** Raster für „Ungefähr“ in Grad: rund 5 km. */
  var RASTER = 0.05;
  /** Nach so vielen Sekunden verschwindet eine Nadel (F1: 24 Stunden). */
  var HOECHSTALTER = 24 * 3600;
  var MERKLICH_METER = 100;
  var ABSTAND_MS = 30 * 1000;
  var AUFFRISCHEN_MS = 5 * 60 * 1000;
  /** Ältere Messungen des Geräts gelten nicht als „jetzt“. */
  var MESSUNG_MAX_MS = 2 * 60 * 1000;

  /** Was gesendet wird: ungefähr aufs Raster, genau auf rund 10 m. */
  function runden(ort, genau) {
    function auf(wert) {
      return genau ? Number(Number(wert).toFixed(4)) : Number((Math.round(wert / RASTER) * RASTER).toFixed(2));
    }
    return { lat: auf(ort.lat), lng: auf(ort.lng) };
  }

  function meter(a, b) {
    var r = Math.PI / 180;
    var dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
    var h = Math.pow(Math.sin(dLat / 2), 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.pow(Math.sin(dLng / 2), 2);
    return 12742000 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  /**
   * Lohnt sich ein Schreibvorgang? `letzter` = { lat, lng, um } des letzten
   * gespeicherten Orts, `neu` schon gerundet. Nur nach merklicher Bewegung
   * oder nach fünf Minuten, nie öfter als alle 30 Sekunden.
   */
  function sollSchreiben(letzter, neu, jetzt) {
    if (!letzter) return true;
    var her = jetzt - letzter.um;
    if (her >= AUFFRISCHEN_MS) return true;
    return her >= ABSTAND_MS && meter(letzter, neu) >= MERKLICH_METER;
  }

  function vorText(sekunden) {
    var min = Math.max(0, Math.floor(Number(sekunden) / 60));
    if (min < 1) return 'gerade eben';
    if (min < 60) return 'vor ' + min + ' Min.';
    return 'vor ' + Math.floor(min / 60) + ' Std.';
  }

  /** „bis 18:30 Uhr“, „bis morgen, 09:15 Uhr“ oder „bis du es beendest“. */
  function bisText(bis, jetzt) {
    if (!bis) return 'bis du es beendest';
    var ende = new Date(bis), heute = new Date(jetzt === undefined ? Date.now() : jetzt);
    function zwei(n) { return (n < 10 ? '0' : '') + n; }
    var uhr = zwei(ende.getHours()) + ':' + zwei(ende.getMinutes()) + ' Uhr';
    return 'bis ' + (ende.toDateString() === heute.toDateString() ? '' : 'morgen, ') + uhr;
  }

  function genauText(genau) { return genau ? 'Genauer Ort' : 'Ungefährer Ort'; }

  /** Zeile für Eltern: nur die Einstellung, nie ein Ort. `stufeText` kommt aus sichtbarkeit.js. */
  function elternText(stand, stufeText, jetzt) {
    if (!stand || !stand.aktiv) return 'Aus';
    return genauText(stand.genau) + ', ' + bisText(stand.bis, jetzt) + ' · Sichtbar für: ' + stufeText;
  }

  return {
    DAUERN: DAUERN,
    RASTER: RASTER,
    HOECHSTALTER: HOECHSTALTER,
    AUFFRISCHEN_MS: AUFFRISCHEN_MS,
    MESSUNG_MAX_MS: MESSUNG_MAX_MS,
    dauernFuer: dauernFuer,
    runden: runden,
    meter: meter,
    sollSchreiben: sollSchreiben,
    vorText: vorText,
    bisText: bisText,
    genauText: genauText,
    elternText: elternText,
  };
});
