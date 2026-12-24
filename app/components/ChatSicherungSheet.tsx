import React, { useContext, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { dateiWeitergeben } from '../lib/dateiWeitergeben';
import {
  MAX_DATEI, UMFANG, WIEDERHERSTELLUNG, erstellen, oeffnen, type ChatSicherung,
} from '../../gemeinsam/chat-sicherung';
import { AuthContext } from '../contexts/AuthContext';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import { ladeNachrichten } from '../lib/daten';
import { istOffen, oeffnen as chatEntsperrt, schliessen } from '../lib/chatschloss';
import { colors, spacing, themenStyles, typography, useFarbthema } from '../constants/design';
import type { Chat } from '../types';
import { Text } from './AppText';
import { ChatEntsperren } from './ChatEntsperren';
import { AuswahlZeile, Karte } from './EinstellungBausteine';
import { Druck } from './Druck';
import { SheetRahmen } from './SheetRahmen';

const ChatRegeln = require('../../gemeinsam/chateinstellungen') as typeof import('../../gemeinsam/chateinstellungen');

export function ChatSicherungSheet({ chats, onClose }: { chats: Chat[]; onClose: () => void }) {
  useFarbthema();
  const { supabase } = useSupabase();
  const { ichId, users } = useDaten();
  const { user } = useContext(AuthContext);
  const kontoRef = useRef(user?.id);
  kontoRef.current = user?.id;
  useEffect(() => {
    kontoRef.current = user?.id;
    return () => { kontoRef.current = undefined; };
  }, [user?.id]);
  const [abschnitt, setAbschnitt] = useState<'start' | 'sichern' | 'wiederherstellen'>('start');
  const [paket, setPaket] = useState<ReturnType<typeof erstellen> | null>(null);
  const [datei, setDatei] = useState<{ name: string; inhalt: string } | null>(null);
  const [schluessel, setSchluessel] = useState('');
  const [verlauf, setVerlauf] = useState<ChatSicherung | null>(null);
  const [fehler, setFehler] = useState('');
  const [meldung, setMeldung] = useState('');
  const [laeuft, setLaeuft] = useState(false);
  const aktiv = useRef(false);
  /** Aus diesem Chat stammt die vorbereitete Sicherung. */
  const paketChat = useRef<string | null>(null);
  /** In diesem Blatt entsperrter Chat. */
  const entsperrt = useRef<string | null>(null);
  /** Gesperrter Chat, der vor dem Sichern entsperrt werden muss. */
  const [tor, setTor] = useState<Chat | null>(null);

  const lade = async (vorgang: () => Promise<void>) => {
    if (aktiv.current) return;
    aktiv.current = true;
    setLaeuft(true);
    setFehler('');
    setMeldung('');
    try {
      await vorgang();
    } catch (e) {
      setFehler(e instanceof Error ? e.message : 'Das hat gerade nicht geklappt.');
    } finally {
      aktiv.current = false;
      setLaeuft(false);
    }
  };

  // Frisch gefragt: Datenschutz und Sperre können eben erst dazugekommen sein, auch von einem anderen Gerät.
  // false: Der Chat ist (wieder) gesperrt, das Blatt fragt nach dem Code.
  const exportErlaubt = async (chatId: string) => {
    const { data, error } = await supabase!.from('chat_members').select('is_locked, chats!inner(datenschutz)')
      .eq('chat_id', chatId).eq('user_id', ichId!).single();
    if (error) throw new Error('Das hat gerade nicht geklappt. Versuch es noch einmal.');
    if ((data.chats as any).datenschutz) {
      setPaket(null);
      throw new Error(ChatRegeln.DATENSCHUTZ_EXPORT);
    }
    if (!data.is_locked || istOffen(chatId)) return true;
    setPaket(null);
    setTor(chats.find((c) => c.id === chatId) ?? null);
    return false;
  };
  // Mit dem Blatt schließt auch der hier entsperrte Chat wieder.
  useEffect(() => () => { if (entsperrt.current) schliessen([entsperrt.current]); }, []);

  const vorbereiten = (chat: Chat) => lade(async () => {
    if (!supabase || !ichId || kontoRef.current !== ichId) throw new Error('Melde dich zum Sichern an.');
    if (!(await exportErlaubt(chat.id))) return;
    const nachrichten = await ladeNachrichten(supabase, chat.id, ichId, true);
    if (kontoRef.current !== ichId) return;
    paketChat.current = chat.id;
    setPaket(erstellen(ichId, chat.name, nachrichten
      .filter((n) => n.text?.trim() && !n.kuvertFehlt && !n.nichtPruefbar)
      .map((n) => ({
        absender: n.senderId === 'me' ? 'Du' : users[n.senderId]?.name || 'Unbekanntes Profil',
        zeit: n.zeitpunkt ?? n.time,
        text: n.text,
      }))));
  });

  const dateiTeilen = () => lade(async () => {
    if (paket && paketChat.current && !(await exportErlaubt(paketChat.current))) return;
    // Browser: kein Dateisystem, kein Datei-Teilen über expo-sharing (Paket B Teil 2).
    if (Platform.OS === 'web') {
      if (!paket || kontoRef.current !== ichId) return;
      const weg = await dateiWeitergeben(paket.datei, `all-media-chat-${Date.now()}.amchat`);
      if (weg !== 'abgebrochen') setMeldung(weg === 'geladen' ? 'Die Datei liegt in deinen Downloads.' : 'Prüfe, ob die Datei am gewünschten Ort liegt.');
      return;
    }
    if (!paket || !(await Sharing.isAvailableAsync())) throw new Error('Dateien lassen sich hier gerade nicht teilen.');
    if (kontoRef.current !== ichId) return;
    const ziel = new File(Paths.cache, `all-media-chat-${Date.now()}.amchat`);
    try {
      ziel.create();
      ziel.write(paket.datei);
      await Sharing.shareAsync(ziel.uri, { dialogTitle: 'Verschlüsselte Chat-Sicherung speichern', mimeType: 'application/octet-stream' });
      setMeldung('Prüfe, ob die Datei am gewünschten Ort liegt.');
    } finally {
      if (ziel.exists) ziel.delete();
    }
  });

  const dateiWahlen = () => lade(async () => {
    const auswahl = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (auswahl.canceled) return;
    // Browser: die Auswahl ist schon ein File-Objekt, ein Cache gibt es nicht.
    if (Platform.OS === 'web') {
      const webDatei = auswahl.assets[0].file;
      if (!webDatei) throw new Error('Die Datei ließ sich nicht lesen.');
      if (webDatei.size > MAX_DATEI) throw new Error('Die Sicherungsdatei ist zu groß.');
      const inhalt = await webDatei.text();
      if (kontoRef.current !== ichId) return;
      setDatei({ name: auswahl.assets[0].name, inhalt });
      setVerlauf(null);
      return;
    }
    const quellDatei = new File(auswahl.assets[0].uri);
    try {
      if (quellDatei.size > MAX_DATEI) throw new Error('Die Sicherungsdatei ist zu groß.');
      const inhalt = await quellDatei.text();
      if (kontoRef.current !== ichId) return;
      setDatei({ name: auswahl.assets[0].name, inhalt });
      setVerlauf(null);
    } finally {
      if (quellDatei.exists) quellDatei.delete();
    }
  });

  const wiederherstellen = () => lade(async () => {
    if (!datei || !schluessel.trim() || !ichId || kontoRef.current !== ichId) throw new Error('Wähle die Datei und gib den Wiederherstellungsschlüssel ein.');
    setVerlauf(oeffnen(ichId, datei.inhalt, schluessel));
    setSchluessel('');
  });

  const knopf = (titel: string, druck: () => void) => (
    <Druck style={styles.knopf} disabled={laeuft} onPress={druck} accessibilityRole="button">
      <Text style={styles.knopfText}>{titel}</Text>
    </Druck>
  );

  return (
    <SheetRahmen visible title="Chat-Verlauf sichern" onClose={onClose} hoch>
      <ScrollView contentContainerStyle={styles.inhalt} keyboardShouldPersistTaps="handled">
        <Text style={styles.hinweis}>{UMFANG}</Text>
        <Text style={styles.hinweis}>{WIEDERHERSTELLUNG}</Text>
        {!!fehler && <Text style={styles.fehler} accessibilityRole="alert">{fehler}</Text>}
        {!!meldung && <Text style={styles.hinweis} accessibilityLiveRegion="polite">{meldung}</Text>}
        {abschnitt === 'start' && <>
          {knopf('Sicherung erstellen', () => setAbschnitt('sichern'))}
          {knopf('Sicherung wiederherstellen', () => setAbschnitt('wiederherstellen'))}
        </>}
        {abschnitt === 'sichern' && (paket ? <>
          <Text style={styles.titel}>Wiederherstellungsschlüssel</Text>
          <Text selectable style={styles.hinweis}>{paket.schluessel}</Text>
          {knopf('Schlüssel kopieren', () => void lade(async () => {
            await Clipboard.setStringAsync(paket.schluessel);
            setMeldung('Schlüssel kopiert.');
          }))}
          {knopf('Verschlüsselte Datei speichern', () => void dateiTeilen())}
        </> : tor ? <ChatEntsperren titel="Dieser Chat ist gesperrt" text={`Entsperre „${tor.name}“, um ihn zu sichern.`} grund="Chat entsperren"
          onOffen={() => { const chat = tor; chatEntsperrt(chat.id); entsperrt.current = chat.id; setTor(null); void vorbereiten(chat); }} /> : chats.length ? <Karte>
          {chats.map((chat, i) => <AuswahlZeile key={chat.id} label={chat.name} hinweis={chat.archiviert ? 'Archiviert' : undefined}
            gewaehlt={false} letzte={i === chats.length - 1} onPress={() => (chat.gesperrt && !istOffen(chat.id) ? setTor(chat) : void vorbereiten(chat))} />)}
        </Karte> : <Text style={styles.hinweis}>Du hast noch keine Messenger-Chats.</Text>)}
        {abschnitt === 'wiederherstellen' && <>
          {knopf(datei?.name ?? 'Sicherungsdatei auswählen', () => void dateiWahlen())}
          {!verlauf && <>
            <TextInput style={styles.eingabe} placeholder="Wiederherstellungsschlüssel" accessibilityLabel="Wiederherstellungsschlüssel"
              autoCapitalize="none" autoCorrect={false} secureTextEntry value={schluessel} onChangeText={setSchluessel} />
            {knopf('Verlauf wiederherstellen', () => void wiederherstellen())}
          </>}
          {verlauf && <>
            <Text accessibilityRole="header" style={styles.titel}>{verlauf.chat} · Gesicherter Verlauf</Text>
            <Text style={styles.hinweis}>{datumAnzeigen(verlauf.zeitpunkt)}</Text>
            {verlauf.nachrichten.map((n, i) => <View key={i} style={styles.nachricht}>
              <Text style={styles.hinweis}>{n.absender} · {datumAnzeigen(n.zeit)}</Text>
              <Text style={styles.inhaltText}>{n.text}</Text>
            </View>)}
          </>}
        </>}
      </ScrollView>
    </SheetRahmen>
  );
}

function datumAnzeigen(wert: string) {
  const datum = new Date(wert);
  return Number.isNaN(datum.valueOf()) ? wert : datum.toLocaleString('de-DE');
}

const styles = themenStyles((farben) => ({
  inhalt: { padding: spacing.lg, gap: spacing.md },
  titel: { ...typography.name, color: farben.text },
  hinweis: { ...typography.preview, color: farben.text2 },
  fehler: { ...typography.preview, color: farben.danger },
  inhaltText: { ...typography.body, color: farben.text },
  nachricht: { backgroundColor: farben.surface2, padding: 10, borderRadius: 10, gap: 4 },
  eingabe: { color: farben.text, padding: 12, borderWidth: 1, borderColor: farben.border, borderRadius: 10 },
  knopf: { alignItems: 'center', justifyContent: 'center', minHeight: 44, padding: 8, borderRadius: 10, backgroundColor: farben.brand },
  knopfText: { ...typography.name, color: colors.white },
}));
