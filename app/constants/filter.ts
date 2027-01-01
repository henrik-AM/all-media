/**
 * Die Kamerafilter.
 *
 * WARUM ES DAS GIBT
 *
 * Im Handbuch ist der Filter der Grund, warum Snapchat überhaupt in der
 * Liste der Plattformen steht („Snapchat zur Anwendung von Filtern"). In der
 * App gab es bis zum 01.09.2026 keinen einzigen: die Kamera nahm auf und
 * legte die Aufnahme ab, fertig.
 *
 * WIE SIE GEBAUT SIND
 *
 * Farbschichten über dem Bild: eine getönte Fläche in einer bestimmten
 * Deckkraft, bei manchen zusätzlich dunkle Ränder. Eine Bibliothek, die auf der
 * Grafikeinheit rechnet, liefe in Expo Go nicht ohne eigenen Entwicklungsbau.
 *
 * S/W ist keine Tönung: Die graue Fläche nimmt dem Bild über `modus` die
 * Sättigung, die Helligkeit bleibt (OF Allein 25). Vorher lag dort nur ein
 * grauer Schleier, und Farben blieben sichtbar.
 *
 * Der gewählte Name wird am Insight gespeichert (`insights.filter`), damit
 * die Aufnahme beim Ansehen genauso aussieht wie beim Verschicken.
 */

export interface Filter {
  key: string;
  /** Was in der Leiste unter dem Sucher steht. */
  label: string;
  /** Farbschicht über dem ganzen Bild. Leer heißt: keine. */
  ton: string;
  /** Deckkraft der Farbschicht, 0 bis 1. */
  staerke: number;
  /** Mischmodus der Farbschicht. Leer heißt: einfach darüberlegen. */
  modus?: 'saturation';
  /** Tönung für Stellen, an denen der Mischmodus nicht wirkt (siehe filterTon). */
  ersatz?: { ton: string; staerke: number };
  /**
   * Abdunkelung zu den Rändern hin. Ohne sie wirken warme Filter flach,
   * weil nur die Farbe kippt und die Bildtiefe gleich bleibt.
   */
  ecken?: number;
}

export const FILTER: Filter[] = [
  { key: 'keiner', label: 'Ohne', ton: '', staerke: 0 },
  { key: 'warm', label: 'Warm', ton: '#FF9A3C', staerke: 0.22, ecken: 0.18 },
  { key: 'kalt', label: 'Kühl', ton: '#3C7DFF', staerke: 0.2, ecken: 0.14 },
  { key: 'sw', label: 'S/W', ton: '#808080', staerke: 1, modus: 'saturation', ersatz: { ton: '#6E6E73', staerke: 0.55 } },
  { key: 'sepia', label: 'Sepia', ton: '#A9743A', staerke: 0.35, ecken: 0.2 },
  { key: 'kino', label: 'Kino', ton: '#0E2B4A', staerke: 0.26, ecken: 0.34 },
  { key: 'sonne', label: 'Sonne', ton: '#FFD166', staerke: 0.24 },
  { key: 'nacht', label: 'Nacht', ton: '#101033', staerke: 0.4, ecken: 0.3 },
];

/** Den Filter zu einem gespeicherten Namen finden — unbekannt heißt „Ohne". */
export const filterZu = (key?: string | null): Filter =>
  FILTER.find((f) => f.key === key) ?? FILTER[0];

/**
 * Die Farbschicht eines Filters. `mischen: false` für Flächen, die am Mischmodus
 * vorbeigehen: Eine deckende graue Schicht verdeckte dort das ganze Bild.
 */
export const filterTon = (f: Filter, mischen = true): Pick<Filter, 'ton' | 'staerke' | 'modus'> =>
  f.modus && !mischen ? f.ersatz ?? { ton: '', staerke: 0 } : f;
