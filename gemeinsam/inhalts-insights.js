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
      const beginnt = id === 'sichtungen' ? daten.messbeginn : null;
      const anzahl = (tag) => id !== 'sichtungen' || (beginnt && tag.tag >= beginnt) ? tag[id] : null;
      const summe = (werte) => werte.reduce((gesamt, wert) => gesamt + (wert ?? 0), 0);
      const aktuell = akt.map(anzahl);
      const vorher = davor.map(anzahl);
      const gesamt = aktuell.some((wert) => wert !== null) ? summe(aktuell) : null;
      const vergleich = vorher.length === n && vorher.every((wert) => wert !== null) ? summe(vorher) : null;
      const spitze = Math.max(1, ...aktuell.filter((wert) => wert !== null));
      return {
        id, titel, hinweis, gesamt, vergleich,
        messbeginn: beginnt ? beginnt.split('-').reverse().join('.') : null,
        tage: akt.map((tag, i) => ({
          datum: tag.tag.slice(8, 10) + '.' + tag.tag.slice(5, 7) + '.',
          anzahl: aktuell[i],
          anteil: (aktuell[i] ?? 0) / spitze,
        })),
      };
    });
  }

  return { auswerten };
});
