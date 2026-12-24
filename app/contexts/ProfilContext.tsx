import { aktiv as mitteilungsOptionAn } from '../../gemeinsam/mitteilungseinstellungen';
import { useEinstellungen } from './EinstellungenContext';
import * as Reel from '../../gemeinsam/reel';
import { reaktion } from '../../gemeinsam/rang';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clip,
  Community,
  Mitteilung,
  MitteilungAnzeige,
  MitteilungsBereich,
  Post,
  RasterEintrag,
  Spende,
  User,
  Video,
} from '../types';
import { useDaten } from '../contexts/DatenContext';
import { useSupabase } from '../contexts/SupabaseContext';
import * as Aktion from '../lib/aktionen';
import type { BlockBereich } from '../lib/aktionen';
import { beitragSpeichern } from '../lib/beitragSpeichern';

/*
 * Was hinter den drei Knoepfen oben rechts im eigenen Profil steckt:
 * Mitteilungen (Glocke) und die eigenen Inhalte (Plus).
 *
 * Der Zustand liegt hier und nicht im jeweiligen Bildschirm, weil er an
 * mehreren Stellen zugleich gebraucht wird - ein neuer Beitrag muss im Feed
 * *und* im eigenen Raster erscheinen, ein neuer Kanal in der Community-Liste
 * *und* im Community-Profil. Genau daran ist frueher schon das "neue
 * Eintraege tauchen nicht auf" gescheitert.
 *
 * Die Website macht dasselbe auf dem Server (web/server/app.js). Beide
 * Fassungen zeigen deshalb dieselben Mitteilungen.
 */

/*
 * Hier stand bis zum 01.09.2026 eine feste Liste aus dreizehn Mitteilungen:
 * "Anna hat deinen Beitrag geliked", "Elif folgt dir jetzt" und so weiter,
 * mit Kennungen wie u1 und p1, die es in der Datenbank gar nicht gibt.
 *
 * Sie wurde von niemandem mehr gelesen — die Mitteilungen kommen aus
 * `daten.mitteilungen` (lib/daten.ts, ladeMitteilungen). Uebrig war ein
 * Bestand erfundener Namen im Quelltext, der bei der naechsten Aenderung
 * jemanden auf die falsche Faehrte gefuehrt haette. Das war der letzte Rest
 * der alten Beispieldaten in der App.
 */

/** "vor 10 min", "vor 4 h", "vor 5 Tagen", "vor 3 W", "vor 2 M" - wie im Prototyp. */
export const zeitText = (minuten: number) => {
  if (minuten < 60) return `vor ${minuten} min`;
  const stunden = Math.floor(minuten / 60);
  if (stunden < 24) return `vor ${stunden} h`;
  const tage = Math.floor(stunden / 24);
  if (tage === 1) return 'vor 1 Tag';
  if (tage < 7) return `vor ${tage} Tagen`;
  const wochen = Math.floor(tage / 7);
  if (wochen < 5) return `vor ${wochen} W`;
  return `vor ${Math.floor(tage / 30)} M`;
};

// Nachtrag 4.3d: Satz „… hat auf deinen Kommentar geantwortet.“
const Kommentar = require('../../gemeinsam/kommentar') as typeof import('../../gemeinsam/kommentar');
// Kasten 28/15: Beitreten oder Anfrage — dieselbe Regel wie auf der Website.
const Beitritt = require('../../gemeinsam/beitritt') as typeof import('../../gemeinsam/beitritt');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt (Schema 150).
const FolgeRegel = require('../../gemeinsam/folgen') as typeof import('../../gemeinsam/folgen');
type FolgeZustand = import('../../gemeinsam/folgen').FolgeZustand;

/**
 * Woran ein Herz hängen kann. Seit Schema 49 gibt es auch Herzen an
 * Kommentaren — ohne diese Liste hieße es dort "gefällt dein Beitrag".
 * Dieselbe Liste steht in web/server/app.js: App und Website sagen denselben
 * Satz.
 */

const GEGENSTAND: Record<string, string> = {
  video: 'Video',
  comment: 'Kommentar',
  post: 'Beitrag',
};

const mitteilungText = (
  m: Mitteilung,
  communities: Community[],
  users: Record<string, User>
) => {
  const name = users[m.userId]?.name ?? 'Jemand';
  const kanal = communities.find((c) => c.id === m.ziel.id)?.name ?? 'einer Community';

  switch (m.art) {
    /*
     * Kasten RS 3 (Schema 102): Rechtsmitteilung — Eingangsbestätigung,
     * Entscheidung mit Begründung, Widerspruch. Der Satz kommt fertig aus der
     * Datenbank (rechtsmitteilung()); gleich auf der Website (mitteilungText,
     * `system`).
     */
    case 'system':
      return m.text || 'Neuigkeit zu einer Meldung. Details unter Einstellungen → Meine Meldungen.';
    case 'profil_beitrag':
      return `${name} hat ${m.ziel.art === 'post' ? 'einen neuen Beitrag' : 'ein neues Video'} veröffentlicht.`;
    case 'like':
      return `${name} gefällt dein ${GEGENSTAND[m.ziel.art] ?? 'Beitrag'}.`;
    case 'follow':
      return `${name} folgt dir jetzt.`;
    case 'comment':
      // Nachtrag 4.3d (Schema 92): Antwort auf einen Kommentar — Ziel ist
      // die Antwort selbst (target_type 'comment'). Satz aus
      // gemeinsam/kommentar.js, gleich in web/server/app.js.
      if (m.ziel.art === 'comment') return Kommentar.mitteilungAntwort(name);
      return `${name} hat deinen Beitrag kommentiert.`;
    case 'repost':
      return `${name} hat dein Video repostet.`;
    case 'mention':
      // Kasten 11.6: Markierung in einer Story (story_tags, Schema 68).
      if (m.ziel.art === 'story') return `${name} hat dich in einer Story markiert.`;
      // Kasten 25: @ im Community-Chat und im Unterthema (Schema 86).
      if (m.ziel.art === 'chat') return `${name} hat dich in einem Chat erwähnt.`;
      if (m.ziel.art === 'community') return `${name} hat dich in „${kanal}“ erwähnt.`;
      return m.ziel.art === 'post'
        ? `${name} hat dich in einem Beitrag markiert.`
        : `${name} hat dich in einem Kommentar erwähnt.`;
    case 'anfrage':
      return `${name} möchte mit dir schreiben.`;
    case 'anfrage_ok':
      return `${name} hat deine Anfrage angenommen.`;
    case 'messenger_anfrage':
      return `${name} möchte mit dir in den Messenger wechseln.`;
    case 'messenger_ok':
      return `${name} ist jetzt in deinem Messenger.`;
    case 'story':
      return `${name} hat auf deine Story geantwortet.`;
    case 'kanal':
      return `${name} hat einen neuen Kanal in „${kanal}“ erstellt.`;
    case 'beitritt':
      return `${name} ist „${kanal}“ beigetreten.`;
    // Kasten 28/15.2 (Schema 97). Gleicher Satz in web/server/app.js (mitteilungText).
    case 'beitritt_anfrage':
      return `${name} möchte „${kanal}“ beitreten.`;
    case 'beitritt_ok':
      return `${name} hat deine Anfrage für „${kanal}“ angenommen.`;
    // Kasten 28/15.4 (Schema 98). Gleicher Satz in web/server/app.js (mitteilungText).
    case 'freund_anfrage':
      return `${name} möchte mit dir befreundet sein.`;
    case 'instant': return `${name} hat dir ein Instant gesendet.`;
    case 'freund_ok':
      return `Du und ${name} seid jetzt befreundet.`;
    // Einstellungsfeedback 11.26, Kasten 6.7 (E16-6, Schema 150). Satz aus
    // gemeinsam/folgen.js, gleich in web/server/app.js (mitteilungText).
    case 'folge_anfrage':
    case 'folge_ok':
      return FolgeRegel.mitteilungText(m.art, name);
    case 'nachricht':
      return `Neue Nachrichten in „${kanal}“.`;
    case 'einladung':
      return `${name} hat dich zu „${kanal}“ eingeladen.`;
    // Kasten 8.3 (Schema 90): ziel = das Unterthema, in dem gesprochen wird.
    case 'ptt': {
      const pttCommunity =
        communities.find((c) => (c.unterthemen ?? []).some((u) => u.id === m.ziel.id))?.name ?? 'einer Community';
      return `${name} spricht in „${pttCommunity}“ – Push to Talk beitreten?`;
    }
  }
};

