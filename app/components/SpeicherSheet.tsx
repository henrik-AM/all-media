import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Platform, ScrollView, View } from 'react-native';
import { Alert } from '../lib/rueckfrage'; // im Browser echte Rückfrage (Paket B Teil 2)
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from './AppText';
import { Druck } from './Druck';
import { Gruppentitel, Hinweis, Karte } from './EinstellungBausteine';
import { SheetRahmen } from './SheetRahmen';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import { medienAnfrage, uploadIstAktiv } from '../lib/medien';
import { useNetz } from '../lib/medienwahl';
import { useEinstellungen } from '../contexts/EinstellungenContext';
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
  eigene: { anzahl: number; bytes: number; bereiche: { ordner: string; name: string; anzahl: number; bytes: number }[]; arten: Record<'foto' | 'video' | 'ton' | 'dokument', { anzahl: number; bytes: number }> };
  chats: { chatId: string; quelle: 'chat' | 'kanal'; anzahl: number; bytes: number; eigeneBytes: number; fotos: number; videos: number; dokumente?: number }[];
  dateien: Datei[];
  unbenutzt: { pfad: string; bytes: number; art: 'foto' | 'video' }[];
  ohneGroesse: number;
  begrenzt: boolean;
  begrenztChats?: boolean;
  begrenztUnterthemen?: boolean;
};

/*
 * Eigene Aufnahmen bleiben beim Leeren (Gegenprüfung R1): Fotos aus Galerie
 * und Kamera liegen im Cache (ImagePicker/, Camera/), gesendete Dateien in
 * DocumentPicker/. GIFs und Dateien im Chat gibt es nur dort. Chat-Fotos liegen seit dem
 * 22.12.2026 auf dem Server; geöffnete (chatfotos/) dürfen weg.
 */
const EIGENE_AUFNAHMEN = /^(ImagePicker|Camera|DocumentPicker)$/i;

type Datei = { nachrichtId: string; chatId: string; quelle: 'chat' | 'kanal'; eigen: boolean; loeschbar: boolean; art: 'foto' | 'video' | 'dokument'; bytes: number; wann: string; anzeige: string | null };

