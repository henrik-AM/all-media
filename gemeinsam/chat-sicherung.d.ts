export type Sicherungsnachricht = { absender: string; zeit: string; text: string };
export type ChatSicherung = { konto: string; chat: string; zeitpunkt: string; nachrichten: Sicherungsnachricht[] };
export const MAX_DATEI: number;
export const UMFANG: string;
export const WIEDERHERSTELLUNG: string;
export function erstellen(konto: string, chat: string, nachrichten: Sicherungsnachricht[]): { datei: string; schluessel: string };
export function oeffnen(konto: string, datei: string, code: string): ChatSicherung;
