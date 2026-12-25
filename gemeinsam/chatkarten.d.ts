/** Typen zu chatkarten.js — Abstimmung, Ereignis, Standortanfrage, erkannte Stellen. */
export interface Abstimmung { art: 'abstimmung'; frage: string; antworten: string[]; mehrfach: boolean }
export interface Ereignis { art: 'ereignis'; name: string; beginn: Date; ende: Date | null; ort: string; info: string; abgesagt: boolean }
export type Karte = Abstimmung | Ereignis;
export interface EreignisEntwurf { name: string; beginn: Date; ende?: Date | null; ort?: string; info?: string; abgesagt?: boolean }
export interface Stimme { userId: string; auswahl: number[] }
export interface Wertung { je: string[][]; meine: number[]; personen: number }
export interface Standortanfrage {
  id: string;
  zustand: 'offen' | 'angenommen' | 'abgelehnt' | 'zurueckgenommen' | 'abgelaufen';
  angelegt: string;
  minuten?: number;
}
export type Stelle =
  | { art: 'telefon'; a: number; b: number; text: string; nummer: string }
  | { art: 'termin'; a: number; b: number; text: string; beginn: Date; ende: Date | null; mitUhrzeit: boolean };
export const GRENZEN: { frage: number; antwort: number; antwortenMin: number; antwortenMax: number; name: number; ort: number; info: number };
export const ZUSAGEN: string[];
export const DAUERN: { minuten: number; name: string }[];
export function abstimmungPruefen(a: { frage: string; antworten: string[]; mehrfach?: boolean }): { fehler?: string };
export function abstimmungAlsText(a: { frage: string; antworten: string[]; mehrfach?: boolean }): string;
export function ereignisPruefen(e: EreignisEntwurf): { fehler?: string };
export function ereignisAlsText(e: EreignisEntwurf): string;
export function ausText(text?: string | null): Karte | null;
export function vorschau(text?: string | null): string | null;
export function werten(karte: Karte, stimmen: Stimme[] | undefined, ich?: string): Wertung;
export function tippen(karte: Karte, meine: number[], n: number): number[];
export function zeitraum(e: { beginn: Date; ende?: Date | null }): string;
export function tag(d: Date): string;
export function uhr(d: Date): string;
export function alsIcs(e: Ereignis, id: string, fassung?: string | null, jetzt?: Date): string;
export function anfrageZustand(a: Standortanfrage, jetzt?: number): Standortanfrage['zustand'];
export function anfrageSatz(a: Standortanfrage | undefined, vonMir: boolean, name: string, jetzt?: number): { kopf: string; stand: string };
export function istAnfrage(m?: { hinweis?: string | null } | null): boolean;
export function anfrageVorschau(vonMir: boolean): string;
export function dauerName(minuten: number): string;
export function erkennen(text?: string | null, bezug?: string | Date): Stelle[];
export function ereignisAus(text?: string | null, bezug?: string | Date): EreignisEntwurf | null;
