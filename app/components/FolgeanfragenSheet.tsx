/**
 * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgeanfragen verwalten.
 *
 * Henrik (Q54/Q74): „…darauf achten, dass er wirklich die Profil-
 * Einstellungen ändert und nicht nur ein Button im Frontend ist.“ Seit
 * Schema 150 wird Folgen auf ein privates Profil zur Anfrage
 * (`follows.angenommen = false`). Hier stehen die offenen Anfragen an mich:
 * „Annehmen“ ruft folgeanfrage_annehmen(), „Ablehnen“ löscht die Zeile
 * (Regel „Follower entfernen“). Erreichbar unter Einstellungen → Videos und
 * → Communitys, direkt unter „Privates Profil“.
 *
 * Gegenstück: openFolgeanfragen() in web/public/app.js.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { Avatar } from './Avatar';
import { SheetRahmen } from './SheetRahmen';
import { Karte, Hinweis } from './EinstellungBausteine';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useProfil } from '../contexts/ProfilContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { ladePersonen } from '../lib/daten';

const FolgeRegel = require('../../gemeinsam/folgen') as typeof import('../../gemeinsam/folgen');

export const FolgeanfragenSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const { users, ichId, personMerken } = useDaten();
  const { folgeanfragen, folgeanfrageEntscheiden } = useProfil();
  const { supabase } = useSupabase();
  const [arbeitet, setArbeitet] = useState<string | null>(null);
  const [fehler, setFehler] = useState('');
  const [erfolg, setErfolg] = useState('');

  // Anfragende außerhalb der ersten 500 aus ladeNutzer einmal nachladen —
  // sonst stünde dort eine Kennung statt eines Namens.
  const fehlen = folgeanfragen.filter((id) => !users[id]);
  const fehlenSchluessel = fehlen.join(',');
  useEffect(() => {
    if (!supabase || !ichId || !fehlen.length) return;
    let abgebrochen = false;
    ladePersonen(supabase, ichId, fehlen)
      .then(({ users: u, profile: p }) => {
        if (abgebrochen) return;
        for (const id of Object.keys(u)) if (p[id]) personMerken({ user: u[id], profile: p[id] }, ichId);
      })
      .catch(() => undefined);
    return () => {
      abgebrochen = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, ichId, fehlenSchluessel]);

  const entscheiden = async (id: string, annehmen: boolean) => {
    setArbeitet(id);
    setFehler('');
    setErfolg('');
    const grund = await folgeanfrageEntscheiden(id, annehmen);
    setArbeitet(null);
    if (grund) return setFehler(grund);
    const name = users[id]?.name ?? 'Die Person';
    setErfolg(annehmen ? `${name} folgt dir jetzt.` : `Anfrage von ${name} abgelehnt.`);
  };

  return (
    <SheetRahmen visible title="Folgeanfragen" onClose={onClose} hoch={folgeanfragen.length > 4}>
      <ScrollView contentContainerStyle={styles.inhalt}>
        {/* Fehler und Erfolg stehen im Blatt, nicht hinter ihm. */}
        {!!fehler && (
          <Text style={styles.fehler} accessibilityRole="alert">
            {fehler}
          </Text>
        )}
        {!!erfolg && (
          <Text style={styles.erfolg} accessibilityLiveRegion="polite">
            {erfolg}
          </Text>
        )}
        {folgeanfragen.length === 0 ? (
          <View style={styles.leerBox} accessibilityLiveRegion="polite" testID="folgeanfragen-leer">
            <Ionicons name="person-add-outline" size={30} color={colors.text3} />
            <Text style={styles.leer}>{FolgeRegel.LEER_ANFRAGEN}</Text>
          </View>
        ) : (
          <Karte>
            {folgeanfragen.map((id, i) => {
              const u = users[id];
              const letzte = i === folgeanfragen.length - 1;
              return (
                <View key={id} style={[styles.zeile, !letzte && styles.trenner]} testID="folgeanfrage-zeile">
                  <Avatar id={id} name={u?.name ?? '?'} size={40} farbe={u?.color} bild={u?.avatar} />
                  <View style={styles.mitte}>
                    <Text style={styles.name} numberOfLines={1}>
                      {u?.name ?? 'Wird geladen …'}
                    </Text>
                    {!!u?.handle && (
                      <Text style={styles.handle} numberOfLines={1}>
                        {u.handle.startsWith('@') ? u.handle : `@${u.handle}`}
                      </Text>
                    )}
                  </View>
                  <Druck
                    style={[styles.knopf, styles.knopfJa]}
                    disabled={arbeitet === id}
                    onPress={() => void entscheiden(id, true)}
                    accessibilityRole="button"
                    accessibilityLabel={`Folgeanfrage von ${u?.name ?? 'dieser Person'} annehmen`}
                    testID="folgeanfrage-annehmen"
                  >
                    <Text style={[styles.knopfText, styles.knopfTextJa]}>Annehmen</Text>
                  </Druck>
                  <Druck
                    style={styles.knopf}
                    disabled={arbeitet === id}
                    onPress={() => void entscheiden(id, false)}
                    accessibilityRole="button"
                    accessibilityLabel={`Folgeanfrage von ${u?.name ?? 'dieser Person'} ablehnen`}
                    testID="folgeanfrage-ablehnen"
                  >
                    <Text style={styles.knopfText}>Ablehnen</Text>
                  </Druck>
                </View>
              );
            })}
          </Karte>
        )}
        <Hinweis>
          Angenommene Personen sehen deine Beiträge, Reposts und Storys. Abgelehnte erfahren davon nichts.
        </Hinweis>
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingTop: spacing.sm, paddingBottom: spacing.lg },
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.md,
    paddingVertical: 10,
    minHeight: 56,
  },
  trenner: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  mitte: { flex: 1, minWidth: 0 },
  name: { ...typography.body, color: colors.text },
  handle: { ...typography.small, color: colors.text3 },
  knopf: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  knopfJa: { backgroundColor: colors.brand, borderColor: colors.brand },
  knopfText: { ...typography.small, fontWeight: '600', color: colors.text2 },
  knopfTextJa: { color: colors.white },
  leerBox: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl, paddingHorizontal: spacing.lg },
  leer: { ...typography.message, color: colors.text2, textAlign: 'center' },
  fehler: { ...typography.message, color: colors.danger, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  erfolg: { ...typography.message, color: colors.success, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
}));
