/**
 * Typen zu sichtbarkeit.js — Stufen, Namen und Erklärtexte für App und Website.
 */
export type SichtbarkeitStufe =
  | 'niemand'
  | 'niemand_bis_auf'
  | 'nur_kontakte'
  | 'nur_follower'
  | 'alle_bis_auf'
  | 'alle';

export interface SichtbarkeitStufeEintrag {
  key: SichtbarkeitStufe;
  label: string;
  hinweis: string;
  /** Nur in diesen Bereichen angeboten (z. B. „Nur Follower" nur bei likes). */
  nurBereiche?: string[];
}

export const STUFEN: SichtbarkeitStufeEintrag[];
export const STUFEN_SCHLUESSEL: SichtbarkeitStufe[];
export const LIKES_ERSTELLER_HINWEIS: string;
export function stufenFuer(bereich: string): SichtbarkeitStufeEintrag[];
export function stufeErlaubt(bereich: string, stufe: string): boolean;
export function stufeName(stufe: string): string;
export function brauchtListe(stufe: string): boolean;
export function stufeText(stufe: string, ausnahmenZahl?: number): string;
export type AusnahmeListe = 'erlaubt' | 'gesperrt';
export function listeFuer(stufe: string): AusnahmeListe | null;
export function nutzerstatusZeile(status: string, stufe: string, ausnahmen: string[]): string;
export function praesenzText(iso: string | null, status?: string | null, jetzt?: number): string;
export function standardStufe(bereich: string): SichtbarkeitStufe;
export function zusammenfassung(stufe: string, anzahl?: number, bereich?: string): string;
export function teiltMitJemandem(stufe: string, erlaubt?: string[]): boolean;
export function stufeBeimEinschalten(erlaubt?: string[]): 'niemand_bis_auf' | null;
export const BEREICH_INFO: Record<string, { titel: string; info: string }>;
export const GRUPPEN_INFO: { messenger: string; community: string };
