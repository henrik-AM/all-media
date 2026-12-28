/**
 * Chat-Einstellungen, die wirken (Messenger-Feedback Dezember 2026, Kasten 4).
 * Regeln ohne Bildschirm, für App, Website und Prüfläufe.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.ChatEinstellungen = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /** Schlüssel wie in stumm_setzen() (Schema 187). */
  var STUMM_WAHL = [
    { dauer: '8h', label: '8 Stunden' },
    { dauer: '1w', label: '1 Woche' },
    { dauer: 'immer', label: 'Immer' },
    { dauer: 'aus', label: 'Aus' },
  ];

  var DATENSCHUTZ_INFO =
    'Eingeschaltet kann niemand in diesem Chat den Chat exportieren, Medien daraus weiterleiten oder sie automatisch in Fotos speichern. ' +
    'Das gilt für alle im Chat; jede Änderung steht als Hinweis im Verlauf. ' +
    'Nicht verhindern lassen sich Bildschirmfotos und das Öffnen einer Datei von Hand.';
  var DATENSCHUTZ_EXPORT = 'Der erweiterte Chat-Datenschutz ist an: Dieser Chat lässt sich nicht exportieren.';
  var DATENSCHUTZ_WEITERLEITEN = 'Der erweiterte Chat-Datenschutz ist an: Medien aus diesem Chat lassen sich nicht weiterleiten.';
  var GESPERRT_VORSCHAU = 'Gesperrter Chat';

  /** Der Minutenjob setzt is_muted zurück; bis dahin entscheidet das Ende selbst. */
  function stummAktiv(an, bis, jetzt) {
    if (!an) return false;
    var ende = Date.parse(bis || '');
    return !Number.isFinite(ende) || ende > (jetzt === undefined ? Date.now() : jetzt);
  }

  /** „Aus“ heißt: nicht stummgeschaltet — so steht es auch in der Auswahl. */
  function stummText(an, bis, jetzt) {
    var nun = jetzt === undefined ? Date.now() : jetzt;
    if (!stummAktiv(an, bis, nun)) return 'Aus';
    var ende = Date.parse(bis || '');
    if (!Number.isFinite(ende)) return 'Immer';
    var d = new Date(ende);
    var uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return ende - nun < 20 * 3600000 ? 'Bis ' + uhr : 'Bis ' + d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }) + ', ' + uhr;
  }

  /** Favoriten zuerst, sonst bleibt die Reihenfolge (jüngste Nachricht oben). */
  function favoritenZuerst(chats) {
    var liste = chats || [];
    return liste.filter(function (c) { return c.favorit; }).concat(liste.filter(function (c) { return !c.favorit; }));
  }

  /** Was unter dem Namen steht. Ein gesperrter Chat verrät nichts. */
  function vorschau(chat, zeigen) {
    if (chat.gesperrt) return GESPERRT_VORSCHAU;
    return zeigen ? chat.preview || '' : chat.preview ? 'Neue Nachricht' : '';
  }

  /** Suche in der Chatliste: in einem gesperrten Chat zählt nur der Name. */
  function sucheTrifft(chat, q) {
    var form = String(q || '').trim().toLowerCase();
    return String(chat.name || '').toLowerCase().includes(form) ||
      (!chat.gesperrt && String(chat.preview || '').toLowerCase().includes(form));
  }

  function istDatenschutzHinweis(n) {
    return Boolean(n) && (n.hinweis === 'datenschutz_an' || n.hinweis === 'datenschutz_aus');
  }

  function datenschutzSatz(n, eigene, name) {
    return (eigene ? 'Du hast' : (name || 'Jemand') + ' hat') + ' den erweiterten Chat-Datenschutz ' +
      (n.hinweis === 'datenschutz_an' ? 'eingeschaltet' : 'ausgeschaltet');
  }

  /**
   * Welche Fotos noch in die Galerie gehören: empfangen, nach dem Einschalten,
   * noch nicht gesichert, älteste zuerst. Selbstlöschende bleiben draußen,
   * sonst überlebten sie ihre Frist in der Galerie.
   */
  function fotosZuSichern(nachrichten, stand, ich) {
    var seit = Date.parse(stand.seit);
    var fertig = new Set(stand.fertig || []);
    return (nachrichten || []).filter(function (m) {
      return m.senderId !== ich && m.media === 'image' && m.mediaUrl && !m.zurueckgenommen && !m.selbstloeschungAm &&
        !fertig.has(m.id) && Date.parse(m.zeitpunkt || '') > seit;
    }).sort(function (a, b) { return Date.parse(a.zeitpunkt) - Date.parse(b.zeitpunkt); });
  }

  /** Nach dem Sichern: Kennung merken. Kurz wird die Liste erst durch fotosGeprueft. */
  function fotoGesichert(stand, id) {
    return Object.assign({}, stand, { fertig: (stand.fertig || []).concat(id) });
  }

  var FOTOS_PUFFER_MS = 10 * 60 * 1000;
  function juengste(nachrichten) {
    return (nachrichten || []).reduce(function (n, m) { return Math.max(n, Date.parse(m.zeitpunkt || '') || 0); }, 0);
  }
  function frueher(a, b) { return !a ? b : !b ? a : Date.parse(b) < Date.parse(a) ? b : a; }

  /**
   * Der Verlauf ist länger, als ein Durchgang liest: merken, vor welcher Nachricht es
   * weitergeht (`vor`), wie weit oben der erste Abschnitt begann und das älteste Foto,
   * das bisher fehlt. So kommt der nächste Durchgang weiter, statt von vorn anzufangen.
   */
  function fotosAbschnitt(nachrichten, stand, ich, vor) {
    var alt = stand.lauf;
    var offen = fotosZuSichern(nachrichten, stand, ich)[0];
    return Object.assign({}, stand, { lauf: {
      vor: vor,
      oben: alt ? alt.oben : new Date(juengste(nachrichten)).toISOString(),
      offenAb: frueher(alt && alt.offenAb, offen && offen.zeitpunkt) || null,
    } });
  }

  /**
   * Nach einem vollständigen Durchgang: Alles vor dem neuen Beginn ist erledigt und
   * wird nicht mehr geladen. Er bleibt vor dem ältesten Foto, das noch fehlt, und
   * zehn Minuten vor der jüngsten Nachricht, falls eine verspätet dazwischenrutscht.
   */
  function fotosGeprueft(nachrichten, stand, ich) {
    if (stand.lauf) {
      // Letzter von mehreren Abschnitten. `fertig` bleibt ganz: Was davon neuer ist als der Beginn, weiß erst der nächste Durchgang.
      var rest = fotosZuSichern(nachrichten, stand, ich)[0];
      var fehlt = frueher(stand.lauf.offenAb, rest && rest.zeitpunkt);
      var bis = Math.min(Date.parse(stand.lauf.oben) - FOTOS_PUFFER_MS, fehlt ? Date.parse(fehlt) - 1 : Infinity);
      return { seit: bis > Date.parse(stand.seit) ? new Date(bis).toISOString() : stand.seit, fertig: stand.fertig || [] };
    }
    var zeiten = (nachrichten || []).map(function (m) { return Date.parse(m.zeitpunkt || ''); }).filter(isFinite);
    if (!zeiten.length) return stand;
    var ende = Math.max.apply(null, [0].concat(zeiten.slice(-1000))) - FOTOS_PUFFER_MS;
    var offen = fotosZuSichern(nachrichten, stand, ich)[0];
    if (offen) ende = Math.min(ende, Date.parse(offen.zeitpunkt) - 1);
    if (!(ende > Date.parse(stand.seit))) return stand;
    var danach = {};
    nachrichten.forEach(function (m) { if (!(Date.parse(m.zeitpunkt || '') <= ende)) danach[m.id] = true; });
    return { seit: new Date(ende).toISOString(), fertig: (stand.fertig || []).filter(function (id) { return danach[id]; }) };
  }

  /** Letzter Augenblick des Vorjahres: Alles bis dahin zählt zu „Vorjahre“. */
  function vorjahresende(jetzt) {
    return new Date(new Date(jetzt === undefined ? Date.now() : jetzt).getFullYear(), 0, 1).getTime() - 1;
  }

  return {
    STUMM_WAHL: STUMM_WAHL,
    DATENSCHUTZ_INFO: DATENSCHUTZ_INFO,
    DATENSCHUTZ_EXPORT: DATENSCHUTZ_EXPORT,
    DATENSCHUTZ_WEITERLEITEN: DATENSCHUTZ_WEITERLEITEN,
    GESPERRT_VORSCHAU: GESPERRT_VORSCHAU,
    stummAktiv: stummAktiv,
    stummText: stummText,
    favoritenZuerst: favoritenZuerst,
    vorschau: vorschau,
    sucheTrifft: sucheTrifft,
    istDatenschutzHinweis: istDatenschutzHinweis,
    datenschutzSatz: datenschutzSatz,
    fotosZuSichern: fotosZuSichern,
    fotoGesichert: fotoGesichert,
    fotosGeprueft: fotosGeprueft,
    fotosAbschnitt: fotosAbschnitt,
    vorjahresende: vorjahresende,
  };
});
