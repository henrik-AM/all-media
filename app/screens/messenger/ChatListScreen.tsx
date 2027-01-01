import { aktiv as mitteilungsOptionAn } from '../../../gemeinsam/mitteilungseinstellungen';
import { InstantsBereich, useOffeneInstants } from '../../components/InstantsBereich';
import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, View, RefreshControl } from 'react-native';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from '../../components/Avatar';
import { StoryAvatar } from '../../components/StoryAvatar';
import { EmptyState } from '../../components/EmptyState';
import { BestandLaden } from '../../components/ProfilLaden';
import { SearchBar } from '../../components/SearchBar';
import { StoryRail } from '../../components/StoryRail';
import { useFarbthema, brandGradient, colors, radius, sizes, spacing, themenStyles, typography } from '../../constants/design';
import { Chat, InsightStatus, Story } from '../../types';
import type { Instant } from '../../../gemeinsam/instantsdaten';
import { haptic } from '../../lib/haptics';
import { useGescheiterteChats } from '../../lib/geplant';
import { useDaten } from '../../contexts/DatenContext';
import { useEinstellungen } from '../../contexts/EinstellungenContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import * as Aktion from '../../lib/aktionen';

type Zeile = { schluessel: string; name: string; chat?: Chat; instant?: Instant };

type Filter = 'all' | 'contacts' | 'groups';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Alle' },
  { key: 'contacts', label: 'Kontakte' },
  { key: 'groups', label: 'Gruppen' },
];

/** Nichts gesucht und trotzdem nichts da. Gleiche Texte in web/public/app.js. */
const LEER: Record<Filter, { title: string; text: string }> = {
  all: { title: 'Noch keine Chats', text: 'Such dir jemanden über das Plus oben rechts — dann steht hier euer Verlauf.' },
  contacts: { title: 'Noch keine Kontakte', text: 'Such dir jemanden über das Plus oben rechts — dann steht hier euer Verlauf.' },
  groups: { title: 'Noch keine Gruppen', text: 'Lege eine Gruppe an und hole die Leute dazu, mit denen du gemeinsam schreiben willst.' },
};

const ChatRegeln = require('../../../gemeinsam/chateinstellungen') as typeof import('../../../gemeinsam/chateinstellungen');

const mediaIcon = (media?: string) =>
  media === 'image' ? 'image-outline' : media === 'audio' ? 'mic-outline' : null;

interface Props {
  instantSprung?: string | null;
  onInstantSprungFertig?: (sprung: string) => void;
  allChats: Chat[];
  stories: Story[];
  onOpenChat: (chat: Chat) => void;
  onOpenStory: (story: Story) => void;
  onNewChat: () => void;
  /*
   * Langes Druecken auf einen Chat. Auf der Website gibt es das Blatt mit
   * Archivieren, Stummschalten, Gelesen und Loeschen seit jeher
   * (chatOptionen in web/public/app.js) — in der App fuehrte langes
   * Druecken ins Leere.
   */
  onChatOptionen?: (chat: Chat) => void;
  /** Die offenen Insights dieser Person ansehen. */
  onOpenInsights?: (userId: string) => void;
}

