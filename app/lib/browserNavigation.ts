import type { AreaKey, SubKey } from '../constants/navigation';

export interface BrowserAnsicht<T> {
  area: AreaKey;
  sub: SubKey;
  overlay: T;
  overlaySchluessel: string;
  beitrag: string | null;
  /** Rückweg des einzeln geöffneten Beitrags; Aufbau siehe BeitragDavor in App.tsx. */
  davor: any;
  settingsVon: AreaKey | null;
  /** Der einzeln geöffnete Abschnitt der Einstellungen. */
  settingsNur: string | null;
  /** Die offene Liste der Einstellungen („Mein Verlauf“). */
  settingsListe: string | null;
  /** Profilsuche, die aus einer Liste der Einstellungen kam. */
  sucheVon: 'glocke' | 'gefolgt' | null;
  /** Merkzettel der Feeds zu dieser Ansicht. */
  feed: any;
}

export type BrowserZiel =
  | { art: 'einladung' | 'profil' | 'story' | 'beitrag'; id: string };

export const browserTab = (): { area: AreaKey; sub: SubKey } | null => null;
export const browserZiel = (): BrowserZiel | null => null;
export const browserZielEntfernen = (_ziel: BrowserZiel) => {};
export function useBrowserNavigation<T>(
  _ansicht: BrowserAnsicht<T>,
  _anwenden: (ansicht: BrowserAnsicht<T>) => BrowserAnsicht<T>,
  _zurueckGemeint: { current: boolean },
  _abfangen?: () => boolean,
) {}
