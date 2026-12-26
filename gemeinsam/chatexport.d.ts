/** Typen zu chatexport.js — Text und ZIP für „Chat exportieren“. */
import type { Message } from '../app/types';
import type { KartenStand } from '../app/lib/daten';
export interface Umgebung {
  chatname: string;
  gruppe: boolean;
  gegenueber: string;
  name: (id: string) => string;
  stand?: KartenStand;
  dateien?: Record<string, string>;
  hinweise?: string[];
  jetzt?: string;
}
export interface Zaehlung { selbstloeschend: number; unlesbar: number; fehlend: number; ohneMedien: number }
export const NICHT_LESBAR: string;
export const ZU_GROSS: string;
export function auswahl(nachrichten: Message[]): { liste: Message[]; selbstloeschend: number };
export function unlesbar(m: Message): boolean;
/** Ein GIF aus der Suche, dessen Datei nicht bei uns liegt. */
export function suchGif(m: Message): { titel: string; url: string; breite: number; hoehe: number } | null;
export function inhalt(m: Message, o: Umgebung): string;
export function text(liste: Message[], o: Umgebung): string;
export function hinweise(z: Zaehlung): string[];
export function endung(b: Uint8Array, sonst?: string): string;
export function dateiname(chatname: string, sauber: (name: string) => string, jetzt?: number): string;
export function crc32(b: Uint8Array): number;
export function utf8(s: string): Uint8Array;
export function zip(schreiben: (b: Uint8Array) => void | Promise<void>): {
  groesse(): number;
  datei(name: string, bytes: Uint8Array, zeit: string | number): Promise<void>;
  ende(): Promise<void>;
};
