import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { RefObject } from 'react';
import { Platform } from 'react-native';

/** So oft ohne eine neu gemessene Zeile, dann gibt der Sprung auf. Kommt die Liste voran, darf er weiter. */
const VERSUCHE = 10;
const PAUSE_MS = 120;
/**
 * So oft wird nach der Landung noch einmal hingesprungen. Android kappt einen Sprung an der alten Höhe,
 * wenn die Liste neue Zeilen schon gemessen, ihre Fläche aber noch nicht vergrößert hat, und meldet es
 * nicht. Steht die Zeile richtig, bewegt sich dabei nichts.
 */
const NACHFASSEN = Platform.OS === 'android' ? 8 : 1;
/** So lange hält der Beitrag seinen Platz, während darüber noch etwas nachlädt. */
const HALTEN_MS = 15000;
/** Tasten, mit denen der Browser rollt. */
const ROLLTASTEN = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];

interface Liste {
  scrollToIndex: (z: { index: number; animated?: boolean; viewPosition?: number }) => void;
  scrollToOffset: (z: { offset: number; animated?: boolean }) => void;
  getScrollableNode?: () => unknown;
}

/**
 * Browser: Wird eine Zeile nur verschoben und nicht größer, erfährt die Liste es nicht und springt an den alten
 * Platz. Darum gilt dort die Zeile selbst. Gibt false zurück, solange sie nicht gezeichnet ist.
 */
function anDieZeile(liste: Liste | null, kennung: string): boolean {
  const rahmen = liste?.getScrollableNode?.() as HTMLElement | null | undefined;
  const zeile = rahmen?.querySelector?.(`[data-testid="${kennung}"]`);
  if (!rahmen || !zeile) return false;
  const weg = zeile.getBoundingClientRect().top - rahmen.getBoundingClientRect().top;
  if (Math.abs(weg) >= 1) rahmen.scrollTop += weg;
  return true;
}

/**
 * An einen Beitrag springen, dessen Zeile womöglich noch nicht gemessen ist (OF
 * Allein 22). Dann erst ans Ende des Gemessenen, damit weitere Zeilen entstehen,
 * und noch einmal. Das Ziel ist die Kennung, nicht der Platz: Ordnet sich die Liste
 * dazwischen neu, wird der Platz neu gesucht. Ein neues Ziel bricht das alte ab.
 *
 * Nach der Landung ist es nicht vorbei (OF Allein 25): Storys und „Personen, die du
 * kennen könntest“ laden nach und schoben den Beitrag aus dem Bild. Ändert sich in den
 * ersten Sekunden die Höhe oder die Liste, geht es wieder hin, bis jemand selbst rollt.
 * `kennung`: Anfang der testID einer Zeile, vor der Kennung des Beitrags.
 */
export function useListensprung(liste: RefObject<Liste | null>, eintraege: { id: string }[], viewPosition?: number, kennung?: string) {
  const stand = useRef(eintraege);
  stand.current = eintraege;
  const ziel = useRef<{ id: string; versuche: number; gemessen: number; nachfassen: number; bis: number } | null>(null);
  const uhr = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const verfehlt = useRef(false);
  useEffect(() => () => clearTimeout(uhr.current), []);

  const los = useCallback(() => {
    clearTimeout(uhr.current);
    const z = ziel.current;
    if (!z) return;
    if (z.bis && Date.now() > z.bis) { ziel.current = null; return; }
    const index = stand.current.findIndex((e) => e.id === z.id);
    if (index < 0) { ziel.current = null; return; }
    verfehlt.current = false;
    if (!(Platform.OS === 'web' && kennung && z.bis && anDieZeile(liste.current, kennung + z.id))) liste.current?.scrollToIndex({ index, viewPosition, animated: false });
    // Verfehlt: onScrollToIndexFailed hat den nächsten Versuch schon gestellt.
    if (verfehlt.current || ziel.current !== z) return;
    if (!z.bis) z.bis = Date.now() + HALTEN_MS;
    if (z.nachfassen-- > 0) uhr.current = setTimeout(los, PAUSE_MS);
  }, [liste, viewPosition, kennung]);

  const springen = useCallback((id: string) => {
    ziel.current = { id, versuche: 0, gemessen: -1, nachfassen: NACHFASSEN, bis: 0 };
    los();
  }, [los]);

  const onScrollToIndexFailed = useCallback(({ index, averageItemLength, highestMeasuredFrameIndex: gemessen }: { index: number; averageItemLength: number; highestMeasuredFrameIndex: number }) => {
    clearTimeout(uhr.current);
    verfehlt.current = true;
    const z = ziel.current;
    if (!z) return;
    if (gemessen > z.gemessen) { z.gemessen = gemessen; z.versuche = 0; }
    if (++z.versuche > VERSUCHE) { ziel.current = null; return; }
    liste.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
    uhr.current = setTimeout(los, PAUSE_MS);
  }, [liste, los]);

  /** Höhe oder Reihenfolge der Liste hat sich geändert: Gelandetes wieder an seinen Platz. */
  const nachmessen = useCallback(() => {
    const z = ziel.current;
    if (!z?.bis) return;
    if (Date.now() > z.bis) { clearTimeout(uhr.current); ziel.current = null; return; }
    z.nachfassen = NACHFASSEN;
    clearTimeout(uhr.current);
    uhr.current = setTimeout(los, 0);
  }, [los]);
  useEffect(() => { nachmessen(); }, [eintraege, nachmessen]);

  /** Wer selbst zieht, wird nicht weitergeschoben. */
  const abbrechen = useCallback(() => { clearTimeout(uhr.current); ziel.current = null; }, []);
  /** Für die Liste. Rad, Finger und Tasten meldet der Browser nicht als Ziehen; beim iPhone rollt ein Tipp auf die Statusleiste. */
  const griffe = useMemo(() => ({
    onScrollToTop: abbrechen,
    ...(Platform.OS === 'web' ? {
      onWheel: abbrechen, onTouchMove: abbrechen,
      // Ein Klick auf „Gefällt mir“ ist kein Rollen. Nur wer die Fläche selbst greift, fasst die Rollleiste an; die mittlere Taste rollt überall.
      onPointerDown: (e: any) => { if (e.target === e.currentTarget || e.nativeEvent?.button === 1) abbrechen(); },
      onKeyDown: (e: any) => {
        const taste = e.nativeEvent?.key ?? e.key;
        if (ROLLTASTEN.includes(taste)) { abbrechen(); return; }
        // Tab rollt nur, wenn das nächste Element nicht zu sehen ist.
        const flaeche = e.currentTarget, vorher = flaeche?.scrollTop;
        if (taste === 'Tab') setTimeout(() => { if (flaeche?.scrollTop !== vorher) abbrechen(); }, 0);
      },
    } : null),
  }), [abbrechen]);
  return { springen, onScrollToIndexFailed, abbrechen, nachmessen, griffe };
}
