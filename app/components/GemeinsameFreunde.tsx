/**
 * „Gemeinsame Freunde“ im Profil einer anderen Person — nur unter Videos (OF
 * Allein 15). Wer genannt wird, entscheidet gemeinsame_freunde() (Schema 194).
 * Kommt nichts zurück, steht hier nichts: weder ein leerer Satz noch eine Zahl
 * verrät, ob es niemanden gibt oder ob jemand verborgen ist.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFarbthema, colors, spacing, themenStyles, typography } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { Text } from './AppText';
import { Avatar } from './Avatar';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';

interface Freund { id: string; name: string; handle: string | null; color: string | null; avatar_url: string | null }

export const GemeinsameFreunde = ({ userId, name, onOpenProfil }: {
  userId: string; name: string; onOpenProfil?: (id: string) => void;
}) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const an = useEinstellungen().an('gemeinsameFreunde');
  const [freunde, setFreunde] = useState<Freund[]>([]);
  const [offen, setOffen] = useState(false);

  useEffect(() => {
    setFreunde([]);
    if (!supabase || !an) return;
    let aktiv = true;
    supabase.rpc('gemeinsame_freunde', { p_ziel: userId }).then(({ data, error }) => {
      if (aktiv && !error) setFreunde((data as Freund[] | null) ?? []);
    });
    return () => { aktiv = false; };
  }, [supabase, userId, an]);

  if (!freunde.length) return null;
  const rest = freunde.length - 2;
  const wer = freunde.length === 1 ? freunde[0].name
    : freunde.length === 2 ? `${freunde[0].name} und ${freunde[1].name}`
      : `${freunde[0].name}, ${freunde[1].name} und ${rest === 1 ? 'eine weitere Person' : `${rest} weitere`}`;

  return (
    <>
      <Druck style={styles.zeile} onPress={() => setOffen(true)} accessibilityRole="button" accessibilityLabel={`Gemeinsame Freunde: ${wer}`} testID="gemeinsame-freunde">
        <View style={styles.bilder}>
          {freunde.slice(0, 3).map((f, i) => (
            <View key={f.id} style={[styles.rand, i > 0 && styles.versetzt]}>
              <Avatar id={f.id} name={f.name} size={24} farbe={f.color ?? undefined} bild={f.avatar_url} />
            </View>
          ))}
        </View>
        <Text style={styles.text} numberOfLines={2}>
          Gemeinsame Freunde: <Text style={styles.namen}>{wer}</Text>
        </Text>
      </Druck>
      {offen ? (
        <SheetRahmen visible title="Gemeinsame Freunde" begrenzt hoch={freunde.length > 6} onClose={() => setOffen(false)}>
          <ScrollView>
            <Text style={styles.hinweis}>Diese Personen und ihr beide, du und {name}, folgt euch gegenseitig.</Text>
            {freunde.map((f) => (
              <Druck
                key={f.id}
                style={styles.person}
                onPress={() => { setOffen(false); onOpenProfil?.(f.id); }}
                accessibilityRole="button"
                accessibilityLabel={`Profil von ${f.name}`}
                testID={`gemeinsamer-freund-${f.id}`}
              >
                <Avatar id={f.id} name={f.name} size={40} farbe={f.color ?? undefined} bild={f.avatar_url} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{f.name}</Text>
                  {f.handle ? <Text style={styles.handle}>{f.handle}</Text> : null}
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.text3} />
              </Druck>
            ))}
          </ScrollView>
        </SheetRahmen>
      ) : null}
    </>
  );
};

const styles = themenStyles((farben) => ({
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  bilder: { flexDirection: 'row' },
  rand: { borderRadius: 14, borderWidth: 2, borderColor: farben.surface },
  versetzt: { marginLeft: -10 },
  text: { flex: 1, ...typography.small, color: farben.text2 },
  namen: { color: farben.text, fontWeight: '600' },
  hinweis: { ...typography.small, color: farben.text2, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  name: { ...typography.body, color: farben.text },
  handle: { ...typography.small, color: farben.text3 },
}));
