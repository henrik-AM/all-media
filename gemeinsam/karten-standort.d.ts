export interface Ort { lat: number; lng: number }
export interface Dauer { minuten: number | null; label: string }
export const DAUERN: Dauer[];
export const RASTER: number;
export const HOECHSTALTER: number;
export const AUFFRISCHEN_MS: number;
export const MESSUNG_MAX_MS: number;
export function dauernFuer(unter18: boolean): Dauer[];
export function runden(ort: Ort, genau: boolean): Ort;
export function meter(a: Ort, b: Ort): number;
export function sollSchreiben(letzter: (Ort & { um: number }) | null, neu: Ort, jetzt: number): boolean;
export function vorText(sekunden: number): string;
export function bisText(bis: string | null, jetzt?: number): string;
export function genauText(genau: boolean): string;
export function elternText(
  stand: { aktiv: boolean; genau?: boolean; bis?: string | null } | null | undefined,
  stufeText: string,
  jetzt?: number
): string;
