/** Typen zu hilfe.js — Hilfe in Krisen (OF Allein 17). */
export interface HilfeStelle { id: string; name: string; nummer: string; zeit: string }
export interface HilfeLink { id: string; name: string; url: string }
export function istKrise(text: string | null | undefined): boolean;
export function telLink(nummer: string): string;
export const STELLEN: HilfeStelle[];
export const ELTERN: HilfeStelle;
export const LINKS: HilfeLink[];
export const TEXTE: Record<'knopf' | 'titel' | 'text' | 'suche' | 'andere' | 'eltern' | 'fehler' | 'linkFehler', string>;
