import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '../../components/AppText';
import { ChatexportSheet } from '../../components/ChatexportSheet';
import { Druck } from '../../components/Druck';
import { Chatfoto } from '../../components/Chatfoto';
import { Motiv } from '../../components/Motiv';
import { Videoflaeche } from '../../components/Videoflaeche';
import { Gruppentitel, Hinweis, Karte, ListenKnopf } from '../../components/EinstellungBausteine';
import { colors, radius, spacing, themenStyles, typography, useFarbthema } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { useEinstellungen } from '../../contexts/EinstellungenContext';
import { useProfil } from '../../contexts/ProfilContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import { chatSpeicher, nachrichtenVerbergen, type Chatspeicher, type SpeicherArt } from '../../lib/aktionen';
import { seiteLaden } from '../../lib/chatverlauf';
import { useNetz } from '../../lib/medienwahl';
import { Alert } from '../../lib/rueckfrage';
import type { Merkzettel } from '../../lib/rueckweg';
import { useScrollstelle } from '../../lib/scrollstelle';
import { Chat, Message } from '../../types';
import * as Medienwahl from '../../../gemeinsam/medienwahl';

const Regeln = require('../../../gemeinsam/chateinstellungen') as typeof import('../../../gemeinsam/chateinstellungen');
const Krypto = require('../../../gemeinsam/krypto') as typeof import('../../../gemeinsam/krypto');

type Datei = Chatspeicher['dateien'][number];
const ARTEN: { key: SpeicherArt; label: string; eins: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
  { key: 'fotos', label: 'Fotos', eins: 'Foto', icon: 'image-outline' },
  { key: 'videos', label: 'Videos', eins: 'Video', icon: 'videocam-outline' },
  { key: 'dokumente', label: 'Dokumente', eins: 'Dokument', icon: 'document-text-outline' },
  { key: 'sprache', label: 'Sprachnachrichten', eins: 'Sprachnachricht', icon: 'mic-outline' },
];
const zahl = (n: number) => n.toLocaleString('de-DE');
const nachrichten = (n: number) => `${zahl(n)} ${n === 1 ? 'Nachricht' : 'Nachrichten'}`;

/**
 * „Speicher verwalten“ eines Chats (Messenger-Feedback Dezember 2026, Kasten 4):
 * Platz je Art, Dateien größte zuerst, einzeln löschen, Chat oder Vorjahre
 * leeren. Alles gilt nur für die eigene Seite (Schema 187).
 */
