import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { EmptyState } from './EmptyState';
import { useDaten } from '../contexts/DatenContext';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

/** Steht auf der eigenen Profilseite, solange das eigene Profil fehlt: lädt noch, oder ging schief. */
export const ProfilLaden = () => {
  useFarbthema();
  const { fehler, laedt, geladen, neuLaden } = useDaten();
  // Fertig geladen und trotzdem kein Profil: auch das ist ein Fehler, kein ewiger Kreisel.
  if (laedt || !(fehler || geladen)) {
    return (
      <View style={styles.mitte} testID="eigenes-profil-laedt" accessibilityRole="progressbar" accessibilityLabel="Profil wird geladen">
        <ActivityIndicator color={colors.brand} />
        <Text style={styles.text}>Profil wird geladen …</Text>
      </View>
    );
  }
  return (
    <View>
      <EmptyState icon="cloud-offline-outline" title="Profil nicht geladen" text="Dein Profil konnte nicht geladen werden." />
      <Druck testID="eigenes-profil-nochmal" accessibilityRole="button" style={styles.knopf} onPress={() => void neuLaden()}>
        <Text style={styles.knopfText}>Erneut versuchen</Text>
      </Druck>
    </View>
  );
};

const styles = themenStyles((colors) => ({
  mitte: { paddingVertical: 56, alignItems: 'center', gap: spacing.sm },
  text: { color: colors.text2, ...typography.preview },
  knopf: { alignSelf: 'center', marginTop: -32, paddingHorizontal: 18, paddingVertical: 11, borderRadius: radius.md, backgroundColor: colors.surface2 },
  knopfText: { color: colors.text, ...typography.name },
}));
