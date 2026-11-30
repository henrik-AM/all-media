/**
 * Einstellungen 16.11., Kasten 4.1 (E16-4): die Bausteine des einheitlichen
 * Eingabeschemas für Spenden-PIN, Entsperrcode, Passwort und Zwei-Faktor.
 *
 *   SchrittKopf     „Schritt 1 von 2“ + Überschrift + Satz
 *   GeheimFeld      verdeckte Eingabe mit Auge zum Aufdecken
 *   Pruefliste      live: Regel erfüllt ✓, beide Eingaben gleich ✓
 *   AktionsZeile    antippbare Zeile in einer Karte (wie die Einstellungsseite)
 *   HauptKnopf      der eine Knopf unten
 *   Meldung         Fehler oder Erfolg im Blatt (nicht als Toast dahinter)
 *
 * Gegenstück der Website: .geheim-* in web/public/styles.css.
 */
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Text, TextInput } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { colors, radius, spacing, themenStyles, typography } from '../constants/design';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export const SchrittKopf = ({ schritt, titel, text }: { schritt?: string; titel: string; text?: string }) => (
  <View style={styles.kopf}>
    {!!schritt && (
      <Text style={styles.schritt} testID="geheim-schritt">
        {schritt}
      </Text>
    )}
    <Text style={styles.titel} accessibilityRole="header">
      {titel}
    </Text>
    {!!text && <Text style={styles.text}>{text}</Text>}
  </View>
);

export const GeheimFeld = (p: {
  label: string;
  wert: string;
  setzen: (t: string) => void;
  kennung: string;
  laenge?: number;
  ziffern?: boolean;
  offen?: boolean;
  autoFokus?: boolean;
  onFertig?: () => void;
  /**
   * E16-4: was iOS hier anbietet. PIN und Entsperrcode sind keine Passwörter —
   * ohne Angabe hielt iOS „neu + wiederholen“ für ein neues Passwort, blendete
   * „Passwords“ ein und leerte Felder beim erneuten Antippen.
   */
  inhalt?: 'password' | 'newPassword' | 'oneTimeCode';
}) => {
  const [sichtbar, setSichtbar] = useState(Boolean(p.offen));
  return (
    <View style={styles.feld}>
      <Text style={styles.label}>{p.label}</Text>
      <View style={styles.eingabeReihe}>
        <TextInput
          style={styles.input}
          value={p.wert}
          onChangeText={p.setzen}
          secureTextEntry={!sichtbar}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          textContentType={p.inhalt ?? 'oneTimeCode'}
          keyboardType={p.ziffern ? 'number-pad' : 'default'}
          maxLength={p.laenge}
          autoFocus={p.autoFokus}
          returnKeyType="done"
          onSubmitEditing={p.onFertig}
          accessibilityLabel={p.label}
          testID={p.kennung}
        />
        {!p.offen && (
          <Druck
            onPress={() => setSichtbar((s) => !s)}
            hitSlop={10}
            style={styles.auge}
            accessibilityRole="button"
            accessibilityLabel={sichtbar ? `${p.label} verbergen` : `${p.label} anzeigen`}
          >
            <Ionicons name={sichtbar ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.text3} />
          </Druck>
        )}
      </View>
    </View>
  );
};

export const Pruefliste = ({ punkte }: { punkte: { text: string; ok: boolean }[] }) => (
  <View style={styles.pruefliste} accessibilityRole="summary">
    {punkte.map((p) => (
      <View key={p.text} style={styles.pruefpunkt}>
        <Ionicons
          name={p.ok ? 'checkmark-circle' : 'ellipse-outline'}
          size={16}
          color={p.ok ? colors.success : colors.text3}
        />
        <Text style={[styles.pruefText, p.ok && styles.pruefOk]}>{p.text}</Text>
      </View>
    ))}
  </View>
);

export const AktionsZeile = ({
  icon,
  text,
  hinweis,
  onPress,
  letzte,
  gefahr,
  kennung,
}: {
  icon: IconName;
  text: string;
  hinweis?: string;
  onPress: () => void;
  letzte?: boolean;
  gefahr?: boolean;
  kennung: string;
}) => (
  <Druck
    style={({ pressed }) => [styles.zeile, pressed && styles.gedrueckt]}
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={hinweis ? `${text}. ${hinweis}` : text}
    testID={kennung}
  >
    <Ionicons name={icon} size={20} color={gefahr ? colors.danger : colors.brand} />
    <View style={[styles.zeileInnen, !letzte && styles.trenner]}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.zeileText, gefahr && styles.gefahr]}>{text}</Text>
        {!!hinweis && <Text style={styles.zeileHinweis}>{hinweis}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={17} color={colors.text3} />
    </View>
  </Druck>
);