export const ChatListScreen = ({
  instantSprung,
  onInstantSprungFertig,
  allChats,
  stories,
  onOpenChat,
  onOpenStory,
  onNewChat,
  onChatOptionen,
  onOpenInsights,
}: Props) => {
  useFarbthema();
  /*
   * Die Insight Times. Das Handbuch verlangt sie genau hier: "Anzeige im
   * Chatbereich -> jeweilige(n/r) Chat/Gruppe", als Kamera-Emoji plus Zahl
   * hinter dem eingespeicherten Namen. Bis zum 01.09.2026 gab es sie
   * nirgends.
   */
  const { ichId, insightStreaks, insightStatus, geladen, neuLaden } = useDaten();
  // Kasten 14 (Dezember 2026): Eine geplante Nachricht ging nicht hinaus. Der Chat zeigt, welche.
  const geplantOffen = useGescheiterteChats(ichId);
  /*
   * „Vorschau anzeigen" aus den Einstellungen. Der Schalter stand seit Anfang
   * an in der Liste und wurde gespeichert, ohne dass ihn jemals etwas gelesen
   * hat (Audit vom 17.09.2026, Befund 1). Ist er aus, steht statt des
   * Nachrichtentextes nur „Neue Nachricht" — wer über die Schulter schaut,
   * liest nicht mit. Gleiche Regel in web/public/app.js (chatRow).
   */
  const { einstellungen } = useEinstellungen();
  const vorschauZeigen = mitteilungsOptionAn(einstellungen, 'vorschau', 'messenger');
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [instantFilter, setInstantFilter] = useState(false);
  const [instantSuche, setInstantSuche] = useState('');
  const [instantBlatt, setInstantBlatt] = useState(false);
  const [instantDirekt, setInstantDirekt] = useState<string | null>(null);
  const postfach = useOffeneInstants(instantFilter || instantBlatt);
  const gefiltert = instantFilter && Boolean(postfach.anzahl);

  useEffect(() => {
    if (postfach.anzahl === 0) setInstantFilter(false);
  }, [postfach.anzahl]);

  const instantsJePerson = useMemo(() => {
    const liste = new Map<string, Instant>();
    for (const instant of postfach.liste ?? []) {
      // Das Postfach liefert zuerst das älteste Instant.
      if (!liste.has(instant.absender)) liste.set(instant.absender, instant);
    }
    return liste;
  }, [postfach.liste]);

  const [zeit, setZeit] = useState(Date.now);
  useEffect(() => {
    const jetzt = Date.now();
    const naechsterAblauf = Math.min(...insightStatus.map(i => i.ablauf ? Date.parse(i.ablauf) : Infinity)
      .filter(ablauf => ablauf > jetzt));
    if (naechsterAblauf === Infinity) return;
    const uhr = setTimeout(() => setZeit(Date.now()), Math.min(naechsterAblauf - jetzt + 1, 2147483647));
    return () => clearTimeout(uhr);
  }, [insightStatus, zeit]);

  const insightsJePerson = useMemo(() => {
    const jetzt = Math.max(zeit, Date.now());
    const liste = new Map<string, { neu: InsightStatus[]; letzter: InsightStatus; erneut: number }>();
    for (const insight of insightStatus) {
      const eintrag = liste.get(insight.kontaktId) ?? { neu: [], letzter: insight, erneut: 0 };
      if (insight.richtung === 'empfangen' && !abgelaufen(insight, jetzt)) {
        if (!insight.gesehen) eintrag.neu.push(insight);
        else if (!insight.einmal) eintrag.erneut++;
      }
      if (Date.parse(insight.erstellt) > Date.parse(eintrag.letzter.erstellt)) eintrag.letzter = insight;
      liste.set(insight.kontaktId, eintrag);
    }
    return liste;
  }, [insightStatus, zeit]);

  /*
   * Kasten 25: In welchen Chats wurde ich ungelesen mit @ erwähnt? Der
   * Messenger hat keine Glocke (strikte Trennung von Videos, Schema 75) —
   * die Erwähnung zeigt sich deshalb hier als „@" vor der Zahl, wie bei
   * WhatsApp. Neu gefragt, sobald sich die Chatliste ändert. Gleiche Anzeige
   * in web/public/app.js (chatRow).
   */
  const { supabase } = useSupabase();
  const [erwaehnt, setErwaehnt] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!supabase) return;
    let aktiv = true;
    Aktion.meineChatErwaehnungen(supabase)
      .then((ids) => aktiv && setErwaehnt(new Set(ids)))
      .catch(() => aktiv && setErwaehnt(new Set()));
    return () => {
      aktiv = false;
    };
  }, [supabase, allChats]);

  const zeilen = useMemo<Zeile[]>(() => {
    const q = (gefiltert ? instantSuche : query).trim().toLowerCase();
    const aktiveChats = allChats.filter(chat => !chat.archiviert);
    if (gefiltert) {
      const chatJePerson = new Map(aktiveChats.filter(chat => !chat.isGroup).map(chat => [chat.userId, chat]));
      return [...instantsJePerson.values()].map(instant => {
        const chat = chatJePerson.get(instant.absender);
        return { schluessel: chat?.id ?? instant.absender, name: chat?.name ?? instant.name, chat, instant };
      }).filter(zeile => zeile.name.toLowerCase().includes(q));
    }
    return ChatRegeln.favoritenZuerst(aktiveChats.filter(chat => {
      if (filter === 'contacts' && chat.isGroup) return false;
      if (filter === 'groups' && !chat.isGroup) return false;
      return ChatRegeln.sucheTrifft(chat, q);
    })).map(chat => ({ schluessel: chat.id, name: chat.name, chat, instant: undefined }));
  }, [allChats, filter, gefiltert, instantsJePerson, instantSuche, query]);

  const onRefresh = async () => {
    setIsRefreshing(true);
    haptic.light();
    // Bis zum 24.09.2026 drehte sich hier nur der Kreisel. Ein neuer Chat —
    // etwa der aus einem geteilten Video (Kasten 3) — kam erst mit einem
    // Neustart. App.tsx uebernimmt neue Chats nach jedem Neuladen.
    await Promise.all([neuLaden(), postfach.auffrischen()]);
    setIsRefreshing(false);
  };

  const renderChat = ({ item }: { item: Chat }) => {
    const unread = item.unreadCount > 0;
    const icon = mediaIcon(item.previewMedia);
    // Nur im Zweierchat. Eine Gruppe hat mehrere Ketten, und eine Zahl fuer
    // alle zusammen waere keine.
    const streak = !item.isGroup && item.userId ? insightStreaks[item.userId] : undefined;
    const person = item.isGroup ? undefined : item.userId;
    const stand = person ? insightsJePerson.get(person) : undefined;
    const neu = stand?.neu.at(-1);
    const anzeige = neu ?? stand?.letzter;
    const erneut = stand?.erneut ?? 0;
    const insightOeffnen = person && (neu || erneut) && onOpenInsights ? () => onOpenInsights(person) : undefined;

    return (
      <View style={styles.zeile}>
        {anzeige && <InsightMarke
          kontakt={item.name} chatId={item.id} insight={anzeige} anzahl={stand?.neu.length ?? 0} erneut={erneut}
          jetzt={Math.max(zeit, Date.now())} onPress={insightOeffnen}
        />}
      <Druck
        testID={`chat-${item.id}`}
        style={({ pressed }) => [styles.row, styles.chatDruck, pressed && styles.rowPressed]}
        onPress={() => onOpenChat(item)}
        onLongPress={
          onChatOptionen
            ? () => {
                haptic.light();
                onChatOptionen(item);
              }
            : undefined
        }
      >
        {/* Kasten 11.1: Ring in der Chatliste (Messenger-Storys der Person). */}
        <StoryAvatar
          id={item.userId ?? item.id}
          name={item.name}
          size={sizes.avatarLg}
          group={item.isGroup}
          bereich="messenger"
        />
        <View style={styles.rowBody}>
          <View style={styles.rowTop}>
            <Text style={styles.rowName} numberOfLines={1}>
              {item.name}
            </Text>
            {/*
              * "4 Tage = 📷 4" — so steht es im Handbuch. Die Zahl blasst ab,
              * solange der Tag noch nicht vollstaendig ist: eine Kette, bei
              * der heute erst einer gesendet hat, reisst um Mitternacht.
              * Saehe sie aus wie eine sichere, waere die Anzeige eine
              * Falschaussage mit Folgen.
              */}
            {streak?.tage ? (
              <Text
                style={[
                  styles.streak,
                  !(streak.heuteGesendet && streak.heuteEmpfangen) && styles.streakOffen,
                ]}
              >
                📷 {streak.tage}
              </Text>
            ) : null}
            <Text style={[styles.rowTime, unread && styles.rowTimeUnread]}>{item.time}</Text>
          </View>
          <View style={styles.rowBottom}>
            {vorschauZeigen && !item.gesperrt && icon && <Ionicons name={icon} size={14} color={colors.text3} />}
            <Text style={[styles.rowPreview, unread && styles.rowPreviewUnread]} numberOfLines={1}>
              {ChatRegeln.vorschau(item, vorschauZeigen)}
            </Text>
            {geplantOffen.has(item.id) && <Ionicons name="alert-circle-outline" size={15} color={colors.danger} accessibilityLabel="Geplante Nachricht nicht gesendet" testID="chat-geplant-offen" />}
            {item.favorit && <Ionicons name="pin" size={15} color={colors.text3} accessibilityLabel="Favorit" testID="chat-favorit" />}
            {item.gesperrt && <Ionicons name="lock-closed-outline" size={15} color={colors.text3} accessibilityLabel="Gesperrt" testID="chat-gesperrt" />}
            {item.muted && <Ionicons name="volume-mute-outline" size={15} color={colors.text3} />}
            {unread && erwaehnt.has(item.id) && (
              <View style={styles.badge} accessibilityLabel="Du wurdest erwähnt">
                <Text style={styles.badgeText}>@</Text>
              </View>
            )}
            {unread && (
              <LinearGradient
                colors={brandGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.badge}
              >
                <Text style={styles.badgeText}>{item.unreadCount}</Text>
              </LinearGradient>
            )}
          </View>
        </View>
      </Druck>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Reihenfolge wie im Prototyp: Story-Leiste, Suche, Filter, Liste. */}
      <StoryRail stories={stories} onPress={onOpenStory} />
      <InstantsBereich key={ichId} sprung={instantSprung} onSprungFertig={onInstantSprungFertig}
        direkt={instantDirekt} onDirektFertig={() => setInstantDirekt(null)}
        postfach={postfach} gefiltert={gefiltert} onBlattOffen={setInstantBlatt}
        onFilter={() => { setInstantSuche(''); setInstantFilter(v => !v); }}
      />

      <View style={styles.header}>
        <SearchBar
          value={gefiltert ? instantSuche : query}
          onChangeText={gefiltert ? setInstantSuche : setQuery}
          placeholder={gefiltert ? 'Absender suchen …' : 'Suche hier nach deinen Chats ...'}
          onAdd={onNewChat}
        />
      </View>

      {!gefiltert && <View style={styles.pills}>
        {FILTERS.map(({ key, label }) => {
          const on = filter === key;
          return (
            <Druck key={key} testID={`chatfilter-${key}`} accessibilityState={{ selected: on }} onPress={() => setFilter(key)}>
              {on ? (
                <LinearGradient
                  colors={brandGradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.pill}
                >
                  <Text style={[styles.pillText, styles.pillTextActive]}>{label}</Text>
                </LinearGradient>
              ) : (
                <View style={[styles.pill, styles.pillIdle]}>
                  <Text style={styles.pillText}>{label}</Text>
                </View>
              )}
            </Druck>
          );
        })}
      </View>}

      <FlatList
        data={zeilen}
        renderItem={({ item }) => {
          if (!item.instant && item.chat) return renderChat({ item: item.chat });
          const instant = item.instant;
          if (!instant) return null;
          return (
            <Druck testID={`instant-zeile-${instant.absender}`} accessibilityRole="button"
              accessibilityLabel={`Instant von ${item.name} ansehen`}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              onPress={() => setInstantDirekt(instant.id)}>
              <Avatar id={instant.absender} name={item.name} size={sizes.avatarLg} />
              <View style={styles.rowBody}>
                <Text style={styles.rowName} numberOfLines={1}>{item.name}</Text>
                <Text style={styles.rowPreview}>Ungeöffnetes Instant</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.text3} />
            </Druck>
          );
        }}
        keyExtractor={(item) => item.schluessel}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          gefiltert && !postfach.liste
            ? <EmptyState icon="flash-outline"
                title={postfach.fehler ? 'Instants konnten nicht geladen werden' : 'Instants werden geladen …'}
                text={postfach.fehler ? 'Ziehe nach unten, um es erneut zu versuchen.' : ''} />
            : !gefiltert && !geladen
            ? <BestandLaden kennung="chatliste" laden="Chats werden geladen" titel="Chats nicht geladen"
                text="Deine Chats konnten nicht geladen werden." />
            : !gefiltert && !query.trim()
            ? <EmptyState icon="chatbubbles-outline" {...LEER[filter]} />
            : <EmptyState icon="search-outline" title="Keine Treffer"
                text={`Für „${gefiltert ? instantSuche : query}“ wurde nichts gefunden.`} />
        }
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
      />
    </View>
  );
};