interface NeuesVideo {
  sekunden?: number;
  beschreibung: string;
  ort: string;
  quer: boolean;
  mediaUri?: string;
  /** Punkt 38: gewählte Musik, sonst Originalton. */
  music?: string;
  /** Kasten 7.5: ab welcher Sekunde der Sound läuft. */
  soundAb?: number;
  /** G15-5: Pflichtangabe beim Veröffentlichen. */
  kiGeneriert?: boolean;
}

interface ProfilWert {
  /* --- Glocke --- */
  pttMitteilungenErgaenzen: (liste: Mitteilung[]) => void;
  mitteilungen: (bereich: MitteilungsBereich) => MitteilungAnzeige[];
  ungelesen: (bereich: MitteilungsBereich) => number;
  alsGelesen: (id: string) => void;
  /** Eine Mitteilung aus der Liste nehmen (Freundschaftsanfrage erledigt). */
  mitteilungWeg: (id: string) => void;
  alleGelesen: (bereich: MitteilungsBereich) => void;

  /* --- Plus: eigene Inhalte --- */
  eigeneBeitraege: Post[];
  eigeneVideos: Video[];
  clips: Clip[];
  highlights: string[];
  playlists: string[];
  /** Dieselben Sammlungen, aber mit Inhalt: Anzahl und Vorschaubild. */
  sammlungen: Aktion.Sammlung[];
  /** Was in einer Sammlung liegt — wird erst beim Oeffnen geholt. */
  sammlungOeffnen: (id: string) => Promise<Aktion.Rasterkachel[]>;
  sammlungLoeschen: (s: Aktion.Sammlung) => void;
  /** Die Kreise neu holen — nach einem neuen Titelbild (Kasten 12.7/12.8). */
  sammlungenNeu: () => void;
  spende: Spende | null;
  raster: RasterEintrag[];

  beitragAnlegen: (werte: { beschreibung: string; ort: string; mediaUri?: string; medien?: import('../../gemeinsam/karussell').Medium[]; music?: string; soundAb?: number; kiGeneriert?: boolean }) => Promise<void>;
  videoAnlegen: (werte: NeuesVideo) => Promise<void>;
  highlightAnlegen: (name: string) => string | null;
  playlistAnlegen: (name: string) => string | null;
  spendeSetzen: (spende: Spende) => void;

  /** Like, Merken oder Repost bei einem Querformat-Video umschalten. */
  clipUmschalten: (id: string, was: 'like' | 'dislike' | 'save' | 'repost') => void;

  /* --- Kontaktinfo (Prototyp "MC + Kontakteinstellungen") --- */
  /** Mit einem Stern markierte Nachrichten. */
  markierte: string[];
  markieren: (messageId: string) => boolean;
  /** Favoriten und stummgeschaltete Chats. */
  favoriten: string[];
  favoritUmschalten: (userId: string) => boolean;
  chatStumm: string[];
  /**
   * Paket 7: `serverWert` ist chat.muted aus der Chatliste. Ohne ihn bleibt
   * das alte Umkehr-Verhalten (nur für Altaufrufer).
   */
  chatStummUmschalten: (chatId: string, serverWert?: boolean) => boolean;
  /** Was die Zeile „Benachrichtigungen“ zeigen soll (Wunsch bis der Server ihn kennt). */
  chatStummAnzeige: (chatId: string, serverWert: boolean) => boolean;
  /** Geleerte Chats - ihre Nachrichten werden nicht mehr angezeigt. */
  geleerteChats: string[];
  chatLeeren: (chatId: string) => void;

  /* --- Weitere Optionen im Profil einer Person --- */
  istStumm: (userId: string) => boolean;
  /*
   * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): blockiert je Bereich
   * (Schema 149). Ohne Bereich: in irgendeinem Bereich blockiert.
   */
  istBlockiert: (userId: string, bereich?: BlockBereich) => boolean;
  /** Die Bereiche, in denen ich die Person blockiert habe. */
  blockiertBereiche: (userId: string) => BlockBereich[];
  /** Alle Sperren: Person → Bereiche. */
  blockiertIn: Record<string, BlockBereich[]>;
  /** Umschalten. Gibt zurueck, was danach gilt. */
  stummSchalten: (userId: string) => boolean;
  /**
   * Setzt genau diese Bereiche (leer = überall entsperren). Wartet auf die
   * Datenbank: Fehler kommen als Text zurück und gehören ins offene Blatt.
   */
  blockierenSetzen: (userId: string, bereiche: BlockBereich[]) => Promise<{ ok: true; bereiche: BlockBereich[] } | { ok: false; fehler: string }>;
  /*
   * `melden` stand hier bis zum 22.10.2026 und meldete immer eine PERSON —
   * auch bei „Story melden". Seit Kasten RS 3 meldet jede Stelle über
   * components/MeldenSheet.tsx (Aktion.inhaltMelden, Schema 102).
   */

  /* --- Teilen --- */
  /** Wie oft dieser Beitrag oder dieses Video von hier aus gesendet wurde. */
  geteiltZaehler: Record<string, number>;
  geteilt: (id: string) => void;

  /* --- Communitys --- */
  communities: Community[];
  /** Kasten 28/15: gibt den Grund zurück, wenn es nicht geklappt hat. */
  kanalBeitreten: (id: string, bekannt?: Community) => Promise<string | null>;
  /** Kasten 28/16: Community mit Bild, Biografie, Link, Unterthemen, Einladung. */
  communityErstellen: (
    werte: { name: string; bio: string; link: string; unterthemen: string[]; privat: boolean },
    bildUrl: string | null,
    code: string
  ) => Promise<{ fehler?: string; id?: string; hinweis?: string }>;
  /** Kästen 28/10.2 und 16: Einladung annehmen (QR-Code). */
  einladungAnnehmen: (code: string) => Promise<{ fehler?: string; communityId?: string; kanalId?: string | null }>;
  /** Kasten 28/10.2: Unterthema mit Biografie, Link, privat, Einladung. */
  unterthemaErstellen: (
    communityId: string,
    werte: { name: string; bio: string; link: string; privat: boolean },
    code: string
  ) => Promise<{ fehler?: string; id?: string; hinweis?: string }>;
  /**
   * Den Stumm-Zustand einer Community im Bildschirmstand nachziehen.
   *
   * Geschrieben wird im Blatt selbst (useAktionen.communityStumm); hier geht
   * es nur darum, dass die Einstellungsliste „Gestummte Communitys" und der
   * Schalter dasselbe zeigen, ohne dass alles neu geladen werden muss.
   */
  kanalStummSetzen: (id: string, stumm: boolean) => void;
  /** Kasten 8.4: den gespeicherten PTT-Schalter in die Liste übernehmen. */
  kanalPttSetzen: (id: string, an: boolean) => void;
  /** Beim Oeffnen: die ungelesenen Nachrichten des Kanals auf null setzen. */
  kanalGelesen: (id: string) => void;
  /** Kasten 28/15.5: eine Community aus der Datenbanksuche in die Liste aufnehmen. */
  communityMerken: (community: Community, unterthemenAktualisieren?: boolean) => void;

