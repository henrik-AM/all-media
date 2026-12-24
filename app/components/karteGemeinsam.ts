/*
 * Was die Karte in App (KarteWeb.tsx, WebView) und Browser (KarteWeb.web.tsx,
 * Leaflet direkt im Dokument) gemeinsam hat. Eigene Datei, weil eine
 * `.web.tsx` die gleichnamige `.tsx` nicht importieren kann — im Web zeigt
 * `./KarteWeb` auf die Web-Datei selbst (Paket B Teil 2, 15.12.2026).
 */
import { WEBSITE } from '../../gemeinsam/erstellen';

export interface Pin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Die Avatarfarbe des Kontakts - dieselbe wie in der Liste darunter. */
  farbe?: string;
  /** Nur mit `personen`: das Bild in der Nadel und was darunter liegt. */
  bild?: string | null;
  initialen?: string;
  /** Zweite Zeile unter dem Namen, z. B. „vor 5 Min.“ (Kasten 12). */
  zusatz?: string;
  /** Gerundeter Ort: gestrichelter Rand, und die Karte zoomt nicht bis auf die Straße. */
  ungefaehr?: boolean;
}

export interface KartenSteuerung {
  zoomAuf: (pinId: string) => void;
  zuruecksetzen: () => void;
}

/** Was `KarteWeb` in App und Browser entgegennimmt. */
export interface KartenProps {
  pins: Pin[];
  aktiv?: string | null;
  onPinPress?: (pinId: string) => void;
  /**
   * Personen statt Orte (M23-11): Profilbild mit Namen, und wer zu nah
   * beieinander steht, wird zu einem Stapel „Anna und 3 weitere“.
   */
  personen?: boolean;
  /** Ein Stapel, den auch die größte Zoomstufe nicht trennt. */
  onStapel?: (pinIds: string[]) => void;
  hoehe?: number;
  vollbild?: boolean;
  onVollbild?: () => void;
  /**
   * Wie weit die Karte oben unter der Insel und der Statusleiste liegt. Knöpfe
   * und Schild rücken um so viel nach unten, die Karte selbst nicht.
   */
  obenFrei?: number;
  /**
   * Die eigene Nadel (nur mit `personen`). `null` heisst: nicht anzeigen.
   * Henrik: "Standort ausschalten wird nicht beachtet - der Nutzer wird noch
   * angezeigt."
   */
  eigenerStandort?: Pin | null;
  /**
   * Nur fuer die Prueflaeufe: das Auswahlfenster der Kartenansichten steht
   * schon beim Aufbau offen. Gegenstueck: `pruefSicht` im
   * Einstellungsbildschirm, Schalter `messenger/friendmap#karte:stile`.
   */
  pruefStilOffen?: boolean;
  /**
   * Wo die Karte beim Aufbau steht. Ohne Angabe Mitteleuropa (51.5/10,
   * Stufe 4) — fuer die Friend-Map richtig, fuer einen einzelnen Ort nicht.
   */
  start?: { lat: number; lng: number; zoom: number } | null;
  /** Mit welcher Kartenansicht die Karte beginnt (Index in KARTEN_STILE). */
  stilStart?: number;
  /**
   * Vorschau: die Karte ist nur ein Bild. Ziehen und Zoomen sind aus, die
   * Werkzeuge fehlen, und ein Tipp irgendwo auf die Flaeche ruft
   * `onKarteTippen` (Henrik, 21.09.2026, Kasten 7.1).
   */
  vorschau?: boolean;
  onKarteTippen?: () => void;
  /** Beschriftung der Vorschau fuer VoiceOver und `mac:tippen`. */
  vorschauLabel?: string;
}

/** Startausschnitt mit Rueckfall auf Mitteleuropa. */
export function startAusschnitt(start: KartenProps['start']): { lat: number; lng: number; zoom: number } {
  return start && Number.isFinite(start.lat) && Number.isFinite(start.lng)
    ? { lat: Number(start.lat), lng: Number(start.lng), zoom: Number(start.zoom) || 12 }
    : { lat: 51.5, lng: 10, zoom: 4 };
}

/** Eine Nadel, wie sie in die Karte darf: nur bekannte Felder, Farbe geprueft. */
export function nadelDaten(p: Pin) {
  return {
    id: String(p.id ?? ''),
    name: String(p.name ?? ''),
    lat: Number(p.lat),
    lng: Number(p.lng),
    farbe: farbePruefen(p.farbe),
    bild: p.bild ?? null,
    initialen: String(p.initialen ?? ''),
    zusatz: String(p.zusatz ?? ''),
    ungefaehr: !!p.ungefaehr,
  };
}

/**
 * Die drei Kartenansichten hinter dem Ebenen-Knopf. Henrik: "Kartenansicht-
 * Umschalter (Satellit, etc.)".
 *
 * Alle drei Anbieter liefern ohne Schluessel und ohne Vertrag - es entstehen
 * keine Kosten. Dafuer gilt bei allen dreien eine Nutzungsgrenze fuer
 * automatisierte Zugriffe; fuer eine echte Veroeffentlichung braeuchte es
 * einen bezahlten Anbieter. Dieselbe Tabelle steht in `web/public/app.js`.
 */
export const KARTEN_STILE = [
  {
    key: 'standard',
    label: 'Standard',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    quelle: '© OpenStreetMap',
    grund: '#aad3df',
    maxZoom: 19,
  },
  {
    key: 'satellit',
    label: 'Satellit',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    quelle: '© Esri',
    grund: '#0b1a2b',
    maxZoom: 19,
  },
  {
    key: 'gelaende',
    label: 'Gelände',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    quelle: '© OpenTopoMap',
    grund: '#97d2e3',
    maxZoom: 17,
  },
] as const;

/*
 * Eine Farbe aus den Daten, bevor sie in die Karte geht. Dieselbe Ueberlegung
 * wie in web/public/app.js: `profiles.color` darf jeder fuer sich selbst frei
 * setzen, also darf hier nur durch, was wirklich eine Farbe ist.
 */
const FARBE_STANDARD = '#007AFF';
export function farbePruefen(wert?: string | null): string {
  const text = String(wert ?? '').trim();
  if (!text || text.length > 200) return FARBE_STANDARD;
  if (/[<>"'`;\\]/.test(text)) return FARBE_STANDARD;
  if (/^#[0-9a-f]{3,8}$/i.test(text)) return text;
  if (/^rgba?\(\s*[0-9.\s%,/]+\)$/i.test(text)) return text;
  if (/^(linear|radial)-gradient\(\s*[#0-9a-z.,()%\s-]+\)$/i.test(text)) return text;
  return FARBE_STANDARD;
}

/** Leaflet vom eigenen Server (Kasten RS 1, 22.10.2026) — nie von cdnjs. */
export const LEAFLET_CSS = `${WEBSITE}/lib/leaflet-1.9.4/leaflet.css`;
export const LEAFLET_JS = `${WEBSITE}/lib/leaflet-1.9.4/leaflet.js`;
