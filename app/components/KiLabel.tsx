/**
 * G15-5 (Schema 171): sichtbares KI-Label.
 *
 * - `art="kachel"`: kleines „KI“ auf einer Vorschau-Kachel
 *   (Profilraster, Explorer, Querformat-Liste), oben links. Der Elternteil muss
 *   `position: relative` (Standard in RN) haben.
 * - `art="zeile"`: Pille „KI-generiert“ neben Name/Titel in der Vollansicht
 *   und im Feed, auf hellem Grund.
 * - `art="video"`: dieselbe Pille auf dunklem Video (Reels, Player).
 * - `art="konto"`: Pille „KI-Konto“ im Profilkopf.
 *
 * Gleicher Text überall aus gemeinsam/kikennzeichnung.js, damit App und
 * künftige Website dasselbe sagen. testID für die Prüfläufe.
 */
import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { colors } from '../constants/design';

const KiKennzeichnung = require('../../gemeinsam/kikennzeichnung') as typeof import('../../gemeinsam/kikennzeichnung');

type Art = 'kachel' | 'zeile' | 'video' | 'konto';

export const KiLabel = ({ art, style }: { art: Art; style?: StyleProp<ViewStyle> }) => {
  if (art === 'kachel') {
    return (
      <View
        testID="ki-label-kachel"
        accessibilityLabel={KiKennzeichnung.LABEL}
        style={[styles.kachel, style]}
        pointerEvents="none"
      >
        <Ionicons name="sparkles" size={10} color={colors.white} />
        <Text style={styles.kachelText}>KI</Text>
      </View>
    );
  }
  const text = art === 'konto' ? KiKennzeichnung.KONTO_LABEL : KiKennzeichnung.LABEL;
  const dunkel = art === 'video';
  return (
    <View
      testID={art === 'konto' ? 'ki-label-konto' : 'ki-label'}
      accessibilityRole="text"
      accessibilityLabel={art === 'konto' ? `${text}. ${KiKennzeichnung.kontoErklaerung()}` : `${text}. ${KiKennzeichnung.BEITRAG_ERKLAERUNG}`}
      style={[styles.pille, dunkel ? styles.pilleDunkel : styles.pilleHell, style]}
    >
      <Ionicons name="sparkles" size={11} color={dunkel ? colors.white : '#5B3FD6'} />
      <Text style={[styles.pilleText, { color: dunkel ? colors.white : '#5B3FD6' }]}>{text}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  kachel: {
    position: 'absolute',
    left: 6,
    top: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  kachelText: { color: colors.white, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  pille: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  pilleHell: { backgroundColor: 'rgba(91,63,214,0.12)' },
  pilleDunkel: { backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.5)' },
  pilleText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.2 },
});
