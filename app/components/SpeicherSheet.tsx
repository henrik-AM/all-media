import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { Druck } from './Druck';
import { Gruppentitel, Hinweis, Karte } from './EinstellungBausteine';
import { SheetRahmen } from './SheetRahmen';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { medienAnfrage, uploadIstAktiv } from '../lib/medien';
import * as Medienwahl from '../../gemeinsam/medienwahl';

/*
 * Einstellungsfeedback 16.11., Q51 (Kasten 10.2): „Speicher verwalten“ mit
 * echten Zahlen. Zwei getrennte Dinge, sichtbar getrennt:
 *   - Zwischenspeicher DIESES Geräts (Paths.cache: Aufnahmen, verkleinerte
 *     Fotos, Exporte) — Leeren löscht nur Kopien.
 *   - In All Media gespeichert: eigene Uploads je Bereich, Medien je Chat,
 *     große Dateien — endgültig löschen nur eigene, für alle.
 * Daten: /api/speicher (web/server/speicher.js). Gegenstück: speicherSeite
 * in web/public/app.js.
 */
type Uebersicht = {
  stand: string;
  eigene: { anzahl: number; bytes: number; bereiche: { ordner: string; name: string; anzahl: number; bytes: number }[]; arten: Record<'foto' | 'video' | 'ton', { anzahl: number; bytes: number }> };
  chats: { chatId: string; anzahl: number; bytes: number; eigeneBytes: number; fotos: number; videos: number }[];
  gross: { nachrichtId: string; chatId: string; eigen: boolean; art: 'foto' | 'video'; bytes: number; wann: string; anzeige: string | null }[];
  ohneGroesse: number;
};

/** Größe des App-Zwischenspeichers, rekursiv. */
function cacheMessen(): { bytes: number; dateien: number } {
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  let bytes = 0;
  let dateien = 0;
  const gehe = (d: InstanceType<typeof Directory>, tiefe: number) => {
    if (tiefe > 8) return;
    for (const e of d.list()) {
      if (e instanceof Directory) gehe(e, tiefe + 1);
      else if (e instanceof File) { bytes += Number(e.size) || 0; dateien++; }
    }
  };
  gehe(new Directory(Paths.cache), 0);
  return { bytes, dateien };
}

