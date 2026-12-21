import React from 'react';
import { DESKTOP_SPALTE } from '../lib/browserBreite.web';
import { View } from 'react-native';
import { colors, themenStyles, useFarbthema } from '../constants/design';

export const BrowserRahmen = ({ children }: React.PropsWithChildren) => {
  useFarbthema();
  return <View style={styles.hintergrund}><View style={styles.spalte} testID="browser-spalte">{children}</View></View>;
};

const styles = themenStyles(() => ({
  hintergrund: { flex: 1, alignItems: 'center', backgroundColor: colors.surface2 },
  spalte: { flex: 1, width: '100%', maxWidth: DESKTOP_SPALTE, backgroundColor: colors.surface },
}));
