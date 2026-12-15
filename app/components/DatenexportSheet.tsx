import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Linking, Platform, ScrollView, View } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { dateiWeitergeben } from '../lib/dateiWeitergeben';
import { Text } from './AppText';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';
import { AuthContext } from '../contexts/AuthContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { useFarbthema, themenStyles, spacing, radius } from '../constants/design';
import { meineDaten } from '../lib/aktionen';
import { signiereMedien } from '../lib/medien';
import type { Abschnitt, Daten, Format, Links } from '../../gemeinsam/datenexport';

const D = require('../../gemeinsam/datenexport') as typeof import('../../gemeinsam/datenexport');

type Export = { daten: Daten; medien: Links; abschnitte: Abschnitt[] };
type Props = { onClose: () => void };

export function DatenexportSheet({ onClose }: Props) {
  useFarbthema();
  const { supabase } = useSupabase();
  const { user } = useContext(AuthContext);
  const konto = user?.id;
  const [groesse, setGroesse] = useState<unknown>(undefined);
  const [laeuft, setLaeuft] = useState(false);
  const [fehler, setFehler] = useState('');
  const [exportDaten, setExportDaten] = useState<Export | null>(null);
  const [abschnitt, setAbschnitt] = useState<Abschnitt | null>(null);
  const [teilt, setTeilt] = useState(false);
  const aktiv = useRef(false);
  const arbeit = useRef(false);

  useEffect(() => {
    aktiv.current = true;
    return () => { aktiv.current = false; };
  }, []);

  useEffect(() => {
    const abbruch = new AbortController();
    void D.schaetzen(async (signal) => {
      if (!supabase || !konto) return null;
      const { data, error } = await supabase.rpc('meine_daten_groesse').abortSignal(signal);
      return error ? null : data?.json_bytes ?? null;
    }, abbruch.signal).then((bytes) => {
      if (!abbruch.signal.aborted) setGroesse(bytes);
    });
    return () => abbruch.abort();
  }, [supabase, konto]);

  const starten = async () => {
    if (arbeit.current || !supabase || !konto || groesse === undefined) return;
    arbeit.current = true;
    setLaeuft(true);
    setFehler('');
    try {
      const gleichesKonto = async () => {
        const { data } = await supabase.auth.getSession();
        return aktiv.current && data.session?.user.id === konto;
      };
      if (!(await gleichesKonto())) return;
      const daten = await meineDaten(supabase, konto) as Daten;
      if (!(await gleichesKonto())) return;
      const abschnitte = D.abschnitte(daten).filter(({ zeilen }) => zeilen.length > 0);
      const adressen = D.medienAdressen(daten);
      const links = adressen.length ? await signiereMedien(supabase, adressen) : [];
      if (await gleichesKonto()) setExportDaten({ daten, medien: D.medienLinks(adressen, links), abschnitte });
    } catch {
      if (aktiv.current) setFehler('Deine Daten konnten gerade nicht zusammengestellt werden. Bitte versuche es erneut.');
    } finally {
      arbeit.current = false;
      if (aktiv.current) setLaeuft(false);
    }
  };

  const speichern = async (format: Format) => {
    if (!exportDaten || arbeit.current) return;
    arbeit.current = true;
    setTeilt(true);
    setFehler('');
    let ordner: Directory | undefined;
    try {
      // Browser: Datei direkt aus dem Speicher weitergeben (Paket B Teil 2).
      if (Platform.OS === 'web') {
        const html = format === 'html';
        await dateiWeitergeben(
          html ? D.html(exportDaten.daten, exportDaten.medien) : JSON.stringify(exportDaten.daten),
          D.dateiname(format),
          html ? 'text/html' : 'application/json'
        );
        return;
      }
      if (!(await Sharing.isAvailableAsync())) {
        setFehler('Auf diesem Gerät ist das Teilen von Dateien gerade nicht verfügbar.');
        return;
      }
      if (!aktiv.current) return;
      ordner = new Directory(Paths.cache, 'datenexport-' + Date.now());
      ordner.create();
      const datei = new File(ordner, D.dateiname(format));
      datei.create();
      const html = format === 'html';
      await datei.write(html ? D.html(exportDaten.daten, exportDaten.medien) : JSON.stringify(exportDaten.daten));
      if (!aktiv.current) return;
      await Sharing.shareAsync(datei.uri, {
        mimeType: html ? 'text/html' : 'application/json',
        UTI: html ? 'public.html' : 'public.json',
        dialogTitle: 'Meine All-Media-Daten',
      });
    } catch {
      if (aktiv.current) setFehler('Die Datei konnte nicht geteilt werden. Bitte versuche es erneut.');
    } finally {
      try { if (ordner?.exists) ordner.delete(); } catch { /* Der Systemcache wird später geräumt. */ }
      arbeit.current = false;
      if (aktiv.current) setTeilt(false);
    }
  };

  const knopf = (text: string, id: string, aktion: () => void, gesperrt: boolean) => (
    <Druck style={[styles.knopf, gesperrt && styles.gesperrt]} onPress={aktion}
      accessibilityRole="button" disabled={gesperrt} testID={id}>
      <Text style={styles.knopfText}>{text}</Text>
    </Druck>
  );

  const fuss = exportDaten
    ? <View style={styles.aktionen}>
        {knopf('HTML teilen', 'datenexport-html', () => void speichern('html'), teilt)}
        {knopf('JSON teilen', 'datenexport-json', () => void speichern('json'), teilt)}
      </View>
    : knopf('Daten zusammenstellen', 'datenexport-start', () => void starten(), laeuft || groesse === undefined);
  const fehlertext = fehler ? <Text style={styles.text} accessibilityRole="alert">{fehler}</Text> : null;

  return (
    <SheetRahmen visible hoch title={exportDaten ? 'Meine All-Media-Daten' : 'Meine Daten herunterladen'}
      onClose={onClose} fuss={fuss}>
      {!exportDaten && (
        <ScrollView contentContainerStyle={styles.inhalt}>
          <Text style={styles.text}>{D.UMFANG}</Text>
          <Text style={styles.text} accessibilityLiveRegion="polite">
            {groesse === undefined ? 'Speicherbedarf wird geschätzt …' : D.groesse(groesse)}
          </Text>
          <Text style={styles.text}>{D.MEDIEN}</Text>
          <Text style={styles.text}>{D.GRENZEN}</Text>
          <Text style={styles.text}>{D.VERTRAULICH}</Text>
          {laeuft && <View style={styles.aktionen}>
            <ActivityIndicator />
            <Text style={styles.text} accessibilityLiveRegion="polite">Deine Daten werden zusammengestellt …</Text>
          </View>}
          {fehlertext}
        </ScrollView>
      )}
      {exportDaten && !abschnitt && (
        <FlatList data={exportDaten.abschnitte} keyExtractor={(eintrag) => eintrag.key}
          contentContainerStyle={styles.inhalt}
          ListHeaderComponent={<View style={styles.inhaltKopf}>
            <Text style={styles.text}>{D.MEDIEN}</Text>
            <Text style={styles.text}>{D.VERTRAULICH}</Text>
            {fehlertext}
            <Text style={styles.titel} accessibilityRole="header">Inhaltsverzeichnis</Text>
          </View>}
          renderItem={({ item }) => <Druck accessibilityRole="button" style={styles.zeile}
            onPress={() => setAbschnitt(item)}>
            <Text style={styles.text}>{item.titel} ({item.zeilen.length})</Text>
          </Druck>}
        />
      )}
      {exportDaten && abschnitt && (
        <FlatList key={abschnitt.key} data={abschnitt.zeilen} keyExtractor={(_, index) => String(index)}
          contentContainerStyle={styles.inhalt}
          ListHeaderComponent={<View style={styles.inhaltKopf}>
            <Druck accessibilityRole="button" style={styles.zeile} onPress={() => setAbschnitt(null)}>
              <Text style={styles.text}>Zum Inhaltsverzeichnis</Text>
            </Druck>
            <Text style={styles.titel} accessibilityRole="header">{abschnitt.titel}</Text>
            {fehlertext}
          </View>}
          renderItem={({ item }) => <View style={styles.eintrag}>
            {D.felder(item, exportDaten.medien).map(({ name, text, url }, index) => (
              <View key={index}>
                <Text style={styles.label}>{name}</Text>
                {url ? <Druck accessibilityRole="link" onPress={() => {
                  void Linking.openURL(url).catch(() => setFehler('Das Medium konnte nicht geöffnet werden.'));
                }}><Text style={styles.link}>{text}</Text></Druck>
                  : <Text style={styles.text} selectable>{text}</Text>}
              </View>
            ))}
          </View>}
        />
      )}
    </SheetRahmen>
  );
}

const styles = themenStyles((farben) => ({
  inhalt: { padding: spacing.md, gap: spacing.md },
  inhaltKopf: { gap: spacing.md },
  text: { color: farben.text, fontSize: 15 },
  titel: { color: farben.text, fontSize: 18, fontWeight: '700' },
  label: { color: farben.text, fontSize: 14, fontWeight: '600' },
  link: { color: farben.text, textDecorationLine: 'underline', paddingVertical: spacing.sm },
  zeile: { minHeight: 44, justifyContent: 'center', borderBottomWidth: 1, borderColor: farben.border },
  eintrag: { borderWidth: 1, borderColor: farben.border, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  aktionen: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' },
  knopf: { flexGrow: 1, minHeight: 44, justifyContent: 'center', alignItems: 'center',
    padding: spacing.sm, borderWidth: 1, borderColor: farben.border, borderRadius: radius.md },
  gesperrt: { opacity: 0.5 },
  knopfText: { color: farben.text, fontSize: 15, fontWeight: '600', textAlign: 'center' },
}));