function cacheLeeren() {
  const { Directory, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  for (const e of new Directory(Paths.cache).list()) {
    try { e.delete(); } catch { /* eine gesperrte Datei hält den Rest nicht auf */ }
  }
}

const ARTEN_TEXT: Record<'foto' | 'video' | 'ton', string> = { foto: 'Fotos', video: 'Videos', ton: 'Sprachaufnahmen' };

export const SpeicherSheet = ({ onClose, onNotice }: { onClose: () => void; onNotice: (text: string) => void }) => {
  useFarbthema();
  const { supabase } = useSupabase();
  const { chats, communityChats, users } = useDaten();
  const [daten, setDaten] = useState<Uebersicht | null>(null);
  const [fehler, setFehler] = useState('');
  const [geraet, setGeraet] = useState<{ bytes: number; dateien: number } | null>(null);
  const [laeuft, setLaeuft] = useState<string | null>(null);

  const laden = useCallback(async () => {
    setFehler('');
    try { setGeraet(cacheMessen()); } catch { setGeraet(null); }
    if (!supabase) return;
    try {
      const r = await medienAnfrage(supabase, '/api/speicher', {});
      setDaten(r as Uebersicht);
    } catch (e: any) {
      setFehler(e?.message || 'Speicher konnte nicht geladen werden.');
    }
  }, [supabase]);

  useEffect(() => { void laden(); }, [laden]);

  const chatName = (id: string) => [...chats, ...(communityChats ?? [])].find((c: any) => c.id === id)?.name ?? 'Chat';

  const leeren = () => {
    if (uploadIstAktiv()) return onNotice('Bitte erst das laufende Hochladen abwarten.');
    Alert.alert(
      'Zwischenspeicher leeren?',
      `${geraet ? Medienwahl.groesse(geraet.bytes) + ' ' : ''}Kopien auf diesem Gerät werden gelöscht. Deine Chats, Fotos und Videos in All Media bleiben erhalten und laden bei Bedarf neu.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Leeren',
          onPress: () => {
            try { cacheLeeren(); } catch { onNotice('Der Zwischenspeicher ließ sich nicht ganz leeren.'); }
            setGeraet(cacheMessen());
            onNotice('Zwischenspeicher geleert');
          },
        },
      ]
    );
  };

  const endgueltig = (g: Uebersicht['gross'][number]) => {
    Alert.alert(
      'Endgültig löschen?',
      `${Medienwahl.platzhalter(g.art, g.bytes)} aus „${chatName(g.chatId)}“ vom ${new Date(g.wann).toLocaleDateString('de-DE')}. Die Nachricht verschwindet für alle im Chat. Das lässt sich nicht rückgängig machen.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Endgültig löschen',
          style: 'destructive',
          onPress: async () => {
            if (!supabase) return;
            setLaeuft(g.nachrichtId);
            try {
              const r = await medienAnfrage(supabase, '/api/speicher/endgueltig', { nachrichtId: g.nachrichtId });
              onNotice(r.dateiGeloescht ? 'Gelöscht — für alle im Chat' : r.hinweis || 'Nachricht gelöscht');
              await laden();
            } catch (e: any) {
              onNotice(e?.message || 'Löschen fehlgeschlagen');
            } finally {
              setLaeuft(null);
            }
          },
        },
      ]
    );
  };

  return (
    <SheetRahmen visible title="Speicher verwalten" onClose={onClose} hoch>
      <ScrollView contentContainerStyle={styles.inhalt} testID="speicher-blatt">
        <Gruppentitel>Auf diesem Gerät</Gruppentitel>
        <Karte>
          <View style={styles.zeile}>
            <View style={styles.text}>
              <Text style={styles.label}>Zwischenspeicher</Text>
              <Text style={styles.unter}>Aufnahmen, verkleinerte Fotos, Exporte</Text>
            </View>
            <Text style={styles.wert} testID="speicher-geraet">{geraet ? Medienwahl.groesse(geraet.bytes) : '—'}</Text>
          </View>
          <Druck style={styles.knopfZeile} onPress={leeren} accessibilityRole="button" testID="speicher-leeren">
            <Ionicons name="trash-bin-outline" size={18} color={colors.brand} />
            <Text style={styles.knopf}>Zwischenspeicher leeren</Text>
          </Druck>
        </Karte>
        <Hinweis>Löscht nur Kopien auf diesem Gerät. Nichts verschwindet aus deinen Chats.</Hinweis>

        {!daten && !fehler && <ActivityIndicator style={styles.laden} color={colors.brand} />}
        {!!fehler && (
          <View style={styles.fehlerBox}>
            <Text accessibilityRole="alert" style={styles.fehler}>{fehler}</Text>
            <Druck onPress={laden} accessibilityRole="button"><Text style={styles.knopf}>Erneut versuchen</Text></Druck>
          </View>
        )}
        {daten && (
          <>
            <Gruppentitel>Deine Uploads in All Media</Gruppentitel>
            <Karte>
              <View style={styles.zeile}>
                <Text style={[styles.label, styles.fett, styles.links]}>Gesamt</Text>
                <Text style={[styles.wert, styles.fett]} testID="speicher-eigene">{Medienwahl.groesse(daten.eigene.bytes)} · {daten.eigene.anzahl} Dateien</Text>
              </View>
              {daten.eigene.bereiche.map((b) => (
                <View key={b.ordner} style={styles.zeile}>
                  <Text style={[styles.label, styles.links]}>{b.name}</Text>
                  <Text style={styles.wert}>{Medienwahl.groesse(b.bytes)} · {b.anzahl}</Text>
                </View>
              ))}
              {(Object.keys(daten.eigene.arten) as ('foto' | 'video' | 'ton')[]).filter((a) => daten.eigene.arten[a].anzahl > 0).map((a) => (
                <View key={a} style={styles.zeile}>
                  <Text style={styles.unterLabel}>davon {ARTEN_TEXT[a]}</Text>
                  <Text style={styles.wert}>{Medienwahl.groesse(daten.eigene.arten[a].bytes)}</Text>
                </View>
              ))}
            </Karte>
            <Hinweis>Liegt sicher auf dem Server und zählt nicht gegen den Speicher deines Telefons.</Hinweis>

            <Gruppentitel>Medien je Chat</Gruppentitel>
            <Karte>
              {daten.chats.length === 0 && <Text style={styles.leer}>In deinen Chats liegen keine Fotos oder Videos.</Text>}
              {daten.chats.map((c) => (
                <View key={c.chatId} style={styles.zeile} testID="speicher-chat">
                  <View style={styles.text}>
                    <Text style={styles.label} numberOfLines={1}>{chatName(c.chatId)}</Text>
                    <Text style={styles.unter}>{c.fotos} {c.fotos === 1 ? 'Foto' : 'Fotos'} · {c.videos} {c.videos === 1 ? 'Video' : 'Videos'}{c.eigeneBytes ? ` · ${Medienwahl.groesse(c.eigeneBytes)} von dir` : ''}</Text>
                  </View>
                  <Text style={styles.wert}>{Medienwahl.groesse(c.bytes)}</Text>
                </View>
              ))}
            </Karte>
            {daten.ohneGroesse > 0 && <Hinweis>{daten.ohneGroesse} ältere Dateien ohne bekannte Größe sind nicht mitgezählt.</Hinweis>}

            <Gruppentitel>{`Große Dateien (ab ${Medienwahl.groesse(Medienwahl.GROSS_AB)})`}</Gruppentitel>
            <Karte>
              {daten.gross.length === 0 && <Text style={styles.leer}>Keine Datei ist so groß.</Text>}
              {daten.gross.map((g) => (
                <View key={g.nachrichtId} style={styles.zeile} testID="speicher-gross">
                  {g.art === 'foto' && g.anzeige ? (
                    <Image source={{ uri: g.anzeige }} style={styles.vorschau} />
                  ) : (
                    <View style={[styles.vorschau, styles.vorschauLeer]}>
                      <Ionicons name={g.art === 'video' ? 'videocam-outline' : 'image-outline'} size={20} color={colors.text2} />
                    </View>
                  )}
                  <View style={styles.text}>
                    <Text style={styles.label}>{Medienwahl.platzhalter(g.art, g.bytes)}</Text>
                    <Text style={styles.unter} numberOfLines={2}>
                      {chatName(g.chatId)} · {new Date(g.wann).toLocaleDateString('de-DE')}{g.eigen ? '' : ' · nur der Absender kann löschen'}
                    </Text>
                  </View>
                  {g.eigen && (
                    laeuft === g.nachrichtId ? <ActivityIndicator color={colors.danger} /> : (
                      <Druck onPress={() => endgueltig(g)} accessibilityRole="button" accessibilityLabel="Endgültig löschen" testID="speicher-endgueltig" hitSlop={8}>
                        <Text style={styles.gefahr}>Löschen</Text>
                      </Druck>
                    )
                  )}
                </View>
              ))}
            </Karte>
            <Hinweis>Endgültig löschen nimmt die Nachricht für alle im Chat zurück und entfernt die Datei, wenn sie nirgends sonst steckt.</Hinweis>
            <Hinweis>Stand {new Date(daten.stand).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</Hinweis>
          </>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  inhalt: { paddingBottom: spacing.xl },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 11, minHeight: 48 },
  text: { flex: 1, minWidth: 0 },
  label: { ...typography.body, color: farben.text, flexShrink: 1 },
  // Label direkt in der Zeile: nimmt den Platz, der Wert steht rechts.
  links: { flex: 1 },
  unterLabel: { ...typography.small, color: farben.text2, flex: 1 },
  fett: { fontWeight: '700' },
  unter: { ...typography.small, fontWeight: '400', color: farben.text3, marginTop: 2 },
  wert: { ...typography.body, color: farben.text2, textAlign: 'right' },
  knopfZeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: 12, borderTopWidth: 0.5, borderTopColor: farben.border },
  knopf: { ...typography.body, fontWeight: '600', color: farben.brand },
  gefahr: { ...typography.body, fontWeight: '600', color: farben.danger },
  laden: { marginTop: spacing.xl },
  leer: { ...typography.small, color: farben.text3, padding: spacing.lg },
  vorschau: { width: 44, height: 44, borderRadius: radius.md },
  vorschauLeer: { backgroundColor: farben.surface3, alignItems: 'center', justifyContent: 'center' },
  fehlerBox: { margin: spacing.lg, gap: spacing.sm },
  fehler: { ...typography.small, color: farben.danger },
}));
