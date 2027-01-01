import { neueChatnachrichten, chatHinweisfilter, hinweisAn } from '../gemeinsam/mitteilungseinstellungen';
import type { MitteilungsBereich as HinweisBereich } from '../gemeinsam/mitteilungseinstellungen';
import { nachrichtTon } from './lib/toene';
import { mitteilungVibrieren } from './lib/haptics';
import React, { useEffect, useLayoutEffect, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, StatusBar, StyleSheet, View } from 'react-native';
import { Modal } from './components/SperrModal';
import { BrowserRahmen } from './components/BrowserRahmen';
import { browserTab, browserZiel, browserZielEntfernen, useBrowserNavigation } from './lib/browserNavigation';
import { useBrowserTasten } from './lib/browserTasten';
import { webApi } from './lib/webApi';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AuthContext, AuthProvider } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SupabaseProvider, useSupabase } from './contexts/SupabaseContext';
import { DatenProvider } from './contexts/DatenContext';
import { EinstellungenProvider, useEinstellungen } from './contexts/EinstellungenContext';
import { RepostProvider } from './contexts/RepostContext';
import { ProfilProvider, useProfil } from './contexts/ProfilContext';
import { SpendenwegProvider } from './contexts/SpendenwegContext';
import { FarbfilterProvider, FarbfilterRahmen } from './components/Farbfilter';
import { ActionSheet } from './components/ActionSheet';
import { BeitragOptionenSheet, OptionenBeitrag } from './components/BeitragOptionenSheet';
import { AddContactSheet } from './components/AddContactSheet';
import { ErstellenSheet, ErstellenPunkt } from './components/ErstellenSheet';
import { FormularFeld, FormularSheet } from './components/FormularSheet';
import { MitteilungenSheet } from './components/MitteilungenSheet';
import { profilOeffnerSetzen } from './lib/markierung';
import { NewGroupSheet } from './components/NewGroupSheet';
import { TeilenBereich, TeilenSheet, TeilenZiel } from './components/TeilenSheet';
import { useAktionen } from './lib/useAktionen';
import { storyBearbeiten } from './lib/aktionen';
import { kommentarOrt, ladeCommunityZuUnterthema, ladeEinstellungen, ladeMitteilungen } from './lib/daten';
import { KontoWechsel } from './components/KontoWechsel';
import { KontoFreigabe } from './components/KontoFreigabe';
import { ZweiFaktorSperre } from './components/ZweiFaktorSperre';
import { Bildschirmsperre } from './components/Bildschirmsperre';
import { NeueBedingungen } from './components/NeueBedingungen';
import { TabBar } from './components/TabBar';
import { INSEL_ABSTAND, INSEL_HOEHE, TopSwitcher } from './components/TopSwitcher';
import { KarussellEditor } from './components/KarussellEditor';
import { medienEditorZurueck } from './components/MedienEditor';
import { BILD_NEUTRAL, neueId, type EntwurfMedium } from './lib/medienBearbeitung';
import { UploadAnzeige } from './components/UploadAnzeige';
import { Toast, useMeldung } from './components/Toast';
import { CaptchaHost } from './components/CaptchaHost';
import { BildschirmzeitSperre } from './components/BildschirmzeitSperre';
import { BildschirmzeitProvider, useBildschirmzeit } from './contexts/BildschirmzeitContext';
import { KartenStandortProvider } from './contexts/KartenStandortContext';
import { Bildschirmzeit } from './lib/bildschirmzeit';
import { tonModusSetzen } from './lib/tonModus';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AreaKey, NAV, SubKey, areaOf, defaultSub } from './constants/navigation';
import { LoginScreen } from './screens/LoginScreen';
import { ChatListScreen } from './screens/messenger/ChatListScreen';
import { ChatListeScreen, ChatUnterseite } from './screens/messenger/ChatListeScreen';
import { ChatSpeicherScreen } from './screens/messenger/ChatSpeicherScreen';
import { ChatsperreTor } from './components/ChatEntsperren';
import { istOffen, oeffnen as chatEntsperrt, offeneChats, schliessen as chatsSchliessen, useSchlossStand, useSchlossWaechter } from './lib/chatschloss';
import { useFotosSichern } from './lib/fotosSichern';
import { nachLeeren } from './lib/chatverlauf';
import { stummSetzen, wortfilterText } from './lib/aktionen';
import { HilfeBlatt } from './components/HilfeKarte';
import { EinladungVorschau } from './components/EinladungVorschau';
import type { StummDauer } from '../gemeinsam/chateinstellungen';
import type { Sprungbitte } from './lib/useChatVerlauf';
import { ChatDetailScreen } from './screens/messenger/ChatDetailScreen';
import { ContactsScreen } from './screens/messenger/ContactsScreen';
import { ContactProfileScreen } from './screens/messenger/ContactProfileScreen';
import { GroupSettingsScreen } from './screens/messenger/GroupSettingsScreen';
import { FriendMapScreen } from './screens/messenger/FriendMapScreen';
import { AvatarViewerScreen } from './screens/AvatarViewerScreen';
import { MessengerProfileScreen } from './screens/messenger/MessengerProfileScreen';
import { StoryViewerScreen } from './screens/messenger/StoryViewerScreen';
import { StoryEditorScreen, StoryFertig } from './screens/messenger/StoryEditorScreen';
import { StoryContext, StoryWert } from './contexts/StoryContext';
import { InsightViewerScreen } from './screens/messenger/InsightViewerScreen';
import { CameraScreen, kameraBelegt, kameraZurueck } from './screens/messenger/CameraScreen';
import { CallScreen } from './screens/messenger/CallScreen';
import { CommunitiesScreen } from './screens/communities/CommunitiesScreen';
import { CommunityChatsScreen } from './screens/communities/CommunityChatsScreen';
import { CommunityDetailScreen } from './screens/communities/CommunityDetailScreen';
import { ErstellenScreen } from './screens/communities/ErstellenScreen';
import { CommunityProfileScreen } from './screens/communities/CommunityProfileScreen';
import { CommunitySearchScreen } from './screens/communities/CommunitySearchScreen';
import { CommunityNeuerChatScreen } from './screens/communities/CommunityNeuerChatScreen';
import { VideoFeedScreen } from './screens/video/VideoFeedScreen';
import { LandscapeVideosScreen } from './screens/videos/LandscapeVideosScreen';
import { ClipPlayerScreen } from './screens/videos/ClipPlayerScreen';
import { ExplorerScreen, ExplorerZiel } from './screens/videos/ExplorerScreen';
import { LivestreamScreen } from './screens/videos/LivestreamScreen';
import { ProfilTab, VideoProfileScreen } from './screens/videos/VideoProfileScreen';
import * as Rueckkehr from './lib/rueckkehr';
import type { KameraMedium } from './lib/kameraRegeln';
import { ansichtSchluessel, chatInKette, kette, naechsteAnsicht, ohneChats, zurueckVor, type EinstellungenMerkzettel, type Merkzettel } from './lib/rueckweg';
import type { FeedMerkzettel } from './lib/rueckweg';
import { ohneMarkierung } from './lib/storyMarkierung';
import { ProfilbildKopf, ProfilbildSheet, WeitereEinstellungenHinweis } from './components/ProfilbildWahl';
import { VideoSearchScreen } from './screens/videos/VideoSearchScreen';
import { HomeFeedScreen } from './screens/home/HomeFeedScreen';
import { SettingsScreen, type VideoProfilListe } from './screens/profile/SettingsScreen';
import { ProfilBearbeitenScreen } from './screens/profile/ProfilBearbeitenScreen';
import { ProfilbildScreen } from './screens/profile/ProfilbildScreen';
import { UserProfileScreen } from './screens/profile/UserProfileScreen';
import { FollowersScreen } from './screens/profile/FollowersScreen';
import { FollowingScreen } from './screens/profile/FollowingScreen';
import { useFarbthema, colors, themenStyles } from './constants/design';
import { KontaktBildBereich } from './contexts/KontaktBildContext';
import { useDaten } from './contexts/DatenContext';
import { Chat, Community, Contact, Message, MitteilungsBereich, MitteilungsZiel, Post, Story, Unterthema, Video } from './types';
// UMD wie in ExplorerScreen: die Prüfläufe laden App-Code als blob:-Modul.
const SoundStellen = require('../gemeinsam/soundstellen') as typeof import('../gemeinsam/soundstellen');
const KiKennzeichnung = require('../gemeinsam/kikennzeichnung') as typeof import('../gemeinsam/kikennzeichnung');
const StoryRegeln = require('../gemeinsam/story') as typeof import('../gemeinsam/story');
const Spende = require('../gemeinsam/spende') as typeof import('../gemeinsam/spende');
// Kasten 27: Chatliste mit dem frischen Stand zusammenlegen — gemeinsam mit der Website.
const ChatAbgleich = require('../gemeinsam/chatabgleich') as typeof import('../gemeinsam/chatabgleich');
const ChatRegeln = require('../gemeinsam/chateinstellungen') as typeof import('../gemeinsam/chateinstellungen');
// Kästen 28/9 und 15: Beitreten oder Anfrage, Meldung danach (Schema 97).
const Hilfe = require('../gemeinsam/hilfe') as typeof import('../gemeinsam/hilfe');
const Beitritt = require('../gemeinsam/beitritt') as typeof import('../gemeinsam/beitritt');

type OverlayArt =
  /** `springeZu`: an dieser Nachricht öffnen (Kasten 3, Dezember 2026). */
  | { kind: 'chat'; chat: Chat; extra?: Message[]; kanalCommunity?: Community; springeZu?: Sprungbitte }
  /** Medien, Sterne oder Suche eines Chats. */
  | { kind: 'chatListe'; chat: Chat; liste: ChatUnterseite; kanalCommunity?: Community }
  /**
   * `liste`: durch welche Storys geblättert wird. Aus der Leiste ist es die
   * ganze Leiste, von einem Ring am Profilbild nur diese Person (Kasten 11.1).
   */
  | {
      kind: 'story';
      story: Story;
      liste?: Story[];
      bereich?: 'messenger' | 'videos';
    }
  /** Kasten 11.6: die Aufnahme bearbeiten, bevor sie Story wird. */
  | { kind: 'storyEditor'; uri: string; mediaTyp: 'image' | 'video'; filter?: string; stand?: StoryFertig['overlays']; bereich: 'messenger' | 'videos';
      /** Eine gepostete Story ändern: ihre Kennung und der geladene Stand (Schema 194). */
      aendern?: { id: string; stand?: string } }
  /**
   * variant entscheidet, welches Profil gezeigt wird: im Messenger das
   * Kontaktprofil (Nummer, Medien, Blockieren), sonst das oeffentliche
   * Profil mit Beitraegen.
   */
  | {
      kind: 'profile';
      userId: string;
      variant: 'kontakt' | 'oeffentlich';
      versatz?: number;
    }
  /** Kasten 28/7.9: Gruppeninfo mit Mitgliederliste. */
  | { kind: 'gruppe'; chat: Chat }
  | { kind: 'contacts' }
  /**
   * `zielChat` gesetzt heißt: die Kamera kam aus einem Chat. Dann steht das
   * Ziel schon fest und die Aufnahme geht ohne Rückfrage dorthin — wer aus
   * einem Chat die Kamera aufmacht, will das Bild diesem Chat schicken.
   */
  /**
   * `zielBeitrag` gesetzt heißt: die Kamera kam aus dem Erstellen-Menü. Die
   * Aufnahme geht danach ins Beschreibungs-Formular, nicht in einen Chat.
   */
  | {
      kind: 'camera';
      zielChat?: Chat;
      zielStory?: boolean;
      zielBeitrag?: 'post' | 'reels' | 'landscape';
    }
  | {
      kind: 'call';
      userId?: string;
      gruppenName?: string;
      teilnehmer?: string[];
      art: 'audio' | 'video';
      /** Kasten 5.2: der Chat bzw. das Unterthema, in dem der Anruf vermerkt wird. */
      chatId?: string;
      kanalId?: string;
    }
  | { kind: 'livestream' }
  /* Die offenen Insights einer Person ansehen — Handbuch-Abgleich 01.09.2026. */
  | { kind: 'insights'; userId: string }
  | { kind: 'explorer'; ziel: ExplorerZiel }
  | { kind: 'clip'; clipId: string; kommentar?: string }
  /**
   * Die Seite einer Community — Prototyp-Frame "CH + Kanal". Vorher fuehrte
   * eine Community direkt in einen Gruppenchat; die Seite dazwischen gab es
   * in der App gar nicht.
   */
  /*
   * `optionen` oeffnet das Mehr-Menue gleich mit. Nur der Pruefschalter
   * setzt das — sonst kaeme man an ein Blatt, das erst hinter zwei Tipps
   * liegt, in keinem Bild vorbei. Genau so ist die feste Follower-Liste
   * jahrelang unbemerkt geblieben.
   */
  | { kind: 'community'; communityId: string; optionen?: boolean; mitglieder?: boolean }
  /** Kasten 28/12: Chat-Einstellungen eines Einzelchats unter Communitys. */
  | { kind: 'communityChatInfo'; chat: Chat }
  /** Kasten 28/14: das Plus unter Communitys → Chats — ein Profil suchen und anschreiben. */
  | { kind: 'neuerCommunityChat' }
  | { kind: 'avatarViewer'; userId: string; name: string; gruppe?: boolean }
  | { kind: 'followers'; userId: string }
  | { kind: 'following'; userId: string }
  | { kind: 'profilBearbeiten' }
  | { kind: 'profilbild' };

/**
 * Messenger-Feedback 23.12., Kasten 1: jede Vollbildansicht kennt ihren
 * Rückweg. Eingetragen wird er zentral in `setOverlay` (lib/rueckweg.ts) —
 * wer eine Ansicht öffnet, muss nichts dafür tun.
 */
interface OverlayRueckweg {
  zurueck?: Overlay;
  merk?: Merkzettel;
}
type Overlay = (OverlayArt & OverlayRueckweg) | null;

/** Wohin der Zurück-Pfeil an einem einzeln geöffneten Beitrag oder Reel führt. */
interface BeitragDavor {
  area: AreaKey;
  sub: SubKey;
  overlay: Overlay;
  beitrag: string | null;
  davor: BeitragDavor | null;
  /** Der Zurück-Pfeil der Einstellungen, wenn man von dort kam. */
  settingsVon: AreaKey | null;
  settingsNur: string | null;
  settingsListe: string | null;
  feed: Record<string, FeedMerkzettel>;
  sucheVon: VideoProfilListe | null;
}

/** Wie viele Beiträge vor diesem offen waren — derselbe Beitrag kann zweimal vorkommen. */
const beitragTiefe = (b: BeitragDavor | null): number => {
  let n = 0;
  for (let o = b; o; o = o.davor) n += 1;
  return n;
};

/** Woran der Browserverlauf eine Ansicht wiedererkennt. */
const ansichtNr = (overlay: Overlay, beitrag: string | null, davor: BeitragDavor | null) =>
  overlay ? `#${overlay.merk?.nr}` : beitrag ? `${beitrag}@${beitragTiefe(davor)}` : '';

type Sheet = 'new' | 'group' | 'contact' | 'konto' | 'mitteilungen' | 'erstellen' | null;

/** Ein offenes Formular-Blatt aus dem Erstellen-Menü. */
interface Formular {
  title: string;
  felder: FormularFeld[];
  knopf: string;
  /** Was schon in den Feldern steht, wenn das Blatt aufgeht. */
  vorbelegung?: Record<string, string>;
  absenden: (werte: Record<string, string>) => string | null | Promise<string | null>;
  /** Was über den Feldern steht (Profilbild in „Profil bearbeiten"). */
  kopf?: React.ReactNode;
  /** Meldet jeden Stand der Felder (siehe FormularSheet). */
  onWerte?: (werte: Record<string, string>) => void;
  /** Wenn das Blatt geschlossen wird, auch nach dem Speichern. */
  onZu?: () => void;
  /** Beitrag aus der Kamera: Abbrechen führt zu den gewählten Medien zurück. */
  entwurf?: boolean;
  /** Tastatur erst beim Antippen (siehe FormularSheet). */
  ohneFokus?: boolean;
  /** Was unter den Feldern steht (Hinweis auf die Einstellungen, Kasten 1.3). */
  unten?: React.ReactNode;
}

const now = () => new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

