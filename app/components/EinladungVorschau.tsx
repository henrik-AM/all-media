import React from 'react';
import { View } from 'react-native';
import { Text } from './AppText';
import { useFarbthema, spacing, themenStyles, typography } from '../constants/design';
import type { EinladungVorschau as Vorschau } from '../lib/aktionen';

const Beitritt = require('../../gemeinsam/beitritt') as typeof import('../../gemeinsam/beitritt');

/** Wohin eine Einladung führt — steht über dem Knopf „Beitreten“ (OF Allein 17). */
export const EinladungVorschau = ({ e }: { e: Vorschau }) => {
  useFarbthema();
  return (
    <View style={styles.block} testID="einladung-vorschau">
      <Text style={styles.name}>{e.name}</Text>
      {e.unterthema ? <Text style={styles.text}>Unterthema: {e.unterthema}</Text> : null}
      <Text style={styles.leise}>{e.privat ? 'Private' : 'Öffentliche'} Community · {Beitritt.anzahlText(e.mitglieder)}</Text>
      <Text style={styles.leise}>Du trittst erst bei, wenn du auf „Beitreten“ tippst.</Text>
    </View>
  );
};

const styles = themenStyles((farben) => ({
  block: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  name: { ...typography.h2, color: farben.text },
  text: { ...typography.body, color: farben.text },
  leise: { ...typography.body, color: farben.text2 },
}));
