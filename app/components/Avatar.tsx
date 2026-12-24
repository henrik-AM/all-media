import React from 'react';
import { Image, StyleSheet, View, ViewStyle } from 'react-native';
import { Text } from './AppText';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFarbthema, avatarPair, colors, initialsOf, themenStyles } from '../constants/design';
import { useDaten } from '../contexts/DatenContext';
import { useImMessenger } from '../contexts/KontaktBildContext';

const Kontaktbild = require('../../gemeinsam/kontaktbild') as typeof import('../../gemeinsam/kontaktbild');

interface Props {
  id: string;
  name: string;
  size?: number;
  group?: boolean;
  /** Grüner Punkt unten rechts. */
  online?: boolean;
  /**
   * Farbe aus der Datenbank. Normalerweise nicht nötig — der Avatar schlägt
   * sie selbst an der Kennung nach. Nur angeben, wo die Person nicht in der
   * geladenen Liste steht.
   */
  farbe?: string;
  /**
   * Eckenrundung. Ohne Angabe ein Kreis. Communitys werden als abgerundetes
   * Quadrat gezeichnet — das unterscheidet Gruppe von Person auf einen Blick.
   */
  ecke?: number;
  /**
   * Profilbild. Ohne Angabe schlaegt der Avatar es an der Kennung nach
   * (`users[id].avatar`, Kasten 12.5); `null` erzwingt die Initialen.
   */
  bild?: string | null;
  style?: ViewStyle;
}

/** Das Bild, das hier von dieser Person zu sehen sein darf, sonst null. Auch für die Großansicht. */
export function useProfilbild(id: string, bild?: string | null): string | null {
  const { users, kontaktBilder } = useDaten();
  const messenger = useImMessenger();
  if (bild === null) return null;
  return Kontaktbild.anzeigeFuer(id, {
    // E16-6 (Q25): Profilbild je Bereich nach der Einstellung der Person.
    profil: { avatar: bild === undefined ? users[id]?.avatar : bild, bildMessenger: users[id]?.bildMessenger, bildProfil: users[id]?.bildProfil },
    kontaktBilder,
    messenger,
  }).bild ?? null;
}

/**
 * Avatar als Verlauf statt als Fläche. Zwei Töne derselben Farbfamilie,
 * diagonal — das ist der Unterschied zwischen „Platzhalter" und „gestaltet".
 * Die Initialen liegen mit leichtem Schatten darauf, damit sie auf dem
 * helleren Ende des Verlaufs nicht wegkippen.
 */
export const Avatar = ({ id, name, size = 54, group = false, online = false, ecke, style, farbe, bild }: Props) => {
  useFarbthema();
  const base: ViewStyle = {
    width: size,
    height: size,
    borderRadius: ecke ?? size / 2,
    alignItems: 'center',
    justifyContent: 'center',
  };

  /*
   * Die Farbe gehört zur Person und steht in der Datenbank (profiles.color).
   * Sie hier nachzuschlagen statt sie durch vierzig Aufrufe zu reichen, hält
   * die Regel an einer Stelle — und keine Stelle kann sie vergessen.
   *
   * Vorher würfelte die App sie aus der Kennung: Anna war im Browser rosa und
   * in der App blau. Für alles, was keine Person ist (eine Community, ein
   * Gruppenname), gibt es keinen Eintrag — dann wird wie bisher gewürfelt.
   */
  const { users: alleNutzer } = useDaten();
  const eigenesFoto = useProfilbild(id, bild);
  const ausDatenbank = farbe ?? alleNutzer[id]?.color;
  const pair: [string, string] = group ? ['#7E93C4', '#4A6699'] : avatarPair(id, ausDatenbank);
  const dot = Math.max(11, Math.round(size * 0.32));
  // Das Profilbild liegt UEBER den Initialen, nicht statt ihrer: laedt es
  // nicht (abgelaufene Unterschrift, haengendes Netz), bleiben die
  // Initialen sichtbar statt einer leeren Flaeche.
  //
  // Kasten 28/7.8: im Messenger gewinnt mein eigenes Kontaktbild (Schema 94),
  // sonst das Profilbild — die Regel steht in gemeinsam/kontaktbild.js
  // (anzeigeFuer), dieselbe wie auf der Website. `bild === null` erzwingt
  // weiter die Initialen, auch im Messenger.
  const foto = group ? null : eigenesFoto;

  return (
    <View style={[{ width: size, height: size }, style]}>
      <LinearGradient
        colors={pair}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={base}
      >
        {group ? (
          <Ionicons name="people" size={size * 0.44} color={colors.white} />
        ) : (
          <Text allowFontScaling={false} style={[styles.initials, { fontSize: size * 0.33 }]}>{initialsOf(name)}</Text>
        )}
        {foto ? (
          <Image
            source={{ uri: foto }}
            style={[StyleSheet.absoluteFill, { borderRadius: ecke ?? size / 2 }]}
            accessibilityLabel={`Profilbild von ${name}`}
          />
        ) : null}
      </LinearGradient>
      {online && (
        <View
          style={[
            styles.online,
            { width: dot, height: dot, borderRadius: dot / 2, borderWidth: Math.max(2, dot * 0.2) },
          ]}
        />
      )}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  initials: {
    color: colors.white,
    fontWeight: '600',
    letterSpacing: 0.2,
    textShadowColor: 'rgba(0,0,0,0.16)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 2,
  },
  online: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    backgroundColor: colors.online,
    borderColor: colors.surface,
  },
}));
