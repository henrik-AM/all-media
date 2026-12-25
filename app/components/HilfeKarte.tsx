import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import type { HilfeStelle } from '../../gemeinsam/hilfe';

const Hilfe = require('../../gemeinsam/hilfe') as typeof import('../../gemeinsam/hilfe');

/** Eine Stelle mit Nummer zum Antippen. Die Nummer bleibt lesbar, wenn das Gerät nicht telefonieren kann. */
const Stelle = ({ stelle, onFehler }: { stelle: HilfeStelle; onFehler: (text: string) => void }) => (
  <Druck
    style={styles.stelle}
    onPress={() => { onFehler(''); Linking.openURL(Hilfe.telLink(stelle.nummer)).catch(() => onFehler(Hilfe.TEXTE.fehler)); }}
    accessibilityRole="button"
    accessibilityLabel={`${stelle.name} anrufen: ${stelle.nummer}`}
    testID={`hilfe-${stelle.id}`}
  >
    <Ionicons name="call-outline" size={20} color={colors.brand} />
    <View style={styles.stelleText}>
      <Text style={styles.name}>{stelle.name}</Text>
      <Text style={styles.nummer}>{stelle.nummer}</Text>
      <Text style={styles.zeit}>{stelle.zeit}</Text>
    </View>
  </Druck>
);

interface Props {
  /** 'suche' steht an Stelle der Treffer und sagt, was mit der Eingabe passiert. */
  art?: 'suche' | 'blatt';
}

/** Hilfe in schwierigen Momenten (OF Allein 17). Texte und Nummern: gemeinsam/hilfe.js. */
export const HilfeKarte = ({ art = 'blatt' }: Props) => {
  useFarbthema();
  const [fehler, setFehler] = useState('');
  return (
    <View style={styles.karte} testID="hilfe-karte">
      <Text style={styles.titel} accessibilityRole="header">{Hilfe.TEXTE.titel}</Text>
      <Text style={styles.text}>{Hilfe.TEXTE.text}</Text>
      {!!fehler && <Text style={styles.fehler} accessibilityRole="alert">{fehler}</Text>}
      {Hilfe.STELLEN.map((s) => <Stelle key={s.id} stelle={s} onFehler={setFehler} />)}
      {Hilfe.LINKS.map((l) => (
        <Druck
          key={l.id}
          style={styles.link}
          onPress={() => { setFehler(''); Linking.openURL(l.url).catch(() => setFehler(Hilfe.TEXTE.linkFehler + l.url)); }}
          accessibilityRole="link"
          testID={`hilfe-${l.id}`}
        >
          <Text style={styles.linkText}>{l.name}</Text>
          <Ionicons name="open-outline" size={16} color={colors.brand} />
        </Druck>
      ))}
      <Text style={styles.zeit}>{Hilfe.TEXTE.andere}</Text>
      {art === 'suche' && <Text style={styles.zeit}>{Hilfe.TEXTE.suche}</Text>}
    </View>
  );
};

/** Dieselbe Karte an Stelle einer Trefferliste. */
export const HilfeStattTreffer = () => (
  <ScrollView contentContainerStyle={styles.seite} keyboardShouldPersistTaps="handled">
    <HilfeKarte art="suche" />
  </ScrollView>
);

/** Als eigenes Blatt: nach dem Veröffentlichen eines Beitrags. */
export const HilfeBlatt = ({ onClose }: { onClose: () => void }) => (
  <SheetRahmen visible begrenzt title={Hilfe.TEXTE.knopf} onClose={onClose}>
    <ScrollView contentContainerStyle={styles.seite}><HilfeKarte /></ScrollView>
  </SheetRahmen>
);

/** Elterntelefon im Elternbereich. */
export const HilfeEltern = () => {
  useFarbthema();
  const [fehler, setFehler] = useState('');
  return (
    <View style={[styles.karte, styles.eltern]} testID="hilfe-elternbereich">
      <Text style={styles.name}>{Hilfe.TEXTE.eltern}</Text>
      {!!fehler && <Text style={styles.fehler} accessibilityRole="alert">{fehler}</Text>}
      <Stelle stelle={Hilfe.ELTERN} onFehler={setFehler} />
    </View>
  );
};

const styles = themenStyles((farben) => ({
  seite: { padding: spacing.lg, paddingBottom: spacing.xxl },
  karte: {
    gap: spacing.sm, padding: spacing.lg, borderRadius: radius.md, backgroundColor: farben.surface2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: farben.border,
  },
  eltern: { margin: spacing.lg },
  titel: { ...typography.h2, color: farben.text },
  text: { ...typography.body, color: farben.text },
  stelle: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, minHeight: 56,
    borderRadius: radius.md, backgroundColor: farben.surface,
  },
  stelleText: { flex: 1, gap: 2 },
  name: { ...typography.name, color: farben.text },
  nummer: { ...typography.body, fontWeight: '700', color: farben.brand },
  zeit: { ...typography.small, color: farben.text2 },
  link: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  linkText: { ...typography.body, fontWeight: '600', color: farben.brand },
  fehler: { ...typography.small, color: farben.danger },
}));
