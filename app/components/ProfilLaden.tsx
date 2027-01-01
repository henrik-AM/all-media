import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { EmptyState } from './EmptyState';
import { useDaten } from '../contexts/DatenContext';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

interface Props {
  /** Anfang der testIDs: `<kennung>-laedt`, `<kennung>-nochmal`. */
  kennung: string;
  laden: string;
  titel: string;
  text: string;
}

/** Steht anstelle von Inhalten, solange der Bestand fehlt: lädt noch, oder ging schief. */
export const BestandLaden = ({ kennung, laden, titel, text }: Props) => {
  useFarbthema();
  const { fehler, laedt, geladen, neuLaden } = useDaten();
  // Fertig geladen und trotzdem nichts da: auch das ist ein Fehler, kein ewiger Kreisel.
  if (laedt || !(fehler || geladen)) {
    return (
      <View style={styles.mitte} testID={`${kennung}-laedt`} accessibilityRole="progressbar" accessibilityLabel={laden}>
        <ActivityIndicator color={colors.brand} />
        <Text style={styles.text}>{laden} …</Text>
      </View>
    );
  }
  return (
    <View>
      <EmptyState icon="cloud-offline-outline" title={titel} text={text} />
      <Druck testID={`${kennung}-nochmal`} accessibilityRole="button" style={styles.knopf} onPress={() => void neuLaden()}>
        <Text style={styles.knopfText}>Erneut versuchen</Text>
      </Druck>
    </View>
  );
};

/** Auf der eigenen Profilseite, solange das eigene Profil fehlt. */
export const ProfilLaden = () => (
  <BestandLaden kennung="eigenes-profil" laden="Profil wird geladen" titel="Profil nicht geladen" text="Dein Profil konnte nicht geladen werden." />
);

const styles = themenStyles((colors) => ({
  mitte: { paddingVertical: 56, alignItems: 'center', gap: spacing.sm },
  text: { color: colors.text2, ...typography.preview },
  knopf: { alignSelf: 'center', marginTop: -32, paddingHorizontal: 18, paddingVertical: 11, borderRadius: radius.md, backgroundColor: colors.surface2 },
  knopfText: { color: colors.text, ...typography.name },
}));
