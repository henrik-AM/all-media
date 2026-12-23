/**
 * Der Weg vom Antippen in die Datenbank.
 *
 * `lib/aktionen.ts` kann schreiben, weiß aber nichts von Bildschirmen. Hier
 * kommt beides zusammen: der angemeldete Zugang, der eigene Nutzer und die
 * Frage, was passieren soll, wenn es schiefgeht.
 *
 * Die Bildschirme schalten sofort um — ein Herz, das erst nach einer halben
 * Sekunde rot wird, fühlt sich kaputt an. Deshalb bekommt jede Aktion einen
 * Rückweg mit: klappt das Schreiben nicht, wird die Anzeige zurückgestellt
 * und der Grund gemeldet. Vorher gab es beides nicht — weder das Schreiben
 * noch den Rückweg.
 */

import { useCallback, useContext, useMemo } from 'react';
import { SupabaseClient } from '@supabase/supabase-js';
import * as A from './aktionen';
import { ladeCommunities } from './daten';
import type { Community } from '../types';
import type { FreundZustand } from '../../gemeinsam/freundschaft';
import { useSupabase } from '../contexts/SupabaseContext';
import { useDaten } from '../contexts/DatenContext';
import { SpendenwegContext } from '../contexts/SpendenwegContext';
import { ladeHoch } from './supabaseStorage';
import { beitragSpeichern } from './beitragSpeichern';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { dateiWeitergeben } from './dateiWeitergeben';


// Kasten 15: Grenzen für Video-Storys — dieselbe Datei wie auf der Website.
const StoryRegeln = require('../../gemeinsam/story') as typeof import('../../gemeinsam/story');
// Nachtrag 4.3c: Meldung, wenn eine Live-Antwort ohne Bezug rausging.
const Kommentar = require('../../gemeinsam/kommentar') as typeof import('../../gemeinsam/kommentar');

/** Stellt die Anzeige wieder auf den Stand von vorher. */
type Rueckweg = () => void;

export interface Aktionen {
  like: (beitragId: string, zurueck: Rueckweg) => Promise<void>;
  dislike: (beitragId: string, zurueck: Rueckweg) => Promise<void>;
  speichern: (beitragId: string, zurueck: Rueckweg) => Promise<void>;
  repost: (beitragId: string, zurueck: Rueckweg) => Promise<void>;
  hinweis: (beitragId: string, an: boolean) => Promise<boolean | null>;
  folgen: (userId: string, zurueck: Rueckweg) => Promise<void>;
  kommentarLike: (kommentarId: string, zurueck: Rueckweg) => Promise<void>;
  storyGesehen: (storyId: string, zurueck: Rueckweg) => Promise<void>;
  /**
   * `bereich` entscheidet, in welcher Chatliste die Nachricht landet —
   * 'messenger' (Standard) oder 'community'.
   */
  teilen: (
    beitragId: string,
    empfaenger: string[],
    vorschau?: string,
    bereich?: string | Record<string, string>
  ) => Promise<boolean>;
  /**
   * Wie `teilen`, aber mit dem Ergebnis je Person — für das Teilen-Blatt,
   * das Fehler im Blatt zeigt statt im Toast dahinter. Null heißt: gar
   * nichts ging raus, der Grund steht in `grund`.
   */
  teilenAn: (
    beitragId: string,
    empfaenger: string[],
    vorschau: string,
    bereiche: Record<string, string>
  ) => Promise<{ gesendet: string[]; fehlgeschlagen: { id: string; grund: string }[]; grund?: string }>;
  /** Einen Beitrag in ganze Communitys teilen — ins erste Unterthema. */
  teilenInCommunitys: (
    beitragId: string,
    communityIds: string[],
    vorschau: string,
    kanaele?: Record<string, string>
  ) => Promise<{ gesendet: string[]; fehlgeschlagen: { id: string; grund: string }[]; grund?: string }>;
  /**
   * Kasten 28/9: Mitglieder einer Community und — für den Ersteller — die
   * offenen Beitrittsanfragen. Fehler kommen als `fehler` zurück, damit die
   * Seite sie selbst zeigt (nicht im Toast hinter ihr).
   */
  mitgliederLaden: (
    communityId: string
  ) => Promise<{ mitglieder: A.MitgliedZeile[]; anfragen: A.MitgliedZeile[]; fehler?: string }>;
  /** Kasten 28/15.2: Anfrage annehmen oder ablehnen. Null heißt geklappt, sonst der Grund. */
  beitrittsanfrageEntscheiden: (communityId: string, userId: string, annehmen: boolean) => Promise<string | null>;
  /**
   * Kasten 28/15.5: Communitys und Personen in der ganzen Datenbank suchen,
   * nicht nur unter den geladenen. Leer, wenn die Eingabe zu kurz ist.
   */
  communitySuche: (eingabe: string) => Promise<{ communities: Community[]; personen: A.MitgliedZeile[] }>;
  /** Kasten 28/15.4: meine Freundschaften unter Communitys, je Gegenüber ein Zustand. */
  freundschaftenLaden: () => Promise<Record<string, FreundZustand>>;
  /**
   * Kasten 28/15.4: anfragen, zurückziehen oder annehmen — je nach Zustand.
   * Zurück kommt der Zustand danach oder der Grund, warum es nicht ging.
   */
  freundschaftSchritt: (
    userId: string,
    vorher: FreundZustand
  ) => Promise<{ zustand: FreundZustand; fehler?: string }>;
  /** Kasten 28/15.4: eine eingegangene Anfrage ablehnen. Null heißt geklappt, sonst der Grund. */
  freundschaftAblehnen: (userId: string) => Promise<string | null>;
  /** Ein Profil über den genauen Nutzernamen — Fremde im Teilen-Blatt. */
  personPerNutzername: (
    eingabe: string
  ) => Promise<{ id: string; name: string; handle: string; initials: string; color: string } | null>;

