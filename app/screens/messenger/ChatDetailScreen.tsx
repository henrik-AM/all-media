import { aktiv as mitteilungsOptionAn } from '../../../gemeinsam/mitteilungseinstellungen';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StyleSheet,

  View,
} from 'react-native';
import { Text, TextInput } from '../../components/AppText';
import { Modal } from '../../components/SperrModal';
import { Druck } from '../../components/Druck';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from '../../components/Avatar';
import { KiLabel } from '../../components/KiLabel';
import { Motiv } from '../../components/Motiv';
// Henrik 7.9.: Medien im Chat als Vorschau in echter Groesse, antippen fuehrt
// ins Vollformat. Videoflaeche entscheidet an der Adresse selbst, ob ein
// Video laeuft oder ein Standbild steht.
import { Chatfoto } from '../../components/Chatfoto';
import { ChatDatei, DateiAnsicht } from '../../components/DateiAnsicht';
import { Videoflaeche, istVideo } from '../../components/Videoflaeche';
import * as Medienwahl from '../../../gemeinsam/medienwahl';
import { useGroessen, useNetz } from '../../lib/medienwahl';
import { useFarbthema, colors, radius, shadow, sizes, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import { ICH as CURRENT_USER_ID, chatZeit, ladeChatStand, ladeChatZustand, ladeKanalNachrichten, ladeNachrichten } from '../../lib/daten';
import { ChatSuchleiste } from '../../components/ChatSuchleiste';
import { useMitNachrichtZu, Sprungbitte, useChatVerlauf } from '../../lib/useChatVerlauf';
import type { Merkzettel } from '../../lib/rueckweg';
import { AnhangSheet } from '../../components/AnhangSheet';
import { AbstimmungKarte, EreignisKarte, StandortanfrageKarte, StelleSheet, WerSheet } from '../../components/ChatKarten';
import { KarteErstellenSheet } from '../../components/KarteErstellenSheet';
import { GeplantSheet } from '../../components/GeplantSheet';
import { nachrichtPlanen, PLAN_GRUND, planAbbrechen, useGeplante } from '../../lib/geplant';
import { gleich, planversuche } from '../../lib/planversuche';
import { planzeitText } from '../../lib/planzeit';
import { randomUUID } from 'expo-crypto';
import { EinstellungSheet } from '../../components/EinstellungSheet';
import { satzVon, useChatKarten } from '../../lib/useChatKarten';
import { useKartenNummern } from '../../lib/useKartenNummern';
import { inKalender } from '../../lib/kalender';
import type { EreignisEntwurf, Stelle } from '../../../gemeinsam/chatkarten';
import { LiveStandortChat } from '../../components/LiveStandortChat';
import { beiAblauf, faelligeEntfernen } from '../../../gemeinsam/nachrichtenfrist';
import { NachrichtenfristSheet } from '../../components/NachrichtenfristSheet';
import { ChatHintergrundBild } from '../../components/ChatHintergrundSheet';
import { normalisieren as chatHintergrund } from '../../../gemeinsam/chat-hintergrund';
import { GifStickerSheet } from '../../components/GifStickerSheet';
import { KlipyGif } from '../../components/KlipyGif';
import { formRundung } from '../../components/StickerZuschnitt';
import { stickerSichern } from '../../lib/sticker';
import { StandortAnsicht } from '../../components/StandortAnsicht';

const Krypto = require('../../../gemeinsam/krypto') as typeof import('../../../gemeinsam/krypto');
const ChatKarten = require('../../../gemeinsam/chatkarten') as typeof import('../../../gemeinsam/chatkarten');
const OrtSuche = require('../../../gemeinsam/ortsuche') as typeof import('../../../gemeinsam/ortsuche');
import { CameraScreen, kameraZurueck } from './CameraScreen';
import { Alert } from '../../lib/rueckfrage'; // im Browser echte Rückfrage
import { NachrichtSheet, NachrichtAktion } from '../../components/NachrichtSheet';
import { WeiterleitenSheet } from '../../components/WeiterleitenSheet';
import { MeldenSheet, MeldeZiel } from '../../components/MeldenSheet';
import { meldebelegHolen, meinSchluessel } from '../../lib/krypto';
import { useAktionen } from '../../lib/useAktionen';
import { useProfil } from '../../contexts/ProfilContext';
import { useEinstellungen } from '../../contexts/EinstellungenContext';
import { Community, Chat, Contact, Message } from '../../types';
import { haptic } from '../../lib/haptics';
import { nachrichtTon } from '../../lib/toene';
import { ersteIstUnterwegs, ersteUnterwegsSetzen, useErsteNachrichtFrei } from '../../lib/ersteNachricht';
// Dieselbe mm:ss-Schreibweise wie im Anrufbildschirm — sonst stuende im Chat
// eine andere Dauer als waehrend des Gespraechs.
// Kasten 5: der Satz zum Anrufeintrag, gleich mit der Website.
const Anruf = require('../../../gemeinsam/anruf') as typeof import('../../../gemeinsam/anruf');
import * as Aktion from '../../lib/aktionen';
import * as Clipboard from 'expo-clipboard';
import { FarbfilterSchicht } from '../../components/Farbfilter';
import { MarkierterText } from '../../components/MarkierterText';
import { MarkierungsEingabe } from '../../components/MarkierungsEingabe';
import { ZiehZumAntworten } from '../../components/ZiehZumAntworten';
// Kasten 28/11.3: das Bild an der Blase ist nie das Messenger-Kontaktbild.
import { KontaktBildBereich } from '../../contexts/KontaktBildContext';
import { PushToTalk } from '../../components/PushToTalk';
import { PttVerlaufSheet } from '../../components/PttVerlaufSheet';
// Kasten 8.5: die Zeile „Push to Talk · Datum · Uhrzeit", gleich mit der Website.
const Ptt = require('../../../gemeinsam/ptt') as typeof import('../../../gemeinsam/ptt');

const StoryRegeln = require('../../../gemeinsam/story') as typeof import('../../../gemeinsam/story');
const ChatRegeln = require('../../../gemeinsam/chateinstellungen') as typeof import('../../../gemeinsam/chateinstellungen');
// Kasten 27: offenen Chat im Takt nachsehen — gemeinsam mit der Website.
const ChatAbgleich = require('../../../gemeinsam/chatabgleich') as typeof import('../../../gemeinsam/chatabgleich');
// Kasten 4/7 (28.09.): Ziehen zum Antworten, Karte geteilter Beitraege — gemeinsam mit der Website.
const Chatblase = require('../../../gemeinsam/chatblase') as typeof import('../../../gemeinsam/chatblase');

const nowTime = () =>
  new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/**
 * Dateigroesse in etwas, das man lesen kann.
 *
 * Null Bytes heisst nicht "leere Datei", sondern "die Groesse kam nicht mit"
 * — bei manchen Quellen liefert die Auswahl sie nicht. Dann lieber nichts
 * behaupten als "0 B" hinschreiben.
 */
const groesseText = (bytes: number) => {
  if (!bytes) return 'Datei';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
};

interface Props {
  chat: Chat;
  /** Nachrichten, die ausserhalb des Chats entstanden sind (Story-Antwort). */
  extraMessages?: Message[];
  geoeffneteKanalCommunity?: Community;
  /** Kasten 3 (Dezember 2026): an dieser Nachricht öffnen, mit `suchtext` im Suchmodus. */
  springeZu?: Sprungbitte;
  merk?: Merkzettel;
  /** Medien, Links, Doks dieses Unterthemas — es hat keine Infoseite. */
  onOpenMedien?: () => void;
  /** Eine angetippte Nummer als Kontakt anlegen. */
  onKontaktAnlegen?: (nummer: string) => void;
  /** Das Bild im Kopf groß. */
  onProfilbild?: () => void;
  onBack: () => void;
  onCall: (kind: 'audio' | 'video') => void;
  onCamera: () => void;
  /** Kontakte fuer den Anhang "Kontakt senden". */
  contacts?: Contact[];
  onNotice?: (message: string) => void;
  /** Standort-Karte im Chat antippen. */
  onOpenStandort?: (name: string) => void;
  onOpenProfile: (userId: string) => void;
  /*
   * Kasten 28/11.4: das Profilbild an einer Blase (Unterthema, Community-
   * Gruppenchat) öffnet das Community-Profil der Person. Fehlt es, gilt
   * onOpenProfile.
   */
  onOpenCommunityProfil?: (userId: string) => void;
  onOpenGroupSettings?: (chatId: string) => void;
  /** Kasten 28/11.2: Unterthema-Kopf öffnet seine Community. */
  onOpenCommunity?: (communityId: string) => void;
  /*
   * Kasten 28/12.1: im Einzelchat unter Communitys öffnet der Name die
   * Chat-Einstellungen (ContactProfileScreen, bereich 'community'), nicht
   * das Profil.
   */
  onOpenChatInfo?: () => void;
  /** Offene Kontaktanfrage annehmen. */
  /** Über eine eingegangene Anfrage entscheiden — annehmen oder ablehnen. */
  onAnfrageEntscheiden?: (chatId: string, annehmen: boolean) => void;
  /*
   * Die Messenger-Anfrage aus einem Community-Chat (Schema 57). Ob gefragt
   * werden darf, weiß die Shell — sie kennt Kontakte und Chatlisten.
   */
  messengerAnfrageMoeglich?: boolean;
  onMessengerAnfragen?: () => void;
  onMessengerAntworten?: (annehmen: boolean) => void;
  onZumMessenger?: () => void;
  /** Der frisch geladene Anfragezustand — die Shell übernimmt ihn. */
  onZustandGeladen?: (zustand: Pick<Chat, 'requestState' | 'messengerAnfrage'>) => void;
  /*
   * Kasten 16: die Story aus einer Markierungs-Karte im Betrachter öffnen.
   * Die Shell sucht sie in ihren Leisten; fehlt sie dort (Story eines
   * Nichtkontakts), öffnet sie den Betrachter mit genau dieser einen Story.
   */
  onOpenStory?: (story: NonNullable<Message['story']>) => void;
  /*
   * Kasten 7.3 (28.09.): die Karte eines geteilten Beitrags oeffnet den
   * Beitrag selbst — Querformat im Player, Reel im Hochformat-Feed, Bild im
   * Beitrags-Feed (kachelOeffnen in App.tsx).
   */
  onOpenBeitrag?: (beitrag: { id: string; kind: 'post' | 'reel' | 'clip' }) => void;
}

const HALTEN = { minIndexForVisible: 0 };

export const ChatDetailScreen = ({
  chat,
  extraMessages,
  geoeffneteKanalCommunity,
  springeZu,
  merk,
  onOpenMedien,
  onKontaktAnlegen,
  onProfilbild,
  onBack,
  onCall,
  onCamera,
  onOpenProfile,
  onOpenCommunityProfil,
  onOpenGroupSettings,
  onOpenCommunity,
  onOpenChatInfo,
  onAnfrageEntscheiden,
  messengerAnfrageMoeglich = false,
  onMessengerAnfragen,
  onMessengerAntworten,
  onZumMessenger,
  onZustandGeladen,
  contacts = [],
  onNotice,
  onOpenStandort,
  onOpenStory,
  onOpenBeitrag,
}: Props) => {
  useFarbthema();
  const [fristOffen, setFristOffen] = useState(false);
  const [anhangOffen, setAnhangOffen] = useState(false);
  const [liveStandortAuswahl, setLiveStandortAuswahl] = useState<string | null>(null);
  // Kasten 28/6.3: GIFs und Sticker hinter dem Knopf rechts im Eingabefeld.
  const [gifStickerOffen, setGifStickerOffen] = useState(false);
  // Kasten 28/6.5: Karte eines frei gewaehlten Ortes.
  const [ortAnsicht, setOrtAnsicht] = useState<{ name: string; adresse?: string; lat: number; lng: number } | null>(null);
  const [kameraAuf, setKameraAuf] = useState(false);
  /*
   * Kasten RS 3: eine fremde Nachricht melden — im Messenger, im Community-
   * Chat (art 'message') und im Unterthema (art 'kanal_nachricht'). Nur hier,
   * also nur in Chats, in denen man selbst ist. Bei Ende-zu-Ende geht der
   * Klartext dieser einen Nachricht mit ihrem Sitzungsschlüssel mit
   * (lib/krypto.ts, meldebelegHolen) — nie der Gerätschlüssel.
   */
  const [meldeZiel, setMeldeZiel] = useState<MeldeZiel | null>(null);
  const { users: alleNutzer, ichId, communities, chats: alleChats, communityChats } = useDaten();
  const { an, einstellungen } = useEinstellungen();
  const { supabase } = useSupabase();
  const { istBlockiert, markierte, markieren } = useProfil();
  const insets = useSafeAreaInsets();
  // Beigelegte Eintraege (Teilen, Kamera) kennt die Datenbank nicht unter
  // ihrer Kennung — `lokal`, damit das Nachsehen im Takt sie stehen laesst.
  const [messages, setMessages] = useState<Message[]>(
    (extraMessages ?? []).map((m) => ({ ...m, lokal: true }))
  );
  useEffect(() => beiAblauf(messages, () => {
    setMessages((alt) => faelligeEntfernen(alt, Date.now()));
  }), [messages]);
  const [draft, setDraft] = useState('');
  // Der zuletzt gezeichnete Verlauf — fuer das Nachsehen im Takt (Kasten 27).
  const messagesRef = useRef<Message[]>(messages);
  messagesRef.current = messages;
  const listRef = useRef<FlatList<Message>>(null);
  /** Der erste Abruf des Verlaufs ist da. */
  const [geladen, setGeladen] = useState(false);
  /** Der erste Abruf ist gescheitert; der Takt oder „Erneut versuchen“ holt ihn nach. */
  const [ladefehler, setLadefehler] = useState(false);
  const [ladeversuch, setLadeversuch] = useState(0);
  const aktionen = useAktionen(onNotice);

  /*
   * Die Nachrichten-Werkzeuge aus dem Handbuch (01.09.2026).
   *
   * `gewaehlt` ist die Nachricht, auf der das Menue gerade offen ist.
   * `bezug` haelt fest, worauf sich die naechste Nachricht bezieht — als
   * Antwort oder als Zitat. Beides getrennt, weil eine Antwort nur den Bezug
   * anzeigt und ein Zitat den Text mitnimmt.
   * `bearbeitet` ist die Nachricht, deren Text gerade in der Eingabezeile
   * steht und beim Senden ueberschrieben wird statt neu angelegt.
   */
  const [gewaehlt, setGewaehlt] = useState<Message | null>(null);
  const [bezug, setBezug] = useState<{ art: 'antwort' | 'zitat'; nachricht: Message } | null>(null);
  const [bearbeitet, setBearbeitet] = useState<Message | null>(null);
  /** Laufende Bearbeitungen je Nachricht, mit dem zuletzt bestätigten Text. */
  const bearbeitungen = useRef(new Map<string, { am?: string; nr: number; gut: number; laufend: number; text: string; bearbeitet?: boolean }>());
  const [weiterleiten, setWeiterleiten] = useState<Message | null>(null);

  /*
   * Henrik 07.09.2026: „Medien im Chat nur als Icon statt Vorschau in echter
   * Groesse; gilt auch fuer Videos-Beitraege (aktuell gar nicht oeffenbar);
   * antippen → Vollformat."
   *
   * `vollbild` haelt fest, was gerade formatfuellend zu sehen ist. Ein
   * eigener Bildschirm dafuer waere zu viel: der Chat soll darunter stehen
   * bleiben, damit Zuruecktippen wieder an derselben Stelle im Verlauf
   * landet. Gleiches Verhalten auf der Website (`oeffneVollformat` in
   * web/public/app.js).
   */
  const [vollbild, setVollbild] = useState<{ id: string; uri: string } | null>(null);
  /** Das geöffnete Dokument (Kasten 3, Dezember 2026). */
  const [dokument, setDokument] = useState<ChatDatei | null>(null);
  useMitNachrichtZu(dokument?.id ?? vollbild?.id, messages, () => { setDokument(null); setVollbild(null); });

  /*
   * Der Verlauf kommt aus der Datenbank, nicht aus einer Liste im Quelltext.
   *
   * Ein Chat kann aus dem Messenger kommen oder ein Unterthema einer
   * Community sein. Beide haben einen Verlauf, sie liegen nur in
   * verschiedenen Tabellen — welche es ist, steht hier fest, damit es der
   * Aufrufer nicht wissen muss.
   */
  const kanalCommunity = communities.find((c) =>
    (c.unterthemen ?? []).some((u) => u.id === chat.id)
  ) ?? geoeffneteKanalCommunity;
  /** Kasten 8.2: kanalCommunity ist die Community dieses Unterthemas — auch fuer Push-to-Talk. */
  const istKanal = !!kanalCommunity;
  const hintergrund = chatHintergrund(!istKanal && !communityChats.some((c) => c.id === chat.id)
    ? einstellungen?.chatHintergrund : undefined);
  const liveStandortMoeglich = !istKanal && !chat.isGroup && !!chat.userId
    && !communityChats.some((c) => c.id === chat.id);

  /*
   * Kasten 6 (Dezember 2026): Abstimmung, Ereignis, Standortanfrage. Die Karte
   * steckt im Text der Nachricht, die Stimmen liegen daneben (useChatKarten).
   */
  const karten = useChatKarten({ client: supabase, ichId, kanal: istKanal, messages, onNotice });
  const kartenNachsehen = karten.nachsehen;
  const kartenNummern = useKartenNummern(supabase, !istKanal, messages);
  const [formular, setFormular] = useState<{ art: 'abstimmung' | 'ereignis'; vorlage?: EreignisEntwurf; aendert?: Message } | null>(null);
  // Pläne gibt es im Messenger (Kasten 14) und in Unterthemen (OF Allein 14), nicht in Community-Chats.
  const mitPlaenen = istKanal || !communityChats.some((c) => c.id === chat.id);
  const planOrt = { id: chat.id, kanal: istKanal };
  const geplant = useGeplante(supabase, ichId, mitPlaenen ? chat.id : null, istKanal, messages);
  /** Offenes Blatt; `entwurf` null zeigt die Liste. `id` bleibt bei einem zweiten Versuch gleich. */
  const [planBlatt, setPlanBlatt] = useState<{ entwurf: string | null; id: string } | null>(null);
  /** Pläne, deren Antwort ausblieb (lib/planversuche.ts). */
  const ungewiss = planversuche(ichId ?? '', chat.id);
  const [absagen, setAbsagen] = useState<Message | null>(null);
  const [absageFehler, setAbsageFehler] = useState<string | null>(null);
  const [wer, setWer] = useState<string | null>(null);
  const [stelle, setStelle] = useState<Stelle | null>(null);
  /** Die Anfrage, für die gerade eine Dauer gewählt wird. */
  const [annahme, setAnnahme] = useState<string | null>(null);

  /** Kasten 8.6: die angetippte Sitzung „Push to Talk", deren Verlauf offen ist. */
  const [pttVerlauf, setPttVerlauf] = useState<{ id: string; zeitpunkt?: string } | null>(null);
  // Nur die Anzeige kürzen; chat.name bleibt Zielname für Anruf und Teilen.
  const kanalName = kanalCommunity?.unterthemen?.find((u) => u.id === chat.id)?.name;
  /*
   * Kasten 28/11.3 (Henrik 12.10.2026, Prototyp „CH + Kanalunterthema"):
   * im Unterthema und im Gruppenchat unter Communitys → Chats steht unten an
   * der Blase das Profilbild — fremd links, eigen rechts. Der Community-
   * Einzelchat („CC + Chat") und der Messenger bleiben ohne. Regel und
   * „nur an der letzten Blase einer Folge" in gemeinsam/chatblase.js,
   * dieselbe wie auf der Website (kanalNachricht, messageBubble).
   */
  const mitProfilbild = Chatblase.profilbilderImChat({
    kanal: istKanal,
    gruppe: chat.isGroup,
    community: communityChats.some((c) => c.id === chat.id),
  });

  /*
   * "Zuletzt online". Hier stand bis zum 03.09.2026 fest das Wort "Online" —
   * bei jedem Menschen, zu jeder Zeit, ohne dass irgendwo festgehalten war,
   * wann jemand zuletzt da war.
   *
   * Bleibt leer, wenn die Person ihren Status verbirgt: die Leseregel auf
   * `presence` gibt dann keine Zeile heraus. Das sieht aus wie "war noch nie
   * da", und das ist Absicht.
   */
  const [praesenz, setPraesenz] = useState('');

  useEffect(() => {
    setPraesenz('');
    if (!supabase || chat.isGroup || !chat.userId) return;
    let abgebrochen = false;
    Aktion.praesenzLesen(supabase, chat.userId)
      .then((stand) => {
        if (!abgebrochen) setPraesenz(Aktion.praesenzText(stand?.zuletzt ?? null, stand?.status));
      })
      .catch(() => {
        /* Kein Status ist besser als ein falscher. */
      });
    return () => {
      abgebrochen = true;
    };
  }, [supabase, chat.userId, chat.isGroup]);

  useEffect(() => {
    if (!supabase || !ichId) return;
    let abgebrochen = false;
    const holen = istKanal
      ? ladeKanalNachrichten(supabase, ichId, chat.id)
      : ladeNachrichten(supabase, chat.id, ichId);

    holen
      .then((daten) => {
        // Zusammenlegen statt ersetzen: eine Nachricht, die waehrend dieses
        // Ladens gesendet wurde, fehlt in `geladen` noch (Kasten 27).
        if (abgebrochen) return;
        setMessages((prev) => ChatAbgleich.nachrichtenAbgleichen(prev, daten));
        setGeladen(true);
      })
      .catch((e) => {
        console.error('Verlauf laden fehlgeschlagen:', e?.message ?? e);
        if (!abgebrochen) setLadefehler(true);
      });

    // Der Zustand aus der Chatliste kann alt sein — siehe ladeChatZustand.
    if (!istKanal && !chat.isGroup) {
      ladeChatZustand(supabase, chat.id, ichId)
        .then((zustand) => {
          if (!abgebrochen && zustand) onZustandGeladen?.(zustand);
        })
        .catch(() => {
          /* Dann bleibt der Stand der Liste. */
        });
    }

    return () => {
      abgebrochen = true;
    };
    // extraMessages absichtlich nicht in der Liste: es ist bei jedem Aufbau
    // ein neues Feld und würde eine Endlosschleife auslösen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, ichId, chat.id, istKanal, ladeversuch]);

  /*
   * Gelesen ist, was offen auf dem Bildschirm steht. Der Aufruf geht an
   * `chat_gelesen` (Schema 40); ob daraus wirklich eine Bestaetigung wird,
   * entscheidet die Datenbank anhand des Schalters „lesebestaetigung" des
   * Lesers — nicht dieser Bildschirm. Genau dieselbe Zeile steht auf der
   * Website, damit beide Seiten nicht auseinanderlaufen koennen.
   */
  useEffect(() => {
    if (!supabase || !ichId) return;
    Aktion.chatGelesen(supabase, chat.id).catch(() => {
      /* Eine ausgebliebene Lesebestaetigung ist nichts, womit man den
         Nutzer behelligt. */
    });
    /*
     * Kasten 27: den Ungelesen-Punkt der Chatliste zuruecknehmen. Seit
     * Schema 81 setzt die Datenbank ihn bei jeder neuen Nachricht
     * (chat_members.is_read = false); geoeffnet heisst gelesen. Die Website
     * macht dasselbe ueber /api/chats/:id/read. Ein Kanal hat keine
     * Mitgliedschaft in chat_members.
     */
    if (!istKanal) {
      Aktion.chatEinstellung(supabase, ichId, chat.id, 'gelesen', true).catch(() => {});
    }
  }, [supabase, ichId, chat.id, istKanal]);

  // Weich nur nahe am Ende: Ein langes Rollen beim Öffnen lief auf iOS noch weiter, wenn man
  // gleich in die Info tippte, und verrollte dort die wiederverwendete Ansicht (leere Seite).
  const weich = useRef<() => boolean>(() => false);

  /*
   * Kasten 4: Zitat antippen → zur Originalnachricht. Seit Kasten 3 (Dezember
   * 2026) auch über die geladenen 500 hinaus, dazu Sprung von außen und Suche:
   * lib/useChatVerlauf.ts.
   */
  const verlauf = useChatVerlauf({
    client: supabase, ichId, ort: { chatId: chat.id, kanal: istKanal }, geladen,
    messages, messagesRef, setMessages, listRef, springeZu, merk, onNotice,
  });
  const { hervor, zuNachricht, darfAnsEnde, ansEnde, loslassen, altesNachsehen, altesFaellig, fensterGeaendert, nachsehen } = verlauf;
  weich.current = verlauf.nahAmEnde;
  const scrollToEnd = useCallback(() => { requestAnimationFrame(() => ansEnde(weich.current())); }, [ansEnde]);
  // Bis zum nächsten Bild kann jemand hochgerollt haben: dann nicht mehr.
  const nachUnten = useCallback(() => {
    if (darfAnsEnde()) requestAnimationFrame(() => { if (darfAnsEnde()) ansEnde(weich.current()); });
  }, [darfAnsEnde, ansEnde]);

  /*
   * Den offenen Chat im Takt nachsehen (Kasten 27, 06.10.2026).
   *
   * Henrik: „A schreibt ‚cxv', bei B kommt ‚cwkdew' an." Der Verlauf wurde
   * hier genau einmal geladen, beim Oeffnen (Effekt oben). Was A danach
   * schrieb, kam bei B nicht an, solange B den Chat offen hatte — B sah als
   * letzte Nachricht eine aeltere. Kein Abo, keine Abfrage im Takt, kein
   * Neuladen beim Zurueckkehren in die App.
   *
   * Jetzt: alle INTERVALL_CHAT_MS der kleine Stand (ladeChatStand); nur wenn
   * er sich aendert, der ganze Verlauf — zusammengelegt mit dem, was schon
   * dasteht (gemeinsam/chatabgleich.js). Kommt dabei eine fremde Nachricht
   * dazu, gilt sie als gelesen, denn der Chat ist offen. Im Hintergrund
   * wird nicht gefragt; beim Zurueckkommen sofort. Gleiche Regel auf der
   * Website (chatNachsehen in web/public/app.js).
   *
   * Kasten AF 1 (21.10.2026): Dazu die Klingel (Schema 100). Aendert sich
   * etwas — Nachricht, Bearbeiten, Loeschen, Gelesen, Reaktion —, klingelt
   * die Datenbank auf `chat:<id>` bzw. `kanal:<id>`, und der Chat sieht
   * sofort nach. Solange sie verbunden ist, fragt der Takt nur noch alle
   * INTERVALL_CHAT_MIT_KLINGEL_MS (ChatAbgleich.faellig).
   */
  useEffect(() => {
    if (!supabase || !ichId) return;
    let aus = false;
    let laeuft = false;
    let nochmal = false;
    let letzterStand: string | null = null;
    let erfolgreicheSchluesselId: string | null = null;
    let schluesselVersuchAb = 0;
    let schluesselPause = 4000;
    let klingelDa = false;
    let letzteAbfrage = 0;
    /** Eine Klingel ist noch nicht verarbeitet (Abruf gescheitert): Der nächste Takt holt sie nach. */
    let ausstehend = false;
    /** Scheitert das Nachholen immer wieder, wächst der Abstand bis auf eine Minute. Eine neue Klingel wartet nicht. */
    let wiederAb = 0;
    let wiederPause = 2000;
    /** Ohne Klingel meldet niemand Änderungen an älteren Zeilen: dann selbst danach sehen. */
    let weitZuletzt = Date.now();

    const nachsehen = async (geklingelt = false) => {
      if (aus || AppState.currentState !== 'active') return;
      // Klingelt es waehrend einer Abfrage, danach gleich noch einmal —
      // sonst ginge die Aenderung bis zum naechsten Takt verloren.
      if (laeuft) {
        if (geklingelt) nochmal = true;
        return;
      }
      if (((ausstehend || altesFaellig()) && Date.now() >= wiederAb) || (!klingelDa && Date.now() - weitZuletzt >= 30000)) geklingelt = true;
      if (!geklingelt && !ChatAbgleich.faellig('chat', klingelDa && !ChatAbgleich.offeneKuvertIds(messagesRef.current).length, letzteAbfrage, Date.now())) return;
      laeuft = true;
      kartenNachsehen();
      letzteAbfrage = Date.now();
      let versucht = geklingelt;
      if (geklingelt) { ausstehend = true; weitZuletzt = Date.now(); }
      try {
        const kuvertIds = istKanal ? [] : ChatAbgleich.offeneKuvertIds(messagesRef.current);
        if (kuvertIds.length && !erfolgreicheSchluesselId && Date.now() >= schluesselVersuchAb) {
          try {
            erfolgreicheSchluesselId = (await meinSchluessel(supabase, ichId))?.id ?? null;
          } finally {
            if (!erfolgreicheSchluesselId) {
              schluesselVersuchAb = Date.now() + schluesselPause;
              schluesselPause = Math.min(60000, schluesselPause * 2);
            }
          }
        }
        if (aus) return;
        const staende: string[] = [];
        for (const block of ChatAbgleich.kuvertBloecke(kuvertIds)) {
          const teil = await ladeChatStand(supabase, chat.id, istKanal, erfolgreicheSchluesselId, block);
          if (aus || teil === null) return;
          staende.push(teil);
        }
        const stand = JSON.stringify(staende);
        const vorher = letzterStand;
        // Der Stand kennt nur die jüngsten Zeilen; klingelt es, kann es auch eine ältere sein.
        const merken = geklingelt && vorher === stand ? await fensterGeaendert() : null;
        if (aus) return;
        // Kuverte, die beim Laden fehlten und jetzt da sind, gezielt nachholen, auch bei gleichem Stand.
        const kuverte = !geklingelt && vorher === stand && Date.now() < wiederAb ? new Set<string>() : ChatAbgleich.kuverteDa(staende);
        if (vorher === stand && !merken && !kuverte.size) { if (geklingelt) ausstehend = !(await altesNachsehen()); return; }

        const frisch = istKanal
          ? await ladeKanalNachrichten(supabase, ichId, chat.id)
          : await ladeNachrichten(supabase, chat.id, ichId);
        if (aus) return;
        // Erst nach vollständigem Nachladen bestätigen.
        if (!frisch.some((m) => m.reaktionenOffen)) { letzterStand = stand; merken?.(); }
        setGeladen(true); // Fiel der erste Abruf aus, wartet der Sprung sonst für immer.

        // Ob eine fremde Nachricht dazukam, am letzten gezeichneten Stand
        // ablesen — der Rechenweg in setMessages laeuft unter React 18 nicht
        // zwingend sofort.
        const fremdDazu =
          ChatAbgleich.neueFremde(
            messagesRef.current,
            ChatAbgleich.nachrichtenAbgleichen(messagesRef.current, frisch),
            (m) => m.senderId === CURRENT_USER_ID
          ).length > 0;
        const zusammen = ChatAbgleich.nachrichtenAbgleichen(messagesRef.current, frisch);
        setMessages((prev) => ChatAbgleich.nachrichtenAbgleichen(prev, frisch));
        if (fremdDazu) {
          nachUnten();
          if (!istKanal) {
            Aktion.chatGelesen(supabase, chat.id).catch(() => {});
            Aktion.chatEinstellung(supabase, ichId, chat.id, 'gelesen', true).catch(() => {});
          }
        }
        // Mit dem neuen Fenster: Was eben hinausgerutscht ist, gehört ab jetzt zum alten Teil.
        if ((geklingelt && vorher !== null) || kuverte.size > 0) { versucht = true; ausstehend = !(await altesNachsehen(zusammen, kuverte)); }
        else if (vorher === null) ausstehend = false;
      } catch (e: any) {
        // Ein Aussetzer ist kein Grund fuer eine Meldung: der naechste Takt
        // fragt wieder.
        console.warn('Chat nachsehen fehlgeschlagen:', e?.message ?? e);
      } finally {
        laeuft = false;
        if (!ausstehend && !altesFaellig()) { wiederAb = 0; wiederPause = 2000; }
        else if (versucht) { wiederAb = Date.now() + wiederPause; wiederPause = Math.min(60000, wiederPause * 2); }
        if (nochmal && !aus) {
          nochmal = false;
          nachsehen(true);
        }
      }
    };

    nachsehen(true);
    const uhr = setInterval(() => nachsehen(), ChatAbgleich.INTERVALL_CHAT_MS);
    const horcher = AppState.addEventListener('change', (z) => {
      if (z === 'active') nachsehen(true);
    });
    const klingelAus = ChatAbgleich.klingelHoeren(
      supabase,
      ChatAbgleich.klingelThema(istKanal ? 'kanal' : 'chat', chat.id),
      () => nachsehen(true),
      (verbunden) => {
        klingelDa = verbunden;
      }
    );
    return () => {
      aus = true;
      clearInterval(uhr);
      horcher.remove();
      klingelAus();
    };
  }, [supabase, ichId, chat.id, istKanal, nachUnten, altesNachsehen, altesFaellig, fensterGeaendert, kartenNachsehen]);

  // Bis die Anfrage angenommen ist, bleibt es bei der einen Nachricht, die
  // schon mit der Anfrage rausging.
  // Gesperrt ist der Chat aus zwei Gruenden: die Anfrage laeuft noch, oder
  // die Person ist blockiert.
  // Kasten 6.4 (E16-6): es zählt die Sperre im Bereich des Chats —
  // Community-Chat → communitys, sonst messenger (wie intern.darf_schreiben).
  const blockiert =
    !!chat.userId && istBlockiert(chat.userId, communityChats.some((c) => c.id === chat.id) ? 'communitys' : 'messenger');
  /*
   * Gesperrt ist das Eingabefeld aus vier Gruenden: die eigene Anfrage
   * laeuft noch ('pending'), sie wurde abgelehnt ('declined'), die Person
   * ist blockiert, oder sie empfaengt gar keine Nachrichten. Eine
   * EINGEGANGENE Anfrage ('incoming') sperrt nicht — zurueckschreiben ist
   * erlaubt und nimmt sie damit an.
   */
  /*
   * Der vierte Grund, und der einzige, der schon beim Betreten feststeht:
   * die Person hat "Nachrichten senden" abgeschaltet (Sichtbarkeitsbereich
   * `dm`, Schema 22). Neue Chats kommen damit gar nicht erst zustande — aber
   * ein Chat, der schon da war, bleibt in der Liste stehen, und die
   * Einstellung kann jederzeit nachtraeglich gesetzt werden.
   *
   * Ohne diese Abfrage stuende ein offenes Eingabefeld da, und erst das
   * Senden liefe in eine Ablehnung aus der Datenbank.
   *
   * In Gruppen und Kanaelen gilt die Einstellung nicht (`chat.userId` ist
   * dort leer) — dasselbe wie in `darf_schreiben()`.
   */
  const [dmGesperrt, setDmGesperrt] = useState(false);

  useEffect(() => {
    if (!supabase || !ichId || !chat.userId || chat.userId === ichId) return;
    let abgebrochen = false;
    Aktion.darfAngeschriebenWerden(supabase, chat.userId, ichId)
      .then((erlaubt) => {
        if (!abgebrochen) setDmGesperrt(!erlaubt);
      })
      .catch(() => {
        /* Im Zweifel offen lassen: die Datenbank weist ohnehin ab, und ein
           gesperrtes Feld nach einem Netzfehler waere nicht erklaerbar. */
      });
    return () => {
      abgebrochen = true;
    };
  }, [supabase, ichId, chat.userId]);

  /*
   * Kasten 16: ist die Chat-Anfrage aus einer Story-Markierung entstanden
   * (Schema 75 legt dann einen Community-Zweierchat mit anfrage_zustand
   * 'wartet' an), steht im Chat nur die Hinweis-Karte. Die Leiste darunter
   * sagt dann, worum es geht, statt „möchte dir schreiben“ — geschrieben
   * hat niemand.
   */
  const nurMarkierung = messages.length > 0 && messages.every((m) => m.hinweis === 'story_markierung');
  // `chat` ist der Stand beim Öffnen, das Gegenüber kann den Datenschutz inzwischen umgeschaltet haben.
  const datenschutz = Boolean([...alleChats, ...communityChats].find((c) => c.id === chat.id)?.datenschutz ?? chat.datenschutz);

  // F-04: vor der Annahme ist genau eine Textnachricht frei (lib/ersteNachricht.ts).
  const wartet = chat.requestState === 'pending';
  const ersteFrei =
    useErsteNachrichtFrei(chat.id, ichId, wartet) &&
    !messages.some((m) => m.senderId === CURRENT_USER_ID || m.senderId === ichId);

  /*
   * Eine Anfrage entscheidet sich auch, während der Chat offen ist: Das Gegenüber nimmt an, oder die
   * eigene Antwort (Text, Foto, anderes Gerät) nimmt in der Datenbank an. Nach einer eigenen
   * Nachricht wird sofort gefragt, sonst im Takt.
   */
  const anfrageOffen = wartet || chat.requestState === 'incoming';
  const eigeneAntwort = chat.requestState === 'incoming'
    ? messages.filter((m) => m.senderId === CURRENT_USER_ID || m.senderId === ichId).at(-1)?.id
    : undefined;
  const zustandMelden = useRef(onZustandGeladen);
  zustandMelden.current = onZustandGeladen;
  useEffect(() => {
    if (!anfrageOffen || !supabase || !ichId || istKanal || chat.isGroup) return;
    let aus = false;
    const fragen = () => {
      if (AppState.currentState !== 'active') return;
      ladeChatZustand(supabase, chat.id, ichId)
        .then((zustand) => {
          if (!aus && zustand && zustand.requestState !== chat.requestState) zustandMelden.current?.(zustand);
        })
        .catch(() => {
          /* Der nächste Takt fragt wieder. */
        });
    };
    if (eigeneAntwort) fragen();
    const uhr = setInterval(fragen, 10000);
    return () => {
      aus = true;
      clearInterval(uhr);
    };
  }, [anfrageOffen, eigeneAntwort, chat.requestState, supabase, ichId, istKanal, chat.id, chat.isGroup]);

  const gesperrt =
    (wartet && !ersteFrei) ||
    chat.requestState === 'declined' ||
    blockiert ||
    dmGesperrt;

  /*
   * Senden.
   *
   * Hier stand bis zum 31.08.2026 eine Antwort, die sich der Chat selbst gab:
   * nach 1,4 Sekunden schrieb „Anna" von allein zurück (lib/antworten.ts).
   * Das ging nur, solange der Verlauf im Arbeitsspeicher lag. Jetzt steht er
   * in der Datenbank, und dort kann niemand eine Nachricht in fremdem Namen
   * einstellen — die Regeln lassen nur `sender_id = ich` zu. Das ist richtig
   * so: Anna ist kein Mensch, der antworten könnte.
   */
  const send = async () => {
    const text = draft.trim();
    if (!text || gesperrt || !supabase || !ichId) return;
    if (wartet && ersteIstUnterwegs(chat.id)) return;
    /*
     * Der Sendeton. „Toene" aus den Einstellungen war bis zum 17.09.2026 ohne
     * Wirkung, weil es ueberhaupt keinen Ton gab (Audit vom 17.09.2026,
     * Befund 1). `lib/toene.ts` schweigt von selbst, wenn der Schalter aus
     * ist. Gleiche Regel in web/public/app.js (sendMessage).
     */
    const bereich = communityChats.some((c) => c.id === chat.id) ? 'communities' : 'messenger';
    void nachrichtTon(mitteilungsOptionAn(einstellungen, 'toene', bereich));

    /*
     * Bearbeiten laeuft ueber denselben Knopf wie Senden.
     *
     * Ein eigener "Speichern"-Knopf waere ein zweiter Zustand der
     * Eingabezeile, den man erst begreifen muss. Solange oben "Nachricht
     * bearbeiten" steht, ueberschreibt der Sendeknopf — das ist die
     * naheliegende Erwartung.
     */
    if (bearbeitet) {
      const alt = messagesRef.current.find((m) => m.id === bearbeitet.id) ?? bearbeitet;
      setBearbeitet(null);
      setDraft('');
      if (alt.zurueckgenommen) return onNotice?.('Die Nachricht wurde inzwischen gelöscht.');
      setMessages((prev) =>
        prev.map((m) => (m.id === alt.id ? { ...m, text, bearbeitet: true } : m))
      );
      // Überlappen sich zwei Bearbeitungen, zählt als Rückweg der letzte bestätigte Text, nicht der noch offene der ersten.
      const offen = bearbeitungen.current.get(alt.id);
      const lauf = offen && offen.am === alt.bearbeitetAm ? offen
        : { am: alt.bearbeitetAm, nr: 0, gut: 0, laufend: 0, text: alt.text, bearbeitet: alt.bearbeitet };
      bearbeitungen.current.set(alt.id, lauf);
      const nr = ++lauf.nr;
      lauf.laufend++;
      let ok = true;
      // Nur die eigene Vorwegnahme zurückstellen: Kam inzwischen ein neuer Stand, etwa gelöscht, gilt der.
      await aktionen.nachrichtBearbeiten(alt.id, text, () => {
        ok = false;
        if (nr !== lauf.nr) return;
        const fest = { text: lauf.text, bearbeitet: lauf.bearbeitet };
        setMessages((prev) => prev.map((m) => (m.id === alt.id && !m.zurueckgenommen && m.text === text && m.bearbeitetAm === alt.bearbeitetAm
          ? { ...m, ...fest } : m)));
      }, istKanal);
      if (ok && nr > lauf.gut) { lauf.gut = nr; lauf.text = text; lauf.bearbeitet = true; }
      if (!--lauf.laufend && bearbeitungen.current.get(alt.id) === lauf) bearbeitungen.current.delete(alt.id);
      return;
    }

    // Der Entwurf sollte erst geplant werden, die Antwort darauf fehlt: sonst ginge er zweimal hinaus.
    const offenerPlan = ungewiss.fuerText(text);
    if (offenerPlan) {
      try {
        // Unter der Kennung kann inzwischen ein anderer Text stehen: Der ist eine andere Nachricht und bleibt.
        const steht = (await geplant.laden()).find((p) => p.id === offenerPlan.id);
        if (!steht || steht.text === null || steht.text === text) {
          const a = await planAbbrechen(supabase, ichId, offenerPlan.id, istKanal);
          if (a === 'zugestellt') {
            ungewiss.klar(offenerPlan.id);
            if (offenerPlan.fassungen.some((f) => f.text !== text)) return onNotice?.('Eine frühere Fassung wurde schon gesendet. Tippe noch einmal, um diese zu senden.');
            setDraft('');
            return onNotice?.('Diese Nachricht wurde gerade gesendet.');
          }
        }
        ungewiss.klar(offenerPlan.id);
        void geplant.laden().catch(() => {});
      } catch (e: any) {
        return onNotice?.('Die Nachricht ging nicht raus');
      }
    }

    haptic.success();
    setDraft('');
    if (wartet) ersteUnterwegsSetzen(chat.id, true);

    /*
     * Geschrieben wird ueber lib/aktionen.ts. Hier stand die Abfrage frueher
     * ausgeschrieben — und beim Anhang weiter unten ein zweites Mal, mit
     * einer anderen Spaltenliste. Zwei Stellen, die dasselbe tun sollen,
     * laufen irgendwann auseinander; die Website hat dafuer auch nur eine.
     */
    let data;
    try {
      // Ein Unterthema einer Community ist kein gewoehnlicher Chat: seine
      // Nachrichten stehen in einer eigenen Tabelle. Gelesen wurde von dort
      // schon immer (ladeKanalNachrichten oben), geschrieben bis hierher
      // nicht — das Geschriebene war beim naechsten Oeffnen weg.
      /*
       * Kasten 4.2: im Unterthema geht die Antwort mit (reply_to, Schema XX).
       * Kennt die Datenbank die Spalte noch nicht, geht die Nachricht ohne
       * Bezug raus und die Meldung sagt das — kein stiller Verlust.
       */
      data = istKanal
        ? await Aktion.kanalNachricht(supabase, ichId, chat.id, text, {}, bezug ? bezug.nachricht.id : null)
        : await Aktion.nachrichtSenden(supabase, ichId, chat.id, text, {
            antwortAuf: bezug?.art === 'antwort' ? bezug.nachricht.id : null,
            zitatVon: bezug?.art === 'zitat' ? bezug.nachricht.id : null,
          });
    } catch (e: any) {
      console.error('Nachricht senden fehlgeschlagen:', e?.message ?? e);
      /*
       * AR-05 (16.10.2026): Scheitert es an der Verschlüsselung, steht ihr
       * eigener Satz da — er sagt, dass NICHTS offen hinausging. Geprüft
       * wird am Namen, nicht mit instanceof: eine von Error abgeleitete
       * Klasse verliert unter Babel/Hermes gern ihren Prototyp.
       */
      onNotice?.(
        // Ein zweites Gerät war schneller (Schema 197): Der Satz der Datenbank sagt, worauf man wartet.
        e?.name === 'VerschluesselnFehler' || (wartet && /^Warte, bis die Anfrage/.test(e?.message ?? '')) ? e.message : 'Die Nachricht ging nicht raus'
      );
      setDraft(text);
      ersteUnterwegsSetzen(chat.id, false);
      return;
    }

    ersteUnterwegsSetzen(chat.id, false);
    if (istKanal && (data as { ohneBezug?: boolean }).ohneBezug) onNotice?.(Chatblase.OHNE_BEZUG);
    const bezugText = bezug && !(data as { ohneBezug?: boolean }).ohneBezug
      ? {
          id: bezug.nachricht.id,
          text: bezug.nachricht.text,
          autor:
            bezug.nachricht.senderId === CURRENT_USER_ID
              ? 'Du'
              : alleNutzer[bezug.nachricht.senderId]?.name ?? '',
        }
      : undefined;

    setMessages((prev) => [
      ...prev,
      {
        id: data.id,
        chatId: chat.id,
        senderId: CURRENT_USER_ID,
        text,
        time: chatZeit(data.created_at),
        read: false,
        // Bis das Nachsehen sie aus der Datenbank liefert (Kasten 27).
        lokal: true,
        // Im Unterthema gibt es nur den Bezug, kein eigenes Zitat (Schema XX):
        // dort wird ein Zitat als Antwort gezeigt — so wie es gespeichert ist.
        antwortAuf: bezug?.art === 'antwort' || (istKanal && bezug) ? bezugText : undefined,
        zitat: bezug?.art === 'zitat' && !istKanal ? bezugText : undefined,
      },
    ]);
    setBezug(null);
    loslassen();
    scrollToEnd();
  };

  const planbar = mitPlaenen && !gesperrt && !wartet && !bearbeitet;
  const planenOeffnen = () => { if (planbar) setPlanBlatt({ entwurf: draft.trim(), id: ungewiss.fuerText(draft.trim())?.id ?? randomUUID() }); };
  const planSpeichern: React.ComponentProps<typeof GeplantSheet>['onSpeichern'] = async (plan, text, wann) => {
    if (!supabase || !ichId || !planBlatt) return 'Dafür musst du angemeldet sein';
    const id = plan?.id ?? (ungewiss.fuerId(planBlatt.id) ?? ungewiss.fuerText(text))?.id ?? planBlatt.id;
    const diese = { text, wann: wann.getTime() };
    const vorher = plan ? null : ungewiss.fuerId(id);
    const entwurf = planBlatt.entwurf ?? '';
    // Der Entwurf bleibt stehen, wenn inzwischen etwas anderes im Feld steht.
    const entwurfLeeren = () => setDraft((d) => (d.trim() === entwurf ? '' : d));
    /** Feststeht, was aus der Kennung wurde; der nächste Tipp plant eine neue Nachricht. */
    const neuePlanung = (satz: string) => { ungewiss.klar(id); setPlanBlatt({ ...planBlatt, id: randomUUID() }); return satz; };
    try {
      if (!plan) ungewiss.merken(id, diese);
      let a = await nachrichtPlanen(supabase, ichId, planOrt, id, text, wann, plan?.version);
      if (a.zustand === 'veraltet') {
        const neu = (await geplant.laden()).find((p) => p.id === id);
        const da = neu && !neu.grund && neu.text !== null ? { text: neu.text, wann: neu.faellig.getTime() } : null;
        // Der eigene Versuch kam an, nur die Antwort nicht. Ein eigener früherer Stand darf ersetzt
        // werden, ebenso eine Fassung, die nur das Auffrischen der Schlüssel erhöht hat.
        if (da && gleich(da, diese)) a = { zustand: 'geplant' };
        else if (neu && da && (plan ? gleich(da, { text: plan.text ?? '', wann: plan.faellig.getTime() }) : vorher?.fassungen.some((f) => gleich(f, da)))) {
          a = await nachrichtPlanen(supabase, ichId, planOrt, id, text, wann, neu.version);
        }
      }
      void geplant.laden().catch(() => {});
      if (a.zustand === 'zugestellt') {
        // Auch beim ersten Planen möglich: Die Antwort ging verloren, inzwischen war es so weit.
        if (!plan && vorher?.fassungen.some((f) => !gleich(f, diese))) return neuePlanung('Die vorige Fassung wurde schon gesendet. Tippe noch einmal, um diese zu planen.');
        if (!plan) { ungewiss.klar(id); entwurfLeeren(); }
        return 'Diese Nachricht wurde gerade gesendet.';
      }
      if (a.zustand === 'gescheitert') {
        const satz = PLAN_GRUND[a.grund ?? ''] ?? PLAN_GRUND.fehler;
        return plan ? satz : neuePlanung(satz);
      }
      if (a.zustand === 'veraltet') {
        return plan ? 'Auf einem anderen Gerät geändert. Bitte öffne sie noch einmal.' : neuePlanung('Auf einem anderen Gerät geändert. Tippe noch einmal, um diese zusätzlich zu planen.');
      }
      if (a.zustand === 'weg') {
        return plan ? 'Diese Nachricht wurde schon gelöscht.' : neuePlanung('Auf einem anderen Gerät gelöscht. Tippe noch einmal, um sie neu zu planen.');
      }
      if (!plan) { ungewiss.klar(id); entwurfLeeren(); }
      onNotice?.(`Geplant: ${planzeitText(wann)}`);
      return null;
    } catch (e: any) {
      // Ein Satz der Datenbank heißt: nichts gespeichert. Ohne Kennung blieb die Antwort aus.
      if (!plan && e?.code) ungewiss.ohne(id, vorher);
      void geplant.laden().catch(() => {});
      return satzVon(e, 'Das hat nicht geklappt. Bitte versuche es noch einmal.');
    }
  };
  const planLoeschen: React.ComponentProps<typeof GeplantSheet>['onLoeschen'] = async (plan) => {
    if (!supabase || !ichId) return 'Dafür musst du angemeldet sein';
    try {
      const a = await planAbbrechen(supabase, ichId, plan.id, istKanal);
      await geplant.laden().catch(() => {});
      if (a === 'zugestellt') return 'Zu spät: Diese Nachricht wurde gerade gesendet.';
      onNotice?.('Geplante Nachricht gelöscht');
      return null;
    } catch (e: any) {
      return satzVon(e, 'Das hat nicht geklappt. Bitte versuche es noch einmal.');
    }
  };

  /*
   * Was das Menue an einer Nachricht ausloest.
   *
   * Alles laeuft ueber lib/useAktionen.ts, also mit Rueckweg: schaltet die
   * Anzeige um und stellt sie zurueck, wenn das Schreiben scheitert. Eine
   * Blase, die "bearbeitet" zeigt, obwohl in der Datenbank der alte Text
   * steht, waere schlimmer als gar keine Aenderung.
   */
  // 'melden' bietet NachrichtSheet nur bei fremden Nachrichten an, die kein Hinweis sind.
  const nachrichtAktion = async (was: NachrichtAktion) => {
    const m = gewaehlt;
    setGewaehlt(null);
    if (!m) return;

    if (was === 'melden') {
      if (m.senderId === CURRENT_USER_ID || m.senderId === ichId) return;
      // G15-6 R1/B4: „Mein Gesicht“ nur bei Nachrichten mit Bild oder Video.
      // R2/B1: Die Story-Vorschau einer Antwort zählt nicht — gemeldet würde die Antwort, nicht die Story.
      const medien = Boolean(m.mediaUrl || m.bildUri) && (!m.media || ['image', 'video', 'gif', 'sticker'].includes(m.media));
      if (istKanal) return setMeldeZiel({ art: 'kanal_nachricht', id: m.id, medien });
      return setMeldeZiel({
        art: 'message',
        id: m.id,
        medien,
        beleg: () =>
          supabase && ichId ? meldebelegHolen(supabase, ichId, m.id, m.text ?? '') : Promise.resolve(null),
      });
    }

    if (was === 'antworten') return setBezug({ art: 'antwort', nachricht: m });
    if (was === 'zitieren') return setBezug({ art: 'zitat', nachricht: m });
    if (was === 'weiterleiten') return datenschutz && m.media ? onNotice?.(ChatRegeln.DATENSCHUTZ_WEITERLEITEN) : setWeiterleiten(m);

    if (was === 'stickerSichern') {
      if (!supabase || !ichId) return onNotice?.('Dafür musst du angemeldet sein');
      if (datenschutz) return onNotice?.(ChatRegeln.DATENSCHUTZ_WEITERLEITEN);
      try {
        await stickerSichern(supabase, ichId, m, ChatKarten.stickerForm(m.text) ?? 'rund', istKanal);
        onNotice?.('Sticker gespeichert');
      } catch (e: any) {
        onNotice?.(e?.message ?? 'Der Sticker ließ sich nicht speichern');
      }
      return;
    }

    if (was === 'ereignis') {
      const vorlage = ChatKarten.ereignisAus(m.text, m.zeitpunkt);
      return vorlage ? wennFrei(() => setFormular({ art: 'ereignis', vorlage })) : undefined;
    }

    if (was === 'bearbeiten') {
      const karte = ChatKarten.ausText(m.text);
      if (karte?.art === 'ereignis') return setFormular({ art: 'ereignis', vorlage: karte, aendert: m });
      setBearbeitet(m);
      setDraft(m.text);
      return;
    }

    if (was === 'markieren') {
      const jetzt = await markieren(m.id, istKanal);
      if (jetzt === null) return onNotice?.('Das ließ sich nicht speichern. Versuch es noch einmal.');
      return onNotice?.(jetzt ? 'Nachricht markiert' : 'Markierung entfernt');
    }

    const entfernen = async (fremde: boolean) => {
      const alt = messagesRef.current.find((x) => x.id === m.id) ?? m;
      // Solange Menü oder Rückfrage offen waren, kann sie schon weg sein. Dann zählt, wer sie gelöscht hat.
      if (alt.zurueckgenommen) return;
      const leer: Message = { ...alt, text: '', zurueckgenommen: true, vomErsteller: fremde || undefined, media: undefined, mediaUrl: undefined, bildUri: undefined,
        // Im Unterthema nimmt Schema 200 auch Karten und Datei mit.
        ...(istKanal && { geteilt: undefined, standort: undefined, kontakt: undefined, datei: undefined }) };
      setMessages((prev) => prev.map((x) => (x.id === m.id ? leer : x)));
      // Nur die eigene Vorwegnahme zurückstellen. Hat der Takt die Zeile inzwischen neu geladen, gilt die Datenbank.
      await aktionen.nachrichtZuruecknehmen(m.id, () => setMessages((prev) => prev.map((x) => (x === leer ? alt : x))), istKanal, fremde);
    };
    if (was === 'zuruecknehmen') return entfernen(false);
    if (was === 'loeschen') {
      Alert.alert('Nachricht löschen?', 'Sie verschwindet für alle in diesem Unterthema. An ihrer Stelle steht, dass der Ersteller der Community sie gelöscht hat. Das lässt sich nicht rückgängig machen.', [
        { text: 'Abbrechen', style: 'cancel' },
        { text: 'Für alle löschen', style: 'destructive', onPress: () => void entfernen(true) },
      ]);
    }
  };

  /** Eine Reaktion setzen, wechseln oder wegnehmen. */
  const reaktionSetzen = async (emoji: string) => {
    const m = gewaehlt;
    setGewaehlt(null);
    if (!m) return;

    // Das Menü kann länger offen gewesen sein: vom jetzigen Stand ausgehen.
    const alt = (messagesRef.current.find((x) => x.id === m.id) ?? m).reaktionen;
    const bisher = (alt ?? []).find((r) => r.userId === CURRENT_USER_ID)?.emoji;
    const ohneMich = (alt ?? []).filter((r) => r.userId !== CURRENT_USER_ID);
    const neu =
      bisher === emoji ? ohneMich : [...ohneMich, { userId: CURRENT_USER_ID, emoji }];

    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, reaktionen: neu } : x)));
    // Bei einem Fehler nur die eigene Vorwegnahme zurückstellen, nie die ganze Liste: Der Takt kann
    // inzwischen Neues geladen haben, auch dass die Nachricht gelöscht ist.
    await aktionen.nachrichtReaktion(m.id, emoji, () => setMessages((prev) => prev.map((x) => (x.reaktionen === neu ? { ...x, reaktionen: alt } : x))), istKanal);
  };

  const tagTrenner = (() => {
    const erste = messages[0];
    if (!erste?.time) return 'Heute';
    return /^\d{1,2}:\d{2}$/.test(erste.time.trim()) ? 'Heute' : erste.time;
  })();

  /*
   * Kasten 28/11.3/11.4: das Profilbild an einer Blase — oder der freie Platz
   * dafür. Immer das Profilbild des Kontos (profiles.avatar_url, Schema 69),
   * nie das eigene Messenger-Kontaktbild: der Bereich wird hier ausdrücklich
   * auf „nicht Messenger" gestellt. Antippen öffnet das Community-Profil.
   */
  const blasenBild = (item: Message, index: number) => {
    if (!Chatblase.profilbildAn(absender, index)) {
      return <View style={styles.blasenBildPlatz} />;
    }
    const person = alleNutzer[item.senderId];
    const name = person?.name ?? (item.senderId === CURRENT_USER_ID ? 'Du' : 'Unbekannt');
    return (
      <Druck
        style={styles.blasenBildPlatz}
        onPress={() => (onOpenCommunityProfil ?? onOpenProfile)(item.senderId)}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel={`Community-Profil von ${name}`}
        testID="blasen-profilbild"
      >
        <KontaktBildBereich.Provider value={false}>
          <Avatar id={item.senderId} name={name} size={Chatblase.PROFILBILD_GROESSE} />
        </KontaktBildBereich.Provider>
      </Druck>
    );
  };

  // Kasten 28/11.3: wer welche Blase geschrieben hat — für „Bild nur an der
  // letzten Blase einer Folge" (Chatblase.profilbildAn).
  /** Unterthema: Zitate zeigen, was das Original jetzt sagt, auch wenn nur dessen Zeile nachgeladen wurde. */
  const gezeigt = useMemo(() => (istKanal ? ChatAbgleich.bezuegeNachziehen(messages, (o) => (o.senderId === CURRENT_USER_ID ? 'Du' : alleNutzer[o.senderId]?.name ?? '')) : messages), [istKanal, messages, alleNutzer]);

  const absender = useMemo(
    () => messages.map((m) => Chatblase.blasenAbsender(m, m.senderId)),
    [messages]
  );

  /*
   * E16-10 (Q50, Q52): automatischer Download. Fremde Fotos/Videos laden nur,
   * wenn „Automatischer Download“ und Datensparmodus es für dieses Netz
   * erlauben (gemeinsam/medienwahl.js, gleiche Regel in anhangInhalt auf der
   * Website). Sonst Platzhalter mit Größe; Tippen lädt. Eigene laden immer.
   */
  const netzArt = useNetz();
  const datensparen = an('datensparen');
  const [anhangFrei, setAnhangFrei] = useState<Record<string, true>>({});
  const anhangPlan = useMemo(() => {
    const plan: Record<string, { art: Medienwahl.MedienArt; adresse: string }> = {};
    for (const m of messages) {
      if (m.senderId === CURRENT_USER_ID || m.bildUri || !m.mediaUrl || m.media === 'audio' || m.media === 'file') continue;
      const art = Medienwahl.art(m.media, m.mediaUrl);
      if (art && art !== 'dokument') plan[m.id] = { art, adresse: m.mediaUrl };
    }
    return plan;
  }, [messages]);
  // Größen nur nachfragen, wo sie zählen: Platzhalter oder Grenze im Mobilfunk.
  const groessenNoetig = Object.values(anhangPlan)
    .filter((p) => netzArt === 'mobil' || !Medienwahl.entscheiden({ art: p.art, netz: netzArt, werte: einstellungen, datensparen }).laden)
    .map((p) => p.adresse);
  const anhangGroessen = useGroessen(supabase, groessenNoetig);
  const anhangZurueck = (id: string): { grund: string; bytes: number | null | undefined; art: Medienwahl.MedienArt } | null => {
    const p = anhangPlan[id];
    if (!p || anhangFrei[id]) return null;
    const bytes = anhangGroessen.get(p.adresse);
    const e = Medienwahl.entscheiden({ art: p.art, netz: netzArt, bytes, werte: einstellungen, datensparen });
    if (e.laden) return null;
    // Im Mobilfunk mit Größengrenze: solange die Größe noch abgefragt wird, das sagen.
    const fragt = bytes === undefined && netzArt === 'mobil' && /unbekannt/.test(e.grund);
    return { grund: fragt ? 'Größe wird geprüft …' : e.grund, bytes, art: p.art };
  };

  const nameVon = (id: string) => id === CURRENT_USER_ID ? 'Du'
    : alleNutzer[id]?.name ?? Object.values(karten.stand.stimmen).flat().find((s) => s.userId === id)?.name ?? 'Unbekannt';

  /** Ein Ereignis ändern oder absagen; null heißt: gespeichert. */
  const ereignisSpeichern = async (m: Message, text: string): Promise<string | null> => {
    if (!supabase || !ichId) return 'Dafür musst du angemeldet sein';
    const jetzt = ChatKarten.ausText(messagesRef.current.find((x) => x.id === m.id)?.text);
    if (jetzt?.art === 'ereignis' && jetzt.abgesagt) return 'Dieses Ereignis ist inzwischen abgesagt.';
    let bearbeitetAm: string | undefined;
    try {
      bearbeitetAm = await Aktion.ereignisAendern(supabase, ichId, m.id, istKanal, text, m.bearbeitetAm ?? null);
    } catch (e: any) {
      return satzVon(e, 'Die Änderung kam nicht an. Bitte erneut versuchen.');
    }
    setMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, text, bearbeitet: true, bearbeitetAm: bearbeitetAm ?? x.bearbeitetAm } : x)));
    return null;
  };

  const anfrageSchliessen = async (id: string, vonMir: boolean) => {
    if (!supabase || !ichId) return;
    try {
      await Aktion.standortSchliessen(supabase, ichId, id);
    } catch (e: any) {
      onNotice?.(satzVon(e, vonMir ? 'Das Zurücknehmen kam nicht an' : 'Das Ablehnen kam nicht an'));
    }
    kartenNachsehen();
  };

  /** Startet die Freigabe erst, wenn das Gerät den Standort herausgibt (LiveStandortChat). */
  const anfrageAnnehmen = annahme && supabase && ichId
    ? async (minuten: number) => {
        try {
          return await Aktion.standortAnnehmen(supabase, ichId, annahme, minuten);
        } catch (e: any) {
          throw new Error(satzVon(e, 'Die Zusage kam nicht an. Bitte erneut versuchen.'));
        } finally {
          kartenNachsehen();
        }
      }
    : null;

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const out = item.senderId === CURRENT_USER_ID;
    const zurueck = anhangZurueck(item.id);
    // Kasten 28/6.5: ein frei gewaehlter Ort steht im (ggf. entschluesselten)
    // Text — gemeinsam/ortsuche.js macht daraus dieselbe Karte.
    const karte = item.media || item.zurueckgenommen ? null : ChatKarten.ausText(item.text);
    const lang = () => { haptic.medium(); setGewaehlt(item); };
    // Ein GIF aus der Suche: keine eigene Datei, die Adresse steht im Text.
    const gifVerweis = item.media === 'gif' && !item.mediaUrl && !item.bildUri && !item.zurueckgenommen ? ChatKarten.gifAus(item.text) : null;
    const ortDerBlase = item.standort ?? (item.media ? null : OrtSuche.ausText(item.text));
    const sender = alleNutzer[item.senderId];
    // Der Anhang, den es wirklich zu sehen gibt (Henrik 7.9.): frisch vom
    // Geraet oder vom Server. Ohne Adresse bleibt es beim grauen Kaestchen —
    // eine Sprachnachricht hat kein Bild.
    const anhang =
      // Ein Dokument ist kein Bild: Es hat seine eigene Karte (unten) und Ansicht.
      item.media === 'file' ? undefined
        : item.bildUri ?? (item.media === 'audio' ? undefined : item.mediaUrl);

    /*
     * Henrik 07.09.2026: „Anrufe sollen als Chatnachricht protokolliert werden
     * (wie WhatsApp)."
     *
     * Der Eintrag ist keine Blase, sondern eine Zeile in der Mitte — wie bei
     * WhatsApp. Eine Sprechblase wuerde behaupten, jemand haette etwas
     * geschrieben. Gleiche Darstellung auf der Website (paintMessages).
     */
    /*
     * Kasten 8.5 (Henrik 28.09.2026): statt aller Wortmeldungen steht im
     * Unterthema EINE Zeile „Push to Talk" mit Datum und Uhrzeit je Sitzung
     * (angelegt von der Datenbank, Schema 90). Antippen zeigt den Verlauf
     * (8.6, PttVerlaufSheet). Gleiche Zeile auf der Website (pttSitzungZeile).
     */
    if (item.pttSitzung) {
      const satz = Ptt.zeile(item.zeitpunkt);
      return (
        <Druck
          style={styles.pttZeile}
          onPress={() => setPttVerlauf({ id: item.id, zeitpunkt: item.zeitpunkt })}
          accessibilityLabel={satz}
        >
          <Ionicons name="mic" size={15} color={colors.brand} />
          <Text style={styles.pttZeileText}>{satz}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.text3} />
        </Druck>
      );
    }

    if (item.anruf) {
      /*
       * Kasten 5.2–5.4 (28.09.2026): derselbe Satz wie auf der Website, aus
       * gemeinsam/anruf.js — zu zweit „Ausgehender/Eingehender …", in
       * Gruppe und Unterthema „Max hat einen Videoanruf gestartet". Ein
       * nur gestarteter Anruf heisst nie „angenommen" (5.1).
       */
      const anrufOpts = {
        eigen: out,
        gruppe: Boolean(chat.isGroup || istKanal),
        name: sender?.name?.split(' ')[0],
      };
      const verpasst = Anruf.verpasst(item.anruf, anrufOpts);
      const anrufSatz = `${Anruf.text(item.anruf, anrufOpts)} · ${item.time}`;
      return (
        <View style={styles.anruf} accessibilityLabel={anrufSatz}>
          <Ionicons
            name={item.anruf.art === 'video' ? 'videocam-outline' : 'call-outline'}
            size={14}
            color={verpasst ? colors.danger : colors.text2}
          />
          <Text style={[styles.anrufText, verpasst && styles.anrufVerpasst]}>{anrufSatz}</Text>
        </View>
      );
    }

    if (ChatKarten.istAnfrage(item)) {
      const anfrage = karten.stand.anfragen[item.id];
      return (
        <StandortanfrageKarte
          anfrage={anfrage}
          vonMir={out}
          name={sender?.name ?? chat.name}
          zeit={item.time}
          hervor={hervor === item.id}
          onAnnehmen={liveStandortMoeglich && !gesperrt ? () => { setAnnahme(anfrage!.id); setLiveStandortAuswahl(chat.id); } : undefined}
          onSchliessen={() => { void anfrageSchliessen(anfrage!.id, out); }}
        />
      );
    }

    // Kasten 4 (Dezember 2026): Umschalten des Datenschutzes, von der Datenbank eingetragen.
    if (ChatRegeln.istDatenschutzHinweis(item)) {
      return (
        <View style={styles.anruf} testID="datenschutz-hinweis">
          <Ionicons name="shield-checkmark-outline" size={15} color={colors.text2} />
          <Text style={styles.anrufText}>{ChatRegeln.datenschutzSatz(item, out, sender?.name ?? chat.name)}</Text>
        </View>
      );
    }

    /*
     * Kasten 16 (Henrik, 01.10.2026): „Wenn ich im Messenger bei den Stories
     * markiere, soll die Person im Chat zwischen den beiden Personen eine
     * Benachrichtigung bekommen, dass sie markiert wurde."
     *
     * Die Zeile legt die Datenbank an (Schema 75), niemand hat sie
     * geschrieben — deshalb keine Sprechblase, sondern eine Karte in der
     * Mitte wie der Anrufeintrag. Antippen öffnet die Story; ist sie
     * abgelaufen oder gelöscht, steht das da, und die Karte tut nichts.
     * Langes Drücken öffnet das Menü ohne Antworten/Zitieren/Weiterleiten
     * (NachrichtSheet, `hinweis`). Gleiche Karte auf der Website
     * (messageBubble).
     */
    if (StoryRegeln.istStoryHinweis(item)) {
      const like = StoryRegeln.istLikeHinweis(item);
      const gegenueber = out
        ? (chat.userId && alleNutzer[chat.userId]?.name) || chat.name
        : sender?.name ?? chat.name;
      const s = item.story;
      return (
        <Druck
          style={[styles.hinweisKarte, hervor === item.id && styles.bubbleHervor]}
          onPress={s && onOpenStory ? () => onOpenStory(s) : undefined}
          disabled={!s}
          onLongPress={() => {
            haptic.medium();
            setGewaehlt(item);
          }}
          delayLongPress={450}
          accessibilityLabel={StoryRegeln.storyHinweisSatz(item, out, gegenueber)}
          testID={like ? 'story-like-karte' : 'story-markierung-karte'}
        >
          <View style={styles.hinweisKopf}>
            <Ionicons name={like ? 'heart' : 'at-circle-outline'} size={16} color={like ? colors.danger : colors.brand} />
            <Text style={styles.hinweisSatz}>{StoryRegeln.storyHinweisSatz(item, out, gegenueber)}</Text>
          </View>
          {s ? (
            <View style={styles.hinweisVorschau}>
              {s.mediaUri ? (
                <Videoflaeche
                  id={item.id}
                  quelle={s.mediaUri}
                  laeuft={false}
                  stumm
                  fuellen="cover"
                  style={styles.hinweisBild}
                />
              ) : (
                <Motiv id={s.id} icon="image-outline" iconSize={20} style={styles.hinweisBild} />
              )}
              {s.mediaType === 'video' || (s.mediaUri && istVideo(s.mediaUri)) ? (
                <View style={styles.hinweisPlay}>
                  <Ionicons name="play" size={20} color={colors.white} />
                </View>
              ) : null}
              <View style={styles.storyBadge}>
                <Ionicons name="albums" size={13} color={colors.white} />
                <Text style={styles.storyBadgeText}>Story</Text>
              </View>
            </View>
          ) : (
            <Text style={styles.hinweisWeg}>{StoryRegeln.STORY_NICHT_VERFUEGBAR}</Text>
          )}
          <Text style={styles.hinweisZeit}>{item.time}</Text>
        </Druck>
      );
    }

    /*
     * Kasten 4 (Feedback 28.09.): nach rechts ziehen → Antworten. Gilt in
     * jedem Chat, der hier gezeichnet wird: Messenger, Communitys → Chats,
     * Unterthema (Kanal) und Chats, die aus Videos heraus geoeffnet werden.
     * Nicht bei zurueckgenommenen Nachrichten — dort gibt es nichts, worauf
     * man sich beziehen koennte — und nicht, solange der Chat gesperrt ist.
     */
    const ziehbar = !gesperrt && !item.zurueckgenommen;
    return (
      <ZiehZumAntworten
        aktiv={ziehbar}
        onAntworten={() => {
          setBearbeitet(null);
          setBezug({ art: 'antwort', nachricht: item });
        }}
        testID={`nachricht-${item.id}`}
      >
      {/*
        Kasten 28/11.3: im Unterthema und im Community-Gruppenchat eine Zeile
        um die Blase — Bild unten links (fremd) bzw. unten rechts (eigen).
        Das Bild steht nur an der letzten Blase einer Folge; davor bleibt
        der Platz frei, damit die Folge bündig steht. Die Zeile liegt IN
        ZiehZumAntworten: das Bild zieht mit, die Geste bleibt dieselbe.
      */}
      <View style={mitProfilbild ? [styles.bildZeile, out && styles.bildZeileOut] : styles.ohneBildZeile}>
      {mitProfilbild && !out ? blasenBild(item, index) : null}
      {/* Lange druecken oeffnet das Menue (Antworten, Zitieren, Stern …). */}
      <Druck
        style={[
          styles.bubble,
          hervor === item.id && styles.bubbleHervor,
          out ? styles.bubbleOut : styles.bubbleIn,
          item.media === 'sticker' && styles.bubbleSticker,
          item.geteilt && !item.zurueckgenommen && styles.bubbleKarte,
          // In der Bildzeile ist alignSelf die Senkrechte: unten wie das Bild.
          mitProfilbild && styles.bubbleInBildZeile,
        ]}
        onLongPress={() => {
          // Zurückgenommen im Unterthema: Es gibt nichts mehr, worauf sich ein Menüpunkt beziehen könnte.
          if (istKanal && item.zurueckgenommen) return;
          haptic.medium();
          // Bis zum 01.09.2026 setzte langes Druecken nur einen Stern. Jetzt
          // steht dahinter das ganze Menue aus dem Handbuch — der Stern ist
          // einer von sechs Punkten.
          setGewaehlt(item);
        }}
        delayLongPress={450}
      >
        {!out && chat.isGroup && <Text style={styles.sender}>{sender?.name ?? 'Unbekannt'}</Text>}

        {/* Weitergeleitet: ohne diese Zeile saehe sie aus wie selbst geschrieben. */}
        {item.weitergeleitetVon ? (
          <View style={styles.weiter}>
            <Ionicons name="arrow-redo-outline" size={12} color={colors.text3} />
            <Text style={styles.weiterText}>Weitergeleitet von {item.weitergeleitetVon}</Text>
          </View>
        ) : null}

        {/*
          * Antwort und Zitat sehen verschieden aus, weil sie verschiedenes
          * sind: die Antwort zeigt nur den Bezug an (schmaler Balken, eine
          * Zeile), das Zitat nimmt den Text mit und bleibt lesbar, auch wenn
          * das Original zurueckgenommen wird.
          */}
        {item.antwortAuf ? (
          /*
           * Kasten 4: das Zitat antippen springt zur Originalnachricht,
           * wenn sie geladen ist, und hebt sie kurz hervor.
           */
          <Druck
            style={[styles.bezug, styles.bezugInBlase, out && styles.bezugInBlaseOut]}
            onPress={() => zuNachricht(item.antwortAuf!.id)}
            accessibilityRole="button"
            accessibilityLabel={`Antwort auf ${item.antwortAuf.autor || 'Nachricht'}: ${item.antwortAuf.text || ''}`}
            testID="antwort-bezug"
          >
            <View style={styles.bezugBalken} />
            <View style={styles.bezugText}>
              {item.antwortAuf.autor ? (
                <Text style={styles.bezugAutor}>{item.antwortAuf.autor}</Text>
              ) : null}
              <Text style={styles.bezugZeile} numberOfLines={2}>
                {ChatKarten.vorschau(item.antwortAuf.text) || item.antwortAuf.text ||
                  Chatblase.bezugWeg(item.antwortAuf)}
              </Text>
            </View>
          </Druck>
        ) : null}

        {item.zitat ? (
          <View style={styles.zitat}>
            <Text style={styles.zitatAutor}>{item.zitat.autor} schrieb:</Text>
            <Text style={styles.zitatText}>„{ChatKarten.vorschau(item.zitat.text) ?? item.zitat.text}"</Text>
          </View>
        ) : null}

        {anhang && zurueck ? (
          <Druck
            style={styles.anhangZurueck}
            onPress={() => setAnhangFrei((f) => ({ ...f, [item.id]: true }))}
            accessibilityRole="button"
            accessibilityLabel={`${Medienwahl.platzhalter(zurueck.art, zurueck.bytes)}. Tippen zum Laden`}
            testID="anhang-platzhalter"
          >
            <Ionicons name={zurueck.art === 'video' ? 'videocam-outline' : 'image-outline'} size={26} color={colors.text2} />
            <Text style={styles.anhangZurueckTitel}>{Medienwahl.platzhalter(zurueck.art, zurueck.bytes)}</Text>
            <View style={styles.anhangZurueckKnopf}>
              <Ionicons name="arrow-down-circle-outline" size={16} color={colors.brand} />
              <Text style={styles.anhangZurueckLaden}>Tippen zum Laden</Text>
            </View>
            <Text style={styles.anhangZurueckGrund} numberOfLines={2}>{zurueck.grund}</Text>
          </Druck>
        ) : anhang && item.media === 'sticker' ? (
          // Kasten 7: ohne Blase, in der gewählten Form. Die Datei ist quadratisch, die Form steht im Text.
          <View style={[styles.stickerBild, { borderRadius: formRundung(ChatKarten.stickerForm(item.text) ?? 'rund', 150) }]} testID="chat-sticker-flaeche">
            {!item.bildUri && Krypto.istVerschlosseneDatei(anhang) ? (
              <Chatfoto id={item.id} adresse={anhang} sitzung={item.mediaSitzung} was="Sticker" style={styles.stickerFlaeche} onLongPress={lang} />
            ) : (
              <Druck onLongPress={lang} delayLongPress={450} accessibilityRole="image" accessibilityLabel="Sticker">
                <Image source={{ uri: anhang }} style={styles.stickerFlaeche} />
              </Druck>
            )}
          </View>
        ) : gifVerweis ? (
          <KlipyGif gif={gifVerweis} client={supabase} ichId={ichId} onLongPress={lang}
            laden={Medienwahl.entscheiden({ art: 'foto', netz: netzArt, werte: einstellungen, datensparen, eigen: out }).laden} />
        ) : anhang && !item.bildUri && (Krypto.istVerschlosseneDatei(anhang) || Krypto.istDokumentDatei(anhang)) ? (
          <Chatfoto
            was={item.media === 'gif' ? 'GIF' : 'Foto'}
            id={item.id}
            adresse={anhang}
            sitzung={item.mediaSitzung}
            style={styles.anhangBild}
            onOeffnen={(uri) => setVollbild({ id: item.id, uri })}
            onLongPress={() => {
              haptic.medium();
              setGewaehlt(item);
            }}
          />
        ) : anhang ? (
          /*
           * Der Anhang in echter Groesse (Henrik 7.9.). `bildUri` ist der
           * gerade aufgenommene Anhang vom Geraet, `mediaUrl` derselbe Anhang
           * beim naechsten Laden — beide werden gleich dargestellt, sonst
           * saehe die eigene Nachricht nach dem Neuladen anders aus als
           * beim Senden.
           */
          <Druck
            onPress={() => setVollbild({ id: item.id, uri: anhang })}
            // G15-6: Langes Drücken auf das Bild öffnet das Menü (Melden) —
            // vorher schluckte das Bild den Druck und öffnete das Vollbild.
            onLongPress={() => {
              haptic.medium();
              setGewaehlt(item);
            }}
            delayLongPress={450}
          >
            <Videoflaeche
              id={item.id}
              quelle={anhang}
              laeuft={false}
              stumm
              fuellen="cover"
              style={styles.anhangBild}
            />
            {istVideo(anhang) ? (
              <View style={styles.anhangPlay}>
                <Ionicons name="play" size={20} color={colors.white} />
              </View>
            ) : null}
          </Druck>
        ) : item.story ? (
          /*
           * Der Bezug auf eine Story — ein Herz darauf oder eine Antwort
           * (Henrik 18.09., Schema 41).
           *
           * Der Text muss darunter stehen bleiben. Diese Kette ist
           * ausschliessend: bis zum 18.09.2026 endete der Zweig mit dem Bild,
           * und bei einer Story-Antwort verschwand damit genau das, was
           * geschrieben worden war. Beim Herz waere das Emoji weggefallen und
           * uebrig geblieben ein Bild ohne erkennbaren Grund.
           */
          <View>
            <View style={styles.storyContainer}>
              {item.story.mediaUri ? (
                <Image source={{ uri: item.story.mediaUri }} style={styles.anhangBild} />
              ) : (
                <Motiv id={item.story.id} icon="image-outline" iconSize={20} style={styles.anhangBild} />
              )}
              <View style={styles.storyBadge}>
                <Ionicons name="albums" size={13} color={colors.white} />
                <Text style={styles.storyBadgeText}>Story</Text>
              </View>
            </View>
            {item.text ? (
              <MarkierterText
                style={[styles.messageText, styles.storyText, out && styles.messageTextOut]}
                linkStil={out ? styles.markierungOut : undefined}
                text={item.text}
              />
            ) : null}
          </View>
        ) : karte ? (
          karte.art === 'abstimmung' ? (
            <AbstimmungKarte
              karte={karte}
              stimmen={karten.stand.stimmen[item.id]}
              gruppe={chat.isGroup || istKanal}
              gesperrt={gesperrt || wartet}
              bereit={karten.bereit.has(item.id)}
              onStimmen={(auswahl) => karten.stimmen(item.id, auswahl)}
              onWer={() => setWer(item.id)}
              onLang={lang}
            />
          ) : (
            <EreignisKarte
              karte={karte}
              stimmen={karten.stand.stimmen[item.id]}
              gruppe={chat.isGroup || istKanal}
              gesperrt={gesperrt || wartet}
              bereit={karten.bereit.has(item.id)}
              eigene={out}
              onStimmen={(auswahl) => karten.stimmen(item.id, auswahl)}
              onWer={() => setWer(item.id)}
              onLang={lang}
              onAendern={() => setFormular({ art: 'ereignis', vorlage: karte, aendert: item })}
              onAbsagen={() => { setAbsageFehler(null); setAbsagen(item); }}
              onKalender={() => {
                inKalender(karte, item.id, item.bearbeitetAm ?? item.zeitpunkt).then((satz) => { if (satz) onNotice?.(satz); })
                  .catch(() => onNotice?.('Die Kalenderdatei ließ sich nicht erstellen'));
              }}
            />
          )
        ) : ortDerBlase ? (
          <Druck
            style={styles.ortKarte}
            onPress={() => ortOeffnen(ortDerBlase)}
            // Ohne das führte langes Drücken zur Ortsseite statt zum Menü (Stern, Weiterleiten).
            onLongPress={lang}
            delayLongPress={450}
            accessibilityLabel={`Standort ${ortDerBlase.name}`}
          >
            <View style={styles.ortBild}>
              <View style={[styles.ortNadel, { left: `${ortDerBlase.x ?? 50}%`, top: `${ortDerBlase.y ?? 50}%` }]}>
                <Ionicons name="location" size={22} color={colors.danger} />
              </View>
            </View>
            <Text style={styles.ortName}>{ortDerBlase.name}</Text>
            <Text style={styles.ortSub} numberOfLines={1}>
              {ortDerBlase.adresse || ortDerBlase.koordinaten}
            </Text>
          </Druck>
        ) : item.kontakt ? (
          <Druck style={styles.kontaktKarte} onPress={() => onOpenProfile(item.kontakt!.id)} onLongPress={lang} delayLongPress={450}>
            <Avatar id={item.kontakt.id} name={item.kontakt.name} size={sizes.avatarMd} />
            <View style={styles.kontaktText}>
              <Text style={styles.kontaktName}>{item.kontakt.name}</Text>
              <Text style={styles.kontaktHandle}>{item.kontakt.handle}</Text>
              {!!kartenNummern[item.id] && <Text style={styles.kontaktHandle} testID="karte-nummer">{kartenNummern[item.id]}</Text>}
            </View>
          </Druck>
        ) : item.geteilt ? (
          /*
           * Ein geteilter Beitrag (Henrik 7.9., neu gestaltet nach Feedback
           * 28.09., Kasten 7): „Thumbnail im Grossformat, darunter der Name
           * des Beitrags und die Beschreibung" — nach dem Vorbild von
           * Instagram/WhatsApp. Oben klein das Konto, dann das Vorschaubild
           * ueber die volle Blasenbreite (bei Videos mit Video-Zeichen),
           * darunter Titel (posts.title) und Beschreibung (posts.description).
           * Antippen oeffnet den Beitrag selbst, nicht nur sein Bild.
           * Abbildung in gemeinsam/chatblase.js (geteiltAus), gleiche Karte
           * auf der Website (geteiltKarte in web/public/app.js).
           */
          item.geteilt.weg ? (
            /*
             * Nachtrag 11.10. (7.5/7.6): die Weg-Karte. Graue Fläche in
             * Kartenform statt einer Fehlerzeile; gelöscht (Merker aus
             * Schema 93) und nicht sichtbar (Kennung steht, Leseregel sagt
             * nein) getrennt — mehr weiß die Datenbank nicht, mehr steht
             * nicht da. Bei „gelöscht" das Konto mit Profilbild, falls es
             * noch lesbar ist. Gleiche Karte auf der Website (geteiltKarte).
             */
            <View
              style={styles.geteiltWeg}
              accessibilityLabel={Chatblase.geteiltBeschriftung(item.geteilt)}
              testID={item.geteilt.grund === 'geloescht' ? 'geteilt-geloescht' : 'geteilt-weg'}
            >
              {item.geteilt.autorId && (item.geteilt.autor || alleNutzer[item.geteilt.autorId]?.name) ? (
                <View style={styles.geteiltWegKonto}>
                  <Avatar
                    id={item.geteilt.autorId}
                    name={item.geteilt.autor || alleNutzer[item.geteilt.autorId]?.name || '?'}
                    size={22}
                    bild={item.geteilt.autorBild}
                  />
                  <Text style={styles.geteiltAutor} numberOfLines={1}>
                    {item.geteilt.autor || alleNutzer[item.geteilt.autorId]?.name}
                  </Text>
                </View>
              ) : null}
              <View style={styles.geteiltWegFlaeche}>
                <View style={styles.geteiltWegSymbol}>
                  <Ionicons
                    name={item.geteilt.grund === 'geloescht' ? 'trash-outline' : 'eye-off-outline'}
                    size={22}
                    color={colors.text3}
                  />
                </View>
                <Text style={styles.geteiltWegText}>{Chatblase.GETEILT_WEG}</Text>
                {Chatblase.geteiltWegGrund(item.geteilt) ? (
                  <Text style={styles.geteiltWegGrund}>{Chatblase.geteiltWegGrund(item.geteilt)}</Text>
                ) : null}
              </View>
            </View>
          ) : (
            <Druck
              style={styles.geteiltKarte}
              onPress={() => {
                const g = item.geteilt!;
                if (onOpenBeitrag) return onOpenBeitrag({ id: g.id, kind: g.kind ?? 'post' });
                if (g.bild) setVollbild({ id: g.id, uri: g.bild });
              }}
              onLongPress={() => {
                haptic.medium();
                setGewaehlt(item);
              }}
              delayLongPress={450}
              accessibilityRole="button"
              accessibilityLabel={Chatblase.geteiltBeschriftung(item.geteilt)}
              testID="geteilt-karte"
            >
              <View style={styles.geteiltKopf}>
                {/* 7.7: echtes Profilbild des Kontos (im Messenger ggf. mein eigenes Kontaktbild, 7.8). */}
                <Avatar
                  id={item.geteilt.autorId ?? item.geteilt.id}
                  name={item.geteilt.autor || '?'}
                  size={22}
                  bild={item.geteilt.autorBild}
                />
                <Text style={styles.geteiltAutor} numberOfLines={1}>
                  {item.geteilt.autor}
                </Text>
              </View>
              <View style={styles.geteiltBildRahmen}>
                <Videoflaeche
                  id={item.geteilt.id}
                  quelle={item.geteilt.bild}
                  laeuft={false}
                  stumm
                  icon={item.geteilt.art === 'video' ? 'play' : 'image-outline'}
                  iconSize={28}
                  fuellen="cover"
                  style={styles.geteiltBild}
                />
                {/* G15-5: KI-Label am geteilten Beitrag. */}
                {item.geteilt.ki ? <KiLabel art="kachel" /> : null}
                {item.geteilt.art === 'video' ? (
                  <View style={styles.geteiltVideoZeichen}>
                    <Ionicons
                      name={item.geteilt.kind === 'clip' ? 'tv-outline' : 'film-outline'}
                      size={16}
                      color={colors.white}
                    />
                  </View>
                ) : null}
              </View>
              {item.geteilt.titel || item.geteilt.beschreibung ? (
                <View style={styles.geteiltText}>
                  {item.geteilt.titel ? (
                    <Text style={styles.geteiltTitel} numberOfLines={2}>
                      {item.geteilt.titel}
                    </Text>
                  ) : null}
                  {item.geteilt.beschreibung ? (
                    <Text style={styles.geteiltBeschreibung} numberOfLines={3}>
                      {item.geteilt.beschreibung}
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Druck>
          )
        ) : item.media === 'sticker' ? (
          /*
           * Ein Sticker steht ohne Blase und ohne Rahmen da — sonst waere er
           * nur ein sehr grosses Zeichen in einer Nachricht. Die Blase selbst
           * wird darum in `bubble` durchsichtig geschaltet.
           */
          <Text style={styles.sticker}>{item.text}</Text>
        ) : item.media === 'file' ? (
          <Druck
            style={styles.datei}
            onPress={() => setDokument({ id: item.id, adresse: item.mediaUrl, sitzung: item.mediaSitzung, eigene: item.bildUri, name: item.datei?.name ?? item.text })}
            onLongPress={() => {
              haptic.medium();
              setGewaehlt(item);
            }}
            delayLongPress={450}
            accessibilityRole="button"
            accessibilityLabel={`Datei ${item.datei?.name ?? item.text} öffnen`}
            testID="chat-dokument"
          >
            <View style={styles.dateiSymbol}>
              <Ionicons name="document-text-outline" size={20} color={colors.white} />
            </View>
            <View style={styles.dateiText}>
              <Text style={styles.dateiName} numberOfLines={1}>
                {item.datei?.name ?? item.text}
              </Text>
              {/* Ohne Groesse weiss niemand, ob das Antippen zwei Sekunden
                  oder zwei Minuten Mobilfunk kostet. */}
              <Text style={styles.dateiGroesse}>{groesseText(item.datei?.groesse ?? 0)}</Text>
            </View>
          </Druck>
        ) : item.media ? (
          <View style={styles.media}>
            <Ionicons
              name={
                item.media === 'image'
                  ? 'image-outline'
                  : item.media === 'gif'
                    ? 'film-outline'
                    : item.media === 'video'
                      ? 'videocam-outline'
                      : 'mic-outline'
              }
              size={18}
              color={colors.text2}
            />
            <Text style={styles.mediaText}>
              {item.media === 'image'
                ? 'Foto'
                : item.media === 'gif'
                  ? 'GIF'
                  : item.media === 'video'
                    ? 'Video'
                    : 'Sprachnachricht · 0:14'}
            </Text>
          </View>
        ) : item.zurueckgenommen ? (
          /*
           * Die Zeile bleibt stehen. Sie ganz verschwinden zu lassen waere
           * bequemer, aber dann verloeren Antworten und Zitate ihren Bezug —
           * und die Gegenseite fragte sich, ob sie sich das Gelesene
           * eingebildet hat.
           */
          <Text style={styles.zurueck}>{Chatblase.wegText(item.vomErsteller)}</Text>
        ) : (
          // Kasten 25.3: @-Namen in der Blase führen zum Profil.
          <MarkierterText
            style={[styles.messageText, out && styles.messageTextOut]}
            linkStil={out ? styles.markierungOut : undefined}
            text={item.text}
            // Kasten 6.9: Nummern und Termine antippbar.
            stellen={{ zeitpunkt: item.zeitpunkt, onStelle: setStelle, onLang: lang }}
          />
        )}

        <View style={styles.bubbleFoot}>
          {markierte.includes(item.id) && <Ionicons name="star" size={12} color="#F5A524" />}
          {/* "bearbeitet" muss dastehen. Eine stille Aenderung ist schlimmer
              als gar keine: das Gegenueber erinnert sich an einen anderen
              Text und findet ihn nicht wieder. */}
          {item.bearbeitet && !item.zurueckgenommen ? (
            <Text style={[styles.time, out && styles.timeOut]}>bearbeitet ·</Text>
          ) : null}
          {/* AR-04: der Absenderschlüssel gehört nicht zum Absender. Nicht
              verstecken, nicht blockieren — sagen. Gleicher Satz auf der
              Website (nachrichtHtml). */}
          {item.nichtPruefbar && !item.zurueckgenommen ? (
            <Text
              style={[styles.time, out && styles.timeOut, styles.nichtPruefbar]}
              accessibilityLabel="Absender nicht prüfbar"
            >
              ⚠ Absender nicht prüfbar ·
            </Text>
          ) : null}
          <Text style={[styles.time, out && styles.timeOut]}>{item.time}</Text>
          {/* Ein Haken heisst zugestellt, zwei heissen gelesen. Vorher stand
              hier immer der doppelte — also „gelesen" fuer etwas, das nie
              jemand gelesen hatte. */}
          {out && (
            <Ionicons
              name={item.read ? 'checkmark-done' : 'checkmark'}
              size={14}
              color={colors.bubbleOutMeta}
            />
          )}
        </View>

        {/* Reaktionen haengen unten an der Blase, nicht darin — sonst
            waeren sie Teil des Textes. */}
        {/* Im Unterthema öffnet sich auf Zurückgenommenem kein Menü: Eine Reaktion ließe sich nie mehr entfernen. */}
        {item.reaktionen?.length && !(istKanal && item.zurueckgenommen) ? (
          <View style={styles.reaktionen}>
            {Object.entries(
              item.reaktionen.reduce<Record<string, number>>((zaehler, r) => {
                zaehler[r.emoji] = (zaehler[r.emoji] ?? 0) + 1;
                return zaehler;
              }, {})
            ).map(([emoji, anzahl]) => (
              <View key={emoji} style={styles.reaktion}>
                <Text style={styles.reaktionEmoji}>{emoji}</Text>
                {anzahl > 1 && <Text style={styles.reaktionZahl}>{anzahl}</Text>}
              </View>
            ))}
          </View>
        ) : null}
      </Druck>
      {mitProfilbild && out ? blasenBild(item, index) : null}
      </View>
      </ZiehZumAntworten>
    );
  };

  /**
   * Einen Anhang wegschicken — aus dem Anhang-Blatt oder aus der Kamera.
   *
   * Stand bis zum 20.09.2026 mitten im JSX. Die Kamera braucht denselben
   * Weg, und zweimal derselbe Rumpf waere zweimal dieselbe Pflege.
   */
  const anhangSenden = async (
    { ortId, personId, dateiName, dateiGroesse, ...teil }: Partial<Message> & {
      text: string;
      ortId?: string;
      personId?: string;
      dateiName?: string;
      dateiGroesse?: number;
    },
    /** Wohin Fehler gehen; die Kamera zeigt sie in ihrem eigenen Fenster. */
    melden: ((text: string) => void) | undefined = onNotice
  ): Promise<boolean> => {
    /*
     * Ein Anhang gehört in die Datenbank, nicht nur in den Bildschirm.
     *
     * Bis zum 01.09.2026 landete er ausschließlich im Arbeitsspeicher:
     * nach dem nächsten Start war er weg, und in der Website tauchte er
     * nie auf. Gespeichert wird der Bezug (place_id, contact_user_id) —
     * die Karte baut die Oberfläche daraus.
     */
    let id = `m${Date.now()}`;
    // Kasten 4.3a: der Bezug aus dem Ziehen gilt auch für den Anhang.
    const anhangBezug = bezug && !bearbeitet ? bezug : null;
    let anhangOhneBezug = false;
    if (supabase && ichId) {
      try {
        /*
         * Im Unterthema einer Community fuehrt derselbe Weg ins Leere.
         *
         * `messages.chat_id` zeigt auf `chats`; eine Kanal-Kennung
         * steht dort nicht, und die Regel „Nachricht senden" verlangt
         * eine Mitgliedschaft in genau diesem Chat. Bis zum 04.09.2026
         * ging deshalb jeder Anhang im Kanal mit 42501 zurueck — der
         * Text nahm die richtige Abzweigung (kanalNachricht), der
         * Anhang nicht.
         */
        /*
         * Kasten 4.3a (Nachtrag 11.10.): wer gezogen hat und dann ein Foto,
         * einen Sticker oder einen Ort schickt, antwortet damit. Bis hierher
         * ging der Anhang ohne Bezug raus und die Leiste blieb stehen — die
         * Antwort verlor still ihren Anlass. Gleiche Weiche auf der Website
         * (anhangSenden → antwortAuf).
         */
        const anhang = {
          typ: teil.media ?? null,
          standortId: ortId ?? null,
          kontaktId: personId ?? null,
          dateiName: dateiName ?? null,
          dateiGroesse: dateiGroesse ?? null,
          antwortAuf: anhangBezug?.art === 'antwort' ? anhangBezug.nachricht.id : null,
          zitatVon: anhangBezug?.art === 'zitat' ? anhangBezug.nachricht.id : null,
        };
        /*
         * Ein Foto wird wirklich übertragen (22.12.2026) — im Zweierchat
         * verschlossen, sonst wie der Text. Dokumente seit dem 24.12.2026
         * ebenso, GIFs aus der Galerie und Sticker seit Kasten 7. Ein GIF aus
         * der Suche hat keine Datei: Seine Adresse steht im Text.
         */
        const data = (teil.media === 'file' || teil.media === 'gif') && teil.bildUri
          ? await Aktion.dokumentSenden(
              supabase, ichId, istKanal ? { kanalId: chat.id } : { chatId: chat.id },
              { uri: teil.bildUri, name: dateiName || teil.datei?.name || teil.text, groesse: dateiGroesse ?? (teil.datei?.groesse || null) }, teil.text,
              istKanal
                ? { antwortAuf: anhangBezug ? anhangBezug.nachricht.id : null }
                : { antwortAuf: anhang.antwortAuf, zitatVon: anhang.zitatVon },
              teil.media
            )
          : (teil.media === 'image' || teil.media === 'sticker') && teil.bildUri
          ? await Aktion.chatfotoSenden(
              supabase, ichId, istKanal ? { kanalId: chat.id } : { chatId: chat.id }, teil.bildUri, teil.text ?? '',
              istKanal
                ? { antwortAuf: anhangBezug ? anhangBezug.nachricht.id : null }
                : { antwortAuf: anhang.antwortAuf, zitatVon: anhang.zitatVon },
              // Ein Sticker liegt schon klein und ohne Aufnahmedaten in der Sammlung.
              teil.media === 'sticker', teil.media
            )
          : istKanal
          ? await Aktion.kanalNachricht(
              supabase, ichId, chat.id, teil.text ?? '',
              { ...anhang, antwortAuf: null, zitatVon: null },
              anhangBezug ? anhangBezug.nachricht.id : null
            )
          : await Aktion.nachrichtSenden(supabase, ichId, chat.id, teil.text ?? '', anhang);
        id = data.id;
        if (anhangBezug) {
          anhangOhneBezug = istKanal && !!(data as { ohneBezug?: boolean }).ohneBezug;
          if (anhangOhneBezug) onNotice?.(Chatblase.OHNE_BEZUG);
          setBezug(null);
        }
      } catch (e: any) {
        console.error('Anhang senden fehlgeschlagen:', e?.message ?? e);
        // Wie beim Text: an der Verschlüsselung gescheitert heißt ihr Satz.
        // Die Datenbank lehnt ab (blockiert, nicht mehr dabei): ihr englischer Satz hilft niemandem.
        melden?.(
          e?.code === '42501' ? 'Das ging nicht raus. In diesem Chat kannst du gerade nichts senden.'
            : e?.name === 'VerschluesselnFehler' ? e.message
            : teil.media === 'image' ? `Foto nicht gesendet: ${e?.message || 'Bitte erneut versuchen'}`
            : teil.media === 'sticker' ? `Sticker nicht gesendet: ${e?.message || 'Bitte erneut versuchen'}`
            : teil.media === 'gif' ? `GIF nicht gesendet: ${e?.message || 'Bitte erneut versuchen'}`
            : teil.media === 'file' ? `Datei nicht gesendet: ${e?.message || 'Bitte erneut versuchen'}`
            : 'Der Anhang ging nicht raus'
        );
        return false;
      }
      if (teil.media === 'image') onNotice?.('Foto gesendet');
      if (teil.media === 'file') onNotice?.('Datei gesendet');
    }

    const anhangKopf =
      anhangBezug && !anhangOhneBezug
        ? {
            id: anhangBezug.nachricht.id,
            text: anhangBezug.nachricht.text,
            autor:
              anhangBezug.nachricht.senderId === CURRENT_USER_ID
                ? 'Du'
                : alleNutzer[anhangBezug.nachricht.senderId]?.name ?? '',
          }
        : undefined;
    // Das Nachsehen kann die Nachricht schon gebracht haben, bevor das Senden zurückkam —
    // verschlüsselt und noch ohne Kuvert, also unlesbar. Der eigene Inhalt ersetzt sie.
    setMessages((prev) => prev.some((x) => x.id === id) ? prev.map((x) => (x.id === id ? { ...x, ...teil, kuvertFehlt: undefined } : x)) : [
      ...prev,
      {
        id,
        chatId: chat.id,
        senderId: CURRENT_USER_ID,
        time: nowTime(),
        ...teil,
        ...(dateiName ? { datei: { name: dateiName, groesse: dateiGroesse ?? 0 } } : {}),
        lokal: true,
        // Wie beim Text: im Unterthema wird ein Zitat als Antwort gezeigt.
        antwortAuf: anhangBezug && (anhangBezug.art === 'antwort' || istKanal) ? anhangKopf : undefined,
        zitat: anhangBezug?.art === 'zitat' && !istKanal ? anhangKopf : undefined,
      },
    ]);
    loslassen();
    scrollToEnd();
    return true;
  };

  /*
   * Kasten 28/6: Plus, Kamera und GIF/Sticker-Knopf antworten bei einem
   * gesperrten Chat mit demselben Satz — vorher stand er nur am Plus.
   */
  /*
   * Kasten 28/6.5: Ort aus `places` → Standortseite im Explorer (wie bisher);
   * frei gewaehlter Ort mit Koordinaten → Karte im Blatt.
   */
  const ortOeffnen = (ort: NonNullable<Message['standort']>) => {
    if (typeof ort.lat === 'number' && typeof ort.lng === 'number') {
      return setOrtAnsicht({ name: ort.name, adresse: ort.adresse, lat: ort.lat, lng: ort.lng });
    }
    onOpenStandort?.(ort.name);
  };

  /** Auch ein Anruf schreibt eine Zeile in den Chat und verbrauchte die eine freie Nachricht. */
  const anrufen = (art: 'audio' | 'video') =>
    ersteFrei ? onNotice?.('Schreib zuerst eine Nachricht') : onCall(art);

  const wennFrei = (weiter: () => void) => {
    if (!gesperrt && !wartet) return weiter();
    onNotice?.(
      blockiert
        ? 'Diese Person ist blockiert'
        : dmGesperrt
          ? `${chat.name} empfängt keine Nachrichten`
          : ersteFrei
            ? 'Vor der Annahme geht nur eine Textnachricht'
            : 'Warte, bis die Anfrage angenommen wurde'
    );
  };

  // Ohne Status keine Zeile: eine leere schob den Namen nach oben.
  const kopfStatus = istKanal
    ? ''
    : chat.isGroup
      ? `${((chat.memberIds?.length ?? 0) + 1).toLocaleString('de-DE')} Mitglieder`
      : praesenz;

  return (
    // Vollbild bis in die Ecken; Kopf- und Eingabezeile halten sich den Platz
    // fuer Notch und Home-Anzeige selbst frei.
    <View style={styles.container}>
      {verlauf.suche ? (
        <ChatSuchleiste suche={verlauf.suche} onMedien={istKanal ? onOpenMedien : undefined} />
      ) : (
      <View testID="chat-kopf" style={[styles.header, { paddingTop: insets.top + 9 }]}>
        <Druck testID="chat-zurueck" style={styles.headerBack} onPress={onBack} hitSlop={6} accessibilityLabel="Zurück">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
        <Druck onPress={onProfilbild} disabled={!onProfilbild} hitSlop={4} accessibilityRole="imagebutton" accessibilityLabel={`Profilbild von ${chat.name} vergrößern`} testID="chat-kopf-bild">
          <Avatar id={chat.userId ?? chat.id} name={chat.name} size={sizes.avatarSm} group={chat.isGroup} />
        </Druck>
        <Druck
          style={styles.headerBody}
          onPress={() => {
            if (kanalCommunity) {
              onOpenCommunity?.(kanalCommunity.id);
            } else if (!chat.isGroup && chat.userId) {
              if (onOpenChatInfo && communityChats.some((c) => c.id === chat.id)) onOpenChatInfo();
              else onOpenProfile(chat.userId);
            } else if (chat.isGroup && !istKanal) {
              // Kasten 28/7.9: Antippen öffnet die Gruppeninfo (wie die Kontaktinfo).
              // Ein Unterthema ist keine Gruppe — sein Kopf bleibt, wie er ist (11.1).
              onOpenGroupSettings?.(chat.id);
            }
          }}
          onLongPress={() => {
            if (chat.isGroup && !istKanal) {
              onOpenGroupSettings?.(chat.id);
            }
          }}
          delayLongPress={500}
          disabled={!chat.userId && !chat.isGroup}
          accessibilityLabel={kanalCommunity ? `# ${kanalName}, zur Community ${kanalCommunity.name}` : undefined}
        >
          {/* Gegengewicht zur Statuszeile, siehe headerBody. */}
          {!!kopfStatus && (
            <Text style={styles.headerGegen} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{'\u00A0'}</Text>
          )}
          <Text testID="chat-kopf-name" style={styles.headerName} numberOfLines={1}>
            {istKanal ? `# ${kanalName ?? ''}` : chat.name}
          </Text>
          {/* Unterthemen zeigen keine Community-/Mitglieder-/Präsenzzeile. */}
          {!istKanal && !!kopfStatus && (
            <Text testID="chat-kopf-status" style={[styles.headerStatus, chat.isGroup && styles.headerStatusMuted]} numberOfLines={1}>
              {kopfStatus}
            </Text>
          )}
        </Druck>
        {/* Ein Unterthema hat keine Infoseite; dort steht sonst „Suchen“. */}
        {istKanal && <Druck style={styles.headerAction} onPress={verlauf.sucheOeffnen}
          accessibilityRole="button" accessibilityLabel="Im Unterthema suchen" testID="chat-suche-auf">
          <Ionicons name="search-outline" size={21} color={colors.text2} />
        </Druck>}
        {istKanal && <Druck style={styles.headerAction} onPress={() => setFristOffen(true)}
          accessibilityRole="button" accessibilityLabel="Selbstlöschende Nachrichten">
          <Ionicons name="timer-outline" size={22} color={colors.text2} />
        </Druck>}
        <Druck
          style={styles.headerAction}
          onPress={() => anrufen('video')}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Videoanruf starten"
        >
          <Ionicons name="videocam-outline" size={22} color={colors.text2} />
        </Druck>
        <Druck
          style={styles.headerAction}
          onPress={() => anrufen('audio')}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel="Sprachanruf starten"
        >
          <Ionicons name="call-outline" size={20} color={colors.text2} />
        </Druck>
        {/* Leerraum, damit der Name wirklich in der Mitte des Kopfes steht —
            siehe headerAusgleich. */}
        <View style={styles.headerAusgleich} pointerEvents="none" />
      </View>
      )}
      {liveStandortMoeglich && chat.userId && ichId && (
        <LiveStandortChat
          key={`${ichId}:${chat.id}`}
          chatId={chat.id}
          empfaenger={chat.userId}
          name={chat.name}
          auswahlOffen={liveStandortAuswahl === chat.id}
          onAuswahlZu={() => { setLiveStandortAuswahl(null); setAnnahme(null); }}
          annehmen={anfrageAnnehmen}
          onNotice={onNotice}
        />
      )}


      {fristOffen && <NachrichtenfristSheet id={chat.id} kanal onClose={() => setFristOffen(false)} />}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
      >
        <View style={styles.messages}>
          <ChatHintergrundBild wert={hintergrund} />
          {!geladen && !messages.length && (
            <View style={[StyleSheet.absoluteFill as any, { zIndex: 1, alignItems: 'center', justifyContent: 'center' }]} pointerEvents="box-none" testID={ladefehler ? 'verlauf-fehler' : 'verlauf-laedt'}>
              {ladefehler ? (
                <Druck style={styles.davor} onPress={() => { setLadefehler(false); setLadeversuch((n) => n + 1); }} accessibilityRole="button" testID="verlauf-nochmal">
                  <Text style={[styles.davorText, { textAlign: 'center' }]}>{'Nachrichten konnten nicht geladen werden.\nErneut versuchen'}</Text>
                </Druck>
              ) : <ActivityIndicator color={colors.brand} accessibilityLabel="Nachrichten werden geladen" />}
            </View>
          )}
          <FlatList
            ref={listRef}
            style={styles.flex}
            contentContainerStyle={styles.messagesContent}
            data={gezeigt}
            renderItem={(z) => <View ref={(v) => verlauf.zeileMerken(z.item.id, v)} style={styles.zeile} collapsable={false}>{renderMessage(z)}</View>}
            keyExtractor={(item) => item.id}
            onContentSizeChange={() => { nachUnten(); nachsehen(); }}
            // Browser: Mit den üblichen 10 Zeilen je Schritt stand ein Verlauf mit 500 Nachrichten erst nach 2,6 s am Ende, so nach 1 s (OF Allein 25).
            maxToRenderPerBatch={Platform.OS === 'web' ? 30 : undefined}
            // Ältere Seiten kommen vorn dazu; was gerade zu sehen ist, bleibt stehen.
            maintainVisibleContentPosition={HALTEN}
            {...verlauf.liste}
            scrollEventThrottle={32}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              <>
              {verlauf.mehrDavor ? (
                <Druck style={styles.davor} onPress={() => void verlauf.davorLaden()} disabled={verlauf.laedt} accessibilityRole="button" testID="chat-aeltere">
                  {verlauf.laedt ? <ActivityIndicator size="small" color={colors.brand} /> : <Text style={styles.davorText}>Ältere Nachrichten laden</Text>}
                </Druck>
              ) : null}
              <View style={styles.dayDivider}>
                {/*
                  Stand hier immer "Heute" - auch wenn darunter jede Nachricht
                  "Gestern" trug. Jetzt aus der Zeitangabe der ersten Nachricht:
                  eine Uhrzeit heisst heute, alles andere steht selbst da.
                  Gleiche Regel auf der Website (paintMessages).
                */}
                <Text style={styles.dayDividerText}>{tagTrenner}</Text>
              </View>
              </>
            }
          />
        </View>

        {blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {chat.name} ist blockiert. Hebe die Blockierung im Profil auf, um wieder zu schreiben.
            </Text>
          </View>
        )}

        {dmGesperrt && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {chat.name} empfängt keine Nachrichten. Was hier steht, bleibt
              lesbar — schreiben kannst du nicht mehr.
            </Text>
          </View>
        )}

        {/*
          * Die drei Zustaende einer Chat-Anfrage.
          *
          * Hier stand bis zum 03.09.2026 ein Knopf „Annahme simulieren" — im
          * Chat des ABSENDERS. Er nahm die eigene Anfrage an. Wer
          * angeschrieben wurde, sah davon nichts und hatte keine Wahl.
          */}
        {chat.requestState === 'pending' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {nurMarkierung
                ? StoryRegeln.markierungAnfrageText(true, chat.name)
                : ersteFrei
                  ? `Schreib ${chat.name} eine erste Nachricht. Weitere sind möglich, sobald deine Anfrage angenommen ist.`
                  : `Deine Anfrage läuft noch. Weitere Nachrichten sind möglich, sobald ${chat.name} sie angenommen hat.`}
            </Text>
          </View>
        )}

        {chat.requestState === 'declined' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {chat.name} hat deine Anfrage abgelehnt. In diesem Chat kannst du
              nicht mehr schreiben.
            </Text>
          </View>
        )}

        {chat.requestState === 'incoming' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {nurMarkierung
                ? StoryRegeln.markierungAnfrageText(false, chat.name)
                : `${chat.name} möchte dir schreiben. Bis du entscheidest, bleibt es bei dieser einen Nachricht.`}
            </Text>
            <View style={styles.anfrageKnoepfe}>
              <Druck
                style={styles.anfrageBtn}
                onPress={() => onAnfrageEntscheiden?.(chat.id, true)}
              >
                <Text style={styles.anfrageBtnText}>Annehmen</Text>
              </Druck>
              <Druck
                style={[styles.anfrageBtn, styles.anfrageBtnAus]}
                onPress={() => onAnfrageEntscheiden?.(chat.id, false)}
              >
                <Text style={[styles.anfrageBtnText, styles.anfrageBtnTextAus]}>Ablehnen</Text>
              </Druck>
            </View>
          </View>
        )}

        {/*
          * Die Messenger-Anfrage (Feedback 21.09., Kasten 3).
          *
          * Fragen lässt sich erst, wenn beide hier geschrieben haben — „nach
          * etwas Austausch". Dieselbe Bedingung prüft Schema 57; hier steht
          * sie nur, damit kein Knopf erscheint, der dann abgewiesen wird.
          * Gleiche Leiste auf der Website (messengerLeiste).
          */}
        {!blockiert && !dmGesperrt && messengerAnfrageMoeglich &&
          (chat.messengerAnfrage ?? 'keine') === 'keine' &&
          messages.some((m) => m.senderId === CURRENT_USER_ID) &&
          messages.some((m) => m.senderId !== CURRENT_USER_ID && m.senderId === chat.userId) && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              Ihr schreibt euch unter Communitys. Möchtest du {chat.name} fragen,
              ob ihr in den Messenger wechselt?
            </Text>
            <View style={styles.anfrageKnoepfe}>
              <Druck style={styles.anfrageBtn} onPress={() => onMessengerAnfragen?.()}>
                <Text style={styles.anfrageBtnText}>Messenger-Anfrage senden</Text>
              </Druck>
            </View>
          </View>
        )}

        {chat.messengerAnfrage === 'gesendet' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              Deine Messenger-Anfrage an {chat.name} läuft. Bis zur Antwort
              schreibt ihr hier weiter.
            </Text>
          </View>
        )}

        {chat.messengerAnfrage === 'eingegangen' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {chat.name} möchte mit dir in den Messenger wechseln. Lehnst du ab,
              bleibt alles hier unter Communitys.
            </Text>
            <View style={styles.anfrageKnoepfe}>
              <Druck style={styles.anfrageBtn} onPress={() => onMessengerAntworten?.(true)}>
                <Text style={styles.anfrageBtnText}>Annehmen</Text>
              </Druck>
              <Druck
                style={[styles.anfrageBtn, styles.anfrageBtnAus]}
                onPress={() => onMessengerAntworten?.(false)}
              >
                <Text style={[styles.anfrageBtnText, styles.anfrageBtnTextAus]}>Ablehnen</Text>
              </Druck>
            </View>
          </View>
        )}

        {chat.messengerAnfrage === 'abgelehnt' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              {chat.name} bleibt lieber hier unter Communitys. Schreiben könnt
              ihr weiter wie bisher.
            </Text>
          </View>
        )}

        {chat.messengerAnfrage === 'angenommen' && !blockiert && (
          <View style={styles.anfrage}>
            <Text style={styles.anfrageText}>
              Ihr seid jetzt auch im Messenger verbunden.
            </Text>
            <View style={styles.anfrageKnoepfe}>
              <Druck style={styles.anfrageBtn} onPress={() => onZumMessenger?.()}>
                <Text style={styles.anfrageBtnText}>Zum Messenger</Text>
              </Druck>
            </View>
          </View>
        )}

        {/*
          * Worauf sich die naechste Nachricht bezieht — oder welche gerade
          * bearbeitet wird. Ohne diese Zeile tippt man in eine Eingabe, die
          * sich unsichtbar anders verhaelt als sonst.
          */}
        {(bezug || bearbeitet) && (
          <View style={styles.bezugLeiste}>
            <View style={styles.bezugBalken} />
            <View style={styles.bezugText}>
              <Text style={styles.bezugAutor}>
                {bearbeitet
                  ? 'Nachricht bearbeiten'
                  : bezug?.art === 'zitat'
                    ? 'Zitieren'
                    : 'Antworten'}
              </Text>
              <Text style={styles.bezugZeile} numberOfLines={1}>
                {ChatKarten.vorschau((bearbeitet ?? bezug?.nachricht)?.text) || (bearbeitet ?? bezug?.nachricht)?.text || 'Anhang'}
              </Text>
            </View>
            <Druck
              hitSlop={8}
              onPress={() => {
                if (bearbeitet) setDraft('');
                setBearbeitet(null);
                setBezug(null);
              }}
            >
              <Ionicons name="close" size={20} color={colors.text2} />
            </Druck>
          </View>
        )}

        {/*
          Kasten 8.2 (Henrik 28.09.2026): Push-to-Talk liegt nicht mehr auf
          der Home-Seite der Community, sondern im Unterthema (#). Nur fuer
          Mitglieder — die Regel „PTT senden" laesst nur sie zu. Die
          Wortmeldung geht an dieses Unterthema (channel_id); die Datenbank
          legt daraus die eine Zeile „Push to Talk" an (Schema 90).
        */}
        {pttVerlauf && (
          <PttVerlaufSheet
            sitzungId={pttVerlauf.id}
            zeitpunkt={pttVerlauf.zeitpunkt}
            onClose={() => setPttVerlauf(null)}
          />
        )}

        {kanalCommunity && (kanalCommunity.joined || kanalCommunity.eigen) && (
          <View style={styles.pttLeiste}>
            <PushToTalk
              communityId={kanalCommunity.id}
              kanalId={chat.id}
              onNotice={(t) => onNotice?.(t)}
              onGesendet={() => {
                if (!supabase || !ichId) return;
                ladeKanalNachrichten(supabase, ichId, chat.id)
                  .then((frisch) => setMessages((prev) => ChatAbgleich.nachrichtenAbgleichen(prev, frisch)))
                  .catch(() => {});
              }}
            />
          </View>
        )}

        {geplant.plaene.length ? (() => {
          const offen = geplant.plaene.filter((p) => p.grund).length;
          const n = geplant.plaene.length;
          return (
            <Druck style={styles.planLeiste} onPress={() => setPlanBlatt({ entwurf: null, id: '' })} accessibilityRole="button" testID="chat-geplant">
              <Ionicons name={offen ? 'alert-circle-outline' : 'time-outline'} size={18} color={offen ? colors.danger : colors.text2} />
              <Text style={[styles.planText, !!offen && { color: colors.danger }]} numberOfLines={1}>
                {offen ? (offen === 1 ? 'Geplante Nachricht nicht gesendet' : `${offen} geplante Nachrichten nicht gesendet`)
                  : n === 1 ? `Geplant: ${planzeitText(geplant.plaene[0].faellig)}` : `${n} geplante Nachrichten`}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.text3} />
            </Druck>
          );
        })() : null}

        <View style={[styles.composer, { paddingBottom: 8 + insets.bottom }]}>
          <Druck
            style={styles.composerIcon}
            onPress={() => wennFrei(() => setAnhangOffen(true))}
            hitSlop={4}
            accessibilityLabel="Anhang"
            testID="chat-anhang"
          >
            <Ionicons name="add" size={24} color={colors.text2} />
          </Druck>
          <View style={styles.composerField}>
            {/* Kasten 25.1: @ schlägt zuerst die Mitglieder dieses Chats bzw. der Community vor. */}
            <MarkierungsEingabe
              huelle={{ flex: 1 }}
              chatId={istKanal ? null : chat.id}
              kanalId={istKanal ? chat.id : null}
              style={styles.composerInput}
              value={draft}
              testID="chat-eingabe"
              onChangeText={setDraft}
              placeholder={
                blockiert
                  ? 'Blockiert'
                  : dmGesperrt
                    ? 'Empfängt keine Nachrichten'
                    : gesperrt
                      ? 'Warten auf Annahme …'
                      : 'Nachricht'
              }
              placeholderTextColor={colors.text3}
              editable={!gesperrt}
              multiline
              submitBehavior="newline"
              onKeyPress={Platform.OS === 'web' ? (e) => {
                const key = e.nativeEvent as typeof e.nativeEvent & KeyboardEvent;
                if (key.key !== 'Enter' || key.shiftKey || key.isComposing || key.keyCode === 229) return;
                e.preventDefault();
                if (!key.repeat && !gesperrt) void send();
              } : undefined}
              returnKeyType="default"
            />
            {/*
              Kasten 28/6.1: die Kamera sitzt nur noch hier, nicht mehr im
              Anhang-Blatt (WhatsApp-Vorbild). Sie oeffnet die eigene Kamera
              mit festem Ziel (`direktZu` → anhangSenden), die wirklich in die
              Datenbank schreibt — auch im Unterthema. Der alte Weg ueber
              `onCamera` (App.tsx, aufnahmeInChat) legte das Foto nur lokal
              an und meldete trotzdem „Foto gesendet".
            */}
            {/* Kasten 28/6.3 und Dezember-Kasten 7: Emojis | Sticker | GIF — Symbol innen rechts. */}
            <Druck
              style={styles.composerIcon}
              onPress={() => wennFrei(() => setGifStickerOffen(true))}
              hitSlop={4}
              accessibilityLabel="Emojis, Sticker und GIFs"
              testID="chat-sticker"
            >
              <Ionicons name="happy-outline" size={21} color={colors.text2} />
            </Druck>
            <Druck
              style={styles.composerIcon}
              onPress={() => wennFrei(() => setKameraAuf(true))}
              hitSlop={4}
              accessibilityLabel="Kamera"
              testID="chat-kamera"
            >
              <Ionicons name="camera-outline" size={21} color={colors.text2} />
            </Druck>
          </View>
          <Druck
            style={[styles.send, (!draft.trim() || gesperrt) && styles.sendDisabled]}
            onPress={send}
            onLongPress={planbar ? () => { haptic.light(); planenOeffnen(); } : undefined}
            accessibilityHint={planbar ? 'Lange drücken, um später zu senden' : undefined}
            disabled={!draft.trim() || gesperrt}
            accessibilityLabel="Senden"
            testID="chat-senden"
          >
            <Ionicons name="send" size={17} color={colors.white} />
          </Druck>
        </View>
      </KeyboardAvoidingView>

      <NachrichtSheet
        visible={!!gewaehlt}
        eigene={gewaehlt?.senderId === CURRENT_USER_ID}
        darfLoeschen={!!kanalCommunity?.eigen && !gewaehlt?.anruf && !gewaehlt?.pttSitzung}
        hinweis={!!gewaehlt?.hinweis}
        mitSticker={!!gewaehlt && gewaehlt.media === 'sticker' && !!gewaehlt.mediaUrl && gewaehlt.senderId !== CURRENT_USER_ID}
        fest={!!gewaehlt && (gewaehlt.media === 'sticker' || gewaehlt.media === 'gif' || (() => { const k = ChatKarten.ausText(gewaehlt.text); return k?.art === 'abstimmung' || (k?.art === 'ereignis' && k.abgesagt); })())}
        mitTermin={!!gewaehlt && !gewaehlt.media && !gewaehlt.zurueckgenommen && !!ChatKarten.ereignisAus(gewaehlt.text, gewaehlt.zeitpunkt)}
        markiert={!!gewaehlt && markierte.includes(gewaehlt.id)}
        reaktion={
          (gewaehlt?.reaktionen ?? []).find((r) => r.userId === CURRENT_USER_ID)?.emoji ?? null
        }
        onAktion={nachrichtAktion}
        onReaktion={reaktionSetzen}
        onClose={() => setGewaehlt(null)}
      />

      <MeldenSheet ziel={meldeZiel} onClose={() => setMeldeZiel(null)} />

      <WeiterleitenSheet
        visible={!!weiterleiten}
        chats={alleChats}
        ausserId={chat.id}
        // Der Stand der Liste kann alt sein; die Aktion fragt vor dem Senden noch einmal.
        gesperrtWeil={(c) =>
          c.requestState === 'declined' ? 'Anfrage abgelehnt'
            : c.requestState === 'pending' && weiterleiten?.media ? 'Vor der Annahme geht nur eine Textnachricht'
            : null}
        onClose={() => setWeiterleiten(null)}
        onWeiterleiten={async (chatIds) => {
          const m = weiterleiten;
          setWeiterleiten(null);
          if (!m) return;
          const e = await aktionen.nachrichtWeiterleiten(m.id, chatIds, istKanal);
          if (!e) return;
          const name = (id: string) => [...alleChats, ...communityChats].find((c) => c.id === id)?.name ?? 'Ein Chat';
          onNotice?.([
            ...(e.gesendet.length ? [`An ${e.gesendet.length} ${e.gesendet.length === 1 ? 'Chat' : 'Chats'} weitergeleitet`] : []),
            ...e.abgelehnt.map((a) => `Nicht an ${name(a.chatId)}: ${a.grund}`),
          ].join('. '));
        }}
      />

      <AnhangSheet
        visible={anhangOffen}
        contacts={contacts}
        ausserId={chat.userId}
        // Kasten 28/6.6: „Standort anfragen" richtet sich an eine Person —
        // in Unterthema UND Gruppe gibt es kein Gegenueber (vorher stand er in
        // Gruppen und antwortete nur „In einer Gruppe geht das nicht").
        // Gleiche Regel in web/public/app.js (zielChat).
        // Annehmen startet die Live-Freigabe, darum gibt es beides nur zusammen (Kasten 6).
        ohne={liveStandortMoeglich ? [] : ['standortAnfragen']}
        onKarte={(art) => setFormular({ art })}
        onPlanen={planbar ? planenOeffnen : undefined}
        onClose={() => setAnhangOffen(false)}
        onLiveStandort={liveStandortMoeglich ? () => setLiveStandortAuswahl(chat.id) : undefined}
        onStandortAnfragen={async () => {
          if (!supabase || !ichId) return onNotice?.('Dafür musst du angemeldet sein');
          try {
            await Aktion.standortAnfragen(supabase, ichId, chat.id);
            onNotice?.(`Standort bei ${chat.name} angefragt`);
          } catch (e: any) {
            onNotice?.(satzVon(e, 'Die Anfrage kam nicht an'));
          }
        }}
        onAnhang={anhangSenden}
        onNotice={(text) => onNotice?.(text)}
      />

      {planBlatt ? (
        <GeplantSheet
          entwurf={planBlatt.entwurf}
          plaene={geplant.plaene}
          hinweis={bezug ? 'Der Bezug auf die andere Nachricht wird nicht mitgeplant.' : undefined}
          onSpeichern={planSpeichern}
          onLoeschen={planLoeschen}
          onClose={() => setPlanBlatt(null)}
        />
      ) : null}

      {formular ? (
        <KarteErstellenSheet
          art={formular.art}
          vorlage={formular.vorlage}
          aendern={!!formular.aendert}
          onClose={() => setFormular(null)}
          onFertig={async (text) => {
            let grund: string | null = null;
            if (formular.aendert) grund = await ereignisSpeichern(formular.aendert, text);
            else if (!(await anhangSenden({ text }, (satz) => { grund = satz; }))) grund ??= 'Das ging nicht raus. Bitte erneut versuchen.';
            if (grund === null) setFormular(null);
            return grund;
          }}
        />
      ) : null}

      {absagen ? (
        <EinstellungSheet
          titel="Ereignis absagen?"
          info="Alle im Chat sehen die Absage. Sie lässt sich nicht zurücknehmen."
          fehler={absageFehler}
          knopf="Ereignis absagen"
          onKnopf={async () => {
            const karte = ChatKarten.ausText(absagen.text);
            if (karte?.art !== 'ereignis') return setAbsagen(null);
            const grund = await ereignisSpeichern(absagen, ChatKarten.ereignisAlsText({ ...karte, abgesagt: true }));
            if (grund) return setAbsageFehler(grund);
            setAbsagen(null);
          }}
          onClose={() => setAbsagen(null)}
        />
      ) : null}

      {(() => {
        const m = wer ? messages.find((x) => x.id === wer) : undefined;
        const karte = m && !m.zurueckgenommen ? ChatKarten.ausText(m.text) : null;
        return karte ? <WerSheet karte={karte} stimmen={karten.stand.stimmen[m!.id]} nameVon={nameVon} onClose={() => setWer(null)} /> : null;
      })()}

      {stelle ? (
        <StelleSheet
          stelle={stelle}
          onClose={() => setStelle(null)}
          onAnrufen={() => {
            if (stelle.art !== 'telefon') return;
            setStelle(null);
            Linking.openURL(`tel:${stelle.nummer}`).catch(() => onNotice?.('Auf diesem Gerät lässt sich nicht telefonieren'));
          }}
          onKontakt={onKontaktAnlegen && stelle.art === 'telefon' ? () => { setStelle(null); onKontaktAnlegen(stelle.nummer); } : undefined}
          onEreignis={gesperrt || wartet ? undefined : () => {
            if (stelle.art !== 'termin') return;
            setStelle(null);
            setFormular({ art: 'ereignis', vorlage: { name: '', beginn: stelle.beginn, ende: stelle.ende } });
          }}
          onKopieren={() => {
            setStelle(null);
            Clipboard.setStringAsync(stelle.art === 'telefon' ? stelle.nummer : stelle.text)
              .then(() => onNotice?.('Kopiert'), () => onNotice?.('Kopieren ging nicht'));
          }}
        />
      ) : null}

      <StandortAnsicht ort={ortAnsicht} onClose={() => setOrtAnsicht(null)} />

      <GifStickerSheet
        visible={gifStickerOffen}
        onClose={() => setGifStickerOffen(false)}
        client={supabase}
        ichId={ichId}
        onEmoji={(zeichen) => setDraft((d) => d + zeichen)}
        onAnhang={anhangSenden}
      />

      {/*
        Die eigene Kamera aus dem Eingabefeld heraus (bis Kasten 28/6.1 aus
        dem Anhang-Blatt).

        `direktZu` heisst: das Ziel steht fest. Wer im Chat auf "Foto
        aufnehmen" tippt, hat gerade gesagt, wohin die Aufnahme soll — die
        Frage "Was moechtest du damit machen" danach waere eine Rueckfrage
        nach etwas Gesagtem.
      */}
      <Modal
        visible={kameraAuf}
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => { kameraZurueck.current?.(); }}
      >
        <CameraScreen
          onClose={() => setKameraAuf(false)}
          nurFoto
          imFenster
          // Kasten 9.10: Das Fenster schließt erst, wenn das Foto angekommen ist.
          direktZu={async (uri, _sekunden, melden) => {
            const gesendet = await anhangSenden({ text: 'Foto', media: 'image', bildUri: uri }, melden);
            if (gesendet) setKameraAuf(false);
            return gesendet;
          }}
          onNotice={(text) => onNotice?.(text)}
        />
        {/* Kasten 21: Vollbild-Fenster — Farbfilter-Fläche als letztes Kind. */}
        <FarbfilterSchicht />
      </Modal>

      <DateiAnsicht datei={dokument} onZu={() => setDokument(null)} />

      {/*
        Das Vollformat (Henrik 7.9.). Ein Bild steht ganz da — `contain`, nicht
        `cover`: beschnitten waere es nicht mehr das Vollformat. Ein Video
        laeuft sofort und mit Ton; wer es nur kurz ansehen will, tippt auf das
        Kreuz, und der Verlauf steht unveraendert darunter.
      */}
      <Modal
        visible={!!vollbild}
        animationType="fade"
        transparent={false}
        statusBarTranslucent
        onRequestClose={() => setVollbild(null)}
      >
        <View style={styles.vollbild}>
          {vollbild ? (
            <Videoflaeche
              id={vollbild.id}
              quelle={vollbild.uri}
              laeuft={istVideo(vollbild.uri)}
              stumm={false}
              schleife
              fuellen="contain"
              dunkel
              style={styles.vollbildFlaeche}
            />
          ) : null}
          <Druck
            style={[styles.vollbildZu, { top: insets.top + spacing.sm }]}
            onPress={() => setVollbild(null)}
          >
            <Ionicons name="close" size={24} color={colors.white} />
          </Druck>
        </View>
        {/* Kasten 21: Vollbild-Fenster — Farbfilter-Fläche als letztes Kind. */}
        <FarbfilterSchicht />
      </Modal>
    </View>
  );
};

