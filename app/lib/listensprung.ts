import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';

/** So oft ohne eine neu gemessene Zeile, dann gibt der Sprung auf. Kommt die Liste voran, darf er weiter. */
const VERSUCHE = 10;
const PAUSE_MS = 120;

interface Liste {
  scrollToIndex: (z: { index: number; animated?: boolean; viewPosition?: number }) => void;
  scrollToOffset: (z: { offset: number; animated?: boolean }) => void;
}

/**
 * An einen Beitrag springen, dessen Zeile womöglich noch nicht gemessen ist (OF
 * Allein 22). Dann erst ans Ende des Gemessenen, damit weitere Zeilen entstehen,
 * und noch einmal. Das Ziel ist die Kennung, nicht der Platz: Ordnet sich die Liste
 * dazwischen neu, wird der Platz neu gesucht. Ein neues Ziel bricht das alte ab.
 */
export function useListensprung(liste: RefObject<Liste | null>, eintraege: { id: string }[], viewPosition?: number) {
  const stand = useRef(eintraege);
  stand.current = eintraege;
  const ziel = useRef<{ id: string; versuche: number; gemessen: number } | null>(null);
  const uhr = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(uhr.current), []);

  const los = useCallback(() => {
    const index = ziel.current ? stand.current.findIndex((e) => e.id === ziel.current!.id) : -1;
    if (index < 0) ziel.current = null;
    else liste.current?.scrollToIndex({ index, viewPosition, animated: false });
  }, [liste, viewPosition]);

  const springen = useCallback((id: string) => {
    clearTimeout(uhr.current);
    ziel.current = { id, versuche: 0, gemessen: -1 };
    los();
  }, [los]);

  const onScrollToIndexFailed = useCallback(({ index, averageItemLength, highestMeasuredFrameIndex: gemessen }: { index: number; averageItemLength: number; highestMeasuredFrameIndex: number }) => {
    clearTimeout(uhr.current);
    const z = ziel.current;
    if (!z) return;
    if (gemessen > z.gemessen) { z.gemessen = gemessen; z.versuche = 0; }
    if (++z.versuche > VERSUCHE) { ziel.current = null; return; }
    liste.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
    uhr.current = setTimeout(los, PAUSE_MS);
  }, [liste, los]);

  /** Wer selbst zieht, wird nicht weitergeschoben. */
  const abbrechen = useCallback(() => { clearTimeout(uhr.current); ziel.current = null; }, []);
  return { springen, onScrollToIndexFailed, abbrechen };
}
