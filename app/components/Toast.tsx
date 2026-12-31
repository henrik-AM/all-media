import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, } from 'react-native';
import { Text } from './AppText';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

/** Ein eigenes Objekt je Meldung: Derselbe Text noch einmal ist eine neue Meldung und startet die Uhr neu. */
type Meldung = { text: string };

export const useMeldung = () => {
  const [meldung, setMeldung] = useState<Meldung | null>(null);
  const melden = useCallback((text: string | null) => setMeldung(text ? { text } : null), []);
  const meldungWeg = useCallback(() => setMeldung(null), []);
  return { meldung, melden, meldungWeg };
};

interface Props {
  message: Meldung | null;
  onHide: () => void;
}

export const Toast = ({ message, onHide }: Props) => {
  useFarbthema();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!message) return;

    Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true })
        // Bricht eine neue Meldung das Ausblenden ab, darf sie nicht mit verschwinden.
        .start(({ finished }) => { if (finished) onHide(); });
    }, 2000);

    return () => clearTimeout(timer);
  }, [message, opacity, onHide]);

  if (!message) return null;

  return (
    <Animated.View testID="meldung" style={[styles.toast, { opacity }]} pointerEvents="none">
      <Text style={styles.text}>{message.text}</Text>
    </Animated.View>
  );
};

const styles = themenStyles((colors) => ({
  toast: {
    position: 'absolute',
    bottom: 96,
    alignSelf: 'center',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: '#14171A',
    maxWidth: '86%',
  },
  text: { color: colors.white, textAlign: 'center', ...typography.body },
}));
