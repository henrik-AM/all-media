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
 *
 * Android meldet eine neue Höhe, bevor die Liste sie selbst übernommen hat, und
 * kappt den Sprung dann an der alten: der Feed stand zwischen zwei Reels. Darum
 * gilt die Stelle erst, wenn die Liste sie bestätigt; bis dahin wird nachgefasst.
 */
/** So lange muss die Höhe stillstehen, bevor der Inhalt als fertig gilt. */
const RUHE = 1200;
/** Abstand und Zahl der Versuche, bis die Liste die Stelle bestätigt. */
const NACHFASSEN = 60;
const VERSUCHE = 25;

export function useScrollstelle(
  merk?: Pick<Merkzettel, 'y'>,
  /** Feeds bringen ihre eigene Liste mit und springen bei einem Ziel selbst. */
  { liste, aus = false }: { liste?: RefObject<{ scrollToOffset: (z: { offset: number; animated?: boolean }) => void } | null>; aus?: boolean } = {}
) {
  const ref = useRef<ScrollViewInstance>(null);
  const ziel = useRef(aus ? 0 : merk?.y ?? 0);
  const sicht = useRef(0);
  const inhalt = useRef(0);
  /** Vorläufig ans Ende gesprungen: dieses Scrollen ist kein eigenes. */
  const vorlaeufig = useRef(-1);
  const ruhe = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Gesprungen, aber von der Liste noch nicht bestätigt. */
  const soll = useRef(0);
  const nachfassen = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (ruhe.current) clearTimeout(ruhe.current);
    if (nachfassen.current) clearTimeout(nachfassen.current);
  }, []);
  const springen = (y: number) => {
    if (liste) liste.current?.scrollToOffset({ offset: y, animated: false });
    else ref.current?.scrollTo({ y, animated: false });
  };
  const bestaetigen = (rest: number) => {
    if (nachfassen.current) clearTimeout(nachfassen.current);
    nachfassen.current = setTimeout(() => {
      if (soll.current <= 0) return;
      if (rest <= 0) { soll.current = 0; return; }
      springen(soll.current);
      bestaetigen(rest - 1);
    }, NACHFASSEN);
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
    soll.current = y;
    springen(y);
    bestaetigen(VERSUCHE);
  };
  return {
    ref,
    scrollEventThrottle: 16,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { y } = e.nativeEvent.contentOffset;
      if (soll.current > 0) {
        // An der noch alten Höhe gekappt: nicht merken, es wird nachgefasst.
        if (Math.abs(y - soll.current) >= 2 && e.nativeEvent.contentSize.height < inhalt.current - 1) return;
        soll.current = 0;
      }
      // Noch vor dem Wiederherstellen, oder der eigene Sprung ans Ende.
      if (ziel.current > 0 && (y <= 0 || Math.abs(y - vorlaeufig.current) < 2)) return;
      ziel.current = 0;
      if (merk) merk.y = Math.max(0, y);
    },
    // Wer selbst zieht, wird nicht zurückgeholt.
    onScrollBeginDrag: () => { ziel.current = 0; soll.current = 0; },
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