/** Größe des App-Zwischenspeichers, rekursiv; `eigene` = Aufnahmen, die beim Leeren bleiben. */
function cacheMessen(): { bytes: number; dateien: number; eigene: number } {
  const { Directory, File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  let bytes = 0;
  let dateien = 0;
  let eigene = 0;
  const gehe = (d: InstanceType<typeof Directory>, tiefe: number, behalten: boolean) => {
    if (tiefe > 8) return;
    for (const e of d.list()) {
      if (e instanceof Directory) gehe(e, tiefe + 1, behalten || (tiefe === 0 && EIGENE_AUFNAHMEN.test(e.name)));
      else if (e instanceof File) {
        const n = Number(e.size) || 0;
        if (behalten) eigene += n;
        else { bytes += n; dateien++; }
      }
    }
  };
  gehe(new Directory(Paths.cache), 0, false);
  return { bytes, dateien, eigene };
}

/** Leert den Zwischenspeicher; gibt die Zahl der Einträge zurück, die sich nicht löschen ließen. */
function cacheLeeren(): number {
  const { Directory, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  let fehlgeschlagen = 0;
  for (const e of new Directory(Paths.cache).list()) {
    if (e instanceof Directory && EIGENE_AUFNAHMEN.test(e.name)) continue;
    try { e.delete(); } catch { fehlgeschlagen++; /* eine gesperrte Datei hält den Rest nicht auf */ }
  }
  return fehlgeschlagen;
}

const ARTEN_TEXT: Record<'foto' | 'video' | 'ton' | 'dokument', string> = { foto: 'Fotos', video: 'Videos', ton: 'Sprachaufnahmen', dokument: 'Dokumente' };

export const SpeicherSheet = ({ onClose, onOpenNachricht }: {
  onClose: () => void;
  onOpenNachricht?: (chatId: string, quelle: 'chat' | 'kanal', nachrichtId: string) => void;
}) => {
  useFarbthema();
  // Meldungen stehen im Blatt: SheetRahmen ist ein eigenes Modal, der Toast aus
  // App.tsx läge darunter und bliebe unsichtbar (Simulator 13.12.2026).
  const [meldung, setMeldung] = useState('');
  const onNotice = setMeldung;
  useEffect(() => {
    if (!meldung) return;
    const t = setTimeout(() => setMeldung(''), 4000);
    return () => clearTimeout(t);
  }, [meldung]);
  const { supabase } = useSupabase();
  const { chats, archivierteChats, communityChats, users } = useDaten();
  const [daten, setDaten] = useState<Uebersicht | null>(null);
  const [fehler, setFehler] = useState('');
  const [geraet, setGeraet] = useState<{ bytes: number; dateien: number; eigene: number } | null>(null);
  const [laeuft, setLaeuft] = useState<string | null>(null);
  // Gezielt aufräumen: Dateien eines Chats und/oder einer Medienart.
  const [filterChat, setFilterChat] = useState<string | null>(null);
  const [filterArt, setFilterArt] = useState<'alle' | 'foto' | 'video' | 'dokument'>('alle');
  // Vorschau = ganze Datei: nur zeigen, wenn die Auto-Download-Regel ein fremdes
  // Foto dieser Größe jetzt laden würde (Mobilfunk, Grenze, Datensparmodus).
  const netzArt = useNetz();
  const { an, einstellungen } = useEinstellungen();
  const vorschauErlaubt = (bytes: number) =>
    Medienwahl.entscheiden({ art: 'foto', netz: netzArt, bytes, werte: einstellungen, datensparen: an('datensparen') }).laden;

  const laden = useCallback(async () => {
    setFehler('');
    if (Platform.OS !== 'web') try { setGeraet(cacheMessen()); } catch { setGeraet(null); }
    if (!supabase) return;
    try {
      const r = await medienAnfrage(supabase, '/api/speicher', {});
      setDaten(r as Uebersicht);
    } catch (e: any) {
      setFehler(e?.message || 'Speicher konnte nicht geladen werden.');
    }
  }, [supabase]);

  useEffect(() => { void laden(); }, [laden]);

  const chatVon = (id: string) => [...chats, ...archivierteChats, ...communityChats].find((c) => c.id === id);
  const chatName = (id: string) => chatVon(id)?.name ?? 'Unterthema';

  const leeren = () => {
    if (uploadIstAktiv()) return onNotice('Bitte erst das laufende Hochladen abwarten.');
    Alert.alert(
      'Zwischenspeicher leeren?',
      `${geraet ? Medienwahl.groesse(geraet.bytes) + ' ' : ''}Kopien auf diesem Gerät werden gelöscht. Deine Chats, Fotos und Videos in All Media bleiben erhalten und laden bei Bedarf neu. Eigene Aufnahmen bleiben auf dem Gerät.`,
      [
        { text: 'Abbrechen', style: 'cancel' },
        {
          text: 'Leeren',
          onPress: () => {
            let fehlgeschlagen = 0;
            try { fehlgeschlagen = cacheLeeren(); } catch { fehlgeschlagen = 1; }
            const nachher = cacheMessen();
            setGeraet(nachher);
            onNotice(fehlgeschlagen ? `Teilweise geleert — ${Medienwahl.groesse(nachher.bytes)} ließen sich nicht löschen` : 'Zwischenspeicher geleert');
          },
        },
      ]
    );
  };

  const unbenutztLoeschen = (u: Uebersicht['unbenutzt'][number]) => {
    Alert.alert('Datei löschen?', `${Medienwahl.platzhalter(u.art, u.bytes)} — steckt in keiner Nachricht mehr. Das lässt sich nicht rückgängig machen.`, [
      { text: 'Abbrechen', style: 'cancel' },
      {
        text: 'Löschen',
        style: 'destructive',
        onPress: async () => {
          if (!supabase) return;
          setLaeuft(u.pfad);
          try {
            await medienAnfrage(supabase, '/api/medien/loeschen', { pfad: u.pfad });
            onNotice('Datei gelöscht');
            await laden();
          } catch (e: any) {
            onNotice(e?.message || 'Löschen fehlgeschlagen');
          } finally {
            setLaeuft(null);
          }
        },
      },
    ]);
  };

  const endgueltig = (g: Datei) => {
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
              if (r.dateiGeloescht) onNotice(r.hinweis || 'Gelöscht — für alle im Chat');
              else Alert.alert('Nachricht gelöscht', r.hinweis || 'Die Datei bleibt gespeichert.');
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
    <SheetRahmen
      visible
      title="Speicher verwalten"
      onClose={onClose}
      hoch
      fuss={meldung ? <Text style={styles.meldung} accessibilityLiveRegion="polite" testID="speicher-meldung">{meldung}</Text> : undefined}
    >
      <ScrollView contentContainerStyle={styles.inhalt} testID="speicher-blatt">
        {/* Browser: kein App-Zwischenspeicher, den man messen oder leeren könnte (Paket B Teil 2). */}
        {Platform.OS !== 'web' && (<>
        <Gruppentitel>Auf diesem Gerät</Gruppentitel>
        <Karte>
          <View style={styles.zeile}>
            <View style={styles.text}>
              <Text style={styles.label}>Zwischenspeicher</Text>
              <Text style={styles.unter}>Vorschauen, verkleinerte Fotos, Exporte</Text>
            </View>
            <Text style={styles.wert} testID="speicher-geraet">{geraet ? Medienwahl.groesse(geraet.bytes) : '—'}</Text>
          </View>
          <View style={styles.zeile}>
            <View style={styles.text}>
              <Text style={styles.label}>Eigene Aufnahmen</Text>
              <Text style={styles.unter}>Gesendete Chatfotos, Dateien und Aufnahmen — bleiben beim Leeren</Text>
            </View>
            <Text style={styles.wert} testID="speicher-eigene-aufnahmen">{geraet ? Medienwahl.groesse(geraet.eigene) : '—'}</Text>
          </View>
          <Druck style={styles.knopfZeile} onPress={leeren} accessibilityRole="button" testID="speicher-leeren">
            <Ionicons name="trash-bin-outline" size={18} color={colors.brand} />
            <Text style={styles.knopf}>Zwischenspeicher leeren</Text>
          </Druck>
        </Karte>
        <Hinweis>Löscht nur Kopien auf diesem Gerät. Nichts verschwindet aus deinen Chats. Eigene Aufnahmen bleiben — sie gibt es nur hier.</Hinweis>
        </>)}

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
              {(Object.keys(daten.eigene.arten) as ('foto' | 'video' | 'ton' | 'dokument')[]).filter((a) => daten.eigene.arten[a].anzahl > 0).map((a) => (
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
                <Druck
                  key={c.chatId}
                  style={[styles.zeile, filterChat === c.chatId && styles.gewaehlt]}
                  onPress={() => setFilterChat(filterChat === c.chatId ? null : c.chatId)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: filterChat === c.chatId }}
                  accessibilityLabel={`${chatName(c.chatId)}, ${Medienwahl.groesse(c.bytes)}. Dateien dieses Chats zeigen`}
                  testID="speicher-chat"
                >
                  <View style={styles.text}>
                    <Text style={styles.label} numberOfLines={1}>{chatName(c.chatId)}{c.quelle === 'kanal' ? ' (Unterthema)' : ''}</Text>
                    <Text style={styles.unter}>{c.fotos} {c.fotos === 1 ? 'Foto' : 'Fotos'} · {c.videos} {c.videos === 1 ? 'Video' : 'Videos'}{c.eigeneBytes ? ` · ${Medienwahl.groesse(c.eigeneBytes)} von dir` : ''}</Text>
                  </View>
                  <Text style={styles.wert}>{Medienwahl.groesse(c.bytes)}</Text>
                  <Ionicons name={filterChat === c.chatId ? 'funnel' : 'chevron-forward'} size={16} color={colors.text3} />
                </Druck>
              ))}
            </Karte>
            {daten.ohneGroesse > 0 && <Hinweis>{daten.ohneGroesse} ältere Dateien ohne bekannte Größe sind nicht mitgezählt.</Hinweis>}
            {daten.begrenzt && <Hinweis>{`Gezählt sind die neuesten 3000 Anhänge${daten.begrenztChats && daten.begrenztUnterthemen ? ' in Chats und in Unterthemen' : daten.begrenztChats ? ' in Chats' : ' in Unterthemen'} — ältere fehlen in dieser Übersicht.`}</Hinweis>}

            {(() => {
              // Dateien eines gesperrten Chats stehen nur hinter seiner Sperre.
              const liste = daten.dateien
                .filter((d) => !chatVon(d.chatId)?.gesperrt)
                .filter((d) => (filterChat ? d.chatId === filterChat : d.bytes >= Medienwahl.GROSS_AB))
                .filter((d) => filterArt === 'alle' || d.art === filterArt)
                .slice(0, 60);
              return (
                <>
                  <Gruppentitel>{filterChat ? `Dateien in „${chatName(filterChat)}“` : `Große Dateien (ab ${Medienwahl.groesse(Medienwahl.GROSS_AB)})`}</Gruppentitel>
                  <View style={styles.chips}>
                    {(['alle', 'foto', 'video', 'dokument'] as const).map((a) => (
                      <Druck key={a} onPress={() => setFilterArt(a)} style={[styles.chip, filterArt === a && styles.chipAn]} accessibilityRole="button" accessibilityState={{ selected: filterArt === a }} testID={`speicher-filter-${a}`}>
                        <Text style={[styles.chipText, filterArt === a && styles.chipTextAn]}>{a === 'alle' ? 'Alle' : a === 'foto' ? 'Fotos' : a === 'video' ? 'Videos' : 'Dokumente'}</Text>
                      </Druck>
                    ))}
                    {filterChat && (
                      <Druck onPress={() => setFilterChat(null)} style={styles.chip} accessibilityRole="button" accessibilityLabel="Chatfilter aufheben" testID="speicher-filter-chat-weg">
                        <Text style={styles.chipText}>Alle Chats ✕</Text>
                      </Druck>
                    )}
                  </View>
                  <Karte>
                    {liste.length === 0 && <Text style={styles.leer}>{filterChat && chatVon(filterChat)?.gesperrt ? 'Dieser Chat ist gesperrt. Seine Dateien findest du in der Kontaktinfo unter „Speicher verwalten“.' : filterChat ? 'Keine passenden Dateien in diesem Chat.' : 'Keine Datei ist so groß.'}</Text>}
                    {liste.map((g) => (
                      <View key={g.nachrichtId} style={styles.zeile} testID="speicher-gross">
                        {/* Kasten 3 (Dezember 2026): antippen führt zur Nachricht im Chat. Erst das Blatt zu, sonst läge es darüber. */}
                        <Druck style={styles.antippen} onPress={() => { onClose(); onOpenNachricht?.(g.chatId, g.quelle, g.nachrichtId); }}
                          accessibilityRole="button" accessibilityLabel={`${Medienwahl.platzhalter(g.art, g.bytes)}, im Chat zeigen`} testID="speicher-oeffnen">
                        {g.art === 'foto' && g.anzeige && vorschauErlaubt(g.bytes) ? (
                          <Image source={{ uri: g.anzeige }} style={styles.vorschau} />
                        ) : (
                          <View style={[styles.vorschau, styles.vorschauLeer]}>
                            <Ionicons name={g.art === 'video' ? 'videocam-outline' : g.art === 'dokument' ? 'document-text-outline' : 'image-outline'} size={20} color={colors.text2} />
                          </View>
                        )}
                        <View style={styles.text}>
                          <Text style={styles.label}>{Medienwahl.platzhalter(g.art, g.bytes)}</Text>
                          <Text style={styles.unter} numberOfLines={2}>
                            {chatName(g.chatId)} · {new Date(g.wann).toLocaleDateString('de-DE')}{g.eigen ? (g.loeschbar ? '' : ' · im Unterthema nicht löschbar') : ' · nur der Absender kann löschen'}
                          </Text>
                        </View>
                        </Druck>
                        {g.loeschbar && (
                          laeuft === g.nachrichtId ? <ActivityIndicator color={colors.danger} /> : (
                            <Druck onPress={() => endgueltig(g)} accessibilityRole="button" accessibilityLabel="Endgültig löschen" testID="speicher-endgueltig" hitSlop={8}>
                              <Text style={styles.gefahr}>Löschen</Text>
                            </Druck>
                          )
                        )}
                      </View>
                    ))}
                  </Karte>
                  {(() => {
                    const c = filterChat ? daten.chats.find((y) => y.chatId === filterChat) : null;
                    return c && !chatVon(c.chatId)?.gesperrt && filterArt === 'alle' && c.anzahl > liste.length ? <Hinweis>{`Gezeigt: die ${liste.length} größten von ${c.anzahl} Dateien.`}</Hinweis> : null;
                  })()}
                </>
              );
            })()}
            <Hinweis>Endgültig löschen nimmt die Nachricht für alle im Chat zurück und entfernt die Datei, wenn sie nirgends sonst steckt. Videos zeigen ein Symbol statt eines Standbilds — ein Standbild müsste erst Videodaten laden.</Hinweis>

            {daten.unbenutzt.length > 0 && (
              <>
                <Gruppentitel>Nicht mehr verwendet</Gruppentitel>
                <Karte>
                  {daten.unbenutzt.map((u) => (
                    <View key={u.pfad} style={styles.zeile} testID="speicher-unbenutzt">
                      <View style={[styles.vorschau, styles.vorschauLeer]}>
                        <Ionicons name={u.art === 'video' ? 'videocam-outline' : 'image-outline'} size={20} color={colors.text2} />
                      </View>
                      <View style={styles.text}>
                        <Text style={styles.label}>{Medienwahl.platzhalter(u.art, u.bytes)}</Text>
                        <Text style={styles.unter}>Eigener Upload, in keiner Nachricht mehr</Text>
                      </View>
                      {laeuft === u.pfad ? <ActivityIndicator color={colors.danger} /> : (
                        <Druck onPress={() => unbenutztLoeschen(u)} accessibilityRole="button" accessibilityLabel="Datei löschen" testID="speicher-unbenutzt-loeschen" hitSlop={8}>
                          <Text style={styles.gefahr}>Löschen</Text>
                        </Druck>
                      )}
                    </View>
                  ))}
                </Karte>
              </>
            )}
            <Hinweis>Stand {new Date(daten.stand).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr</Hinweis>
          </>
        )}
      </ScrollView>
    </SheetRahmen>
  );
};

const styles = themenStyles((farben) => ({
  meldung: { ...typography.body, color: farben.text, textAlign: 'center' },
  inhalt: { paddingBottom: spacing.xl },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 11, minHeight: 48 },
  text: { flex: 1, minWidth: 0 },
  antippen: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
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
  gewaehlt: { backgroundColor: farben.brandSoft },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.pill, borderWidth: 1, borderColor: farben.border },
  chipAn: { backgroundColor: farben.brand, borderColor: farben.brand },
  chipText: { ...typography.small, color: farben.text },
  chipTextAn: { color: '#fff', fontWeight: '600' },
  vorschauLeer: { backgroundColor: farben.surface3, alignItems: 'center', justifyContent: 'center' },
  fehlerBox: { margin: spacing.lg, gap: spacing.sm },
  fehler: { ...typography.small, color: farben.danger },
}));