  /* --- Folgen --- */
  /*
   * Henrik: "Follower/Follows muessen ueberall synchronisiert werden: Home,
   * Kurzvideos, normale Videos, Suche, Profile usw."
   *
   * Vorher hing der Zustand am einzelnen Beitrag (post.following). Wer im
   * Feed auf "Folgen" tippte, aenderte damit nur diesen einen Beitrag - ein
   * zweiter Beitrag derselben Person zeigte weiter "Folgen", und im Profil
   * stand auch nichts anderes. Jetzt haengt er an der Person und gilt damit
   * an jeder Stelle gleich.
   */
  gefolgt: string[];
  /** Nur angenommene Follows (Schema 150) — eine offene Anfrage ist kein Folgen. */
  folgtPerson: (userId: string) => boolean;
  /**
   * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): meine offenen
   * Folgeanfragen (ich → X) und der Zustand je Person für den Knopf.
   */
  angefragt: string[];
  folgeZustand: (userId: string) => FolgeZustand;
  /**
   * Umschalten: Folgen → (Gefolgt | Angefragt), Angefragt → zurückziehen,
   * Gefolgt → entfolgen. Gibt den vorläufigen Zustand zurück; sobald die
   * Datenbank geantwortet hat (der Wert `angenommen` wird zurückgelesen),
   * steht der echte Stand da und `melden` bekommt den passenden Satz
   * („Folgeanfrage gesendet“, „Du folgst …“ …) — oder den Fehler.
   */
  folgenUmschalten: (userId: string, melden?: (text: string) => void, nurEntfolgen?: boolean) => FolgeZustand;
  /** Offene Folgeanfragen an mich (X → ich), neueste zuerst. */
  folgeanfragen: string[];
  /** Annehmen (RPC) oder ablehnen (Zeile löschen). null bei Erfolg, sonst der Grund. */
  folgeanfrageEntscheiden: (vonId: string, annehmen: boolean) => Promise<string | null>;
  /** Nach dem Wechsel auf „öffentlich“: die Datenbank hat alle offenen Anfragen angenommen. */
  folgeanfragenAlleAngenommen: () => void;

  /* --- Eigenes Profil bearbeiten --- */
  /*
   * Henrik: "Profilbild, Name, Info/Bio, Link usw. ueber eine
   * Bearbeitungseinstellung aendern koennen."
   *
   * In den Einstellungen gab es zwar ein Formular, es hat den Namen aber
   * nirgends hingeschrieben - nur einen Hinweis eingeblendet. Der Wert liegt
   * jetzt hier, damit ihn Profil, Einstellungen und Feed gleich sehen.
   */
  eigenesProfil: EigenesProfil;
  profilSpeichern: (werte: Partial<EigenesProfil>) => void;
  /**
   * Wie profilSpeichern, aber mit Ergebnis: null bei Erfolg, sonst der Grund.
   * Für die Seite „Profil bearbeiten“ (Kasten 1.3) — dort steht ein Fehler
   * auf der Seite, nicht in einer Meldung hinter ihr.
   */
  profilSpeichernWarten: (werte: Partial<EigenesProfil>) => Promise<string | null>;
}

export interface EigenesProfil {
  name: string;
  bio: string;
  link: string;
  /** Kasten 1.3 (Schema 88). */
  pronomen: string;
  /** Kasten 1.3 (Schema 88): bis zu fünf; `link` ist immer der erste. */
  links: { url: string; titel: string }[];
  /** Selbst gewaehltes Bild. Liegt nur auf diesem Geraet. */
  bildUri?: string;
}

const GRUND_RASTER: RasterEintrag[] = [
  'image', 'video', 'image', 'video', 'image', 'image',
  'video', 'image', 'video', 'image', 'video', 'image',
].map((kind, i) => ({ id: `me_g${i}`, kind: kind as 'image' | 'video' }));

/**
 * Neue Werte ins Profil übernehmen. Das kleine Blatt kennt nur `link`: es
 * ersetzt den ersten der Links (dieselbe Regel wie der Trigger in Schema 88),
 * die übrigen bleiben.
 */
const profilZusammen = (vorher: EigenesProfil, werte: Partial<EigenesProfil>): EigenesProfil => {
  const neu = { ...vorher, ...werte };
  if (werte.link !== undefined && werte.links === undefined) {
    const einzel = werte.link.trim();
    const rest = (vorher.links ?? []).slice(1);
    neu.links = einzel ? [{ url: einzel, titel: '' }, ...rest] : [];
  }
  return neu;
};

const ProfilContext = createContext<ProfilWert | null>(null);

export const useProfil = () => {
  const wert = useContext(ProfilContext);
  if (!wert) throw new Error('useProfil braucht den ProfilProvider');
  return wert;
};

