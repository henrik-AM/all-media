import React, { useContext, useState } from 'react';
import { View } from 'react-native';
import { Text } from './AppText';
import { Avatar } from './Avatar';
import { ActionSheet } from './ActionSheet';
import { Druck } from './Druck';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { useDaten } from '../contexts/DatenContext';
import { fotoHochladen } from '../lib/profilbild';
import * as Aktion from '../lib/aktionen';
import { useFarbthema, colors, spacing, themenStyles, typography } from '../constants/design';

const BILD_BEARBEITEN = (require('../../gemeinsam/profilfelder') as typeof import('../../gemeinsam/profilfelder')).TEXTE.bildBearbeiten;

/**
 * Das eigene Profilbild ändern (Kasten 12.5).
 *
 * Henrik am 21.09.2026: „‚Profil bearbeiten' braucht die Funktion, ein neues
 * Profilbild hinzuzufügen." Bis dahin hatte die App gar keins — jeder Avatar
 * waren Initialen auf Farbe; die Website hielt ein Bild nur im Browser
 * (localStorage), andere sahen es nie.
 *
 * Jetzt: Foto aus der Mediathek (oder Kamera) → Eimer `media`, Ordner
 * `avatars` → `profiles.avatar_url` (SUPABASE_SCHEMA_69_profilbild.sql).
 * Gezeigt wird es überall, wo `Avatar` steht, weil ladeNutzer die Adresse
 * an jeden Nutzer hängt und ladeAlles sie unterschreibt.
 *
 * Die Kamera-Berechtigung selbst ist Sache von Kasten 11.7; hier wird nur
 * dieselbe Abfrage von expo-image-picker gestellt.
 */
export function useProfilbild(onNotice: (text: string) => void) {
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const daten = useDaten();
  const [laedt, setLaedt] = useState(false);
  /** Sofort anzeigen, bevor neuLaden durch ist. */
  const [vorschau, setVorschau] = useState<string | null | undefined>(undefined);

  const aendern = async (quelle: 'galerie' | 'kamera' | 'entfernen') => {
    if (!supabase || !user?.id) return onNotice('Dafür musst du angemeldet sein');
    setLaedt(true);
    try {
      if (quelle === 'entfernen') {
        await Aktion.profilbildSetzen(supabase, user.id, null);
        setVorschau(null);
        onNotice('Profilbild entfernt');
      } else {
        const foto = await fotoHochladen(supabase, quelle, 'avatars', `${user.id}.jpg`, onNotice);
        if (!foto) return;
        await Aktion.profilbildSetzen(supabase, user.id, foto.url);
        setVorschau(foto.anzeige ?? undefined);
        onNotice('Profilbild gespeichert');
      }
      void daten.neuLaden();
    } catch (e: any) {
      onNotice(e?.message ?? 'Das Profilbild ließ sich nicht speichern');
    } finally {
      setLaedt(false);
    }
  };

  const hatBild = vorschau === undefined ? Boolean(daten.users?.me?.avatar) : Boolean(vorschau);
  return { aendern, laedt, vorschau, hatBild };
}

/** Die drei Wege als Blatt — beim Antippen des Profilbilds im Video-Profil. */
export const ProfilbildSheet = ({
  visible,
  onClose,
  onNotice,
}: {
  visible: boolean;
  onClose: () => void;
  onNotice: (text: string) => void;
}) => {
  useFarbthema();
  const { aendern, hatBild } = useProfilbild(onNotice);
  return (
    <ActionSheet
      visible={visible}
      title="Profilbild"
      items={[
        { key: 'galerie', label: 'Foto aus Mediathek', icon: 'images-outline' },
        { key: 'kamera', label: 'Foto aufnehmen', icon: 'camera-outline' },
        ...(hatBild ? [{ key: 'entfernen', label: 'Profilbild entfernen', icon: 'trash-outline' as const, gefahr: true }] : []),
      ]}
      onSelect={(key) => {
        onClose();
        void aendern(key as 'galerie' | 'kamera' | 'entfernen');
      }}
      onClose={onClose}
    />
  );
};

/**
 * Kopf im Blatt „Profil bearbeiten": Bild und EIN Knopf, der die Seite
 * „Profilbild bearbeiten“ öffnet (Messenger-Feedback Dezember 2026, Kasten 10.1).
 * Eine Seite statt eines zweiten Blatts: zwei Modals übereinander erscheinen
 * auf iOS nicht verlässlich.
 */
export const ProfilbildKopf = ({ name, onBearbeiten }: { name: string; onBearbeiten: () => void }) => {
  useFarbthema();
  return (
    <View style={styles.kopf} testID="profilbild-kopf">
      <Avatar id="me" name={name} size={72} />
      <Druck style={styles.knopf} onPress={onBearbeiten} accessibilityRole="button" testID="profilbild-bearbeiten">
        <Text style={styles.knopfText}>{BILD_BEARBEITEN}</Text>
      </Druck>
    </View>
  );
};

/**
 * Kasten 1.3–1.5 (Feedback 28.09.2026): kleine Schrift unter den Feldern von
 * „Profil bearbeiten", die in den Abschnitt „Konto" der Einstellungen führt.
 * Gleicher Text auf der Website (#pbEinstellungen in openProfilBearbeiten).
 */
export const WeitereEinstellungenHinweis = ({ onPress }: { onPress: () => void }) => {
  useFarbthema();
  return (
    <Druck
      style={styles.hinweis}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel="Weitere Bearbeitungen unter Einstellungen"
      testID="profil-weitere-einstellungen"
    >
      <Text style={styles.hinweisText}>Weitere Bearbeitungen unter Einstellungen</Text>
    </Druck>
  );
};

const styles = themenStyles((colors) => ({
  hinweis: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs, alignItems: 'center' },
  hinweisText: { ...typography.small, color: colors.brand, fontWeight: '600' },
  kopf: { alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  knopf: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md },
  knopfText: { ...typography.message, color: colors.brand, fontWeight: '600', textAlign: 'center' },
}));
