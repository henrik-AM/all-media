import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { Text, SchriftfaktorContext } from './AppText';
import { Regler } from './FarbfilterSheet';
import { SheetRahmen } from './SheetRahmen';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { useFarbthema, radius, spacing, themenStyles, typography } from '../constants/design';
import { faktor, SCHRIFT_KEY, stufe, STUFEN } from '../../gemeinsam/darstellung';

export const SchriftgroesseSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const { schriftgroesse, setzen } = useEinstellungen();
  const [entwurf, setEntwurf] = useState<number | null>(null);
  const [fehler, setFehler] = useState(false);
  const speichert = useRef(false);
  const index = entwurf ?? stufe(schriftgroesse);
  const gewaehlt = STUFEN[index];

  const sichern = async (neu: number) => {
    if (speichert.current) return;
    speichert.current = true;
    setFehler(false);
    setEntwurf(neu);
    const ok = await setzen(SCHRIFT_KEY, STUFEN[neu]);
    setEntwurf(null);
    setFehler(!ok);
    speichert.current = false;
  };

  return (
    <SheetRahmen visible title="Schriftgröße" onClose={onClose}>
      <View style={styles.inhalt}>
        <SchriftfaktorContext.Provider value={faktor(gewaehlt)}>
          <View style={styles.vorschau}>
            <Text style={styles.titel}>Schriftvorschau</Text>
            <Text style={styles.beispiel}>So sieht Text in All Media aus.</Text>
          </View>
        </SchriftfaktorContext.Provider>
        <Regler
          titel="Schriftgröße"
          wert={index}
          text={gewaehlt}
          min={0}
          max={STUFEN.length - 1}
          onZiehen={(neu) => { if (!speichert.current) setEntwurf(neu); }}
          onFertig={sichern}
        />
        <View style={styles.enden} accessible={false}>
          <Text style={styles.beispiel}>{STUFEN[0]}</Text>
          <Text style={styles.beispiel}>{STUFEN[STUFEN.length - 1]}</Text>
        </View>
        {fehler && <Text accessibilityRole="alert" style={styles.fehler}>Schriftgröße konnte nicht gespeichert werden.</Text>}
      </View>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingBottom: spacing.sm },
  vorschau: {
    margin: spacing.lg,
    padding: spacing.lg,
    gap: spacing.xs,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: farben.border,
    backgroundColor: farben.surface2,
  },
  titel: { ...typography.body, fontWeight: '700', color: farben.text },
  beispiel: { ...typography.small, color: farben.text2 },
  enden: { paddingHorizontal: spacing.lg, flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  fehler: { ...typography.small, margin: spacing.lg, color: farben.danger },
}));
