/** Typen zu kontaktangaben.js — eigene Angaben zu Kontakten (Schema 191). */
export type Angabe = 'spitzname' | 'geburtstag' | 'email' | 'adresse' | 'firma' | 'notiz';
export type Angaben = Record<Angabe, string>;
export const NUR_DU: string;
export const KEIN_KONTAKT: string;
export const ENTFERNEN_FRAGE: string;
export const LAENGEN: Record<Angabe, number>;
export function geburtstagAusEingabe(text: string, heute?: number): string | null;
export function geburtstagAnzeige(wert?: string | null): string;
export function pruefen(
  eingabe: Partial<Angaben> & { profilname?: string }, heute?: number
): { fehler: { feld: Angabe; text: string } | null; werte: Angaben };
