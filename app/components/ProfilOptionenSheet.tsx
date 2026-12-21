import * as TeilenLinks from '../../gemeinsam/teilen-links';
import React, { useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SheetRahmen } from './SheetRahmen';
import { MeldenSheet } from './MeldenSheet';
import { BlockierenSheet } from './BlockierenSheet';
import type { BlockBereich } from '../../gemeinsam/blockieren';
import { useProfil } from '../contexts/ProfilContext';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { nachrichtSenden } from '../lib/aktionen';
import * as Clipboard from 'expo-clipboard';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface Props {
  visible: boolean;
  userId: string;
  onClose: () => void;
  onNotice: (message: string) => void;
  /** Nach dem Blockieren-Blatt: die Bereiche danach (Kasten 6.4, E16-6). */
  onBlockiert?: (userId: string, bereiche: BlockBereich[]) => void;
  /*
   * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): der Bereich, aus dem das
   * Profil kommt — im Blockieren-Blatt vorausgewählt.
   */
  bereich?: 'videos' | 'communitys';
}

/**
 * Die drei Punkte im Profil einer anderen Person. Jede Option hat eine
 * Folge: Blockieren nimmt sie aus den Kontakten und sperrt den Chat,
 * Stummschalten merkt sich die App. Melden geht seit Kasten RS 3 über das
 * Melden-Blatt (art 'user', Schema 102 inhalt_melden).
 */