const styles = themenStyles((colors) => ({
  bubbleSticker: { backgroundColor: 'transparent', paddingHorizontal: 0, paddingVertical: 0, shadowOpacity: 0, elevation: 0, ...(Platform.OS === 'web' ? { boxShadow: 'none' } : null) },
  sticker: { fontSize: 54, lineHeight: 62 },
  stickerBild: { width: 150, height: 150, overflow: 'hidden' },
  stickerFlaeche: { width: 150, height: 150 },
  datei: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dateiSymbol: {
    width: 38,
    height: 38,
    borderRadius: radius.md,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Feste Mindestbreite: Mit `flex: 1` allein fiel der Name in der Blase auf 0 zusammen.
  dateiText: { flexShrink: 1, minWidth: 150 },
  dateiName: { ...typography.name, color: colors.text },
  dateiGroesse: { ...typography.tiny, color: colors.text3 },

  /* --- Nachrichten-Werkzeuge, Handbuch-Abgleich 01.09.2026 --- */
  weiter: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  weiterText: { ...typography.tiny, color: colors.text3, fontStyle: 'italic' },
  bezug: { flexDirection: 'row', gap: spacing.sm, marginBottom: 5 },
  /* Kasten 4: der Bezug in der Blase als abgesetzte, antippbare Flaeche. */
  bezugInBlase: {
    paddingVertical: 5,
    paddingRight: 8,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  bezugInBlaseOut: { backgroundColor: 'rgba(0,0,0,0.07)' },
  bubbleHervor: { borderWidth: 2, borderColor: colors.brand },
  bezugBalken: { width: 3, borderRadius: 2, backgroundColor: colors.brand },
  bezugText: { flex: 1 },
  bezugAutor: { ...typography.tiny, color: colors.brand },
  planLeiste: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.lg, backgroundColor: colors.surface2 },
  planText: { flex: 1, ...typography.small, color: colors.text2 },
  bezugZeile: { ...typography.small, color: colors.text2 },
  zitat: {
    borderLeftWidth: 3,
    borderLeftColor: colors.border,
    paddingLeft: spacing.sm,
    marginBottom: 5,
  },
  zitatAutor: { ...typography.tiny, color: colors.text3 },
  zitatText: { ...typography.small, color: colors.text2, fontStyle: 'italic' },
  zurueck: { ...typography.message, color: colors.text3, fontStyle: 'italic' },
  reaktionen: { flexDirection: 'row', gap: 4, marginTop: 5 },
  reaktion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.surface3,
  },
  reaktionEmoji: { fontSize: 13 },
  reaktionZahl: { ...typography.tiny, color: colors.text2 },
  bezugLeiste: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface2,
  },

  anfrage: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface3,
    gap: spacing.sm,
  },
  anfrageText: { color: colors.text2, ...typography.small },
  anfrageBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.brand,
  },
  anfrageBtnText: { color: colors.white, fontSize: 13, fontWeight: '600' },
  anfrageKnoepfe: { flexDirection: 'row', gap: spacing.sm },
  // Ablehnen ist die stille Wahl: gleich gross, aber ohne Signalfarbe.
  anfrageBtnAus: { backgroundColor: colors.surface3 },
  anfrageBtnTextAus: { color: colors.text },

  container: { flex: 1, backgroundColor: colors.surface },
  flex: { flex: 1 },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerBack: { width: 30, alignItems: 'center' },
  /*
   * Henrik, 07.09.2026: "Name im Chat-Header nicht zentriert."
   *
   * Zentriert wird nicht im Rest-Platz, sondern im ganzen Kopf. Das geht nur,
   * wenn links und rechts gleich viel steht: links Zurueck (30) und Avatar
   * (sizes.avatarSm) mit den zwei Zwischenraeumen, rechts die zwei
   * Knoepfe (2 x 34) plus ein Ausgleich. Ohne den Ausgleich sitzt der Name
   * sichtbar zu weit rechts — und "fast mittig" sieht schlechter aus als
   * ehrlich linksbuendig.
   */
  /*
   * Senkrecht (Messenger-Feedback 23.12., Kasten 1.4): in der Mitte des Kopfes
   * steht der NAME, nicht der Block aus Name und Status. Darum steht über dem
   * Namen eine leere Zeile, so hoch wie die Statuszeile darunter; sie wächst
   * mit der Schriftgröße mit. Der negative Rand hält den Kopf dabei flach.
   */
  headerBody: { flex: 1, minWidth: 0, alignItems: 'center', marginVertical: -5 },
  headerName: { color: colors.text, textAlign: 'center', ...typography.name },
  headerStatus: { marginTop: 1, color: colors.success, textAlign: 'center', ...typography.small },
  headerGegen: { marginBottom: 1, ...typography.small },
  headerStatusMuted: { color: colors.text3 },
  headerAction: { width: 34, alignItems: 'center' },
  davor: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.lg },
  davorText: { ...typography.small, fontWeight: '600', color: colors.brand },
  /* 30 + 11 (Abstand) + Avatar − 2 x 34 = der Rest, der rechts fehlt. */
  headerAusgleich: { width: Math.max(0, 30 + 11 + sizes.avatarSm - 68) },

  messages: { flex: 1, backgroundColor: colors.surface2 },
  messagesContent: { padding: 14, paddingBottom: spacing.sm },
  // Abstand in der Zeile, nicht als gap: Den kennt die Höhenrechnung der Liste nicht. Bei 500 Nachrichten fehlten ihr
  // bis zu 1500 Punkte, und im Browser pendelte sie dann zwischen Mitte und Ende, ohne eine Zeile im Bild (28.12.2026).
  zeile: { paddingTop: 3 },

  /* Der Anrufeintrag steht mittig zwischen den Blasen — siehe renderMessage. */
  anruf: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginVertical: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.surface3,
  },
  anrufText: { color: colors.text2, ...typography.small },
  /* Kasten 8.5: die Zeile „Push to Talk" — mittig wie der Anrufeintrag, aber antippbar. */
  pttZeile: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginVertical: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface3,
  },
  pttZeileText: { color: colors.text, ...typography.small, fontWeight: '600' },
  /* Kasten 8.2: Push-to-Talk ueber der Eingabezeile im Unterthema. */
  pttLeiste: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  anrufVerpasst: { color: colors.danger },

  /* Kasten 16: die Karte einer Story-Markierung — mittig, keine Blase. */
  hinweisKarte: {
    alignSelf: 'center',
    alignItems: 'center',
    gap: 6,
    marginVertical: 6,
    padding: spacing.sm,
    maxWidth: 260,
    borderRadius: radius.lg,
    backgroundColor: colors.surface3,
  },
  hinweisKopf: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  hinweisSatz: { flexShrink: 1, color: colors.text, ...typography.small, fontWeight: '600', textAlign: 'center' },
  hinweisVorschau: { position: 'relative' },
  hinweisBild: { width: 120, height: 200, borderRadius: radius.md, overflow: 'hidden' },
  // Mittig auf dem 120×200-Standbild (40er Kreis).
  hinweisPlay: {
    position: 'absolute',
    top: 80,
    left: 40,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  hinweisWeg: { color: colors.text3, ...typography.small, fontStyle: 'italic' },
  hinweisZeit: { color: colors.text3, ...typography.tiny },

  dayDivider: { alignSelf: 'center', marginBottom: 10 },
  dayDividerText: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface3,
    color: colors.text2,
    fontSize: 11.5,
    fontWeight: '600',
    overflow: 'hidden',
  },

  // Kasten 28/11.3: Zeile um Blase + Profilbild (nur Unterthema/Community-Gruppe).
  ohneBildZeile: { width: '100%' },
  bildZeile: { width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'flex-start', gap: 6 },
  bildZeileOut: { justifyContent: 'flex-end' },
  blasenBildPlatz: { width: Chatblase.PROFILBILD_GROESSE, height: Chatblase.PROFILBILD_GROESSE, marginBottom: 2 },
  bubbleInBildZeile: { alignSelf: 'flex-end', flexShrink: 1 },
  bubble: { maxWidth: '76%', paddingHorizontal: 12, paddingTop: 8, paddingBottom: 7, borderRadius: 18 },
  /*
   * Kein Rahmen mehr, sondern ein weicher Schatten: die Blase liegt dann auf
   * dem grauen Grund statt als Karte darin zu stecken. Ein 1px-Rahmen um jede
   * einzelne Nachricht macht einen Verlauf unruhig.
   */
  bubbleIn: {
    alignSelf: 'flex-start',
    backgroundColor: colors.bubbleIn,
    borderBottomLeftRadius: 6,
    ...shadow.sm,
  },
  bubbleOut: {
    alignSelf: 'flex-end',
    backgroundColor: colors.bubbleOut,
    borderBottomRightRadius: 6,
    ...shadow.sm,
  },
  sender: { marginBottom: 2, color: colors.brand, fontSize: 12.5, fontWeight: '700' },
  messageText: { color: colors.text, ...typography.message, lineHeight: 20 },
  messageTextOut: { color: colors.bubbleOutText },
  // Auf der eigenen (farbigen) Blase: Link in Blasenschrift, unterstrichen.
  markierungOut: { color: colors.bubbleOutText, textDecorationLine: 'underline' },
  media: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: 6 },
  mediaText: { color: colors.text2, ...typography.preview },
  anhangBild: { width: 210, height: 150, borderRadius: 12, marginBottom: 4 },
  // E16-10: Platzhalter für nicht automatisch geladene Anhänge — gleiche Fläche wie das Bild.
  anhangZurueck: {
    width: 210, minHeight: 150, borderRadius: 12, marginBottom: 4, padding: 10, gap: 4,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface3, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
  },
  anhangZurueckTitel: { ...typography.body, fontWeight: '600', color: colors.text },
  anhangZurueckKnopf: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  anhangZurueckLaden: { ...typography.small, fontWeight: '600', color: colors.brand },
  anhangZurueckGrund: { ...typography.small, fontWeight: '400', color: colors.text3, textAlign: 'center' },
  ortKarte: { width: 210, borderRadius: 12, overflow: 'hidden', marginBottom: 4, backgroundColor: 'rgba(0,0,0,0.05)' },
  /* Der Wiedergabeknopf liegt auf der Vorschau — siehe renderMessage. */
  anhangPlay: {
    position: 'absolute',
    top: 55,
    left: 85,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  vollbild: { flex: 1, backgroundColor: colors.black },
  vollbildFlaeche: { flex: 1 },
  vollbildZu: {
    position: 'absolute',
    right: spacing.md,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  ortBild: { height: 96, backgroundColor: colors.surface2 },
  ortNadel: { position: 'absolute', transform: [{ translateX: -11 }, { translateY: -22 }] },
  ortName: { ...typography.small, fontWeight: '600', color: colors.text, paddingHorizontal: 10, paddingTop: 7 },
  ortSub: { ...typography.tiny, color: colors.text2, paddingHorizontal: 10, paddingBottom: 8, paddingTop: 1 },
  kontaktKarte: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    width: 210,
    padding: 8,
    marginBottom: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.05)',
  },
  kontaktText: { flex: 1, minWidth: 0 },
  kontaktName: { ...typography.small, fontWeight: '600', color: colors.text },
  kontaktHandle: { ...typography.tiny, color: colors.text2, marginTop: 2 },
  /*
   * Die Karte fuer einen geteilten Beitrag (Henrik 7.9.): oben der Beitrag in
   * derselben Groesse wie jeder andere Anhang, darunter eine Zeile mit Autor
   * und Titel. Vorher war es umgekehrt — Text mit einem 42px-Kaestchen davor.
   */
  /* Kasten 7 (28.09.): die Karte eines geteilten Beitrags — volle Blasenbreite. */
  bubbleKarte: { paddingHorizontal: 4, paddingTop: 4 },
  geteiltKarte: {
    width: 248,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    marginBottom: 4,
  },
  geteiltKopf: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
  geteiltAutor: { flex: 1, ...typography.small, fontWeight: '600', color: colors.text },
  geteiltBildRahmen: { width: 248, height: 310, backgroundColor: colors.surface3 },
  geteiltBild: { width: 248, height: 310 },
  geteiltVideoZeichen: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  geteiltText: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 10, gap: 3 },
  geteiltTitel: { ...typography.small, fontWeight: '700', color: colors.text },
  geteiltBeschreibung: { ...typography.small, color: colors.text2 },
  /* Nachtrag 11.10. (7.6): Weg-Karte in Kartenform, nicht als Fehlerzeile. */
  geteiltWeg: {
    width: 248,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    marginBottom: 4,
  },
  geteiltWegKonto: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8 },
  geteiltWegFlaeche: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 26,
    paddingHorizontal: 16,
    backgroundColor: colors.surface3,
  },
  geteiltWegSymbol: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  geteiltWegText: { ...typography.small, fontWeight: '600', color: colors.text2, textAlign: 'center' },
  geteiltWegGrund: { ...typography.small, color: colors.text3, textAlign: 'center' },
  bubbleFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 2 },
  time: { color: colors.text3, ...typography.tiny },
  timeOut: { color: colors.bubbleOutMeta },
  // AR-04: auffällig, aber in der Fußzeile — die Nachricht bleibt lesbar.
  nichtPruefbar: { color: colors.danger, fontWeight: '700' as const },

  typing: { paddingVertical: 10 },
  typingText: { color: colors.text3, ...typography.preview, fontStyle: 'italic' },

  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  composerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  composerField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.xl,
    backgroundColor: colors.surface3,
    paddingLeft: 14,
    paddingRight: 2,
  },
  composerInput: {
    flex: 1,
    maxHeight: 108,
    paddingVertical: 10,
    color: colors.text,
    ...typography.body,
  },
  send: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: { opacity: 0.4 },
  storyContainer: { position: 'relative', marginBottom: 4 },
  storyBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  storyBadgeText: { color: colors.white, ...typography.tiny, fontWeight: '600' },
  // Der Text unter der Story-Vorschau, nicht daneben. Ein Herz steht damit
  // gross unter dem Bild, auf das es sich bezieht.
  storyText: { marginTop: 6 },
}));
