import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, } from 'react-native';
import { Text } from './AppText';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

interface Props {
  message: string | null;
  onHide: () => void;
}

export const Toast = ({ message, onHide }: Props) => {
  useFarbthema();
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!message) return;

    Animated.timing(opacity, { toValue: 1, duration: 140, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }).start(onHide);
    }, 2000);

    return () => clearTimeout(timer);
  }, [message, opacity, onHide]);

  if (!message) return null;

  return (
    <Animated.View testID="meldung" style={[styles.toast, { opacity }]} pointerEvents="none">
      <Text style={styles.text}>{message}</Text>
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
