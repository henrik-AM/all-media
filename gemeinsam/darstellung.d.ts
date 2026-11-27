export const SCHRIFT_KEY: 'schriftgroesse';
export const STUFEN: readonly string[];
export function stufe(wert?: string | null): number;
export function faktor(wert?: string | null): number;
export function schreibwache(): {
  stand(): number;
  schreibt(key: string): boolean;
  beginnen(key: string): () => void;
  darfLesen(vorher: number): boolean;
};
export function darstellungBeibehalten(
  neu: Record<string, string>,
  aktuell: Record<string, string> | null,
): Record<string, string>;
