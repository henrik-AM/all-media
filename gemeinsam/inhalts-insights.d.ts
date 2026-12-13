export interface InhaltsInsights {
  tage: { tag: string; aufrufe: number; follower: number; sichtungen: number }[];
  besucher30: number;
  follower: number;
  beitraege: number;
  aufrufe: number;
}

export type InsightsZeitraum = 7 | 30;

export function auswerten(daten: InhaltsInsights, zeitraum: InsightsZeitraum): Array<{
  id: 'aufrufe' | 'follower' | 'sichtungen';
  titel: string;
  hinweis: string;
  gesamt: number;
  vergleich: number;
  tage: { datum: string; anzahl: number; anteil: number }[];
}>;
