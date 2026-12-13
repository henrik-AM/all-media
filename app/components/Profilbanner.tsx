import React from 'react';
import { Image, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const { BANNER } = require('../../gemeinsam/profilfelder') as typeof import('../../gemeinsam/profilfelder');

export function Profilbanner({ wahl, bild }: { wahl?: string | null; bild?: string | null }) {
  if (wahl === 'Farbverlauf') {
    return <LinearGradient colors={BANNER.farben} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={styles.banner} testID="profilbanner" />;
  }
  if (wahl === 'Eigenes Bild' && bild) {
    return <Image source={{ uri: bild }} resizeMode="cover" style={styles.banner} testID="profilbanner" />;
  }
  return null;
}

const styles = StyleSheet.create({
  banner: { height: 94, borderRadius: 16, marginHorizontal: 16, marginVertical: 8 },
});
