/**
 * Einstellungen → Allgemein → „Geburtsdatum" (G15-2 V3, 23.12.2026).
 *
 * WARUM: Bis hierher schrieb ein Formular in alte Spalten von `profiles`, die
 * nichts bewirkten und sich beliebig ändern ließen. Maßgeblich ist nur
 * `konto_alter`: einmal angegeben, danach fest. Konten von vor dem 22.09.2026
 * tragen es hier einmal nach — ohne Datum kann man für kein Kind zustimmen.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Text, TextInput } from './AppText';
import { SheetRahmen } from './SheetRahmen';
import { Hinweis } from './EinstellungBausteine';
import { HauptKnopf, Meldung } from './GeheimnisFelder';
import { useSupabase } from '../contexts/SupabaseContext';
import { Kontostand, datumTippen, geburtsdatumNachtragen, kontostandGeaendert, kontostandLaden } from '../lib/registrierung';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';

const Alter = require('../../gemeinsam/alter') as typeof import('../../gemeinsam/alter');

export const AltersSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const [stand, setStand] = useState<Kontostand | null>(null);
  const [eingabe, setEingabe] = useState('');
  const [fehler, setFehler] = useState('');
  const [frage, setFrage] = useState(false);
  const [arbeitet, setArbeitet] = useState(false);

  const laden = useCallback(async () => {
    if (!supabase) return;
    setFehler('');
    const s = await kontostandLaden(supabase);
    if (s) setStand(s);
    else setFehler('Dein Geburtsdatum lässt sich gerade nicht laden.');
  }, [supabase]);
  useEffect(() => { void laden(); }, [laden]);

  const speichern = async () => {
    if (!supabase || arbeitet) return;
    const grund = Alter.pruefe(eingabe);
    if (grund) return setFehler(grund);
    setFehler('');
    // Einmalig und endgültig: vorher ausdrücklich nachfragen.
    if (!frage) return setFrage(true);
    setArbeitet(true);
    const r = await geburtsdatumNachtragen(supabase, eingabe);
    setArbeitet(false);
    setFrage(false);
    if (!r.ok) return setFehler(r.meldung || 'Das hat nicht geklappt.');
    await laden();
    kontostandGeaendert();
  };

  return (
    <SheetRahmen visible title="Geburtsdatum" onClose={onClose}>
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        {!stand && !fehler && <ActivityIndicator color={colors.brand} />}
        {!stand && !!fehler && <HauptKnopf text="Erneut laden" onPress={laden} kennung="alter-neu-laden" />}
        {stand?.geburtsdatum ? (
          <>
            <Text style={styles.datum} testID="alter-datum">{stand.geburtsdatum.split('-').reverse().join('.')}</Text>
            <Hinweis>Dein Geburtsdatum steht fest. Andere sehen es nicht. Wir brauchen es für die Altersgrenze deines Landes.</Hinweis>
          </>
        ) : stand ? (
          <>
            <Hinweis>Trag dein Geburtsdatum einmal ein. Danach lässt es sich nicht mehr ändern. Andere sehen es nicht.</Hinweis>
            <View style={styles.feld}>
              <TextInput
                style={styles.input}
                value={eingabe}
                onChangeText={(t) => { setEingabe(datumTippen(t)); setFrage(false); }}
                placeholder="TT.MM.JJJJ"
                placeholderTextColor={colors.text3}
                keyboardType="number-pad"
                maxLength={10}
                editable={!arbeitet}
                accessibilityLabel="Geburtsdatum"
                testID="alter-eingabe"
              />
            </View>
            {frage && <Text style={styles.frage}>Ist der {eingabe} richtig? Du kannst das später nicht mehr ändern.</Text>}
            <HauptKnopf text={frage ? 'Ja, speichern' : 'Weiter'} onPress={speichern} arbeitet={arbeitet} kennung="alter-speichern" />
          </>
        ) : null}
        <Meldung fehler={fehler} />
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { padding: spacing.lg, gap: spacing.md },
  datum: { textAlign: 'center', color: colors.text, ...typography.h2 },
  frage: { color: colors.text, ...typography.body },
  feld: {
    height: 52,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderRadius: radius.soft,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.border,
  },
  input: { color: colors.text, ...typography.body },
}));
