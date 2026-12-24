import React from 'react';
import { StyleSheet } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { colors, useFarbthema } from '../constants/design';

/**
 * Zurück-Pfeil an einem einzeln geöffneten Beitrag oder Reel
 * (Messenger-Feedback 23.12., Kasten 1.3).
 *
 * Beiträge und Reels leben in ihren Feeds. Wer aus einem Profil, einem Chat
 * oder den Einstellungen dorthin kam, hatte bis zum 23.12.2026 keinen Weg
 * zurück. Im normalen Feed gibt es den Pfeil nicht.
 */
export const FeedZurueck = ({ onPress, aufBild }: { onPress: () => void; aufBild?: boolean }) => {
  useFarbthema();
  return (
    <Druck
      testID="feed-zurueck"
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel="Zurück"
      style={[stile.knopf, aufBild && stile.aufBild]}
    >
      <Ionicons name="arrow-back" size={22} color={aufBild ? '#FFFFFF' : colors.text} />
    </Druck>
  );
};

const stile = StyleSheet.create({
  knopf: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  aufBild: {
    position: 'absolute',
    top: 10,
    left: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});
