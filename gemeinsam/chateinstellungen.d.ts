export type StummDauer = '8h' | '1w' | 'immer' | 'aus';
export const STUMM_WAHL: { dauer: StummDauer; label: string }[];
export const DATENSCHUTZ_INFO: string;
export const DATENSCHUTZ_EXPORT: string;
export const DATENSCHUTZ_WEITERLEITEN: string;
export const GESPERRT_VORSCHAU: string;
export function stummAktiv(an: boolean | null | undefined, bis: string | null | undefined, jetzt?: number): boolean;
export function stummText(an: boolean | null | undefined, bis: string | null | undefined, jetzt?: number): string;
export function favoritenZuerst<C extends { favorit?: boolean }>(chats: C[]): C[];
export function vorschau(chat: { gesperrt?: boolean; preview?: string }, zeigen: boolean): string;
export function sucheTrifft(chat: { name: string; gesperrt?: boolean; preview?: string }, q: string): boolean;
export function istDatenschutzHinweis(n: { hinweis?: string | null } | null | undefined): boolean;
export function datenschutzSatz(n: { hinweis?: string | null }, eigene: boolean, name?: string): string;
export interface FotoStand {
  seit: string;
  fertig: string[];
  /** Der Durchgang ist noch nicht unten angekommen und geht vor dieser Nachricht weiter. */
  lauf?: { vor: { id: string; zeitpunkt: string }; oben: string; offenAb: string | null };
}
export function fotosZuSichern<M extends { id: string; senderId: string; media?: string; mediaUrl?: string; zeitpunkt?: string; zurueckgenommen?: boolean; selbstloeschungAm?: string }>(nachrichten: M[], stand: FotoStand, ich: string): M[];
export function fotoGesichert(stand: FotoStand, id: string): FotoStand;
export function fotosGeprueft<M extends Parameters<typeof fotosZuSichern>[0][number]>(nachrichten: M[], stand: FotoStand, ich: string): FotoStand;
export function fotosAbschnitt<M extends Parameters<typeof fotosZuSichern>[0][number]>(nachrichten: M[], stand: FotoStand, ich: string, vor: { id: string; zeitpunkt: string }): FotoStand;
export function vorjahresende(jetzt?: number): number;
