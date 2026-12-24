import React, { useEffect, useState } from 'react';
import { Image, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar, useProfilbild } from '../components/Avatar';
import { Druck } from '../components/Druck';
import { Text } from '../components/AppText';
import { useFarbthema, colors, spacing, themenStyles } from '../constants/design';

interface Props {
  id: string;
  name: string;
  /** Gruppen haben kein eigenes Bild, nur ihr Symbol. */
  gruppe?: boolean;
  onBack: () => void;
}

/**
 * Das Profilbild groß. Gezeigt wird genau das Bild, das auch der kleine Avatar
 * zeigt (useProfilbild): Ist es für mich gesperrt, bleiben die Initialen.
 */
export const AvatarViewerScreen = ({ id, name, gruppe = false, onBack }: Props) => {
  useFarbthema();
  const { width, height } = useWindowDimensions();
  const bild = useProfilbild(id);
  const [kaputt, setKaputt] = useState(false);
  useEffect(() => setKaputt(false), [bild]);
  const kante = Math.min(width - 2 * spacing.lg, height - 220, 560);
  const foto = !gruppe && bild && !kaputt ? bild : null;
  return (
    <SafeAreaView style={styles.container} testID="profilbild-gross">
      <View style={styles.header}>
        <Druck onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel="Schließen" testID="profilbild-zu">
          <Ionicons name="close" size={28} color={colors.text} />
        </Druck>
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        <View style={{ width: 28 }} />
      </View>
      <View style={styles.content}>
        {foto ? (
          <Image source={{ uri: foto }} style={styles.foto} resizeMode="contain" onError={() => setKaputt(true)}
            accessibilityLabel={`Profilbild von ${name}`} testID="profilbild-foto" />
        ) : (
          <Avatar id={id} name={name} size={kante * 0.8} group={gruppe} bild={null} />
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.border,
  },
  name: { fontSize: 17, fontWeight: '600', color: colors.text, flex: 1, textAlign: 'center' },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  foto: { width: '100%', height: '100%', maxWidth: 900 },
}));
