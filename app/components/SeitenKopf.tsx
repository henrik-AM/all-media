import React from 'react';
import { StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { Druck } from './Druck';
import { useFarbthema, colors, spacing, themenStyles, typography } from '../constants/design';

interface Props {
  titel: string;
  /** Klein über dem Titel, z. B. „Konto“. */
  oberthema?: string;
  /** Pfeil links. Ohne ihn steht dort `links`. */
  onZurueck?: () => void;
  links?: React.ReactNode;
  rechts?: React.ReactNode;
  testID?: string;
}

/**
 * Kopf einer eigenen Seite: links der Pfeil mit voller Tippfläche (44 × 44),
 * der Titel genau in der Mitte — auch wenn links und rechts verschieden breit
 * sind („Abbrechen“ / „Fertig“). Bei großer Schrift bricht der Titel um.
 */
export const SeitenKopf = ({ titel, oberthema, onZurueck, links, rechts, testID }: Props) => {
  useFarbthema();
  return (
    <View style={styles.kopf}>
      <View style={styles.seite}>
        {onZurueck ? (
          <Druck style={styles.knopf} onPress={onZurueck} hitSlop={8} accessibilityRole="button" accessibilityLabel="Zurück" testID={testID}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Druck>
        ) : links}
      </View>
      <View style={styles.mitte}>
        {!!oberthema && <Text style={styles.ober} testID="seite-oberthema">{oberthema}</Text>}
        <Text style={styles.titel} numberOfLines={2} accessibilityRole="header">{titel}</Text>
      </View>
      <View style={[styles.seite, styles.rechts]}>{rechts}</View>
    </View>
  );
};

/** Textknopf im Seitenkopf („Abbrechen“, „Fertig“). */
export const kopfKnopfStil = { minHeight: 44, justifyContent: 'center' } as const;

const styles = themenStyles((colors) => ({
  kopf: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 52,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  // Beide Seiten gleich breit: nur so steht der Titel wirklich mittig.
  seite: { flexGrow: 1, flexShrink: 0, flexBasis: 0, minWidth: 'auto', alignItems: 'flex-start', justifyContent: 'center' },
  rechts: { alignItems: 'flex-end' },
  knopf: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mitte: { flexShrink: 1, alignItems: 'center', paddingHorizontal: spacing.sm },
  titel: { ...typography.name, fontSize: 17, color: colors.text, textAlign: 'center' },
  ober: { fontSize: 11.5, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: colors.brand },
}));
