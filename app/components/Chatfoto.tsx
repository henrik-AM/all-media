import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View, ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { colors, spacing, themenStyles, useFarbthema } from '../constants/design';
import { chatfotoOeffnen } from '../lib/chatfoto';
import { dokumentOeffnen } from '../lib/dokument';
import { Text } from './AppText';
import { Druck } from './Druck';
import { Videoflaeche } from './Videoflaeche';

const Krypto = require('../../gemeinsam/krypto') as typeof import('../../gemeinsam/krypto');

/**
 * Ein verschlossenes Foto aus einem Zweierchat (22.12.2026).
 *
 * Lädt die Datei, öffnet sie auf dem Gerät (lib/chatfoto.ts) und zeigt sie wie
 * jedes andere Chatbild. Geht es nicht, steht der Grund da — nie eine leere
 * Fläche: ohne Schlüssel hilft kein neuer Versuch, bei Netzfehlern schon.
 *
 * Kasten 7: auch Sticker und GIFs aus der Galerie. Ein GIF liegt in Gruppen
 * im offenen Behälter der Dokumente (lib/dokument.ts), ohne Schlüssel.
 */
export function Chatfoto({ id, adresse, sitzung, style, was = 'Foto', onOeffnen, onLongPress }: {
  id: string;
  adresse: string;
  sitzung?: string;
  style?: ViewStyle;
  was?: 'Foto' | 'Sticker' | 'GIF';
  onOeffnen?: (uri: string) => void;
  onLongPress?: () => void;
}) {
  useFarbthema();
  const [uri, setUri] = useState<string | null>(null);
  const [fehler, setFehler] = useState(false);
  const [versuch, setVersuch] = useState(0);

  // `adresse` wechselt alle vier Stunden (neue Unterschrift) — dafür nicht neu laden.
  const [aktuell, setAktuell] = useState(adresse);
  useEffect(() => { if (fehler) setAktuell(adresse); }, [adresse, fehler]);

  const offen = Krypto.istDokumentDatei(aktuell) && !Krypto.istVerschlosseneDatei(aktuell);
  const lesbar = offen || Boolean(sitzung);

  useEffect(() => {
    if (!lesbar) return;
    let weg = false;
    setFehler(false);
    (offen
      ? dokumentOeffnen(id, aktuell, null, 'GIF.gif').then((d) => { if (d.art !== 'bild') throw new Error('Kein Bild'); return d.uri; })
      : chatfotoOeffnen(id, aktuell, sitzung!)).then(
      (u) => { if (!weg) setUri(u); },
      (e: any) => {
        console.warn('[chatfoto]', e?.message ?? e);
        if (!weg) setFehler(true);
      }
    );
    return () => { weg = true; };
  }, [id, aktuell, sitzung, offen, lesbar, versuch]);

  const nochmal = useCallback(() => { setAktuell(adresse); setVersuch((v) => v + 1); }, [adresse]);

  if (uri) {
    return (
      <Druck onPress={onOeffnen ? () => onOeffnen(uri) : undefined} onLongPress={onLongPress} delayLongPress={450}
        accessibilityRole="imagebutton" accessibilityLabel={onOeffnen ? `${was}. Tippen zum Vergrößern` : was} testID={was === 'Foto' ? 'chatfoto' : `chat-${was.toLowerCase()}-bild`}>
        <Videoflaeche id={id} quelle={uri} laeuft={false} stumm fuellen="cover" style={style} />
      </Druck>
    );
  }
  const text = !lesbar ? 'Auf diesem Gerät nicht lesbar' : fehler ? `${was} nicht geladen. Tippen für neuen Versuch` : '';
  return (
    <Druck onPress={lesbar && fehler ? nochmal : undefined} onLongPress={onLongPress} delayLongPress={450}
      accessibilityLabel={text || `${was} wird geladen`} testID={text ? 'chatfoto-fehler' : 'chatfoto-laedt'}>
      <View style={[styles.flaeche, style]}>
        {text ? (
          <>
            <Ionicons name={lesbar ? 'refresh-outline' : 'lock-closed-outline'} size={24} color={colors.text2} />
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
