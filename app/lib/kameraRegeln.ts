/*
 * Messenger-Feedback 23.12.2026, Kasten 9: Rechenregeln der Kamera.
 *
 * Ohne React und ohne Gerät, damit test/kamera-regeln.cjs sie prüfen kann.
 *
 * ZOOM. expo-camera 58 nimmt einen Wert von 0 bis 1 und rechnet ihn im Gerät um:
 * iPhone  faktor = weit * (max / weit) ^ wert   (CameraSessionManager.updateZoom)
 * Android faktor = max(1, wert * max)            (ExpoCameraView.setCameraZoom)
 * `max` erfährt die App nicht. Zahlen stehen deshalb nur dort, wo sie sicher
 * stimmen: 1 (Wert 0) und auf dem iPhone 0,5 (Ultraweitwinkel als Objektiv).
 * Im Browser nennt die Kamera ihren Bereich selbst, dort stimmen alle Stufen.
 */
import type { Bild, Quelle, Schnitt } from './medienBearbeitung';

export type Verhaeltnis = 'voll' | '4:3' | '16:9' | '1:1';
export type Blitz = 'off' | 'on' | 'auto';
export const VERHAELTNISSE: Verhaeltnis[] = ['voll', '4:3', '16:9', '1:1'];
export const TIMER = [0, 3, 10] as const;
export const ULTRAWEIT = 'AVCaptureDeviceTypeBuiltInUltraWideCamera';

export interface Rahmen { x: number; y: number; w: number; h: number }

/** Breite durch Höhe bei hochgehaltenem Gerät; 'voll' hat kein festes Verhältnis. */
const HOCH: Record<Exclude<Verhaeltnis, 'voll'>, number> = { '4:3': 3 / 4, '16:9': 9 / 16, '1:1': 1 };

/** Wo die Vorschau auf der Bühne liegt. `fest` ist das Seitenverhältnis (Breite/Höhe) des Videos. */
export function rahmen(w: number, h: number, v: Verhaeltnis, oben = 0, fest?: number): Rahmen {
  if (!w || !h) return { x: 0, y: 0, w, h };
  if (v === 'voll' && !fest) return { x: 0, y: 0, w, h };
  const quer = w > h;
  const hoch = v === 'voll' ? 1 : HOCH[v];
  const r = fest ?? (quer ? 1 / hoch : hoch);
  const bw = Math.min(w, h * r);
  const bh = bw / r;
  const rest = h - bh;
  // Passt das Bild unter die obere Leiste, ohne die Bedienung zu treffen, steht es dort; sonst läuft es dahinter durch.
  const y = quer ? rest / 2 : rest >= oben + 200 ? oben : 0;
  return { x: (w - bw) / 2, y, w: bw, h: bh };
}

/** Mittiger Zuschnitt auf ein Seitenverhältnis; null, wenn es schon stimmt. */
export function zuschnitt(w: number, h: number, r: number) {
  if (!w || !h || !r || Math.abs(w / h / r - 1) < 0.01) return null;
  const width = Math.round(w / h > r ? h * r : w);
  const height = Math.round(w / h > r ? h : w / r);
  return { originX: Math.floor((w - width) / 2), originY: Math.floor((h - height) / 2), width, height };
}

/**
 * Verhältnis, das die Aufnahme haben soll. Auf dem Telefon bleibt die Oberfläche
 * hochkant stehen: Ein quer gehaltenes Gerät liefert ein Querbild, die Vorschau
 * ist derselbe Ausschnitt um 90° gedreht. Im Browser dreht die Seite selbst mit.
 */
export function zielVerhaeltnis(fotoW: number, fotoH: number, vorschau: number, gedreht: boolean) {
  return gedreht && fotoW > fotoH !== vorschau > 1 && Math.abs(vorschau - 1) > 0.01 ? 1 / vorschau : vorschau;
}

export interface Marke { p: number; text: string }
export type ZoomArt =
  | { art: 'ios'; weit: boolean }
  | { art: 'android' }
  | { art: 'web'; min: number; max: number };

const EINS_IOS = 0.2;
const zahl = (n: number) => String(n).replace('.', ',');
const basis = (z: { min: number; max: number }) => (z.min <= 1 && z.max >= 1 ? 1 : z.min);

