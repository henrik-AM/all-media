/** Typen zu karte.js — ein Kartenaufbau für App (WebView) und Website (M23-11). */
export const MASS: { einzeln: number; stapel: number; hoehe: number };
export const BREITE_MAX: number;
export interface Ort { id: string; lat: number; lng: number }
export interface Stapel { ids: string[]; lat: number; lng: number }
export function stapeln(nadeln: Ort[], zoom: number, mitte?: number): Stapel[];
export function trennZoom(nadeln: Ort[], von: number, bis: number, mitte?: number): number | null;
export function kurzname(name: string | null | undefined): string;
export function stapelName(name: string | null | undefined, anzahl: number): string;
export function mindestZoom(breite: number, hoehe: number): number;
export function bildPruefen(url: unknown): string;
export interface Nadel extends Ort { name: string; farbe?: string; bild?: string | null; initialen?: string; zusatz?: string; ungefaehr?: boolean }
export interface KartenStil { url: string; quelle: string; maxZoom: number; /** Farbe, solange Kacheln laden. */ grund?: string }
export type KartenMeldung = { type: 'pin'; id: string } | { type: 'stapel'; ids: string[] };
export interface KartenGriff {
  map: any;
  nadelnSetzen(liste: Nadel[], aktiv: string | null | undefined, eigener: Nadel | null | undefined): void;
  stilSetzen(stil: KartenStil): void;
  zoomEin(): void;
  zoomAus(): void;
  zoomAuf(lat: number, lng: number, ungefaehr?: boolean): void;
  startAnsicht(): void;
  groesse(): void;
  entfernen(): void;
}
export function erstellen(
  L: any,
  element: HTMLElement,
  opt: { start: { lat: number; lng: number; zoom: number }; stil: KartenStil; vorschau?: boolean; personen?: boolean },
  melden: (meldung: KartenMeldung) => void
): KartenGriff;
