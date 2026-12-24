import { useEffect, useRef } from 'react';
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
 * Ist der Inhalt kürzer geworden, geht es nach kurzer Ruhe ans Ende; wächst er
 * danach doch noch, wird die alte Stelle nachgeholt.
 */
/** So lange muss die Höhe stillstehen, bevor der Inhalt als fertig gilt. */
const RUHE = 1200;

export function useScrollstelle(
  merk?: Pick<Merkzettel, 'y'>,
  /** Feeds bringen ihre eigene Liste mit und springen bei einem Ziel selbst. */
  { liste, aus = false, hin }: { liste?: RefObject<{ scrollToOffset: (z: { offset: number; animated?: boolean }) => void } | null>; aus?: boolean; hin?: { current: (y: number) => void } } = {}
) {
  const ref = useRef<ScrollViewInstance>(null);
  const ziel = useRef(aus ? 0 : merk?.y ?? 0);
  const sicht = useRef(0);
  const inhalt = useRef(0);
  /** Vorläufig ans Ende gesprungen: dieses Scrollen ist kein eigenes. */
  const vorlaeufig = useRef(-1);
  const ruhe = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (ruhe.current) clearTimeout(ruhe.current); }, []);
  const springen = (y: number) => {
    if (liste) liste.current?.scrollToOffset({ offset: y, animated: false });
    else ref.current?.scrollTo({ y, animated: false });
  };
  const versuchen = () => {
    if (ruhe.current) clearTimeout(ruhe.current);
    ruhe.current = null;
    if (ziel.current <= 0 || !sicht.current) return;
    const ende = inhalt.current - sicht.current;
    if (ende < ziel.current - 1) {
      ruhe.current = setTimeout(() => {
        if (ziel.current <= 0 || ende <= 0) return;
        vorlaeufig.current = ende;
        springen(ende);
      }, RUHE);
      return;
    }
    const y = ziel.current;
    ziel.current = 0;
    springen(y);
  };
  // Der Inhalt wurde ausgetauscht: an diese Stelle, sobald er hoch genug ist.
  if (hin) hin.current = (y) => {
    ziel.current = y;
    if (merk) merk.y = y;
    if (y > 0) versuchen(); else springen(0);
  };
  return {
    ref,
    scrollEventThrottle: 16,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { y } = e.nativeEvent.contentOffset;
      // Noch vor dem Wiederherstellen, oder der eigene Sprung ans Ende.
      if (ziel.current > 0 && (y <= 0 || Math.abs(y - vorlaeufig.current) < 2)) return;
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