const Shell = ({ setNotice }: { setNotice: (text: string | null) => void }) => {
  const isDark = useFarbthema();
  const { logout, user } = useContext(AuthContext);
  const insets = useSafeAreaInsets();

  /*
   * Nach einem Kontowechsel dort weitermachen, wo gewechselt wurde
   * (Kasten 12.4, Begründung in lib/rueckkehr.ts). Ohne gemerkte Stelle
   * beginnt die App wie bisher im Messenger.
   */
  const [rueckkehr] = useState(() => Rueckkehr.abholen(user?.id));
  useEffect(() => Rueckkehr.vergessen(), []);

  // Jeder Bereich merkt sich seinen zuletzt offenen Unterpunkt — genau wie im
  // Prototyp, wo die obere Leiste zum Bereich gehoert.
  const [instantSprung, setInstantSprung] = useState<string | null>(null);
  useEffect(() => setInstantSprung(null), [user?.id]);
  const [tabBeimStart] = useState(() => browserTab() ?? rueckkehr);
  const [area, setArea] = useState<AreaKey>(tabBeimStart?.area ?? 'messenger');
  const [subs, setSubs] = useState<Record<AreaKey, SubKey>>(() =>
    tabBeimStart ? { ...defaultSub, [tabBeimStart.area]: tabBeimStart.sub } : defaultSub
  );
  /*
   * Der Reiter im eigenen Video-Profil (Posts, Reposts, Markiert,
   * Gespeichert) — Kasten 12.1.
   *
   * Henrik am 21.09.2026: der Tab „merkt sich nicht", wenn man einen Beitrag
   * öffnet und wieder schließt. Der Reiter lag im Profil selbst; ein Beitrag
   * aus dem Raster öffnet aber den Feed, das Profil wurde abgebaut und fing
   * wieder bei „Posts" an. Jetzt liegt er hier und überlebt den Umweg.
   *
   * Zurück auf „Posts" geht er nur, wenn man das Profil über die obere oder
   * untere Leiste verlässt — auch dann, wenn man zwischendurch in einem
   * Beitrag aus dem Profil war (`profilBeitragOffen`).
   */
  const [profilTab, setProfilTab] = useState<ProfilTab>('grid');
  /** Blatt „Profilbild" beim Antippen des eigenen Bilds (Kasten 12.5). */
  const [profilbildWahl, setProfilbildWahl] = useState(false);
  const profilBeitragOffen = useRef(false);
  const profilVerlassen = () => {
    setProfilTab('grid');
    profilBeitragOffen.current = false;
  };
  const [overlay, setOverlayStand] = useState<Overlay>(null);
  /*
   * Kasten 1 (23.12.2026): eine neue Ansicht legt sich auf die offene, der
   * Zurück-Pfeil führt einen Schritt zurück. `null` schließt alles. Eine
   * Funktion ändert nur den Stand, ohne einen Schritt zu machen.
   */
  const setOverlay = useCallback(
    (next: Overlay | ((prev: Overlay) => Overlay)) =>
      setOverlayStand((prev) => (typeof next === 'function' ? next(prev) : naechsteAnsicht(prev, next))),
    []
  );
  /** Verlassene Gruppen und gelöschte Chats: der Rückweg überspringt sie. */
  const verlasseneChats = useRef(new Set<string>());
  /** Ein Zurück-Pfeil hat den Bereich gewechselt (siehe browserNavigation.web). */
  const zurueckGemeint = useRef(false);
  const [sheet, setSheet] = useState<Sheet>(null);
  /** Aus einer Chatnachricht angetippt; füllt „Kontakt hinzufügen“ vor. */
  const [kontaktNummer, setKontaktNummer] = useState<string>();
  /*
   * Chats, Kontakte und Storys liegen in der Schale, damit eine Aenderung an
   * einer Stelle ueberall ankommt. Ihr Ausgangsstand kommt aus der Datenbank.
   */
  const daten = useDaten();
  // Alles, was die App in die Datenbank schreibt, laeuft hierueber.
  const aktion = useAktionen(setNotice);
  const [chats, setChats] = useState<Chat[]>([]);
  /*
   * Der Chat, dessen Optionen-Blatt offen ist. Auf der Website gibt es das
   * Blatt seit jeher (chatOptionen in web/public/app.js); in der App fuehrte
   * langes Druecken auf einen Chat bis zum 01.09.2026 ins Leere, und
   * Archivieren, Als gelesen markieren und Chat loeschen gab es gar nicht.
   */
  const [chatOptionen, setChatOptionen] = useState<Chat | null>(null);
  const [stummFrage, setStummFrage] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  /*
   * Der Videos-Bereich hat seit dem 07.09.2026 seine eigene Storyleiste:
   * dort stehen die gefolgten Profile, im Messenger die Kontakte. Beide
   * Listen koennen dieselbe Story enthalten — wer jemanden kennt UND ihm
   * folgt, sieht sie zweimal. Deshalb fasst `storysAendern` immer beide an;
   * sonst waere eine Story im einen Bereich gesehen und im anderen nicht.
   */
  const [storiesVideos, setStoriesVideos] = useState<Story[]>([]);
  /*
   * Kasten 11.1: alle lesbaren Storys, die unter Videos stehen — auch von
   * Profilen, denen man nicht folgt. Daraus kommt der Ring am Beitrag, im
   * Kurzformat, in der Suche und in den Kommentaren. Die Leiste bleibt bei
   * den gefolgten (storiesVideos).
   */
  const [storiesVideosAlle, setStoriesVideosAlle] = useState<Story[]>([]);
  const storysAendern = (f: (prev: Story[]) => Story[]) => {
    setStories(f);
    setStoriesVideos(f);
    setStoriesVideosAlle(f);
  };

  // Vor dem Zeichnen: sonst steht kurz „Noch keine Chats“ da, obwohl welche geladen sind.
  useLayoutEffect(() => {
    if (!daten.geladen) return;
    setChats([...daten.chats, ...daten.archivierteChats]);
    setContacts(daten.contacts);
    setStories(daten.stories);
    setStoriesVideos(daten.storiesVideos);
    setStoriesVideosAlle(daten.storiesVideosAlle);
  }, [daten.geladen]);

  /*
   * Kasten 2.1: nach 24 Stunden verschwindet eine Story auch dann, wenn die App
   * die ganze Zeit offen ist. Die Uhr steht auf dem nächsten Ablauf; im
   * Hintergrund ruht sie, deshalb räumt auch die Rückkehr auf.
   */
  useEffect(() => {
    const raeumen = () => storysAendern((prev) => StoryRegeln.laufende(prev, 'me') as Story[]);
    const enden = [...stories, ...storiesVideos, ...storiesVideosAlle].map((s) => Date.parse(s.bis ?? '')).filter(Number.isFinite);
    // setTimeout trägt höchstens rund 24,8 Tage; darüber feuerte es sofort.
    const uhr = enden.length ? setTimeout(raeumen, Math.min(Math.max(Math.min(...enden) - Date.now(), 0) + 50, 2 ** 31 - 1)) : undefined;
    const horcher = AppState.addEventListener('change', (z) => { if (z === 'active') raeumen(); });
    return () => {
      clearTimeout(uhr);
      horcher.remove();
    };
  }, [stories, storiesVideos, storiesVideosAlle]);

  /*
   * Nach jedem Neuladen: was in der Datenbank neu ist, kommt dazu.
   *
   * Die beiden Listen oben werden nur beim ersten Laden übernommen, damit
   * vorweggenommene Änderungen nicht überschrieben werden. Eine angenommene
   * Messenger-Anfrage (Schema 57) legt aber Chat und Kontakt in der
   * Datenbank an — ohne das hier stünden sie erst nach einem Neustart da.
   *
   * Kasten 27 (06.10.2026): bei den Chats kamen bis hierher NUR neue dazu.
   * Vorschau, Uhrzeit und Ungelesen eines vorhandenen Chats blieben auf dem
   * Stand des App-Starts — auch nach dem Herunterziehen. Schrieb A „cxv",
   * stand bei B weiter A's vorherige Nachricht in der Liste. Jetzt gewinnt
   * bei diesen Feldern die Datenbank; die eigenen Schalter (archiviert,
   * stumm …) bleiben lokal, siehe gemeinsam/chatabgleich.js.
   */
  useEffect(() => {
    if (!daten.geladen) return;
    setChats((prev) => ChatAbgleich.chatlisteAbgleichen(prev, [...daten.chats, ...daten.archivierteChats]));
    setContacts((prev) => {
      const neu = daten.contacts.filter((c) => !prev.some((p) => p.id === c.id));
      return neu.length ? [...prev, ...neu] : prev;
    });
  }, [daten.chats, daten.archivierteChats, daten.contacts]);

  // Die drei Knoepfe oben rechts im eigenen Profil gehoeren zu genau einem
  // Bereich - Videos oder Communitys. Beide haben eigene Mitteilungen und ein
  // eigenes Erstellen-Menue, so wie im Prototyp.
  const [profilBereich, setProfilBereich] = useState<MitteilungsBereich>('videos');
  const [karussellStart,setKarussellStart]=useState<EntwurfMedium[]|null>(null);
  /** OF Allein 16: Medien und Eingaben des offenen Beitragsformulars; Abbrechen führt zu ihnen zurück. */
  const beitragEntwurf = useRef<{ medien: EntwurfMedium[] | null; werte: Record<string, string>; aus: string }>({ medien: null, werte: {}, aus: '' });
  const [formular, setFormular] = useState<Formular | null>(null);
  const [hilfeBlatt, setHilfeBlatt] = useState(false);
  // Beim Kontowechsel bleibt diese Oberfläche in der App stehen; ein offener Entwurf gehört dem vorigen Konto.
  useEffect(() => {
    beitragEntwurf.current = { medien: null, werte: {}, aus: '' };
    setKarussellStart(null);
    setFormular((f) => (f?.entwurf ? null : f));
  }, [user?.id]);
  // Kästen 28/10.2 und 16: Community bzw. Unterthema erstellen (eigene Seite).
  const [erstellen, setErstellen] = useState<
    { art: 'community' } | { art: 'unterthema'; communityId: string } | null
  >(null);
  /** Abschnitt, bei dem die Einstellungen aufgehen sollen. */
  const [profilSucheVon, setProfilSucheVon] = useState<VideoProfilListe | null>(null);
  const [profilListeZurueck, setProfilListeZurueck] = useState<VideoProfilListe | null>(null);
  const [settingsSprung, setSettingsSprung] = useState<string | null>(null);
  /** Bereich, von dem man zu den Settings kam (messenger/videos/communities). */
  const [settingsNur, setSettingsNur] = useState<string | null>(null);
  const [settingsListe, setSettingsListe] = useState<string | null>(null);
  const [settingsVonBereich, setSettingsVonBereich] = useState<AreaKey | null>(null);
  // Kasten M23-1: wo man in den Einstellungen stand, bevor ein Beitrag oder Chat aufging.
  const settingsMerk = useRef<Record<string, EinstellungenMerkzettel>>({});
  const [teilenZiel, setTeilenZiel] = useState<TeilenZiel | null>(null);
  /*
   * Der Beitrag, bei dem der Feed aufgehen soll — gesetzt von einer Kachel im
   * Profil oder einem Treffer aus der Suche. Der Feed loescht ihn wieder,
   * sobald er dort ist; sonst spraenge er bei jedem Neubau zurueck.
   */
  const [startBeitrag, setStartBeitrag] = useState<string | null>(null);
  const [einzelZiel,setEinzelZiel]=useState<string|null>(null);
  /** Kasten M23-1: Stelle in Home-Feed und Reels, getrennt je gezielt geöffnetem Beitrag. */
  const feedMerk = useRef<Record<string, FeedMerkzettel>>({});
  const feedZettel = (feed: 'home' | 'portrait') => (feedMerk.current[`${feed}:${einzelZiel ?? ''}`] ??= {});
  // Kasten 1.3: Beiträge und Reels leben in ihren Feeds, nicht als
  // Vollbildansicht — der Rückweg dorthin, wo man herkam, steht hier.
  const [beitragDavor, setBeitragDavor] = useState<BeitragDavor | null>(null);
  // Nachtrag 4.3: Kommentar aus einer Mitteilung — das Blatt öffnet sich dort.
  const [startKommentar, setStartKommentar] = useState<{ beitrag: string; kommentar: string } | null>(null);
  const { supabase: sbClient } = useSupabase();
  /** Aufnahme aus der Kamera, die auf die Wahl eines Chats wartet. */
  const [aufnahmeFuerChat, setAufnahmeFuerChat] = useState<string | null>(null);
  /*
   * Kasten 9 (24.12.2026): Die Aufnahme der Kamera liegt hier, weil
   * Story-Bearbeitung und Formular die Kamera abbauen. Wer dort abbricht,
   * findet sie wieder. `fuer` nennt die Kamera, zu der sie gehört.
   */
  const [kameraMedium, setKameraMediumStand] = useState<{ fuer: string; medium: KameraMedium } | null>(null);
  const kameraMediumRef = useRef(kameraMedium);
  /** Die Kamera, aus der das offene Beitragsformular aufging; für den Browserverlauf ist es dieselbe Ansicht. */
  const [beitragKamera, setBeitragKamera] = useState<Overlay | null>(null);
  const formularSendet = useRef(false);
  /** Gescheiterte Storys: kommen einzeln wieder, sobald keine neuere Aufnahme offen ist und keine läuft. */
  const [offeneStorys, setOffeneStorys] = useState<(() => void)[]>([]);
  /** Wer eine Aufnahme schon hat: Nach einem Teilerfolg bekommt sie niemand doppelt. */
  const zugestellt = useRef(new WeakMap<KameraMedium, string[]>());
  const setKameraMedium = (fuer: string, medium: KameraMedium | null) => {
    kameraMediumRef.current = medium ? { fuer, medium } : null;
    setKameraMediumStand(kameraMediumRef.current);
  };
  /*
   * Weitergeleitete Beitraege. Sie muessen die Shell ueberleben: der Chat
   * baut seine Nachrichten beim Oeffnen neu auf, ein Beitrag, den man vorher
   * geteilt hat, waere sonst wieder weg.
   */
  const [extraNachrichten, setExtraNachrichten] = useState<Record<string, Message[]>>({});
  const profil = useProfil();

  const sub = subs[area];
  const { pttMitteilungenErgaenzen, communityMerken } = profil;
  const profilCommunities = useRef(profil.communities);
  profilCommunities.current = profil.communities;
  const eigenId = user?.id;
  const aktuelleAnmeldung = useRef(eigenId);
  aktuelleAnmeldung.current = eigenId;
  const pttGlockeSichtbar = area === 'communities' && sub === 'profile' && !overlay
    && (!sheet || sheet === 'mitteilungen');

  const { einstellungen } = useEinstellungen();
  const hinweisWerte = useRef(einstellungen);
  hinweisWerte.current = einstellungen;
  const pttGlocke = useRef(pttGlockeSichtbar);
  pttGlocke.current = pttGlockeSichtbar;

  const mitteilungHinweisen = useCallback((bereich: HinweisBereich) => {
    const werte = hinweisWerte.current;
    if (!werte || AppState.currentState !== 'active') return;
    // E16-8 (Q33): in einer Ruhezeit weder Vibration noch Ton.
    if (hinweisAn(werte, 'vibration', bereich)) void mitteilungVibrieren();
    if (hinweisAn(werte, 'toene', bereich)) void nachrichtTon(true);
  }, []);

  const chatSignal = useMemo(() => chatHinweisfilter(), [eigenId]);
  const chatHinweise = useRef<{ konto: string; chats: Chat[]; communityChats: Chat[] } | null>(null);
  useEffect(() => {
    if (!eigenId || daten.ichId !== eigenId || !daten.geladen) return;
    const vorher = chatHinweise.current;
    chatHinweise.current = { konto: eigenId, chats: daten.chats, communityChats: daten.communityChats };
    const werte = hinweisWerte.current;
    if (!werte || vorher?.konto !== eigenId) return;
    const neue = (bereich: HinweisBereich, alt: Chat[], neu: Chat[]) =>
      // profil statt daten: Umschalten im Story-Menü wirkt sofort, daten zieht erst beim Laden nach (Kasten 2.10).
      neueChatnachrichten(alt, neu, eigenId, werte, bereich,
        neu.flatMap((c) => (c.letzteNachricht?.absender && profil.istStumm(c.letzteNachricht.absender) ? [c.letzteNachricht.absender] : [])))
        .map((hinweis) => chatSignal('chat', hinweis)).includes(true);
    if (neue('messenger', vorher.chats, daten.chats)) mitteilungHinweisen('messenger');
    if (neue('communities', vorher.communityChats, daten.communityChats)) mitteilungHinweisen('communities');
  }, [daten.chats, daten.communityChats, daten.ichId, daten.geladen, profil.istStumm, eigenId, chatSignal, mitteilungHinweisen]);

  // Mitteilungen bleiben bei geschlossener App serverseitig verfügbar.
  // Im Vordergrund fragen wir kompakt nach neuen Einträgen für beide Glocken.
  useEffect(() => {
    if (!sbClient || !eigenId) return;
    let aktiv = true;
    let laeuft = false;
    let seit: string | undefined;
    let anfangsstandGelesen = false;
    let zuletzt = 0;
    const gesehen = new Map<string, string>();
    const kanalIds = new Set<string>();
    const laden = async () => {
      if (laeuft || AppState.currentState !== 'active') return;
      laeuft = true;
      zuletzt = Date.now();
      try {
        const liste = await ladeMitteilungen(sbClient, eigenId, { seit });
        if (!aktiv) return;
        const bereiche = new Set<HinweisBereich>();
        for (const { id, art, ziel, bereich, gelesen, userId, zeitpunkt } of liste) {
          if (anfangsstandGelesen && !gesehen.has(id) && !gelesen && (bereich === 'videos' || bereich === 'communities')) {
            if (art !== 'mention' || ziel.art !== 'chat' || !userId || !zeitpunkt) {
              bereiche.add(bereich);
            } else {
              const stand = chatHinweise.current;
              const chat = stand?.communityChats.find((c) => c.id === ziel.id) ?? stand?.chats.find((c) => c.id === ziel.id);
              if (!chat?.mitteilungenAus && chatSignal('glocke', { chatId: ziel.id, absender: userId, zeit: zeitpunkt })) {
                bereiche.add(bereich);
              }
            }
          }
          if (zeitpunkt) gesehen.set(id, new Date(zeitpunkt).toISOString());
        }
        // Nur Einträge außerhalb des überlappenden Abfragefensters vergessen.
        // Einträge im Fenster können beim nächsten Abruf erneut auftauchen.
        if (liste[0]?.zeitpunkt) {
          const fensterbeginn = new Date(Date.parse(liste[0].zeitpunkt) - 30000).toISOString();
          if (!seit || fensterbeginn > seit) seit = fensterbeginn;
        }
        for (const [id, zeitpunkt] of gesehen) {
          if (seit && zeitpunkt < seit) gesehen.delete(id);
        }
        anfangsstandGelesen = true;
        pttMitteilungenErgaenzen(liste);
        bereiche.forEach(mitteilungHinweisen);

        for (const { ziel } of liste) {
          if (ziel.art !== 'channel' || kanalIds.has(ziel.id)) continue;
          const imBestand = profilCommunities.current.some((c) => (c.unterthemen ?? []).some((u) => u.id === ziel.id));
          const community = imBestand ? null : await ladeCommunityZuUnterthema(sbClient, eigenId, ziel.id);
          if (!aktiv) return;
          kanalIds.add(ziel.id);
          if (community) {
            for (const u of community.unterthemen ?? []) kanalIds.add(u.id);
            communityMerken(community, true);
          }
        }
      } catch (e: any) {
        if (aktiv) console.warn('Mitteilungen nachladen fehlgeschlagen:', e?.message ?? e);
      } finally {
        laeuft = false;
      }
    };
    void laden();
    const uhr = setInterval(() => {
      if (pttGlocke.current || Date.now() - zuletzt >= 15000) void laden();
    }, 5000);
    const horcher = AppState.addEventListener('change', (z) => {
      if (z === 'active') void laden();
    });
    return () => {
      aktiv = false;
      clearInterval(uhr);
      horcher.remove();
    };
  }, [sbClient, eigenId, pttMitteilungenErgaenzen, communityMerken, chatSignal, mitteilungHinweisen]);

  const setSub = (next: SubKey) => {setProfilSucheVon(null);setBeitragDavor(null); feedMerk.current = {};setEinzelZiel(null);setStartBeitrag(null);setSubs((prev) => ({ ...prev, [area]: next }));};

  /*
   * Bereichswechsel unten: jeder Bereich faengt auf seiner Hauptseite an.
   *
   * Vorher merkte sich jeder Bereich seinen zuletzt offenen Unterpunkt. Wer
   * den Messenger auf der Kamera verlassen hatte, stand beim naechsten Mal
   * wieder in der Kamera statt in der Chatliste. Erneutes Tippen auf den
   * bereits offenen Bereich springt ebenfalls zurueck - so wie in jeder App
   * mit unterer Leiste.
   */
  const wechsleBereich = (next: AreaKey) => {
    setProfilSucheVon(null);
    setBeitragDavor(null); feedMerk.current = {};
    setEinzelZiel(null);setStartBeitrag(null);
    // Untere Leiste verlässt das Video-Profil (oder den Beitrag daraus): Reiter zurück.
    if (area === 'videos' && (subs.videos === 'profile' || profilBeitragOffen.current)) profilVerlassen();
    setArea(next);
    setSubs((prev) => ({ ...prev, [next]: defaultSub[next] }));
    /*
     * Und die Einstellungen faengt wieder oben an.
     *
     * Henrik am 07.09.2026: „danach normaler Einstellungen-Eintritt soll
     * Standardseite laden (aktuell manchmal noch alter Messenger-Screen)."
     * Der Grund: wer ueber „Profil → Einstellungen" hereinkam, setzte
     * `settingsVonBereich` und `settingsSprung`. Verliess er die
     * Einstellungen dann nicht ueber den Zurueck-Pfeil, sondern unten ueber
     * die Leiste, blieben beide stehen — beim naechsten Mal sprang es wieder
     * zum Messenger-Abschnitt und der Pfeil stand da, der nirgends hinfuehrt.
     */
    settingsMerk.current = {};
    setSettingsNur(null);
    setSettingsListe(null);
    if (next === 'settings') {
      setSettingsSprung(null);
      setSettingsVonBereich(null);
    }
  };

  /*
   * Prüf-Schalter: beim Start auf einen bestimmten Bildschirm springen.
   *
   * Warum es das gibt: die rund 108 Prüfungen des Projekts laufen alle gegen
   * die Website. Für die App gab es nur `tsc` und den Metro-Bau — beide sagen
   * nichts darüber, wie ein Bildschirm aussieht. Genau deshalb ist am
   * 26.08.2026 ein falscher Avatar in der Story-Leiste durchgerutscht.
   *
   * `tools/app-bilder.js` schreibt hier einen Bereich hinein, startet die App
   * neu und legt ein Bild ab. Ohne diesen Schalter käme man im Simulator nie
   * über den ersten Bildschirm hinaus, weil sich ein Tippen von außen nicht
   * auslösen lässt.
   *
   * Format:  bereich/unterpunkt[#überlagerung:parameter]
   *
   *   messenger/chats                         die Chatliste
   *   messenger/chats#chat:Anna Schmidt        ein offener Chat darin
   *   videos/profile#profil:Anna Schmidt       ein fremdes Profil
   *
   * Angegeben wird der NAME, nicht die Kennung. Kennungen vergibt die
   * Datenbank beim Anlegen; die frueheren festen Werte (c1, u1, s1, q1, k1)
   * gab es nach dem Umzug nach Supabase nicht mehr. Die Ueberlagerung ging
   * dann still nicht auf, und `npm run mac:bilder` legte fuer acht
   * Detailbildschirme in Wahrheit das Bild der Einstiegsseite ab.
   *
   * Der Teil hinter der Raute kam später dazu: die vierzehn Bereiche allein
   * decken keinen einzigen Detailbildschirm ab. Ein Chat, ein Story-Betrachter
   * und ein fremdes Profil sind aber genau die Bildschirme, auf denen ein
   * Nutzer die meiste Zeit verbringt — und die einzigen, für die es bis dahin
   * kein Bild gab. Ein Fehler an einer Sprechblase wäre nie aufgefallen.
   *
   * `__DEV__` ist in einem veröffentlichten Build false — der Schalter
   * existiert dort also nicht, und der Schlüssel wird nie gelesen.
   */
  /*
   * Erst laufen lassen, wenn die Daten da sind.
   *
   * Vorher hing der Effekt an [] und lief einmal beim Aufbau - da war
   * `daten` noch leer, und jede Ueberlagerung fiel durch, weil sie ihren
   * Chat, ihre Story oder ihr Profil nicht fand.
   */
  const pruefbildGesetzt = useRef(false);
  // Wahr, sobald der Bildschirm ueber den Pruefschalter aufgemacht wurde.
  // Der Story-Betrachter blaettert dann nicht von selbst weiter.
  const [pruefStandbild, setPruefStandbild] = useState(false);
  // Der Bereich, dessen Sichtbarkeits-Blatt in den Einstellungen aufgehen
  // soll — "settings#sicht:story". Ebenfalls nur fuer die Pruefbilder.
  const [pruefSicht, setPruefSicht] = useState<string | null>(null);
  // Dasselbe fuer die Listen der Einstellungen — "settings#liste:kommentiert".
  // „Meine Kommentare" kam sonst in keinem Pruefbild vor.
  const [pruefListe, setPruefListe] = useState<string | null>(null);
  /*
   * Das Auswahlfenster der Kartenansichten (Standard/Satellit/Gelaende).
   * Es liegt in der Karte selbst, und die ist eine WebView — von aussen ist
   * im Simulator nichts anzutippen. Ohne diesen Schalter kaeme das Fenster
   * in keinem Bild vor. Aufruf: `messenger/friendmap#karte:stile`.
   */
  const [pruefKarteStile, setPruefKarteStile] = useState(false);
  useEffect(() => {
    if (!__DEV__ || pruefbildGesetzt.current) return;
    if (daten.chats.length === 0 && Object.keys(daten.users).length === 0) return;
    pruefbildGesetzt.current = true;
    AsyncStorage.getItem('all-media.pruefbild')
      .then((roh) => {
        if (!roh) return;
        const [pfad, ueberlagerung] = roh.split('#');
        const [zielArea, zielSub] = pfad.split('/') as [AreaKey, SubKey | undefined];
        if (!NAV.some((a) => a.key === zielArea)) return;
        setArea(zielArea);
        if (zielSub) setSubs((prev) => ({ ...prev, [zielArea]: zielSub }));
        if (ueberlagerung) {
          setPruefStandbild(true);
          pruefUeberlagerung(ueberlagerung);
        }
      })
      .catch(() => {
        // Kein Schalter gesetzt oder Speicher nicht lesbar: normal starten.
      });
  }, [daten]);

  /**
   * Den Teil hinter der Raute in eine Überlagerung übersetzen. Bewusst
   * nachsichtig: eine unbekannte Angabe lässt schlicht den Grundbildschirm
   * stehen, statt die App beim Start abstürzen zu lassen.
   */
  // Nur fuer das Pruefbild "optionen:<Reel>" - im Betrieb oeffnet der Feed
  // das Menue selbst.
  const [pruefOptionen, setPruefOptionen] = useState<OptionenBeitrag | null>(null);

  const pruefUeberlagerung = (angabe: string) => {
    const [art, a, b] = angabe.split(':');
    // Kennung ODER Name: die Kennungen vergibt die Datenbank, die Namen
    // stehen in den Beispielinhalten und aendern sich nicht.
    const nutzerId = (wert: string) =>
      daten.users[wert]
        ? wert
        : Object.keys(daten.users).find((id) => daten.users[id]?.name === wert);

    switch (art) {
      case 'chat': {
        const chat = daten.chats.find((c) => c.id === a || c.name === a);
        if (chat) setOverlay({ kind: 'chat', chat, extra: [] });
        break;
      }
      /*
       * Das Optionsblatt zu einem Chat — "communities/chats#chatopt:Greta
       * Hoffmann". Es geht sonst nur auf langes Druecken auf, und das laesst
       * sich im Simulator von aussen nicht ausloesen. Darin steht seit dem
       * 18.09.2026 der Punkt „Über Messenger chatten anfragen"; ohne diesen
       * Weg kaeme er in keinem Bild vor.
       */
      case 'chatopt': {
        const chat =
          daten.chats.find((c) => c.id === a || c.name === a) ||
          daten.communityChats.find((c) => c.id === a || c.name === a);
        if (chat) setChatOptionen(chat);
        break;
      }
      case 'story': {
        // Die Kachel traegt nur den Vornamen ("Anna"), gesucht wird aber
        // gerne mit dem vollen Namen - beides zulassen.
        const story = daten.stories.find(
          (s) => s.id === a || s.name === a || daten.users[s.userId]?.name === a
        );
        if (story) setOverlay({ kind: 'story', story });
        break;
      }
      case 'profil': {
        const id = nutzerId(a);
        if (id) setOverlay({ kind: 'profile', userId: id, variant: 'oeffentlich' });
        break;
      }
      case 'kontakt': {
        const id = nutzerId(a);
        // Dritter Teil, nur fuer Pruefbilder: "kontakt:Anna Schmidt:520" faengt
        // 520 Punkte weiter unten an. Ohne das fotografiert man immer nur den
        // oberen Rand der Liste.
        const versatz = Number(b);
        if (id)
          setOverlay({
            kind: 'profile',
            userId: id,
            variant: 'kontakt',
            versatz: Number.isFinite(versatz) && versatz > 0 ? versatz : undefined,
          });
        break;
      }
      case 'kontakte':
        setOverlay({ kind: 'contacts' });
        break;
      case 'community': {
        const com = daten.communities.find((c) => c.id === a || c.name === a);
        if (com)
          setOverlay({ kind: 'community', communityId: com.id, optionen: b === 'optionen', mitglieder: b === 'mitglieder' });
        break;
      }
      /*
       * Das Unterthema einer Community — "kanal:Design Systeme:Allgemein".
       *
       * Nachgetragen am 04.09.2026: dieser Bildschirm kam in keinem Pruefbild
       * vor, obwohl er ein eigener Chat mit eigener Ablage ist. Genau dort
       * fiel der Anhang bis heute lautlos durch (Schema 25), und kein Bild
       * haette es gezeigt.
       */
      case 'kanal': {
        const com = daten.communities.find((c) => c.id === a || c.name === a);
        const ut = (com?.unterthemen ?? []).find((u) => u.id === b || u.name === b);
        if (com && ut) oeffneUnterthema(com, ut);
        break;
      }
      case 'anruf': {
        const id = nutzerId(a);
        if (id) setOverlay({ kind: 'call', userId: id, art: b === 'video' ? 'video' : 'audio' });
        break;
      }
      /*
       * Die Follower- und Gefolgt-Liste. Sie kam in keinem Bild vor — und
       * genau dort stand bis zum 02.09.2026 eine feste Namensliste im Code.
       * Was nie fotografiert wird, faellt auch nicht auf.
       */
      case 'folge': {
        const id = a ? nutzerId(a) || a : 'me';
        setOverlay({ kind: b === 'gefolgt' ? 'following' : 'followers', userId: id });
        break;
      }
      // Das Drei-Punkte-Menue an einem Reel - "optionen:<Kennung oder Text>".
      case 'optionen': {
        const v = daten.videos.find((x) => x.id === a || x.description === a) ?? daten.videos.find((x) => x.userId !== 'me');
        if (v) setPruefOptionen({ id: v.id, userId: v.userId, mediaUri: v.mediaUri, video: true });
        break;
      }
      case 'clip': {
        const clip = daten.clips.find((c) => c.id === a || c.title === a);
        if (clip) setOverlay({ kind: 'clip', clipId: clip.id });
        break;
      }
      /*
       * Die Seiten hinter der Suche - "explorer:reels", "explorer:hashtag:tag"
       * (ohne Raute: "#" trennt schon den Bereich vom Pruefschalter),
       * "explorer:standort:Hamburger Hafen", "explorer:sound:Golden Hour".
       * Henrik am 21.09.2026: dort landete man auf einer leeren Seite, und
       * kein Pruefbild haette es gezeigt.
       */
      case 'explorer': {
        const art = a as ExplorerZiel['art'];
        const wert =
          art === 'standort' && b
            ? daten.places.find((p) => p.id === b || p.name === b)?.id ?? b
            : art === 'sound' && b
              ? daten.sounds.find((x) => x.id === b || x.title === b)?.id ?? b
              : art === 'hashtag'
                ? `#${b ?? ''}`
                : b ?? '';
        setOverlay({ kind: 'explorer', ziel: { art, wert } });
        break;
      }
      case 'blatt':
        if (['new', 'group', 'contact', 'konto', 'mitteilungen', 'erstellen'].includes(a)) {
          setSheet(a as Sheet);
        }
        break;
      /*
       * Der Insight-Betrachter. Er kam bis zum 02.09.2026 in keinem Bild vor,
       * obwohl er ein eigener Vollbildschirm ist — geprüft war nur, dass die
       * Daten in der Datenbank ankommen, nicht wie die Ansicht aussieht.
       */
      /*
       * Das Sichtbarkeits-Blatt der Einstellungen — "sicht:story". Es kam in
       * keinem Bild vor, obwohl dort seit dem 07.09.2026 der Zusatz "Story
       * auch in Videos teilen" steht und die vier Stufen daran haengen.
       */
      case 'sicht':
        if (a) setPruefSicht(a);
        break;
      case 'liste':
        if (a) setPruefListe(a);
        break;
      /*
       * Der Weg "Profil → Einstellungen" — "settings#aus:messenger". Nur so
       * ist der Zurueck-Pfeil oben links fotografierbar: er haengt an
       * settingsVonBereich, und das setzt sonst nur ein Fingertipp im Profil.
       * Henrik hatte am 07.09.2026 genau diesen Pfeil gemeldet.
       */
      case 'aus':
        if (NAV.some((n) => n.key === a)) {
          setSettingsSprung(a);
          setSettingsVonBereich(a as AreaKey);
        }
        break;
      case 'karte':
        if (a === 'stile') setPruefKarteStile(true);
        break;
      case 'insights': {
        const id = a ? nutzerId(a) || a : 'me';
        if (id) setOverlay({ kind: 'insights', userId: id });
        break;
      }
    }
  };

  const unreadCount = chats.reduce((sum, chat) => sum + (chat.archiviert ? 0 : chat.unreadCount), 0);

  /*
   * Platz und Zaehler der Dynamic Island.
   *
   * Zaehler: eine neue Nachricht stand bisher nur unten am Bereich, nicht
   * oben am Unterpunkt, zu dem sie gehoert. Beide zeigen sie jetzt — im
   * Messenger unter "Chats", im Bereich Communitys unter "Chats".
   */
  const hatInsel = areaOf(area).subs.length > 0;
  const inselPlatz = insets.top + INSEL_ABSTAND + INSEL_HOEHE + INSEL_ABSTAND;
  const kameraOffen = area === 'messenger' && sub === 'camera';
  const aufnahmeVoll = kameraOffen && kameraMedium?.fuer === 'messenger';
  const inselZaehler: Partial<Record<SubKey, number>> =
    area === 'messenger' ? { chats: unreadCount } : {};

  /*
   * Chatsperre (Messenger-Feedback Dezember 2026, Kasten 4): Jede Ansicht, die
   * einen gesperrten Chat zeigt, steht hinter ChatsperreTor. Der Chat schließt
   * wieder, sobald ihn keine Ansicht im Rückweg mehr zeigt.
   */
  useSchlossStand();
  useSchlossWaechter(eigenId);
  useFotosSichern(sbClient, eigenId, useMemo(() => [...chats, ...daten.communityChats], [chats, daten.communityChats]));
  const chatDerAnsicht = (o: Overlay | null): Chat | undefined => {
    if (!o) return undefined;
    if (o.kind === 'chat' || o.kind === 'chatListe' || o.kind === 'gruppe' || o.kind === 'communityChatInfo') {
      return [...chats, ...daten.communityChats].find((c) => c.id === o.chat.id) ?? o.chat;
    }
    if ((o.kind === 'profile' && o.variant === 'kontakt') || o.kind === 'insights') {
      return chats.find((c) => !c.isGroup && c.userId === o.userId);
    }
    return undefined;
  };
  useEffect(() => {
    const sichtbar = new Set(kette(overlay).map((o) => chatDerAnsicht(o)?.id));
    chatsSchliessen(offeneChats().filter((id) => !sichtbar.has(id)));
    // Nur der Wechsel der Ansicht zählt, nicht jede neue Chatliste.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay]);

  /** Alle Nachrichten eines Chats - fuer Medien, Markiertes und die Suche. */
  const nachrichtenVon = (chatId?: string): Message[] =>
    chatId ? [...(extraNachrichten[chatId] ?? [])] : [];

  /** Chat oeffnen und dabei alles mitgeben, was frueher hineingeteilt wurde. */
  const oeffneChat = (chat: Chat, zusatz?: Message[], kanalCommunity?: Community, stelle?: Omit<Sprungbitte, 'nr'>) => {
    verlasseneChats.current.delete(chat.id); // wieder beigetreten
    setOverlay({
      kind: 'chat', chat, kanalCommunity,
      // Nach „Chat leeren“ dürfen eben hineingeteilte Nachrichten nicht wieder auftauchen.
      extra: nachLeeren([...(extraNachrichten[chat.id] ?? []), ...(zusatz ?? [])], profil.geleerteChats[chat.id]),
      ...(stelle ? { springeZu: { ...stelle, nr: Date.now() } } : {}),
    });
  };
  const oeffneListe = (chat: Chat, liste: ChatUnterseite, kanalCommunity?: Community) =>
    setOverlay({ kind: 'chatListe', chat, liste, kanalCommunity });
  const profilbildGross = (userId: string, name: string, gruppe = false) =>
    setOverlay({ kind: 'avatarViewer', userId, name, gruppe });

  /**
   * Einen Chat mit dieser Person öffnen — und ihn dabei wirklich anlegen.
   *
   * WAS HIER BIS ZUM 18.09.2026 GESCHAH
   *
   * Gab es noch keinen Chat, baute diese Funktion einen zusammen und legte
   * ihn in `chats` ab: `id: 'c' + Date.now()`. In der Datenbank stand davon
   * nichts. Zwei Folgen, die Henrik als getrennte Beobachtungen gemeldet hat
   * und die dieselbe Ursache haben:
   *
   *   1. „Chats bleiben beim Neustart von All Media nicht erhalten."
   *      Der Chat lebte im Arbeitsspeicher der Shell. Beim nächsten Start
   *      wurde aus Supabase geladen, und dort war er nie gewesen.
   *
   *   2. Schreiben ging darin nicht. `nachrichtSenden` bekam „c1758…" als
   *      Chatkennung — keine UUID, kein Fremdschlüssel. Die Einfügung fiel
   *      durch, der Chat meldete „Die Nachricht ging nicht raus", und weil
   *      die Zeile danach wieder aus der Anzeige verschwand, sah es nach
   *      einem Aussetzer aus statt nach einem festen Fehler.
   *
   * Jetzt fragt `chatMit` die Datenbank nach dem vorhandenen Chat und legt
   * sonst einen an — dieselbe Funktion, die auch das Teilen benutzt. Erst
   * danach geht der Bildschirm auf, mit der Kennung, die wirklich gilt.
   *
   * `bereich` entscheidet, in welcher der beiden Listen er landet.
   */
  /*
   * Codex-Prüfung 10.11.2026: zweimal schnell angetippt liefen zwei Öffnungen
   * (und zwei Anlagen) für dieselbe Person. Solange eine läuft, zählt ein
   * weiterer Tipp nicht; chatMit führt laufende Anlagen zusätzlich zusammen.
   */
  const chatOeffnetGerade = useRef(new Set<string>());
  const openChatWith = async (userId: string, bereich?: 'messenger' | 'community', nameAusSuche?: string) => {
    const person = daten.users[userId];
    const wo = bereich ?? bereichFuer(userId);
    const vorhanden = (wo === 'community' ? daten.communityChats : chats).find(
      (c) => !c.isGroup && c.userId === userId
    );
    if (vorhanden) return oeffneChat(vorhanden);

    const schluessel = `${userId}|${wo}`;
    if (chatOeffnetGerade.current.has(schluessel)) return;
    chatOeffnetGerade.current.add(schluessel);
    try {
      await chatAnlegenUndOeffnen(userId, wo, person?.name ?? nameAusSuche);
    } finally {
      chatOeffnetGerade.current.delete(schluessel);
    }
  };

  const chatAnlegenUndOeffnen = async (userId: string, wo: 'messenger' | 'community', name?: string) => {
    // Treffer aus der Datenbanksuche (Kasten 28/14) fehlen in daten.users —
    // die Chat-Info braucht sie dort (Codex-Prüfung 10.11.2026).
    if (!daten.users[userId]) void daten.personenNachladen([userId]);
    const chatId = await aktion.chatMit(userId, wo);
    // `chatMit` hat den Grund schon gemeldet — etwa, dass diese Person keine
    // Nachrichten empfängt. Dann bleibt der Bildschirm, wo er ist; einen
    // Chat aufzumachen, den es nicht gibt, wäre die falsche Auskunft.
    if (!chatId) return;

    const chat: Chat = {
      id: chatId,
      // Treffer aus der Datenbanksuche (Kasten 28/14) sind nicht in daten.users.
      name: name ?? 'Chat',
      userId,
      isGroup: false,
      preview: '',
      time: now(),
      unreadCount: 0,
    };
    if (wo === 'community') {
      // Die Community-Liste wird nicht hier gehalten, sondern kommt aus
      // `daten`. Neu laden ist der ehrlichere Weg als eine zweite Kopie.
      void daten.neuLaden();
    } else {
      setChats((prev) => [chat, ...prev]);
    }
    oeffneChat(chat);
  };

  /**
   * Über welchen der beiden Bereiche diese Person erreicht wird.
   *
   * Bis zum 18.09.2026 entschied das allein der Bereich, in dem man gerade
   * stand: aus den Communitys heraus ging jede Freigabe in einen
   * Community-Chat, aus dem Messenger heraus in einen Messenger-Chat. Wer
   * einen Beitrag aus den Videos an jemanden schickte, mit dem er nur in
   * einer Community zu tun hat, bekam dadurch einen zweiten, leeren Chat in
   * der anderen Liste.
   *
   * Der Prototyp-Frame „Nutzer B + Beitrag teilen" zeigt es anders: jede
   * Person im Raster trägt ihr eigenes Abzeichen. Also entscheidet die
   * Person, nicht der Bildschirm — ein vorhandener Chat schlägt alles, und
   * erst wenn es keinen gibt, zählt der Bereich, aus dem geteilt wird.
   *
   * Seit dem 24.09.2026 zählt der Bereich nicht mehr (Feedback 21.09.,
   * Kasten 3): der Rückfall auf 'messenger' außerhalb der Communitys hat
   * jeden, der aus Videos teilte, in fremde Messenger-Listen geschrieben.
   * In den Messenger kommt nur, wer Kontakt ist — per Nummer oder über eine
   * angenommene Messenger-Anfrage. Alle anderen lernt man unter Communitys
   * kennen. Gleiche Regel in web/public/app.js und in Schema 57.
   */
  const bereichFuer = useCallback(
    (userId: string): 'messenger' | 'community' => {
      if (chats.some((c) => !c.isGroup && c.userId === userId)) return 'messenger';
      if (contacts.some((c) => c.id === userId)) return 'messenger';
      return 'community';
    },
    [chats, contacts]
  );

  /**
   * Was ein gesendeter Beitrag in der Messenger-Liste sofort ändert: Vorschau
   * und Karte im Chat. Die Liste übernimmt nach dem Neuladen nur neue Chats
   * (siehe oben) — ohne das hier stünde bei einem vorhandenen Chat weiter die
   * alte Vorschau. Für Communitys nichts: die Liste kommt aus `daten`.
   */
  const geteiltVorwegnehmen = (userId: string, ziel: TeilenZiel, vorschau: string) => {
    const person = daten.users[userId];
    let chat = chats.find((c) => !c.isGroup && c.userId === userId);
    if (!chat) {
      chat = {
        id: `c${Date.now()}`,
        name: person?.name ?? 'Chat',
        userId,
        isGroup: false,
        preview: vorschau,
        time: now(),
        unreadCount: 0,
      };
      setChats((prev) => [chat as Chat, ...prev]);
    } else {
      const id = chat.id;
      setChats((prev) => prev.map((c) => (c.id === id ? { ...c, preview: vorschau, time: now() } : c)));
    }
    const nachricht: Message = {
      id: `m${Date.now()}-${userId}`,
      chatId: chat.id,
      senderId: 'me',
      text: vorschau,
      time: now(),
      geteilt: ziel as Message['geteilt'],
    };
    setExtraNachrichten((prev) => ({ ...prev, [chat!.id]: [...(prev[chat!.id] ?? []), nachricht] }));
  };

  /**
   * Beitrag oder Video an alle Ausgewählten — der Senden-Knopf im
   * Teilen-Blatt (Feedback 21.09., Kasten 4).
   *
   * Bis zum 26.09.2026 schickte schon der Tipp auf eine Kachel, einzeln, und
   * die Meldung „An … gesendet" stand da, bevor die Datenbank geantwortet
   * hatte. Jetzt wird erst nach der Antwort gemeldet, und was scheitert,
   * zeigt das Blatt selbst an. Gleicher Ablauf in web/public/app.js
   * (openTeilen).
   *
   * `bereiche` entscheidet je Person, in welcher Chatliste die Nachricht
   * landet — dieselbe Angabe wie das Abzeichen auf der Kachel.
   */
  const teileMitAllen = async (userIds: string[], ziel: TeilenZiel, bereiche: Record<string, TeilenBereich>) => {
    const vorschau = ziel.art === 'video' ? 'Video geteilt' : 'Beitrag geteilt';
    const ergebnis = await aktion.teilenAn(ziel.id, userIds, vorschau, bereiche);
    if (ergebnis.gesendet.length) {
      profil.geteilt(ziel.id);
      for (const id of ergebnis.gesendet) {
        if (bereiche[id] === 'messenger') geteiltVorwegnehmen(id, ziel, vorschau);
      }
      /*
       * Neu laden: die Nachricht bekommt in der Datenbank ihre eigene
       * Kennung, die Zahl unter dem Beitrag steigt, und ein neuer
       * Community-Chat erscheint in seiner Liste.
       */
      void daten.neuLaden();
      if (!ergebnis.fehlgeschlagen.length) {
        const namen = ergebnis.gesendet.map((id) => daten.users[id]?.name).filter(Boolean);
        setNotice(namen.length === 1 ? `An ${namen[0]} gesendet` : `An ${ergebnis.gesendet.length} Personen gesendet`);
      }
    }
    return ergebnis;
  };

  /**
   * Beitrag oder Video in ganze Communitys — Henrik am 26.09.2026: „einzelnen
   * Personen unter Community … aber auch in eine Community mit mehreren
   * Personen". Die Karte landet im gewählten Unterthema, ohne Wahl im ersten;
   * dort sehen sie alle Mitglieder. Gleicher Weg in
   * web/server/sync-handlers.js (handleShareToCommunities).
   */
  const teileInCommunitys = async (communityIds: string[], ziel: TeilenZiel, kanaele?: Record<string, string>) => {
    const vorschau = ziel.art === 'video' ? 'Video geteilt' : 'Beitrag geteilt';
    const ergebnis = await aktion.teilenInCommunitys(ziel.id, communityIds, vorschau, kanaele);
    if (ergebnis.gesendet.length) {
      void daten.neuLaden();
      if (!ergebnis.fehlgeschlagen.length) {
        const namen = ergebnis.gesendet.map((id) => daten.communities.find((c) => c.id === id)?.name).filter(Boolean);
        setNotice(namen.length === 1 ? `In ${namen[0]} geteilt` : `In ${ergebnis.gesendet.length} Communitys geteilt`);
      }
    }
    return ergebnis;
  };

  /*
   * Punkt 17: eine Aufnahme aus der Kamera an Personen schicken, über dieselbe
   * Auswahl wie das Teilen. Bis zum 22.12.2026 stand das Foto danach nur auf
   * diesem Gerät im Chat, gemeldet wurde trotzdem „gesendet“. Jetzt gilt je
   * Person, was wirklich ankam; Fehler zeigt das Teilen-Blatt.
   */
  const aufnahmeAnPersonen = async (
    userIds: string[], uri: string, bereiche: Record<string, 'messenger' | 'community'> = {}
  ) => {
    const ergebnis = await aktion.chatfotoAn(userIds, uri, Object.fromEntries(
      userIds.map((id) => [id, bereiche[id] ?? bereichFuer(id)])
    ));
    if (ergebnis.gesendet.length) {
      void daten.neuLaden();
      if (!ergebnis.fehlgeschlagen.length) {
        const name = daten.users[ergebnis.gesendet[0]]?.name;
        setNotice(ergebnis.gesendet.length === 1 && name ? `An ${name} gesendet` : `An ${ergebnis.gesendet.length} Personen gesendet`);
      }
    }
    return ergebnis;
  };

  /** Aufnahme in einen schon feststehenden Chat senden und ihn wieder öffnen. */
  const aufnahmeInChat = async (chat: Chat, uri: string): Promise<boolean> => {
    const community = daten.communities.find((c) => (c.unterthemen ?? []).some((u) => u.id === chat.id));
    // Kasten 9.10: erst senden. Scheitert es, steht die Aufnahme noch in der Kamera.
    if (!(await aktion.chatfotoSenden(community ? { kanalId: chat.id } : { chatId: chat.id }, uri))) return false;
    setOverlay({ kind: 'chat', chat, kanalCommunity: community });
    void daten.neuLaden();
    setNotice('Foto gesendet');
    return true;
  };

  /*
   * Hier stand `aufnahmeAlsBeitrag` — der Weg von der Messenger-Kamera in
   * einen öffentlichen Beitrag.
   *
   * Henrik, 07.09.2026: "Beiträge nur Videos, nicht Messenger — Messenger
   * privat/nummerbasiert, Videos öffentlich." Beiträge entstehen im
   * Videos-Bereich über das Erstellen-Blatt (`punkt === 'post'`); dieser
   * zweite Weg aus der privaten Kamera heraus führte über die Trennlinie
   * zwischen beiden Bereichen und ist deshalb entfallen.
   */

  /*
   * Eine Gruppe anlegen.
   *
   * Die Kennung kommt aus der Datenbank, nicht aus `Date.now()`. Vorher tat
   * sie das nicht: die Gruppe stand in der Liste, aber nirgends sonst — in
   * sie liess sich keine Nachricht schreiben, die Website sah sie nie, und
   * nach dem naechsten Start war sie weg.
   *
   * Deshalb wird hier auf die Datenbank gewartet, statt die Anzeige
   * vorlaufen zu lassen. Ein Chat, den man sofort oeffnen kann und der beim
   * ersten Wort scheitert, ist der schlechtere Tausch.
   */
  const createGroup = async (name: string, memberIds: string[], info?: string) => {
    const id = await aktion.gruppeAnlegen(name, memberIds);
    if (!id) return;

    const chat: Chat = {
      id,
      name,
      isGroup: true,
      memberIds,
      preview: info ? info : 'Gruppe erstellt',
      time: now(),
      unreadCount: 0,
    };
    setChats((prev) => [chat, ...prev]);
    setSheet(null);
    setNotice(`Gruppe „${name}“ erstellt`);
    oeffneChat(chat);
  };

  /*
   * Jemanden als Kontakt aufnehmen.
   *
   * Auch hier kommt die Kennung des Chats aus der Datenbank — und mit ihr
   * der Chat selbst, falls es ihn schon gab. Vorher entstand bei jedem
   * Hinzufuegen ein neuer Chat mit erfundener Kennung; der Eintrag in
   * `contacts` fehlte ganz, und die Website wusste von der Anfrage nichts.
   */
  const addContact = async (contact: Contact, nachricht = '') => {
    const ergebnis = await aktion.kontaktHinzufuegen(
      contact.id,
      contact.status === 'pending',
      nachricht
    );
    if (!ergebnis) return;

    setContacts((prev) => [...prev, contact]);
    setSheet(null);
    setKontaktNummer(undefined);

    const vorhanden = chats.find((c) => c.id === ergebnis.chatId);
    const chat: Chat = vorhanden ?? {
      id: ergebnis.chatId,
      name: contact.name,
      userId: contact.id,
      isGroup: false,
      preview: 'Anfrage gesendet',
      time: now(),
      unreadCount: 0,
      /*
       * Beim Anlegen des Chats setzt die Datenbank den Anfragezustand selbst
       * (Schema 21). Bis der naechste Ladelauf ihn bringt, steht hier die
       * Erwartung: wer nicht ohnehin schon Kontakt ist, hat gerade eine
       * Anfrage gestellt.
       */
      requestState: ergebnis.status === 'friend' ? 'accepted' : 'pending',
    };
    if (!vorhanden) setChats((prev) => [chat, ...prev]);
    /* Punkt 5: Nach Kontakt hinzufügen direkt zum Chat leiten,
       nicht sofort nach Nachricht fragen. */
    oeffneChat(chat);
  };

  /**
   * Eine Einstellung am Chat umlegen — und sie merken.
   *
   * Die Liste schaltet sofort um, das Schreiben laeuft nebenher. Geht es
   * schief, wird zurueckgestellt: eine Liste, die "Archiviert" behauptet,
   * waehrend in der Datenbank nichts steht, ist der schlechtere Fall.
   */
  const chatUmlegen = (chat: Chat, was: 'archiv' | 'favorit' | 'gelesen') => {
    const felder: Record<string, Partial<Chat>> = {
      archiv: { archiviert: !chat.archiviert },
      favorit: { favorit: !chat.favorit },
      gelesen: { unreadCount: chat.unreadCount > 0 ? 0 : 1 },
    };
    const neu = felder[was];
    const alt: Partial<Chat> = {
      archiv: { archiviert: chat.archiviert },
      favorit: { favorit: chat.favorit },
      gelesen: { unreadCount: chat.unreadCount },
    }[was];

    // Auch in den Listen des Kontexts: Communitys → Chats liest dort, und ein Nachladen brächte sonst den alten Stand zurück.
    const setzen = (werte: Partial<Chat>) => {
      setChats((prev) => prev.map((c) => (c.id === chat.id ? { ...c, ...werte } : c)));
      if (was === 'favorit') daten.chatAendern(chat.id, werte);
    };

    setzen(neu);
    setNotice(
      was === 'archiv'
        ? chat.archiviert ? 'Aus dem Archiv geholt' : 'Chat archiviert'
        : was === 'favorit'
          ? chat.favorit ? 'Aus den Favoriten entfernt' : `${chat.name} ist jetzt ein Favorit`
          : chat.unreadCount > 0 ? 'Als gelesen markiert' : 'Als ungelesen markiert'
    );

    // "gelesen" ist in der Datenbank herum: is_read true heisst gelesen,
    // unreadCount 0 heisst dasselbe.
    const wert =
      was === 'archiv' ? !chat.archiviert : was === 'favorit' ? !chat.favorit : chat.unreadCount > 0;
    aktion.chatEinstellung(chat.id, was, wert, () => setzen(alt));
  };

  const chatStummen = async (chat: Chat, dauer: StummDauer) => {
    if (!sbClient) return;
    try {
      const r = await stummSetzen(sbClient, 'chat', chat.id, dauer);
      daten.chatAendern(chat.id, { muted: r.stumm, stummBis: r.bis ?? undefined });
      setNotice(r.stumm ? `Stummgeschaltet: ${ChatRegeln.stummText(true, r.bis)}` : 'Stummschaltung aufgehoben');
    } catch (e: any) {
      console.warn('Stummschalten:', e?.message ?? e);
      setNotice('Das Stummschalten hat nicht geklappt');
    }
  };

  /** Chat verlassen — die Unterhaltung bleibt beim Gegenueber stehen. */
  const chatLoeschen = (chat: Chat) => {
    const vorher = chats;
    verlasseneChats.current.add(chat.id);
    setChats((prev) => prev.filter((c) => c.id !== chat.id));
    setNotice('Chat gelöscht');
    aktion.chatVerlassen(chat.id, () => { verlasseneChats.current.delete(chat.id); setChats(vorher); });
  };

  /**
   * Über eine eingegangene Chat-Anfrage entscheiden.
   *
   * Hier stand bis zum 03.09.2026 `acceptRequest`, und die nahm die eigene
   * Anfrage an: der Knopf saß im Chat des Absenders und hieß „Annahme
   * simulieren". Jetzt entscheidet nur, wer angeschrieben wurde — die
   * Datenbank lässt seit Schema 21 nichts anderes zu.
   */
  const anfrageEntscheiden = (chatId: string, annehmen: boolean) => {
    const vorher = chats;
    const neuerZustand = annehmen ? ('accepted' as const) : ('declined' as const);

    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, requestState: neuerZustand } : c))
    );
    setOverlay((prev) => chatInKette(prev, chatId, { requestState: neuerZustand }));

    aktion.anfrageEntscheiden(chatId, annehmen, () => {
      // Ging es nicht durch, steht wieder da, was vorher galt. Sonst sähe
      // die Oberfläche eine Annahme, die es in der Datenbank nicht gibt.
      setChats(vorher);
      const alt = vorher.find((c) => c.id === chatId);
      if (alt) setOverlay((prev) => chatInKette(prev, chatId, alt));
    });

    // Wer annimmt, hat die Person damit auch in den Kontakten.
    if (annehmen) {
      const chat = chats.find((x) => x.id === chatId);
      if (chat?.userId) {
        setContacts((prev) =>
          prev.map((c) =>
            c.id === chat.userId ? { ...c, status: 'friend' as const, about: 'Kontakt' } : c
          )
        );
      }
    }

    setNotice(annehmen ? 'Anfrage angenommen' : 'Anfrage abgelehnt');
  };

  /*
   * Die Messenger-Anfrage aus einem Community-Chat (Feedback 21.09., Kasten 3).
   *
   * Hier stand bis zum 24.09.2026 ein Aufruf von chatMit(…, 'messenger'): er
   * legte den Messenger-Chat sofort an, und die andere Person fand den
   * Fragenden in ihrem Messenger, bevor sie irgendetwas entschieden hatte.
   * Jetzt bleibt bis zur Antwort alles im Community-Chat; erst Annehmen legt
   * Kontakte und Messenger-Chat an. Die Bedingungen prüft Schema 57, deren
   * Meldungen reicht `holen` durch. Gleicher Ablauf in web/public/app.js.
   */
  /*
   * Gilt für den offenen Chat und für die Chat-Info (Kasten 28/12) samt dem
   * Chat, zu dem ihr Zurückpfeil führt — sonst zeigte die Info nach dem
   * Annehmen weiter „Annehmen/Ablehnen“ (Codex-Prüfung 10.11.2026).
   */
  const messengerZustandSetzen = (chatId: string, zustand: Chat['messengerAnfrage']) =>
    setOverlay((prev) => chatInKette(prev, chatId, { messengerAnfrage: zustand }));

  const messengerAnfragen = async (chat: Chat) => {
    const ergebnis = await aktion.messengerAnfragen(chat.id);
    if (!ergebnis) return false;
    messengerZustandSetzen(chat.id, 'gesendet');
    setNotice(`Messenger-Anfrage an ${chat.name} gesendet`);
    void daten.neuLaden();
    return true;
  };

  const messengerAntworten = async (chat: Chat, annehmen: boolean) => {
    const ergebnis = await aktion.messengerAnfrageBeantworten(chat.id, annehmen);
    if (!ergebnis) return;
    messengerZustandSetzen(chat.id, annehmen ? 'angenommen' : 'keine');
    setNotice(annehmen ? `${chat.name} ist jetzt in deinem Messenger` : 'Ihr schreibt weiter unter Communitys');
    await daten.neuLaden();
  };

  /** Aus dem Community-Chat zum Messenger-Chat derselben Person. */
  const zumMessenger = (userId: string) => {
    const chat = chats.find((c) => !c.isGroup && c.userId === userId);
    if (chat) return oeffneChat(chat);
    setOverlay(null);
    setArea('messenger');
    setSubs((prev) => ({ ...prev, messenger: 'chats' }));
  };

  // Aus dem Messenger heraus gehoert das Kontaktprofil dazu - Henrik wurde
  // vorher aus einem Chat heraus im Bereich Videos abgesetzt.
  const openProfile = (userId: string) =>
    setOverlay({ kind: 'profile', userId, variant: area === 'messenger' ? 'kontakt' : 'oeffentlich' });

  /** Ausdruecklich das oeffentliche Profil, unabhaengig vom Bereich. */
  const openPublicProfile = (userId: string) =>
    setOverlay({ kind: 'profile', userId, variant: 'oeffentlich' });

  /*
   * Kasten 25.3: ein @-Name im Text öffnet das öffentliche Profil — von
   * jeder Stelle aus (MarkierterText kennt App.tsx nicht, lib/markierung.ts
   * hält den Öffner). Ein offenes Blatt schließt sich dabei.
   */
  useEffect(() => {
    profilOeffnerSetzen((userId) => {
      setSheet(null);
      openPublicProfile(userId);
    });
    return () => profilOeffnerSetzen(null);
  });

  const openStory = (story: Story) => {
    // Eigene Story: noch leer -> aufnehmen, sonst ansehen.
    // Das Plus an der eigenen Story nennt das Ziel schon — die Kamera fragt
    // danach nicht noch einmal nach (Henrik, 07.09.2026).
    if (story.own && !story.mediaUri) return setOverlay({ kind: 'camera', zielStory: true });
    const bereich = area === 'videos' ? 'videos' : 'messenger';
    const liste = bereich === 'videos' ? storiesVideos : stories;
    /*
     * Kasten 11.4: bei der ersten noch nicht gesehenen Story der Person
     * anfangen — wie bei Instagram. Die Kachel in der Leiste trägt die erste
     * Story der Person (StoryRegeln.ordnen).
     */
    const vonIhr = StoryRegeln.vonPerson(liste, story.userId);
    const start = story.own ? vonIhr[0] ?? story : vonIhr.find((s) => !s.viewed) ?? vonIhr[0] ?? story;
    // Kasten 2.10: Stummgeschaltete laufen nicht von selbst mit.
    setOverlay({ kind: 'story', story: start, liste: StoryRegeln.abspielliste(liste, start, profil.istStumm), bereich });
  };

  /**
   * Kasten 11.1: Ring am Profilbild angetippt — nur die Storys dieser Person.
   * Im Videos-Bereich aus allen lesbaren Videos-Storys, nicht nur aus der
   * Leiste der gefolgten: ein Ring am Beitrag eines Fremden muss auch
   * aufgehen.
   */
  const storyVonPerson = (userId: string, bereich: 'messenger' | 'videos') => {
    const quelle = bereich === 'videos' ? storiesVideosAlle : stories;
    const liste = StoryRegeln.vonPerson(quelle, userId).filter((s) => !s.own || s.mediaUri);
    if (!liste.length) return;
    const start = liste.find((s) => !s.viewed) ?? liste[0];
    setOverlay({ kind: 'story', story: start, liste, bereich });
  };

  const storyWert: StoryWert = {
    messenger: stories,
    videos: storiesVideos,
    videosAlle: storiesVideosAlle,
    oeffnen: storyVonPerson,
  };

  /**
   * Aufnahme aus der Kamera landet in der eigenen Story.
   *
   * „Deine Story ist online" stimmte bis hierher nicht: die Aufnahme lag im
   * Arbeitsspeicher der App. Niemand konnte sie sehen, und nach dem naechsten
   * Start war sie weg. Jetzt geht sie in den Speicher von Supabase und in die
   * Tabelle `stories` — die Kennung von dort ersetzt die oertliche.
   */
  /*
   * Beim Posten wird gefragt, ob die Story auch unter Videos stehen soll.
   *
   * Henrik am 07.09.2026: „Storys nicht mehr bereichsuebergreifend
   * (Messenger/Videos strikt getrennt); beim Posten fragen ob uebergreifend
   * teilen."
   *
   * Gefragt wird nur, wenn es etwas zu entscheiden gibt. Die Story-
   * Sichtbarkeit unter „Alle" heisst: die Story geht an Kontakte. Unter
   * Videos folgen einem auch Fremde — dorthin kann sie dann gar nicht,
   * und eine Frage mit nur einer moeglichen Antwort ist keine Frage,
   * sondern ein zusaetzlicher Tastendruck. Dieselbe Bindung steht in
   * Schema 30/36 und in der Datenbank, nicht nur hier.
   */
  const storySichtbarkeit = daten.sichtbarkeit.story;
  const darfInVideos = (storySichtbarkeit?.stufe ?? 'alle') === 'alle';

  /*
   * Kasten 11.6: jede Aufnahme geht zuerst in die Bearbeitung (Text, Schrift,
   * Farbe, Filter, Markieren). Dort steht auch die Zielwahl (11.5) — die
   * Frage „Wo soll die Story stehen?" als eigenes Blatt ist damit weg.
   */
  const storyAufgenommen = (uri: string, mediaTyp: 'image' | 'video' = 'image', filter = 'keiner') => {
    setOverlay({
      kind: 'storyEditor',
      uri,
      mediaTyp,
      filter,
      bereich: area === 'videos' ? 'videos' : 'messenger',
    });
  };

  /**
   * Kasten 11.4: eine neue Story kommt DAZU. Bis zum 29.09.2026 überschrieb
   * sie den einen eigenen Eintrag — eine zweite Story verdrängte die erste
   * im eigenen Ring, obwohl beide in der Datenbank standen.
   */
  const storyPosten = async (uri: string, mediaTyp: 'image' | 'video', fertig: StoryFertig) => {
    const davor = { overlay, area, sub, medium: kameraMediumRef.current };
    setOverlay((prev) => zurueckVor(prev, ['storyEditor', 'camera', 'story']));
    setKameraMedium('', null);
    if (area === 'messenger' && sub === 'camera') setSub('chats');
    const vorlaeufig = `neu-${Date.now()}`;
    const namen = new Map(fertig.overlays.markiert.map((m) => [m.userId, m.name]));
    const neu: Story = {
      id: vorlaeufig,
      userId: 'me',
      name: 'Deine Story',
      own: true,
      viewed: true,
      mediaUri: uri,
      mediaType: mediaTyp,
      aufgenommen: new Date().toISOString(),
      bis: new Date(Date.now() + 24 * 3600_000).toISOString(),
      inVideos: fertig.ziel.inVideos,
      inMessenger: fertig.ziel.inMessenger,
      overlays: fertig.overlays,
      markiert: fertig.markiert.map((userId) => ({ userId, name: namen.get(userId) ?? '' })),
    };
    // Der Platzhalter („Deine Story" ohne Bild) weicht, die neue kommt hinter
    // die älteren eigenen — geblättert wird von alt nach neu.
    const einfuegen = (prev: Story[]) =>
      StoryRegeln.ordnen(
        [...prev.filter((s) => !(s.own && !s.mediaUri)), neu],
        'me'
      ) as Story[];
    setStories((prev) => (fertig.ziel.inMessenger ? einfuegen(prev) : prev));
    setStoriesVideos((prev) => (fertig.ziel.inVideos ? einfuegen(prev) : prev));
    setStoriesVideosAlle((prev) => (fertig.ziel.inVideos ? einfuegen(prev) : prev));

    const id = await aktion.storyAnlegen({
      mediaUrl: uri,
      mediaTyp,
      inVideos: fertig.ziel.inVideos,
      inMessenger: fertig.ziel.inMessenger,
      overlays: fertig.overlays,
      markiert: fertig.markiert,
    });
    if (!id) {
      // Eine Story, die es nirgends gibt, soll auch im eigenen Ring nicht stehen.
      const raus = (prev: Story[]) => {
        const rest = prev.filter((s) => s.id !== vorlaeufig);
        return rest.some((s) => s.own) ? rest : [StoryRegeln.platzhalter('me') as Story, ...rest];
      };
      setStories(raus);
      setStoriesVideos(raus);
      setStoriesVideosAlle(raus);
      // Kasten 9.10: Aufnahme und Bearbeitung kommen zurück.
      const editor = davor.overlay;
      if (editor?.kind === 'storyEditor') setOffeneStorys((prev) => [...prev, () => {
        if (davor.medium) setKameraMedium(davor.medium.fuer, davor.medium.medium);
        setArea(davor.area);
        setSubs((prev) => ({ ...prev, [davor.area]: davor.sub }));
        setOverlay({ ...editor, stand: fertig.overlays });
      }]);
      return;
    }
    // Gezeigt wird, was gespeichert ist: Eine abgelehnte Markierung (blockiert, lässt sich nicht markieren) verschwindet auch hier.
    const { data: da } = fertig.markiert.length && sbClient
      ? await sbClient.from('stories').select('overlays, bearbeitet_am').eq('id', id).maybeSingle() : { data: null };
    const gespeichert = da ? { overlays: da.overlays ? StoryRegeln.overlaysPruefen(da.overlays) : null, bearbeitetAm: da.bearbeitet_am ?? undefined } : {};
    storysAendern((prev) => prev.map((s) => (s.id === vorlaeufig ? { ...s, id, ...gespeichert } : s)));
    // Was gerade entschieden wurde, gehört in die Rückmeldung.
    setNotice(
      fertig.ziel.inVideos && fertig.ziel.inMessenger
        ? 'Deine Story ist online — im Messenger und unter Videos'
        : fertig.ziel.inVideos
          ? 'Deine Story ist online — nur unter Videos'
          : 'Deine Story ist online — nur im Messenger'
    );
  };

  /** Gepostete Story ändern (OF Allein 15). Der Entwurf bleibt bei einem Fehler stehen. */
  const storyAendern = async (id: string, stand: string | undefined, overlays: StoryFertig['overlays']): Promise<string | null> => {
    if (!sbClient) return 'Dafür musst du angemeldet sein.';
    try {
      const neu = await storyBearbeiten(sbClient, id, overlays, stand);
      storysAendern((prev) => prev.map((s) => (s.id === id ? { ...s, overlays: neu.overlays, bearbeitetAm: neu.bearbeitetAm } : s)));
      setOverlay((prev) => zurueckVor(prev, ['storyEditor']));
      setNotice(neu.abgelehnt
        ? `Story geändert. ${neu.abgelehnt === 1 ? 'Eine Person lässt' : `${neu.abgelehnt} Personen lassen`} sich nicht markieren.`
        : 'Story geändert');
      return null;
    } catch (e: any) {
      // Anderer Stand in der Datenbank: übernehmen, sonst scheitert auch das neu geöffnete Bearbeiten daran.
      if (e?.code === '55000') {
        const { data } = await sbClient.from('stories').select('overlays, bearbeitet_am').eq('id', id).maybeSingle();
        if (data) {
          const da = StoryRegeln.overlaysPruefen(data.overlays);
          storysAendern((prev) => prev.map((s) => (s.id === id ? { ...s, overlays: data.overlays ? da : null, bearbeitetAm: data.bearbeitet_am ?? undefined } : s)));
          // Genau das steht schon da: Nur die Antwort des ersten Versuchs ging verloren.
          const kern = (o: StoryFertig['overlays']) => JSON.stringify([o.filter, o.texte, o.markiert.map((m) => [m.userId, m.x, m.y])]);
          if (data.bearbeitet_am !== (stand ?? null) && kern(da) === kern(StoryRegeln.overlaysPruefen(overlays))) {
            setOverlay((prev) => zurueckVor(prev, ['storyEditor']));
            setNotice('Story geändert');
            return null;
          }
        }
      }
      return e?.message || 'Das ließ sich nicht speichern. Versuch es noch einmal.';
    }
  };

  /** Kasten 11.4: genau die gelöschte Story heraus, nicht „die eigene". */
  const storyEntfernen = (story: Story) => {
    const vorher = { messenger: stories, videos: storiesVideos, alle: storiesVideosAlle };
    const raus = (prev: Story[]) => {
      const rest = prev.filter((s) => s.id !== story.id);
      return rest.some((s) => s.own) ? rest : [StoryRegeln.platzhalter('me') as Story, ...rest];
    };
    setStories(raus);
    setStoriesVideos(raus);
    setStoriesVideosAlle(raus);
    setNotice('Deine Story wurde gelöscht');
    if (story.id && !story.id.startsWith('neu-')) {
      aktion.storyLoeschen(story.id, () => {
        setStories(vorher.messenger);
        setStoriesVideos(vorher.videos);
        setStoriesVideosAlle(vorher.alle);
      });
    }
  };

  // Antwort auf eine Story: sie landet im Chat mit dieser Person, und der Chat
  // oeffnet sich direkt — sonst waere die Antwort nirgends zu sehen.
  /*
   * Auf eine Story antworten.
   *
   * Die Antwort ist eine ganz gewoehnliche Nachricht im Chat mit dieser
   * Person — die Datenbank kennt keine Story-Antwort. Vorher blieb sie im
   * Bildschirm: der Chat, den die App dafuer aufmachte, hatte eine erfundene
   * Kennung, und beim Empfaenger kam nie etwas an.
   */
  const replyToStory = async (story: Story, text: string, nochDa: () => boolean) => {
    const person = daten.users[story.userId];
    const chatId = await aktion.storyAntwort(story.id, text);
    if (!chatId) return false;

    const vorhanden = chats.find((c) => c.id === chatId);
    const chat: Chat = vorhanden
      ? { ...vorhanden, preview: text, time: now() }
      : {
          id: chatId,
          name: person?.name ?? story.name,
          userId: story.userId,
          isGroup: false,
          preview: text,
          time: now(),
          unreadCount: 0,
        };
    setChats((prev) =>
      vorhanden ? prev.map((c) => (c.id === chatId ? chat : c)) : [chat, ...prev]
    );

    setNotice(`Antwort an ${person?.name ?? story.name} gesendet`);
    // Inzwischen weitergeblättert oder geschlossen: dort bleiben, ein neuer Entwurf ginge sonst verloren.
    if (!nochDa()) return true;
    // Ohne die Nachricht als Zusatz: sie steht jetzt in der Datenbank und
    // kommt beim Oeffnen des Chats von dort — sonst staende sie doppelt da.
    oeffneChat(chat);
    return true;
  };

  /*
   * Eine Community oeffnet ihre Seite, nicht mehr direkt einen Chat.
   * Prototyp-Frame "CH + Kanal": erst Kopfbild, Biografie und die
   * Unterthemen, und ein Chat steckt hinter einem Unterthema.
   */
  const openCommunity = (community: Community) =>
    setOverlay({ kind: 'community', communityId: community.id });

  /** Der Chat eines Unterthemas. */
  const oeffneUnterthema = (community: Community, unterthema: Unterthema, stelle?: Omit<Sprungbitte, 'nr'>) =>
    oeffneChat({
      id: unterthema.id,
      name: `${community.name} · ${unterthema.name}`,
      isGroup: true,
      memberIds: new Array(Math.max(community.members - 1, 0)).fill(''),
      preview: unterthema.themen.join(' · '),
      time: '',
      unreadCount: 0,
    }, undefined, community, stelle);

  /** Eine Nachricht aus einer Liste außerhalb des Chats öffnen (Speicher verwalten). */
  const nachrichtOeffnen = async (chatId: string, quelle: 'chat' | 'kanal', nachrichtId: string) => {
    if (quelle === 'chat') {
      const chat = [...chats, ...daten.communityChats].find((c) => c.id === chatId);
      return chat ? oeffneChat(chat, undefined, undefined, { nachrichtId }) : setNotice('Diesen Chat gibt es nicht mehr');
    }
    try {
      const hat = (c?: Community) => c?.unterthemen?.find((u) => u.id === chatId);
      const community = daten.communities.find((c) => hat(c)) ?? (sbClient && eigenId ? await ladeCommunityZuUnterthema(sbClient, eigenId, chatId) : undefined);
      const unterthema = hat(community);
      if (!community || !unterthema) return setNotice('Dieses Unterthema gibt es nicht mehr');
      oeffneUnterthema(community, unterthema, { nachrichtId });
    } catch { setNotice('Das Unterthema ließ sich nicht öffnen'); }
  };

  /* ---------------- Glocke, Plus und Menü im eigenen Profil -------------- */
  /*
   * Prototyp-Frames "VP + Mitteilung / erstellen / Einstellung" und die
   * Gegenstuecke "CP + ...". Das Menue springt in die Einstellungen zum
   * passenden Abschnitt - die Punkte stehen dort schon, eine zweite Liste
   * waere nur auseinandergelaufen.
   */
  const profilAktion = (key: string) => {
    const bereich: MitteilungsBereich = area === 'communities' ? 'communities' : 'videos';
    setProfilBereich(bereich);

    if (key === 'bell') return setSheet('mitteilungen');
    if (key === 'create') return setSheet('erstellen');
    setSettingsNur(null);
    setSettingsListe(null);
    setSettingsSprung(bereich === 'communities' ? 'communitys' : 'videos');
    setSettingsVonBereich(area);
    setArea('settings');
  };

  /*
   * "Profil bearbeiten" oeffnet ein kleines Blatt ueber dem Profil.
   *
   * Bis zum 09.09.2026 sprang der Knopf in die Einstellungen zum Abschnitt
   * Konto. Henrik am 07.09.2026: „Profil bearbeiten soll kleines Popup
   * oeffnen, nicht zu Einstellungen leiten." Er hat recht — man will drei
   * Felder aendern und wieder da sein, wo man war; stattdessen landete man
   * in einem fremden Bereich und musste sich zurueckarbeiten.
   *
   * Es ist trotzdem nur ein Formular: dieselben Felder wie in den
   * Einstellungen, derselbe Weg in die Datenbank (`profilSpeichernWarten`). Die
   * Website macht es seit laengerem so (`openProfilBearbeiten`).
   */
  /**
   * Stand der Felder, solange das Blatt offen ist oder die Seite „Profilbild
   * bearbeiten“ davor liegt. Auch das Vor des Browsers führt auf diese Seite.
   */
  const profilEntwurf = useRef<{ konto: string; wo: string; werte: Record<string, string> } | null>(null);
  const warProfilbild = useRef(false);
  const profilBearbeiten = (entwurf?: Record<string, string>) => {
    // Das Blatt übernimmt die Werte nur beim Öffnen: vor dem Laden bliebe es
    // leer, und Speichern würde Biografie und Link überschreiben (24.12.2026).
    if (daten.nochNichtDa || !profil.eigenesProfil.name) return setNotice(daten.nochNichtDa ?? 'Dein Profil ließ sich nicht laden. Bitte versuch es später noch einmal.');
    /*
     * Kasten 1.3–1.5 (Feedback 28.09.2026): „Erstelle noch so ne kleine
     * Schrift wie ‚weitere Bearbeitungen unter Einstellungen'. Wenn man da
     * drauf drückt, kommt man in die Einstellungen … Füge diese Aktion auch
     * unter Videos und Messenger hinzu." Das Blatt ist für alle drei Profile
     * dasselbe, also steht der Hinweis in allen dreien. Ziel ist der
     * vorhandene Abschnitt „Konto" (dort „Profil bearbeiten", Telefonnummer,
     * Passwort …); der Zurück-Pfeil führt wieder ins Profil, aus dem man kam.
     * Gleicher Text und gleiches Ziel auf der Website (openProfilBearbeiten).
     */
    /*
     * Nachtrag 10.10.2026: der Hinweis führt nicht mehr in den Abschnitt
     * Konto, sondern direkt auf die große Seite „Profil bearbeiten“ (dort
     * führt auch Einstellungen → Konto → „Profil bearbeiten“ hin). Der
     * Zurück-Pfeil der Seite führt wieder ins Profil, aus dem man kam.
     */
    let speichert = false;
    const zuDenEinstellungen = () => {
      // Sonst verschwände ein Fehler mit dem Blatt.
      if (speichert) return;
      profilEntwurf.current = null;
      setFormular(null);
      setOverlay({ kind: 'profilBearbeiten' });
    };
    setFormular({
      title: 'Profil bearbeiten',
      // Kasten 12.5: das Profilbild gehört mit hierher.
      kopf: (
        <ProfilbildKopf
          name={profil.eigenesProfil.name}
          onBearbeiten={() => {
            if (speichert) return;
            setFormular(null);
            setOverlay({ kind: 'profilbild' });
          }}
        />
      ),
      onWerte: (werte) => { profilEntwurf.current = { konto: daten.ichId, wo: `${area}/${sub}`, werte }; },
      onZu: () => { profilEntwurf.current = null; },
      ohneFokus: true,
      unten: <WeitereEinstellungenHinweis onPress={zuDenEinstellungen} />,
      felder: [
        { key: 'name', label: 'Name', pflicht: true },
        { key: 'bio', label: 'Biografie', typ: 'mehrzeilig' },
        { key: 'link', label: 'Link' },
      ],
      knopf: 'Speichern',
      vorbelegung: {
        name: profil.eigenesProfil.name,
        bio: profil.eigenesProfil.bio,
        link: profil.eigenesProfil.link,
        ...entwurf,
      },
      // F-02: erst nach dem Speichern melden; ein Fehler bleibt im Blatt stehen.
      absenden: async (werte) => {
        speichert = true;
        // Nur, was geändert wurde: Unberührtes darf einen neueren Stand (zweites Gerät) nicht überschreiben.
        const { name, bio, link } = profil.eigenesProfil;
        const neu = { name: werte.name?.trim() || name, bio: werte.bio ?? bio, link: werte.link ?? link };
        const fehler = await profil.profilSpeichernWarten({
          ...(neu.name !== name && { name: neu.name }),
          ...(neu.bio !== bio && { bio: neu.bio }),
          ...(neu.link !== link && { link: neu.link }),
        }).finally(() => {
          speichert = false;
        });
        if (fehler) return fehler;
        profilEntwurf.current = null;
        setFormular(null);
        setNotice('Profil gespeichert');
        return null;
      },
    });
  };
  // Von der Bildseite zurück (Pfeil, Browser, Android): das Blatt mit dem Getippten wieder öffnen.
  useEffect(() => {
    const davor = warProfilbild.current;
    warProfilbild.current = overlay?.kind === 'profilbild';
    if (!davor || warProfilbild.current) return;
    const entwurf = profilEntwurf.current;
    if (entwurf && !overlay && entwurf.konto === daten.ichId && entwurf.wo === `${area}/${sub}`) profilBearbeiten(entwurf.werte);
    else profilEntwurf.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay]);

  /**
   * Einen Treffer aus Suche oder Explorer oeffnen.
   *
   * Ein Querformat-Video hat einen eigenen Bildschirm. Reels und Beitraege
   * haben keinen — sie leben in ihren Feeds, und dorthin geht es, genau wie
   * bei einer Mitteilung. Vorher gaben alle drei nur einen Hinweistext aus.
   */
  const eintragOeffnen = (art: 'reel' | 'clip' | 'beitrag', id: string) => {
    if (art === 'clip') return setOverlay({ kind: 'clip', clipId: id });
    // Kasten 1.3: merken, wo man stand — der Pfeil am Beitrag führt dorthin.
    const hier = standort.current;
    if (hier.overlay || hier.area !== 'videos' || hier.beitrag !== id) setBeitragDavor(hier);
    feedMerk.current = { ...feedMerk.current }; // der alte Stand gehört zu `hier`
    delete feedMerk.current[`${art === 'beitrag' ? 'home' : 'portrait'}:${id}`];
    setEinzelZiel(id);
    setOverlay(null);
    setSettingsVonBereich(null);
    setArea('videos');
    setSubs((prev) => ({ ...prev, videos: art === 'beitrag' ? 'home' : 'portrait' }));
    // Und nicht nur in den Feed, sondern an die Stelle darin. Ohne das landet
    // man ganz oben und sucht den Beitrag von Hand — siehe `startBei` in
    // HomeFeedScreen.
    setStartBeitrag(id);
  };

  /**
   * Eine Kachel im Profilraster öffnen.
   *
   * Bis zum 18.09.2026 gab ein Fingertipp darauf nur „Beitrag: <kennung>" als
   * Hinweis aus — in beiden Profilen, im eigenen wie im fremden. Das Raster
   * sah aus wie eine Übersicht und war eine Wand.
   *
   * Wohin es geht, entscheidet `kind` aus der Datenbank, nicht der Reiter:
   * unter „Reposts" steht ebenso gut ein Querformat-Video wie ein Bild.
   */
  const kachelOeffnen = async (
    kachel: { id: string; kind?: string; art?: string; eigen?: boolean },
    erneutPruefen = false,
  ) => {
    const lokal = kachel.eigen && /^[pvq]_\d+$/.test(kachel.id)
      && [...profil.eigeneBeitraege, ...profil.eigeneVideos, ...profil.clips].some((p) => p.id === kachel.id);
    try {
      // Ältere Mitteilungen speichern bei Clips und Reels teilweise dieselbe Zielart.
      const kind = lokal ? kachel.art || kachel.kind || 'post' : await daten.beitragNachladen(kachel.id, erneutPruefen);
      if (aktuelleAnmeldung.current !== eigenId) return;
      if (!kind) return setNotice('Dieser Beitrag ist nicht verfügbar.');
      eintragOeffnen(kind === 'clip' ? 'clip' : kind === 'reel' ? 'reel' : 'beitrag', kachel.id);
    } catch {
      if (aktuelleAnmeldung.current === eigenId) setNotice('Dieser Beitrag konnte nicht geladen werden.');
    }
  };

  /**
   * Ein Treffer aus dem Explorer. Ortsseiten zeigen auch Beiträge, die nicht im Bestand
   * sind (OF Allein 22): Feed und Player finden sie erst nach dem Nachladen.
   */
  const trefferOeffnen = (art: 'reel' | 'clip' | 'beitrag', id: string) => {
    const da = [...daten.posts, ...daten.videos, ...daten.clips, ...profil.eigeneBeitraege, ...profil.eigeneVideos, ...profil.clips].some((e) => e.id === id);
    if (da) eintragOeffnen(art, id); else void kachelOeffnen({ id });
  };

  /**
   * Eine Einladung (Link oder QR-Code) zeigt erst, wohin sie führt. Mitglied
   * wird man nur über „Beitreten“ (OF Allein 17, DSA-Leitlinien Rn. 78 f).
   * Wer schon dabei ist, landet gleich in der Community.
   */
  const einladungNummer = useRef(0);
  const einladungOeffnen = async (code: string, kanalOeffnen = false) => {
    const nummer = ++einladungNummer.current;
    const e = await profil.einladungAnsehen(code);
    // Zwei Einladungen kurz nacheinander: Die zuletzt geöffnete gilt.
    if (aktuelleAnmeldung.current !== eigenId || nummer !== einladungNummer.current) return;
    if ('fehler' in e) return setNotice(e.fehler);
    // Nur öffnen, nicht annehmen: Wer inzwischen ausgetreten ist, träte sonst ungefragt wieder bei.
    if (e.mitglied) return einladungZiel(e.communityId, e.kanalId, kanalOeffnen, nummer);
    setFormular({
      title: 'Einladung',
      felder: [],
      knopf: 'Beitreten',
      kopf: <EinladungVorschau e={e} />,
      absenden: () => einladungAnnehmen(code, kanalOeffnen, nummer),
    });
  };

  /** Gibt einen Fehlertext zurück, dann bleibt die Rückfrage offen. */
  const einladungAnnehmen = async (code: string, kanalOeffnen: boolean, nummer: number): Promise<string | null> => {
    // Die Rückfrage kann einen Kontowechsel überdauern, auch einen in einem anderen Tab. Den kennt
    // nur die Sitzung selbst: Beitreten darf nur, wer gefragt wurde.
    // Der Aufruf trägt deren Anmeldung selbst mit (kontoToken), auch wenn dazwischen gewechselt wird.
    const ergebnis = await profil.einladungAnnehmen(code, eigenId ?? '');
    if (ergebnis.kontoGewechselt) { setNotice('Du hast das Konto gewechselt. Öffne die Einladung bitte noch einmal.'); return null; }
    if (aktuelleAnmeldung.current !== eigenId) return null;
    if (ergebnis.fehler || !ergebnis.communityId) {
      return ergebnis.fehler ?? 'Diese Einladung gibt es nicht mehr';
    }
    setNotice('Einladung angenommen');
    await einladungZiel(ergebnis.communityId, ergebnis.kanalId ?? null, kanalOeffnen, nummer);
    return null;
  };

  const einladungZiel = async (communityId: string, kanalId: string | null, kanalOeffnen: boolean, nummer: number) => {
    // Inzwischen eine andere Einladung geöffnet: Die zuletzt geöffnete bestimmt, wohin es geht.
    const gilt = () => aktuelleAnmeldung.current === eigenId && nummer === einladungNummer.current;
    if (!gilt()) return;
    setArea('communities');
    if (kanalOeffnen && kanalId && sbClient && eigenId) {
      try {
        const community = await ladeCommunityZuUnterthema(sbClient, eigenId, kanalId);
        if (!gilt()) return;
        const unterthema = community?.unterthemen?.find((kanal) => kanal.id === kanalId);
        if (community && unterthema) {
          communityMerken(community, true);
          return oeffneUnterthema(community, unterthema);
        }
      } catch {
        if (!gilt()) return;
      }
    }
    setOverlay({ kind: 'community', communityId });
  };

  const browserLinkBearbeitet = useRef<string | null>(null);
  const browserLinkOeffnen = useRef(async () => {});
  browserLinkOeffnen.current = async () => {
    const ziel = browserZiel();
    if (!ziel || !sbClient || !eigenId) return;
    const schluessel = `${ziel.art}:${ziel.id}`;
    if (browserLinkBearbeitet.current === schluessel) return;
    browserLinkBearbeitet.current = schluessel;
    browserZielEntfernen(ziel);
    try {
      if (ziel.art === 'einladung') return await einladungOeffnen(ziel.id, true);
      if (ziel.art === 'beitrag') return await kachelOeffnen({ id: ziel.id }, true);
      const antwort = await webApi<{ id?: string; story?: Story }>(
        sbClient, `/api/teilen/${ziel.art}/${encodeURIComponent(ziel.id)}`,
      );
      if (aktuelleAnmeldung.current !== eigenId) return;
      if (ziel.art === 'profil' && antwort.id) return openPublicProfile(antwort.id);
      if (ziel.art === 'story' && antwort.story) {
        return setOverlay({ kind: 'story', story: antwort.story, liste: [antwort.story] });
      }
      setNotice(ziel.art === 'profil' ? 'Dieses Profil ist nicht verfügbar.' : 'Diese Story ist nicht verfügbar.');
    } catch {
      if (aktuelleAnmeldung.current === eigenId) setNotice('Der Link ließ sich nicht öffnen.');
    }
  };

  useEffect(() => {
    if (Platform.OS === 'web' && sbClient && eigenId) void browserLinkOeffnen.current();
  }, [sbClient, eigenId]);

  const standort = useRef<BeitragDavor>(null!);
  standort.current = { area, sub, overlay, beitrag: einzelZiel, davor: beitragDavor, settingsVon: settingsVonBereich, settingsNur, settingsListe, sucheVon: profilSucheVon, feed: feedMerk.current };

  /** Eine frühere Stelle wieder öffnen — für den Pfeil am Beitrag und das Zurück des Browsers. */
  const stelleOeffnen = (stelle: BeitragDavor) => {
    zurueckGemeint.current = true;
    setArea(stelle.area);
    setSubs((prev) => ({ ...prev, [stelle.area]: stelle.sub }));
    // Die Ansicht aus der offenen Kette nehmen: dort steht ihr neuester Stand.
    const nr = stelle.overlay?.merk?.nr;
    setOverlay((prev) => ohneChats(kette(prev).find((o) => nr && o.merk?.nr === nr) ?? stelle.overlay, verlasseneChats.current));
    setEinzelZiel(stelle.beitrag);
    // Wurde im Feed weitergewischt, gilt die gemerkte Stelle und nicht mehr der Beitrag, mit dem er aufging.
    feedMerk.current = stelle.feed;
    const gemerkt = stelle.beitrag ? feedMerk.current[`${stelle.sub}:${stelle.beitrag}`] : undefined;
    setStartBeitrag(gemerkt?.y === undefined ? stelle.beitrag : null);
    setBeitragDavor(stelle.davor);
    setSettingsVonBereich(stelle.settingsVon);
    setSettingsNur(stelle.settingsNur);
    setSettingsListe(stelle.settingsListe);
    setProfilSucheVon(stelle.sucheVon);
    if (stelle.area === 'videos' && stelle.sub === 'profile') profilBeitragOffen.current = false;
  };
  const beitragZurueck = beitragDavor && einzelZiel ? () => stelleOeffnen(beitragDavor) : undefined;

  const ausKamera = (formular || karussellStart) && kameraMedium ? beitragKamera : null;
  useBrowserNavigation({
    area, sub, overlay: ausKamera ?? overlay, beitrag: einzelZiel, davor: beitragDavor, settingsVon: settingsVonBereich, settingsNur, settingsListe, sucheVon: profilSucheVon, feed: feedMerk.current,
    // Die Ansicht selbst, nicht ihr Inhalt: dasselbe Profil kann zweimal in
    // der Kette stehen, und eine Story blättert weiter, ohne ein Schritt zu sein.
    overlaySchluessel: ansichtNr(ausKamera ?? overlay, einzelZiel, beitragDavor),
  }, (ansicht) => {
    setSheet(null);
    setFormular(null);
    setErstellen(null);
    setTeilenZiel(null);
    const offen = ohneChats(ansicht.overlay, verlasseneChats.current);
    const gezeigt = offen === ansicht.overlay ? ansicht : { ...ansicht, overlay: offen, overlaySchluessel: ansichtNr(offen, ansicht.beitrag, ansicht.davor) };
    stelleOeffnen(gezeigt);
    return gezeigt;
  }, zurueckGemeint, () => {
    // Browser-Zurück geht in der Kamera dieselben Schritte wie die Zurück-Taste.
    if (overlay?.kind === 'livestream') return true;
    if (aufnahmeFuerChat) { setAufnahmeFuerChat(null); return true; }
    if (formularSendet.current) return true;
    if (medienEditorZurueck.current?.()) return true;
    if (ausKamera) {
      setFormular(null);
      if (formular?.entwurf && beitragEntwurf.current.medien) { setKarussellStart(beitragEntwurf.current.medien); return true; }
      setKarussellStart(null);
      zurAufnahme();
      return true;
    }
    return !!kameraZurueck.current?.();
  });

  const abschnittWaehlen = (id: string | null) => {
    if (id) delete settingsMerk.current[id];
    else zurueckGemeint.current = true;
    setSettingsListe(null);
    setSettingsNur(id);
  };
  const listeMelden = (art: string | null) => {
    if (art === settingsListe) return;
    if (!art) zurueckGemeint.current = true;
    setSettingsListe(art);
  };
  /** Aus der Profilsuche zurück in die Liste der Einstellungen, aus der sie aufging. */
  const sucheZurueck = area === 'videos' && sub === 'search' && profilSucheVon ? () => {
    zurueckGemeint.current = true;
    setProfilListeZurueck(profilSucheVon);
    setProfilSucheVon(null);
    setSettingsSprung('videos');
    setArea('settings');
  } : undefined;
  const einSchrittZurueck = () => {
    if (overlay) setOverlay(overlay.zurueck ?? null);
    else if (beitragZurueck) beitragZurueck();
    else if (area === 'settings' && settingsNur) abschnittWaehlen(null);
    else if (sucheZurueck) sucheZurueck();
    else return false;
    return true;
  };
  const settingsZurueck = (bereich: AreaKey) => {
    zurueckGemeint.current = true;
    setArea(bereich);
    setSubs((prev) => ({ ...prev, [bereich]: 'profile' }));
    setSettingsVonBereich(null);
    setSettingsSprung(null);
  };

  useBrowserTasten((taste) => {
    if (taste !== 'Escape' || document.querySelector('[role="dialog"][aria-modal="true"]')) return false;
    // Wie die Zurück-Taste: Einen Livestream beendet nur sein eigener Knopf.
    if (overlay?.kind === 'livestream') return true;
    return !!kameraZurueck.current?.() || einSchrittZurueck();
  });

  /*
   * Die Zurück-Taste von Android geht denselben Schritt wie der Pfeil. Ohne
   * Rückweg bleibt es beim Verhalten des Systems. Offene Blätter sind Modale
   * und fangen die Taste selbst ab.
   */
  const systemZurueck = useRef<() => boolean>(() => false);
  systemZurueck.current = () => {
    // Kamera: erst von der Zielfrage zur Aufnahme und von dort zurück zum Sucher.
    if (kameraZurueck.current?.()) return true;
    // Anruf und Livestream beendet nur ihr eigener Knopf.
    if (overlay?.kind === 'call' || overlay?.kind === 'livestream') return true;
    if (einSchrittZurueck()) return true;
    if (area !== 'settings' || !settingsVonBereich) return false;
    settingsZurueck(settingsVonBereich);
    return true;
  };
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const abo = BackHandler.addEventListener('hardwareBackPress', () => systemZurueck.current());
    return () => abo.remove();
  }, []);

  /** Eine Mitteilung fuehrt dorthin, wo sie herkommt. */
  const mitteilungOeffnen = (ziel: MitteilungsZiel, text = '') => {
    if (ziel.art === 'instant') { setArea('messenger'); setSubs((p) => ({ ...p, messenger: 'chats' })); setInstantSprung(ziel.id); return; }
    /*
     * Kasten RS 3: Rechtsmitteilung (Schema 102). Wer betroffen ist, bekommt
     * den Hinweis auf den Kontostatus, wer gemeldet hat, auf „Meine Meldungen“ —
     * so steht es im Satz der Datenbank. Wie die Website (mitteilungOeffnen).
     */
    if (ziel.art === 'meldung') {
      setSettingsNur(null);
      setSettingsListe(null);
      setSettingsSprung(/Kontostatus/.test(text) ? 'kontostatus' : 'meinemeldungen');
      setSettingsVonBereich(area);
      return setArea('settings');
    }
    if (ziel.art === 'profile' || ziel.art === 'user') return openPublicProfile(ziel.id);
    // Chat-Anfrage und Messenger-Anfrage führen in den Chat, um den es geht.
    if (ziel.art === 'chat') {
      const chat = [...chats, ...daten.communityChats].find((c) => c.id === ziel.id);
      return chat ? oeffneChat(chat) : setNotice('Diesen Chat gibt es nicht mehr');
    }
    /*
     * Kasten 11.6: „hat dich in einer Story markiert" öffnet genau diese
     * Story — solange sie noch läuft. Die markierte Person darf sie lesen
     * (Regel „Aktuelle Storys lesen": ist_story_markiert), auch ohne Kontakt.
     */
    if (ziel.art === 'story') {
      const story = [...stories, ...storiesVideosAlle].find((s) => s.id === ziel.id);
      if (!story) return setNotice('Diese Story ist nicht mehr online');
      return setOverlay({ kind: 'story', story, liste: [story] });
    }
    /*
     * Kasten 8.3: „Push to Talk beitreten?" führt ins Unterthema, in dem
     * gesprochen wird — dort sitzt der Knopf (8.2).
     */
    if (ziel.art === 'channel') {
      const com = daten.communities.find((c) => (c.unterthemen ?? []).some((u) => u.id === ziel.id));
      const ut = com?.unterthemen?.find((u) => u.id === ziel.id);
      if (com && ut) return oeffneUnterthema(com, ut);
      if (!sbClient || !eigenId) return setNotice('Dieses Unterthema gibt es nicht mehr');
      return void ladeCommunityZuUnterthema(sbClient, eigenId, ziel.id)
        .then((community) => {
          if (aktuelleAnmeldung.current !== eigenId) return;
          const unterthema = community?.unterthemen?.find((u) => u.id === ziel.id);
          if (!community || !unterthema) return setNotice('Dieses Unterthema gibt es nicht mehr');
          communityMerken(community, true);
          oeffneUnterthema(community, unterthema);
        })
        .catch(() => {
          if (aktuelleAnmeldung.current === eigenId) setNotice('Das Unterthema ließ sich nicht öffnen');
        });
    }
    if (ziel.art === 'community') {
      const community = profil.communities.find((c) => c.id === ziel.id);
      return community ? openCommunity(community) : setNotice('Diese Community gibt es nicht mehr');
    }
    /*
     * Kommentar (Antwort, Herz daran, @ darin): die Mitteilung kennt nur den
     * Kommentar. Bis zum 12.10.2026 ging es deshalb nur in den Feed. Jetzt:
     * Beitrag nachsehen, dort hin, Kommentarblatt beim Kommentar. Gleich auf
     * der Website (mitteilungOeffnen, 'comment').
     */
    if (ziel.art === 'comment' && sbClient) {
      return void kommentarOrt(sbClient, ziel.id).then(async (ort) => {
        if (aktuelleAnmeldung.current !== eigenId) return;
        if (!ort) return setNotice('Diesen Kommentar gibt es nicht mehr');
        const kind = await daten.beitragNachladen(ort.beitragId, true);
        if (aktuelleAnmeldung.current !== eigenId) return;
        if (!kind) return setNotice('Dieser Beitrag ist nicht verfügbar.');
        if (kind === 'clip') return setOverlay({ kind: 'clip', clipId: ort.beitragId, kommentar: ziel.id });
        eintragOeffnen(kind === 'reel' ? 'reel' : 'beitrag', ort.beitragId);
        setStartKommentar({ beitrag: ort.beitragId, kommentar: ziel.id });
      }).catch(() => {
        if (aktuelleAnmeldung.current === eigenId) setNotice('Dieser Beitrag konnte nicht geladen werden.');
      });
    }
    if (ziel.art === 'clip' || ziel.art === 'post' || ziel.art === 'video') {
      return void kachelOeffnen({ id: ziel.id }, true);
    }
    setNotice('Das Ziel dieser Mitteilung ist nicht verfügbar');
  };

  /**
   * Aus der Wahl im Formular ein Datum machen — oder null fuer sofort.
   *
   * Liegt "Heute Abend" schon hinter uns, wird daraus der naechste Abend.
   * Ohne diese Pruefung waere der geplante Zeitpunkt in der Vergangenheit,
   * und der Beitrag erschiene sofort — das Gegenteil dessen, was gewaehlt
   * wurde.
   */
  const geplantAb = (wahl?: string): string | null => {
    if (!wahl || wahl === 'Sofort') return null;
    const wann = new Date();

    if (wahl === 'In einer Stunde') {
      wann.setHours(wann.getHours() + 1);
      return wann.toISOString();
    }
    if (wahl === 'Heute Abend') {
      wann.setHours(19, 0, 0, 0);
      if (wann <= new Date()) wann.setDate(wann.getDate() + 1);
      return wann.toISOString();
    }
    // Morgen frueh
    wann.setDate(wann.getDate() + 1);
    wann.setHours(8, 0, 0, 0);
    return wann.toISOString();
  };

  const zeitpunktText = (wahl?: string) => (wahl ?? 'später').toLowerCase();

  const erstelle = async (punkt: ErstellenPunkt) => {
    setSheet(null);

    // „Story" im Erstellen-Blatt ist ebenfalls ein genanntes Ziel.
    if (punkt === 'story') return setOverlay({ kind: 'camera', zielStory: true });
    if (punkt === 'livestream') return setOverlay({ kind: 'livestream' });

    if (punkt === 'highlight' || punkt === 'playlist') {
      const istHighlight = punkt === 'highlight';
      return setFormular({
        title: istHighlight ? 'Neues Highlight' : 'Neue Playlist',
        knopf: 'Anlegen',
        felder: [
          {
            key: 'name',
            label: 'Name',
            platzhalter: istHighlight ? 'z. B. Sommer' : 'z. B. Beste Clips',
            pflicht: true,
          },
        ],
        absenden: ({ name }) => {
          const fehler = istHighlight ? profil.highlightAnlegen(name) : profil.playlistAnlegen(name);
          if (fehler) return fehler;
          setNotice(`„${name}“ angelegt`);
          return null;
        },
      });
    }

    if (punkt === 'spende') {
      return setFormular({
        title: 'Spendenaktion',
        knopf: 'Starten',
        felder: [
          { key: 'titel', label: 'Wofür sammelst du?', platzhalter: 'z. B. Bäume für den Stadtpark', pflicht: true },
          // Kasten 12.3: Ziel freiwillig wie auf der Website, dazu eine Frist.
          { key: 'ziel', label: 'Spendenziel in Euro (freiwillig)', typ: 'zahl', platzhalter: '500' },
          { key: 'frist', label: 'Läuft bis (freiwillig)', platzhalter: 'TT.MM.JJJJ' },
          { key: 'text', label: 'Beschreibung (freiwillig)', typ: 'mehrzeilig', platzhalter: 'Worum geht es?' },
        ],
        absenden: (werte) => {
          // Eine Regel für App und Website: gemeinsam/spende.js.
          const e = Spende.ausFormular(werte);
          if (!e.ok) return e.fehler;
          profil.spendeSetzen(e.spende);
          setNotice('Spendenaktion läuft');
          return null;
        },
      });
    }

    /*
     * Umfragen. Das Handbuch nennt sie an drei Stellen — bei Beitraegen, bei
     * Storys und in Community-Kanaelen —, in der App gab es sie bis zum
     * 01.09.2026 an keiner.
     *
     * Eine Umfrage ist hier ein Beitrag ohne Bild, an dem eine Umfrage
     * haengt. Das ist bewusst so: sonst braeuchte sie einen eigenen Platz im
     * Feed, eine eigene Kachel im Profil und eine eigene Zeile in der Suche.
     */
    if (punkt === 'umfrage') {
      return setFormular({
        title: 'Neue Umfrage',
        knopf: 'Veröffentlichen',
        felder: [
          { key: 'frage', label: 'Deine Frage', typ: 'mehrzeilig', pflicht: true },
          { key: 'a1', label: 'Antwort 1', pflicht: true },
          { key: 'a2', label: 'Antwort 2', pflicht: true },
          { key: 'a3', label: 'Antwort 3 (freiwillig)' },
          { key: 'a4', label: 'Antwort 4 (freiwillig)' },
          {
            key: 'ende',
            label: 'Läuft',
            typ: 'auswahl',
            auswahl: ['Ohne Ende', '24 Stunden', '3 Tage', '7 Tage'],
          },
        ],
        absenden: async ({ frage, a1, a2, a3, a4, ende }) => {
          const stunden = { 'Ohne Ende': 0, '24 Stunden': 24, '3 Tage': 72, '7 Tage': 168 }[
            ende ?? 'Ohne Ende'
          ];

          // Vor dem Schließen: Bei einem Treffer bleibt der Text im Blatt.
          const treffer = await aktion.wortfilter(frage, 'beitrag');
          if (treffer) return wortfilterText(treffer.wort);
          void (async () => {
            const beitragId = await aktion.beitragMitId({ beschreibung: frage, ort: '' });
            if (!beitragId) return;

            const umfrageId = await aktion.umfrageAnlegen(
              { art: 'post', id: beitragId },
              {
                frage,
                antworten: [a1, a2, a3, a4].filter(Boolean),
                endetNachStunden: stunden || undefined,
              }
            );
            if (!umfrageId) return;

            await daten.neuLaden();
            setArea('videos');
            setSubs((prev) => ({ ...prev, videos: 'home' }));
            setNotice('Umfrage veröffentlicht');
            if (Hilfe.istKrise(frage)) setTimeout(() => setHilfeBlatt(true), 450);
          })();
          return null;
        },
      });
    }

    if (punkt === 'kanal') {
      // Kasten 28/16: eigene Seite nach Figma „CP + Kanal erstellen“ statt
      // des Blatts mit Name und Thema. Namensprüfung gegen alle Communitys
      // macht profil.communityErstellen, bevor etwas angelegt wird.
      return setErstellen({ art: 'community' });
    }

    /*
     * Beitrag, Reels und Querformat: erst aufnehmen, dann beschreiben.
     *
     * Aufgenommen wird in der Kamera der App, nicht mehr in der des Systems.
     * Bis zum 18.09.2026 stand hier `aufnehmen()` — also
     * `ImagePicker.launchCameraAsync`. Das öffnet die Kamera-App von iOS, und
     * die gibt es im Simulator nicht: Henrik kam an dieser Stelle schlicht
     * nicht weiter, ohne dass irgendetwas nach einem Fehler aussah. Die
     * eigene Kamera hat eine Galerie daneben und kommt damit auch ohne
     * Linse aus.
     */
    beitragEntwurf.current = { medien: null, werte: {}, aus: '' };
    setOverlay({ kind: 'camera', zielBeitrag: punkt as 'post' | 'reels' | 'landscape' });
  };

  /** Beitragsformular abgebrochen: zurück zur Aufnahme, sofern es aus der Kamera kam. */
  const zurAufnahme = () => {
    if (beitragKamera && kameraMediumRef.current) setOverlay(beitragKamera);
    setBeitragKamera(null);
  };
  // Ist die Kamera samt allem, was aus ihr aufging, verlassen, gilt auch ihre Aufnahme als verworfen.
  const kameraVerlassen = !!kameraMedium && !formular && !karussellStart
    && !(kameraMedium.fuer === 'messenger' ? area === 'messenger' && sub === 'camera' : kette(overlay).some((o) => ansichtSchluessel(o) === kameraMedium.fuer));
  useEffect(() => {
    const [erste] = offeneStorys;
    if (!erste || kameraMedium || formular || overlay?.kind === 'storyEditor') return;
    const uhr = setInterval(() => {
      if (kameraBelegt.current) return;
      clearInterval(uhr);
      setOffeneStorys((prev) => prev.slice(1));
      erste();
    }, 300);
    return () => clearInterval(uhr);
  }, [offeneStorys, kameraMedium, formular, overlay]);
  useEffect(() => { if (kameraVerlassen) setKameraMedium('', null); }, [kameraVerlassen]);

  /**
   * Das Formular unter einer Aufnahme — Beschreibung, Ort, Musik, Zeitpunkt.
   *
   * Steht getrennt von `erstelle`, weil es zwei Wege hierher gibt: das
   * Erstellen-Menü und die Kamera, die ihre Aufnahme hierher weiterreicht.
   */
  const beitragBeschreiben = (punkt: 'post' | 'reels' | 'landscape', uri: string, sekunden?: number, medien?: EntwurfMedium[], aufnahme?: KameraMedium) => {
    if (punkt === 'post' && !medien) {
      // Gegenprüfung R1: auch im Beitragsmodus kann die Kamera ein Video liefern.
      const video = sekunden != null || /\.(mp4|mov|m4v|webm)(\?|$)/i.test(uri);
      const mime = aufnahme?.mime ?? (!video ? undefined : /\.mov(\?|$)/i.test(uri) ? 'video/quicktime' : /\.webm(\?|$)/i.test(uri) ? 'video/webm' : 'video/mp4');
      // Der Filter der Kamera steckt schon im Bild; das Rezept hält ihn änderbar.
      const gebrannt = !video && aufnahme && uri !== aufnahme.uri;
      setKarussellStart([{
        id: neueId(), url: uri, typ: video ? 'video' : 'image', ...(mime ? { mime } : {}), ...(sekunden != null ? { sekunden } : {}),
        bytes: aufnahme?.bytes, breite: aufnahme?.breite, hoehe: aufnahme?.hoehe, original: aufnahme?.original, bild: aufnahme?.bild, schnitt: aufnahme?.schnitt,
        ...(gebrannt ? { original: { url: aufnahme.uri, mime: 'image/jpeg', breite: aufnahme.breite, hoehe: aufnahme.hoehe }, bild: { ...BILD_NEUTRAL, filter: aufnahme.filter } } : {}),
      }]);
      return;
    }
    const istBild = punkt === 'post';
    const quer = punkt === 'landscape';
    // Zurück aus dem Formular geht nichts verloren. Nur die KI-Angabe gilt den gezeigten Medien: andere Medien, neue Frage.
    const aus = medien ? medien.map((m) => m.original?.url ?? m.url).sort().join('|') : aufnahme?.original?.url ?? uri;
    const { ki: kiVorher, ...uebrige } = beitragEntwurf.current.werte;
    const werte = aus === beitragEntwurf.current.aus && kiVorher ? { ...uebrige, ki: kiVorher } : uebrige;
    const entwurf = beitragEntwurf.current = { medien: medien ?? null, werte, aus };
    setFormular({
      title: { post: 'Neuer Beitrag', reels: 'Neues Reel', landscape: 'Neues Querformat-Video' }[
        punkt
      ],
      knopf: 'Veröffentlichen',
      vorbelegung: werte,
      entwurf: true,
      onWerte: (w) => { entwurf.werte = w; },
      felder: [
        { key: 'beschreibung', label: quer ? 'Titel' : 'Beschreibung', typ: quer ? 'text' : 'mehrzeilig', pflicht: true, markierbar: true },
        { key: 'ort', label: 'Ort (freiwillig)', platzhalter: 'z. B. Köln' },
        // Punkt 38: Musik zum Beitrag - dieselbe Liste wie hinter den
        // Sound-Seiten.
        {
          key: 'music',
          label: 'Musik',
          typ: 'auswahl',
          auswahl: ['Originalton', ...daten.sounds.map((s) => `${s.title} – ${s.artist}`)],
        },
        /*
         * Kasten 7.5: welche Stelle des Songs. Daraus zaehlt die Soundseite
         * die meist verwendeten Stellen (Schema 67). Bei Originalton ohne
         * Wirkung. Dieselbe Wahl wie auf der Website.
         */
        {
          key: 'soundAb',
          label: 'Ausschnitt ab',
          typ: 'auswahl',
          auswahl: SoundStellen.ausschnitte(
            Math.max(0, ...daten.sounds.map((s) => s.hoerprobeSek || 0)) || 30
          ).map(SoundStellen.zeit),
        },
        /*
         * "Spaeter posten" aus dem Handbuch: ein vorab eingestellter Beitrag
         * wird zum geplanten Zeitpunkt hochgeladen. In der Datenbank ist das
         * `posts.publish_at`; ein Beitrag mit einem Zeitpunkt in der Zukunft
         * ist angelegt, aber noch nicht sichtbar.
         */
        {
          key: 'zeitpunkt',
          label: 'Veröffentlichen',
          typ: 'auswahl',
          auswahl: ['Sofort', 'In einer Stunde', 'Heute Abend', 'Morgen früh'],
        },
        /*
         * G15-5 (Schema 171): Herkunft angeben. Wer KI-generierte oder mit KI
         * veränderte Bilder/Videos veröffentlicht, kennzeichnet sie hier; das
         * Label sehen alle in Vorschau, Vollansicht und geteiltem Beitrag.
         * Berichtigen: Beitragsoptionen „KI-Kennzeichnung …“.
         */
        {
          key: 'ki',
          label: KiKennzeichnung.FRAGE,
          typ: 'auswahl',
          auswahl: [...KiKennzeichnung.AUSWAHL],
          // Gegenprüfung R1/4: aktiv wählen, kein stilles „Nein“.
          pflicht: true,
          ohneVorwahl: true,
        },
      ],
      absenden: async ({ beschreibung, ort, music, soundAb: abText, zeitpunkt, ki }) => {
        const gesendet = kameraMediumRef.current?.medium;
        const aufnahmeWeg = () => {
          beitragEntwurf.current = { medien: null, werte: {}, aus: '' };
          if (kameraMediumRef.current?.medium === gesendet) setKameraMedium('', null);
        };
        const spaeter = geplantAb(zeitpunkt);
        // Vor dem Hochladen: Die Datenbank lehnt es ohnehin ab (Schema 193), dann wäre die Datei umsonst oben.
        const treffer = await aktion.wortfilter(beschreibung, 'beitrag');
        if (treffer) return wortfilterText(treffer.wort);
        const hilfeDanach = () => { if (Hilfe.istKrise(beschreibung)) setTimeout(() => setHilfeBlatt(true), 450); };
        const soundAb = SoundStellen.abAus(abText, music);
        const kiGeneriert = KiKennzeichnung.ausAuswahl(ki);

        if (spaeter) {
          /*
           * Geplante Beitraege kommen nicht in den Feed. Sie dort schon zu
           * zeigen waere die naheliegende Abkuerzung und genau falsch: man
           * saehe einen Beitrag, den ausser einem selbst niemand hat.
           */
          const id = await aktion.beitragMitId({
            beschreibung,
            ort,
            musik: music,
            soundAb,
            mediaUrl: uri,
            medien,
            sekunden,
            art: istBild ? 'post' : quer ? 'clip' : 'reel',
            geplantAb: spaeter,
            kiGeneriert,
          });
          if (!id) return 'Die Aufnahme ließ sich nicht speichern';
          aufnahmeWeg();
          setNotice(`Geplant für ${zeitpunktText(zeitpunkt)}`);
          hilfeDanach();
          return null;
        }

        if (istBild) await profil.beitragAnlegen({ beschreibung, ort, mediaUri: uri, medien, music, soundAb, kiGeneriert });
        else await profil.videoAnlegen({ beschreibung, ort, quer, mediaUri: uri, music, soundAb, sekunden, kiGeneriert });

        // Gleich dorthin, wo das Neue jetzt steht.
        aufnahmeWeg();
        setArea('videos');
        setSubs((prev) => ({ ...prev, videos: istBild ? 'home' : quer ? 'landscape' : 'portrait' }));
        setNotice(istBild ? 'Beitrag veröffentlicht' : 'Video veröffentlicht');
        hilfeDanach();
        return null;
      },
    });
  };

  const teileBeitrag = (post: Post) =>
    setTeilenZiel({
      art: 'post',
      id: post.id,
      titel: post.description,
      autor: daten.users[post.userId]?.name ?? 'Unbekannt',
    });

  const teileVideo = (video: Video) =>
    setTeilenZiel({
      art: 'video',
      id: video.id,
      titel: video.description,
      autor: daten.users[video.userId]?.name ?? 'Unbekannt',
    });

  const switchArea = (next: AreaKey) => {
    setBeitragDavor(null); feedMerk.current = {};
    setEinzelZiel(null);
    setArea(next);
    setSubs((prev) => ({ ...prev, [next]: 'profile' as SubKey }));
  };

  /*
   * Eigene Bildschirmzeit (Kasten 22): welcher Bereich gerade offen ist —
   * aus Leiste, Unterpunkt und Vollbildansicht. Gezählt und gesperrt wird
   * genau dieser Bereich; Einstellungen gehören zu keinem (null) und bleiben
   * immer erreichbar. Gleiche Zuordnung auf der Website (bzAnsicht).
   */
  const bz = useBildschirmzeit();
  const bzBereich = Bildschirmzeit.bereichFuer(
    area,
    sub,
    overlay?.kind ?? null,
    overlay?.kind === 'camera' ? (overlay.zielChat ? 'chat' : overlay.zielBeitrag ? 'beitrag' : 'story') : null
  );
  const bzSetAnsicht = bz.setAnsicht;
  useEffect(() => {
    bzSetAnsicht(bzBereich);
  }, [bzBereich, bzSetAnsicht]);
  const bzGesperrt = !!bzBereich && !bz.status.offen;

  const inhalt = (() => {
  // Auch über einem offenen Chat: dort tippt man die Nummer an (Kasten 6, Dezember 2026).
  const kontaktBlatt = (
    <AddContactSheet
      visible={sheet === 'contact'}
      contacts={contacts}
      nummer={kontaktNummer}
      onClose={() => { setSheet(null); setKontaktNummer(undefined); }}
      onAdd={addContact}
      onNotice={setNotice}
      onEinladung={(code) => {
        setSheet(null);
        void einladungOeffnen(code);
      }}
    />
  );

  // Vollbildansicht eines gesperrten Bereichs: die Sperrseite statt ihrer.
  if (overlay && bzGesperrt && bzBereich) {
    return (
      <BildschirmzeitSperre
        bereich={bzBereich}
        vollbild
        onSchliessen={() => setOverlay(overlay.zurueck ?? null)}
        onNotice={setNotice}
      />
    );
  }
  const torChat = chatDerAnsicht(overlay);
  if (overlay && torChat?.gesperrt && !istOffen(torChat.id)) {
    return <ChatsperreTor key={torChat.id} onOffen={() => chatEntsperrt(torChat.id)} onZurueck={() => setOverlay(overlay.zurueck ?? null)} />;
  }
  if (overlay?.kind === 'chat') {
    return (
      <>
      <ChatDetailScreen
        key={overlay.chat.id}
        chat={overlay.chat}
        extraMessages={overlay.extra}
        geoeffneteKanalCommunity={overlay.kanalCommunity}
        springeZu={overlay.springeZu}
        merk={overlay.merk}
        onKontaktAnlegen={(nummer) => { setKontaktNummer(nummer); setSheet('contact'); }}
        onOpenMedien={() => oeffneListe(overlay.chat, 'medien', overlay.kanalCommunity ?? daten.communities.find((c) => (c.unterthemen ?? []).some((u) => u.id === overlay.chat.id)))}
        onProfilbild={() => profilbildGross(overlay.chat.isGroup ? overlay.chat.id : overlay.chat.userId ?? overlay.chat.id, overlay.chat.name, overlay.chat.isGroup)}
        onBack={() => {
          setOverlay(overlay.zurueck ?? null);
          // Kasten 27: die Liste zeigt danach die letzte Nachricht dieses
          // Chats — auch die eben selbst geschriebene —, nicht den Stand
          // vom App-Start.
          void daten.chatsNeuLaden();
        }}
        onCall={(art) => {
          /*
           * Kasten 5.2: der Anruf steht in GENAU diesem Chat — auch im
           * Community-Zweierchat (vorher landete er im Messenger-Chat mit
           * derselben Person) und im Unterthema (vorher gar nicht).
           */
          const kanal = Boolean(overlay.kanalCommunity) || daten.communities.some((c) =>
            (c.unterthemen ?? []).some((u) => u.id === overlay.chat.id)
          );
          const ort = kanal ? { kanalId: overlay.chat.id } : { chatId: overlay.chat.id };
          setOverlay(
            overlay.chat.userId && !overlay.chat.isGroup
              ? { kind: 'call', userId: overlay.chat.userId, art, ...ort }
              : {
                  kind: 'call',
                  gruppenName: overlay.chat.name,
                  teilnehmer: overlay.chat.memberIds ?? [],
                  art,
                  ...ort,
                }
          );
        }}
        onCamera={() => setOverlay({ kind: 'camera', zielChat: overlay.chat })}
        // Auch der Messenger-Chat, den man aus den Communitys erreicht, führt in die Kontaktinfo.
        onOpenProfile={(userId) => (imMessenger ? setOverlay({ kind: 'profile', userId, variant: 'kontakt' }) : openProfile(userId))}
        // Kasten 28/7.9: echte Gruppeninfo statt des Hinweises „Gruppeneinstellungen: X“.
        onOpenGroupSettings={() => setOverlay({ kind: 'gruppe', chat: overlay.chat })}
        // Kasten 28/12.1: Name im Community-Einzelchat → Chat-Einstellungen.
        onOpenChatInfo={() => setOverlay({ kind: 'communityChatInfo', chat: overlay.chat })}
        // Kasten 28/11.2: Unterthema-Kopf öffnet dessen Community-Homeseite.
        onOpenCommunity={(communityId) => setOverlay({ kind: 'community', communityId })}
        onAnfrageEntscheiden={anfrageEntscheiden}
        messengerAnfrageMoeglich={
          !overlay.chat.isGroup &&
          !!overlay.chat.userId &&
          daten.communityChats.some((c) => c.id === overlay.chat.id) &&
          bereichFuer(overlay.chat.userId) === 'community'
        }
        onMessengerAnfragen={() => messengerAnfragen(overlay.chat)}
        onMessengerAntworten={(annehmen) => messengerAntworten(overlay.chat, annehmen)}
        onZumMessenger={() => overlay.chat.userId && zumMessenger(overlay.chat.userId)}
        /*
         * Kasten 28/11.4: das Bild an einer Blase im Unterthema / in der
         * Community-Gruppe öffnet das Community-Profil. Ein getrenntes
         * Community-Profil fremder Personen gibt es nicht — es ist das
         * öffentliche Profil (wie „@name · Communitys" in der Kontaktinfo der
         * Website). Das eigene Bild führt ins eigene Community-Profil.
         */
        onOpenCommunityProfil={(id) => {
          if (id === 'me') {
            setOverlay(null);
            switchArea('communities');
            return;
          }
          openPublicProfile(id);
        }}
        /*
         * Kasten 16: die Story aus einer Markierungs-Karte. Erst in den
         * Leisten suchen (dort steht der Gesehen-/Gefällt-Stand); fehlt sie
         * — etwa die Story eines Nichtkontakts, die man als Markierter
         * trotzdem lesen darf (ist_story_markiert) —, aus der Einbettung der
         * Nachricht bauen. Schließen führt zurück in den Chat.
         */
        onOpenStory={(s) => {
          const vorhanden = [...stories, ...storiesVideosAlle].find((x) => x.id === s.id);
          const story: Story = vorhanden ?? {
            id: s.id,
            userId: s.userId,
            name: daten.users[s.userId]?.name ?? '',
            own: s.userId === 'me',
            viewed: true,
            mediaUri: s.mediaUri,
            mediaType: s.mediaType,
            bis: s.bis,
          };
          setOverlay({ kind: 'story', story, liste: [story] });
        }}
        onZustandGeladen={(zustand) => {
          const id = overlay.chat.id;
          setChats((prev) => prev.map((c) => (c.id === id ? { ...c, ...zustand } : c)));
          setOverlay((prev) => chatInKette(prev, id, zustand));
        }}
        contacts={contacts}
        onNotice={setNotice}
        // Kasten 7.3: geteilte Karte → der Beitrag selbst.
        onOpenBeitrag={(b) => kachelOeffnen(b)}
        onOpenStandort={(name) => {
          const platz = daten.places.find((p) => p.name === name);
          if (platz) setOverlay({ kind: 'explorer', ziel: { art: 'standort', wert: platz.id } });
        }}
      />
      {kontaktBlatt}
      </>
    );
  }

  if (overlay?.kind === 'chatListe') {
    const { chat, liste, kanalCommunity } = overlay;
    if (liste === 'speicher') {
      return (
        <ChatSpeicherScreen
          key={overlay.merk?.nr}
          merk={overlay.merk}
          chat={chat}
          onBack={() => setOverlay(overlay.zurueck ?? null)}
          onZurNachricht={(nachrichtId) => oeffneChat(chat, undefined, undefined, { nachrichtId })}
          onEntfernt={(id) => setExtraNachrichten((prev) => ({ ...prev, [chat.id]: (prev[chat.id] ?? []).filter((m) => m.id !== id) }))}
          onNotice={setNotice}
        />
      );
    }
    return (
      <ChatListeScreen
        key={overlay.merk?.nr}
        merk={overlay.merk}
        chat={chat}
        kanal={!!kanalCommunity}
        art={liste}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onZurNachricht={(nachrichtId, suchtext) => oeffneChat(chat, undefined, kanalCommunity, { nachrichtId, suchtext })}
        onOpenBeitrag={(b) => void kachelOeffnen(b)}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'gruppe') {
    const g = overlay.chat;
    return (
      <GroupSettingsScreen
        key={overlay.merk?.nr}
        merk={overlay.merk}
        chat={g}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onCall={(art) => {
          const kanal = daten.communities.some((c) => (c.unterthemen ?? []).some((u) => u.id === g.id));
          setOverlay({
            kind: 'call',
            gruppenName: g.name,
            teilnehmer: g.memberIds ?? [],
            art,
            ...(kanal ? { kanalId: g.id } : { chatId: g.id }),
          });
        }}
        onOpenMitglied={(userId, ziel) =>
          setOverlay({ kind: 'profile', userId, variant: ziel })
        }
        onVerlassen={() => {
          verlasseneChats.current.add(g.id);
          setChats((prev) => prev.filter((c) => c.id !== g.id));
          // Dorthin, wo man vor der Gruppe war: Kontaktinfo oder Chatliste.
          setOverlay((prev) => ohneChats(prev, verlasseneChats.current));
        }}
        onOpenListe={(liste) => oeffneListe(g, liste)}
        onProfilbild={() => profilbildGross(g.id, g.name, true)}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'profile') {
    if (overlay.variant === 'kontakt') {
      return (
        <ContactProfileScreen
          key={overlay.merk?.nr}
          merk={overlay.merk}
          userId={overlay.userId}
          onBack={() => setOverlay(overlay.zurueck ?? null)}
          onMessage={openChatWith}
          // In genau diesem Chat: Ohne Kontakt legte der Anruf sonst still einen zweiten unter Communitys an.
          onCall={(id, art) => setOverlay({ kind: 'call', userId: id, art, chatId: chats.find((c) => !c.isGroup && c.userId === id)?.id })}
          chat={chats.find((c) => !c.isGroup && c.userId === overlay.userId)}
          nachrichten={nachrichtenVon(chats.find((c) => !c.isGroup && c.userId === overlay.userId)?.id)}
          gruppen={chats.filter((c) => c.isGroup && (c.memberIds ?? []).includes(overlay.userId))}
          onOpenChat={oeffneChat}
          onOpenListe={(liste) => {
            const c = chats.find((x) => !x.isGroup && x.userId === overlay.userId);
            if (c) oeffneListe(c, liste);
          }}
          onProfilbild={() => profilbildGross(overlay.userId, daten.users[overlay.userId]?.name ?? 'Profil')}
          onOpenPublicProfile={openPublicProfile}
          bereichFuer={bereichFuer}
          onNotice={setNotice}
          onBlockiert={(id, bereiche) => {
            // Kasten 6.4 (E16-6): Messenger-Sperre nimmt die Person aus den Kontakten (wie die Datenbank).
            if (bereiche.includes('messenger')) setContacts((prev) => prev.filter((c) => c.id !== id));
          }}
          startVersatz={overlay.versatz}
        />
      );
    }
    return (
      <UserProfileScreen
        key={overlay.merk?.nr}
        merk={overlay.merk}
        userId={overlay.userId}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onMessage={openChatWith}
        onAvatarPress={() => {
          const person = daten.users[overlay.userId];
          setOverlay({ kind: 'avatarViewer', userId: overlay.userId, name: person?.name ?? 'Profil' });
        }}
        onOpenFollowers={(userId) => setOverlay({ kind: 'followers', userId })}
        onOpenFollowing={(userId) => setOverlay({ kind: 'following', userId })}
        onOpenKachel={kachelOeffnen}
        /*
         * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockieren je
         * Bereich. Im Messenger blockiert → die Person fällt aus den
         * Kontakten (blockierenSetzen löscht die Zeile in `contacts`, wie die
         * Website). Beim Entsperren kommt sie NICHT von selbst zurück: hier
         * stand ein erfundener Kontakt („friend“), den die Datenbank nicht
         * kannte.
         */
        bereich={area === 'communities' ? 'communitys' : 'videos'}
        // Nur im Bereich Videos: `bereich` steht auch für aus dem Messenger geöffnete Profile auf „videos“.
        gemeinsameFreunde={area === 'videos'}
        onOpenProfil={openPublicProfile}
        onBlockiert={(userId, bereiche) => {
          if (bereiche.includes('messenger')) setContacts((prev) => prev.filter((c) => c.id !== userId));
        }}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'story') {
    return (
      <StoryViewerScreen
        story={overlay.story}
        /*
         * Weitergeblaettert wird in der Leiste, aus der die Story geoeffnet
         * wurde — im Videos-Bereich also durch die gefolgten Profile, nicht
         * durch die Kontakte. Vom Ring am Profilbild nur durch diese Person.
         * Den Stand (gesehen, gelöscht) aus den aktuellen Listen nachziehen.
         */
        alle={(() => {
          const aktuell = overlay.bereich === 'videos' ? storiesVideosAlle : stories;
          const basis = overlay.liste ?? (area === 'videos' ? storiesVideos : stories);
          return basis
            .map((s) => aktuell.find((a) => a.id === s.id) ?? (overlay.bereich ? undefined : storiesVideosAlle.find((a) => a.id === s.id) ?? s))
            .filter((s): s is Story => Boolean(s) && !StoryRegeln.abgelaufen(s));
        })()}
        onWeitere={() => setOverlay({ kind: 'camera', zielStory: true })}
        standbild={pruefStandbild}
        // Dieselbe Story steht je Leiste als eigene Kopie da.
        onLiked={(storyId, an) => storysAendern((prev) => prev.map((s) => (s.id === storyId ? { ...s, liked: an } : s)))}
        onStoryViewed={(storyId) => {
          // Nichts anfassen, wenn sie schon gesehen ist: sonst entsteht bei
          // jedem Melden ein neues Feld, und der Betrachter baut sich neu auf.
          storysAendern((prev) =>
            prev.some((s) => s.id === storyId && !s.viewed)
              ? prev.map((s) => (s.id === storyId ? { ...s, viewed: true } : s))
              : prev
          );

          /*
           * Und in die Datenbank. Die App las story_views bisher nur
           * (lib/daten.ts, ladeStorys) und schrieb nie hinein: der Ring wurde
           * grau, solange der Betrachter offen war, und war beim naechsten
           * Start wieder bunt.
           */
          aktion.storyGesehen(storyId, () =>
            storysAendern((prev) => prev.map((s) => (s.id === storyId ? { ...s, viewed: false } : s)))
          );
        }}
        onClose={() => {
          setOverlay(overlay.zurueck ?? null);
        }}
        onDelete={storyEntfernen}
        onAusgetragen={(storyId) => storysAendern((prev) => prev.map((s) => (s.id === storyId ? ohneMarkierung(s, eigenId) : s)))}
        onBearbeiten={(s) => {
          // Danach geht es zu genau dieser Story zurück, nicht zur zuerst geöffneten.
          setOverlay({ ...overlay, story: s });
          setOverlay({
            kind: 'storyEditor',
            uri: s.mediaUri ?? '',
            mediaTyp: s.mediaType ?? 'image',
            stand: StoryRegeln.overlaysPruefen(s.overlays),
            bereich: area === 'videos' ? 'videos' : 'messenger',
            aendern: { id: s.id, stand: s.bearbeitetAm },
          });
        }}
        onReply={replyToStory}
        contacts={contacts}
        /*
         * Der Betrachter schließt sich vorher selbst (onClose). Kasten 1.3:
         * aus dem Profil geht es trotzdem erst wieder zu der Story, die
         * gerade lief — nicht gleich dorthin, wo sie geöffnet wurde.
         */
        onOpenProfile={(userId, storyId) => {
          const lief = overlay.liste?.find((s) => s.id === storyId) ?? overlay.story;
          setOverlay({ ...overlay, story: lief });
          openProfile(userId);
        }}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'storyEditor') {
    const { uri, mediaTyp, bereich, aendern } = overlay;
    return (
      <StoryEditorScreen
        onSpeichern={aendern ? (overlays) => storyAendern(aendern.id, aendern.stand, overlays) : undefined}
        uri={uri}
        mediaTyp={mediaTyp}
        bereich={bereich}
        darfVideos={darfInVideos}
        startFilter={overlay.filter}
        startStand={overlay.stand}
        // Kasten 9.10: zurück zur Aufnahme; dort steht „Verwerfen“.
        onAbbrechen={() => setOverlay((prev) => zurueckVor(prev, ['storyEditor']))}
        onPosten={(fertig) => storyPosten(uri, mediaTyp, fertig)}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'contacts') {
    return (
      <ContactsScreen
        contacts={contacts}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onOpenContact={(contact: Contact) => openProfile(contact.id)}
        onAddContact={() => setSheet('contact')}
      />
    );
  }

  if (overlay?.kind === 'call') {
    return (
      <CallScreen
        userId={overlay.userId}
        gruppenName={overlay.gruppenName}
        teilnehmer={overlay.teilnehmer}
        chatId={overlay.chatId}
        kanalId={overlay.kanalId}
        art={overlay.art}
        onClose={() => setOverlay(overlay.zurueck ?? null)}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'camera') {
    const zielChat = overlay.zielChat;
    const zielBeitrag = overlay.zielBeitrag;
    const kameraFuer = ansichtSchluessel(overlay);
    return (
      <CameraScreen
        /*
         * Kam die Kamera aus einem Chat oder aus dem Erstellen-Menue, ist das
         * Ziel klar - dann keine Frage danach, was mit der Aufnahme geschehen
         * soll.
         */
        direktZu={
          zielChat
            ? (uri) => aufnahmeInChat(zielChat, uri)
            : zielBeitrag
              ? (uri, sekunden, _melden, aufnahme) => {
                  setBeitragKamera(overlay);
                  setOverlay(null);
                  beitragBeschreiben(zielBeitrag, uri, sekunden, undefined, aufnahme);
                  return false; // Die Aufnahme bleibt, bis der Beitrag steht (Abbrechen führt zu ihr zurück).
                }
              : undefined
        }
        // Ein Reel und ein Querformat-Video sind Videos, ein Beitrag ist ein Bild.
        bearbeitbar={!!zielBeitrag}
        zielVideo={!!zielBeitrag && zielBeitrag !== 'post'}
        startModus={zielBeitrag && zielBeitrag !== 'post' ? 'video' : undefined}
        zielStory={overlay.zielStory}
        onClose={() => setOverlay(overlay.zurueck ?? null)}
        onCaptured={storyAufgenommen}
        nurFoto={!!zielChat}
        medium={kameraMedium?.fuer === kameraFuer ? kameraMedium.medium : null}
        onMedium={(m) => setKameraMedium(kameraFuer, m)}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'explorer') {
    return (
      <ExplorerScreen
        ziel={overlay.ziel}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onOpenClip={(clipId) => trefferOeffnen('clip', clipId)}
        onOpenEintrag={trefferOeffnen}
        onOpenProfile={openPublicProfile}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'clip') {
    /*
     * Das Teilen-Blatt haengt unten am Hauptbildschirm. Der Player ersetzt
     * diesen ganz — bis zum 21.09.2026 setzte der Teilen-Knopf hier also ein
     * Ziel, zu dem es kein Blatt gab, und nichts passierte. Deshalb bringt
     * der Player sein eigenes mit.
     */
    return (
      <>
      <ClipPlayerScreen
        clipId={overlay.clipId}
        kommentar={overlay.kommentar ?? null}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onOpenProfile={openPublicProfile}
        onOpenExplorer={(ziel) => setOverlay({ kind: 'explorer', ziel })}
        onShare={(clip) =>
          setTeilenZiel({
            art: 'video',
            id: clip.id,
            titel: clip.title,
            autor: daten.users[clip.userId]?.name ?? 'Unbekannt',
          })
        }
        onNotice={setNotice}
      />
      <TeilenSheet
        ziel={teilenZiel}
        contacts={contacts}
        bereichFuer={bereichFuer}
        onClose={() => setTeilenZiel(null)}
        onSenden={teileMitAllen}
        onCommunitys={teileInCommunitys}
      />
      </>
    );
  }

  if (overlay?.kind === 'communityChatInfo') {
    const chat = overlay.chat;
    const userId = chat.userId ?? '';
    return (
      <ContactProfileScreen
        bereich="community"
        key={overlay.merk?.nr}
        merk={overlay.merk}
        userId={userId}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        // „Nachricht“ führt zurück in genau diesen Chat.
        onMessage={() => oeffneChat(chat)}
        onCall={(id, art) => setOverlay({ kind: 'call', userId: id, art, chatId: chat.id })}
        chat={chat}
        nachrichten={nachrichtenVon(chat.id)}
        onOpenListe={(liste) => oeffneListe(chat, liste)}
        onProfilbild={() => profilbildGross(userId, daten.users[userId]?.name ?? chat.name)}
        onOpenPublicProfile={openPublicProfile}
        // Kasten 28/12.3: ein getrenntes Community-Profil fremder Personen
        // gibt es nicht — es ist das öffentliche Profil (wie 11.4).
        onOpenCommunityProfil={openPublicProfile}
        onMessengerAnfragen={async () => {
          // Die Datenbank kann ablehnen (Schema 57: erst nach Austausch) —
          // dann steht ihr Grund in der Meldung, und die Zeile bleibt.
          // messengerZustandSetzen zieht Info und Rücksprung-Chat mit.
          await messengerAnfragen(chat);
        }}
        onMessengerAntworten={(annehmen) => void messengerAntworten(chat, annehmen)}
        onZumMessenger={() => zumMessenger(userId)}
        onNotice={setNotice}
        onBlockiert={(id, bereiche) => {
          // Kasten 6.4 (E16-6): Messenger-Sperre nimmt die Person aus den Kontakten (wie die Datenbank).
          if (bereiche.includes('messenger')) setContacts((prev) => prev.filter((c) => c.id !== id));
        }}
      />
    );
  }

  if (overlay?.kind === 'neuerCommunityChat') {
    return (
      <CommunityNeuerChatScreen
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        // Kasten 28/14.2: immer ein Community-Chat, nie der Messenger.
        onChat={(userId, name) => void openChatWith(userId, 'community', name)}
        suchen={aktion.communitySuche}
      />
    );
  }

  if (overlay?.kind === 'community') {
    const community = profil.communities.find((c) => c.id === overlay.communityId);
    // Sie kann verschwunden sein, wenn man sie in der Zwischenzeit verlassen
    // hat - dann schlicht zurueck zur Liste, statt auf einer leeren Seite zu
    // stehen.
    if (!community) {
      setOverlay(overlay.zurueck ?? null);
    } else {
      return (
        <CommunityDetailScreen
          community={community}
          onBack={() => setOverlay(overlay.zurueck ?? null)}
          onOpenUnterthema={(ut) => oeffneUnterthema(community, ut)}
          // Das Blatt oeffnet der Bildschirm selbst; hier bleibt nur der
          // Anschluss nach aussen.
          onEinstellungen={() => {}}
          optionenOffenStart={overlay.optionen}
          key={overlay.merk?.nr}
          merk={overlay.merk}
          mitgliederOffen={overlay.mitglieder}
          onMitglieder={() => setOverlay({ kind: 'community', communityId: community.id, mitglieder: true })}
          onBeitreten={async () => {
            // Kasten 28/15.1: die Meldung sagt, was wirklich passiert ist —
            // bei einer privaten Community läuft eine Anfrage.
            const vorher = Beitritt.zustand(community);
            const grund = await profil.kanalBeitreten(community.id);
            setNotice(grund ?? Beitritt.meldung(vorher, community.name));
          }}
          onOpenProfile={openPublicProfile}
          mitgliederLaden={aktion.mitgliederLaden}
          anfrageEntscheiden={aktion.beitrittsanfrageEntscheiden}
          onMitgliederGeaendert={() => void daten.neuLaden()}
          // Kasten 28/10.2: Seite nach Figma „CC + Unterthema erstellen“.
          onNeuesUnterthema={() => setErstellen({ art: 'unterthema', communityId: community.id })}
          onNotice={setNotice}
        />
      );
    }
  }

  if (overlay?.kind === 'insights') {
    const jetzt = Date.now();
    const verfuegbar = daten.insights.filter(i =>
      i.senderId === overlay.userId && (!i.ablauf || Date.parse(i.ablauf) > jetzt));
    const offene = verfuegbar.filter(i => !i.gesehen).reverse();
    // Ein geöffnetes Insight bleibt abspielbar, wenn der Absender
    // Mehrfachansicht gewählt hat. Neuere ungesehene Insights haben Vorrang.
    const reihe = offene.length ? offene : verfuegbar.filter(i => !i.einmal && i.gesehen).reverse();

    return (
      <InsightViewerScreen
        insights={reihe}
        onClose={() => setOverlay(overlay.zurueck ?? null)}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'livestream') {
    return (
      <LivestreamScreen
        onNotice={setNotice}
        onStart={() => aktion.livestream('Livestream')}
        onEnd={(veroeffentlicht) => {
          // Profil und Beitrag hat der Bildschirm schon erledigt (liveBeenden).
          // Bis zum 28.09.2026 stand hier ein Clip nur im Arbeitsspeicher —
          // die Aufzeichnung sah niemand sonst.
          setOverlay(null);
          setArea('videos');
          setSubs((prev) => ({ ...prev, videos: 'landscape' }));
          void daten.neuLaden();
          setNotice(
            veroeffentlicht
              ? 'Livestream beendet, die Aufzeichnung steht im Querformat'
              : 'Livestream beendet, die Aufzeichnung ist gelöscht'
          );
        }}
      />
    );
  }

  if (overlay?.kind === 'profilBearbeiten') {
    return (
      <ProfilBearbeitenScreen
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onProfilbild={() => setOverlay({ kind: 'profilbild' })}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'profilbild') {
    return <ProfilbildScreen onBack={() => setOverlay(overlay.zurueck ?? null)} onNotice={setNotice} />;
  }

  if (overlay?.kind === 'avatarViewer') {
    return (
      <AvatarViewerScreen
        id={overlay.userId}
        name={overlay.name}
        gruppe={overlay.gruppe}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
      />
    );
  }

  if (overlay?.kind === 'followers') {
    return (
      <FollowersScreen
        userId={overlay.userId}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onOpenProfile={openPublicProfile}
        onNotice={setNotice}
      />
    );
  }

  if (overlay?.kind === 'following') {
    return (
      <FollowingScreen
        userId={overlay.userId}
        onBack={() => setOverlay(overlay.zurueck ?? null)}
        onOpenProfile={openPublicProfile}
        onNotice={setNotice}
      />
    );
  }

  const renderContent = () => {
    // Gesperrter Bereich: nur er wird ersetzt, die Leisten bleiben.
    if (bzGesperrt && bzBereich) return <BildschirmzeitSperre bereich={bzBereich} onNotice={setNotice} />;
    if (area === 'messenger') {
      if (sub === 'friendmap') return <FriendMapScreen onOpenProfile={openProfile} onNotice={setNotice} pruefStilOffen={pruefKarteStile} />;
      if (sub === 'camera') {
        return (
          <CameraScreen
            embedded
            oben={inselPlatz}
            onClose={() => setSub('chats')}
            onCaptured={storyAufgenommen}
            onAnChat={setAufnahmeFuerChat}
            medium={kameraMedium?.fuer === 'messenger' ? kameraMedium.medium : null}
            onMedium={(m) => setKameraMedium('messenger', m)}
            onNotice={setNotice}
          />
        );
      }
      if (sub === 'profile') {
        return (
          <MessengerProfileScreen
            onSwitchArea={switchArea}
            onSwitchAccount={() => {
              Rueckkehr.vergessen();
              setSheet('konto');
            }}
            /*
             * Henrik am 07.09.2026: „Einstellungen auf der Profilseite soll
             * direkt zu den Messenger-Untereinstellungen fuehren." Vorher
             * landete man ganz oben bei „Allgemein" und musste den Abschnitt
             * suchen.
             */
            onOpenSettings={() => {
              setSettingsVonBereich('messenger');
              setSettingsNur(null);
              setSettingsListe(null);
              setSettingsSprung('messenger');
              setArea('settings');
            }}
            onBearbeiten={() => profilBearbeiten()}
            onAvatarPress={() => setOverlay({ kind: 'avatarViewer', userId: 'me', name: profil.eigenesProfil.name })}
            onNotice={setNotice}
            merk={(settingsMerk.current['messenger-profil'] ??= {})}
            liste={settingsListe}
            onListe={listeMelden}
            chats={chats}
            onOpenChat={oeffneChat}
            onArchiv={(chat) => chatUmlegen(chat, 'archiv')}
          />
        );
      }
      return (
        <ChatListScreen
          instantSprung={instantSprung}
          onInstantSprungFertig={sprung => setInstantSprung(v => v === sprung ? null : v)}
          allChats={chats}
          stories={stories}
          onOpenChat={(chat) => oeffneChat(chat)}
          onOpenStory={openStory}
          onNewChat={() => setSheet('new')}
          onChatOptionen={setChatOptionen}
          onOpenInsights={(userId) => setOverlay({ kind: 'insights', userId })}
        />
      );
    }

    if (area === 'videos') {
      if (sub === 'portrait')
        return (
          <VideoFeedScreen
            key={einzelZiel ?? ''}
            onOpenProfile={openPublicProfile}
            onShare={teileVideo}
            startBei={startBeitrag}
            einzelZiel={einzelZiel}
            onStartErreicht={() => setStartBeitrag(null)}
            startKommentar={startKommentar}
            merk={feedZettel('portrait')}
            onZurueck={beitragZurueck}
            onNotice={setNotice}
            onOpenExplorer={(ziel) => setOverlay({ kind: 'explorer', ziel })}
          />
        );
      if (sub === 'landscape')
        return (
          <LandscapeVideosScreen onOpenClip={(clipId) => setOverlay({ kind: 'clip', clipId })} onNotice={setNotice} />
        );
      if (sub === 'search')
        return (
          <VideoSearchScreen
            profilglockenSuchen={profilSucheVon === 'glocke'}
            profilZurueck={sucheZurueck}
            onOpenProfile={openPublicProfile}
            onOpenExplorer={(ziel) => setOverlay({ kind: 'explorer', ziel })}
            onOpenEintrag={eintragOeffnen}
            onNotice={setNotice}
          />
        );
      if (sub === 'profile')
        return (
          <VideoProfileScreen
            onSwitchArea={switchArea}
            tab={profilTab}
            onTab={setProfilTab}
            /*
             * Kasten 12.4: „Profil wechseln" bleibt im Video-Profil. Vorher
             * führte der Knopf über onSwitchArea in den Messenger.
             */
            onSwitchAccount={() => {
              Rueckkehr.merken(user?.id, 'videos', 'profile');
              setSheet('konto');
            }}
            onProfilbild={() => setProfilbildWahl(true)}
            onAction={profilAktion}
            onBearbeiten={() => profilBearbeiten()}
            onOpenKachel={(k) => {
              profilBeitragOffen.current = true;
              kachelOeffnen(k);
            }}
            onNotice={setNotice}
            onOpenFollowers={() => setOverlay({ kind: 'followers', userId: 'me' })}
            onOpenFollowing={() => setOverlay({ kind: 'following', userId: 'me' })}
          />
        );
      return (
        <HomeFeedScreen
            key={einzelZiel ?? ''}
          stories={storiesVideos}
          onOpenStory={openStory}
          onOpenProfile={openPublicProfile}
          onShare={teileBeitrag}
          startBei={startBeitrag}
            einzelZiel={einzelZiel}
          onStartErreicht={() => setStartBeitrag(null)}
          startKommentar={startKommentar}
          merk={feedZettel('home')}
            onZurueck={beitragZurueck}
          onNotice={setNotice}
          onOpenExplorer={(ziel) => setOverlay({ kind: 'explorer', ziel })}
        />
      );
    }

    if (area === 'communities') {
      if (sub === 'chats')
        return (
          <CommunityChatsScreen
            onOpenChat={oeffneChat}
            // Kasten 28/14: eigene Seite statt der allgemeinen Suche.
            onNewChat={() => setOverlay({ kind: 'neuerCommunityChat' })}
            onChatOptionen={setChatOptionen}
          />
        );
      if (sub === 'search') {
        return (
          <CommunitySearchScreen
            onOpenCommunity={(community) => {
              // Kasten 28/15.5: ein Datenbanktreffer steht noch in keiner Liste.
              profil.communityMerken(community);
              openCommunity(community);
            }}
            onOpenProfile={openProfile}
            freundschaftenLaden={aktion.freundschaftenLaden}
            freundschaftSchritt={aktion.freundschaftSchritt}
            onNotice={setNotice}
            onBeitreten={async (community) => {
              profil.communityMerken(community);
              const vorher = Beitritt.zustand(community);
              const grund = await profil.kanalBeitreten(community.id, community);
              setNotice(grund ?? Beitritt.meldung(vorher, community.name));
            }}
            suchen={aktion.communitySuche}
          />
        );
      }
      if (sub === 'profile') {
        return (
          <CommunityProfileScreen
            onSwitchArea={switchArea}
            /*
             * Kasten 1.1 (28.09.2026): „Profil wechseln" bleibt unter
             * Communitys — dieselbe Lösung wie Kasten 12.4 im Video-Profil.
             * Vorher führte die Leiste über onSwitchArea in den Messenger.
             */
            onSwitchAccount={() => {
              Rueckkehr.merken(user?.id, 'communities', 'profile');
              setSheet('konto');
            }}
            onProfilbild={() => setProfilbildWahl(true)}
            onOpenCommunity={openCommunity}
            onAction={profilAktion}
            onBearbeiten={() => profilBearbeiten()}
            onAvatarPress={() => setOverlay({ kind: 'avatarViewer', userId: 'me', name: profil.eigenesProfil.name })}
            onNotice={setNotice}
          />
        );
      }
      return <CommunitiesScreen onOpenCommunity={openCommunity} onNotice={setNotice} onCreateChannel={() => setSheet('erstellen')} onOpenProfile={openPublicProfile} />;
    }

    return (
      <SettingsScreen
        // Jeder Abschnitt ist eine eigene Seite mit eigener Stelle; offene Blätter gehen beim Wechsel zu.
        key={settingsNur ?? 'alle'}
        merk={(settingsMerk.current[settingsNur ?? ''] ??= {})}
        liste={settingsListe}
        onListe={listeMelden}
        nurAbschnitt={settingsNur}
        onNurAbschnitt={abschnittWaehlen}
        profilListeZurueck={profilListeZurueck}
        onProfilListeErreicht={() => setProfilListeZurueck(null)}
        onProfileSuchen={(liste) => {
          setProfilSucheVon(liste);
          setArea('videos');
          setSubs((prev) => ({ ...prev, videos: 'search' }));
        }}
        onNachricht={openChatWith}
        chats={chats}
        onOpenChat={oeffneChat}
        onOpenNachricht={(chatId, quelle, nachrichtId) => void nachrichtOeffnen(chatId, quelle, nachrichtId)}
        onArchiv={(chat) => chatUmlegen(chat, 'archiv')}
        onNotice={setNotice}
        onLogout={logout}
        onSwitchAccount={() => {
              Rueckkehr.vergessen();
              setSheet('konto');
            }}
        sprung={settingsSprung}
        onSprungFertig={() => setSettingsSprung(null)}
        // Kasten 1.3 (Nachtrag): Konto → „Profil bearbeiten“ ist die große Seite.
        onProfilBearbeiten={() => setOverlay({ kind: 'profilBearbeiten' })}
        pruefSicht={pruefSicht}
        pruefListe={pruefListe}
        // „Mein Verlauf" (Kasten 10.1): Antippen fuehrt zum Beitrag, wie
        // eine Kachel im Profil.
        onOpenKachel={kachelOeffnen}
        /*
         * Den Zurueck-Pfeil gibt es nur, wenn es ein Zurueck gibt.
         *
         * Vorher wurde hier immer eine Funktion uebergeben — der Pfeil stand
         * also auch dann in der Kopfzeile, wenn man die Einstellungen unten
         * ueber die Leiste geoeffnet hatte, und tat beim Antippen nichts.
         * Genau das meinte Henrik mit „Zurueck-Pfeil fehlplatziert/defekt".
         */
        onBack={
          settingsVonBereich
            ? () => settingsZurueck(settingsVonBereich)
            : undefined
        }
      />
    );
  };

  return (
    // Kein SafeAreaView um die ganze Shell: Der Hintergrund soll bis in die
    // Ecken laufen, damit es wie eine echte App aussieht. Den Platz fuer Notch
    // und Home-Anzeige halten sich die obere und die untere Leiste selbst frei.
    <View style={styles.container}>
      {/* Im Dunkelmodus muss die Schrift der Statusleiste hell sein - sonst
          steht die Uhrzeit schwarz auf schwarzem Grund. */}
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {/*
        Die Insel steht ausserhalb des Flusses, deshalb haelt der Inhalt sich
        den Platz darunter selbst frei — sonst laege der oberste Teil jedes
        Bildschirms dauerhaft dahinter. In Einstellungen gibt es keine Insel
        und damit auch keinen Abstand.
      */}
      {/* Kasten 9.2: Das Kamerabild läuft hinter der Insel durch. */}
      <View style={[styles.content, hatInsel && !kameraOffen && { paddingTop: inselPlatz }]}>{renderContent()}</View>
      {/* 9.9: Die fertige Aufnahme steht im Vollbild, ohne Leisten. */}
      {!aufnahmeVoll && <TopSwitcher
        area={area}
        active={sub}
        onChange={(next) => {
          /*
           * Obere Leiste (Kasten 12.1): zurück ins Profil behält den Reiter,
           * jeder andere Punkt verlässt das Profil und setzt ihn zurück.
           */
          if (area === 'videos') {
            if (next === 'profile') profilBeitragOffen.current = false;
            else if (sub === 'profile' || profilBeitragOffen.current) profilVerlassen();
          }
          setSub(next);
        }}
        zaehler={inselZaehler}
      />}
      {!aufnahmeVoll && <TabBar active={area} onChange={wechsleBereich} unreadCount={unreadCount} />}
      <BeitragOptionenSheet beitrag={pruefOptionen} onClose={() => setPruefOptionen(null)} onNotice={setNotice} />

      <ActionSheet
        visible={sheet === 'new'}
        title="Neu"
        items={[
          { key: 'group', label: 'Neue Gruppe', icon: 'people-outline' },
          { key: 'contact', label: 'Kontakt hinzufügen', icon: 'person-add-outline' },
          { key: 'contacts', label: 'Kontakte', icon: 'person-outline' },
        ]}
        onSelect={(key) => {
          if (key === 'contacts') {
            setSheet(null);
            setOverlay({ kind: 'contacts' });
            return;
          }
          setSheet(key as Sheet);
        }}
        onClose={() => setSheet(null)}
      />
      {/*
        * Die Optionen zu einem Chat. Dieselben Punkte in derselben
        * Reihenfolge wie auf der Website, das Loeschen abgesetzt.
        */}
      <ActionSheet
        visible={Boolean(chatOptionen)}
        title={chatOptionen?.name ?? ''}
        untertitel={
          chatOptionen
            ? chatOptionen.isGroup
              ? `${(chatOptionen.memberIds?.length ?? 0) + 1} Mitglieder`
              : chatOptionen.archiviert
                ? 'Im Archiv'
                : chatOptionen.muted
                  ? 'Stummgeschaltet'
                  : 'Online'
            : undefined
        }
        // Dasselbe Blatt fragt nach der Dauer: iOS zeigte ein zweites über dem ersten nicht.
        items={stummFrage ? ChatRegeln.STUMM_WAHL.filter((w) => w.dauer !== 'aus').map((w) => ({ key: w.dauer, label: w.label, icon: 'volume-mute-outline' as const })) : [
          {
            key: 'archiv',
            label: chatOptionen?.archiviert ? 'Aus dem Archiv holen' : 'Archivieren',
            icon: 'archive-outline',
          },
          {
            key: 'favorit',
            label: chatOptionen?.favorit ? 'Aus Favoriten entfernen' : 'Zu Favoriten hinzufügen',
            icon: chatOptionen?.favorit ? 'pin' : 'pin-outline',
          },
          {
            key: 'stumm',
            label: chatOptionen?.muted ? 'Stummschaltung aufheben' : 'Stummschalten',
            icon: 'volume-mute-outline',
          },
          {
            key: 'gelesen',
            label:
              (chatOptionen?.unreadCount ?? 0) > 0
                ? 'Als gelesen markieren'
                : 'Als ungelesen markieren',
            icon: 'checkmark-done-outline',
          },
          { key: 'einstellungen', label: 'Chat-Einstellungen', icon: 'settings-outline' },
          /*
           * Der Weg von der Community in den Messenger.
           *
           * Henrik am 18.09.2026: „in den Community-Chats eine Option
           * einbauen, dass man den jeweils anderen User anfragen kann, über
           * Messenger zu chatten." Und am 21.09.: erst nach etwas Austausch,
           * annehmen führt in den Messenger, ablehnen lässt alles hier.
           *
           * Bis zum 24.09.2026 legte der Punkt den Messenger-Chat sofort an —
           * damit stand man beim anderen im Messenger, bevor er gefragt war.
           * Jetzt ist es eine echte Anfrage (Schema 57, messenger_anfragen).
           *
           * Der Punkt erscheint nur, wo er etwas bewirkt: in einem
           * Zweierchat unter Communitys, mit jemandem, der noch kein Kontakt
           * ist, und solange keine Anfrage läuft.
           */
          ...(chatOptionen &&
          !chatOptionen.isGroup &&
          chatOptionen.userId &&
          daten.communityChats.some((c) => c.id === chatOptionen.id) &&
          bereichFuer(chatOptionen.userId) === 'community' &&
          (chatOptionen.messengerAnfrage ?? 'keine') === 'keine'
            ? [
                {
                  key: 'messenger',
                  label: 'Messenger-Anfrage senden',
                  icon: 'chatbubble-ellipses-outline' as const,
                },
              ]
            : []),
          { key: 'loeschen', label: 'Chat löschen', icon: 'trash-outline', gefahr: true },
        ]}
        onSelect={(key) => {
          const chat = chatOptionen;
          if (key === 'stumm' && chat && !chat.muted) return setStummFrage(true);
          setChatOptionen(null);
          setStummFrage(false);
          if (!chat) return;
          if (key === 'stumm') return void chatStummen(chat, 'aus');
          if (stummFrage) return void chatStummen(chat, key as StummDauer);

          if (key === 'einstellungen') {
            // Die Kontaktinfo ist die Chat-Einstellung — dort stehen
            // Benachrichtigungen, Sperre und Chat leeren.
            if (chat.userId) return openProfile(chat.userId);
            // Kasten 28/7.9: Gruppen haben jetzt ihre Gruppeninfo.
            if (chat.isGroup) return setOverlay({ kind: 'gruppe', chat });
            return setNotice('Für diesen Chat gibt es keine Einstellungen');
          }
          if (key === 'loeschen') return chatLoeschen(chat);
          if (key === 'messenger') return void messengerAnfragen(chat);
          chatUmlegen(chat, key as 'archiv' | 'favorit' | 'gelesen');
        }}
        onClose={() => { setChatOptionen(null); setStummFrage(false); }}
      />

      <NewGroupSheet
        visible={sheet === 'group'}
        contacts={contacts}
        onClose={() => setSheet(null)}
        onCreate={createGroup}
        onNotice={setNotice}
      />
      {kontaktBlatt}

      <KontoWechsel
        visible={sheet === 'konto'}
        onClose={() => setSheet(null)}
        onNotice={setNotice}
      />

      <TeilenSheet
        ziel={teilenZiel}
        contacts={contacts}
        bereichFuer={bereichFuer}
        onClose={() => setTeilenZiel(null)}
        onSenden={teileMitAllen}
        onCommunitys={teileInCommunitys}
      />

      {/* Dieselbe Personenauswahl, aber für eine Aufnahme aus der Kamera. */}
      <TeilenSheet
        ziel={aufnahmeFuerChat ? { art: 'post', id: 'aufnahme', titel: 'Foto', autor: 'Du' } : null}
        contacts={contacts}
        bereichFuer={bereichFuer}
        titel="An welchen Chat?"
        schonGesendet={kameraMedium ? zugestellt.current.get(kameraMedium.medium) : undefined}
        onClose={() => setAufnahmeFuerChat(null)}
        onSenden={async (userIds, _ziel, bereiche) => {
          const gesendet = kameraMediumRef.current?.medium;
          const schon = (gesendet && zugestellt.current.get(gesendet)) ?? [];
          const neue = userIds.filter((u) => !schon.includes(u));
          const ergebnis = aufnahmeFuerChat && neue.length
            ? await aufnahmeAnPersonen(neue, aufnahmeFuerChat, bereiche)
            : { gesendet: [], fehlgeschlagen: [] };
          ergebnis.gesendet = [...userIds.filter((u) => schon.includes(u)), ...ergebnis.gesendet];
          if (gesendet) zugestellt.current.set(gesendet, [...new Set([...schon, ...ergebnis.gesendet])]);
          // Offen lassen, solange jemand es nicht bekommen hat: das Blatt zeigt den Grund.
          if (!ergebnis.fehlgeschlagen.length) {
            setAufnahmeFuerChat(null);
            // Das Blatt lässt sich während des Sendens schließen; eine neue Aufnahme bleibt.
            if (kameraMediumRef.current?.medium === gesendet) setKameraMedium('', null);
          }
          return ergebnis;
        }}
      />

      <MitteilungenSheet
        visible={sheet === 'mitteilungen'}
        bereich={profilBereich}
        onClose={() => setSheet(null)}
        onOpen={mitteilungOeffnen}
        onNotice={setNotice}
      />
      <ErstellenSheet
        visible={sheet === 'erstellen'}
        bereich={profilBereich}
        onClose={() => setSheet(null)}
        onSelect={erstelle}
      />
      <ProfilbildSheet visible={profilbildWahl} onClose={() => setProfilbildWahl(false)} onNotice={setNotice} />

    </View>
  );
  })();

  /*
   * Kasten 11.1: die Storylisten gehen als Kontext an jedes Profilbild
   * (StoryAvatar) — ein Ring, eine Quelle, statt jeder Bildschirm für sich.
   */
  /*
   * Kasten 28/7.8: gehört die offene Ansicht zum Messenger? Nur dort zeigt
   * jeder Avatar mein eigenes Kontaktbild (KontaktBildBereich). Ein Chat
   * zählt, wenn er weder unter Communitys → Chats steht noch eine Community
   * oder ein Unterthema ist; das Kontaktprofil (variant 'kontakt') zählt,
   * das öffentliche Profil (Videos) nicht. Übrige Vollbilder nur, wenn sie
   * aus dem Messenger kommen (Kontakte, Anruf, Story, Insights).
   */
  const imMessenger = (function gehoert(overlay: Overlay | null): boolean {
    // Kasten 28/7.9: die Gruppeninfo gehört dorthin, wo ihr Chat hingehört.
    // Kasten 3 (Dezember 2026): das große Profilbild zeigt dasselbe Bild wie die Ansicht darunter.
    if (overlay?.kind === 'avatarViewer') return gehoert((overlay.zurueck as Overlay | null | undefined) ?? null);
    if (overlay?.kind === 'chat' || overlay?.kind === 'gruppe' || overlay?.kind === 'chatListe') {
      const id = overlay.chat.id;
      return !(
        (overlay.kind !== 'gruppe' && overlay.kanalCommunity) ||
        daten.communityChats.some((c) => c.id === id) ||
        daten.communities.some((c) => c.id === id || (c.unterthemen ?? []).some((u) => u.id === id))
      );
    }
    if (overlay?.kind === 'profile') return overlay.variant === 'kontakt';
    if (overlay) {
      return area === 'messenger' && ['contacts', 'call', 'story', 'insights'].includes(overlay.kind);
    }
    return area === 'messenger';
  })(overlay);

  return (
    <StoryContext.Provider value={storyWert}>
      <KontaktBildBereich.Provider value={imMessenger}>
      {inhalt}
      {/*
       * Kasten 28/10.1: das Formularblatt hängt hier, nicht unter dem
       * Hauptbildschirm. Dort fehlte es, sobald eine Vollbildansicht offen
       * war (Community-Seite → „neues Unterthema erstellen“): Es öffnete
       * sich unsichtbar und tauchte erst nach dem Verlassen auf.
       */}
      {formular && (
        <FormularSheet
          visible
          title={formular.title}
          felder={formular.felder}
          knopf={formular.knopf}
          vorbelegung={formular.vorbelegung}
          onClose={() => {
            formular.onZu?.();
            setFormular(null);
            if (formular.entwurf && beitragEntwurf.current.medien) setKarussellStart(beitragEntwurf.current.medien);
            else zurAufnahme();
          }}
          onWerte={formular.onWerte}
          onSubmit={async (werte) => {
            formularSendet.current = true;
            try { return await formular.absenden(werte); } finally { formularSendet.current = false; }
          }}
          onNotice={setNotice}
          kopf={formular.kopf}
          ohneFokus={formular.ohneFokus}
          unten={formular.unten}
        />
      )}
      {/* OF Allein 17: nach einem Beitrag, der nach einer Krise klingt. Der Beitrag ist veröffentlicht wie sonst auch. */}
      {hilfeBlatt && <HilfeBlatt onClose={() => setHilfeBlatt(false)} />}
      {karussellStart && <KarussellEditor start={karussellStart} onClose={() => { setKarussellStart(null); zurAufnahme(); }} onFertig={(m) => { setKarussellStart(null); beitragBeschreiben('post', m[0].url, undefined, m); }} />}

      {/*
       * Kästen 28/10.2 und 16: die Erstellen-Seite liegt in einem eigenen
       * Modal — vor jeder Vollbildansicht, wie das Formularblatt oben.
       */}
      <Modal
        visible={!!erstellen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setErstellen(null)}
      >
        {erstellen && (
          <ErstellenScreen
            art={erstellen.art}
            communityName={
              erstellen.art === 'unterthema'
                ? profil.communities.find((c) => c.id === erstellen.communityId)?.name
                : undefined
            }
            onClose={() => setErstellen(null)}
            onFertig={(meldung) => {
              const ziel = erstellen;
              setErstellen(null);
              setNotice(meldung);
              if (ziel.art === 'community') {
                setArea('communities');
                setSubs((prev) => ({ ...prev, communities: 'profile' }));
              }
            }}
            absenden={(werte, bildUrl, code) =>
              erstellen.art === 'community'
                ? profil.communityErstellen(werte, bildUrl, code)
                : profil.unterthemaErstellen(erstellen.communityId, werte, code)
            }
          />
        )}
      </Modal>
      </KontaktBildBereich.Provider>
    </StoryContext.Provider>
  );
};

const Root = () => {
  useFarbthema();
  const { isLoggedIn, sitzungGeladen, user } = useContext(AuthContext);

  /*
   * Der Hinweis gehoert hierher, nicht in die Schale. Dort hing er nur unter
   * dem Hauptbildschirm - Player, Chat, Profil, Story und die anderen
   * Vollbild-Ansichten ersetzen diesen aber ganz. Jede Bestaetigung aus
   * ihnen ging ins Leere: "2,50 € gespendet" wurde gebucht und nie gezeigt
   * (28.09.2026, Kasten 6.5 im Pruefgeraet).
   */
  const { meldung: notice, melden: setNotice, meldungWeg: hideNotice } = useMeldung();

  // Grundzustand beim Start: Handy-Lautstärke gilt, der Stummschalter auch
  // (Kasten 8.1 und 20.1, Begründung in lib/tonModus.ts).
  useEffect(() => {
    tonModusSetzen();
  }, []);

  /*
   * Solange die gespeicherte Sitzung noch geholt wird, zeigen wir eine leere
   * Flaeche in der App-Farbe. Ohne das blitzt der Anmeldebildschirm fuer
   * einen Bildaufbau auf und verschwindet wieder - das sieht aus, als waere
   * etwas schiefgegangen.
   *
   * Die Flaeche ist bewusst leer und nicht ein Kreisel: das Holen dauert
   * wenige Millisekunden, ein Kreisel wuerde nur kurz aufblitzen.
   */
  if (!sitzungGeladen) return <View style={{ flex: 1, backgroundColor: colors.surface }} />;

  // Angemeldet heißt noch nicht freigegeben: Kinderkonten warten auf die
  // Zustimmung eines Elternteils (Schema 52, components/KontoFreigabe.tsx).
  // E16-4 / 4.7: Face ID, Touch ID oder Gerätecode, wenn „Bildschirmsperre“ an ist.
  return isLoggedIn ? (
    <Bildschirmsperre>
    <KontoFreigabe>
      {/* Kasten RS 7: geltender Fassung der Bedingungen zugestimmt (Schema 106). */}
      <NeueBedingungen>
        <View style={{ flex: 1 }}>
          {/* Kasten 22: Messung und Sperre der eigenen Bildschirmzeit. */}
          <BildschirmzeitProvider onNotice={setNotice}>
            <KartenStandortProvider>
              <Shell key={Platform.OS === 'web' ? user?.id : undefined} setNotice={setNotice} />
            </KartenStandortProvider>
          </BildschirmzeitProvider>
          <Toast message={notice} onHide={hideNotice} />
        </View>
      </NeueBedingungen>
    </KontoFreigabe>
    </Bildschirmsperre>
  ) : (
    <LoginScreen />
  );
};

const App = () => (
  <SafeAreaProvider>
    <SupabaseProvider>
      <AuthProvider>
        {/*
          E16-4: Zwei-Faktor-Code und abgemeldete Geräte vor allem, was lädt
          (Schema 141). Einstellungen und Daten bauen sich erst nach dem Code auf.
        */}
        <ZweiFaktorSperre>
        <EinstellungenProvider>
          <ThemeProvider>
            <UploadAnzeige />
            <FarbfilterProvider>
              <DatenProvider>
                <RepostProvider>
                  <ProfilProvider>
                    <SpendenwegProvider>
                      <FarbfilterRahmen>
                        <BrowserRahmen><Root /></BrowserRahmen>
                        <CaptchaHost />
                      </FarbfilterRahmen>
                    </SpendenwegProvider>
                  </ProfilProvider>
                </RepostProvider>
              </DatenProvider>
            </FarbfilterProvider>
          </ThemeProvider>
        </EinstellungenProvider>
        </ZweiFaktorSperre>
      </AuthProvider>
    </SupabaseProvider>
  </SafeAreaProvider>
);

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  content: { flex: 1 },
}));

export default App;