  /*
   * Der zweite Teil: Chats, Kontakte und Storys.
   *
   * Diese hier geben zurueck, was die Datenbank vergeben hat — eine Kennung
   * oder null, wenn es nicht geklappt hat. Anders als beim Herz kann die
   * Anzeige nicht vorlaufen: eine Gruppe ohne Kennung aus der Datenbank ist
   * eine Gruppe, in die sich nichts schreiben laesst.
   */
  gruppeAnlegen: (name: string, mitglieder: string[]) => Promise<string | null>;
  kontaktHinzufuegen: (
    zielId: string,
    privat?: boolean,
    nachricht?: string
  ) => Promise<{ status: string; chatId: string } | null>;
  /**
   * Eine Person ueber ihre Telefonnummer suchen (Henrik 7.9.).
   *
   * Gibt null zurueck, wenn es zu der Nummer kein Konto gibt — das ist ein
   * normales Suchergebnis, kein Fehler, und wird deshalb nicht gemeldet. Die
   * Nummer selbst muss stimmen, sonst kommt die Regel aus telefon.js als
   * Meldung zurueck.
   */
  personPerNummer: (
    nummer: string
  ) => Promise<{ id: string; name: string; handle: string; privat: boolean; about?: string } | null>;
  /**
   * Einen Kontakt umbenennen und mit einer Notiz versehen (Schema 33).
   * Meldet zurueck, ob es wirklich geschrieben wurde.
   */
  kontaktBearbeiten: (
    zielId: string,
    werte: { spitzname?: string; notiz?: string }
  ) => Promise<boolean>;
  /**
   * Einen beendeten Anruf im Chat vermerken (Henrik 7.9., Schema 35).
   * Still: schlaegt es fehl, soll deswegen keine Meldung ueber dem
   * Anrufbildschirm stehen.
   */
  anrufNotieren: (
    zielId: string,
    art: 'audio' | 'video',
    sekunden: number,
    status?: 'beendet' | 'verpasst' | 'abgelehnt'
  ) => Promise<void>;
  /**
   * Kasten 5.2: einen Anruf beim Start im Chat vermerken (Schema 89) —
   * Person, Gruppe, Community-Chat oder Unterthema. Still wie anrufNotieren:
   * eine Meldung über dem Anrufbildschirm hilft niemandem.
   */
  anrufStarten: (
    ziel: { chatId?: string | null; kanalId?: string | null; zielId?: string | null },
    art: 'audio' | 'video'
  ) => Promise<string | null>;
  /** Über eine Chat-Anfrage entscheiden. Nur die angeschriebene Person darf das. */
  anfrageEntscheiden: (chatId: string, annehmen: boolean, zurueck: Rueckweg) => Promise<void>;
  chatEinstellung: (
    chatId: string,
    was: A.ChatEinstellung,
    wert: boolean,
    zurueck: Rueckweg
  ) => Promise<void>;
  chatVerlassen: (chatId: string, zurueck: Rueckweg) => Promise<void>;
  nachrichtSenden: (
    chatId: string,
    text: string,
    anhang?: A.Anhang
  ) => Promise<{ id: string; created_at: string } | null>;
  /** Ein Foto vom Gerät in einen Chat oder ein Unterthema senden (hochladen, ggf. verschlüsseln). */
  chatfotoSenden: (ziel: { chatId?: string; kanalId?: string }, uri: string) => Promise<{ id: string; created_at: string } | null>;
  /** Dasselbe Foto an mehrere Personen, mit dem Ergebnis je Person. */
  chatfotoAn: (
    userIds: string[], uri: string, bereiche: Record<string, 'messenger' | 'community'>
  ) => Promise<{ gesendet: string[]; fehlgeschlagen: { id: string; grund: string }[] }>;
  /**
   * Eine eigene Story anlegen. `mediaUrl` darf ein Pfad auf diesem Geraet
   * sein — er wird vorher hochgeladen.
   */
  storyAnlegen: (felder: {
    mediaUrl?: string | null;
    mediaTyp?: string;
    text?: string;
    /*
     * Die Antwort auf die Frage beim Posten: soll die Story auch unter
     * Videos stehen? Henrik am 07.09.2026. Steht an der Story selbst
     * (Schema 36) und nicht am Profil — dort ist es die Dauereinstellung.
     */
    inVideos?: boolean;
    /** Kasten 11.5: false heisst „Nur Videos". */
    inMessenger?: boolean;
    /** Kasten 11.6: Bearbeitung als Daten. */
    overlays?: any;
    /** Kasten 11.6: markierte Personen. */
    markiert?: string[];
  }) => Promise<string | null>;
  /** Kasten 11.6: wen man markieren darf — aus der Datenbank. */
  storyMarkierbar: (suche: string) => Promise<{ id: string; name: string; handle: string }[] | null>;
  storyLoeschen: (storyId: string, zurueck: Rueckweg) => Promise<void>;
  /** Livestream an (Titel) oder aus (null). Steht in profiles.live. */
  livestream: (titel: string | null) => Promise<void>;
  storyLike: (storyId: string, zurueck: Rueckweg) => Promise<void>;
  /** Gibt den Chat zurueck, in dem die Antwort gelandet ist. */
  storyAntwort: (storyId: string, text: string) => Promise<string | null>;
  /**
   * Der Chat mit dieser Person — der vorhandene, sonst ein neuer in der
   * Datenbank. Gibt dessen Kennung zurück, `null` wenn es nicht ging.
   *
   * Dafür gibt es das: `openChatWith` in App.tsx legte den Chat bis zum
   * 18.09.2026 nur im Arbeitsspeicher an, mit einer selbst gebauten Kennung
   * wie „c1758…". Zwei Dinge folgten daraus, und Henrik hat beide gemeldet:
   * der Chat war nach einem Neustart weg, und schreiben ließ sich darin
   * ohnehin nichts — `nachrichtSenden` bekam eine Kennung, die es in der
   * Datenbank nicht gibt, und die Nachricht fiel in den Fehlerzweig.
   */
  chatMit: (userId: string, bereich?: 'messenger' | 'community') => Promise<string | null>;
  /** Messenger-Anfrage aus einem Community-Chat (Schema 57). */
  messengerAnfragen: (chatId: string) => Promise<{ ok: boolean; zustand: string } | null>;
  messengerAnfrageBeantworten: (
    chatId: string,
    annehmen: boolean
  ) => Promise<{ ok: boolean; zustand: string; messengerChat?: string } | null>;
  kommentarAnlegen: (
    beitragId: string,
    text: string
  ) => Promise<{ id: string; created_at: string } | null>;
  kommentarLoeschen: (kommentarId: string, zurueck: Rueckweg) => Promise<void>;

