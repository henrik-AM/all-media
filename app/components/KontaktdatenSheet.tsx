import React, { useContext, useEffect, useState } from 'react';
import { View } from 'react-native';
import { Text } from './AppText';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { useAktionen } from '../lib/useAktionen';
import { Telefon } from '../lib/registrierung';
import { spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { FormularSheet } from './FormularSheet';

const TITEL = 'Anmeldung und Kontaktdaten';

export function KontaktdatenSheet({ onClose, onNotice }: {
  onClose: () => void;
  onNotice: (meldung: string) => void;
}) {
  useFarbthema();
  const { user } = useContext(AuthContext);
  const { supabase } = useSupabase();
  const aktionen = useAktionen();
  const [stand, setStand] = useState<{ nummer: string; kontoId: string } | { fehler: string } | null>(null);

  useEffect(() => {
    let aktiv = true;
    setStand(null);
    const kontoId = user?.id;
    if (!supabase || !kontoId) {
      setStand({ fehler: 'Bitte melde dich an.' });
      return;
    }
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('mein_profil');
        if (error || !data) throw error || new Error('Profil fehlt');
        if (aktiv) setStand({ nummer: data.phone ?? '', kontoId });
      } catch {
        if (aktiv) setStand({ fehler: 'Kontaktdaten konnten gerade nicht geladen werden.' });
      }
    })();
    return () => { aktiv = false; };
  }, [supabase, user?.id]);

  const profil = stand && 'nummer' in stand && stand.kontoId === user?.id ? stand : null;

  return (
    <FormularSheet
      key={user?.id}
      visible
      title={TITEL}
      felder={profil ? [{ key: 'nummer', label: profil.nummer ? 'Neue Telefonnummer' : 'Telefonnummer hinzufügen',
        typ: 'telefon', platzhalter: Telefon.REGEL_TEXT, pflicht: true }] : []}
      knopf={profil ? 'Nummer speichern' : null}
      onClose={onClose}
      kopf={profil ? (
        <View style={styles.kopf}>
          <Text style={styles.text}>Für neue Konten ist eine Telefonnummer Pflicht. Über sie können dich deine Kontakte finden.</Text>
          <Text style={styles.wert}>Telefonnummer</Text>
          <Text style={styles.text}>{profil.nummer || 'Keine Telefonnummer hinterlegt'}</Text>
          <Text style={styles.wert}>Anmeldung per E-Mail</Text>
          <Text style={styles.text}>{user?.email || 'Keine E-Mail hinterlegt'}</Text>
          <Text style={styles.text}>Eine neue Nummer muss per SMS bestätigt werden. SMS-Bestätigung und Telefonanmeldung sind derzeit nicht verfügbar.</Text>
        </View>
      ) : (
        <Text style={styles.status} accessibilityLiveRegion="polite">
          {stand && 'fehler' in stand ? stand.fehler : 'Kontaktdaten werden geladen …'}
        </Text>
      )}
      onSubmit={async ({ nummer }) => {
        if (!profil) return 'Kontaktdaten konnten gerade nicht geladen werden.';
        const grund = Telefon.pruefe(nummer);
        if (grund) return grund;
        if (Telefon.speicherform(nummer) === profil.nummer) return null;
        const ergebnis = await aktionen.telefon(nummer);
        if (!ergebnis.ok) return ergebnis.wert;
        onNotice('Telefonnummer gespeichert');
        return null;
      }}
    />
  );
}

const styles = themenStyles((farben) => ({
  kopf: { gap: spacing.sm, paddingHorizontal: spacing.lg },
  text: { ...typography.body, color: farben.text2 },
  wert: { ...typography.small, color: farben.text, fontWeight: '700' },
  status: { ...typography.body, color: farben.text2, paddingHorizontal: spacing.lg },
}));
