/** Typen zu folgen.js — Folgen und Folgeanfragen (Einstellungsfeedback 11.26, Kasten 6.7 (E16-6), Schema 150). */

export type FolgeZustand = 'folgen' | 'angefragt' | 'gefolgt';

export interface FolgeZeile {
  followee_id: string;
  angenommen?: boolean | null;
}

export const ERKLAERUNG_PRIVAT: string;
export const HINWEIS_PRIVAT: string;
export const LEER_ANFRAGEN: string;
export const GESENDET: string;

export function ausZeile(zeile: { angenommen?: boolean | null } | null | undefined): FolgeZustand;
export function teilen(zeilen: FolgeZeile[] | null | undefined): { gefolgt: string[]; angefragt: string[] };
export function knopfText(z: FolgeZustand): string;
export function leise(z: FolgeZustand): boolean;
export function meldung(vorher: FolgeZustand, nachher: FolgeZustand, name?: string): string;
export function inhaltSichtbar(privat: boolean | undefined, eigen: boolean, zustand: FolgeZustand): boolean;
export function mitteilungText(art: string, name?: string): string;
export function fehltSchema(fehler: { code?: string; message?: string } | null | undefined): boolean;