  /*
   * Was das Handbuch verlangt — nachgetragen am 01.09.2026.
   *
   * Zur Begriffsklaerung: ein *Insight* ist eine Aufnahme, die an ausgewaehlte
   * Personen geht. Die *Insight Time* zaehlt die Tage in Folge, an denen sich
   * beide Seiten gegenseitig einen geschickt haben. Die "Insights" im
   * Einstellungsmenue sind etwas anderes — Statistik zum eigenen Profil.
   */
  insightSenden: (
    empfaenger: string[],
    felder: A.NeuerInsight
  ) => Promise<{ id: string; streaks: Record<string, number> } | null>;
  insightGesehen: (insightId: string) => Promise<void>;
  insightSpeichern: (insightId: string, behalten: boolean, zurueck: Rueckweg) => Promise<void>;
  insightWiederholen: (insightId: string, empfaenger: string[]) => Promise<boolean>;
  insightZiel: (zielId: string, zurueck: Rueckweg) => Promise<void>;

  nachrichtBearbeiten: (nachrichtId: string, text: string, zurueck: Rueckweg) => Promise<void>;
  nachrichtZuruecknehmen: (nachrichtId: string, zurueck: Rueckweg) => Promise<void>;
  nachrichtWeiterleiten: (nachrichtId: string, chatIds: string[]) => Promise<number | null>;
  nachrichtReaktion: (nachrichtId: string, emoji: string, zurueck: Rueckweg) => Promise<void>;

  /**
   * Einen Beitrag anlegen und seine Kennung zurueckbekommen.
   *
   * Der gewoehnliche Weg geht ueber ProfilContext, der den Beitrag zugleich
   * in den Feed stellt. Hier braucht es beides getrennt: eine Umfrage muss
   * sich an die Kennung haengen koennen, und ein geplanter Beitrag darf
   * gerade nicht im Feed erscheinen.
   */
  beitragMitId: (felder: A.NeuerBeitrag) => Promise<string | null>;

  umfrageAnlegen: (
    traeger: { art: 'post' | 'story' | 'channel'; id: string },
    felder: A.NeueUmfrage
  ) => Promise<string | null>;
  umfrageStimmen: (pollId: string, optionId: string, zurueck: Rueckweg) => Promise<void>;

  sichtbarkeit: (
    bereich: A.SichtbarkeitBereich,
    stufe: A.SichtbarkeitStufe,
    zurueck: Rueckweg
  ) => Promise<void>;
  sichtbarkeitAusnahme: (
    bereich: A.SichtbarkeitBereich,
    zielId: string,
    liste: 'erlaubt' | 'gesperrt',
    zurueck: Rueckweg
  ) => Promise<void>;
  storyInVideos: (an: boolean, zurueck: Rueckweg) => Promise<void>;

  altersangabe: (
    geburtsdatum: string,
    guardianNummer?: string
  ) => Promise<{ alter: number; brauchtFreigabe: boolean; guardian: string | null } | null>;
  freigabeEntscheiden: (kindId: string, zustimmen: boolean, zurueck: Rueckweg) => Promise<void>;

  /**
   * Die eigene Telefonnummer speichern. Gibt die gespeicherte Schreibweise
   * zurueck, oder den Grund, warum es nicht ging.
   */
  telefon: (nummer: string) => Promise<{ ok: boolean; wert: string }>;

  /** Gibt das beanstandete Wort zurueck, oder null. */
  wortfilter: (text: string) => Promise<{ wort: string; schwere: string } | null>;

  /** Ist der Community-Name noch frei? Bei Zweifeln true — siehe unten. */
  communityNameFrei: (name: string) => Promise<boolean>;
  /** Community stumm/laut. Gibt den Zustand danach zurueck, oder null. */
  communityStumm: (communityId: string) => Promise<boolean | null>;
  /** Kasten 8.4: Push-to-Talk-Benachrichtigung je Community (Schema 90). */
  pttBenachrichtigung: (communityId: string, an: boolean) => Promise<boolean | null>;
  /*
   * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockieren je Bereich.
   * Gesetzt wird über ProfilContext.blockierenSetzen (zieht die Anzeige
   * nach); hier der Weg für Stellen ohne ProfilContext und die Abfrage der
   * Beziehungen für das Blatt „<Name> blockieren".
   */
  blockierenSetzen: (zielId: string, bereiche: A.BlockBereich[]) => Promise<A.BlockBereich[] | null>;
  blockBeziehungen: (zielId: string) => Promise<Awaited<ReturnType<typeof A.blockBeziehungen>> | null>;

  /**
   * Eine Einstellung setzen. Gibt den Wert zurueck, oder null bei Fehler —
   * dann stellt der Bildschirm den Schalter wieder zurueck.
   */
  einstellung: (schluessel: string, wert: string) => Promise<string | null>;
  /** Einen fremden Profilaufruf vermerken. Meldet nichts. */
  profilAufruf: (profilId: string) => Promise<void>;
  /**
   * Ein Bild oder Video auf das Geraet holen — die Story eines anderen etwa.
   *
   * Die App meldete hier bis zum 03.09.2026 "Story gesichert" und tat
   * nichts: kein Herunterladen, keine Datei, nur die Meldung. Jetzt landet
   * die Datei im Zwischenspeicher und geht ueber das Systemblatt weiter,
   * genau wie die Datenauskunft.
   */
  medienSichern: (url: string, name: string) => Promise<boolean>;

