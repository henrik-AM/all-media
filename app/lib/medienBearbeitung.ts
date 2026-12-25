/*
 * OF Allein 16 (ID-1312-9): Rechenregeln für den Foto- und Videoeditor vor dem
 * Veröffentlichen. Ohne React und ohne Gerät, damit test/medien-bearbeitung-einheit.cjs
 * sie prüfen kann.
 *
 * Gemerkt wird das Rezept, nicht nur das Ergebnis: `original` bleibt liegen, jede
 * weitere Bearbeitung rechnet wieder von dort. So stapelt sich kein Filter und kein
 * Zuschnitt, und im Karussell wandert beides mit dem Medium durch die Reihenfolge.
 */
import type { Medium } from '../../gemeinsam/karussell';

export type Format = 'original' | '1:1' | '4:5' | '9:16' | '16:9';
export const FORMATE: { key: Format; text: string }[] = [
  { key: 'original', text: 'Original' },
  { key: '1:1', text: '1:1' },
  { key: '4:5', text: '4:5' },
  { key: '9:16', text: '9:16' },
  { key: '16:9', text: '16:9' },
];
const WERT: Record<Exclude<Format, 'original'>, number> = { '1:1': 1, '4:5': 4 / 5, '9:16': 9 / 16, '16:9': 16 / 9 };

/** `x`/`y`: Mitte des Ausschnitts im gedrehten Bild, 0–1. `drehung` im Uhrzeigersinn. */
export interface Bild { format: Format; drehung: number; zoom: number; x: number; y: number; filter: string }
export const BILD_NEUTRAL: Bild = { format: 'original', drehung: 0, zoom: 1, x: 0.5, y: 0.5, filter: 'keiner' };
export const ZOOM_MAX = 4;

export interface Schnitt { von: number; bis: number; ohneTon: boolean }

/** Wovon jede Bearbeitung ausgeht: die unveränderte Aufnahme oder Auswahl. */
export interface Quelle { url: string; mime?: string; sekunden?: number; bytes?: number | null; breite?: number; hoehe?: number }

/** Ein Medium im Entwurf. In die Datenbank gehen davon nur `url` und `typ` (ladeMedienlisteHoch). */
export interface EntwurfMedium extends Medium {
  id: string;
  bytes?: number | null;
  breite?: number;
  hoehe?: number;
  original?: Quelle;
  bild?: Bild;
  schnitt?: Schnitt;
}

let zaehler = 0;
export const neueId = () => `m${Date.now()}-${++zaehler}`;

/** Fotos aus dem Editor höchstens so groß: 4096 × 3072 passt noch in die Zeichenfläche der WebView (iOS: 16,7 Mio. Punkte). */
export const PUNKTE_HOECHSTENS = 12_600_000;
/** Faktor ≤ 1, mit dem ein Bild unter der Grenze bleibt. */
export const passFaktor = (w: number, h: number) => Math.min(1, Math.sqrt(PUNKTE_HOECHSTENS / Math.max(1, w * h)));

const klemme = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
export const gedreht = (w: number, h: number, drehung: number) => (drehung % 180 ? { w: h, h: w } : { w, h });

/** Breite durch Höhe des Ergebnisses. */
export function verhaeltnis(w: number, h: number, b: Pick<Bild, 'format' | 'drehung'>) {
  const g = gedreht(w, h, b.drehung);
  return b.format === 'original' ? g.w / g.h : WERT[b.format];
}

/** Der Ausschnitt in Punkten des gedrehten Bildes; er ragt nie über den Rand. */
export function ausschnitt(w: number, h: number, b: Bild) {
  const g = gedreht(w, h, b.drehung);
  const r = verhaeltnis(w, h, b);
  const zoom = klemme(b.zoom, 1, ZOOM_MAX);
  const width = klemme(Math.round(Math.min(g.w, g.h * r) / zoom), 1, g.w);
  const height = klemme(Math.round(Math.min(g.h, g.w / r) / zoom), 1, g.h);
  return {
    originX: Math.round(klemme(b.x * g.w - width / 2, 0, g.w - width)),
    originY: Math.round(klemme(b.y * g.h - height / 2, 0, g.h - height)),
    width, height,
  };
}

/** Mitte so zurückholen, dass der Ausschnitt im Bild liegt. Sonst liefe ein Zug am Rand ins Leere und müsste erst zurück. */
export function geklemmt(w: number, h: number, b: Bild): Bild {
  const g = gedreht(w, h, b.drehung);
  const a = ausschnitt(w, h, b);
  const hx = a.width / g.w / 2, hy = a.height / g.h / 2;
  return { ...b, zoom: klemme(b.zoom, 1, ZOOM_MAX), x: klemme(b.x, hx, 1 - hx), y: klemme(b.y, hy, 1 - hy) };
}

/** 90° im Uhrzeigersinn; die gewählte Stelle bleibt in der Mitte. */
export const weiterDrehen = (b: Bild): Bild => ({ ...b, drehung: (b.drehung + 90) % 360, x: 1 - b.y, y: b.x });

export const bildUnveraendert = (b: Bild) =>
  b.format === 'original' && b.drehung % 360 === 0 && b.zoom <= 1.001 && (!b.filter || b.filter === 'keiner');

/* ---------------------------------------------------------------- Video */
export const KUERZESTE = 1;
const nah = 0.02;

/**
 * Ohne neues Kodieren beginnt ein Video nur an einem Schlüsselbild. Der Anfang rastet
 * deshalb dort ein, und die Vorschau zeigt genau diesen Anfang.
 */
export function anfangRasten(marken: number[], wunsch: number, bis: number) {
  const moeglich = marken.filter((m, i) => i === 0 || m <= bis - KUERZESTE + nah);
  return moeglich.reduce((a, m) => (Math.abs(m - wunsch) < Math.abs(a - wunsch) ? m : a), moeglich[0] ?? 0);
}
export const endeKlemmen = (wunsch: number, von: number, dauer: number) =>
  Math.round(klemme(wunsch, Math.min(dauer, von + KUERZESTE), dauer) * 100) / 100;

export const schnittUnveraendert = (s: Schnitt, marken: number[], dauer: number) =>
  !s.ohneTon && s.von <= (marken[0] ?? 0) + nah && s.bis >= dauer - nah;

export const zeitText = (s: number) => {
  const zehntel = Math.max(0, Math.round(s * 10));
  return `${Math.floor(zehntel / 600)}:${String(Math.floor(zehntel / 10) % 60).padStart(2, '0')},${zehntel % 10}`;
};
