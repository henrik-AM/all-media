/**
 * E16-4 / 4.7: React-Native-Modals liegen über jeder normalen Ansicht — auch
 * über der Decke der Bildschirmsperre. Solange die Sperre zu ist, legt dieses
 * Modal eine eigene Decke über seinen Inhalt. Der Inhalt bleibt eingehängt
 * (Gegenprüfung R1, Befund 10: ein Entwurf wie „Community erstellen“ darf beim
 * Sperren nicht verloren gehen). Sonst wie das Original.
 */
import React from 'react';
import { Modal as RNModal, Platform, StyleSheet, View, type ModalProps } from 'react-native';
import { browserBreite } from '../lib/browserBreite';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { entsperrenAusloesen, useSperreZu } from '../lib/sperre';
import { colors, spacing, themenStyles, typography } from '../constants/design';

export const SperrDecke = () => (
  <View style={[StyleSheet.absoluteFill, styles.decke]} testID="sperr-decke" accessibilityViewIsModal>
    <Ionicons name="lock-closed" size={30} color={colors.brand} />
    <Text style={styles.titel}>All Media ist gesperrt</Text>
    <Druck onPress={entsperrenAusloesen} style={styles.knopf} accessibilityRole="button" accessibilityLabel="Entsperren" testID="sperr-decke-entsperren">
      <Text style={styles.knopfText}>Entsperren</Text>
    </Druck>
  </View>
);

export const Modal = (p: ModalProps) => {
  const zu = useSperreZu();
  return (
    // R2 Befund 4: verdeckter Inhalt ist auch für Bedienungshilfen (TalkBack/VoiceOver)
    // weg, und „Zurück“ des Systems schließt während der Sperre nichts.
    <RNModal {...p} onRequestClose={zu ? () => undefined : p.onRequestClose}>
      <View
        style={[{ flex: 1 }, Platform.OS === 'web' && !p.transparent && { width: '100%', maxWidth: browserBreite(Infinity), alignSelf: 'center' }]}
        importantForAccessibility={zu ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={zu}
      >
        {p.children}
      </View>
      {zu && <SperrDecke />}
    </RNModal>
  );
};

const styles = themenStyles((colors) => ({
  decke: { backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: spacing.md, zIndex: 1000, elevation: 1000 },
  titel: { ...typography.h3, color: colors.text },
  knopf: { paddingHorizontal: spacing.xl, paddingVertical: spacing.md, borderRadius: 12, backgroundColor: colors.brand },
  knopfText: { ...typography.h3, color: colors.white },
}));
