/*
 * Lizenzhinweise (OF Allein 24): offene Software, die App und Website ausliefern.
 * Liste und Texte kommen aus gemeinsam/lizenzen.js, erzeugt von app/tools/lizenzen.js.
 */
import React, { useState } from 'react';
import { FlatList, Linking, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { Text } from './AppText';
import { Druck } from './Druck';
import { colors, spacing, themenStyles, typography, useFarbthema } from '../constants/design';

const Lizenzen = require('../../gemeinsam/lizenzen') as typeof import('../../gemeinsam/lizenzen');

export const Lizenzliste = () => {
  useFarbthema();
  const [liste] = useState(() => Lizenzen.liste());
  const [offen, setOffen] = useState<string | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const oeffnen = (id: string, url: string) => {
    setFehler(null);
    Linking.openURL(url).catch(() => setFehler(id));
  };
  return (
    <FlatList
      testID="rechtstext-lizenzen"
      data={liste}
      keyExtractor={(l) => l.id}
      extraData={`${offen}|${fehler}`}
      contentContainerStyle={styles.inhalt}
      ListHeaderComponent={<Text style={styles.einleitung}>{Lizenzen.EINLEITUNG}</Text>}
      renderItem={({ item: l }) => {
        const auf = offen === l.id;
        return (
          <View style={styles.eintrag}>
            <Druck
              style={styles.zeile}
              onPress={() => setOffen(auf ? null : l.id)}
              accessibilityRole="button"
              accessibilityState={{ expanded: auf }}
              accessibilityLabel={`${l.name}, ${l.lizenz}`}
              testID={`lizenz-${l.id}`}
            >
              <View style={styles.spalte}>
                <Text style={styles.name}>{l.name}</Text>
                <Text style={styles.klein}>{l.version ? `${l.version} · ` : ''}{l.lizenz}</Text>
              </View>
              <Ionicons name={auf ? 'chevron-up' : 'chevron-down'} size={18} color={colors.text3} />
            </Druck>
            {auf && (
              <View style={styles.auf}>
                <Druck onPress={() => oeffnen(l.id, l.url)} accessibilityRole="link" accessibilityLabel={`Quelltext von ${l.name}`} testID="lizenz-quelltext">
                  <Text style={styles.link}>Quelltext: {l.url}</Text>
                </Druck>
                {fehler === l.id && <Text style={styles.text}>Der Link ließ sich nicht öffnen.</Text>}
                <Text style={styles.text} selectable testID="lizenz-text">{l.text}</Text>
              </View>
            )}
          </View>
        );
      }}
    />
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.xxl },
  einleitung: { ...typography.small, color: colors.text2, lineHeight: 20, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg },
  eintrag: { borderBottomWidth: 1, borderBottomColor: colors.border },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, minHeight: 54 },
  spalte: { flex: 1 },
  name: { ...typography.body, color: colors.text },
  klein: { ...typography.small, fontSize: 12, color: colors.text3 },
  auf: { paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.sm },
  link: { ...typography.small, color: colors.brand, lineHeight: 20 },
  text: { ...typography.small, fontSize: 12, color: colors.text2, lineHeight: 18 },
}));