  /*
   * Das Drei-Punkte-Menue am Beitrag (Henrik am 21.09.2026, Vorbild TikTok).
   * Alle drei geben zurueck, ob es wirklich in der Datenbank steht.
   */
  beitragInStory: (beitragId: string) => Promise<string | null>;
  keinInteresse: (beitragId: string) => Promise<boolean | null>;
  beitragMelden: (beitragId: string, grund: string) => Promise<boolean | null>;

  pttSenden: (
    communityId: string,
    audioUri: string,
    dauer: number,
    kanalId?: string | null
  ) => Promise<string | null>;

  /** Nachtrag 4.3c: `antwortAuf` = der Live-Kommentar, auf den geantwortet wird. */
  streamKommentar: (postId: string, text: string, antwortAuf?: string | null) => Promise<string | null>;
  /**
   * Spenden. Läuft immer durch das Spendenblatt (SpendenwegContext): fehlt
   * eine Zahlungsmethode oder der Spendencode, fragt das Blatt danach und
   * macht dann mit derselben Spende weiter. true erst, wenn die Datenbank
   * die Spende angenommen hat; false bei Abbruch.
   */
  spenden: (
    empfaengerId: string,
    betragCent: number,
    postId?: string | null,
    nachricht?: string,
    empfaengerName?: string
  ) => Promise<boolean>;

  standortAnfragen: (chatId: string, zielId: string) => Promise<string | null>;
  standortAntwort: (
    anfrageId: string,
    annehmen: boolean,
    stunden?: number
  ) => Promise<boolean | null>;

  /** Ist überhaupt jemand angemeldet? Ohne das schreibt hier nichts. */
  bereit: boolean;
}

