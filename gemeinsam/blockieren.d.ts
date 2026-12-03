/** Typen zu blockieren.js — Blockieren je Bereich (Einstellungsfeedback 11.26, Kasten 6.4 (E16-6), Schema 149). */

export type BlockBereich = 'messenger' | 'videos' | 'communitys';

export interface BlockFakten {
  kontakt?: boolean;
  ichFolge?: boolean;
  folgtMir?: boolean;
  befreundet?: boolean;
  gemeinsameCommunity?: boolean;
}

export type BlockGruende = Record<BlockBereich, string | null>;

export const BEREICHE: BlockBereich[];
export const NAME: Record<BlockBereich, string>;
export const WIRKUNG: Record<BlockBereich, string>;
export const IMMER: string;
export function istBereich(b: unknown): b is BlockBereich;
export function bereinigen(liste: unknown): BlockBereich[];
export function ausZeilen(zeilen: { blocked_user_id: string; bereich?: string | null }[] | null | undefined): Record<string, BlockBereich[]>;
export function gruende(f: BlockFakten | null | undefined): BlockGruende;
export function sichtbareBereiche(einstieg: BlockBereich, begruendung: Partial<BlockGruende> | null | undefined, aktuell: BlockBereich[] | null | undefined): BlockBereich[];
export function vorauswahl(einstieg: BlockBereich, aktuell: BlockBereich[] | null | undefined): BlockBereich[];
export function zeilenHinweis(bereich: BlockBereich, begruendung: Partial<BlockGruende> | null | undefined, aktuell: BlockBereich[] | null | undefined): string;
export function knopfText(aktuell: BlockBereich[] | null | undefined): string;
export function namen(liste: BlockBereich[] | null | undefined): string;
export function meldung(name: string | undefined, vorher: BlockBereich[] | null | undefined, nachher: BlockBereich[] | null | undefined): string;
export function titel(name: string | undefined): string;
export function leertext(bereich: BlockBereich | null | undefined): string;
