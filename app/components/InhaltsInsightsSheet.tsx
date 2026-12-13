import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { spacing, radius, themenStyles, typography, useFarbthema } from '../constants/design';
import { useSupabase } from '../contexts/SupabaseContext';
import type { InhaltsInsights, InsightsZeitraum } from '../../gemeinsam/inhalts-insights';

const Insights = require('../../gemeinsam/inhalts-insights') as typeof import('../../gemeinsam/inhalts-insights');

export const InhaltsInsightsSheet = ({ onClose }: { onClose: () => void }) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const [daten, setDaten] = useState<InhaltsInsights | null>(null);
  const [fehler, setFehler] = useState(false);
  const [abruf, setAbruf] = useState(0);
  const [zeitraum, setZeitraum] = useState<InsightsZeitraum>(7);
  const [auswahl, setAuswahl] = useState<{ messwert: string; datum: string; anzahl: number | null } | null>(null);

  useEffect(() => {
    if (!supabase) return;
    let aktiv = true;
    setFehler(false);
    void (async () => {
      try {
        const { data, error } = await supabase.rpc('meine_inhalts_insights');
        if (error || !Array.isArray(data?.tage)) throw error ?? new Error('Insights fehlen');
        if (aktiv) setDaten(data);
      } catch {
        if (aktiv) setFehler(true);
      }
    })();
    return () => { aktiv = false; };
  }, [supabase, abruf]);

  return (
    <SheetRahmen visible title="Insights" onClose={onClose} hoch>
      <ScrollView contentContainerStyle={styles.inhalt}>
        {daten ? <>
          <View style={styles.zeitraeume}>
            {([7, 30] as const).map((tage) => (
              <Druck key={tage} style={[styles.zeitknopf, tage === zeitraum && styles.aktiv]}
                accessibilityRole="button" accessibilityState={{ selected: zeitraum === tage }}
                onPress={() => { setZeitraum(tage); setAuswahl(null); }}>
                <Text style={[styles.zusatz, tage === zeitraum && styles.aktivText]}>{tage} Tage</Text>
              </Druck>
            ))}
          </View>
          {Insights.auswerten(daten, zeitraum).map((wert) => (
            <View style={styles.karte} key={wert.id}>
              <Text style={styles.titel} accessibilityRole="header">{wert.titel}</Text>
              {wert.gesamt === null
                ? <Text style={styles.zusatz}>Für diesen Zeitraum fehlen Messdaten.</Text>
                : <Text style={styles.zahl}>{wert.gesamt.toLocaleString('de-DE')}</Text>}
              <Text style={styles.zusatz}>{wert.vergleich === null
                ? 'Für den Vergleich fehlen Messdaten.'
                : `Vorherige ${zeitraum} Tage: ${wert.vergleich.toLocaleString('de-DE')}`}</Text>
              <View style={styles.verlauf}>
                {wert.tage.map((tag) => (
                  <Druck key={tag.datum} style={styles.tag} accessibilityRole="button"
                    accessibilityLabel={`${tag.datum} ${tag.anzahl === null ? 'Keine Messdaten' : `${tag.anzahl} ${wert.titel}`}`}
                    onPress={() => setAuswahl({ ...tag, messwert: wert.id })}>
                    <View style={[styles.balken, tag.anzahl === null && styles.ungemessen, { height: tag.anzahl ? Math.max(4, Math.round(68 * tag.anteil)) : 2 }]} />
                  </Druck>
                ))}
              </View>
              <View style={styles.achse}>
                <Text style={styles.zusatz}>{wert.tage[0]?.datum}</Text>
                <Text style={styles.zusatz}>{wert.tage[wert.tage.length - 1]?.datum}</Text>
              </View>
              {auswahl?.messwert === wert.id && <Text style={styles.titel} accessibilityLiveRegion="polite">
                {auswahl.datum} · {auswahl.anzahl?.toLocaleString('de-DE') ?? 'Keine Messdaten'}
              </Text>}
              <Text style={styles.zusatz}>{wert.hinweis}{wert.messbeginn ? ` Erfasst seit ${wert.messbeginn}.` : ''}</Text>
            </View>
          ))}
          <View style={styles.karte}>
            <Text style={styles.titel} accessibilityRole="header">Übersicht</Text>
            <Text style={styles.zusatz}>Verschiedene Besucher · 30 Tage: {daten.besucher30.toLocaleString('de-DE')}</Text>
            <Text style={styles.zusatz}>Aktuelle Follower: {daten.follower.toLocaleString('de-DE')}</Text>
            <Text style={styles.zusatz}>Eigene Beiträge und Videos: {daten.beitraege.toLocaleString('de-DE')}</Text>
            <Text style={styles.zusatz}>Aufrufe laut Inhaltszählern insgesamt: {daten.aufrufe.toLocaleString('de-DE')}</Text>
          </View>
          <Text style={styles.zusatz}>Tagesgrenzen in UTC. Der aktuelle Tag läuft.</Text>
        </> : fehler ? (
          <View style={styles.karte}>
            <Text style={styles.zusatz} accessibilityRole="alert">Die Insights konnten nicht geladen werden.</Text>
            <Druck style={styles.zeitknopf} onPress={() => setAbruf((n) => n + 1)}>
              <Text style={styles.zusatz}>Erneut versuchen</Text>
            </Druck>
          </View>
        ) : <ActivityIndicator accessibilityLabel="Insights werden geladen" />}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((colors) => ({
  inhalt: { padding: spacing.lg, gap: spacing.md },
  karte: { padding: spacing.md, gap: spacing.sm, backgroundColor: colors.surface2, borderRadius: radius.lg },
  zeitraeume: { flexDirection: 'row', gap: spacing.sm },
  zeitknopf: { minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, justifyContent: 'center', backgroundColor: colors.surface2 },
  aktiv: { backgroundColor: colors.brandSoft },
  aktivText: { color: colors.brand },
  titel: { ...typography.name, color: colors.text },
  zahl: { ...typography.title, color: colors.text },
  zusatz: { ...typography.preview, color: colors.text2 },
  verlauf: { flexDirection: 'row', height: 72, gap: 2 },
  tag: { flex: 1, height: '100%', justifyContent: 'flex-end' },
  balken: { backgroundColor: colors.brand, borderRadius: 2 },
  ungemessen: { backgroundColor: colors.border },
  achse: { flexDirection: 'row', justifyContent: 'space-between' },
}));
