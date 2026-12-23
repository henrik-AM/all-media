import { useEinstellungen } from '../../contexts/EinstellungenContext';
import { ChatHintergrundSheet } from '../../components/ChatHintergrundSheet';
import { NachrichtenfristSheet } from '../../components/NachrichtenfristSheet';
import { TITEL as FRIST_TITEL, anzeigen as fristAnzeigen } from '../../../gemeinsam/nachrichtenfrist';
import { normalisieren as chatHintergrund } from '../../../gemeinsam/chat-hintergrund';
import * as TeilenLinks from '../../../gemeinsam/teilen-links';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { Schalter } from '../../components/Schalter';
import { Druck } from '../../components/Druck';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from '../../components/Avatar';
import { NameMitPronomen, ProfilLinks } from '../../components/ProfilAngaben';
import { StoryAvatar } from '../../components/StoryAvatar';
import type { Merkzettel } from '../../lib/rueckweg';
import { useScrollstelle } from '../../lib/scrollstelle';
import { EinstellungSheet, ListenZeile } from '../../components/EinstellungSheet';
import { FormularSheet } from '../../components/FormularSheet';
import { SheetRahmen } from '../../components/SheetRahmen';
import { ActionSheet } from '../../components/ActionSheet';
import { fotoHochladen } from '../../lib/profilbild';
import { useProfil } from '../../contexts/ProfilContext';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import { ladeNachrichten } from '../../lib/daten';
import * as Aktion from '../../lib/aktionen';
import { useAktionen } from '../../lib/useAktionen';
import * as Krypto from '../../lib/krypto';
import { Chat, Message } from '../../types';
import { MeldenSheet } from '../../components/MeldenSheet';

const StoryRegeln = require('../../../gemeinsam/story') as typeof import('../../../gemeinsam/story');
const Kontaktbild = require('../../../gemeinsam/kontaktbild') as typeof import('../../../gemeinsam/kontaktbild');

import { BlockierenSheet } from '../../components/BlockierenSheet';
import type { BlockBereich } from '../../../gemeinsam/blockieren';
const BlockRegel = require('../../../gemeinsam/blockieren') as typeof import('../../../gemeinsam/blockieren');

interface Props {
  userId: string;
  onBack: () => void;
  onMessage: (userId: string) => void;
  onCall: (userId: string, art: 'audio' | 'video') => void;
  /** Der gemeinsame Chat, falls es einen gibt. */
  chat?: Chat;
  /** Seine Nachrichten - fuer Medien, Markiertes und die Suche. */
  nachrichten?: Message[];
  /** Gemeinsame Gruppen. */
  gruppen?: Chat[];
  onOpenChat?: (chat: Chat) => void;
  onOpenPublicProfile?: (userId: string) => void;
  onNotice: (message: string) => void;
  /*
   * Nur fuer Pruefbilder: der Bildschirm beginnt um so viele Punkte weiter
   * unten. Der Grund ist unangenehm banal — die Zeile "Verschluesselung" lag
   * am 07.09.2026 unter dem Bildrand, das Bild sah gruen aus und zeigte sie
   * schlicht nicht. Ein Bild, das die geaenderte Stelle nicht enthaelt,
   * belegt nichts. Gilt nur auf iOS; Android kennt contentOffset nicht.
   */
  startVersatz?: number;
  /** Kasten M23-1: Scrollstelle, an die Zurück aus einer Unterseite führt. */
  merk?: Merkzettel;
  /*
   * Kasten 28/12 (Henrik 28.09.2026): derselbe Bildschirm als Chat-Info eines
   * Einzelchats unter Communitys. Dort bleibt die Nummer privat (Henrik
   * 25.09.2026): keine Nummer, kein eigenes Kontaktbild, kein Umbenennen,
   * keine Messenger-Gruppen. Dafür Community- und Video-Profil und die
   * Messenger-Anfrage — jederzeit, nicht nur, wenn der Chat sie vorschlägt.
   * Ob sie gilt, entscheidet messenger_anfragen() (Schema 57).
   */
  bereich?: 'messenger' | 'community';
  onOpenCommunityProfil?: (userId: string) => void;
  onMessengerAnfragen?: () => void;
  onMessengerAntworten?: (annehmen: boolean) => void;
  onZumMessenger?: () => void;
  /** Kasten 6.4 (E16-6): nach dem Blockieren-Blatt — die Bereiche danach. */
  onBlockiert?: (userId: string, bereiche: BlockBereich[]) => void;
}

type Offen =
  | { art: 'liste'; titel: string; zeilen: ListenZeile[]; leer: string }
  | { art: 'wahl'; label: string; wahl: string[]; standard: string }
  | { art: 'info'; titel: string; text: string }
  | { art: 'melden' }
  | { art: 'blockieren' }
  | { art: 'suche' }
  | { art: 'bearbeiten' }
  | null;