export const ProfilProvider = ({ children }: { children: React.ReactNode }) => {
  /*
   * Der Ausgangsstand kommt aus der Datenbank, nicht aus einer Liste im
   * Quelltext. Was der Nutzer hier ändert, wird sofort angezeigt und
   * gleichzeitig gespeichert; beim nächsten Laden kommt es von dort zurück.
   */
  const daten = useDaten();
  const { supabase } = useSupabase();

  /*
   * Schreiben, was hier umgeschaltet wird.
   *
   * Bis zum 01.09.2026 lebten Like, Speichern, Repost und Folgen nur in
   * diesem Zustand. Nach einem Neustart der App war alles weg, und auf der
   * Website erschien es nie. Der Zustand hier bleibt — er macht die Anzeige
   * sofort richtig — aber er ist nicht mehr das Einzige, was passiert.
   */
  /*
   * Die Sammlungen holen — eigenstaendig, nicht ueber DatenContext.
   *
   * DatenContext laedt einmal beim Start. Eine Sammlung aendert sich aber
   * jedes Mal, wenn jemand etwas einsortiert; sie muss also nachladbar sein,
   * ohne den gesamten Bestand neu zu ziehen.
   */
  const sammlungenLaden = useCallback(() => {
    if (!supabase || !daten.ichId) return;
    Promise.all([
      Aktion.sammlungenVon(supabase, daten.ichId, 'playlist'),
      Aktion.sammlungenVon(supabase, daten.ichId, 'highlight'),
    ])
      .then(([pl, hl]) => setSammlungen([...pl, ...hl]))
      .catch((e: any) => console.error('Sammlungen laden fehlgeschlagen:', e?.message ?? e));
  }, [supabase, daten.ichId]);

  const schreiben = useCallback(
    (was: string, tun: (c: any, ich: string) => Promise<unknown>, zurueck: () => void) => {
      if (!supabase || !daten.ichId) return;
      tun(supabase, daten.ichId).catch((e: any) => {
        console.error(`${was} fehlgeschlagen:`, e?.message ?? e);
        zurueck();
      });
    },
    [supabase, daten.ichId]
  );

  const [alle, setAlle] = useState<Mitteilung[]>([]);
  useEffect(() => setAlle(daten.mitteilungen), [daten.mitteilungen]);
  const pttMitteilungenErgaenzen = useCallback((liste: Mitteilung[]) => {
    setAlle((vorher) => {
      const bekannt = new Set(vorher.map((m) => m.id));
      const neu = liste.filter((m) => !bekannt.has(m.id));
      return neu.length ? [...neu, ...vorher].slice(0, 100) : vorher;
    });
  }, []);

  const [communities, setCommunities] = useState<Community[]>([]);

  const [eigeneBeitraege, setEigeneBeitraege] = useState<Post[]>([]);
  const [eigeneVideos, setEigeneVideos] = useState<Video[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [highlights, setHighlights] = useState<string[]>([]);
  const [playlists, setPlaylists] = useState<string[]>([]);
  /*
   * Seit Schema 46 haben Highlights und Playlists einen Inhalt.
   *
   * `highlights` und `playlists` oben sind die alten Namenslisten aus
   * `profiles`. Sie bleiben vorerst stehen, weil an ihnen noch das Anlegen
   * haengt; gelesen wird im Profil aber aus `sammlungen` — nur dort steht,
   * was darin liegt, und nur daraus laesst sich ein Vorschaubild bilden.
   */
  const [sammlungen, setSammlungen] = useState<Aktion.Sammlung[]>([]);
  const [spende, setSpende] = useState<Spende | null>(null);
  const [raster, setRaster] = useState<RasterEintrag[]>([]);
  const [geteiltZaehler, setGeteiltZaehler] = useState<Record<string, number>>({});
  const [stumm, setStumm] = useState<string[]>([]);
  const [blockiertIn, setBlockiertIn] = useState<Record<string, BlockBereich[]>>({});
  const [markierte, setMarkierte] = useState<string[]>([]);
  const [favoriten, setFavoriten] = useState<string[]>([]);
  const [chatStumm, setChatStumm] = useState<string[]>([]);
  const [geleerteChats, setGeleerteChats] = useState<string[]>([]);

  /*
   * Wem man folgt - eine Liste fuer die ganze App, siehe ProfilWert.
   *
   * Sie steht in der Tabelle `follows`. Vorher hing der Zustand am einzelnen
   * Beitrag: wer im Feed auf "Folgen" tippte, aenderte damit nur diesen einen.
   */
  const [gefolgt, setGefolgt] = useState<string[]>([]);

  const folgtPerson = useCallback((userId: string) => gefolgt.includes(userId), [gefolgt]);
  // Kasten 6.7 (E16-6): offene Anfragen in beide Richtungen.
  const [angefragt, setAngefragt] = useState<string[]>([]);
  const [folgeanfragen, setFolgeanfragen] = useState<string[]>([]);
  const folgeZustand = useCallback(
    (userId: string): FolgeZustand =>
      gefolgt.includes(userId) ? 'gefolgt' : angefragt.includes(userId) ? 'angefragt' : 'folgen',
    [gefolgt, angefragt]
  );

  const [eigenesProfil, setEigenesProfil] = useState<EigenesProfil>({
    name: '',
    bio: '',
    link: '',
    pronomen: '',
    links: [],
  });

  /*
   * Sobald die Inhalte da sind (oder nach neuLaden()), wird alles hier
   * uebernommen. `daten.geladen` ist der Zeitstempel des Ladevorgangs - er
   * aendert sich bei jedem Laden und nur dann.
   */
  useEffect(() => {
    if (!daten.geladen) return;
    setCommunities(daten.communities);
    setClips(daten.clips);
    setHighlights(daten.highlights);
    setPlaylists(daten.playlists);
    // Die Spendenaktion stand bisher nur im Arbeitsspeicher der App: nach
    // einem Neustart war sie weg, obwohl sie in der Datenbank stand.
    setSpende(daten.spende);
    setGefolgt(daten.gefolgt);
    setAngefragt(daten.angefragt);
    setFolgeanfragen(daten.folgeanfragen);
    setStumm(daten.stummgeschaltet);
    setBlockiertIn(daten.blockiertIn ?? {});
    setMarkierte(daten.markierte);
    setFavoriten(daten.favoriten);
    setEigenesProfil(daten.eigenesProfil);
    // Das Raster zeigt, was man selbst veroeffentlicht hat - nicht mehr eine
    // erfundene Kachelfolge.
    setRaster(
      [...daten.posts, ...daten.videos, ...daten.clips]
        .filter((e) => e.userId === 'me')
        .map((e) => ({
          id: e.id,
          art: daten.posts.some(p=>p.id===e.id)?'post':daten.clips.some(p=>p.id===e.id)?'clip':'reel',
          kind: daten.posts.some((p) => p.id === e.id) ? 'image' : 'video',
          eigen: true,
          medienAnzahl: (e as {medien?:unknown[]}).medien?.length,
          mediaUri: (e as { mediaUri?: string }).mediaUri,
          standbild: (e as { standbild?: string }).standbild,
          kiGeneriert: e.kiGeneriert === true,
        }))
    );
    setEigeneBeitraege([]);
    setEigeneVideos([]);
  }, [daten.geladen]);

  const profilSpeichern = useCallback(
    (werte: Partial<EigenesProfil>) => {
      const vorherStand = eigenesProfil;
      setEigenesProfil((vorher) => {
        return profilZusammen(vorher, werte);
      });

      /*
       * Und in die Datenbank. Henrik wollte ausdruecklich „Name, Info/Bio,
       * Link ueber eine Bearbeitungseinstellung aendern koennen" — das
       * Formular gab es, gespeichert wurde aber nichts. Nach dem naechsten
       * Start stand wieder der alte Name da.
       *
       * `bildUri` bleibt draussen: das ist ein Pfad auf diesem Geraet und
       * gehoert nicht in eine Spalte, die andere Geraete lesen.
       */
      const { bildUri, ...felder } = werte;
      if (Object.keys(felder).length === 0) return;

      schreiben('Das Profil', (c, ich) => Aktion.profilAendern(c, ich, felder), () =>
        setEigenesProfil(vorherStand)
      );
    },
    [eigenesProfil, schreiben]
  );

  const profilSpeichernWarten = useCallback(
    async (werte: Partial<EigenesProfil>): Promise<string | null> => {
      const { bildUri, ...felder } = werte;
      if (Object.keys(felder).length === 0) return null;
      if (!supabase || !daten.ichId) return 'Dafür musst du angemeldet sein';
      // `link` wandert mit den Links: alte Leser sehen den ersten (Schema 88
      // hält es in der Datenbank ohnehin gleich).
      if (felder.links) felder.link = felder.links[0]?.url ?? '';
      try {
        await Aktion.profilAendern(supabase, daten.ichId, felder);
      } catch (e: any) {
        return e?.message ?? 'Das Profil ließ sich nicht speichern';
      }
      setEigenesProfil((vorher) => profilZusammen(vorher, felder));
      return null;
    },
    [supabase, daten.ichId]
  );

  /*
   * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): drei Zustände statt zwei.
   * Vorläufig wird angezeigt, was zu erwarten ist (privates Profil → Anfrage);
   * danach gilt, was die Datenbank zurückgibt (`angenommen`). Beide Listen
   * werden aus diesem einen Ergebnis gesetzt, nie geraten.
   */
  const folgeSetzen = useCallback((userId: string, z: FolgeZustand) => {
    setGefolgt((prev) => (z === 'gefolgt' ? (prev.includes(userId) ? prev : [...prev, userId]) : prev.filter((id) => id !== userId)));
    setAngefragt((prev) =>
      z === 'angefragt' ? (prev.includes(userId) ? prev : [...prev, userId]) : prev.filter((id) => id !== userId)
    );
  }, []);

  const folgenUmschalten = useCallback(
    (userId: string, melden?: (text: string) => void, nurEntfolgen = false): FolgeZustand => {
      const vorher = folgeZustand(userId);
      if (nurEntfolgen && vorher !== 'gefolgt') return vorher;
      const vermutlich: FolgeZustand =
        vorher !== 'folgen' ? 'folgen' : daten.users[userId]?.privat ? 'angefragt' : 'gefolgt';
      folgeSetzen(userId, vermutlich);
      const name = daten.users[userId]?.name;

      // Und in die Datenbank, damit es den App-Start ueberlebt und auf der
      // Website ankommt. Scheitert es, wird zurueckgestellt.
      if (!supabase || !daten.ichId) {
        folgeSetzen(userId, vorher);
        melden?.('Dafür musst du angemeldet sein');
        return vorher;
      }
      Aktion.folgen(supabase, daten.ichId, userId, nurEntfolgen)
        .then((echt) => {
          folgeSetzen(userId, echt);
          melden?.(FolgeRegel.meldung(vorher, echt, name));
        })
        .catch((e: any) => {
          console.error('Das Folgen fehlgeschlagen:', e?.message ?? e);
          folgeSetzen(userId, vorher);
          melden?.('Das Folgen hat nicht geklappt');
        });

      return vermutlich;
    },
    [folgeZustand, folgeSetzen, supabase, daten.ichId, daten.users]
  );

  const folgeanfrageEntscheiden = useCallback(
    async (vonId: string, annehmen: boolean): Promise<string | null> => {
      if (!supabase || !daten.ichId) return 'Dafür musst du angemeldet sein';
      try {
        if (annehmen) await Aktion.folgeanfrageAnnehmen(supabase, daten.ichId, vonId);
        else await Aktion.folgeanfrageAblehnen(supabase, daten.ichId, vonId);
      } catch (e: any) {
        return e?.message ?? 'Das hat nicht geklappt';
      }
      setFolgeanfragen((prev) => prev.filter((id) => id !== vonId));
      // Die Mitteilung „möchte dir folgen" räumt die Datenbank selbst weg
      // (folgeanfrage_annehmen bzw. mitteilung_weg_bei_folgen); hier sofort.
      setAlle((prev) => prev.filter((m) => !(m.art === 'folge_anfrage' && m.userId === vonId)));
      return null;
    },
    [supabase, daten.ichId]
  );

  const folgeanfragenAlleAngenommen = useCallback(() => {
    setFolgeanfragen([]);
    setAlle((prev) => prev.filter((m) => m.art !== 'folge_anfrage'));
  }, []);

  const { einstellungen } = useEinstellungen();
  const mitteilungen = useCallback(
    (bereich: MitteilungsBereich): MitteilungAnzeige[] =>
      alle
        // Rechtsmitteilungen (bereich 'system') stehen in beiden Glocken.
        .filter((m) => m.bereich === bereich || m.bereich === 'system')
        .sort((a, b) => a.minuten - b.minuten)
        .map((m) => ({
          id: m.id,
          text: m.bereich === 'system' || mitteilungsOptionAn(einstellungen, 'vorschau', bereich)
            ? mitteilungText(m, communities, daten.users)
            : 'Neue Mitteilung',
          zeit: zeitText(m.minuten),
          gelesen: m.gelesen,
          ziel: m.art === 'system' ? { art: 'meldung' as const, id: m.ziel.id } : m.ziel,
          art: m.art,
          userId: m.userId,
        })),
    [alle, communities, daten.users, einstellungen]
  );

  const ungelesen = useCallback(
    (bereich: MitteilungsBereich) =>
      alle.filter((m) => (m.bereich === bereich || m.bereich === 'system') && !m.gelesen).length,
    [alle]
  );

  const alsGelesen = useCallback(
    (id: string) => {
      setAlle((prev) => prev.map((m) => (m.id === id ? { ...m, gelesen: true } : m)));
      // Sonst steht der rote Punkt beim naechsten Start wieder da.
      schreiben('Mitteilung als gelesen', (c, ich) => Aktion.mitteilungGelesen(c, ich, id), () =>
        setAlle((prev) => prev.map((m) => (m.id === id ? { ...m, gelesen: false } : m)))
      );
    },
    [schreiben]
  );

  /**
   * Kasten 28/15.4: nach Annehmen/Ablehnen einer Freundschaftsanfrage löscht
   * der Auslöser in Schema 98 die Mitteilung; hier verschwindet sie sofort.
   */
  const mitteilungWeg = useCallback((id: string) => {
    setAlle((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const alleGelesen = useCallback(
    (bereich: MitteilungsBereich) => {
      // Welche vorher ungelesen waren — nur die duerfen zurueckgedreht werden.
      let vorher: string[] = [];
      setAlle((prev) => {
        const hier = (m: Mitteilung) => m.bereich === bereich || m.bereich === 'system';
        vorher = prev.filter((m) => hier(m) && !m.gelesen).map((m) => m.id);
        return prev.map((m) => (hier(m) ? { ...m, gelesen: true } : m));
      });

      schreiben(
        'Alle als gelesen',
        (c, ich) => Aktion.alleMitteilungenGelesen(c, ich, bereich),
        () => setAlle((prev) => prev.map((m) => (vorher.includes(m.id) ? { ...m, gelesen: false } : m)))
      );
    },
    [schreiben]
  );

  /** Upload und Datenbank müssen fertig sein, bevor eine Kachel erscheint. */
  const inDatenbank = useCallback(async (felder: Aktion.NeuerBeitrag) => {
    if (!supabase || !daten.ichId) throw new Error('Bitte erneut anmelden.');
    return beitragSpeichern(supabase, daten.ichId, felder);
  }, [supabase, daten.ichId]);

  const beitragAnlegen: ProfilWert['beitragAnlegen'] = useCallback(async ({ beschreibung, ort, mediaUri, medien, music, soundAb, kiGeneriert }) => {
    const gespeichert = await inDatenbank({ art: 'post', beschreibung, ort: ort || '', musik: music || 'Originalton', soundAb, mediaUrl: mediaUri, medien, kiGeneriert });
    const id = gespeichert.id;
    mediaUri = gespeichert.mediaUri;
    setEigeneBeitraege((prev) => [
      {
        id,
        userId: 'me',
        location: ort || '',
        music: music || 'Originalton',
        description: beschreibung,
        likedBy: '',
        likes: 0,
        comments: 0,
        liked: false,
        saved: false,
        following: false,
        notify: false,
        reposts: 0,
        reposted: false,
        mediaUri, medien,
        kiGeneriert: kiGeneriert === true, kiVon: kiGeneriert ? 'autor' : null,
      },
      ...prev,
    ]);
    setRaster((prev) => [{ id, kind: 'image',art:'post', eigen: true, mediaUri,medienAnzahl:medien?.length, kiGeneriert: kiGeneriert === true }, ...prev]);

  }, [inDatenbank]);

  const videoAnlegen: ProfilWert['videoAnlegen'] = useCallback(async ({ beschreibung, ort, quer, mediaUri, music, soundAb, sekunden, kiGeneriert }) => {
    const gespeichert = await inDatenbank({ art: quer ? 'clip' : 'reel', titel: quer ? beschreibung : '', beschreibung, ort: ort || '', musik: music || 'Originalton', soundAb, mediaUrl: mediaUri, sekunden, dauer: Reel.zeit(sekunden || 0), kiGeneriert });
    const ki = { kiGeneriert: kiGeneriert === true, kiVon: kiGeneriert ? ('autor' as const) : null };
    const id = gespeichert.id;
    mediaUri = gespeichert.mediaUri;

    if (quer) {
      setClips((prev) => [
        { id, userId: 'me', title: beschreibung, duration: Reel.zeit(sekunden || 0), views: 0, age: 'gerade eben', art: 'standard', mediaUri, ...ki },
        ...prev,
      ]);
    } else {
      setEigeneVideos((prev) => [
        {
          id,
          userId: 'me',
          description: beschreibung,
          location: ort || '',
          music: music || 'Originalton',
          likes: 0,
          comments: 0,
          shares: 0,
          liked: false,
          saved: false,
          reposted: false,
          notify: true,
          mediaUri,
          ...ki,
        },
        ...prev,
      ]);
    }
    setRaster((prev) => [{ id, kind: 'video', art:quer?'clip':'reel',eigen: true, mediaUri, kiGeneriert: ki.kiGeneriert }, ...prev]);

  }, [inDatenbank]);

  useEffect(() => {
    sammlungenLaden();
  }, [sammlungenLaden]);

  const sammlungOeffnen = useCallback(
    async (id: string) => {
      if (!supabase) return [];
      return Aktion.sammlungInhalt(supabase, id);
    },
    [supabase]
  );

  /*
   * Highlights und Playlists sind zwei Textlisten in der eigenen Profilzeile.
   * Sie standen in der App nur hier im Zustand: nach dem naechsten Start
   * waren sie weg, obwohl die Website sie laengst speicherte (handleProfilListe).
   */
  /** Gibt einen Fehlertext zurueck, wenn es nicht geklappt hat - sonst null. */
  const highlightAnlegen = useCallback(
    (name: string) => {
      if (highlights.includes(name)) return 'Dieses Highlight gibt es schon';
      setHighlights((prev) => [...prev, name]);
      schreiben(
        'Das Highlight',
        // Beides: die alte Namensliste, an der die Website noch haengt, und
        // die Sammlung, die den Inhalt traegt. Solange die alte Liste
        // gelesen wird, waere nur eines von beidem ein Auseinanderlaufen.
        async (c, ich) => {
          await Aktion.profilListe(c, ich, 'highlights', name);
          await Aktion.sammlungAnlegen(c, ich, 'highlight', name);
          sammlungenLaden();
        },
        () => setHighlights((prev) => prev.filter((h) => h !== name))
      );
      return null;
    },
    [highlights, schreiben, sammlungenLaden]
  );

  const playlistAnlegen = useCallback(
    (name: string) => {
      if (playlists.includes(name)) return 'Diese Playlist gibt es schon';
      setPlaylists((prev) => [...prev, name]);
      schreiben(
        'Die Playlist',
        async (c, ich) => {
          await Aktion.profilListe(c, ich, 'playlists', name);
          await Aktion.sammlungAnlegen(c, ich, 'playlist', name);
          sammlungenLaden();
        },
        () => setPlaylists((prev) => prev.filter((p) => p !== name))
      );
      return null;
    },
    [playlists, schreiben, sammlungenLaden]
  );

  /*
   * Eine Sammlung wieder loeschen. Bis zum 20.09.2026 gab es diesen Weg
   * nicht: anlegen ging, loeschen nicht.
   *
   * Der Name muss auch aus der alten Textliste heraus, sonst steht der Kreis
   * nach dem naechsten Start wieder da — nur ohne id und ohne Inhalt.
   * Gegenstueck zu highlightAnlegen / playlistAnlegen.
   */
  const sammlungLoeschen = useCallback(
    (s: Aktion.Sammlung) => {
      const spalte = s.art === 'highlight' ? 'highlights' : 'playlists';
      const vorher = s.art === 'highlight' ? highlights : playlists;
      const setzen = s.art === 'highlight' ? setHighlights : setPlaylists;

      setzen((prev) => prev.filter((n) => n !== s.name));
      schreiben(
        s.art === 'highlight' ? 'Das Highlight' : 'Die Playlist',
        async (c, ich) => {
          await Aktion.sammlungLoeschen(c, s.id);
          await Aktion.profilListeOhne(c, ich, spalte, s.name);
          sammlungenLaden();
        },
        () => setzen(vorher)
      );
    },
    [highlights, playlists, schreiben, sammlungenLaden]
  );

  /*
   * Das Spendenziel wurde beim Laden aus der Datenbank geholt (siehe oben,
   * setSpende(daten.spende)) — aber nie hineingeschrieben. Wer es in der App
   * setzte, sah es bis zum naechsten Start und danach nie wieder.
   */
  const spendeSetzen = useCallback(
    (neu: Spende) => {
      const vorher = spende;
      setSpende(neu);
      schreiben('Das Spendenziel', (c, ich) => Aktion.spendeSetzen(c, ich, neu as any), () =>
        setSpende(vorher)
      );
    },
    [spende, schreiben]
  );

  /*
   * Community und Unterthema erstellen (Kästen 28/10.2 und 16, Schema 99).
   *
   * Bis zum 21.10.2026 trug die App beides zuerst nur in ihren Zustand ein
   * und schrieb im Hintergrund — das Unterthema „Allgemein" einer neuen
   * Community kam dabei nie in die Datenbank, und ein Fehler ließ die Zeile
   * still verschwinden. Jetzt wird gewartet: Die Seite schließt erst, wenn
   * alles gespeichert ist, und ein Fehler steht auf der Seite.
   *
   * Gleiche Reihenfolge wie POST /api/communities auf der Website:
   * Community → Mitgliedschaft → „Allgemein" → weitere Unterthemen →
   * Einladung. Zurück kommt { fehler } oder { id, hinweis }.
   */
  const communityErstellen = useCallback(
    async (
      werte: { name: string; bio: string; link: string; unterthemen: string[]; privat: boolean },
      bildUrl: string | null,
      code: string
    ): Promise<{ fehler?: string; id?: string; hinweis?: string }> => {
      if (!supabase || !daten.ichId) return { fehler: 'Dafür musst du angemeldet sein' };
      if (communities.some((c) => c.name.toLowerCase() === werte.name.toLowerCase())) {
        return { fehler: 'Diese Community gibt es schon' };
      }
      if (!(await Aktion.communityNameFrei(supabase, werte.name))) {
        return { fehler: `„${werte.name}“ gibt es schon — such sie in der Community-Suche` };
      }
      let id: string;
      try {
        id = await Aktion.communityAnlegen(supabase, daten.ichId, werte.name, werte.bio, werte.privat, {
          bio: werte.bio,
          link: werte.link,
          bildUrl,
        });
      } catch (e: any) {
        return { fehler: e?.message ?? 'Die Community ließ sich nicht anlegen' };
      }

      // Was danach scheitert, lässt die Community stehen — sie ist da, nur
      // unvollständig. Das sagt der Hinweis, statt still zu schweigen.
      const fehlt: string[] = [];
      for (const name of ['Allgemein', ...werte.unterthemen]) {
        try {
          await Aktion.kanalAnlegen(supabase, daten.ichId, id, name);
        } catch {
          fehlt.push(name);
        }
      }
      let ohneEinladung = false;
      try {
        await Aktion.einladungSpeichern(supabase, daten.ichId, code, id);
      } catch {
        ohneEinladung = true;
      }
      await daten.neuLaden();

      const hinweise = [
        fehlt.length ? `Nicht angelegt: ${fehlt.join(', ')}` : '',
        ohneEinladung ? 'Der Einladungslink gilt noch nicht' : '',
      ].filter(Boolean);
      return { id, hinweis: hinweise.length ? hinweise.join(' · ') : undefined };
    },
    [supabase, daten, communities]
  );

  const unterthemaErstellen = useCallback(
    async (
      communityId: string,
      werte: { name: string; bio: string; link: string; privat: boolean },
      code: string
    ): Promise<{ fehler?: string; id?: string; hinweis?: string }> => {
      if (!supabase || !daten.ichId) return { fehler: 'Dafür musst du angemeldet sein' };
      const community = communities.find((c) => c.id === communityId);
      if (!community) return { fehler: 'Diese Community gibt es nicht mehr' };
      if ((community.unterthemen ?? []).some((u) => u.name.toLowerCase() === werte.name.toLowerCase())) {
        return { fehler: 'Dieses Unterthema gibt es schon' };
      }
      let id: string;
      try {
        id = await Aktion.kanalAnlegen(supabase, daten.ichId, communityId, werte.name, werte);
      } catch (e: any) {
        return { fehler: e?.message ?? 'Das Unterthema ließ sich nicht anlegen' };
      }
      let hinweis: string | undefined;
      try {
        await Aktion.einladungSpeichern(supabase, daten.ichId, code, communityId, id);
      } catch {
        hinweis = 'Der Einladungslink gilt noch nicht';
      }
      await daten.neuLaden();
      return { id, hinweis };
    },
    [supabase, daten, communities]
  );

  /** Kästen 28/10.2 und 16: Einladung (QR-Code) annehmen — die Datenbank entscheidet. */
  const einladungAnnehmen = useCallback(
    async (code: string): Promise<{ fehler?: string; communityId?: string; kanalId?: string | null }> => {
      if (!supabase) return { fehler: 'Dafür musst du angemeldet sein' };
      try {
        const e = await Aktion.einladungAnnehmen(supabase, code);
        await daten.neuLaden();
        return e;
      } catch (e: any) {
        return { fehler: e?.message ?? 'Diese Einladung gibt es nicht mehr' };
      }
    },
    [supabase, daten]
  );

  const kanalBeitreten = useCallback(
    (id: string, bekannt?: Community): Promise<string | null> => {
      /*
       * Kasten 28/15.1: bei einer privaten Community wird aus Beitreten eine
       * Anfrage (und aus „Angefragt" das Zurückziehen). Mitglied wird man
       * erst, wenn der Ersteller annimmt — das trägt die Datenbank ein
       * (beitrittsanfrage_annehmen, Schema 97), nie dieser Knopf.
       *
       * Zurück kommt der Grund, wenn es nicht geklappt hat. Vorher stellte
       * sich der Knopf nur still zurück; bei einer Anfrage, die die
       * Datenbank ablehnt, sähe man sonst nie, warum.
       */
      // `bekannt`: ein Treffer aus der Datenbanksuche, der gerade erst gemerkt wurde.
      const zustand = Beitritt.zustand(communities.find((c) => c.id === id) ?? bekannt);
      if (zustand === 'eigen') return Promise.resolve(null);
      if (!supabase || !daten.ichId) return Promise.resolve('Dafür musst du angemeldet sein');

      const anfrage = zustand === 'anfragen' || zustand === 'angefragt';
      const drehen = anfrage
        ? () => setCommunities((prev) => prev.map((c) => (c.id === id ? { ...c, angefragt: !c.angefragt } : c)))
        : () =>
            setCommunities((prev) =>
              prev.map((c) =>
                c.id === id ? { ...c, joined: !c.joined, members: c.members + (c.joined ? -1 : 1) } : c
              )
            );
      const tun =
        zustand === 'anfragen'
          ? Aktion.beitrittAnfragen(supabase, daten.ichId, id)
          : zustand === 'angefragt'
            ? Aktion.beitrittsanfrageZurueckziehen(supabase, daten.ichId, id)
            : // Und in die Datenbank — sonst ist man nach dem naechsten Start
              // wieder draussen, und die Website sieht den Beitritt nie.
              Aktion.communityBeitritt(supabase, daten.ichId, id);

      drehen();
      return tun
        .then(() => null)
        .catch((e: any) => {
          console.error('Der Beitritt fehlgeschlagen:', e?.message ?? e);
          drehen();
          return e?.message || 'Das hat nicht geklappt';
        });
    },
    [supabase, daten.ichId, communities]
  );

  const kanalStummSetzen = useCallback((id: string, stumm: boolean) => {
    setCommunities((prev) => prev.map((c) => (c.id === id ? { ...c, stumm } : c)));
  }, []);
  const kanalPttSetzen = useCallback((id: string, an: boolean) => {
    setCommunities((prev) => prev.map((c) => (c.id === id ? { ...c, pttBenachrichtigung: an } : c)));
  }, []);

  // Gezielt nachgeladene Clips ändern keinen Bootstrap-Zeitstempel.
  // Im Spieler verfügbar halten, in der normalen Querformatliste ausfiltern.
  useEffect(() => {
    setClips(prev => {
      const neue=daten.clips.filter(c=>c.nurEinzeln&&!prev.some(p=>p.id===c.id));
      return neue.length?[...prev,...neue]:prev;
    });
  },[daten.clips]);

  const clipUmschalten = useCallback(
    (id: string, was: 'like' | 'dislike' | 'save' | 'repost') => {
      const vorher = clips.find((c) => c.id === id);
      const drehen = () =>
        setClips((prev) =>
          prev.map((c) => {
            if (c.id !== id) return c;
            if (was === 'like' || was === 'dislike') return reaktion(c, was);
            if (was === 'save') return { ...c, saved: !c.saved };
            return { ...c, reposted: !c.reposted };
          })
        );

      drehen();

      // Dasselbe noch einmal umschalten stellt den alten Stand wieder her.
      const tun =
        was === 'dislike'
          ? Aktion.dislike
          : was === 'like'
          ? Aktion.like
          : was === 'save'
            ? Aktion.speichern
            : Aktion.repost;
      schreiben(was === 'dislike' ? 'Die Negativreaktion' : was === 'like' ? 'Das Like' : was === 'save' ? 'Das Speichern' : 'Der Repost',
        (c, ich) => tun(c, ich, id), () => { if (vorher) setClips((prev) => prev.map((c) => c.id === id ? vorher : c)); });
    },
    [schreiben, clips]
  );

  /** Umschalten. Gibt zurueck, was danach gilt. */
  const umschalter = (liste: string[], setzen: (f: (p: string[]) => string[]) => void) => (id: string) => {
    const danach = !liste.includes(id);
    setzen((prev) => (danach ? [...prev, id] : prev.filter((x) => x !== id)));
    return danach;
  };

  /*
   * Sterne an Nachrichten und Lieblingskontakte wurden aus der Datenbank
   * gelesen (lib/daten.ts, ladeEigeneListen), aber nie hineingeschrieben.
   * Ein gesetzter Stern war nach dem naechsten Start wieder weg — und weil
   * er beim Laden aus der Datenbank kam, sah es aus, als haette die App ihn
   * "vergessen".
   */
  /*
   * Der Rueckweg wird ausgeschrieben, statt umschalter() ein zweites Mal
   * aufzurufen: das liest `liste` aus der Umgebung von vorhin und wuerde
   * denselben Zustand noch einmal setzen, statt ihn umzudrehen.
   */
  const mitRueckweg = (
    liste: string[],
    setzen: (f: (p: string[]) => string[]) => void,
    was: string,
    tun: (c: any, ich: string, id: string) => Promise<unknown>
  ) => (id: string) => {
    const drin = liste.includes(id);
    setzen((prev) => (drin ? prev.filter((x) => x !== id) : [...prev, id]));
    schreiben(was, (c, ich) => tun(c, ich, id), () =>
      setzen((prev) => (drin ? [...prev, id] : prev.filter((x) => x !== id)))
    );
    return !drin;
  };

  const markieren = useCallback(
    mitRueckweg(markierte, setMarkierte, 'Der Stern', Aktion.nachrichtMarkieren),
    [markierte, schreiben]
  );

  const favoritUmschalten = useCallback(
    mitRueckweg(favoriten, setFavoriten, 'Der Lieblingskontakt', Aktion.kontaktFavorit),
    [favoriten, schreiben]
  );
  /*
   * Stumm und Geleert gehoeren an chat_members — pro Mitglied, nicht pro
   * Chat. Beides lief in der App nur in der Anzeige: der stummgeschaltete
   * Chat klingelte nach dem Neustart wieder, der geleerte war wieder voll.
   * Die Website macht es in handleChatAction und handleClearChat.
   */
  /*
   * Paket 7: chatStumm war eine Umkehr-Liste („Server-Wert umdrehen“). Seit
   * die Klingel die Chatliste sofort neu lädt, kennt chat.muted den neuen
   * Wert schon nach ~1 s — die Liste drehte ihn dann ein zweites Mal um, die
   * Zeile sprang zurück auf „An“. Wünsche gelten nur für ihr Konto und bis
   * zur Bestätigung. Danach gewinnt wieder der Server, auch wenn ein anderes
   * Gerät später zum ursprünglichen Wert zurückschaltet.
   */
  type StummWunsch = { wert: boolean; basis: boolean; konto: string; nr: number; geschrieben?: boolean; geschriebenAm?: number };
  const [chatStummWunsch, setChatStummWunsch] = useState<Record<string, StummWunsch>>({});
  const chatStummOffen = useRef<Record<string, StummWunsch>>({});
  const chatStummNummer = useRef(0);
  const chatStummKonto = useRef({ id: daten.ichId });
  const chatStummAuftraege = useRef(new Map<string, Promise<void>>());

  useEffect(() => {
    if (chatStummKonto.current.id !== daten.ichId) chatStummKonto.current = { id: daten.ichId };
    const server = new Map([...daten.chats, ...daten.communityChats].map((c) => [c.id, Boolean(c.muted)]));
    const vorher = chatStummOffen.current;
    const neu: Record<string, StummWunsch> = {};
    for (const [id, w] of Object.entries(vorher)) {
      // Bestätigte Wünsche entfernen: Kehrt ein Zweitgerät später zum alten
      // Wert zurück, darf der alte Wunsch nicht wieder wirksam werden.
      const frisch = (daten.chatsGelesenSeit ?? 0) > (w.geschriebenAm ?? Infinity);
      if (w.konto === daten.ichId && !(w.geschrieben && (frisch || (server.has(id) && server.get(id) === w.wert)))) neu[id] = w;
    }
    if (Object.keys(neu).length !== Object.keys(vorher).length) {
      chatStummOffen.current = neu;
      setChatStummWunsch(neu);
    }
  }, [daten.ichId, daten.chats, daten.communityChats, daten.chatsGelesenSeit, chatStummWunsch]);

  const chatStummAnzeige = useCallback(
    (id: string, serverWert: boolean) => {
      const w = chatStummWunsch[id];
      if (w?.konto === daten.ichId) return w.wert;
      return chatStumm.includes(id) ? !serverWert : Boolean(serverWert);
    },
    [chatStummWunsch, chatStumm, daten.ichId]
  );
  const chatStummUmschaltenAlt = useCallback(
    mitRueckweg(chatStumm, setChatStumm, 'Das Stummschalten', (c, ich, id) =>
      Aktion.chatEinstellung(c, ich, id, 'stumm')
    ),
    [chatStumm, schreiben]
  );
  const chatStummUmschalten = useCallback(
    (id: string, serverWert?: boolean) => {
      if (serverWert === undefined) return chatStummUmschaltenAlt(id);
      if (!supabase || !daten.ichId) return Boolean(serverWert);
      const konto = daten.ichId;
      const sitzung = chatStummKonto.current;
      const basis = Boolean(serverWert);
      const alt = chatStummOffen.current[id];
      const aktuell = alt?.konto === konto ? alt.wert : basis;
      const w: StummWunsch = { wert: !aktuell, basis, konto, nr: ++chatStummNummer.current };
      chatStummOffen.current = { ...chatStummOffen.current, [id]: w };
      setChatStummWunsch(chatStummOffen.current);
      const schluessel = konto + ':' + id;
      // Pro Konto/Chat seriell schreiben; eine langsamere ältere Antwort
      // darf den letzten Tipp nicht am Server überschreiben.
      const vorher = chatStummAuftraege.current.get(schluessel) ?? Promise.resolve();
      const auftrag = vorher.catch(() => {}).then(async () => {
        if (chatStummKonto.current !== sitzung || sitzung.id !== konto) return;
        try {
          await Aktion.chatEinstellung(supabase, konto, id, 'stumm', w.wert);
          if (chatStummOffen.current[id]?.nr === w.nr) {
            // Eine Zwischenantwort älterer Tipps bestätigt keinen neueren Wunsch.
            const neu = { ...chatStummOffen.current, [id]: { ...w, geschrieben: true, geschriebenAm: Date.now() } };
            chatStummOffen.current = neu;
            setChatStummWunsch(neu);
          }

        } catch (e: any) {
          console.error('Das Stummschalten fehlgeschlagen:', e?.message ?? e);
          if (chatStummOffen.current[id]?.nr !== w.nr) return;
          const neu = { ...chatStummOffen.current };
          delete neu[id];
          chatStummOffen.current = neu;
          setChatStummWunsch(neu);
        }
        // Auch nach einem Schreibfehler den tatsächlich gespeicherten Stand holen.
        // Lesefehler dürfen einen bereits erfolgreichen Wunsch nicht zurückdrehen.
        if (chatStummKonto.current === sitzung) {
          try {
            const gelesen = await daten.chatsNeuLaden();
            if (gelesen && chatStummKonto.current === sitzung && chatStummOffen.current[id]?.nr === w.nr) {
              const neu = { ...chatStummOffen.current };
              delete neu[id];
              chatStummOffen.current = neu;
              setChatStummWunsch(neu);
            }
          }
          catch (e: any) { console.warn('Chatliste nach Stummschalten nicht geladen:', e?.message ?? e); }
        }

      });
      chatStummAuftraege.current.set(schluessel, auftrag);
      void auftrag.finally(() => {
        if (chatStummAuftraege.current.get(schluessel) === auftrag) chatStummAuftraege.current.delete(schluessel);
      });
      return w.wert;
    },
    [chatStummUmschaltenAlt, supabase, daten.ichId, daten.chatsNeuLaden]
  );

  const chatLeeren = useCallback(
    (chatId: string) => {
      setGeleerteChats((prev) => (prev.includes(chatId) ? prev : [...prev, chatId]));
      schreiben('Das Leeren', (c, ich) => Aktion.chatLeeren(c, ich, chatId), () =>
        setGeleerteChats((prev) => prev.filter((id) => id !== chatId))
      );
    },
    [schreiben]
  );

  const istStumm = useCallback((id: string) => stumm.includes(id), [stumm]);
  const istBlockiert = useCallback(
    (id: string, bereich?: BlockBereich) => {
      const liste = blockiertIn[id] ?? [];
      return bereich ? liste.includes(bereich) : liste.length > 0;
    },
    [blockiertIn]
  );
  const blockiertBereiche = useCallback((id: string) => blockiertIn[id] ?? [], [blockiertIn]);

  const stummSchalten = useCallback(
    (id: string) => {
      const danach = !stumm.includes(id);
      setStumm((prev) => (danach ? [...prev, id] : prev.filter((x) => x !== id)));
      schreiben('Das Stummschalten', (c, ich) => Aktion.stummschalten(c, ich, id), () =>
        setStumm((prev) => (danach ? prev.filter((x) => x !== id) : [...prev, id]))
      );
      return danach;
    },
    [stumm, schreiben]
  );

  /*
   * Kasten 6.4 (E16-6): kein Umschalter mehr, sondern genau die gewählten
   * Bereiche. Erst die Datenbank, dann die Anzeige — das Blatt bleibt offen,
   * bis feststeht, ob es geklappt hat, und zeigt den Fehler selbst.
   */
  const blockierenSetzen = useCallback(
    async (id: string, bereiche: BlockBereich[]) => {
      if (!supabase || !daten.ichId) return { ok: false as const, fehler: 'Dafür musst du angemeldet sein' };
      try {
        const danach = await Aktion.blockierenSetzen(supabase, daten.ichId, id, bereiche);
        setBlockiertIn((prev) => {
          const neu = { ...prev };
          if (danach.length) neu[id] = danach;
          else delete neu[id];
          return neu;
        });
        return { ok: true as const, bereiche: danach };
      } catch (e: any) {
        console.error('Das Blockieren fehlgeschlagen:', e?.message ?? e);
        return { ok: false as const, fehler: 'Das hat gerade nicht geklappt. Bitte versuch es noch einmal.' };
      }
    },
    [supabase, daten.ichId]
  );

  const geteilt = useCallback((id: string) => {
    setGeteiltZaehler((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }));
  }, []);

  const kanalGelesen = useCallback((id: string) => {
    setCommunities((prev) => prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)));
  }, []);

  /*
   * Kasten 28/15.5: Die Suche findet auch Communitys, die nicht unter den
   * ersten 100 geladenen stehen. Wer eine davon öffnet, braucht sie hier —
   * Community-Seite und Beitreten suchen in dieser Liste.
   */
  const communityMerken = useCallback((community: Community, unterthemenAktualisieren = false) => {
    setCommunities((prev) => {
      if (!prev.some((c) => c.id === community.id)) return [...prev, community];
      if (!unterthemenAktualisieren) return prev;
      return prev.map((c) => c.id === community.id ? { ...c, unterthemen: community.unterthemen } : c);
    });
  }, []);

  const wert = useMemo<ProfilWert>(
    () => ({
      pttMitteilungenErgaenzen,
      mitteilungen,
      ungelesen,
      alsGelesen,
      mitteilungWeg,
      alleGelesen,
      eigeneBeitraege,
      eigeneVideos,
      clips,
      highlights,
      playlists,
      sammlungen,
      sammlungOeffnen,
      sammlungLoeschen,
      sammlungenNeu: sammlungenLaden,
      spende,
      raster,
      beitragAnlegen,
      videoAnlegen,
      highlightAnlegen,
      playlistAnlegen,
      spendeSetzen,
      clipUmschalten,
      markierte,
      markieren,
      favoriten,
      favoritUmschalten,
      chatStumm,
      chatStummUmschalten,
      chatStummAnzeige,
      geleerteChats,
      chatLeeren,
      istStumm,
      istBlockiert,
      blockiertBereiche,
      blockiertIn,
      stummSchalten,
      blockierenSetzen,
      geteiltZaehler,
      geteilt,
      communities,
      communityErstellen,
      unterthemaErstellen,
      einladungAnnehmen,
      kanalBeitreten,
      kanalStummSetzen,
      kanalPttSetzen,
      kanalGelesen,
      communityMerken,
      gefolgt,
      folgtPerson,
      angefragt,
      folgeZustand,
      folgenUmschalten,
      folgeanfragen,
      folgeanfrageEntscheiden,
      folgeanfragenAlleAngenommen,
      eigenesProfil,
      profilSpeichern,
      profilSpeichernWarten,
    }),
    [
      pttMitteilungenErgaenzen, mitteilungen, ungelesen, alsGelesen, mitteilungWeg, alleGelesen,
      eigeneBeitraege, eigeneVideos, clips, highlights, playlists, spende, raster,
      sammlungen, sammlungOeffnen, sammlungLoeschen, sammlungenLaden,
      beitragAnlegen, videoAnlegen, highlightAnlegen, playlistAnlegen, spendeSetzen,
      clipUmschalten, markierte, markieren, favoriten, favoritUmschalten,
      chatStumm, chatStummUmschalten, chatStummAnzeige, geleerteChats, chatLeeren, istStumm, istBlockiert, blockiertBereiche, blockiertIn, stummSchalten, blockierenSetzen, geteiltZaehler, geteilt, communities, communityErstellen, unterthemaErstellen, einladungAnnehmen, kanalBeitreten, kanalStummSetzen, kanalPttSetzen, kanalGelesen, communityMerken,
      gefolgt, folgtPerson, angefragt, folgeZustand, folgenUmschalten, folgeanfragen, folgeanfrageEntscheiden,
      folgeanfragenAlleAngenommen, eigenesProfil, profilSpeichern, profilSpeichernWarten,
    ]
  );

  return <ProfilContext.Provider value={wert}>{children}</ProfilContext.Provider>;
};
