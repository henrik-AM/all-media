import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from './AppText';
import { AuswahlZeile, Gruppentitel, Hinweis, Karte } from './EinstellungBausteine';
import { SheetRahmen } from './SheetRahmen';
import { useEinstellungen } from '../contexts/EinstellungenContext';
import { spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import * as Medienwahl from '../../gemeinsam/medienwahl';

/*
 * Einstellungsfeedback 16.11., Q53 (Kasten 10.4): mehr echte Stufen bis 1080p
 * und „wie aufgenommen“. Wirkung: Fotos verkleinert lib/supabaseStorage.ts
 * (bildVorbereiten), Videoaufnahmen der Kamera in CameraScreen (videoQuality).
 * Gegenstück: medienqualitaetSeite in web/public/app.js.
 */
export const MedienqualitaetSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const { einstellungen, setzen } = useEinstellungen();
  const [fehler, setFehler] = useState('');
  const [speichert, setSpeichert] = useState(false);
  const aktuell = Medienwahl.stufe(einstellungen);

  const sichern = async (stufe: string) => {
    if (speichert) return;
    setSpeichert(true);
    setFehler('');
    const ok = await setzen(Medienwahl.QUALI_SCHLUESSEL, stufe);
    setSpeichert(false);
    if (!ok) setFehler('Konnte nicht gespeichert werden. Bitte erneut versuchen.');
  };

  return (
    <SheetRahmen visible title="Medienqualität" onClose={onClose} hoch>
      <ScrollView contentContainerStyle={styles.inhalt} testID="medienqualitaet-blatt">
        <Hinweis>Für Fotos und Videos, die du veröffentlichst: Storys, Beiträge, Insight Time.</Hinweis>
        <Gruppentitel>Qualität beim Hochladen</Gruppentitel>
        <Karte>
          {Medienwahl.QUALI_WAHL.map((w, i) => (
            <AuswahlZeile
              key={w}
              label={w === Medienwahl.QUALI_STANDARD ? `${w} (empfohlen)` : w}
              hinweis={Medienwahl.QUALI[w].text}
              gewaehlt={w === aktuell}
              onPress={() => sichern(w)}
              letzte={i === Medienwahl.QUALI_WAHL.length - 1}
              testID={`medienqualitaet-${i}`}
            />
          ))}
        </Karte>
        <Hinweis>
          Höher heißt schärfer, aber größer: mehr Datenvolumen beim Hochladen und für alle, die es ansehen. Andere sehen
          genau die Fassung, die du hochlädst — schärfer als die Aufnahme wird nichts. Grenzen je Datei: Fotos 10 MB,
          Videos 50 MB.
        </Hinweis>
        <Gruppentitel>Was wo wirkt</Gruppentitel>
        <Hinweis>{Medienwahl.QUALI_GRENZEN}</Hinweis>
        {!!fehler && <Text accessibilityRole="alert" style={styles.fehler}>{fehler}</Text>}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingBottom: spacing.xl },
  fehler: { ...typography.small, margin: spacing.lg, color: farben.danger },
}));
