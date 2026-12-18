/** Typen zu kikennzeichnung.js — KI-Kennzeichnung (G15-5, Schema 171). */
export const SCHWELLE: number;
export const TAGE: number;
export const FRAGE: string;
export const NEIN: string;
export const JA: string;
export const AUSWAHL: readonly string[];
export function ausAuswahl(wert: string | undefined | null): boolean;
export const LABEL: string;
export const KONTO_LABEL: string;
export const BEITRAG_ERKLAERUNG: string;
export function kontoErklaerung(): string;
export function optionText(kiGeneriert: boolean): string;
export function moderationText(kiGeneriert: boolean): string;
export const MODERATION_BESTAETIGEN: string;
export const VON_MODERATION: string;
