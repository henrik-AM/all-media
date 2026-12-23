import { useRef } from 'react';
import type { RefObject } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';
import type { Merkzettel } from './rueckweg';

/**
 * Merkt sich die Scrollstelle einer Ansicht und stellt sie beim Zurückkommen
 * wieder her (Messenger-Feedback 23.12., Kasten 1.1).
 *
 * Der Inhalt lädt teils nach (Medien, Mitglieder). Darum wird erst gescrollt,
 * wenn er hoch genug ist, und gar nicht mehr, sobald selbst gescrollt wurde.
 * `contentOffset` reicht nicht: es wirkt nur beim Aufbau und nicht im Browser.
 */
export function useScrollstelle(
  merk?: Pick<Merkzettel, 'y'>,
  /** Feeds bringen ihre eigene Liste mit und springen bei einem Ziel selbst. */
  { liste, aus = false }: { liste?: RefObject<{ scrollToOffset: (z: { offset: number; animated?: boolean }) => void } | null>; aus?: boolean } = {}
) {
  const ref = useRef<ScrollViewInstance>(null);
  const ziel = useRef(aus ? 0 : merk?.y ?? 0);
  const sicht = useRef(0);
  const inhalt = useRef(0);
  const versuchen = () => {
    if (ziel.current <= 0 || !sicht.current || inhalt.current - sicht.current < ziel.current - 1) return;
    const y = ziel.current;
    ziel.current = 0;
    if (liste) liste.current?.scrollToOffset({ offset: y, animated: false });
    else ref.current?.scrollTo({ y, animated: false });
  };
  return {
    ref,
    scrollEventThrottle: 16,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { y } = e.nativeEvent.contentOffset;
      if (ziel.current > 0 && y <= 0) return; // noch vor dem Wiederherstellen
      ziel.current = 0;
      if (merk) merk.y = Math.max(0, y);
    },
    onLayout: (e: LayoutChangeEvent) => {
      sicht.current = e.nativeEvent.layout.height;
      versuchen();
    },
    onContentSizeChange: (_breite: number, hoehe: number) => {
      inhalt.current = hoehe;
      versuchen();
    },
  };
}
