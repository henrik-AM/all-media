import React, { useState } from 'react';
import { ScrollView } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { AuswahlZeile, Gruppentitel, Hinweis, Karte } from './EinstellungBausteine';
import { useKartenStandort } from '../contexts/KartenStandortContext';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../constants/design';

const KartenStandort = require('../../gemeinsam/karten-standort') as typeof import('../../gemeinsam/karten-standort');

interface Props {
  /** Wer den Ort nach der jetzigen Auswahl sieht, als ganzer Satz. */
  werSiehtEs: string;
  onSichtbarkeit: () => void;
  onGestartet: () => void;
  onClose: () => void;
}

/**
 * Friend-Map: Dauer und Genauigkeit wählen, dann teilen (Kasten 12, F1).
 * Vorgewählt ist immer das Vorsichtige: ungefähr, eine Stunde. Fehler stehen
 * hier im Blatt — eine Meldung dahinter sähe auf iOS niemand.
 */
export const StandortTeilenSheet = ({ werSiehtEs, onSichtbarkeit, onGestartet, onClose }: Props) => {
  useFarbthema();
  const { stand, starten } = useKartenStandort();
  const [genau, setGenau] = useState(!!stand?.aktiv && !!stand.genau);
  const [minuten, setMinuten] = useState<number | null>(60);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const dauern = KartenStandort.dauernFuer(stand?.unter_18 ?? true);

  const los = async () => {
    if (laeuft) return;
    setLaeuft(true);
    setFehler(null);
    const problem = await starten(genau, minuten);
    setLaeuft(false);
    if (problem) setFehler(problem);
    else onGestartet();
  };

  return (
    <SheetRahmen
      visible
      title="Standort teilen"
      onClose={onClose}
      fuss={
        <Druck style={[styles.knopf, laeuft && styles.aus]} disabled={laeuft} onPress={() => void los()} accessibilityRole="button" testID="standort-teilen-start">
          <Text style={styles.knopfText}>{laeuft ? 'Wird gestartet …' : stand?.aktiv ? 'Übernehmen' : 'Teilen starten'}</Text>
        </Druck>
      }
    >
      <ScrollView contentContainerStyle={styles.inhalt}>
        {!!fehler && <Text style={styles.fehler} accessibilityRole="alert" testID="standort-teilen-fehler">{fehler}</Text>}
        <Gruppentitel>Wie genau?</Gruppentitel>
        <Karte>
          <AuswahlZeile label="Ungefähr" hinweis="Auf etwa 5 Kilometer gerundet, schon auf deinem Gerät." gewaehlt={!genau} onPress={() => setGenau(false)} testID="standort-ungefaehr" />
          <AuswahlZeile label="Genau" hinweis="Die Stelle, an der du gerade bist." gewaehlt={genau} onPress={() => setGenau(true)} letzte testID="standort-genau" />
        </Karte>
        <Gruppentitel>Wie lange?</Gruppentitel>
        <Karte>
          {dauern.map((d, i) => (
            <AuswahlZeile key={d.label} label={d.label} gewaehlt={minuten === d.minuten} onPress={() => setMinuten(d.minuten)} letzte={i === dauern.length - 1} testID={`standort-dauer-${d.minuten ?? 'offen'}`} />
          ))}
        </Karte>
        <Gruppentitel>Wer sieht es?</Gruppentitel>
        <Karte>
          <Druck style={styles.wer} onPress={onSichtbarkeit} accessibilityRole="button" testID="standort-teilen-wer">
            <Text style={styles.werText}>{werSiehtEs}</Text>
            <Text style={styles.werAendern}>Ändern</Text>
          </Druck>
        </Karte>
        <Hinweis>
          Dein Ort wird nur aktualisiert, solange All Media auf diesem Gerät geöffnet ist. Gespeichert ist immer nur der letzte Ort, nach spätestens 24 Stunden sieht ihn niemand mehr.
          {stand?.unter_18 ? ' Unter 18 geht das Teilen höchstens 24 Stunden am Stück. Legt ein Elternteil deine Bildschirmzeit fest, sieht es diese Einstellung, aber nicht deinen Ort.' : ''}
        </Hinweis>
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { paddingBottom: spacing.lg },
  fehler: {
    ...typography.small,
    fontWeight: '600',
    color: colors.danger,
    backgroundColor: colors.dangerSoft,
    borderRadius: radius.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
  },
  wer: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 12, minHeight: 50 },
  werText: { flex: 1, ...typography.body, color: colors.text },
  werAendern: { ...typography.body, fontWeight: '600', color: colors.brand },
  knopf: { marginHorizontal: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.brand, alignItems: 'center', paddingVertical: 14 },
  aus: { opacity: 0.6 },
  knopfText: { ...typography.name, color: colors.white },
}));
