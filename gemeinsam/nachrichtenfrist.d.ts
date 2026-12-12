export const TITEL: string;
export const GLOBAL: string;
export const FRISTEN: string[];
export const VORGABE: string;
export const INFO: string;
export function eintrag(id?: string, kanal?: boolean): string;
export function anzeigen(einstellungen?: Record<string, string> | null, id?: string, kanal?: boolean): string;