export const ProfilOptionenSheet = ({ visible, userId, onClose, onNotice, onBlockiert, bereich = 'videos' }: Props) => {
  useFarbthema();
  const { users: alleNutzer, contacts, chats, ichId } = useDaten();
  const { supabase } = useSupabase();
  const [sendeblatt, setSendeblatt] = useState(false);
  const [sendet, setSendet] = useState(false);
  const sendeSperre = useRef(false);
  const { istStumm, istBlockiert, stummSchalten } = useProfil();
  const [melden, setMelden] = useState(false);
  // Kasten 6.4 (E16-6): das Blatt „<Name> blockieren" ersetzt die Optionen
  // (kein zweites Modal über dem ersten — auf iOS bliebe es unsichtbar).
  const [blockierenOffen, setBlockierenOffen] = useState(false);

  /*
   * Codex-Fund Runde 2 (05.11.2026): stand hier `if (!person) return null`,
   * waren Blockieren und Melden bei jeder Person außerhalb der ersten 500
   * unerreichbar. Nachgeladene stehen jetzt im gemeinsamen Bestand
   * (personMerken); fehlt sie trotzdem, bleiben Stummschalten, Blockieren
   * und Melden bedienbar — die brauchen nur die ID. Nur der Link braucht
   * den Benutzernamen.
   */
  const person = alleNutzer[userId];
  const name = person?.name ?? 'Person';

  const schliessen = () => {
    setSendeblatt(false);
    setMelden(false);
    setBlockierenOffen(false);
    onClose();
  };

  const senden = async (empfaenger: string) => {
    if (sendeSperre.current || !supabase || !ichId) return;
    const chat = chats.find((eintrag) => !eintrag.isGroup && eintrag.userId === empfaenger);
    if (!chat) return onNotice('Noch kein Chat mit dieser Person');
    sendeSperre.current = true;
    setSendet(true);
    try {
      await nachrichtSenden(supabase, ichId, chat.id, `Kontakt: ${name}`, { kontaktId: userId });
      onNotice(`Profil an ${alleNutzer[empfaenger]?.name ?? 'Kontakt'} gesendet`);
      schliessen();
    } catch (fehler) {
      onNotice(fehler instanceof Error && fehler.name === 'VerschluesselnFehler'
        ? fehler.message : 'Das Profil konnte nicht gesendet werden.');
    } finally {
      sendeSperre.current = false;
      setSendet(false);
    }
  };

  if (sendeblatt && visible) {
    const auswahl = contacts.filter((kontakt) => kontakt.id !== userId && alleNutzer[kontakt.id]);
    return (
      <SheetRahmen visible title="Profil senden" onClose={() => {
        if (!sendeSperre.current) setSendeblatt(false);
      }}>
        <ScrollView keyboardShouldPersistTaps="handled">
          {auswahl.length === 0 && <Text style={styles.zeile}>Du hast noch keinen Kontakt zum Weitergeben.</Text>}
          {auswahl.map((kontakt) => (
            <Druck key={kontakt.id} style={styles.zeile} disabled={sendet} onPress={() => void senden(kontakt.id)}>
              <Text style={styles.label}>{alleNutzer[kontakt.id].name}</Text>
            </Druck>
          ))}
        </ScrollView>
      </SheetRahmen>
    );
  }

  if (melden && visible) return <MeldenSheet ziel={{ art: 'user', id: userId }} onClose={schliessen} />;
  if (blockierenOffen && visible)
    return (
      <BlockierenSheet
        userId={userId}
        einstieg={bereich}
        onClose={schliessen}
        onNotice={onNotice}
        onGespeichert={(danach) => onBlockiert?.(userId, danach)}
      />
    );

  const punkte: { key: string; label: string; icon: IconName; gefahr?: boolean }[] = [
    ...(Platform.OS === 'web' && person ? [{ key: 'senden', label: 'Profil an einen Kontakt senden', icon: 'send-outline' as IconName }] : []),
    ...(person ? [{ key: 'link', label: 'Link kopieren', icon: 'link-outline' as IconName }] : []),
    {
      key: 'stumm',
      label: istStumm(userId) ? 'Stummschaltung aufheben' : 'Stummschalten',
      icon: 'volume-mute-outline',
    },
    {
      key: 'block',
      label: istBlockiert(userId) ? 'Blockierung ändern' : 'Blockieren',
      icon: 'ban-outline',
      gefahr: true,
    },
    { key: 'melden', label: 'Profil melden', icon: 'shield-outline', gefahr: true },
  ];

  const waehlen = (key: string) => {
    if (key === 'senden') return setSendeblatt(true);
    if (key === 'link' && person) {
      if (Platform.OS === 'web') {
        const link = TeilenLinks.profilLink(person.handle);
        if (!link) return onNotice(TeilenLinks.TEXTE.profilFehlt);
        void Clipboard.setStringAsync(link).then((kopiert) => {
          onNotice(kopiert ? TeilenLinks.TEXTE.kopiert : link);
          schliessen();
        }).catch(() => onNotice(link));
        return;
      }
      // Ohne Zwischenablage-Baustein wenigstens die Adresse zeigen.
      onNotice(TeilenLinks.profilLink(person.handle) || TeilenLinks.TEXTE.profilFehlt);
      return schliessen();
    }
    if (key === 'stumm') {
      const jetzt = stummSchalten(userId);
      onNotice(jetzt ? `${name} stummgeschaltet` : 'Stummschaltung aufgehoben');
      return schliessen();
    }
    if (key === 'block') return setBlockierenOffen(true);
    setMelden(true);
  };

  return (
    <SheetRahmen
      visible={visible}
      title={name}
      onClose={schliessen}
    >
      {(
        <View>
          {punkte.map((p) => (
            <Druck
              key={p.key}
              style={({ pressed }) => [styles.zeile, pressed && styles.gedrueckt]}
              onPress={() => waehlen(p.key)}
            >
              <View style={styles.symbol}>
                <Ionicons name={p.icon} size={18} color={p.gefahr ? colors.danger : colors.text2} />
              </View>
              <Text style={[styles.label, p.gefahr && styles.gefahr]}>{p.label}</Text>
              <Ionicons name="chevron-forward" size={18} color={colors.text3} />
            </Druck>
          ))}
        </View>
      )}
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: spacing.lg,
    paddingVertical: 13,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  gedrueckt: { backgroundColor: colors.surface2 },
  symbol: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flex: 1, ...typography.body, color: colors.text },
  gefahr: { color: colors.danger },
}));