export const ChatSpeicherScreen = ({ chat, merk, onBack, onZurNachricht, onEntfernt, onNotice }: {
  chat: Chat;
  merk?: Merkzettel;
  onBack: () => void;
  onZurNachricht: (id: string) => void;
  /** Eben gelöschte Nachricht auch aus dem Sitzungsspeicher der App nehmen. */
  onEntfernt: (id: string) => void;
  onNotice: (text: string) => void;
}) => {
  useFarbthema();
  const insets = useSafeAreaInsets();
  const { supabase } = useSupabase();
  const { ichId, users, chatsNeuLaden } = useDaten();
  const { chatLeeren } = useProfil();
  const { an, einstellungen } = useEinstellungen();
  const netz = useNetz();
  const listeRef = useRef<FlatList<Datei>>(null);
  const { ref: _ref, ...stelle } = useScrollstelle(merk, { liste: listeRef });
  const [stand, setStand] = useState<Chatspeicher | null>(null);
  const [bekannt, setBekannt] = useState<Map<string, Message>>(new Map());
  const [fehler, setFehler] = useState(false);
  const [laeuft, setLaeuft] = useState<string | null>(null);
  const [exportOffen, setExportOffen] = useState(false);
  const lauf = useRef(0);
  const vorjahr = useMemo(() => Regeln.vorjahresende(), []);

  const laden = useCallback(async () => {
    if (!supabase || !ichId) return;
    const nr = ++lauf.current;
    setFehler(false);
    try {
      const neu = await chatSpeicher(supabase, chat.id, vorjahr);
      if (nr === lauf.current) setStand(neu);
    } catch (e: any) {
      console.warn('Chatspeicher:', e?.message ?? e);
      if (nr === lauf.current) setFehler(true);
    }
  }, [supabase, ichId, chat.id, vorjahr]);
  useEffect(() => {
    void laden();
    // Selbstlöschende Dateien verschwinden auch, während die Ansicht offen ist.
    const uhr = setInterval(() => void laden(), 30_000);
    return () => { clearInterval(uhr); lauf.current += 1; };
  }, [laden]);

  // Vorschau und Dateiname der jüngsten Dateien; ältere zeigen ein Symbol.
  useEffect(() => {
    if (!supabase || !ichId) return;
    let ab = false;
    seiteLaden(supabase, ichId, { chatId: chat.id, kanal: false })
      .then((m) => { if (!ab) setBekannt(new Map(m.map((x) => [x.id, x]))); })
      .catch(() => undefined);
    return () => { ab = true; };
  }, [supabase, ichId, chat.id]);

  const tun = async (was: string, arbeit: () => Promise<void>, danach: string) => {
    if (laeuft) return;
    setLaeuft(was);
    try {
      await arbeit();
      onNotice(danach);
    } catch (e: any) {
      console.warn('Chatspeicher ändern:', e?.message ?? e);
      onNotice('Das hat nicht geklappt. Es wurde nichts gelöscht.');
    } finally {
      setLaeuft(null);
      void laden();
    }
  };

  const fragen = (titel: string, text: string, knopf: string, dann: () => void) =>
    Alert.alert(titel, text, [{ text: 'Abbrechen', style: 'cancel' }, { text: knopf, style: 'destructive', onPress: dann }]);
  const NUR_HIER = 'Das gilt nur für dich, bei allen anderen im Chat bleibt alles stehen. Es lässt sich nicht rückgängig machen.';

  const loeschen = (d: Datei) => {
    const art = ARTEN.find((a) => a.key === d.art)!;
    fragen(`${art.eins} löschen?`, `Die Nachricht mit dieser Datei (${Medienwahl.groesse(d.bytes)}) verschwindet aus deinem Chat. ${NUR_HIER}`, 'Bei mir löschen', () =>
      void tun(d.id, async () => {
        await nachrichtenVerbergen(supabase!, [d.id]);
        onEntfernt(d.id);
        void chatsNeuLaden();
      }, 'Bei dir gelöscht'));
  };
  const leeren = (nurVorjahre: boolean) => {
    const n = nurVorjahre ? stand!.vorher : stand!.nachrichten;
    const jahr = new Date().getFullYear();
    fragen(nurVorjahre ? 'Vorjahre leeren?' : 'Chat leeren?',
      `${nachrichten(n)}${nurVorjahre ? ` von vor ${jahr}` : ''} samt Medien ${n === 1 ? 'verschwindet' : 'verschwinden'} bei dir. ${NUR_HIER}`,
      nurVorjahre ? 'Vorjahre leeren' : 'Chat leeren',
      () => void tun(nurVorjahre ? 'vorjahre' : 'leeren', () => chatLeeren(chat.id, nurVorjahre ? vorjahr : undefined), nurVorjahre ? 'Nachrichten aus Vorjahren geleert' : 'Chat geleert'));
  };

  const bild = (d: Datei) => {
    const m = bekannt.get(d.id);
    const art = ARTEN.find((a) => a.key === d.art)!;
    const video = d.art === 'videos';
    const zeigbar = m?.mediaUrl && !m.zurueckgenommen && (video || d.art === 'fotos') && Medienwahl.entscheiden({
      art: video ? 'video' : 'foto', netz, werte: einstellungen, datensparen: an('datensparen'), eigen: d.sender_id === ichId,
    }).laden;
    if (zeigbar && Krypto.istVerschlosseneDatei(m!.mediaUrl)) {
      return <Chatfoto id={d.id} adresse={m!.mediaUrl!} sitzung={m!.mediaSitzung} style={styles.bild} onOeffnen={() => onZurNachricht(d.id)} />;
    }
    if (zeigbar) return <Videoflaeche id={d.id} quelle={m!.mediaUrl!} laeuft={false} stumm style={styles.bild} />;
    return <Motiv id={d.id} icon={art.icon} iconSize={20} style={styles.bild} />;
  };

  const kopf = stand && (
    <View>
      <Gruppentitel>Belegter Platz</Gruppentitel>
      <Karte>
        {ARTEN.map((a) => {
          const s = stand.summen[a.key] ?? { bytes: 0, anzahl: 0 };
          return (
            <View key={a.key} style={styles.zeile} testID={`chatspeicher-${a.key}`}>
              <Ionicons name={a.icon} size={20} color={colors.brand} />
              <Text style={styles.label}>{a.label}</Text>
              <Text style={styles.wert}>{s.anzahl ? `${zahl(s.anzahl)} · ${Medienwahl.groesse(s.bytes)}` : 'Keine'}</Text>
            </View>
          );
        })}
        <View style={styles.zeile}>
          <Text style={[styles.label, styles.fett]}>Gesamt</Text>
          <Text style={[styles.wert, styles.fett]} testID="chatspeicher-gesamt">{Medienwahl.groesse(ARTEN.reduce((n, a) => n + (stand.summen[a.key]?.bytes ?? 0), 0))}</Text>
        </View>
      </Karte>
      <Gruppentitel>Aufräumen</Gruppentitel>
      <Karte>
        <ListenKnopf label="Vorjahre exportieren und leeren" icon="download-outline" disabled={!stand.vorher || !!laeuft} onPress={() => setExportOffen(true)} testID="chatspeicher-export" />
        <ListenKnopf label={laeuft === 'vorjahre' ? 'Wird geleert …' : `Vorjahre leeren (${nachrichten(stand.vorher)})`} icon="calendar-outline" gefahr disabled={!stand.vorher || !!laeuft} onPress={() => leeren(true)} testID="chatspeicher-vorjahre" />
        <ListenKnopf label={laeuft === 'leeren' ? 'Wird geleert …' : `Chat leeren (${nachrichten(stand.nachrichten)})`} icon="trash-outline" gefahr letzte disabled={!stand.nachrichten || !!laeuft} onPress={() => leeren(false)} testID="chatspeicher-leeren" />
      </Karte>
      <Hinweis>Löschen und Leeren gelten nur für dich. Bei den anderen im Chat bleibt alles stehen.</Hinweis>
      <Gruppentitel>Dateien, größte zuerst</Gruppentitel>
    </View>
  );

  return (
    <View style={styles.container} testID="chat-speicher">
      <View style={[styles.kopf, { paddingTop: insets.top }]}>
        <Druck style={styles.zurueck} onPress={onBack} accessibilityRole="button" accessibilityLabel="Zurück" testID="speicher-zurueck">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
        <Text style={styles.titel} numberOfLines={1}>Speicher verwalten</Text>
        <View style={styles.zurueck} />
      </View>
      <FlatList
        ref={listeRef}
        {...stelle}
        data={stand?.dateien ?? []}
        keyExtractor={(d) => d.id}
        contentContainerStyle={{ paddingBottom: insets.bottom + spacing.xl, width: '100%', maxWidth: 900, alignSelf: 'center' }}
        ListHeaderComponent={kopf || undefined}
        ListEmptyComponent={stand ? <Text style={styles.leer}>In diesem Chat liegen keine Dateien.</Text> : undefined}
        ListFooterComponent={fehler ? (
          <Druck style={styles.nochmal} onPress={() => void laden()} accessibilityRole="button" testID="chatspeicher-nochmal">
            <Text style={styles.nochmalText}>Der Speicher ließ sich nicht laden. Tippen für neuen Versuch</Text>
          </Druck>
        ) : !stand ? <ActivityIndicator style={styles.laden} color={colors.brand} />
          : stand.dateien.length >= 500 ? <Hinweis>Gezeigt sind die 500 größten Dateien.</Hinweis> : undefined}
        renderItem={({ item: d }) => {
          const art = ARTEN.find((a) => a.key === d.art)!;
          const name = (d.art === 'dokumente' && bekannt.get(d.id)?.datei?.name) || art.eins;
          return (
            <View style={styles.zeile} testID="chatspeicher-datei">
              {bild(d)}
              <Druck style={styles.text} onPress={() => onZurNachricht(d.id)} accessibilityRole="button" accessibilityLabel={`${name}, ${Medienwahl.groesse(d.bytes)}, im Chat zeigen`} testID="chatspeicher-oeffnen">
                <Text style={styles.name} numberOfLines={1}>{name} · {Medienwahl.groesse(d.bytes)}</Text>
                <Text style={styles.unter} numberOfLines={1}>{d.sender_id === ichId ? 'Du' : users[d.sender_id]?.name ?? 'Mitglied'} · {new Date(d.created_at).toLocaleDateString('de-DE')}</Text>
              </Druck>
              {laeuft === d.id ? <ActivityIndicator color={colors.danger} /> : (
                <Druck style={styles.loeschen} disabled={!!laeuft} onPress={() => loeschen(d)} accessibilityRole="button" accessibilityLabel={`${name} bei mir löschen`} testID="chatspeicher-loeschen">
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Druck>
              )}
            </View>
          );
        }}
      />
      {exportOffen && (
        <ChatexportSheet
          chat={chat}
          vorjahre={{ bis: vorjahr, leeren: (stand) => chatLeeren(chat.id, vorjahr, stand) }}
          onClose={() => { setExportOffen(false); void laden(); }}
        />
      )}
    </View>
  );
};

const styles = themenStyles((farben) => ({
  container: { flex: 1, backgroundColor: farben.surface },
  kopf: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 0.5, borderBottomColor: farben.border },
  zurueck: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  titel: { ...typography.h3, flex: 1, textAlign: 'center', color: farben.text },
  zeile: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: 10, minHeight: 48 },
  label: { ...typography.body, flex: 1, color: farben.text },
  wert: { ...typography.body, color: farben.text2, textAlign: 'right' },
  fett: { fontWeight: '700' },
  bild: { width: 48, height: 48, borderRadius: radius.md, overflow: 'hidden' },
  text: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  name: { ...typography.body, color: farben.text },
  unter: { ...typography.small, fontWeight: '400', color: farben.text3, marginTop: 2 },
  loeschen: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  leer: { ...typography.body, color: farben.text3, textAlign: 'center', padding: spacing.xl },
  laden: { marginTop: spacing.xl },
  nochmal: { padding: spacing.lg, alignItems: 'center' },
  nochmalText: { ...typography.body, color: farben.brand, textAlign: 'center' },
}));