export const HauptKnopf = ({
  text,
  onPress,
  arbeitet,
  aus,
  kennung,
}: {
  text: string;
  onPress: () => void;
  arbeitet?: boolean;
  aus?: boolean;
  kennung: string;
}) => (
  <Druck
    style={[styles.knopf, (arbeitet || aus) && styles.knopfAus]}
    onPress={arbeitet || aus ? undefined : onPress}
    accessibilityRole="button"
    accessibilityState={{ disabled: Boolean(arbeitet || aus), busy: Boolean(arbeitet) }}
    accessibilityLabel={text}
    testID={kennung}
  >
    {arbeitet ? <ActivityIndicator color={colors.white} /> : <Text style={styles.knopfText}>{text}</Text>}
  </Druck>
);

export const LeiserKnopf = ({ text, onPress, kennung }: { text: string; onPress: () => void; kennung: string }) => (
  <Druck style={styles.leise} onPress={onPress} accessibilityRole="button" accessibilityLabel={text} testID={kennung}>
    <Text style={styles.leiseText}>{text}</Text>
  </Druck>
);

export const Meldung = ({ fehler, erfolg }: { fehler?: string; erfolg?: string }) => (
  <>
    {!!fehler && (
      <Text style={styles.fehler} testID="geheim-fehler" accessibilityLiveRegion="polite">
        {fehler}
      </Text>
    )}
    {!!erfolg && (
      <Text style={styles.erfolg} testID="geheim-erfolg" accessibilityLiveRegion="polite">
        {erfolg}
      </Text>
    )}
  </>
);

export const StatusKarte = ({ icon, titel, text, an }: { icon: IconName; titel: string; text: string; an: boolean }) => (
  <View style={styles.status} testID="geheim-status">
    <View style={[styles.statusIcon, an && styles.statusIconAn]}>
      <Ionicons name={icon} size={22} color={an ? colors.white : colors.text3} />
    </View>
    <View style={{ flex: 1 }}>
      <Text style={styles.statusTitel}>{titel}</Text>
      <Text style={styles.statusText}>{text}</Text>
    </View>
  </View>
);

const styles = themenStyles((colors) => ({
  kopf: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, gap: 4 },
  schritt: { ...typography.overline, color: colors.brand, textTransform: 'uppercase' },
  titel: { ...typography.h2, color: colors.text },
  text: { ...typography.preview, color: colors.text2, marginTop: 2 },
  feld: { paddingTop: spacing.md, paddingHorizontal: spacing.lg },
  label: { color: colors.text2, marginBottom: 6, ...typography.small },
  eingabeReihe: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surface3,
  },
  input: { flex: 1, minHeight: 46, paddingHorizontal: 14, color: colors.text, ...typography.body },
  auge: { paddingHorizontal: 12, minHeight: 46, justifyContent: 'center' },
  pruefliste: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, gap: 4 },
  pruefpunkt: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pruefText: { ...typography.small, color: colors.text3, flexShrink: 1 },
  pruefOk: { color: colors.text2 },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: spacing.md },
  gedrueckt: { backgroundColor: colors.surface3 },
  zeileInnen: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingRight: spacing.md, gap: 8 },
  trenner: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  zeileText: { ...typography.body, color: colors.text },
  zeileHinweis: { ...typography.small, color: colors.text3, marginTop: 2 },
  gefahr: { color: colors.danger },
  knopf: {
    minHeight: 48,
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  knopfAus: { opacity: 0.5 },
  knopfText: { color: colors.white, ...typography.h3 },
  leise: { minHeight: 42, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xs },
  leiseText: { color: colors.brand, ...typography.name },
  fehler: { color: colors.danger, textAlign: 'center', marginTop: spacing.md, paddingHorizontal: spacing.lg, ...typography.small },
  erfolg: { color: colors.brand, textAlign: 'center', marginTop: spacing.md, paddingHorizontal: spacing.lg, ...typography.small },
  status: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  statusIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusIconAn: { backgroundColor: colors.brand },
  statusTitel: { ...typography.name, color: colors.text },
  statusText: { ...typography.small, color: colors.text2, marginTop: 2 },
}));
