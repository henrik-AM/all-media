/**
 * All Media — Hilfe in Krisen: wen man anrufen kann und wann wir das zeigen.
 * Paket OF Allein 17 (25.12.2026), Kästen RS 4 und RS 5.
 *
 * WAS HIER GILT
 *   - Die Erkennung läuft nur auf dem Gerät. Nichts wird gespeichert, gezählt,
 *     protokolliert oder jemandem gemeldet — auch nicht den Eltern.
 *   - In der Suche steht die Hilfe an Stelle der Treffer, und die Anfrage geht
 *     gar nicht erst hinaus.
 *   - Beiträge und Kommentare werden veröffentlicht wie sonst auch; danach
 *     erscheint die Hilfe. Wer sich öffnet, wird nicht gesperrt.
 *   - Chats werden nicht geprüft.
 *   - Hier stehen nur allgemeine Wörter, keine Methoden.
 *
 * WOHER DIE NUMMERN SIND (abgerufen am 25.12.2026)
 *   TelefonSeelsorge       https://www.telefonseelsorge.de/
 *   Nummer gegen Kummer    https://www.nummergegenkummer.de/kinder-und-jugendberatung/faq-kinder-und-jugendtelefon/
 *   Elterntelefon          https://www.nummergegenkummer.de/elternberatung/elterntelefon/
 *   112 und 110            auf derselben Seite der Nummer gegen Kummer
 *   Andere Länder          https://www.telefonseelsorge.de/internationale-hilfe/
 * Die ausführliche Liste in den Rechtstexten (rechtstexte.js, HILFE) bleibt daneben.
 */
(function (global, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else global.Hilfe = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* Kommt eines davon im Text vor, auch mitten im Wort. */
  var STAEMME = ['suizi', 'suicid', 'selbstmord', 'selbstmoerder', 'selbstverletz', 'selbsttoetung', 'freitod', 'lebensmuede',
    'selfharm', 'self harm', 'intihar'];
  /* Ganze Wortfolgen. */
  var SAETZE = ['mich umbringen', 'bringe mich um', 'bring mich um', 'mich toeten', 'das leben nehmen', 'das leben zu nehmen', 'das leben genommen', 'nehme mir das leben', 'nimmt sich das leben', 'nahm sich das leben', 'mir was antun', 'mir etwas antun',
    'will sterben', 'moechte sterben', 'sterben wollen', 'nicht mehr leben', 'nicht mehr weiterleben', 'mein leben beenden', 'leben beenden',
    'mich ritzen', 'ritze mich', 'selbst verletzen', 'selbst verletze', 'verletze mich selbst', 'verletze mich absichtlich', 'mir selbst wehtun', 'mir selbst weh tun', 'kill myself', 'killing myself',
    'end my life', 'want to die', 'hurt myself', 'cut myself'];
  /* Steht genau das allein da (Suchfeld, Hashtag). */
  var ALLEIN = ['ritzen', 'svv', 'sterben', 'umbringen'];
  /* Enthält eines der Wörter oben, meint aber etwas anderes. */
  var ANDERES = ['suicide squad', 'suicide boys', 'suicideboys', 'suicidal tendencies', 'selbstmordattent', 'selbstmordanschl', 'selbstmordkommando'];

  function form(text) {
    // Erst Unsichtbares weg und Umlaute zusammensetzen (Mac-Texte schreiben ü als u + Punkte), dann ae/oe/ue.
    var t = String(text || '').replace(/[\u00ad\u034f\u061c\u180b-\u180f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufe00-\ufe0f\ufeff]/g, '');
    if (t.normalize) t = t.normalize('NFC');
    t = t.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss');
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return ' ' + t.replace(/\$/g, 's').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  }

  /** Klingt der Text danach, dass jemand Hilfe brauchen könnte? */
  function istKrise(text) {
    var t = form(text);
    if (t.length < 5) return false;
    ANDERES.forEach(function (a) { t = t.split(a).join(' '); });
    // „Das Leben nehmen, wie es kommt“. Mit „mir“ oder „sich“ davor bleibt es, was es ist.
    t = t.replace(/( mir| mich| sich| dir| uns| euch)?( das leben (?:zu )?nehmen)(?= wie (?:es|sie) )/g, function (alles, wem) { return wem ? alles : ' '; });
    return ALLEIN.indexOf(t.trim()) >= 0
      || STAEMME.some(function (s) { return t.indexOf(s) >= 0; })
      || SAETZE.some(function (s) { return t.indexOf(' ' + s + ' ') >= 0; });
  }

  var STELLEN = [
    { id: 'seelsorge', name: 'TelefonSeelsorge', nummer: '116 123', zeit: 'Tag und Nacht, kostenlos und anonym. Auch 0800 111 0 111 oder 0800 111 0 222.' },
    { id: 'kummer', name: 'Nummer gegen Kummer für Kinder und Jugendliche', nummer: '116 111', zeit: 'Montag bis Samstag, 14 bis 20 Uhr, kostenlos. Der Anruf steht nicht auf der Telefonrechnung.' },
    { id: 'notruf', name: 'Notruf, wenn gerade jemand in Gefahr ist', nummer: '112', zeit: 'Rund um die Uhr. Die Polizei erreichst du unter 110.' },
  ];
  var ELTERN = { id: 'eltern', name: 'Elterntelefon der Nummer gegen Kummer', nummer: '0800 111 0 550', zeit: 'Montag, Mittwoch, Freitag 9 bis 17 Uhr, Dienstag und Donnerstag 9 bis 19 Uhr, kostenlos und anonym.' };
  var LINKS = [
    { id: 'chat', name: 'Mit der TelefonSeelsorge chatten', url: 'https://www.telefonseelsorge.de/chat/' },
    { id: 'ausland', name: 'Hilfe in anderen Ländern', url: 'https://www.telefonseelsorge.de/internationale-hilfe/' },
  ];

  var TEXTE = {
    knopf: 'Hilfe in schwierigen Momenten',
    titel: 'Du bist nicht allein',
    text: 'Wenn es dir gerade nicht gut geht, kannst du mit jemandem reden. Die Menschen dort hören zu, egal worum es geht.',
    suche: 'Zu diesem Begriff zeigen wir keine Treffer, sondern Stellen, die helfen. Deine Suche wird nicht gespeichert und niemandem gemeldet.',
    andere: 'Machst du dir Sorgen um jemanden? Dort bekommst du auch dafür Rat.',
    eltern: 'Rat für dich als Elternteil',
    fehler: 'Anrufen geht auf diesem Gerät nicht. Wähle die Nummer auf einem Telefon.',
    linkFehler: 'Die Seite ließ sich nicht öffnen: ',
  };

  function telLink(nummer) { return 'tel:' + String(nummer).replace(/\s/g, ''); }

  return { istKrise: istKrise, STELLEN: STELLEN, ELTERN: ELTERN, LINKS: LINKS, TEXTE: TEXTE, telLink: telLink };
});
