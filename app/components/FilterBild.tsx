/**
 * Ein Bild mit einem Kamerafilter darüber.
 *
 * Steht an drei Stellen: in der Kamera als Vorschau, im Insight-Betrachter
 * beim Empfänger und in der Insight-Sammlung. Dass es dieselbe Komponente
 * ist, ist der Punkt — sonst sähe die Aufnahme beim Verschicken anders aus
 * als beim Ansehen, und niemand könnte sagen, welche Fassung die richtige
 * ist.
 *
 * Wie die Filter gebaut sind, steht in constants/filter.ts.
 */

import React from 'react';
import { Image, Platform, StyleSheet, View, ViewStyle } from 'react-native';
import { filterTon, filterZu } from '../constants/filter';

interface Props {
  uri: string;
  /** Der gespeicherte Filtername, z. B. „warm". */
  filter?: string | null;
  style?: ViewStyle;
  /** Ein Video zeigt hier nur das erste Bild — bewegt wird es anderswo. */
  passform?: 'cover' | 'contain';
}

export const FilterBild = ({ uri, filter, style, passform = 'cover' }: Props) => {
  return (
    <View style={[styles.rahmen, style]} collapsable={false}>
      <Image source={{ uri }} style={styles.bild} resizeMode={passform} />
      <FilterUeberlagerung filter={filter} />
    </View>
  );
};

/** Android kennt Mischmodi erst ab Version 10. */
const MISCHT = Platform.OS !== 'android' || Number(Platform.Version) >= 29;

/**
 * OF Allein 29: echtes S/W auch im laufenden Sucher. Der Simulator hat keine Kamera,
 * am iPhone ist es noch nicht gesehen. Steht dort eine graue Fläche statt des Bildes,
 * hier auf `Platform.OS === 'web'` zurückstellen, dann gilt wieder die Tönung.
 */
const SUCHER_MISCHT = Platform.OS !== 'android';

/**
 * Die Farbschicht. Sie mischt sich nur mit Geschwistern im selben Elternteil:
 * Es muss `collapsable={false}` tragen, und dazwischen darf keine Hülle liegen,
 * sonst steht dort eine graue Fläche statt des Bildes.
 */
export const FilterTon = ({ filter, sucher }: { filter?: string | null; sucher?: boolean }) => {
  // Android zeichnet den Sucher in eine eigene Ebene des Systems, an der der Mischmodus
  // vorbeigeht. Auf dem iPhone ist er eine gewöhnliche Ebene (AVCaptureVideoPreviewLayer).
  const t = filterTon(filterZu(filter), MISCHT && !(sucher && !SUCHER_MISCHT));
  if (!t.staerke) return null;
  return (
    <View
      pointerEvents="none"
      testID="filter-ton"
      style={[StyleSheet.absoluteFill as any, { backgroundColor: t.ton }, t.staerke < 1 && { opacity: t.staerke }, !!t.modus && { mixBlendMode: t.modus }]}
    />
  );
};

/** `sucher`: liegt über dem laufenden Kamerabild. */
export const FilterUeberlagerung = ({ filter, sucher }: { filter?: string | null; sucher?: boolean }) => {
  const f = filterZu(filter);
  return (
    <>
    <FilterTon filter={filter} sucher={sucher} />
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="kamera-filter-ueberlagerung">
      {/*
       * Die Abdunkelung der Ecken. Vier schmale Streifen statt eines echten
       * Verlaufs: ein Verlauf bräuchte expo-linear-gradient, und die vier
       * Kanten reichen, um dem Bild Tiefe zu geben.
       */}
      {Boolean(f.ecken) && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill as any}>
          <View style={[styles.kante, styles.oben, { opacity: f.ecken }]} />
          <View style={[styles.kante, styles.unten, { opacity: f.ecken }]} />
          <View style={[styles.kante, styles.links, { opacity: f.ecken }]} />
          <View style={[styles.kante, styles.rechts, { opacity: f.ecken }]} />
        </View>
      )}
    </View>
    </>
  );
};

const styles = StyleSheet.create({
  rahmen: { overflow: 'hidden', backgroundColor: '#000' },
  bild: { width: '100%', height: '100%' },
  kante: { position: 'absolute', backgroundColor: '#000' },
  oben: { top: 0, left: 0, right: 0, height: '16%' },
  unten: { bottom: 0, left: 0, right: 0, height: '16%' },
  links: { top: 0, bottom: 0, left: 0, width: '10%' },
  rechts: { top: 0, bottom: 0, right: 0, width: '10%' },
});
