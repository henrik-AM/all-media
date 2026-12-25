import React, { useRef, useState } from 'react';
import { Keyboard, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text, TextInput } from './AppText';
import { Druck } from './Druck';
import { HilfeKarte } from './HilfeKarte';
import { SheetRahmen } from './SheetRahmen';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { hilfeSuchen } from '../lib/hilfethemen';

const Hilfe = require('../../gemeinsam/hilfe') as typeof import('../../gemeinsam/hilfe');

export const HilfebereichSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const [suche, setSuche] = useState('');
  const [offen, setOffen] = useState<string | null>(null);
  const liste = useRef<ScrollViewInstance>(null);
  const krise = Hilfe.istKrise(suche);
  const [hilfe, setHilfe] = useState(false);
  const kapitel = krise ? [] : hilfeSuchen(suche);

  const sucheAendern = (text: string) => {
    setSuche(text);
    setOffen(null);
    liste.current?.scrollTo({ y: 0, animated: false });
  };

  return (
    <SheetRahmen visible hoch title="Hilfebereich" onClose={onClose}>
      <View style={styles.suche}>
        <Ionicons name="search-outline" color={colors.text2} size={19} />
        <TextInput
          accessibilityLabel="Hilfe durchsuchen"
          placeholder="Funktion oder Problem suchen"
          placeholderTextColor={colors.text2}
          style={styles.eingabe}
          value={suche}
          onChangeText={sucheAendern}
          autoCorrect={false}
          returnKeyType="search"
          maxLength={120}
        />
        {suche.length > 0 && (
          <Druck
            accessibilityRole="button"
            accessibilityLabel="Suche leeren"
            onPress={() => sucheAendern('')}
            hitSlop={8}
          >
            <Ionicons name="close-circle" color={colors.text2} size={21} />
          </Druck>
        )}
      </View>
      <ScrollView
        ref={liste}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.inhalt}
      >
        {/* OF Allein 17 (DSA-Leitlinien Rn. 78): der direkte Weg zu Hilfsangeboten. */}
        {!suche.trim() && (
          <Druck
            style={styles.hilfeKnopf}
            onPress={() => setHilfe((an) => !an)}
            accessibilityRole="button"
            accessibilityState={{ expanded: hilfe }}
            testID="hilfe-knopf"
          >
            <Ionicons name="heart-outline" color={colors.brand} size={20} />
            <Text style={styles.artikeltitel}>{Hilfe.TEXTE.knopf}</Text>
            <Ionicons name={hilfe ? 'chevron-up' : 'chevron-down'} color={colors.text2} size={16} />
          </Druck>
        )}
        {(krise || (hilfe && !suche.trim())) && <HilfeKarte art={krise ? 'suche' : 'blatt'} />}
        {!krise && <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.haupttitel}>
          {suche.trim() ? 'Suchergebnisse' : 'Inhaltsverzeichnis'}
        </Text>}
        {!krise && kapitel.length === 0 && (
          <Text style={styles.artikeltext}>Keine passenden Themen. Versuche ein kürzeres Stichwort, etwa „Konto“ oder „Meldung“.</Text>
        )}
        {kapitel.map((gruppe) => (
          <View key={gruppe.titel} style={styles.kapitel}>
            <Text accessibilityRole="header" style={styles.kapiteltitel}>{gruppe.titel}</Text>
            <View style={styles.karte}>
              {gruppe.artikel.map((artikel, index) => {
                const ausgeklappt = offen === artikel.titel;
                return (
                  <View key={artikel.titel} style={index > 0 && styles.trennlinie}>
                    <Druck
                      style={styles.zeile}
                      onPress={() => {
                        Keyboard.dismiss();
                        setOffen(ausgeklappt ? null : artikel.titel);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={artikel.titel}
                      accessibilityState={{ expanded: ausgeklappt }}
                    >
                      <Text style={styles.artikeltitel}>{artikel.titel}</Text>
                      <Ionicons name={ausgeklappt ? 'chevron-up' : 'chevron-down'} color={colors.text2} size={16} />
                    </Druck>
                    {ausgeklappt && (
                      <View style={styles.artikel}>
                        <Text style={styles.artikeltext}>{artikel.erklaerung}</Text>
                        <Text style={styles.artikeltext}>{artikel.loesung}</Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  suche: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    marginHorizontal: spacing.lg, marginTop: spacing.md,
    borderRadius: radius.md, backgroundColor: farben.surface2,
    borderWidth: StyleSheet.hairlineWidth, borderColor: farben.border,
    paddingHorizontal: spacing.md,
  },
  eingabe: { ...typography.body, flex: 1, color: farben.text, paddingVertical: spacing.sm, minHeight: 46 },
  inhalt: { padding: spacing.lg, gap: spacing.md },
  haupttitel: { ...typography.body, color: farben.text, fontWeight: '700' },
  kapitel: { gap: spacing.xs, paddingBottom: spacing.sm },
  kapiteltitel: { ...typography.small, color: farben.text2, fontWeight: '700' },
  karte: { borderWidth: StyleSheet.hairlineWidth, borderColor: farben.border, borderRadius: radius.md },
  trennlinie: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: farben.border },
  hilfeKnopf: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, minHeight: 52,
    borderRadius: radius.md, borderWidth: 1, borderColor: farben.brand,
  },
  zeile: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: 46,
  },
  artikeltitel: { ...typography.body, flex: 1, color: farben.text },
  artikel: { gap: spacing.sm, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
  artikeltext: { ...typography.body, color: farben.text2 },
}));
