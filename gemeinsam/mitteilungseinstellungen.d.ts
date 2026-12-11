export type MitteilungsOption = 'toene' | 'vibration' | 'vorschau';
export type MitteilungsBereich = 'messenger' | 'videos' | 'communities';

export const STANDARD: string;
export const WAHL: string[];
export const VORSCHAU_INFO: string;
export const BEREICHE: Record<MitteilungsBereich, string>;
export function schluessel(art: MitteilungsOption, bereich: MitteilungsBereich): string;
export function aktiv(
  einstellungen: Record<string, string> | null | undefined,
  art: MitteilungsOption,
  bereich?: MitteilungsBereich,
): boolean;

export type StummArt = 'p' | 'g' | 'c';
export function stummSchluessel(bereich: MitteilungsBereich, art: StummArt, id: string): string;
export function stummIds(einstellungen: Record<string, string> | null | undefined, bereich: MitteilungsBereich, art: StummArt): string[];
export function stumm(einstellungen: Record<string, string> | null | undefined, bereich: MitteilungsBereich, art: StummArt, id: string): boolean;

type HinweisChat = {
  id: string;
  letzteNachricht?: { id: string; absender: string; zeit: string };
  isGroup: boolean;
  unreadCount?: number;
  unread?: number;
  muted?: boolean;
  mitteilungenAus?: boolean;
};
type ChatHinweis = { chatId: string; absender: string; zeit: string };
export function neueChatnachrichten(
  vorher: HinweisChat[], jetzt: HinweisChat[], ich: string,
  einstellungen: Record<string, string>, bereich: MitteilungsBereich,
  stummeProfile: string[],
): ChatHinweis[];
export function chatHinweisfilter(): (quelle: 'chat' | 'glocke', hinweis: ChatHinweis) => boolean;

/** E16-8: Ruhezeiten unter Bildschirmzeit — stumm, nicht gesperrt. */
export type Ruhezeit = { von: string; bis: string; tage: number[] };
export const RUHE_SCHLUESSEL: 'ruhezeiten';
export const RUHE_MAX: number;
export const RUHE_INFO: string;
export const ALLE_TAGE: number[];
export const TAG_NAMEN: string[];
export function ruhezeitPruefen(e: unknown): string | null;
export function ruhezeitenLesen(wert: string | null | undefined): Ruhezeit[];
export function ruhezeitenSchreiben(liste: Ruhezeit[]): string;
export function ruhezeitText(e: Ruhezeit): string;
export function ruhezeitenWert(wert: string | null | undefined): string;
export function tageText(tage: number[]): string;
export function ruhezeitAktiv(liste: Ruhezeit[], jetzt?: Date | number): boolean;
export function hinweisAn(
  einstellungen: Record<string, string> | null | undefined,
  art: MitteilungsOption,
  bereich?: MitteilungsBereich,
  jetzt?: Date | number,
): boolean;