export function useAktionen(melden?: (text: string) => void): Aktionen {
  const { supabase } = useSupabase();
  const { ichId } = useDaten();
  const spendenweg = useContext(SpendenwegContext);

  const schreiben = useCallback(
    async (was: string, tun: (c: SupabaseClient, ich: string) => Promise<unknown>, zurueck: Rueckweg) => {
      if (!supabase || !ichId) {
        zurueck();
        melden?.('Dafür musst du angemeldet sein');
        return;
      }
      try {
        await tun(supabase, ichId);
      } catch (e: any) {
        // Zurückstellen und sagen warum. Eine Anzeige, die etwas behauptet,
        // was nicht in der Datenbank steht, ist der schlimmere Fall.
        zurueck();
        console.error(`${was} fehlgeschlagen:`, e?.message ?? e);
        melden?.(`${was} hat nicht geklappt`);
      }
    },
    [supabase, ichId, melden]
  );

  /*
   * Fuer alles, was ein Ergebnis zurueckbringt — eine Kennung aus der
   * Datenbank. Hier kann die Anzeige nicht vorlaufen und hinterher
   * zurueckgestellt werden; es gibt schlicht nichts anzuzeigen, solange die
   * Kennung fehlt. Geht es schief, kommt null und eine Meldung.
   */
  const holen = useCallback(
    async <T,>(was: string, tun: (c: SupabaseClient, ich: string) => Promise<T>): Promise<T | null> => {
      if (!supabase || !ichId) {
        melden?.('Dafür musst du angemeldet sein');
        return null;
      }
      try {
        return await tun(supabase, ichId);
      } catch (e: any) {
        console.error(`${was} fehlgeschlagen:`, e?.message ?? e);
        melden?.(e?.message || `${was} hat nicht geklappt`);
        return null;
      }
    },
    [supabase, ichId, melden]
  );

  return useMemo<Aktionen>(
    () => ({
      bereit: Boolean(supabase && ichId),
      dislike: (id, zurueck) => schreiben('Die Negativreaktion', (c, i) => A.dislike(c, i, id), zurueck),
      like: (id, zurueck) => schreiben('Das Like', (c, i) => A.like(c, i, id), zurueck),
      speichern: (id, zurueck) => schreiben('Das Speichern', (c, i) => A.speichern(c, i, id), zurueck),
      repost: (id, zurueck) => schreiben('Der Repost', (c, i) => A.repost(c, i, id), zurueck),
      hinweis: (id, an) => holen('Die Profilglocke', (c, i) => A.beitragshinweis(c, i, id, an)),
      folgen: (id, zurueck) => schreiben('Das Folgen', (c, i) => A.folgen(c, i, id), zurueck),
      kommentarLike: (id, zurueck) =>
        schreiben('Das Like', (c, i) => A.kommentarLike(c, i, id), zurueck),
      /*
       * Ohne Meldung an den Nutzer. Der Vermerk „gesehen" passiert nebenbei,
       * waehrend man Storys durchblaettert — ein Hinweis darueber, dass er
       * nicht geklappt hat, waere mitten im Betrachter nur im Weg. Ins
       * Protokoll gehoert er trotzdem.
       */
      storyGesehen: async (id, zurueck) => {
        if (!supabase || !ichId) return;
        try {
          await A.storyGesehen(supabase, ichId, id);
        } catch (e: any) {
          console.error('Story als gesehen vermerken fehlgeschlagen:', e?.message ?? e);
          zurueck();
        }
      },
      gruppeAnlegen: (name, mitglieder) =>
        holen('Die Gruppe', (c, i) => A.gruppeAnlegen(c, i, name, mitglieder)),
      kontaktHinzufuegen: (zielId, privat, nachricht) =>
        holen('Der Kontakt', (c, i) => A.kontaktHinzufuegen(c, i, zielId, privat, nachricht)),
      personPerNummer: (nummer) =>
        holen('Die Suche', (c) => A.personPerNummer(c, nummer)),
      kontaktBearbeiten: async (zielId, werte) =>
        Boolean(
          await holen('Der Kontakt', (c, i) => A.kontaktBearbeiten(c, i, zielId, werte))
        ),
      /*
       * Wie storyGesehen ohne Meldung: der Vermerk passiert beim Auflegen,
       * und ein Fehlerhinweis ueber dem sich schliessenden Anrufbildschirm
       * hilft niemandem. Ins Protokoll gehoert er trotzdem.
       */
      anrufNotieren: async (zielId, art, sekunden, status = 'beendet') => {
        if (!supabase || !ichId) return;
        try {
          await A.anrufNotieren(supabase, ichId, zielId, art, sekunden, status);
        } catch (e: any) {
          console.error('Anruf konnte nicht im Chat vermerkt werden:', e?.message ?? e);
        }
      },
      anrufStarten: async (ziel, art) => {
        if (!supabase || !ichId) return null;
        try {
          return await A.anrufStarten(supabase, ichId, ziel, art);
        } catch (e: any) {
          console.error('Anruf konnte nicht im Chat vermerkt werden:', e?.message ?? e);
          return null;
        }
      },
      anfrageEntscheiden: (chatId, annehmen, zurueck) =>
        schreiben('Die Anfrage', (c) => A.anfrageEntscheiden(c, chatId, annehmen), zurueck),
      chatEinstellung: (chatId, was, wert, zurueck) =>
        schreiben('Die Einstellung', (c, i) => A.chatEinstellung(c, i, chatId, was, wert), zurueck),
      chatVerlassen: (chatId, zurueck) =>
        schreiben('Das Löschen', (c, i) => A.chatVerlassen(c, i, chatId), zurueck),
      nachrichtSenden: (chatId, text, anhang) =>
        holen('Die Nachricht', (c, i) => A.nachrichtSenden(c, i, chatId, text, anhang)),
      chatfotoSenden: (ziel, uri) =>
        holen('Das Foto', (c, i) => A.chatfotoSenden(c, i, ziel, uri)),
      chatfotoAn: async (userIds, uri, bereiche) => {
        const gesendet: string[] = [];
        const fehlgeschlagen: { id: string; grund: string }[] = [];
        for (const id of userIds) {
          try {
            if (!supabase || !ichId) throw new Error('Dafür musst du angemeldet sein');
            const chatId = await A.chatMit(supabase, ichId, id, bereiche[id]);
            await A.chatfotoSenden(supabase, ichId, { chatId }, uri);
            gesendet.push(id);
          } catch (e: any) {
            console.error('Foto senden fehlgeschlagen:', e?.message ?? e);
            fehlgeschlagen.push({ id, grund: e?.message || 'Das Foto ging nicht raus' });
          }
        }
        return { gesendet, fehlgeschlagen };
      },
      /*
        * Erst hochladen, dann anlegen. Was die Kamera liefert, ist ein Pfad
        * auf diesem Geraet („file:///var/…"): er gilt nur hier. Stuende er in
        * der Datenbank, saehe die Website an der Stelle ein kaputtes Bild.
        * Denselben Weg geht ProfilContext fuer Beitraege.
        */
      storyAnlegen: (felder) =>
        holen('Die Story', async (c, i) => {
          let adresse = felder.mediaUrl;
          if (adresse && !/^https?:/i.test(adresse)) {
            const video = felder.mediaTyp === 'video';
            const endung = video ? 'mp4' : 'jpg';
            /*
             * Kasten 15: ein Video über der Grenze des Eimers (50 MB,
             * gemeinsam/story.js) wird mit verständlichem Satz abgewiesen.
             */
            const upload = await ladeHoch(
              c,
              adresse,
              'stories',
              `${i}-${Date.now()}.${endung}`,
              video
                ? {
                    bytes: StoryRegeln.VIDEO_BYTES_HOECHSTENS,
                    zuGross: (bytes) => StoryRegeln.videoPruefen({ bytes }) ?? 'Das Video ist zu groß',
                  }
                : undefined
            );
            /*
             * Bis Kasten 15 stand hier `adresse = null`, wenn das Hochladen
             * scheiterte — und die Story wurde trotzdem angelegt, ohne Bild
             * und ohne Video. Jetzt bricht es mit dem Grund ab.
             */
            if (!upload.success || !upload.url) {
              throw new Error(upload.error || 'Die Aufnahme ließ sich nicht hochladen');
            }
            adresse = upload.url;
          }
          return A.storyAnlegen(c, i, { ...felder, mediaUrl: adresse });
        }),
      storyLoeschen: (id, zurueck) =>
        schreiben('Das Löschen', (c, i) => A.storyLoeschen(c, i, id), zurueck),
      storyMarkierbar: (suche) => holen('Die Personenliste', (c) => A.storyMarkierbar(c, suche)),
      /*
       * Ein Livestream ist in der Datenbank ein Feld am eigenen Profil. Ohne
       * es merkte niemand ausserhalb dieses Bildschirms, dass man sendet —
       * auf der Website blieb der Ring grau. Ein Rueckweg gibt es nicht: die
       * Anzeige haengt am Bildschirm selbst, nicht an diesem Feld.
       */
      livestream: (titel) => schreiben('Der Livestream', (c, i) => A.livestreamSetzen(c, i, titel), () => {}),
      storyLike: (id, zurueck) => schreiben('Das Like', (c, i) => A.storyLike(c, i, id), zurueck),
      storyAntwort: (storyId, text) =>
        holen('Die Antwort', (c, i) => A.storyAntwort(c, i, storyId, text)),
      chatMit: (userId, bereich = 'messenger') =>
        holen('Der Chat', (c, i) => A.chatMit(c, i, userId, bereich)),
      messengerAnfragen: (chatId) =>
        holen('Die Messenger-Anfrage', (c) => A.messengerAnfragen(c, chatId)),
      messengerAnfrageBeantworten: (chatId, annehmen) =>
        holen('Die Antwort', (c) => A.messengerAnfrageBeantworten(c, chatId, annehmen)),
      kommentarAnlegen: (beitragId, text) =>
        holen('Der Kommentar', (c, i) => A.kommentarAnlegen(c, i, beitragId, text)),
      kommentarLoeschen: (id, zurueck) =>
        schreiben('Das Löschen', (c, i) => A.kommentarLoeschen(c, i, id), zurueck),
      // ------------------------------------------------------- Insights --
      /*
       * Erst hochladen, dann senden — wie bei der Story. Was die Kamera
       * liefert, ist ein Pfad auf diesem Geraet; in der Datenbank waere er
       * fuer die Gegenseite ein kaputtes Bild.
       */
      insightSenden: (empfaenger, felder) =>
        holen('Der Insight', async (c, i) => {
          let adresse = felder.mediaUrl;
          if (adresse && !/^https?:/i.test(adresse)) {
            const endung = felder.mediaTyp === 'video' ? 'mp4' : 'jpg';
            const upload = await ladeHoch(c, adresse, 'insights', `${i}-${Date.now()}.${endung}`);
            if (!upload.success || !upload.url) throw new Error('Die Aufnahme ging nicht durch');
            adresse = upload.url;
          }
          return A.insightSenden(c, i, empfaenger, { ...felder, mediaUrl: adresse });
        }),
      insightGesehen: async (id) => {
        if (!supabase || !ichId) return;
        try {
          await A.insightGesehen(supabase, ichId, id);
        } catch {
          try {
            await A.insightGesehen(supabase, ichId, id);
          } catch (e: any) {
            console.error('Insight als gesehen vermerken fehlgeschlagen:', e?.message ?? e);
            melden?.('Das Öffnen des Insights konnte nicht gespeichert werden.');
          }
        }
      },
      insightSpeichern: (id, behalten, zurueck) =>
        schreiben('Das Speichern', (c, i) => A.insightSpeichern(c, i, id, behalten), zurueck),
      insightWiederholen: async (id, empfaenger) => {
        const ergebnis = await holen('Das Wiederholen', (c, i) =>
          A.insightWiederholen(c, i, id, empfaenger)
        );
        return Boolean(ergebnis);
      },
      insightZiel: (zielId, zurueck) =>
        schreiben('Die Empfängerliste', (c, i) => A.insightZiel(c, i, zielId), zurueck),

      // -------------------------------------------- Nachrichten-Werkzeuge --
      nachrichtBearbeiten: (id, text, zurueck) =>
        schreiben('Das Bearbeiten', (c, i) => A.nachrichtBearbeiten(c, i, id, text), zurueck),
      nachrichtZuruecknehmen: (id, zurueck) =>
        schreiben('Das Zurücknehmen', (c, i) => A.nachrichtZuruecknehmen(c, i, id), zurueck),
      nachrichtWeiterleiten: (id, chatIds) =>
        holen('Das Weiterleiten', (c, i) => A.nachrichtWeiterleiten(c, i, id, chatIds)),
      nachrichtReaktion: (id, emoji, zurueck) =>
        schreiben('Die Reaktion', (c, i) => A.nachrichtReaktion(c, i, id, emoji), zurueck),

      beitragMitId: (felder) =>
        holen('Der Beitrag', async (c, i) => {
          const { id } = await beitragSpeichern(c, i, felder);

          /*
           * @-Namen aus der Beschreibung markiert seit Kasten 25 die
           * Datenbank selbst (Auslöser markierung_text, Schema 86) — beim
           * Anlegen und beim Bearbeiten, mit allen Regeln.
           */
          return id;
        }),

      // -------------------------------------------------------- Umfragen --
      umfrageAnlegen: (traeger, felder) =>
        holen('Die Umfrage', (c, i) => A.umfrageAnlegen(c, i, traeger, felder)),
      umfrageStimmen: (pollId, optionId, zurueck) =>
        schreiben('Die Stimme', (c, i) => A.umfrageStimmen(c, i, pollId, optionId), zurueck),

      // ---------------------------------------------------- Sichtbarkeit --
      sichtbarkeit: (bereich, stufe, zurueck) =>
        schreiben('Die Einstellung', (c, i) => A.sichtbarkeitSetzen(c, i, bereich, stufe), zurueck),
      sichtbarkeitAusnahme: (bereich, zielId, liste, zurueck) =>
        schreiben(
          'Die Ausnahme',
          (c, i) => A.sichtbarkeitAusnahme(c, i, bereich, zielId, liste),
          zurueck
        ),
      storyInVideos: (an, zurueck) =>
        schreiben('Die Einstellung', (c, i) => A.storyInVideosSetzen(c, i, an), zurueck),

      // ---------------------------------------------------- Altersschutz --
      altersangabe: (geburtsdatum, guardianNummer) =>
        holen('Die Altersangabe', (c, i) => A.altersangabe(c, i, geburtsdatum, guardianNummer)),
      freigabeEntscheiden: (kindId, zustimmen, zurueck) =>
        schreiben(
          'Die Entscheidung',
          (c, i) => A.freigabeEntscheiden(c, i, kindId, zustimmen),
          zurueck
        ),

      /*
       * Nicht ueber `holen`: das meldet bei jedem Fehler denselben Satz
       * („… hat nicht geklappt"). Hier zaehlt aber der Grund — „Die Nummer
       * ist zu kurz" und „gehoert schon zu einem anderen Konto" verlangen
       * Verschiedenes vom Nutzer.
       */
      telefon: async (nummer) => {
        if (!supabase || !ichId) return { ok: false, wert: 'Dafür musst du angemeldet sein' };
        try {
          return { ok: true, wert: await A.telefonAendern(supabase, ichId, nummer) };
        } catch (e: any) {
          console.error('Die Telefonnummer fehlgeschlagen:', e?.message ?? e);
          return { ok: false, wert: e?.message || 'Die Nummer ließ sich nicht speichern' };
        }
      },

      /*
       * Der Wortfilter meldet nichts von sich aus — er gibt nur zurueck, was
       * er gefunden hat. Was daraus folgt, entscheidet der Bildschirm: im
       * Chat ein Hinweis, beim Beitrag eine Ablehnung.
       */
      wortfilter: async (text) => {
        if (!supabase) return null;
        try {
          return await A.wortfilter(supabase, ichId, text);
        } catch (e: any) {
          console.error('Wortfilter fehlgeschlagen:', e?.message ?? e);
          return null;
        }
      },

      /*
       * Bei einem Fehler gilt der Name als frei. Andersherum waere es
       * schlimmer: eine Stoerung der Verbindung wuerde dann jedes Anlegen
       * verhindern, mit der Begruendung, es gebe die Community schon.
       */
      communityStumm: (communityId) =>
        holen('Das Stummschalten', (c, i) => A.communityStumm(c, i, communityId)),
      pttBenachrichtigung: (communityId, an) =>
        holen('Die Einstellung', (c, i) => A.pttBenachrichtigungSetzen(c, i, communityId, an)),
      blockierenSetzen: (zielId, bereiche) =>
        holen('Das Blockieren', (c, i) => A.blockierenSetzen(c, i, zielId, bereiche)),
      blockBeziehungen: (zielId) => holen('Das Laden', (c, i) => A.blockBeziehungen(c, i, zielId)),

      beitragInStory: (id) => holen('Zur Story hinzufügen', (c, i) => A.beitragInStory(c, i, id)),
      keinInteresse: (id) => holen('Kein Interesse', (c, i) => A.keinInteresse(c, i, id)),
      beitragMelden: (id, grund) => holen('Das Melden', (c, i) => A.melden(c, i, id, grund, 'post')),

      medienSichern: async (url, name) => {
        if (!url) {
          melden?.('Dazu gibt es noch kein Bild');
          return false;
        }
        /*
         * Browser (Paket B Teil 2): Blob statt Cache-Datei, dann Teilen oder
         * Download. Laesst sich die Medienadresse nicht holen (CSP connect-src,
         * Netz), oeffnet sie wie auf der alten Website einfach im neuen Tab.
         */
        if (Platform.OS === 'web') {
          try {
            const antwort = await fetch(url);
            if (!antwort.ok) throw new Error('Der Server antwortet mit ' + antwort.status);
            const blob = await antwort.blob();
            await dateiWeitergeben(blob, name, blob.type || 'application/octet-stream');
          } catch {
            window.open(url, '_blank', 'noopener');
          }
          return true;
        }
        try {
          const antwort = await fetch(url);
          if (!antwort.ok) throw new Error('Der Server antwortet mit ' + antwort.status);
          const bytes = new Uint8Array(await antwort.arrayBuffer());

          const datei = new File(Paths.cache, name);
          if (datei.exists) datei.delete();
          datei.create();
          datei.write(bytes);

          if (!(await Sharing.isAvailableAsync())) {
            melden?.('Auf diesem Gerät lässt sich die Datei nicht weitergeben');
            return false;
          }
          await Sharing.shareAsync(datei.uri, { dialogTitle: 'Sichern' });
          return true;
        } catch (e: any) {
          console.error('Sichern fehlgeschlagen:', e?.message ?? e);
          melden?.(e?.message || 'Das Sichern hat nicht geklappt');
          return false;
        }
      },

      einstellung: (schluessel, wert) =>
        holen('Die Einstellung', (c, i) => A.einstellungSetzen(c, i, schluessel, wert)),

      /*
       * Ohne Meldung. Ein Profilaufruf wird nebenbei vermerkt, waehrend man
       * ein Profil oeffnet — ein Hinweis darueber, dass die Zaehlung nicht
       * geklappt hat, waere dort nur im Weg. Gleiches Vorgehen wie bei
       * storyGesehen.
       */
      profilAufruf: async (profilId) => {
        if (!supabase || !ichId) return;
        try {
          await A.profilAufrufVermerken(supabase, ichId, profilId);
        } catch (e: any) {
          console.error('Profilaufruf nicht vermerkt:', e?.message ?? e);
        }
      },

      communityNameFrei: async (name) => {
        if (!supabase) return true;
        try {
          return await A.communityNameFrei(supabase, name);
        } catch (e: any) {
          console.error('Namensprüfung fehlgeschlagen:', e?.message ?? e);
          return true;
        }
      },

      // ----------------------------------------------------- Push-to-Talk --
      pttSenden: (communityId, audioUri, dauer, kanalId) =>
        holen('Die Sprachnachricht', async (c, i) => {
          let adresse = audioUri;
          if (adresse && !/^https?:/i.test(adresse)) {
            const upload = await ladeHoch(c, adresse, 'ptt', `${i}-${Date.now()}.m4a`);
            if (!upload.success || !upload.url) throw new Error('Die Aufnahme ging nicht durch');
            adresse = upload.url;
          }
          const zeile = await A.pttSenden(c, i, communityId, adresse, dauer, kanalId);
          return zeile.id;
        }),

      // ------------------------------------------------------- Livestream --
      streamKommentar: async (postId, text, antwortAuf = null) => {
        const zeile = await holen('Der Kommentar', (c, i) =>
          A.streamKommentar(c, i, postId, text, antwortAuf)
        );
        // Ohne Schema 92 ging er ohne Bezug raus — das sagen, nicht verschweigen.
        if (zeile && (zeile as { ohneBezug?: boolean }).ohneBezug) melden?.(Kommentar.LIVE_OHNE_BEZUG);
        return zeile?.id ?? null;
      },
      spenden: async (empfaengerId, betragCent, postId, nachricht, empfaengerName) => {
        if (!supabase || !ichId) {
          melden?.('Dafür musst du angemeldet sein');
          return false;
        }
        const client = supabase;
        const ich = ichId;
        /*
         * Kasten 13: jeder Aufruf geht durch das Blatt. Code und Methode
         * bringt es in `freigabe` mit; Fehler zeigt es selbst an, deshalb
         * hier kein melden().
         */
        if (spendenweg.bereit) {
          return spendenweg.spenden({
            empfaengerId,
            empfaengerName,
            betragCent,
            ausfuehren: (freigabe) =>
              A.spenden(client, ich, empfaengerId, betragCent, postId, nachricht, freigabe),
          });
        }
        const zeile = await holen('Die Spende', (c, i) =>
          A.spenden(c, i, empfaengerId, betragCent, postId, nachricht, null)
        );
        return Boolean(zeile);
      },

      // ---------------------------------------------------- Standortanfrage --
      standortAnfragen: async (chatId, zielId) => {
        const zeile = await holen('Die Anfrage', (c, i) =>
          A.standortAnfragen(c, i, chatId, zielId)
        );
        return zeile?.id ?? null;
      },
      standortAntwort: (anfrageId, annehmen, stunden) =>
        holen('Die Antwort', (c, i) => A.standortAntwort(c, i, anfrageId, annehmen, stunden)),

      teilen: async (beitragId, empfaenger, vorschau, bereich) => {
        if (!supabase || !ichId) {
          melden?.('Dafür musst du angemeldet sein');
          return false;
        }
        try {
          const { gesendet, fehlgeschlagen } = await A.teilen(supabase, ichId, beitragId, empfaenger, vorschau, bereich);
          if (fehlgeschlagen.length) melden?.(fehlgeschlagen[0].grund);
          return gesendet.length > 0;
        } catch (e: any) {
          console.error('Teilen fehlgeschlagen:', e?.message ?? e);
          melden?.('Das Senden hat nicht geklappt');
          return false;
        }
      },
      teilenAn: async (beitragId, empfaenger, vorschau, bereiche) => {
        if (!supabase || !ichId) return { gesendet: [], fehlgeschlagen: [], grund: 'Dafür musst du angemeldet sein' };
        try {
          return await A.teilen(supabase, ichId, beitragId, empfaenger, vorschau, bereiche);
        } catch (e: any) {
          console.error('Teilen fehlgeschlagen:', e?.message ?? e);
          return { gesendet: [], fehlgeschlagen: [], grund: 'Das Senden hat nicht geklappt' };
        }
      },
      teilenInCommunitys: async (beitragId, communityIds, vorschau, kanaele) => {
        if (!supabase || !ichId) return { gesendet: [], fehlgeschlagen: [], grund: 'Dafür musst du angemeldet sein' };
        try {
          return await A.teilenInCommunitys(supabase, ichId, beitragId, communityIds, vorschau, kanaele);
        } catch (e: any) {
          console.error('Teilen in Community fehlgeschlagen:', e?.message ?? e);
          return { gesendet: [], fehlgeschlagen: [], grund: 'Das Senden hat nicht geklappt' };
        }
      },
      mitgliederLaden: async (communityId) => {
        if (!supabase || !ichId) return { mitglieder: [], anfragen: [], fehler: 'Dafür musst du angemeldet sein' };
        try {
          return await A.mitgliederLaden(supabase, ichId, communityId);
        } catch (e: any) {
          console.error('Mitglieder laden fehlgeschlagen:', e?.message ?? e);
          return { mitglieder: [], anfragen: [], fehler: 'Die Mitglieder ließen sich nicht laden' };
        }
      },
      beitrittsanfrageEntscheiden: async (communityId, userId, annehmen) => {
        if (!supabase || !ichId) return 'Dafür musst du angemeldet sein';
        try {
          await A.beitrittsanfrageEntscheiden(supabase, communityId, userId, annehmen);
          return null;
        } catch (e: any) {
          console.error('Beitrittsanfrage entscheiden fehlgeschlagen:', e?.message ?? e);
          return e?.message || 'Das hat nicht geklappt';
        }
      },
      communitySuche: async (eingabe) => {
        if (!supabase || !ichId) return { communities: [], personen: [] };
        try {
          const [communities, personen] = await Promise.all([
            ladeCommunities(supabase, ichId, eingabe),
            A.personenSuchen(supabase, ichId, eingabe),
          ]);
          return { communities, personen };
        } catch (e: any) {
          // Ohne Treffer aus der Datenbank bleibt die geladene Liste stehen.
          console.error('Community-Suche fehlgeschlagen:', e?.message ?? e);
          return { communities: [], personen: [] };
        }
      },
      freundschaftenLaden: async () => {
        if (!supabase || !ichId) return {};
        try {
          return await A.freundschaftenLaden(supabase, ichId);
        } catch (e: any) {
          console.error('Freundschaften laden fehlgeschlagen:', e?.message ?? e);
          return {};
        }
      },
      freundschaftSchritt: async (userId, vorher) => {
        if (!supabase || !ichId) return { zustand: vorher, fehler: 'Dafür musst du angemeldet sein' };
        try {
          return { zustand: await A.freundschaftSchritt(supabase, ichId, userId, vorher) };
        } catch (e: any) {
          console.error('Befreunden fehlgeschlagen:', e?.message ?? e);
          return { zustand: vorher, fehler: e?.message || 'Das hat nicht geklappt' };
        }
      },
      freundschaftAblehnen: async (userId) => {
        if (!supabase || !ichId) return 'Dafür musst du angemeldet sein';
        try {
          await A.freundschaftAblehnen(supabase, ichId, userId);
          return null;
        } catch (e: any) {
          console.error('Freundschaft ablehnen fehlgeschlagen:', e?.message ?? e);
          return e?.message || 'Das hat nicht geklappt';
        }
      },
      personPerNutzername: async (eingabe) => {
        if (!supabase || !ichId) return null;
        try {
          return await A.personPerNutzername(supabase, ichId, eingabe);
        } catch (e: any) {
          // Kein Treffer ist ein normales Suchergebnis; ein Fehler wird nur
          // protokolliert, das Blatt zeigt dann eben niemanden.
          console.error('Nutzername suchen fehlgeschlagen:', e?.message ?? e);
          return null;
        }
      },
    }),
    [schreiben, holen, supabase, ichId, melden, spendenweg]
  );
}
