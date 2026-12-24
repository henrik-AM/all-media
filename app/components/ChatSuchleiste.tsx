import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import type { useChatVerlauf } from '../lib/useChatVerlauf';
import { Text, TextInput } from './AppText';
import { Druck } from './Druck';

type Suche = NonNullable<ReturnType<typeof useChatVerlauf>['suche']>;

/** Ersetzt den Chatkopf, solange im Chat gesucht wird: Feld, „3 von 12“, Pfeile. */
export function ChatSuchleiste({ suche, onMedien }: { suche: Suche; /** Medien, Links, Doks — wo es keine Infoseite gibt. */ onMedien?: () => void }) {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const wort = suche.text.trim();
  const stand = !wort ? ''
    : suche.anzahl ? `${Math.max(1, suche.stelle + 1).toLocaleString('de-DE')} von ${suche.anzahl.toLocaleString('de-DE')}`
    : suche.laedt ? 'Sucht …' : suche.fehler ? '' : 'Keine Treffer';
  const hoch = suche.stelle < suche.anzahl - 1;
  const runter = suche.stelle > 0;
  return (
    <View style={[styles.leiste, { paddingTop: insets.top + 7 }]} testID="chat-suche">
      <View style={styles.zeile}>
        <Druck style={styles.knopf} onPress={suche.zu} accessibilityRole="button" accessibilityLabel="Suche schließen" testID="chat-suche-zu">
          <Ionicons name="close" size={22} color={colors.text} />
        </Druck>
        <TextInput
          style={styles.feld}
          value={suche.text}
          onChangeText={suche.suchen}
          onSubmitEditing={() => suche.weiter(1)}
          submitBehavior="submit"
          placeholder="Im Chat suchen"
          placeholderTextColor={colors.text3}
          autoFocus={!suche.text}
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel="Im Chat suchen"
          testID="chat-suche-feld"
        />
        {suche.laedt && wort ? <ActivityIndicator size="small" color={colors.brand} /> : null}
        <Text style={styles.stand} accessibilityLiveRegion="polite" testID="chat-suche-stand">{stand}</Text>
        <Druck style={styles.knopf} disabled={!hoch} onPress={() => suche.weiter(1)} accessibilityRole="button" accessibilityLabel="Älterer Treffer" testID="chat-suche-hoch">
          <Ionicons name="chevron-up" size={24} color={hoch ? colors.brand : colors.text3} />
        </Druck>
        <Druck style={styles.knopf} disabled={!runter} onPress={() => suche.weiter(-1)} accessibilityRole="button" accessibilityLabel="Neuerer Treffer" testID="chat-suche-runter">
          <Ionicons name="chevron-down" size={24} color={runter ? colors.brand : colors.text3} />
        </Druck>
      </View>
      {suche.fehler ? (
        <Druck style={styles.hinweis} onPress={suche.nochmal} accessibilityRole="button" testID="chat-suche-nochmal">
          <Text style={styles.hinweisText}>Ältere Nachrichten nicht durchsucht. Tippen für neuen Versuch</Text>
        </Druck>
      ) : null}
      {onMedien && !wort ? (
        <Druck style={styles.hinweis} onPress={onMedien} accessibilityRole="button" testID="chat-suche-medien">
          <Text style={styles.hinweisText}>Medien, Links, Doks anzeigen</Text>
        </Druck>
      ) : null}
    </View>
  );
}

const styles = themenStyles((farben) => ({
  leiste: { backgroundColor: farben.surface, borderBottomWidth: 0.5, borderBottomColor: farben.border, paddingBottom: 7 },
  zeile: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm },
  knopf: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  feld: { ...typography.body, flex: 1, minWidth: 0, color: farben.text, backgroundColor: farben.surface2, borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 8, marginRight: spacing.sm },
  stand: { ...typography.small, color: farben.text2, marginLeft: 4 },
  hinweis: { paddingHorizontal: spacing.lg, minHeight: 40, justifyContent: 'center' },
  hinweisText: { ...typography.small, fontWeight: '600', color: farben.brand },
}));