export function zoomMarken(z: ZoomArt): Marke[] {
  if (z.art === 'android') return [{ p: 0, text: '1' }];
  if (z.art === 'ios') return z.weit ? [{ p: 0, text: '0,5' }, { p: EINS_IOS, text: '1' }] : [{ p: 0, text: '1' }];
  const b = basis(z);
  return [0.5, 1, 2, 5, 10]
    .filter((s) => s * b >= z.min * 0.999 && s * b <= z.max * 1.001)
    .map((s) => ({ p: Math.log((s * b) / z.min) / Math.log(z.max / z.min), text: zahl(s) }));
}
export const zoomStart = (z: ZoomArt) => zoomMarken(z).find((m) => m.text === '1')?.p ?? 0;

/** Stellung des Lineals (0–1) in das, was die Kamera bekommt. */
export function zoomWert(z: ZoomArt, stellung: number): { wert: number; weit: boolean; text: string } {
  const p = Math.min(1, Math.max(0, stellung));
  if (z.art === 'web') {
    const wert = z.min * Math.pow(z.max / z.min, p);
    return { wert, weit: false, text: zahl(Math.round((wert / basis(z)) * 10) / 10) + '×' };
  }
  if (z.art === 'android') {
    // Unter 1/max hält das Gerät bei 1; geometrisch, damit jeder Schritt gleich stark wirkt.
    return { wert: p === 0 ? 0 : 0.06 * Math.pow(1 / 0.06, p), weit: false, text: p === 0 ? '1×' : '' };
  }
  const eins = z.weit ? EINS_IOS : 0;
  if (z.weit && p < eins / 2) return { wert: 0, weit: true, text: '0,5×' };
  // Halber Weg im Gerät: der ganze ginge weit über 100fach und wäre nur Matsch.
  const t = Math.max(0, (p - eins) / (1 - eins));
  return { wert: 0.5 * t, weit: false, text: t === 0 ? '1×' : '' };
}

/** Zwei Finger: aus Stellung beim Aufsetzen und Abstandsfaktor die neue Stellung. */
export function zoomGriff(z: ZoomArt, start: number, faktor: number) {
  if (!(faktor > 0)) return start;
  const spanne = z.art === 'web' ? Math.log(z.max / z.min) : Math.log(10) / (z.art === 'ios' && z.weit ? 1 - EINS_IOS : 1);
  return Math.min(1, Math.max(0, start + Math.log(faktor) / spanne));
}

/** Nahe an einer beschrifteten Stufe rastet das Lineal ein. */
export function zoomRasten(z: ZoomArt, p: number) {
  return zoomMarken(z).find((m) => Math.abs(m.p - p) < 0.03)?.p ?? p;
}

/**
 * Welche Blitzstufen wirklich wirken. Video kennt nur Dauerlicht (kein
 * „automatisch“), die Frontkamera hat dafür kein Licht; der Browser nur dann
 * eines, wenn seine Kamera `torch` meldet.
 */
export function blitzWahl(os: string, video: boolean, vorne: boolean, webLicht: boolean): Blitz[] {
  if (os === 'web') return webLicht ? ['off', 'on'] : [];
  if (video) return vorne ? [] : ['off', 'on'];
  return vorne && os === 'android' ? ['off', 'on'] : ['off', 'on', 'auto'];
}

/** Drehung der Symbole, wenn das iPhone bei gesperrter Ausrichtung quer liegt. */
export function symbolGrad(haltung: string, bisher: number) {
  return ({ portrait: 0, landscapeLeft: 90, landscapeRight: -90, portraitUpsideDown: 180 } as Record<string, number>)[haltung] ?? bisher;
}

export interface KameraMedium {
  uri: string;
  typ: 'image' | 'video';
  sekunden?: number | null;
  bytes?: number | null;
  breite?: number;
  hoehe?: number;
  filter: string;
  mime?: string;
  /** OF Allein 16: Rezept und Ausgangsdatei, wenn die Aufnahme bearbeitet wurde. */
  original?: Quelle;
  bild?: Bild;
  schnitt?: Schnitt;
}
