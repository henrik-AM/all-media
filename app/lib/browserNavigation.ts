import type { AreaKey, SubKey } from '../constants/navigation';

export interface BrowserAnsicht<T> {
  area: AreaKey;
  sub: SubKey;
  overlay: T;
  overlaySchluessel: string;
  beitrag: string | null;
}

export type BrowserZiel =
  | { art: 'einladung' | 'profil' | 'story' | 'beitrag'; id: string };

export const browserTab = (): { area: AreaKey; sub: SubKey } | null => null;
export const browserZiel = (): BrowserZiel | null => null;
export const browserZielEntfernen = (_ziel: BrowserZiel) => {};
export function useBrowserNavigation<T>(
  _ansicht: BrowserAnsicht<T>,
  _anwenden: (ansicht: BrowserAnsicht<T>) => void,
) {}
