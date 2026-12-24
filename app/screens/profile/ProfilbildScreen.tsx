import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '../../components/AppText';
import { Avatar } from '../../components/Avatar';
import { ListenKnopf, Karte } from '../../components/EinstellungBausteine';
import { SeitenKopf } from '../../components/SeitenKopf';
import { useProfilbild } from '../../components/ProfilbildWahl';
import { useProfil } from '../../contexts/ProfilContext';
import { useFarbthema, colors, spacing, themenStyles, typography } from '../../constants/design';

const T = (require('../../../gemeinsam/profilfelder') as typeof import('../../../gemeinsam/profilfelder')).TEXTE;

interface Props {
  onBack: () => void;
  onNotice: (text: string) => void;
}

/**
 * Die Seite „Profilbild bearbeiten“ (Messenger-Feedback Dezember 2026, Kasten 10.1).
 *
 * Henrik: „unter meinem Profilbild drei Aktionen. Tausche sie aus durch
 * Profilbild bearbeiten, und dann auf einer neuen Seite soll man immer noch
 * die Funktion haben.“ Erreichbar aus dem Blatt und der Seite „Profil bearbeiten“.
 */
export const ProfilbildScreen = ({ onBack, onNotice }: Props) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const { eigenesProfil } = useProfil();
  const [meldung, setMeldung] = useState<string | null>(null);
  // Der Upload läuft weiter, wenn man die Seite verlässt; dann meldet ihn die App.
  const offen = useRef(true);
  useEffect(() => {
    offen.current = true;
    return () => { offen.current = false; };
  }, []);
  const bild = useProfilbild((text) => (offen.current ? setMeldung(text) : onNotice(text)));
  const aendern = (quelle: 'galerie' | 'kamera' | 'entfernen') => {
    setMeldung(null);
    void bild.aendern(quelle);
  };

  return (
    <View style={[styles.seite, { paddingTop: insets.top }]} testID="profilbild-seite">
      <SeitenKopf titel={T.bildBearbeiten} onZurueck={onBack} testID="profilbild-zurueck" />
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xxl + insets.bottom }}>
        <View style={styles.bildBlock}>
          <View>
            <Avatar id="me" name={eigenesProfil.name} size={160} bild={bild.vorschau} />
            {bild.laedt && (
              <View style={styles.laedt}>
                <ActivityIndicator color={colors.white} />
              </View>
            )}
          </View>
          {!!meldung && (
            <Text style={styles.meldung} testID="profilbild-meldung" accessibilityLiveRegion="polite">{meldung}</Text>
          )}
        </View>
        <Karte>
          <ListenKnopf label={T.bildWaehlen} icon="images-outline" disabled={bild.laedt} onPress={() => aendern('galerie')} testID="profilbild-mediathek" />
          <ListenKnopf label={T.bildAufnehmen} icon="camera-outline" disabled={bild.laedt} onPress={() => aendern('kamera')} testID="profilbild-kamera" letzte={!bild.hatBild} />
          {bild.hatBild && (
            <ListenKnopf label={T.bildEntfernen} icon="trash-outline" gefahr disabled={bild.laedt} onPress={() => aendern('entfernen')} testID="profilbild-entfernen" letzte />
          )}
        </Karte>
      </ScrollView>
    </View>
  );
};

const styles = themenStyles((colors) => ({
  seite: { flex: 1, backgroundColor: colors.surface },
  bildBlock: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xl, paddingHorizontal: spacing.lg },
  laedt: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 80,
    backgroundColor: 'rgba(0,0,0,0.4)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  meldung: { ...typography.message, color: colors.text2, textAlign: 'center' },
}));
