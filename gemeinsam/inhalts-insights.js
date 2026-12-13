(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.InhaltsInsights = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const messwerte = [
    { id: 'aufrufe', titel: 'Profilaufrufe', hinweis: 'Jeder erfasste Aufruf deines Profils, auch durch dieselbe Person.' },
    { id: 'sichtungen', titel: 'Inhaltsaufrufe', hinweis: 'Ein erfasster Aufruf pro Konto, Inhalt und Tag, ab einer Sekunde Sichtzeit.' },
    { id: 'follower', titel: 'Neue Follower', hinweis: 'Bestehende Folgen zählen ab dem Start beziehungsweise ab Annahme. Bei älteren Folgeanfragen gilt das Startdatum.' },
  ];

  function auswerten(daten, zeitraum) {
    const n = zeitraum === 30 ? 30 : 7;
    const akt = daten.tage.slice(-n);
    const davor = daten.tage.slice(-2 * n, -n);
    return messwerte.map(({ id, titel, hinweis }) => {
      const gesamt = akt.reduce((summe, tag) => summe + tag[id], 0);
      const vergleich = davor.reduce((summe, tag) => summe + tag[id], 0);
      const spitze = Math.max(1, ...akt.map((tag) => tag[id]));
      return {
        id, titel, hinweis, gesamt, vergleich,
        tage: akt.map((tag) => ({
          datum: tag.tag.slice(8, 10) + '.' + tag.tag.slice(5, 7) + '.',
          anzahl: tag[id],
          anteil: tag[id] / spitze,
        })),
      };
    });
  }

  return { auswerten };
});
