/**
 * Einstellungen 16.11., Kasten 4.6 (E16-4): Geräteverknüpfung.
 *
 * Henrik (Q15): „Der Punkt ‚Geräteverknüpfung‘ ist noch nicht richtig
 * ausgebaut, verbessere das.“ Bis hierher zwei feste Zeilen („Dieses Gerät —
 * gerade aktiv“, „Weitere Geräte verknüpfen — noch nicht verfügbar“).
 *
 * Jetzt die echten Anmeldungen aus auth.sessions (Schema 141,
 * meine_geraete): Gerät, zuletzt aktiv, seit wann, mit/ohne Zwei-Faktor.
 * Abmelden löscht die Sitzung; das Gerät verliert sofort den Zugriff, weil
 * jede Anfrage prüft, ob ihre Sitzung noch besteht. Verknüpft wird ein
 * Gerät, indem man sich dort anmeldet — mit Zwei-Faktor zusätzlich per Code.
 *
 * Gegenstück: openGeraete() in web/public/sicherheit-web.js.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { Karte, Gruppentitel, Hinweis } from './EinstellungBausteine';
import { HauptKnopf, Meldung } from './GeheimnisFelder';
import { colors, spacing, themenStyles, typography } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import { Geraet, Sicherheit, andereAbmelden, geraetAbmelden, geraeteLaden } from '../lib/sicherheit';

export const GeraeteSheet = ({ onClose }: { onClose: () => void }) => {
  const { supabase } = useSupabase();
  const [liste, setListe] = useState<Geraet[] | null>(null);
  const [fehler, setFehler] = useState('');
  const [erfolg, setErfolg] = useState('');
  const [frage, setFrage] = useState<string | null>(null);
  const [arbeitet, setArbeitet] = useState<string | null>(null);

  const laden = useCallback(async () => {
    if (!supabase) return;
    setFehler('');
    try {
      setListe(await geraeteLaden(supabase));
    } catch (e: any) {
      setFehler(e?.message || 'Laden hat nicht geklappt');
      setListe((l) => l ?? []);
    }
  }, [supabase]);

  useEffect(() => {
    void laden();
  }, [laden]);

  const abmelden = async (id: string) => {
    if (!supabase) return;
    if (frage !== id) return setFrage(id);
    setFrage(null);
    setArbeitet(id);
    setFehler('');
    setErfolg('');
    try {
      await geraetAbmelden(supabase, id);
      setErfolg(Sicherheit.GERAETE_TEXT.abgemeldet);
      await laden();
    } catch (e: any) {
      setFehler(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(null);
    }
  };

  const alleAndern = async () => {
    if (!supabase) return;
    if (frage !== 'alle') return setFrage('alle');
    setFrage(null);
    setArbeitet('alle');
    setFehler('');
    setErfolg('');
    try {
      await andereAbmelden(supabase);
      setErfolg(Sicherheit.GERAETE_TEXT.alleAbgemeldet);
      await laden();
    } catch (e: any) {
      setFehler(e?.message || 'Das hat nicht geklappt');
    } finally {
      setArbeitet(null);
    }
  };

  const zeilen = (liste ?? []).map((s) => Sicherheit.geraetZeile(s));
  const andere = zeilen.filter((z) => !z.aktuell);
  const dieses = zeilen.find((z) => z.aktuell);

  const Zeile = ({ z, letzte }: { z: ReturnType<typeof Sicherheit.geraetZeile>; letzte: boolean }) => (
    <View style={[styles.zeile, !letzte && styles.trenner]} testID={z.aktuell ? 'geraet-dieses' : `geraet-${z.id}`}>
      <Ionicons
        name={z.art === 'app' ? 'phone-portrait-outline' : z.art === 'programm' ? 'code-slash-outline' : 'desktop-outline'}
        size={22}
        color={z.aktuell ? colors.brand : colors.text2}
      />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.name} numberOfLines={1}>
          {z.name}
        </Text>
        <Text style={styles.sub} numberOfLines={2}>
          {[z.aktuell ? 'Dieses Gerät' : z.neben, z.seit, z.zweiFaktor ? 'mit Zwei-Faktor' : ''].filter(Boolean).join(' · ')}
        </Text>
      </View>
      {!z.aktuell &&
        (arbeitet === z.id ? (
          <ActivityIndicator color={colors.brand} />
        ) : (
          <Druck
            onPress={() => abmelden(z.id)}
            hitSlop={8}
            style={styles.abmelden}
            accessibilityRole="button"
            accessibilityLabel={frage === z.id ? `${z.name} wirklich abmelden` : `${z.name} abmelden`}
            testID={`geraet-abmelden-${z.id}`}
          >
            <Text style={[styles.abmeldenText, frage === z.id && styles.gefahr]}>{frage === z.id ? 'Wirklich?' : 'Abmelden'}</Text>
          </Druck>
        ))}
    </View>
  );

  return (
    <SheetRahmen visible title="Geräteverknüpfung" onClose={onClose} hoch>
      <ScrollView contentContainerStyle={{ paddingBottom: spacing.xl }} testID="geraete">
        <Hinweis>{Sicherheit.INFO.geraete}</Hinweis>
        {liste === null ? (
          <ActivityIndicator style={{ margin: spacing.xl }} color={colors.brand} />
        ) : (
          <>
            <Gruppentitel>Dieses Gerät</Gruppentitel>
            <Karte>{dieses ? <Zeile z={dieses} letzte /> : <Text style={styles.leer}>Wird geladen …</Text>}</Karte>
            <Gruppentitel>{`Weitere Geräte (${andere.length}${andere.length >= 49 ? '+' : ''})`}</Gruppentitel>
            <Karte>
              {andere.length === 0 ? (
                <Text style={styles.leer} testID="geraete-leer">
                  {Sicherheit.GERAETE_TEXT.leer}
                </Text>
              ) : (
                andere.map((z, i) => <Zeile key={z.id} z={z} letzte={i === andere.length - 1} />)
              )}
            </Karte>
            {andere.length > 1 && (
              <HauptKnopf
                text={frage === 'alle' ? 'Wirklich alle anderen abmelden?' : Sicherheit.GERAETE_TEXT.alleAndern}
                onPress={alleAndern}
                arbeitet={arbeitet === 'alle'}
                kennung="geraete-alle-abmelden"
              />
            )}
            <Meldung fehler={fehler} erfolg={erfolg} />
            <Gruppentitel>Gerät verknüpfen</Gruppentitel>
            <Hinweis>{Sicherheit.GERAETE_TEXT.verknuepfen}</Hinweis>
            {!!fehler && (
              <Druck onPress={laden} style={styles.nochmal} accessibilityRole="button" accessibilityLabel="Erneut versuchen">
                <Text style={styles.abmeldenText}>Erneut versuchen</Text>
              </Druck>
            )}
          </>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  zeile: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 12 },
  trenner: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  name: { ...typography.body, color: colors.text },
  sub: { ...typography.small, color: colors.text3, marginTop: 2 },
  abmelden: { paddingHorizontal: 8, paddingVertical: 6 },
  abmeldenText: { ...typography.name, color: colors.brand },
  gefahr: { color: colors.danger },
  leer: { ...typography.preview, color: colors.text3, padding: spacing.md },
  nochmal: { alignItems: 'center', padding: spacing.md },
}));
