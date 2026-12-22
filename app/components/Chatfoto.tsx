import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, spacing, themenStyles, useFarbthema } from '../constants/design';
import { chatfotoOeffnen } from '../lib/chatfoto';
import { Text } from './AppText';
import { Druck } from './Druck';
import { Videoflaeche } from './Videoflaeche';

/**
 * Ein verschlossenes Foto aus einem Zweierchat (22.12.2026).
 *
 * Lädt die Datei, öffnet sie auf dem Gerät (lib/chatfoto.ts) und zeigt sie wie
 * jedes andere Chatbild. Geht es nicht, steht der Grund da — nie eine leere
 * Fläche: ohne Schlüssel hilft kein neuer Versuch, bei Netzfehlern schon.
 */
export function Chatfoto({ id, adresse, sitzung, style, onOeffnen, onLongPress }: {
  id: string;
  adresse: string;
  sitzung?: string;
  style?: ViewStyle;
  onOeffnen: (uri: string) => void;
  onLongPress?: () => void;
}) {
  useFarbthema();
  const [uri, setUri] = useState<string | null>(null);
  const [fehler, setFehler] = useState(false);
  const [versuch, setVersuch] = useState(0);

  // `adresse` wechselt alle vier Stunden (neue Unterschrift) — dafür nicht neu laden.
  const [aktuell, setAktuell] = useState(adresse);
  useEffect(() => { if (fehler) setAktuell(adresse); }, [adresse, fehler]);

  useEffect(() => {
    if (!sitzung) return;
    let weg = false;
    setFehler(false);
    chatfotoOeffnen(id, aktuell, sitzung).then(
      (u) => { if (!weg) setUri(u); },
      (e: any) => {
        console.warn('[chatfoto]', e?.message ?? e);
        if (!weg) setFehler(true);
      }
    );
    return () => { weg = true; };
  }, [id, aktuell, sitzung, versuch]);

  const nochmal = useCallback(() => { setAktuell(adresse); setVersuch((v) => v + 1); }, [adresse]);

  if (uri) {
    return (
      <Druck onPress={() => onOeffnen(uri)} onLongPress={onLongPress} delayLongPress={450}
        accessibilityRole="imagebutton" accessibilityLabel="Foto. Tippen zum Vergrößern" testID="chatfoto">
        <Videoflaeche id={id} quelle={uri} laeuft={false} stumm fuellen="cover" style={style} />
      </Druck>
    );
  }
  const text = !sitzung ? 'Auf diesem Gerät nicht lesbar' : fehler ? 'Foto nicht geladen. Tippen für neuen Versuch' : '';
  return (
    <Druck onPress={sitzung && fehler ? nochmal : undefined} onLongPress={onLongPress} delayLongPress={450}
      accessibilityLabel={text || 'Foto wird geladen'} testID={text ? 'chatfoto-fehler' : 'chatfoto-laedt'}>
      <View style={[styles.flaeche, style]}>
        {text ? (
          <>
            <Ionicons name={sitzung ? 'refresh-outline' : 'lock-closed-outline'} size={24} color={colors.text2} />
            <Text style={styles.text}>{text}</Text>
          </>
        ) : <ActivityIndicator color={colors.text2} />}
      </View>
    </Druck>
  );
}

const styles = themenStyles((colors) => ({
  flaeche: { alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm, backgroundColor: colors.surface3 },
  text: { fontSize: 12.5, color: colors.text2, textAlign: 'center' as const },
}));