const abgelaufen = (insight: InsightStatus, jetzt: number) =>
  Boolean(insight.ablauf && Date.parse(insight.ablauf) <= jetzt);

function InsightMarke({ kontakt, chatId, insight, anzahl, erneut, jetzt, onPress }: {
  kontakt: string;
  chatId: string;
  insight: InsightStatus;
  anzahl: number;
  erneut: number;
  jetzt: number;
  onPress?: () => void;
}) {
  const video = insight.medienart === 'video';
  const farbe = video ? '#7142B8' : '#C82643';
  const ablauf = abgelaufen(insight, jetzt);
  const status = anzahl > 1 ? `${anzahl} neu` : anzahl === 1 ? 'Neu'
    : insight.gesehen ? 'Geöffnet' : ablauf ? 'Abgelaufen' : 'Gesendet';
  const wiederholung = !anzahl && erneut > 0;
  const beschriftung = `${kontakt} · ${video ? 'Video' : 'Foto'}-Insight · ${status}`;
  const hinweis = wiederholung
    ? (erneut === 1 ? 'Ein Insight erneut ansehen' : `${erneut} Insights erneut ansehen`)
    : 'Insight ansehen';
  const inhalt = (
    <>
      <View style={[styles.insightQuadrat, {
        borderColor: farbe,
        backgroundColor: anzahl ? farbe : 'transparent',
      }]}>
        <Ionicons name={video ? 'videocam-outline' : 'camera-outline'}
          size={15} color={anzahl ? colors.white : farbe} />
      </View>
      <View style={styles.insightStatuszeile}>
        {wiederholung && <Ionicons name="repeat" color={colors.text2} size={11} />}
        <Text style={styles.insightText} numberOfLines={1}>{status}</Text>
      </View>
    </>
  );

  return onPress ? (
    <Druck testID={`insight-${chatId}`} accessibilityRole="button" accessibilityLabel={beschriftung}
      accessibilityHint={hinweis} style={styles.insightMarke} onPress={onPress}>
      {inhalt}
    </Druck>
  ) : (
    <View testID={`insight-${chatId}`} accessible accessibilityLabel={beschriftung} style={styles.insightMarke}>
      {inhalt}
    </View>
  );
}

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: 14, paddingBottom: 10 },

  pills: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: 8 },
  /* Nicht gewählte Filter sind nur eine Linie, keine graue Fläche. Drei graue
     Kacheln nebeneinander erzeugen Unruhe direkt unter dem Suchfeld. */
  pill: {
    height: 33,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillIdle: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pillText: { color: colors.text2, fontSize: 13.5, fontWeight: '600', letterSpacing: -0.1 },
  pillTextActive: { color: colors.white },

  zeile: { flexDirection: 'row', alignItems: 'center' },
  chatDruck: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: spacing.lg, paddingVertical: 11 },
  rowPressed: { backgroundColor: colors.surface2 },
  rowBody: { flex: 1, minWidth: 0 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowName: { flex: 1, color: colors.text, ...typography.name },
  streak: { ...typography.small, color: colors.brand, marginRight: 6 },
  insightMarke: { alignItems: 'center', justifyContent: 'center', width: 70, minHeight: 44, paddingLeft: 4 },
  insightQuadrat: { width: 23, height: 23, borderRadius: 4, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  insightStatuszeile: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  insightText: { ...typography.tiny, flexShrink: 1, color: colors.text2, textAlign: 'center' },
  streakOffen: { color: colors.text3 },
  rowTime: { color: colors.text3, ...typography.small },
  rowTimeUnread: { color: colors.brand, fontWeight: '600' },
  rowBottom: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 },
  rowPreview: { flex: 1, color: colors.text2, ...typography.preview },
  rowPreviewUnread: { color: colors.text, fontWeight: '500' },

  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.white, fontSize: 11.5, fontWeight: '700' },
}));