/**
 * Kontaktinfo nach dem Prototyp-Frame "MC + Kontakteinstellungen":
 * Bearbeiten oben rechts, Name mit Nummer und Biografie, die beiden anderen
 * Profile der Person, drei Knöpfe und darunter die Gruppen aus dem Frame.
 *
 * Bewusst getrennt vom Profil im Bereich Videos: aus einem Chat heraus will
 * man Nummer, Medien und Stummschalten sehen, keine Beitragsstatistik.
 */
export const ContactProfileScreen = ({
  userId,
  onBack,
  onMessage,
  onCall,
  chat,
  nachrichten = [],
  gruppen = [],
  onOpenChat,
  onOpenPublicProfile,
  onNotice,
  startVersatz,
  merk,
  bereich = 'messenger',
  onOpenCommunityProfil,
  onMessengerAnfragen,
  onMessengerAntworten,
  onZumMessenger,
  onBlockiert,
}: Props) => {
  const { einstellungen } = useEinstellungen();
  const [fristOffen, setFristOffen] = useState(false);
  const [hintergrundOffen, setHintergrundOffen] = useState(false);
  useFarbthema();
  const scrollstelle = useScrollstelle(merk);
  const imMessenger = bereich === 'messenger';
  const {
    profile: alleProfile,
    users: alleNutzer,
    contacts: alleKontakte,
    ichId,
    neuLaden,
    kontaktBilder,
    personenNachladen,
  } = useDaten();
  const aktionen = useAktionen(onNotice);
  const kontakt = alleKontakte.find((k) => k.id === userId);
  const { supabase } = useSupabase();
  const insets = useSafeAreaInsets();
  const {
    markierte,
    favoriten,
    favoritUmschalten,
    chatStummUmschalten,
    chatStummAnzeige,
    chatLeeren,
    geleerteChats,
    istBlockiert,
    blockiertBereiche,
  } = useProfil();
  // Kasten 6.4 (E16-6): Bereich dieser Seite — Messenger oder Communitys (Chat-Info).
  const blockBereich: BlockBereich = imMessenger ? 'messenger' : 'communitys';

  /*
   * Den Verlauf selbst holen.
   *
   * Vorher kam ueber `nachrichten` nur, was in dieser Sitzung dazugekommen
   * war (extraNachrichten in App.tsx). In der Kontaktinfo standen deshalb
   * immer "0 Medien", "0 Nachrichten" und "0 Markiert" - auf der Website
   * standen dort die echten Zahlen. Denselben Weg geht ChatDetailScreen.
   */
  const [geladen, setGeladen] = useState<Message[]>([]);

  const [offen, setOffen] = useState<Offen>(null);
  /* Kasten 28/7.8: „Foto bearbeiten" — eigenes Kontaktbild, nur für mich. */
  const [fotoWahl, setFotoWahl] = useState(false);
  const [fotoLaedt, setFotoLaedt] = useState(false);
  const eigenesFoto = Boolean(kontaktBilder[userId]);
  const fotoAendern = async (quelle: 'galerie' | 'kamera' | 'entfernen') => {
    if (!supabase || !ichId) return onNotice('Dafür musst du angemeldet sein');
    setFotoLaedt(true);
    try {
      if (quelle === 'entfernen') {
        await Aktion.kontaktBildSetzen(supabase, ichId, userId, null);
        onNotice(Kontaktbild.ENTFERNT);
      } else {
        // Hochladen nur über die vorhandene Medienstelle (Ordner avatars).
        const foto = await fotoHochladen(supabase, quelle, 'avatars', `${ichId}-kontakt.jpg`, onNotice);
        if (!foto) return;
        await Aktion.kontaktBildSetzen(supabase, ichId, userId, foto.url);
        onNotice(Kontaktbild.GESPEICHERT);
      }
      await neuLaden();
    } catch (e: any) {
      onNotice(e?.message ?? Kontaktbild.NICHT_GESPEICHERT);
    } finally {
      setFotoLaedt(false);
    }
  };
  /*
   * Die Sperre kommt aus der Datenbank (chat_members.is_locked) und geht auch
   * dorthin zurueck. Vorher war sie ein Schalter, der beim naechsten Start
   * wieder oben stand — auf der Website war von ihr nie etwas zu sehen.
   */
  const [gesperrt, setGesperrt] = useState(false);
  useEffect(() => {
    if (!supabase || !ichId || !chat) return;
    let gilt = true;
    supabase
      .from('chat_members')
      .select('is_locked')
      .eq('chat_id', chat.id)
      .eq('user_id', ichId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (gilt) setGesperrt(Boolean(data?.is_locked));
      });
    return () => {
      gilt = false;
    };
  }, [supabase, ichId, chat?.id]);
  const [wahlen, setWahlen] = useState<Record<string, string>>({});
  /*
   * Hier stand `angezeigterName` — der umbenannte Kontakt als Zustand im
   * Bildschirm. Er ist am 07.09.2026 entfallen: der Name steht jetzt in der
   * Datenbank und kommt über `users` zurück, damit er in jedem Bildschirm
   * derselbe ist (Schema 33).
   */
  const [suche, setSuche] = useState('');

  useEffect(() => {
    if (!supabase || !ichId || !chat) return;
    let abgebrochen = false;
    ladeNachrichten(supabase, chat.id, ichId)
      .then((m) => { if (!abgebrochen) setGeladen(m); })
      .catch((e) => console.error('Verlauf laden fehlgeschlagen:', e?.message ?? e));
    return () => { abgebrochen = true; };
  }, [supabase, ichId, chat]);

  /*
   * Der Verschlüsselungszustand dieses Chats — nachgesehen, nicht behauptet.
   *
   * Bis zum 07.09.2026 stand in der Zeile unten fest „Ende-zu-Ende", ganz
   * gleich ob etwas verschlüsselt war. Genau das war Punkt 11 des
   * Handbuch-Abgleichs: eine Zusage an den Nutzer, die niemand einlöst.
   *
   * Jetzt hängt sie an zwei Tatsachen: hat das Gegenüber ein Gerät
   * angemeldet, und ist es ein Chat zu zweit. Nur dann kann überhaupt
   * verschlüsselt werden.
   */
  /*
   * Seit dem 16.10.2026 (AR-04) steht hier die Sicherheitsnummer über ALLE
   * Geräte beider Konten und deren Zahl — nicht mehr der Fingerabdruck des
   * jüngsten. Ein untergeschobenes Gerät ändert jetzt die Nummer und die
   * Zahl. Gleiche Abfrage und Rechnung auf der Website
   * (/api/krypto/kontakt, KryptoWeb.sicherheitsnummer).
   */
  const [kryptoZustand, setKryptoZustand] = useState<{
    an: boolean;
    fingerabdruck: string | null;
    vergleich: string | null;
    geraete: number;
  }>({ an: false, fingerabdruck: null, vergleich: null, geraete: 0 });

  useEffect(() => {
    setKryptoZustand({ an: false, fingerabdruck: null, vergleich: null, geraete: 0 });
    if (!supabase || !ichId || !chat || chat.isGroup) return;
    let gilt = true;
    (async () => {
      try {
        const meiner = await Krypto.meinSchluessel(supabase, ichId);
        if (!meiner) return;
        const [data, eigene] = await Promise.all([
          Krypto.kontoSchluessel(supabase, userId), Krypto.kontoSchluessel(supabase, ichId),
        ]);
        const verschluesselbar = await Krypto.chatVerschluesselbar(supabase, chat.id, ichId);
        const nr = Krypto.paarSicherheitsnummer(ichId, eigene.map((z) => z.oeffentlich), userId, data.map((z) => z.oeffentlich));
        if (!gilt) return;
        setKryptoZustand({
          an: Boolean(verschluesselbar && nr),
          fingerabdruck: nr?.nummer ?? null,
          vergleich: nr ? Krypto.vergleichstext(nr, meiner.oeffentlich, eigene.map(z => z.oeffentlich), data.map(z => z.oeffentlich)) : null,
          geraete: nr?.geraete ?? 0,
        });
      } catch (e) {
        // Kein Zustand heisst: kein Schloss. Nichts behaupten ist richtig.
        console.warn('Verschlüsselungszustand unbekannt:', (e as any)?.message ?? e);
      }
    })();
    return () => {
      gilt = false;
    };
  }, [supabase, ichId, chat?.id, userId]);

  const person = alleNutzer[userId];

  /*
   * Codex-Prüfung 10.11.2026: „Neuer Chat“ findet Personen auch in der
   * Datenbank, also außerhalb der 500 geladenen Profile. Deren Chat-Info
   * stand dann als „Diese Person gibt es nicht.“ da — ohne Messenger-Anfrage,
   * Blockieren oder Melden. Fehlt die Person, wird sie einmal per ID
   * nachgeladen (wie FollowersScreen); erst danach gilt sie als nicht da.
   */
  const [personStand, setPersonStand] = useState<'laedt' | 'fertig' | 'fehler'>(person ? 'fertig' : 'laedt');
  useEffect(() => {
    if (!userId || alleNutzer[userId]) return setPersonStand('fertig');
    let gilt = true;
    setPersonStand('laedt');
    personenNachladen([userId]).then((stand) => gilt && setPersonStand(stand));
    return () => {
      gilt = false;
    };
    // Absichtlich nur an der ID: personenNachladen versucht jede ID ohnehin nur einmal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, personenNachladen]);

  if (!person) {
    return (
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
          <Druck onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Zurück">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Druck>
        </View>
        {personStand === 'laedt' ? (
          <ActivityIndicator style={{ marginTop: 20 }} color={colors.text3} accessibilityLabel="Profil wird geladen" />
        ) : (
          <Text style={styles.leer}>
            {personStand === 'fehler' ? 'Das Profil ließ sich gerade nicht laden.' : 'Diese Person gibt es nicht.'}
          </Text>
        )}
      </View>
    );
  }

  const name = person.name;
  // E16-6 (Gegenprüfung R1-11): im Messenger die Messenger-Info (about, nach
  // „Info sichtbar für“ im Messenger), unter Communitys der Profiltext (bio).
  const bio = imMessenger ? alleNutzer[userId]?.about : alleProfile[userId]?.bio;
  // Kasten 1.3h: Pronomen und Links auch im Kontaktprofil.
  const pronomen = alleProfile[userId]?.pronomen;
  const links = alleProfile[userId]?.links ?? [];
  const geleert = !!chat && geleerteChats.includes(chat.id);
  // Der geladene Verlauf plus das, was in dieser Sitzung dazukam.
  const zusammen = [...geladen, ...nachrichten.filter((m) => !geladen.some((g) => g.id === m.id))];
  const verlauf = geleert ? [] : zusammen;
  const medien = verlauf.filter((m) => m.media || m.geteilt || m.standort || m.kontakt);
  const mitStern = verlauf.filter((m) => markierte.includes(m.id));
  /*
   * Stumm kommt aus der Datenbank (chat_members.is_muted) und wird auch
   * dorthin zurueckgeschrieben. chatStummAnzeige haelt den Wunsch im Geraet, damit
   * die Zeile sofort umspringt - ohne den Umweg ueber ein Neuladen.
   */
  // Paket 7: Wunsch gilt nur, bis die (per Klingel neu geladene) Liste ihn kennt.
  const stumm = !!chat && chatStummAnzeige(chat.id, Boolean(chat.muted));
  const favorit = favoriten.includes(userId);

  const wert = (label: string, standard: string) => wahlen[label] ?? standard;
  const setzeWahl = (label: string, w: string) => setWahlen((prev) => ({ ...prev, [label]: w }));

  // Kasten 16: die Story-Markierung hat keinen Text — ohne den ersten Zweig
  // stuende sie unter „Mit Stern markiert“ als „Foto“.
  const beschreibung = (m: Message) =>
    m.hinweis === 'story_markierung'
      ? StoryRegeln.markierungVorschau(m.senderId === 'me')
      : m.geteilt ? (m.geteilt.weg ? 'Beitrag nicht mehr verfügbar' : `${m.geteilt.autor}: ${m.geteilt.titel || m.geteilt.beschreibung || ''}`) : m.standort ? m.standort.name : m.kontakt ? m.kontakt.name : m.text || 'Foto';

  const zeile = (label: string, neben: string, onPress: () => void, art?: 'gruen' | 'gefahr') => (
    <Druck key={label} style={({ pressed }) => [styles.zeile, pressed && styles.gedrueckt]} onPress={onPress}>
      <Text style={[styles.zeileText, art === 'gruen' && styles.gruen, art === 'gefahr' && styles.gefahrText]}>{label}</Text>
      {!!neben && <Text style={styles.zeileWert}>{neben}</Text>}
      {!art && <Ionicons name="chevron-forward" size={17} color={colors.text3} />}
    </Druck>
  );

  const treffer = suche.trim()
    ? verlauf.filter((m) => (m.text ?? '').toLowerCase().includes(suche.trim().toLowerCase()))
    : [];

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Druck onPress={onBack} hitSlop={8} accessibilityRole="button" accessibilityLabel="Zurück">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
        <Text style={styles.headerTitel}>{imMessenger ? 'Kontaktinfo' : 'Chat-Info'}</Text>
        {imMessenger ? (
          <Druck onPress={() => setOffen({ art: 'bearbeiten' })} hitSlop={8}>
            <Text style={styles.bearbeiten}>Bearbeiten</Text>
          </Druck>
        ) : (
          // Platzhalter, damit der Titel in der Mitte bleibt.
          <View style={{ width: 22 }} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ paddingBottom: spacing.xl + insets.bottom }}
        contentOffset={startVersatz ? { x: 0, y: startVersatz } : undefined}
        testID="info-liste"
        {...scrollstelle}
      >
        <View style={styles.kopf}>
          {/* Kasten 11.1: Ring im Kontaktprofil (Messenger-Storys). */}
          <StoryAvatar id={person.id} name={name} size={112} bereich={imMessenger ? 'messenger' : 'videos'} />
          <NameMitPronomen name={name} pronomen={pronomen} style={styles.name} zentriert />
          {imMessenger && !!person.phone && <Text style={styles.nummer}>{person.phone}</Text>}
          {!imMessenger && <Text style={styles.nummer}>{person.handle}</Text>}
          {/* Kasten 28/7.8: wie Apple Kontakte — eigenes Foto, nur ich sehe es. */}
          {imMessenger && <Druck
            onPress={() => setFotoWahl(true)}
            disabled={fotoLaedt}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={Kontaktbild.FOTO_BEARBEITEN}
            testID="kontaktbild-bearbeiten"
          >
            <Text style={styles.fotoBearbeiten}>{fotoLaedt ? 'Wird gespeichert …' : Kontaktbild.FOTO_BEARBEITEN}</Text>
          </Druck>}
        </View>

        {!!bio && <Text style={styles.bio}>{bio}</Text>}
        {links.length > 0 && (
          <View style={styles.links}>
            <ProfilLinks links={links} onNotice={onNotice} />
          </View>
        )}

        <View style={styles.profile}>
          <Druck style={styles.profilKnopf} onPress={() => onOpenPublicProfile?.(userId)}>
            <Text style={styles.profilText} numberOfLines={1}>
              {person.handle} · Videos
            </Text>
          </Druck>
          <Druck
            style={styles.profilKnopf}
            onPress={() => (onOpenCommunityProfil ?? onOpenPublicProfile)?.(userId)}
          >
            <Text style={styles.profilText} numberOfLines={1}>
              {person.handle} · Communitys
            </Text>
          </Druck>
        </View>

        {!imMessenger && (
          /*
           * Kasten 28/12.4: die Messenger-Anfrage aus den Chat-Einstellungen.
           * Die Zustände wie in der Leiste im Chat (ChatDetailScreen).
           */
          <View style={styles.liste}>
            {chat?.messengerAnfrage === 'angenommen'
              ? zeile('Zum Messenger-Chat', '', () => onZumMessenger?.(), 'gruen')
              : chat?.messengerAnfrage === 'gesendet'
                ? zeile('Messenger-Anfrage läuft', '', () => onNotice(`Deine Anfrage an ${name} läuft noch`))
                : chat?.messengerAnfrage === 'eingegangen'
                  ? [
                      zeile('Messenger-Anfrage annehmen', '', () => onMessengerAntworten?.(true), 'gruen'),
                      zeile('Messenger-Anfrage ablehnen', '', () => onMessengerAntworten?.(false), 'gefahr'),
                    ]
                  : zeile('In den Messenger wechseln anfragen', '', () => {
                      if (!chat) return onNotice('Noch kein Chat mit dieser Person');
                      onMessengerAnfragen?.();
                    }, 'gruen')}
          </View>
        )}

        <View style={styles.aktionen}>
          {/*
            * Henrik, 07.09.2026: "Kontaktinfo: Button zum direkten Chat-Sprung
            * fehlt." Der Weg dorthin gab es schon — `onMessage` wird von
            * App.tsx hereingereicht und öffnet den Chat mit dieser Person —,
            * nur hatte ihn nie jemand an einen Knopf gehängt. Wer aus dem Chat
            * in die Info ging, kam nur über den Zurück-Pfeil zurück; wer über
            * die Kontaktliste kam, gar nicht.
            *
            * Er steht als erster: anrufen ist die seltenere Handlung.
            */}
          <Druck style={styles.aktion} onPress={() => onMessage(userId)}>
            <Ionicons name="chatbubble-outline" size={21} color={colors.brand} />
            <Text style={styles.aktionText}>Nachricht</Text>
          </Druck>
          <Druck style={styles.aktion} onPress={() => onCall(userId, 'audio')}>
            <Ionicons name="call-outline" size={21} color={colors.brand} />
            <Text style={styles.aktionText}>Audioanruf</Text>
          </Druck>
          <Druck style={styles.aktion} onPress={() => onCall(userId, 'video')}>
            <Ionicons name="videocam-outline" size={21} color={colors.brand} />
            <Text style={styles.aktionText}>Videoanruf</Text>
          </Druck>
          <Druck style={styles.aktion} onPress={() => setOffen({ art: 'suche' })}>
            <Ionicons name="search-outline" size={21} color={colors.brand} />
            <Text style={styles.aktionText}>Suchen</Text>
          </Druck>
        </View>

        <View style={styles.liste}>
          {zeile('Medien, Links, Doks', String(medien.length), () =>
            setOffen({
              art: 'liste',
              titel: 'Medien, Links, Doks',
              zeilen: medien.map((m) => ({ text: beschreibung(m), neben: m.time })),
              leer: 'In diesem Chat liegen noch keine Medien.',
            })
          )}
          {zeile('Speicher verwalten', `${verlauf.length} Nachrichten`, () =>
            setOffen({
              art: 'liste',
              titel: 'Speicher in diesem Chat',
              zeilen: [
                { text: 'Nachrichten', neben: String(verlauf.length) },
                { text: 'Medien', neben: String(medien.length) },
                { text: 'Markiert', neben: String(mitStern.length) },
              ],
              leer: '',
            })
          )}
          {zeile('Mit Stern markiert', String(mitStern.length), () =>
            setOffen({
              art: 'liste',
              titel: 'Mit Stern markiert',
              zeilen: mitStern.map((m) => ({ text: beschreibung(m), neben: m.time })),
              leer: 'Noch nichts markiert. Halte eine Nachricht im Chat gedrückt, um sie zu markieren.',
            })
          )}
        </View>

        <View style={styles.liste}>
          {zeile('Benachrichtigungen', stumm ? 'Aus' : 'An', () => {
            if (!chat) return onNotice('Noch kein Chat mit dieser Person');
            const jetzt = !stumm;
            // Das Schreiben nach chat_members.is_muted macht der Kontext —
            // hier stand es frueher ein zweites Mal, mit eigener Spaltenliste.
            chatStummUmschalten(chat.id, Boolean(chat.muted));
            onNotice(jetzt ? 'Benachrichtigungen aus' : 'Benachrichtigungen an');
          })}
          {bereich === 'messenger' && zeile('Chatdesign', chatHintergrund(einstellungen?.chatHintergrund).motiv, () =>
            setHintergrundOffen(true)
          )}
          {zeile('In Fotos speichern', wert('In Fotos speichern', 'Aus'), () =>
            setOffen({ art: 'wahl', label: 'In Fotos speichern', wahl: ['An', 'Aus'], standard: 'Aus' })
          )}
        </View>

        <View style={styles.liste}>
          {chat && zeile(FRIST_TITEL, fristAnzeigen(einstellungen, chat.id, false, imMessenger), () => setFristOffen(true))}
          <View style={styles.zeile}>
            <Text style={styles.zeileText}>Chat sperren</Text>
            <Schalter
              value={gesperrt}
              accessibilityLabel="Chat sperren"
              onValueChange={() => {
                if (!chat) return onNotice('Noch kein Chat mit dieser Person');
                const jetzt = !gesperrt;
                setGesperrt(jetzt);
                onNotice(jetzt ? 'Chat gesperrt' : 'Chatsperre aufgehoben');
                if (supabase && ichId) {
                  Aktion.chatEinstellung(supabase, ichId, chat.id, 'sperren', jetzt).catch(
                    (e: any) => {
                      console.error('Die Chatsperre fehlgeschlagen:', e?.message ?? e);
                      setGesperrt(!jetzt);
                      onNotice('Die Chatsperre hat nicht geklappt');
                    }
                  );
                }
              }}
            />
          </View>
          {zeile('Erweiterter Chat-Datenschutz', wert('Erweiterter Chat-Datenschutz', 'Aus'), () =>
            setOffen({ art: 'wahl', label: 'Erweiterter Chat-Datenschutz', wahl: ['Aus', 'An'], standard: 'Aus' })
          )}
          {zeile(
            'Verschlüsselung',
            kryptoZustand.an ? 'Ende-zu-Ende' : 'Nicht aktiv',
            () =>
              setOffen({
                art: 'info',
                titel: 'Verschlüsselung',
                /*
                 * Der Text sagt, was gilt — und was nicht gilt. Der zweite
                 * Teil ist der wichtigere: Anrufe und Anhänge sind nicht
                 * verschlüsselt, und wer das hier nicht liest, nimmt es an.
                 */
                text: kryptoZustand.an
                  ? 'Neue Textnachrichten in diesem Chat werden auf deinem Gerät ' +
                    'verschlüsselt und erst auf dem des Gegenübers wieder geöffnet. ' +
                    'All Media kann sie nicht lesen.\n\n' +
                    'Nicht verschlüsselt sind: Anrufe, Bilder und Dateien, und ' +
                    'Nachrichten von vor dem 07.09.2026. Wer mit wem schreibt, ist ' +
                    'ebenfalls sichtbar — verschlüsselt ist der Inhalt, nicht die ' +
                    'Verbindung.\n\n' +
                    (kryptoZustand.vergleich || '')
                  : 'Für diesen Chat ist keine Verschlüsselung aktiv. Das Gegenüber ' +
                    'hat All Media noch auf keinem Gerät geöffnet, seit es sie gibt — ' +
                    'ohne dessen Schlüssel gibt es niemanden, für den verschlossen ' +
                    'werden könnte.\n\nSobald es so weit ist, gilt sie für neue ' +
                    'Nachrichten von selbst.',
              })
          )}
        </View>

        <View style={styles.liste}>
          {imMessenger && zeile('Kontaktdetails', person.handle, () =>
            setOffen({
              art: 'liste',
              titel: 'Kontaktdetails',
              zeilen: [
                { text: 'Benutzername', neben: person.handle },
                { text: 'Telefonnummer', neben: person.phone ?? 'nicht hinterlegt' },
              ],
              leer: '',
            })
          )}
        </View>

        {/* Gemeinsame Gruppen sind Messenger-Gruppen — unter Communitys nicht. */}
        {imMessenger && (
        <Text style={styles.gruppenKopf}>
          {gruppen.length} gemeinsame {gruppen.length === 1 ? 'Gruppe' : 'Gruppen'}
        </Text>
        )}
        {!imMessenger ? null : gruppen.length === 0 ? (
          <Text style={styles.hinweis}>Ihr seid in keiner gemeinsamen Gruppe.</Text>
        ) : (
          <View style={styles.liste}>
            {gruppen.map((g) => (
              <Druck key={g.id} style={styles.zeile} onPress={() => onOpenChat?.(g)}>
                <Avatar id={g.id} name={g.name} size={40} />
                <Text style={styles.zeileText}>{g.name}</Text>
                <Ionicons name="chevron-forward" size={17} color={colors.text3} />
              </Druck>
            ))}
          </View>
        )}

        <View style={styles.liste}>
          {imMessenger && zeile('Kontakt teilen', '', () => onNotice(TeilenLinks.profilLink(person.handle) || TeilenLinks.TEXTE.profilFehlt), 'gruen')}
          {imMessenger && zeile(
            favorit ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen',
            '',
            () => {
              const jetzt = favoritUmschalten(userId);
              onNotice(jetzt ? `${name} ist jetzt ein Favorit` : 'Aus den Favoriten entfernt');
            },
            'gruen'
          )}
          {zeile(
            'Chat exportieren',
            '',
            () => onNotice(`${verlauf.length} Nachrichten gesichert`),
            'gruen'
          )}
          {zeile(
            'Chat leeren',
            '',
            () => {
              if (!chat) return onNotice('Noch kein Chat mit dieser Person');
              chatLeeren(chat.id);
              onNotice('Chat geleert');
            },
            'gefahr'
          )}
        </View>

        <View style={styles.liste}>
          {/*
            Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): öffnet das Blatt
            „<Name> blockieren" mit diesem Bereich vorausgewählt; ist die
            Person auch unter Videos/Communitys verbunden, bietet es diese
            Bereiche zusätzlich an.
          */}
          {zeile(
            istBlockiert(userId) ? `„${name}" blockiert – ändern` : `„${name}" blockieren`,
            istBlockiert(userId) ? BlockRegel.namen(blockiertBereiche(userId)) : '',
            () => setOffen({ art: 'blockieren' }),
            'gefahr'
          )}
          {zeile(`„${name}" melden`, '', () => setOffen({ art: 'melden' }), 'gefahr')}
        </View>
      </ScrollView>

      {offen?.art === 'liste' && (
        <EinstellungSheet titel={offen.titel} zeilen={offen.zeilen} leer={offen.leer} onClose={() => setOffen(null)} />
      )}

      {offen?.art === 'wahl' && (
        <EinstellungSheet
          titel={offen.label}
          wahl={offen.wahl}
          aktuell={wert(offen.label, offen.standard)}
          onWahl={(w) => {
            setzeWahl(offen.label, w);
            setOffen(null);
            onNotice(`${offen.label}: ${w}`);
          }}
          onClose={() => setOffen(null)}
        />
      )}

      {offen?.art === 'info' && (
        <EinstellungSheet titel={offen.titel} info={offen.text} infoScroll={offen.titel === 'Verschlüsselung'} onClose={() => setOffen(null)} />
      )}

      {/* Kasten RS 3: das Melden-Blatt (art 'user', Schema 102) statt einer Grundliste. */}
      <MeldenSheet ziel={offen?.art === 'melden' ? { art: 'user', id: userId } : null} onClose={() => setOffen(null)} />

      {offen?.art === 'blockieren' && (
        <BlockierenSheet
          userId={userId}
          name={name}
          einstieg={blockBereich}
          onClose={() => setOffen(null)}
          onNotice={onNotice}
          onGespeichert={(danach) => onBlockiert?.(userId, danach)}
        />
      )}

      <ActionSheet
        visible={fotoWahl}
        title={Kontaktbild.FOTO_BEARBEITEN}
        items={[
          { key: 'galerie', label: Kontaktbild.AUS_MEDIATHEK, icon: 'images-outline' },
          { key: 'kamera', label: Kontaktbild.AUFNEHMEN, icon: 'camera-outline' },
          ...(eigenesFoto
            ? [{ key: 'entfernen', label: Kontaktbild.ENTFERNEN, icon: 'trash-outline' as const, gefahr: true }]
            : []),
        ]}
        onSelect={(key) => {
          setFotoWahl(false);
          void fotoAendern(key as 'galerie' | 'kamera' | 'entfernen');
        }}
        onClose={() => setFotoWahl(false)}
      />

      {offen?.art === 'bearbeiten' && (
        /*
         * Henrik, 07.09.2026: "Kontaktinfo-Änderungen (z.B. Name) speichern/
         * synchronisieren nicht."
         *
         * Hier stand `setAngezeigterName(neu)` und darunter die Meldung
         * "Kontakt gespeichert" — ein Zustand im Bildschirm und ein Satz, der
         * etwas behauptete, das nicht stattfand. Beim nächsten Öffnen stand
         * wieder der alte Name da, die Chatliste daneben hatte ihn nie
         * gesehen, und die Notiz wurde gar nicht erst gelesen.
         *
         * Jetzt geht beides nach `contacts` (Schema 33), und danach lädt der
         * Bestand neu: der neue Name steht damit auch in der Chatliste, im
         * Chatkopf und in der Nutzerliste (siehe daten.ts, alleDaten).
         */
        <FormularSheet
          visible
          title="Kontakt bearbeiten"
          felder={[
            { key: 'name', label: 'Angezeigter Name', platzhalter: name, pflicht: true },
            { key: 'notiz', label: 'Notiz (nur für dich)' },
          ]}
          vorbelegung={{ name, notiz: kontakt?.notiz ?? '' }}
          knopf="Speichern"
          onClose={() => setOffen(null)}
          onSubmit={({ name: neu, notiz }) => {
            void (async () => {
              const ok = await aktionen.kontaktBearbeiten(userId, {
                spitzname: neu,
                notiz: notiz ?? '',
              });
              // Gemeldet wird erst, wenn es wirklich geschrieben ist.
              // Schlug es fehl, hat useAktionen schon gesagt warum.
              if (!ok) return;
              await neuLaden();
              onNotice('Kontakt gespeichert');
            })();
            return null;
          }}
          onNotice={onNotice}
        />
      )}

      {offen?.art === 'suche' && (
        <SheetRahmen visible title="Im Chat suchen" onClose={() => { setSuche(''); setOffen(null); }} hoch>
          <View style={styles.sucheFeld}>
            <TextInput
              style={styles.sucheEingabe}
              value={suche}
              onChangeText={setSuche}
              placeholder="Wonach suchst du?"
              placeholderTextColor={colors.text3}
              autoFocus
            />
          </View>
          <ScrollView>
            {!suche.trim() ? (
              <Text style={styles.hinweis}>{verlauf.length} Nachrichten in diesem Chat.</Text>
            ) : treffer.length === 0 ? (
              <Text style={styles.hinweis}>Nichts gefunden.</Text>
            ) : (
              treffer.map((m) => (
                <View key={m.id} style={styles.zeile}>
                  <Text style={styles.zeileText}>{m.text}</Text>
                  <Text style={styles.zeileWert}>{m.time}</Text>
                </View>
              ))
            )}
          </ScrollView>
        </SheetRahmen>
      )}
      {fristOffen && chat && <NachrichtenfristSheet id={chat.id} community={!imMessenger} onClose={() => setFristOffen(false)} />}
      {hintergrundOffen && <ChatHintergrundSheet onClose={() => setHintergrundOffen(false)} />}
    </View>
  );
};

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface2 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingBottom: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTitel: { flex: 1, color: colors.text, ...typography.h3 },
  bearbeiten: { ...typography.body, fontWeight: '600', color: colors.brand },
  leer: { padding: spacing.lg, color: colors.text2, ...typography.body },

  kopf: { alignItems: 'center', paddingVertical: spacing.xl, backgroundColor: colors.surface, gap: 4 },
  name: { marginTop: spacing.md, color: colors.text, ...typography.h2 },
  nummer: { marginTop: 2, color: colors.text2, ...typography.body },
  fotoBearbeiten: { marginTop: spacing.xs, ...typography.small, color: colors.brand, fontWeight: '600' },
  bio: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, color: colors.text, ...typography.message, lineHeight: 20 },
  links: { backgroundColor: colors.surface, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },

  profile: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md, backgroundColor: colors.surface },
  profilKnopf: { flex: 1, paddingVertical: 9, paddingHorizontal: spacing.sm, borderRadius: radius.md, backgroundColor: colors.surface2, alignItems: 'center' },
  profilText: { ...typography.small, fontWeight: '600', color: colors.text },

  aktionen: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingVertical: spacing.md,
    marginBottom: spacing.sm,
  },
  aktion: { flex: 1, alignItems: 'center', gap: 5 },
  aktionText: { color: colors.brand, ...typography.small },

  liste: { backgroundColor: colors.surface, marginBottom: spacing.sm },
  zeile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  gedrueckt: { backgroundColor: colors.surface2 },
  zeileText: { flex: 1, color: colors.text, ...typography.body },
  zeileWert: { color: colors.text3, ...typography.small },
  gruen: { color: colors.success },
  gefahrText: { color: colors.danger },

  schalter: { width: 44, height: 26, borderRadius: 13, backgroundColor: colors.surface3, justifyContent: 'center', paddingHorizontal: 3 },
  schalterAn: { backgroundColor: colors.brand },
  knopf: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.white },
  knopfAn: { alignSelf: 'flex-end' },

  gruppenKopf: { ...typography.small, fontWeight: '600', color: colors.text2, paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: 6 },
  hinweis: { ...typography.message, color: colors.text2, padding: spacing.lg },

  sucheFeld: { padding: spacing.lg, paddingBottom: spacing.sm },
  sucheEingabe: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    paddingHorizontal: spacing.md,
    color: colors.text,
    ...typography.body,
  },
}));
