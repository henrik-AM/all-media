import React from 'react';
import { StyleSheet, } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { useFarbthema, colors, spacing, themenStyles, typography } from '../constants/design';

/**
 * Leiste „Profil wechseln" über die volle Breite. Im Prototyp steht sie über
 * jedem der drei eigenen Profile (Messenger, Videos, Communitys).
 *
 * Sie fuehrt zur Kontoliste - also zum Wechsel auf ein anderes eigenes Konto,
 * nicht zum Wechsel zwischen den drei Profilen desselben Kontos.
 */
export const SwitchBar = ({ onPress, label = 'Profil wechseln' }: { onPress: () => void; label?: string }) => {
  useFarbthema();
  return (
    <Druck style={styles.bar} onPress={onPress}>
      <Text style={styles.text}>{label}</Text>
    </Druck>
  );
};

const styles = themenStyles((colors) => ({
  bar: {
    paddingVertical: 11,
    paddingHorizontal: spacing.lg,
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  text: { ...typography.body, color: colors.text },
}));
