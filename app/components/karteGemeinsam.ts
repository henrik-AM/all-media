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
}

export interface KartenSteuerung {
  zoomAuf: (pinId: string) => void;
  zuruecksetzen: () => void;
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
    maxZoom: 19,
  },
  {
    key: 'satellit',
    label: 'Satellit',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    quelle: '© Esri',
    maxZoom: 19,
  },
  {
    key: 'gelaende',
    label: 'Gelände',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    quelle: '© OpenTopoMap',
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
