/** Typen zu lizenzen.js (erzeugt von app/tools/lizenzen.js). */
export interface Lizenz { id: string; name: string; version: string; lizenz: string; url: string; text: string }
export const TITEL: string;
export const EINLEITUNG: string;
export function liste(): Lizenz[];
