export interface InhaltsInsights {
  messbeginn: string | null;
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
  gesamt: number | null;
  vergleich: number | null;
  messbeginn: string | null;
  tage: { datum: string; anzahl: number | null; anteil: number }[];
}>;
