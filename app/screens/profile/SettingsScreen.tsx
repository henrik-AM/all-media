import * as Medienwahl from '../../../gemeinsam/medienwahl';
import { AutoDownloadSheet } from '../../components/AutoDownloadSheet';
import { MedienqualitaetSheet } from '../../components/MedienqualitaetSheet';
import { SpeicherSheet } from '../../components/SpeicherSheet';
import * as TeilenLinks from '../../../gemeinsam/teilen-links';
import { WEBSITE } from '../../../gemeinsam/erstellen';
import { einladungImBrowser } from '../../lib/einladung';
import {EngeFreundeSheet} from '../../components/InstantsBereich';
import * as Analyse from '../../../gemeinsam/analyse';
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, Share, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Alert } from '../../lib/rueckfrage'; // im Browser echte Rückfrage (Paket B Teil 2)
import { Text } from '../../components/AppText';
import { Schalter } from '../../components/Schalter';
import { OberthemaKontext } from '../../components/Oberthema';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { Avatar } from '../../components/Avatar';
import { AuthContext } from '../../contexts/AuthContext';
import { useProfil } from '../../contexts/ProfilContext';
import { EinstellungSheet, ListenZeile } from '../../components/EinstellungSheet';
import { FormularSheet } from '../../components/FormularSheet';
import { SicherheitscodeSheet, type GeheimnisArt } from '../../components/SicherheitscodeSheet';
import { ZweiFaktorSheet } from '../../components/ZweiFaktorSheet';
import { GeraeteSheet } from '../../components/GeraeteSheet';
import { entsperrenFragen, sperreMoeglich } from '../../components/Bildschirmsperre';
import { sperreLokalSetzen, useSperreLokal } from '../../lib/sperre';
import { MeldenSheet } from '../../components/MeldenSheet';
import { ModerationEintrag } from '../../components/ModerationEintrag';
import { KontostatusSheet, KontostatusAnsicht } from '../../components/KontostatusSheet';
import { KontoLoeschenSheet } from '../../components/KontoLoeschenSheet';
import { DatenexportSheet } from '../../components/DatenexportSheet';
import type { EinstellungenMerkzettel } from '../../lib/rueckweg';
import { useScrollstelle } from '../../lib/scrollstelle';
import { useDaten } from '../../contexts/DatenContext';
import { useFarbthema, colors, radius, sizes, spacing, themenStyles, typography, verlaufAus } from '../../constants/design';
import { SichtbarkeitSheet } from '../../components/SichtbarkeitSheet';
import { FeedLenkenSheet } from '../../components/FeedLenkenSheet';
import { InhaltsInsightsSheet } from '../../components/InhaltsInsightsSheet';
import { SchriftgroesseSheet } from '../../components/SchriftgroesseSheet';
import { FarbfilterSheet } from '../../components/FarbfilterSheet';
import { RechtstextSheet } from '../../components/RechtstextSheet';
import { HilfebereichSheet } from '../../components/HilfebereichSheet';
import { useFarbfilter } from '../../components/Farbfilter';
import { useAktionen } from '../../lib/useAktionen';
import { useSpendenweg } from '../../contexts/SpendenwegContext';
import { useSupabase } from '../../contexts/SupabaseContext';
import { ICH, ladeBanne, ladeFolgeListe } from '../../lib/daten';
import { useEinstellungen } from '../../contexts/EinstellungenContext';
import {
  EigenerKommentar,
  GelikterBeitrag,
  gelikteVon,
  kommentarLoeschen,
  kommentarZeile,
  kommentierteVon,
  SichtbarkeitBereich,
  VerlaufEintrag,
  verlaufVon,
  verlaufZeile,
} from '../../lib/aktionen';
import { BildschirmzeitSheet, BzAnsicht } from '../../components/BildschirmzeitSheet';
import { useBildschirmzeit } from '../../contexts/BildschirmzeitContext';
import { Bildschirmzeit } from '../../lib/bildschirmzeit';
import { KONTAKTE_SCHLUESSEL, kontakteEntfernen, kontakteErlauben } from '../../lib/kontakte';
// Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): Blockierte je Bereich, mit „Person blockieren“.
import { StummlisteSheet, type StummlisteArt } from '../../components/StummlisteSheet';
import { BlockierteListeSheet } from '../../components/BlockierteListeSheet';
import type { BlockBereich } from '../../../gemeinsam/blockieren';
import type { Chat } from '../../types';
import { NachrichtenfristSheet } from '../../components/NachrichtenfristSheet';
import { anzeigen as fristAnzeigen } from '../../../gemeinsam/nachrichtenfrist';
import { ChatSicherungSheet } from '../../components/ChatSicherungSheet';
import { ChatHintergrundSheet } from '../../components/ChatHintergrundSheet';
import { FolgeanfragenSheet } from '../../components/FolgeanfragenSheet';

// Dieselbe Regel wie auf der Website — siehe gemeinsam/telefon.js.
const Profilglocke = require('../../../gemeinsam/profilglocke') as typeof import('../../../gemeinsam/profilglocke');
const Verlauf = require('../../../gemeinsam/verlauf') as typeof import('../../../gemeinsam/verlauf');
const Telefon = require('../../../gemeinsam/telefon') as typeof import('../../../gemeinsam/telefon');
import type { MitteilungsBereich as Einstellungsbereich } from '../../../gemeinsam/mitteilungseinstellungen';

const MitteilungsOptionen = require('../../../gemeinsam/mitteilungseinstellungen') as typeof import('../../../gemeinsam/mitteilungseinstellungen');
const { BANNER } = require('../../../gemeinsam/profilfelder') as typeof import('../../../gemeinsam/profilfelder');
const Sichtbarkeit = require('../../../gemeinsam/sichtbarkeit') as typeof import('../../../gemeinsam/sichtbarkeit');
const Farbfilter = require('../../../gemeinsam/farbfilter') as typeof import('../../../gemeinsam/farbfilter');
const SicherheitTexte = require('../../../gemeinsam/sicherheit') as typeof import('../../../gemeinsam/sicherheit');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): privates Profil, Folgeanfragen.
const FolgeRegel = require('../../../gemeinsam/folgen') as typeof import('../../../gemeinsam/folgen');
const TELEFON_REGEL = Telefon.REGEL_TEXT;
const telefonPruefen = Telefon.pruefe;

type IconName = React.ComponentProps<typeof Ionicons>['name'];

interface EingabeFeld {
  key: string;
  label: string;
  typ?: 'text' | 'mehrzeilig' | 'zahl' | 'auswahl' | 'geheim';
  /** Bei typ 'auswahl' — FormularSheet zeigt die Werte als Reihe zum Antippen. */
  auswahl?: string[];
  platzhalter?: string;
  pflicht?: boolean;
}

/*
 * Jeder Punkt hat eine Art, damit keiner davon nur ein Hinweis bleibt:
 *
 *   toggle       Schalter
 *   wahl         eine aus mehreren Möglichkeiten, die gewählte steht rechts
 *   eingabe      Formular mit Feldern
 *   liste        was gerade eingetragen ist (Geräte, blockierte Profile, ...)
 *   info         Erklärtext
 *   aktion       tut etwas Einmaliges (oder öffnet ein eigenes Blatt)
 */
interface Item {
  label: string;
  icon: IconName;
  toggle?: string;
  wahl?: string[];
  /*
   * Der Schluessel, unter dem die Wahl in `user_settings` liegt.
   *
   * Bewusst nicht die Beschriftung: die ist Text fuer Menschen und wird
   * umformuliert — dann waere die Einstellung verloren. Zwei Punkte duerfen
   * denselben Schluessel tragen; "Wer darf mich zu Gruppen hinzufuegen"
   * steht unter Datenschutz und unter Messenger und meint beide Male
   * dasselbe. Ein Schluessel, ein Wert, und beide zeigen dasselbe.
   */
  stummliste?: StummlisteArt;
  wahlKey?: string;
  standard?: string;
  eingabe?: EingabeFeld[];
  pruefen?: (werte: Record<string, string>) => string | null;
  fertig?: string;
  liste?: string;
  /** Kasten 6.4 (E16-6): bei liste 'blockiert' nur dieser Bereich (ohne: alle). */
  listeBereich?: BlockBereich;
  /*
   * Sichtbarkeit in den vier Stufen des Handbuchs, mit Ausnahmeliste.
   * Der Wert ist der Bereich in der Datenbank — standort, story, repost,
   * onlinestatus, ptt, likes, download, dm.
   */
  sichtbar?: SichtbarkeitBereich;
  info?: string;
  bestaetigen?: string;
  aktion?: 'profilseite' | 'chatHintergrund' | 'nachrichtenfrist' | 'sicherung' | 'einladen' | 'alter' | 'datenauskunft' | 'passwort' | 'telefon' | 'spendencode' | 'zahlungsmethoden' | 'lenkung' | 'farbfilter' | 'schriftgroesse' | 'entsperrcode' | 'hilfe' | 'problem' | 'meinemeldungen' | 'kontostatus' | 'kontoLoeschen' | 'engefreunde' | 'zweifaktor' | 'geraete' | 'folgeanfragen' | 'autodownload' | 'speicher' | 'medienqualitaet';
  /**
   * Einstellungen 16.11., Q29/Q30 (Kasten 4.7): kleines „i“ im Kreis neben
   * der Beschriftung, das kurz erklärt, was der Punkt tut.
   */
  erklaerung?: string;
  /** Kasten RS 1: öffnet einen Rechtstext (gemeinsam/rechtstexte.js). */
  rechtstext?: string;
  /** Kasten 22: öffnet das Bildschirmzeit-Blatt auf dieser Unterseite. */
  bz?: BzAnsicht;
  /** Nur zeigen, wenn ein Kinderkonto mit mir verknüpft ist. */
  nurEltern?: boolean;
  gefahr?: boolean;
}

interface Section {
  id: string;
  title: string;
  items: Item[];
}

/*
 * Prototyp-Frame "Einstellungen": vier Abschnitte mit einer Sprungleiste
 * darüber. Die Einträge sind eins zu eins übernommen.
 */
// Mehrfach gebrauchte Auswahlen - einmal benannt statt viermal getippt.
const WER = ['Alle', 'Meine Kontakte', 'Niemand'];
const STATUS = ['Aktiv', 'Beschäftigt', 'Unsichtbar'];
// Kasten E16-1.3: „Über All Media“ steht jetzt unter Hilfe und sagt, was läuft.
const VERSION = (require('../../app.json') as { expo: { version: string } }).expo.version;
const UEBER_TEXT = `All Media, Version ${VERSION}.\n\nEin Konto für Messenger, Videos und Communitys. Nutzungsbedingungen, Datenschutzerklärung und Impressum findest du oben im Abschnitt Hilfe; Fragen und Fehler schickst du über „Problem melden“.`;

/*
 * Kasten 13 (Feedback 21.09.2026): bis hierher ein Formular, das
 * „gespeichert" meldete und nichts speicherte. Jetzt öffnet der Eintrag das
 * Spendenblatt (SpendenwegContext): Code festlegen/ändern und — wie das
 * Handbuch sagt, „Verknüpfung mit Bankkarte oder PayPal" — die
 * Zahlungsmethoden gleich darunter.
 */
const SPENDENCODE: Item = {
  label: 'Spenden-PIN',
  icon: 'bookmark-outline',
  aktion: 'spendencode',
};

const ZAHLUNGSMETHODEN: Item = {
  label: 'Zahlungsmethoden',
  icon: 'card-outline',
  aktion: 'zahlungsmethoden',
};

function mitteilungsOptionen(bereich: Einstellungsbereich): Item[] {
  return [
    { label: 'Nachrichten-Töne', icon: 'notifications-outline' as const, art: 'toene' as const },
    { label: 'Vibration', icon: 'phone-portrait-outline' as const, art: 'vibration' as const },
    { label: 'Vorschau anzeigen', icon: 'eye-outline' as const, art: 'vorschau' as const, erklaerung: MitteilungsOptionen.VORSCHAU_INFO },
  ].map(({ art, ...punkt }) => ({
    ...punkt,
    wahlKey: MitteilungsOptionen.schluessel(art, bereich),
    wahl: MitteilungsOptionen.WAHL,
    standard: MitteilungsOptionen.STANDARD,
  }));
}

const SECTIONS: Section[] = [
  {
    id: 'allgemein',
    title: 'Allgemein',
    items: [
      {
        label: 'Alter und Erziehungsberechtigte/r',
        icon: 'shield-outline',
        eingabe: [
          /*
           * Geburtsdatum statt Name und E-Mail.
           *
           * Das Handbuch verlangt: unter 16 nur mit Zustimmung eines
           * Erziehungsberechtigten, "der einen All Media Account besitzen"
           * muss. Vorher stand hier ein Formular fuer Name und E-Mail, an
           * dem gar nichts hing — kein Geburtsdatum, keine Pruefung, keine
           * Verknuepfung. Eine Telefonnummer laesst sich in der Datenbank
           * nachschlagen, eine E-Mail-Adresse kann jeder erfinden — und
           * Eltern sucht man nie ueber den @-Namen (Henrik 26.09.2026).
           */
          {
            key: 'geburtsdatum',
            label: 'Geburtsdatum',
            platzhalter: 'JJJJ-MM-TT, z. B. 2012-04-19',
            pflicht: true,
          },
          {
            key: 'guardian',
            label: 'Telefonnummer des/der Erziehungsberechtigten (nur unter 16)',
            platzhalter: '0151 2345678',
          },
        ],
        aktion: 'alter',
        fertig: 'Gespeichert',
      },
      SPENDENCODE,
      ZAHLUNGSMETHODEN,
      {
        label: 'Sicherheits-/Entsperrcode',
        icon: 'lock-closed-outline',
        /*
         * Einstellungen 16.11., Q12/Q14 (Kasten 4.1–4.3): eigenes Blatt nach
         * demselben Schema wie Spenden-PIN und Passwort — Stand, Kopplung mit
         * der Spenden-PIN, „Code ändern“ in zwei Schritten (bisheriger, dann
         * neuer + Wiederholung). Das Dauerfeld „Bisheriger eigener Code
         * (falls schon einer gesetzt ist)“ ist weg (components/SicherheitscodeSheet.tsx).
         */
        aktion: 'entsperrcode',
      },
      // Kasten 4.6: echte Anmeldungen statt zweier fester Zeilen (components/GeraeteSheet.tsx).
      { label: 'Geräteverknüpfung', icon: 'phone-portrait-outline', aktion: 'geraete' },
    ],
  },
  {
    id: 'darstellung',
    title: 'Darstellung',
    items: [
      { label: 'Dunkles Design', icon: 'moon-outline', toggle: 'theme' },
      { label: 'Farbfilter', icon: 'color-palette-outline', aktion: 'farbfilter' },
      { label: 'Schriftgröße', icon: 'text-outline', aktion: 'schriftgroesse' },
    ],
  },
  {
    id: 'konto',
    title: 'Konto',
    items: [
      /*
       * Kasten 1.3 (Nachtrag 10.10.2026): bis hierher ein Formular mit Name,
       * Biografie, Link — dasselbe wie das kleine Blatt. Henrik wollte
       * „deutlich mehr Freiraum“: jetzt die eigene Seite nach Instagram-
       * Vorbild (ProfilBearbeitenScreen). Gleicher Eintrag auf der Website.
       */
      { label: 'Profil bearbeiten', icon: 'person-circle-outline', aktion: 'profilseite' },
      {
        label: 'Telefonnummer ändern',
        icon: 'call-outline',
        eingabe: [
          { key: 'nummer', label: 'Neue Telefonnummer', platzhalter: TELEFON_REGEL, pflicht: true },
        ],
        pruefen: (w) => telefonPruefen(w.nummer),
        aktion: 'telefon',
        /*
         * Vorher stand hier "Wir haben dir einen Bestätigungscode
         * geschickt". Es ging keiner raus — ein SMS-Versand ist bei Supabase
         * nicht eingerichtet — und gespeichert wurde die Nummer auch nicht.
         */
        fertig: 'Telefonnummer gespeichert',
      },
      {
        label: 'Passwort ändern',
        icon: 'key-outline',
        // Kasten 4.4 (Q21): dasselbe Schrittschema wie die Codes.
        aktion: 'passwort',
      },
      /*
       * Kasten RS 1 (L11, § 5 UWG): die Wahl „Per SMS / Über eine App“ wurde
       * gespeichert und wirkte nie. Bis es eine echte zweite Stufe gibt, sagt
       * der Punkt das — er bleibt, weil der Prototyp ihn hier vorsieht.
       */
      // Kasten 4.5 (Q22): einrichtbar und bei der Anmeldung wirksam (Schema 141).
      { label: 'Zwei-Faktor-Anmeldung', icon: 'shield-checkmark-outline', aktion: 'zweifaktor' },
      /*
       * Artikel 15 und 20 DSGVO: jeder darf seine Daten sehen und
       * mitnehmen. Fuer eine App, die live gehen soll, ist das keine
       * Zusatzfunktion — und es fehlte, obwohl die Datenschutzerklaerung
       * daneben stand.
       */
      { label: 'Meine Daten herunterladen', icon: 'download-outline', aktion: 'datenauskunft' },
      // Kasten RS 2: echt löschen (KontoLoeschenSheet) statt „Löschauftrag vorgemerkt“.
      { label: 'Konto löschen', icon: 'trash-outline', gefahr: true, aktion: 'kontoLoeschen' },
    ],
  },
  {
    id: 'datenschutz',
    title: 'Datenschutz',
    items: [
      /*
       * E16-6 (Q24–Q28): „Zuletzt online“, „Profilbild/Info sichtbar für“ und
       * „Hinzufügen in Gruppen“ stehen jetzt in ihrem Bereich (Messenger bzw.
       * Videos/Communitys), nicht mehr hier: „Zuletzt online“ erscheint nur im
       * Messenger, Profilbild und Info gibt es je Profil getrennt.
       */
      { label: 'Blockierte Kontakte', icon: 'ban-outline', liste: 'blockiert' },
      /*
       * Schema 87: Nummern aus dem Adressbuch für „Personen, die du kennen
       * könntest". An fragt das Handy um Erlaubnis (lib/kontakte.ts), aus
       * löscht die gespeicherten Nummern in Supabase. Gleicher Punkt auf der
       * Website, die aber nur ausschalten kann.
       */
      { label: 'Kontakte abgleichen', icon: 'people-circle-outline', toggle: 'kontakteAbgleich', erklaerung: SicherheitTexte.INFO.kontakteAbgleich },
      { label: 'Bildschirmsperre', icon: 'finger-print-outline', toggle: 'bildschirmsperre', erklaerung: SicherheitTexte.INFO.bildschirmsperre },
    ],
  },
  {
    id: 'benachrichtigungen',
    title: 'Mitteilungen',
    items: [
      { label: 'Nachrichten-Töne', icon: 'notifications-outline', toggle: 'toene' },
      { label: 'Vibration', icon: 'phone-portrait-outline', toggle: 'vibration' },
      { label: 'Vorschau anzeigen', icon: 'eye-outline', toggle: 'vorschau', erklaerung: MitteilungsOptionen.VORSCHAU_INFO },
      { label: 'Mitteilungen stummschalten', icon: 'volume-mute-outline', stummliste: 'alle' },
      // E16-8 (Q33): „Ruhezeiten“ steht jetzt unter Bildschirmzeit.
    ],
  },
  /*
   * Kasten 22 (Henrik 06.10.2026): eigene Bildschirmzeit. E16-8 (Q33–Q37):
   * Analyse statt „Heute und letzte 7 Tage“, Tageslimit + Bereichslimits als
   * eine Seite „Limits“, Ruhezeiten (stumm, nicht gesperrt) hierher verlegt.
   * Gleicher Abschnitt auf der Website.
   */
  {
    id: 'bildschirmzeit',
    title: 'Bildschirmzeit',
    items: [
      { label: 'Nutzung & Analyse', icon: 'bar-chart-outline', bz: 'uebersicht' },
      { label: 'Limits', icon: 'hourglass-outline', bz: 'limits' },
      { label: 'Auszeit', icon: 'moon-outline', bz: 'auszeit' },
      { label: 'Ruhezeiten', icon: 'notifications-off-outline', bz: 'ruhezeiten', erklaerung: MitteilungsOptionen.RUHE_INFO },
      { label: 'Pausen-Erinnerung', icon: 'cafe-outline', bz: 'pause' },
      { label: 'Bildschirmzeit meiner Kinder', icon: 'people-outline', bz: 'kinder', nurEltern: true },
    ],
  },
  {
    // Henrik: "Insbesondere einen Messenger-Unterpunkt ergaenzen, analog zu
    // Videos und Communitys." Der Abschnitt hiess "Chats" und war damit der
    // einzige, der nicht nach seinem Bereich benannt war.
    id: 'messenger',
    title: 'Messenger',
    items: [
      ...mitteilungsOptionen('messenger'),
      { label: 'Mitteilungen stummschalten', icon: 'volume-mute-outline', stummliste: 'messenger' },
      { label: 'Lesebestätigung', icon: 'checkmark-done-outline', toggle: 'lesebestaetigung' },
      /*
       * Steht auch unter Datenschutz. Absichtlich zweimal: wer jemanden
       * blockiert hat, sucht die Liste im Messenger und nicht unter einer
       * Ueberschrift, die er sich erst uebersetzen muss. Die Website hat
       * beide Orte laengst.
       */
      { label: 'Blockierte Kontakte', icon: 'ban-outline', liste: 'blockiert', listeBereich: 'messenger' },
      /*
       * E16-6 (Q24/Q42): „Zuletzt online“ erscheint im Kopf eines Einzelchats
       * (Messenger und Community-Chats) — darum steht es hier und unter Communitys.
       * Q25–Q27: Profilbild und Info des privaten Messenger-Profils.
       */
      { label: 'Zuletzt online', icon: 'time-outline', sichtbar: 'onlinestatus', erklaerung: Sichtbarkeit.BEREICH_INFO.onlinestatus.info },
      { label: 'Profilbild sichtbar für', icon: 'image-outline', sichtbar: 'profilbild_messenger' },
      { label: 'Info sichtbar für', icon: 'information-circle-outline', sichtbar: 'info_messenger' },
      { label: 'Standort-Sichtbarkeit', icon: 'location-outline', sichtbar: 'standort' },
      { label: 'Story-Sichtbarkeit', icon: 'eye-outline', sichtbar: 'story' },
      { label: 'Chat-Hintergrund', icon: 'color-palette-outline', aktion: 'chatHintergrund' },
      // E16-6 (Q28): umbenannt, mit Info-i; wirkt in der Datenbank (Schema 120/148).
      { label: 'Hinzufügen in Gruppen', icon: 'people-outline', wahlKey: 'gruppenHinzufuegen', wahl: WER, standard: 'Meine Kontakte', erklaerung: Sichtbarkeit.GRUPPEN_INFO.messenger },
      { label: 'Selbstlöschende Nachrichten', icon: 'time-outline', aktion: 'nachrichtenfrist' },
      { label: 'Chat-Verlauf sichern', icon: 'cloud-upload-outline', aktion: 'sicherung' },
      { label: 'Archivierte Chats', icon: 'archive-outline', liste: 'archiv' },
    ],
  },
  {
    id: 'videos',
    title: 'Videos',
    items: [
      ...mitteilungsOptionen('videos'),
      { label: 'Mitteilungen stummschalten', icon: 'volume-mute-outline', stummliste: 'videos' },
      { label: 'Privates Profil', icon: 'lock-closed-outline', toggle: 'videoPrivate', erklaerung: FolgeRegel.ERKLAERUNG_PRIVAT },
      // Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): offene Folgeanfragen an mein privates Profil.
      { label: 'Folgeanfragen', icon: 'person-add-outline', aktion: 'folgeanfragen' },
      // E16-6 (Q25–Q27): das gemeinsame Profil von Videos und Communitys.
      { label: 'Profilbild sichtbar für', icon: 'image-outline', sichtbar: 'profilbild_profil' },
      { label: 'Info sichtbar für', icon: 'information-circle-outline', sichtbar: 'info_profil' },
      // Q55 (Kasten 4.1): Spenden-PIN steht kontoweit unter Allgemein, hier nicht doppelt.
      { label: 'Insights', icon: 'compass-outline', liste: 'insights' },
      { label: 'Enge Freunde', icon: 'people-outline', aktion: 'engefreunde' },
      { label: 'Instants empfangen', icon: 'camera-outline', toggle: 'instantsEmpfangen' },
      { label: 'Konto-Analysen', icon: 'analytics-outline', liste: 'kontoanalysen' },
      { label: 'Wem ich folge', icon: 'person-outline', liste: 'gefolgt' },
      { label: 'Mit Glocke markierte Profile', icon: 'notifications-outline', liste: 'glocke' },
      // Kasten 6.4 (E16-6): nur Sperren unter Videos.
      { label: 'Blockierte Profile', icon: 'ban-outline', liste: 'blockiert', listeBereich: 'videos' },
      /*
       * Kasten 24 (Henrik, 06.10.2026): den eigenen Algorithmus lenken —
       * #Hashtags, Sounds, Orte, Profile, Stichwörter auf „mehr“ oder
       * „weniger“, „Kein Interesse“ zurücknehmen, Feed zurücksetzen.
       * Gegenstück: openLenkung() in web/public/app.js.
       */
      { label: 'Feed steuern', icon: 'options-outline', aktion: 'lenkung' },
      { label: 'Repost-Sichtbarkeit', icon: 'repeat-outline', sichtbar: 'repost' },
      { label: 'Likes-Sichtbarkeit', icon: 'heart-outline', sichtbar: 'likes' },
      /*
       * Was mir gefallen hat, war nirgends abrufbar — `post_likes` wurde nur
       * gelesen, um das Herz im Feed rot zu faerben. Hier und nicht als
       * fuenfter Profilreiter: der Prototyp hat dort vier.
       */
      /*
       * Henrik am 21.09.2026 (Kasten 10.1): Like, Kommentar, Teilen, Repost
       * und Speichern im Verlauf unter meinem Profil — mit Zeitpunkt,
       * antippbar zum Beitrag. Kein fuenfter Profilreiter (Prototyp: vier),
       * sondern hier, erreichbar ueber das Profilmenue. Dieselbe Liste
       * steht auf der Website (gemeinsam/verlauf.js).
       */
      { label: 'Mein Verlauf', icon: 'time-outline', liste: 'verlauf' },
      { label: 'Gelikte Beiträge', icon: 'heart-outline', liste: 'gelikt' },
      // Die vierte Gattung aus Henriks Meldung vom 18.09.2026. Sie war die
      // einzige, die bis zum 21.09. nirgends zu sehen war.
      { label: 'Meine Kommentare', icon: 'chatbubble-outline', liste: 'kommentiert' },
      // Die beiden ueblichen Wege, auf denen Fremde an einem vorbeikommen.
      { label: 'Wer darf kommentieren', icon: 'chatbubble-ellipses-outline', sichtbar: 'kommentare' },
      { label: 'Wer darf mich markieren', icon: 'pricetag-outline', sichtbar: 'markierung' },
      // E16-10 (Q65): klar als Erlaubnis für andere benannt, getrennt vom eigenen automatischen Download.
      { label: 'Herunterladen durch andere', icon: 'image-outline', sichtbar: 'download', erklaerung: Medienwahl.DOWNLOAD_ERLAUBNIS_INFO },
      // E16-6 (Q66): ohne „(Videos)“ — wir sind schon im Abschnitt Videos.
      { label: 'Story-Sichtbarkeit', icon: 'eye-outline', sichtbar: 'story' },
      { label: 'Nutzerstatus', icon: 'person-outline', wahlKey: 'nutzerstatus', wahl: STATUS, standard: 'Aktiv', sichtbar: 'nutzerstatus' },
      /*
       * E16-6 (Q24): „Immer offline für …“ entfällt hier. Es war der Online-
       * Status (Bereich onlinestatus), und der erscheint nur im Messenger —
       * die Einstellung steht dort als „Zuletzt online“ (Q67 erledigt das
       * Gegenstück beim Nutzerstatus, Kasten 12).
       */
      { label: 'Profilbann-Verlauf', icon: 'warning-outline', liste: 'banne' },
      { label: 'Profilbanner', icon: 'tv-outline', wahlKey: 'profilbanner', wahl: BANNER.optionen, standard: 'Ohne', erklaerung: BANNER.info },
    ],
  },
  {
    id: 'communitys',
    title: 'Communitys',
    items: [
      ...mitteilungsOptionen('communities'),
      { label: 'Mitteilungen stummschalten', icon: 'volume-mute-outline', stummliste: 'communities' },
      SPENDENCODE,
      { label: 'Nutzerstatus', icon: 'person-outline', wahlKey: 'nutzerstatus', wahl: STATUS, standard: 'Aktiv', sichtbar: 'nutzerstatus' },
      { label: 'Privates Profil', icon: 'lock-closed-outline', toggle: 'commPrivate', erklaerung: FolgeRegel.ERKLAERUNG_PRIVAT },
      // Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): dieselbe Liste wie unter Videos.
      { label: 'Folgeanfragen', icon: 'person-add-outline', aktion: 'folgeanfragen' },
      // E16-6 (Q25–Q27): dasselbe Profil wie unter Videos — dieselbe Einstellung.
      { label: 'Profilbild sichtbar für', icon: 'image-outline', sichtbar: 'profilbild_profil' },
      { label: 'Info sichtbar für', icon: 'information-circle-outline', sichtbar: 'info_profil' },
      // E16-6 (Gegenprüfung R1-15): Community-Einzelchats zeigen den Online-Status auch.
      { label: 'Zuletzt online', icon: 'time-outline', sichtbar: 'onlinestatus', erklaerung: Sichtbarkeit.BEREICH_INFO.onlinestatus.info },
      // E16-6 (Q28): eigener Wert für Community-Gruppenchats (Schema 148).
      { label: 'Hinzufügen in Gruppen', icon: 'people-outline', wahlKey: 'gruppenHinzufuegenCommunity', wahl: WER, standard: 'Meine Kontakte', erklaerung: Sichtbarkeit.GRUPPEN_INFO.community },
      { label: 'Nachrichten erlaubt von', icon: 'chatbubble-outline', sichtbar: 'dm' },
      { label: Sichtbarkeit.BEREICH_INFO.ptt.titel, icon: 'mic-outline', sichtbar: 'ptt', erklaerung: Sichtbarkeit.BEREICH_INFO.ptt.info },
      { label: 'Stummgeschaltete Communitys', icon: 'volume-mute-outline', stummliste: 'kanaele' },
      { label: 'Stummgeschaltete Profile', icon: 'volume-mute-outline', stummliste: 'profile' },
      // Kasten 6.4 (E16-6): nur Sperren unter Communitys.
      { label: 'Blockierte Profile', icon: 'ban-outline', liste: 'blockiert', listeBereich: 'communitys' },
    ],
  },
  /*
   * Einstellungen 16.11., Q04 (Kasten 1.3): „Speicher“ und „Hilfe“ als eigene
   * Oberbegriffe unterhalb von Videos und Communitys. Gleiche Reihenfolge in
   * web/public/app.js (SETTINGS).
   */
  {
    id: 'speicher',
    title: 'Speicher',
    items: [
      // E16-10 (Q50–Q53): eigene Blätter mit Wirkung (gemeinsam/medienwahl.js).
      { label: 'Automatischer Download', icon: 'download-outline', aktion: 'autodownload', erklaerung: Medienwahl.AUTO_INFO },
      { label: 'Speicher verwalten', icon: 'pie-chart-outline', aktion: 'speicher', erklaerung: Medienwahl.SPEICHER_INFO },
      { label: 'Datensparmodus', icon: 'cellular-outline', toggle: 'datensparen', erklaerung: Medienwahl.DATENSPAREN_INFO },
      { label: 'Medienqualität', icon: 'options-outline', aktion: 'medienqualitaet', erklaerung: Medienwahl.QUALI_INFO },
    ],
  },
  {
    id: 'hilfe',
    title: 'Hilfe',
    items: [
      { label: 'Hilfebereich', icon: 'help-circle-outline', aktion: 'hilfe' },
      /*
       * Kasten RS 3: „Problem melden" meldete „angekommen" und speicherte
       * nichts. Jetzt inhalt_melden('problem', …) über das Melden-Blatt; die
       * Antwort kommt als Mitteilung in die Glocke (Schema 102). Darunter
       * der Stand eigener Meldungen und der Kontostatus (DSA Art. 16, 17, 20).
       * Gleiche Einträge auf der Website (SETTINGS, Hilfe).
       */
      { label: 'Problem melden', icon: 'bug-outline', aktion: 'problem' },
      { label: 'Meine Meldungen', icon: 'flag-outline', aktion: 'meinemeldungen' },
      { label: 'Kontostatus', icon: 'shield-checkmark-outline', aktion: 'kontostatus' },
      /*
       * Kasten RS 1 (24.10.2026): bis hierher je zwei Sätze, die zum Teil
       * nicht stimmten („ab 13"). Jetzt die vollständigen Texte aus
       * gemeinsam/rechtstexte.js — dieselben wie auf der Website.
       */
      { label: 'Die Regeln kurz erklärt', icon: 'bulb-outline', rechtstext: 'kurz_erklaert' },
      { label: 'Nutzungsbedingungen', icon: 'document-text-outline', rechtstext: 'nutzungsbedingungen' },
      { label: 'Community-Richtlinien', icon: 'people-outline', rechtstext: 'community_richtlinien' },
      { label: 'Datenschutzerklärung', icon: 'lock-closed-outline', rechtstext: 'datenschutz' },
      { label: 'Für Eltern', icon: 'heart-outline', rechtstext: 'eltern_info' },
      { label: 'Impressum', icon: 'information-circle-outline', rechtstext: 'impressum' },
      { label: 'Freunde einladen', icon: 'share-social-outline', aktion: 'einladen' },
      /*
       * Einstellungen 16.11., Q78 (Kasten 1.3): „Über All Media“ stand ohne
       * Abschnitt unter Communitys und sah aus wie ein Teil davon. Jetzt
       * gehört es zur Hilfe und sagt, was ausgeliefert ist.
       */
      { label: 'Über All Media', icon: 'information-circle-outline', info: UEBER_TEXT },
    ],
  },
];

export type VideoProfilListe = 'gefolgt' | 'glocke';

interface Props {
  onProfileSuchen?: (liste: VideoProfilListe) => void;
  profilListeZurueck?: VideoProfilListe | null;
  onProfilListeErreicht?: () => void;
  onNachricht?: (id: string) => void;
  /** Kasten M23-1: Scrollstelle, Abschnitt und Liste fürs Zurückkommen. */
  merk?: EinstellungenMerkzettel;
  /** Der einzeln geöffnete Abschnitt, null = Übersicht. */
  nurAbschnitt: string | null;
  onNurAbschnitt: (id: string | null) => void;
  /** Die offene Liste: ein eigener Schritt, damit das Zurück des Browsers sie schließt. */
  liste: string | null;
  onListe: (art: string | null) => void;
  onNotice: (message: string) => void;
  onLogout: () => void;
  chats?: Chat[];
  onOpenChat?: (chat: Chat) => void;
  onArchiv?: (chat: Chat) => void;
  /** Oeffnet die Kontoliste zum Umschalten. */
  onSwitchAccount: () => void;
  /**
   * Abschnitt, bei dem die Seite aufgehen soll - kommt aus dem Menue im
   * eigenen Profil (Prototyp "VP + Einstellung" / "CP + Einstellung").
   */
  sprung?: string | null;
  onSprungFertig?: () => void;
  /** Kasten 1.3: Konto → „Profil bearbeiten“ öffnet die eigene Seite. */
  onProfilBearbeiten?: () => void;
  /*
   * Nur fuer die Pruefbilder (tools/app-bilder.js): der Bereich, dessen
   * Sichtbarkeits-Blatt beim Aufbau gleich aufgehen soll. Ein Tippen laesst
   * sich im Simulator von aussen nicht ausloesen, und ohne das hier gaebe es
   * von diesem Blatt kein einziges Bild — genau dort steht seit dem
   * 07.09.2026 der Zusatz "Story auch in Videos teilen".
   */
  pruefSicht?: string | null;
  /** Ebenso: die Liste, die beim Aufbau gleich aufgehen soll ("kommentiert"). */
  pruefListe?: string | null;
  /** Zurueck zur vorherigen Seite (Profil/Messenger). */
  onBack?: () => void;
  /**
   * Einen Beitrag aus „Mein Verlauf", „Gelikte Beiträge" oder „Meine
   * Kommentare" öffnen — derselbe Weg wie eine Kachel im Profil
   * (kachelOeffnen in App.tsx).
   */
  onOpenKachel?: (k: { id: string; kind: string }) => void;
}

export const SettingsScreen = ({ onNotice, onLogout, onSwitchAccount, sprung, onSprungFertig, onProfilBearbeiten, onBack, pruefSicht, pruefListe, onOpenKachel, chats, onOpenChat, onArchiv, onProfileSuchen, profilListeZurueck, onProfilListeErreicht, onNachricht, merk, nurAbschnitt, onNurAbschnitt, liste, onListe }: Props) => {
  // Ein Sprung zu einem Abschnitt ist ein neuer Besuch, kein Zurückkommen.
  const [start] = useState<EinstellungenMerkzettel>(() => {
    if (merk && (sprung || profilListeZurueck)) Object.assign(merk, { y: 0, liste: null });
    return { ...merk };
  });
  const scrollstelle = useScrollstelle(merk);
  const isDark = useFarbthema();
  const { chats: aktiveChats, archivierteChats, users: alleNutzer, personenNachladen } = useDaten();
  const alleChats = chats ?? [...aktiveChats, ...archivierteChats];
  const [sicherungOffen, setSicherungOffen] = useState(false);
  const [fristOffen, setFristOffen] = useState(false);
  const [chatHintergrundOffen, setChatHintergrundOffen] = useState(false);
  const [archivAuswahl, setArchivAuswahl] = useState(false);
  const { user, konten } = useContext(AuthContext);
  const { communities, blockiertIn, istBlockiert, raster, gefolgt, folgenUmschalten, folgeanfragen, folgeanfragenAlleAngenommen } =
    useProfil();
  // Kasten 6.7 (E16-6): Blatt „Folgeanfragen".
  const [folgeanfragenOffen, setFolgeanfragenOffen] = useState(false);
  // E16-10: Blätter „Automatischer Download“, „Speicher verwalten“, „Medienqualität“.
  const [medienBlatt, setMedienBlatt] = useState<'autodownload' | 'speicher' | 'medienqualitaet' | null>(null);
  const insets = useSafeAreaInsets();
  const scroll = scrollstelle.ref;
  const [offen, setOffen] = useState<Item | null>(null);
  const [profilMeldung, setProfilMeldung] = useState('');
  const [glocken, setGlocken] = useState<string[] | null>(null);
  const glockeLaeuft = useRef(new Set<string>());
  useEffect(() => {
    if (!profilListeZurueck) return;
    const punkt = SECTIONS.flatMap((s) => s.items).find((i) => i.liste === profilListeZurueck);
    if (punkt) {
      setBlattThema('Videos');
      setOffen(punkt);
    }
    onProfilListeErreicht?.();
  }, [profilListeZurueck, onProfilListeErreicht]);
  /** Vor dem Weitergehen aus einer Liste: Zurück öffnet sie wieder. */
  const verlaesstListe = useRef(false);
  const listeVerlassen = () => {
    verlaesstListe.current = Boolean(offen?.liste);
    setOffen(null);
  };
  // Kasten 24: das Blatt „Feed steuern".
  const [lenkenOffen, setLenkenOffen] = useState(false);
  // Kasten RS 3: Problem melden, Meine Meldungen, Kontostatus.
  const [hilfeOffen, setHilfeOffen] = useState(false);
  const [problemOffen, setProblemOffen] = useState(false);
  const [kontostatus, setKontostatus] = useState<KontostatusAnsicht | null>(null);
  // Kasten RS 2: Konto löschen.
  const [kontoLoeschenOffen, setKontoLoeschenOffen] = useState(false);
  const [datenexport, setDatenexport] = useState<{ konto: string; vonKontoLoeschen: boolean } | null>(null);
  // Kasten 4 (E16-4): Spenden-PIN/Entsperrcode/Passwort, Zwei-Faktor, Geräte.
  const [geheimnis, setGeheimnis] = useState<GeheimnisArt | null>(null);
  const [zweiFaktorOffen, setZweiFaktorOffen] = useState(false);
  const [geraeteOffen, setGeraeteOffen] = useState(false);
  const [erklaerung, setErklaerung] = useState<{ titel: string; text: string } | null>(null);
  // R2: wirksamer Wert der Bildschirmsperre auf diesem Gerät.
  const sperreLokal = useSperreLokal();

  /** Inhalt der Listen-Punkte. Alles kommt aus dem echten Zustand. */
  const listeVon = (art: string): { zeilen: ListenZeile[]; leer: string; fehler?: boolean } => {
    // Geräte: seit Kasten 4 eigenes Blatt mit echten Sitzungen (GeraeteSheet).
    // Kasten 6.4 (E16-6): „Blockierte …“ öffnet BlockierteListeSheet; dies bleibt als Rückfall.
    if (art === 'blockiert') {
      const ids = Object.keys(blockiertIn);
      return { leer: 'Du hast niemanden blockiert.', zeilen: ids.map((id) => ({ text: alleNutzer[id]?.name ?? 'Unbekanntes Profil', neben: (blockiertIn[id] ?? []).join(', ') })) };
    }
    if (art === 'archiv') {
      return {
        leer: archivAuswahl ? 'Keine Chats zum Archivieren.' : 'Kein Chat ist archiviert.',
        zeilen: alleChats.filter((c) => Boolean(c.archiviert) === !archivAuswahl).map((c) => ({
          schluessel: c.id,
          text: c.name,
          neben: archivAuswahl ? 'Archivieren' : undefined,
          onPress: () => {
            if (archivAuswahl) {
              onArchiv?.(c);
              setArchivAuswahl(false);
            } else {
              listeVerlassen();
              onOpenChat?.(c);
            }
          },
          aktion: archivAuswahl || !onArchiv ? undefined : {
            label: 'Zurückholen',
            vorlesen: `${c.name} aus dem Archiv holen`,
            onPress: () => onArchiv(c),
          },
        })),
      };
    }
    /*
     * Der Bann-Verlauf. Das Handbuch verlangt ihn ausdruecklich "mit Grund" —
     * ohne Begruendung ist eine Sperre nicht nachvollziehbar und nicht
     * anfechtbar.
     */
    if (art === 'banne') {
      return {
        leer: 'Gegen dein Profil liegt nichts vor.',
        zeilen: banne.map((b) => ({
          text: `${b.grund} (${b.bereich})`,
          neben: b.laeuft ? `läuft seit ${b.von}` : `beendet · ${b.von}`,
        })),
      };
    }
    /*
     * Die Statistik zum eigenen Profil.
     *
     * Henrik: "man kann dann sehen wie viele Aufrufe hat mein Profil gehabt
     * in den letzten Wochen". Das ging vorher nicht — nicht, weil es niemand
     * angezeigt haette, sondern weil nichts gemessen wurde. `posts.views`
     * ist ein Zaehlerstand ohne Verlauf: der Stand von heute laesst sich
     * lesen, der von letzter Woche nie.
     *
     * Seit Schema 16 vermerkt `profile_views` jeden fremden Profilaufruf mit
     * Zeitpunkt. Die Zeitraeume kommen aus der Sicht `profil_statistik`,
     * damit App und Website nicht zwei Rechnungen fuehren.
     *
     * Aufgeteilt in drei Blöcke, weil eine Liste aus neun gleich aussehenden
     * Zeilen niemand liest.
     */
    if (art === 'kontoanalysen') {
      if(analyseFehler)return {leer:analyseFehler,zeilen:[],fehler:true};
      if(!analyse || analyse.konto!==ichId)return {leer:'Wird geladen …',zeilen:[]};
      return {leer:'',zeilen:Analyse.zeilen(analyse.daten)};
    }

    /*
     * Henrik: "In den Einstellungen muss man sehen koennen, wem man folgt."
     * Die Liste kommt aus demselben Zustand wie die Folgen-Knoepfe im Feed
     * (ProfilContext), damit beide immer dasselbe zeigen.
     */
    /*
     * „Mein Verlauf" — alle fünf Aktionen, neueste zuerst, mit Datum und
     * Uhrzeit. Antippen schließt das Blatt und öffnet den Beitrag.
     */
    if (art === 'verlauf') {
      if (verlaufFehler) return { leer: 'Verlauf konnte nicht geladen werden.', zeilen: [], fehler: true };
      if (!verlauf) return { leer: 'Wird geladen …', zeilen: [] };
      return {
        leer: 'Du hast noch nichts geliked, kommentiert, geteilt, repostet oder gespeichert.',
        zeilen: Verlauf.nachTag(verlauf, (e) => ({
          schluessel: e.schluessel,
          text: verlaufZeile(e),
          onPress: beitragOeffnen({ id: e.beitragId, kind: e.kind }),
        })),
      };
    }
    if (art === 'gelikt') {
      if (!gelikt || ladeFehler.gelikt) return ladeFehler.gelikt ? { leer: 'Konnte gerade nicht geladen werden.', zeilen: [], fehler: true } : { leer: 'Wird geladen …', zeilen: [] };
      return {
        leer: 'Dir hat noch nichts gefallen.',
        zeilen: Verlauf.nachTag(gelikt, (b) => ({
          schluessel: b.id,
          text: b.titel,
          onPress: beitragOeffnen({ id: b.id, kind: b.kind }),
        })),
      };
    }
    /*
     * Die eigenen Kommentare. Zeilentext aus gemeinsam/kommentar.js, damit
     * die Website daneben nicht ihre eigene Fassung baut.
     */
    if (art === 'kommentiert') {
      if (!kommentiert || ladeFehler.kommentiert) return ladeFehler.kommentiert ? { leer: 'Konnte gerade nicht geladen werden.', zeilen: [], fehler: true } : { leer: 'Wird geladen …', zeilen: [] };
      return {
        leer: 'Du hast noch nichts kommentiert.',
        zeilen: Verlauf.nachTag(kommentiert, (k) => ({
          schluessel: k.id,
          text: kommentarZeile(k),
          onPress: k.beitragId ? beitragOeffnen({ id: k.beitragId, kind: k.kind }) : undefined,
          loeschen: () => kommentarLoeschenFragen(k.id),
          loescht: kommentarLoescht !== null,
        })),
      };
    }
    if (art === 'gefolgt') {
      return {
        leer: 'Du folgst noch niemandem.',
        zeilen: gefolgt.map((id) => profilZeile(id, 'Entfolgen', () => {
          setProfilMeldung('');
          folgenUmschalten(id, onNotice, true);
        })),
      };
    }
    if (!glocken) return { leer: profilMeldung || 'Wird geladen …', zeilen: [], fehler: !!profilMeldung };
    return {
      leer: 'Du hast bei keinem Profil die Glocke angeschaltet.',
      zeilen: glocken.map((id) => profilZeile(id, 'Glocke deaktivieren', () => void glockeAusschalten(id),
        alleNutzer[id]?.privat && !gefolgt.includes(id))),
    };
  };

  /*
   * Antippen einer Zeile: Blatt zu, Beitrag auf. Ohne onOpenKachel (etwa in
   * einem Prüfbild) bleibt die Zeile, wie sie war — nicht antippbar statt
   * eines Knopfes, der nichts tut.
   */
  const beitragOeffnen = (k: { id: string; kind: string }) =>
    onOpenKachel
      ? () => {
          listeVerlassen();
          onOpenKachel(k);
        }
      : undefined;

  const profilZeile = (id: string, label: string, onPress: () => void, pausiert = false): ListenZeile => ({
    schluessel: id,
    text: alleNutzer[id]?.name ?? 'Profil',
    neben: pausiert ? 'Pausiert, bis du dem privaten Profil folgst' : alleNutzer[id]?.handle,
    profilAktionen: [
      { label, onPress },
      ...(onNachricht ? [{ label: 'Nachricht', onPress: () => {
        listeVerlassen();
        onNachricht(id);
      } }] : []),
    ],
  });

  const glockeAusschalten = async (id: string) => {
    if (!supabase || !ichId || glockeLaeuft.current.has(id)) return;
    glockeLaeuft.current.add(id);
    setProfilMeldung('');
    try {
      await Profilglocke.setzen(supabase, ichId, id, false);
      setGlocken((stand) => stand?.filter((ziel) => ziel !== id) ?? null);
      void neuLaden();
    } catch {
      setProfilMeldung('Die Glocke konnte nicht deaktiviert werden.');
    } finally {
      glockeLaeuft.current.delete(id);
    }
  };

  const spendenweg = useSpendenweg();
  const oeffne = (item: Item, thema?: string) => {
    setProfilMeldung('');
    if (item.liste === 'archiv') setArchivAuswahl(false);
    if (item.aktion === 'profilseite') {
      return onProfilBearbeiten ? onProfilBearbeiten() : onNotice('Profil bearbeiten ist hier nicht verfügbar');
    }
    if (item.aktion === 'lenkung') return setLenkenOffen(true);
    if (item.aktion === 'hilfe') return setHilfeOffen(true);
    if (item.aktion === 'problem') return setProblemOffen(true);
    if (item.aktion === 'meinemeldungen') return setKontostatus('meine');
    if (item.aktion === 'kontostatus') return setKontostatus('kontostatus');
    if (item.aktion === 'kontoLoeschen') return setKontoLoeschenOffen(true);
    // Kasten 4: eigene Blätter für Spenden-PIN, Entsperrcode, Passwort, 2FA, Geräte.
    if (item.aktion === 'spendencode') return setGeheimnis('spendenpin');
    if (item.aktion === 'entsperrcode') return setGeheimnis('entsperrcode');
    if (item.aktion === 'passwort') return setGeheimnis('passwort');
    if (item.aktion === 'zweifaktor') return setZweiFaktorOffen(true);
    if (item.aktion === 'geraete') return setGeraeteOffen(true);
    if (item.aktion === 'folgeanfragen') return setFolgeanfragenOffen(true);
    if (item.aktion === 'autodownload' || item.aktion === 'speicher' || item.aktion === 'medienqualitaet') return setMedienBlatt(item.aktion);
    if (item.aktion === 'zahlungsmethoden') return spendenweg.verwalten('methoden', thema);
    if (item.aktion === 'farbfilter') return setFarbfilterOffen(true);
    if (item.aktion === 'schriftgroesse') return setSchriftgroesseOffen(true);
    if (item.rechtstext) return setRechtstext(item.rechtstext);
    if (item.aktion === 'nachrichtenfrist') return setFristOffen(true);
    if (item.aktion === 'chatHintergrund') return setChatHintergrundOffen(true);
    if (item.aktion === 'sicherung') return setSicherungOffen(true);
    if (item.aktion === 'einladen') {
      if (Platform.OS === 'web') {
        void einladungImBrowser().then((kopiert) => {
          if (kopiert) onNotice('Einladungslink kopiert');
        }).catch(() => setOffen({ ...item, info: TeilenLinks.einladungText() }));
      } else {
        void Share.share(Platform.OS === 'ios'
          ? { url: WEBSITE }
          : { message: TeilenLinks.einladungText(), title: 'Freunde einladen' }
        ).catch(() => onNotice('Das Teilen-Menü konnte nicht geöffnet werden. Versuche es erneut.'));
      }
      return;
    }
    if (item.aktion === 'datenauskunft') return datenauskunft();
    setOffen(item);
  };
  const offsets = useRef<Record<string, number>>({});

  /*
   * Sichtbarkeit und Bann-Verlauf, nachgetragen am 01.09.2026.
   *
   * Die Stufen kommen aus der Datenbank (DatenContext) und werden hier nur
   * angezeigt und geaendert. Ein zweiter Stand im Bildschirm waere genau der
   * Weg, auf dem Anzeige und Wirklichkeit auseinanderlaufen.
   */
  const { sichtbarkeit, ichId, neuLaden } = useDaten();
  const { supabase } = useSupabase();
  const [glockenAbruf, setGlockenAbruf] = useState(0);
  useEffect(() => {
    if (offen?.liste === 'gefolgt' && gefolgt.length) void personenNachladen(gefolgt);
  }, [offen?.liste, gefolgt, personenNachladen]);
  useEffect(() => {
    if (offen?.liste !== 'glocke' || !supabase || !ichId) return;
    let aktiv = true;
    setGlocken(null);
    setProfilMeldung('');
    Profilglocke.laden(supabase, ichId).then(async (ids) => {
      if (!aktiv) return;
      await personenNachladen(ids);
      if (aktiv) setGlocken(ids);
    }).catch(() => {
      if (aktiv) setProfilMeldung('Die Profilglocken konnten nicht geladen werden.');
    });
    return () => { aktiv = false; };
  }, [offen?.liste, supabase, ichId, personenNachladen, glockenAbruf]);
  const [privatSofort, setPrivatSofort] = useState<boolean | null>(null);
  const aktionen = useAktionen(onNotice);
  const datenauskunft = (vonKontoLoeschen = false) => {
    if (!user?.id) return;
    setKontoLoeschenOffen(false);
    setDatenexport({ konto: user.id, vonKontoLoeschen });
  };

  /*
   * Die getroffenen Auswahlen und Schalter.
   *
   * Hier stand bis zum 03.09.2026: "Sie gelten fuer diese Sitzung -
   * dauerhaft speichern kann erst das Backend." Neun Schalter und achtzehn
   * Auswahlen lagen damit im Bildschirmzustand und waren beim naechsten
   * Start wieder weg — darunter "Privates Profil" und "Lesebestaetigung",
   * also Zusagen an den Nutzer, die nichts taten.
   *
   * Jetzt kommt beides aus `user_settings`. `null` heisst "noch nicht
   * geladen"; erst danach steht fest, was der Nutzer gewaehlt hat, und
   * vorher waere jeder Schalter eine Behauptung.
   */
  /*
   * Seit dem 17.09.2026 kommt beides aus dem `EinstellungenContext` statt aus
   * einem eigenen Zustand hier. Vorher lud die App an drei Stellen getrennt
   * (hier, App.tsx, MessengerProfileScreen) — drei Kopien, und keine wusste
   * von den anderen. Wer hier etwas umlegte, sah die Wirkung anderswo erst
   * nach einem Neustart: gespeichert ist nicht dasselbe wie angekommen.
   */
  const { einstellungen, schriftgroesse, setzen, an } = useEinstellungen();

  const wert = (item: Item) =>
    (item.wahlKey ? einstellungen?.[item.wahlKey] : undefined) ?? item.standard ?? '';

  /**
   * Eine Einstellung umstellen. Der Kontext zeigt sofort an, schreibt und
   * dreht bei einem Fehler zurueck — hier bleibt nur die Meldung.
   */
  const einstellungSetzen = async (schluessel: string, neuerWert: string) => {
    const gespeichert = await setzen(schluessel, neuerWert);
    if (!gespeichert) onNotice?.('Einstellung konnte nicht gespeichert werden');
    return gespeichert;
  };

  const [sichtOffen, setSichtOffen] = useState<Item | null>(null);
  const [wahlFehler, setWahlFehler] = useState<string | null>(null);
  useEffect(() => setWahlFehler(null), [offen]);
  const [farbfilterOffen, setFarbfilterOffen] = useState(false);
  const [schriftgroesseOffen, setSchriftgroesseOffen] = useState(false);
  const [themeSchreibt, setThemeSchreibt] = useState(false);
  const [rechtstext, setRechtstext] = useState<string | null>(null);
  const { konfig: farbfilter } = useFarbfilter();
  // Kasten 22: offenes Bildschirmzeit-Blatt und was rechts daneben steht.
  const [bzOffen, setBzOffen] = useState<BzAnsicht | null>(null);
  const bz = useBildschirmzeit();
  const bzText = (a: BzAnsicht) =>
    a === 'kinder'
      ? String(bz.stand?.kinder.length ?? '')
      : a === 'ruhezeiten'
      ? MitteilungsOptionen.ruhezeitenWert(einstellungen?.[MitteilungsOptionen.RUHE_SCHLUESSEL])
      : bz.stand
        ? Bildschirmzeit.wertText(a, bz.stand.regeln, bz.nutzungJetzt())
        : '';
  /*
   * Ein einzelner Abschnitt als eigene Seite - das Ziel der Ueberschrift mit
   * Pfeil. Bis zum 24.09.2026 stand "Konto →" usw. als reiner Text da; Henrik
   * am 21.09.: "Ueberall, wo eine Ueberschrift mit Pfeil steht, muss sie auf
   * die volle Uebersicht fuehren." Gleiche Seite in web/public/app.js
   * (state.settingsNur).
   */
  const nur = SECTIONS.find((s) => s.id === nurAbschnitt) ?? null;

  /*
   * Kasten E16-1.4: welcher Abschnitt gerade oben steht. null = noch über dem
   * ersten Abschnitt (Kontokarte), dann heißt der Kopf „Einstellungen“.
   */
  const [aktiv, setAktiv] = useState<string | null>(null);
  const aktivRef = useRef<string | null>(null);
  const pillen = useRef<ScrollViewInstance>(null);
  const pillenX = useRef<Record<string, number>>({});
  const abschnittVerfolgen = (y: number) => {
    let id: string | null = null;
    for (const sec of SECTIONS) {
      const o = offsets.current[sec.id];
      if (o !== undefined && o <= y + 12) id = sec.id;
    }
    if (id === aktivRef.current) return;
    aktivRef.current = id;
    setAktiv(id);
    pillen.current?.scrollTo({ x: Math.max(0, (id ? pillenX.current[id] ?? 0 : 0) - spacing.lg), animated: true });
  };
  /** Kasten E16-1.4: Oberthema des gerade geöffneten Blatts (über dessen Titel). */
  const [blattThema, setBlattThema] = useState<string | null>(null);
  // `liste` ist der Stand im Rückweg. Ändert er sich von außen (Zurück im
  // Browser, Zurückkommen aus einem Beitrag), folgt das Blatt.
  const listeOffen = useRef<string | null>(null);
  listeOffen.current = offen?.liste ?? null;
  useEffect(() => {
    if (liste === listeOffen.current) return;
    const punkt = liste ? SECTIONS.flatMap((sec) => sec.items).find((x) => x.liste === liste) ?? null : null;
    if (punkt) setBlattThema(start.liste?.art === liste ? start.liste.thema : SECTIONS.find((sec) => sec.items.includes(punkt))?.title ?? null);
    setOffen(punkt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liste]);
  // Und umgekehrt: hier geöffnet oder geschlossen. Beim Weitergehen bleibt sie vermerkt.
  const ersteRunde = useRef(true);
  useEffect(() => {
    if (ersteRunde.current) { ersteRunde.current = false; return; }
    if (offen?.liste) {
      if (merk) merk.liste = { art: offen.liste, thema: blattThema };
      onListe(offen.liste);
    } else if (!verlaesstListe.current) onListe(null);
    verlaesstListe.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offen, blattThema]);
  const themaVon = (pruef: (i: Item) => boolean) => SECTIONS.find((sec) => sec.items.some(pruef))?.title ?? null;
  const [banne, setBanne] = useState<
    { id: string; bereich: string; grund: string; von: string; laeuft: boolean }[]
  >([]);

  /*
   * Die Statistik hinter "Insights". Sie stand bis zum 02.09.2026 in App und
   * Website als dieselben vier erfundenen Zahlen im Code.
   */
  const [analyse,setAnalyse]=useState<{konto:string;daten:unknown}|null>(null);
  const [analyseFehler,setAnalyseFehler]=useState('');
  useEffect(()=>{
    if(offen?.liste!=='kontoanalysen'||!supabase)return;
    let aktiv=true;setAnalyse(null);setAnalyseFehler('');
    supabase.rpc('meine_kontoanalysen').then(({data,error})=>{
      if(!aktiv)return;
      try{if(error)throw error;Analyse.zeilen(data);setAnalyse({konto:ichId,daten:data});}
      catch{setAnalyseFehler('Analysen konnten nicht geladen werden.');}
    },()=>{if(aktiv)setAnalyseFehler('Analysen konnten nicht geladen werden.');});
    return ()=>{aktiv=false;};
  },[offen,supabase,ichId]);

  /*
   * `null` heisst „noch nicht geladen" und ist von „geladen, nichts drin"
   * unterscheidbar. Ohne diesen Unterschied stuende beim Oeffnen fuer einen
   * Wimpernschlag „Du hast noch nichts geliked" — also eine Falschaussage.
   */
  const [gelikt, setGelikt] = useState<GelikterBeitrag[] | null>(null);
  const [kommentiert, setKommentiert] = useState<EigenerKommentar[] | null>(null);
  const [kommentarLoescht, setKommentarLoescht] = useState<string | null>(null);

  function kommentarLoeschenFragen(id: string) {
    if (!supabase || !ichId || kommentarLoescht) return;
    Alert.alert('Kommentar löschen?', 'Der Kommentar verschwindet für alle.', [
      { text: 'Abbrechen', style: 'cancel' },
      { text: 'Löschen', style: 'destructive', onPress: async () => {
        setKommentarLoescht(id);
        try {
          await kommentarLoeschen(supabase, ichId, id);
          setKommentiert((liste) => liste?.filter((k) => k.id !== id) ?? null);
          setVerlauf(null);
          onNotice('Kommentar gelöscht');
        } catch {
          Alert.alert('Kommentar konnte nicht gelöscht werden', 'Bitte versuch es erneut.');
        } finally {
          setKommentarLoescht(null);
        }
      } },
    ]);
  }
  const [verlauf, setVerlauf] = useState<VerlaufEintrag[] | null>(null);
  const [verlaufFehler, setVerlaufFehler] = useState(false);

  /*
   * Bei jedem Öffnen neu laden, nicht nur beim Aufbau: wer im Feed etwas
   * speichert und dann hierher kommt, soll es sehen, ohne die App neu zu
   * starten. Das Blatt zeigt solange den alten Stand statt „Wird geladen".
   */
  const verlaufLaden = useCallback(() => {
    if (!supabase || !ichId) return;
    verlaufVon(supabase, ichId)
      .then((l) => {
        setVerlauf(l);
        setVerlaufFehler(false);
      })
      .catch((e: any) => {
        console.error('Verlauf laden fehlgeschlagen:', e?.message ?? e);
        setVerlaufFehler(true);
      });
  }, [supabase, ichId]);
  useEffect(() => {
    if (offen?.liste === 'verlauf') verlaufLaden();
  }, [offen, verlaufLaden]);

  /*
   * Kasten E16-1.6 (Gegenprüfung 24.11.): ein Ladefehler landete nur im Log,
   * das Blatt zeigte für immer „Wird geladen …“. Jetzt merkt sich jede Liste
   * ihren Fehler; das Blatt sagt es und bietet „Erneut versuchen“.
   */
  const [ladeFehler, setLadeFehler] = useState<{ gelikt?: boolean; kommentiert?: boolean }>({});
  const listenLaden = useCallback(() => {
    if (!supabase || !ichId) return;
    setLadeFehler({});
    const fehler = (name: 'gelikt' | 'kommentiert') => (e: any) => {
      console.error(`${name} laden fehlgeschlagen:`, e?.message ?? e);
      setLadeFehler((f) => ({ ...f, [name]: true }));
    };
    gelikteVon(supabase, ichId).then(setGelikt).catch(fehler('gelikt'));
    kommentierteVon(supabase, ichId).then(setKommentiert).catch(fehler('kommentiert'));
  }, [supabase, ichId]);
  useEffect(() => {
    if (!supabase || !ichId) return;
    ladeBanne(supabase, ichId)
      .then(setBanne)
      .catch((e: any) => console.error('Bann-Verlauf laden fehlgeschlagen:', e?.message ?? e));
    listenLaden();
  }, [supabase, ichId, listenLaden]);

  /*
   * Kasten 9.1: Wer bei der Likes-Sichtbarkeit zur Wahl steht. Die
   * „Gefällt …“-Zeile sehen nur Leute, die mir folgen (Schema 65) — also
   * gehoeren Follower in die Liste, dazu die Gefolgten. Geladen erst beim
   * Oeffnen des Blatts, nicht bei jedem Besuch der Einstellungen.
   */
  const [folgeLeute, setFolgeLeute] = useState<string[] | undefined>(undefined);
  // E16-6: Follower/Gefolgte auch für Profilbild/Info des Profils (Videos/Communitys).
  const likesOffen = ['likes', 'profilbild_profil', 'info_profil', 'nutzerstatus'].includes(sichtOffen?.sichtbar ?? '');
  useEffect(() => {
    if (!likesOffen || !supabase || !ichId) return;
    Promise.all([
      ladeFolgeListe(supabase, ichId, ichId, 'follower'),
      ladeFolgeListe(supabase, ichId, ichId, 'gefolgt'),
    ])
      .then(([follower, gefolgt]) => setFolgeLeute([...follower, ...gefolgt]))
      .catch((e: any) => console.error('Folgeliste laden fehlgeschlagen:', e?.message ?? e));
  }, [likesOffen, supabase, ichId]);

  /** Stufe und Ausnahmen zu einem Bereich — ohne Eintrag gilt „alle". */
  const sicht = (bereich?: SichtbarkeitBereich) =>
    (bereich && sichtbarkeit[bereich]) || { stufe: Sichtbarkeit.standardStufe(bereich ?? ''), ausnahmen: [] as string[], erlaubt: [] as string[], gesperrt: [] as string[] };

  /** Was rechts neben dem Punkt steht. */
  const sichtText = (bereich?: SichtbarkeitBereich) => {
    const s = sicht(bereich);
    // Name und Zahl aus gemeinsam/sichtbarkeit.js — dieselbe Rechnung wie auf
    // der Website (sichtText). Seit Kasten 19 kennt sie auch „Nur Follower“.
    return Sichtbarkeit.stufeText(s.stufe, s.ausnahmen.length);
  };
  /*
   * Der Auslieferungszustand steht jetzt in SCHALTER_STANDARD im
   * EinstellungenContext — dort, wo ihn auch andere Bildschirme lesen
   * koennen. `an()` zieht ihn selbst heran.
   */
  /*
   * Kasten 6.7 (E16-6): „Privates Profil" (videoPrivate/commPrivate) zeigt
   * ohne gespeicherte Einstellung den echten Wert aus `profiles.privat` —
   * beide Einträge denselben, nicht einen Standard, der nicht stimmt.
   */
  // Gegenprüfung R1-14: der wirksame Wert (profiles.privat) gewinnt, sobald er
  // geladen ist; während des Speicherns steht die gewählte Stellung (privatSofort).
  const schalter = (schluessel: string) =>
    schluessel === 'videoPrivate' || schluessel === 'commPrivate'
      ? privatSofort !== null
        ? privatSofort
        : alleNutzer[ICH]
        ? Boolean(alleNutzer[ICH]?.privat)
        : an(schluessel, false)
      : an(schluessel);

  // Die Abstaende stehen erst nach dem ersten Zeichnen fest, deshalb der
  // kurze Aufschub - vorher waere offsets.current noch leer.
  useEffect(() => {
    if (!sprung) return;
    // Kasten RS 3: aus einer Rechtsmitteilung — das Blatt öffnen, nicht nur hinscrollen.
    if (sprung === 'kontostatus' || sprung === 'meinemeldungen') {
      setBlattThema('Hilfe');
      setKontostatus(sprung === 'kontostatus' ? 'kontostatus' : 'meine');
      onSprungFertig?.();
      return;
    }
    const zeit = setTimeout(() => {
      scroll.current?.scrollTo({ y: offsets.current[sprung] ?? 0, animated: false });
      onSprungFertig?.();
    }, 80);
    return () => clearTimeout(zeit);
  }, [sprung, onSprungFertig]);

  // Siehe `pruefSicht` oben. Der Punkt wird in SECTIONS gesucht statt hier
  // nachgebaut — sonst zeigte das Bild eine Beschriftung, die es in der App
  // gar nicht gibt.
  useEffect(() => {
    if (!pruefSicht) return;
    const punkt = SECTIONS.flatMap((s) => s.items).find((i) => i.sichtbar === pruefSicht);
    if (punkt) setSichtOffen(punkt);
    setBlattThema(themaVon((i) => i.sichtbar === pruefSicht));
  }, [pruefSicht]);

  /*
   * Dasselbe für die Listen — "settings#liste:kommentiert".
   *
   * „Meine Kommentare" ist am 21.09.2026 dazugekommen. Ohne diesen Weg käme
   * die Liste in keinem Prüfbild vor: die Einstellungen zeigen nur ihre
   * Zeilen, der Inhalt steht erst hinter einem Fingertipp — und der lässt
   * sich im Simulator von aussen nicht auslösen. Der Punkt wird wie oben in
   * SECTIONS gesucht, nicht hier nachgebaut.
   */
  useEffect(() => {
    if (!pruefListe) return;
    // Kasten 24: „settings#liste:lenkung" öffnet „Feed steuern" fürs Prüfbild.
    setBlattThema(
      pruefListe === 'lenkung'
        ? 'Videos'
        : pruefListe === 'farbfilter'
        ? 'Darstellung'
        : pruefListe.startsWith('bz-')
        ? 'Bildschirmzeit'
        : themaVon((i) => i.liste === pruefListe)
    );
    if (pruefListe === 'lenkung') return setLenkenOffen(true);
    // Kasten 21/22: Farbfilter und Bildschirmzeit ebenso („liste:farbfilter",
    // „liste:bz-bereiche", „liste:bz-uebersicht" …).
    if (pruefListe === 'farbfilter') return setFarbfilterOffen(true);
    if (pruefListe.startsWith('bz-')) return setBzOffen(pruefListe.slice(3) as BzAnsicht);
    const punkt = SECTIONS.flatMap((s) => s.items).find((i) => i.liste === pruefListe);
    if (punkt) setOffen(punkt);
  }, [pruefListe]);

  return (
    <OberthemaKontext.Provider value={blattThema}>
    <View style={styles.screen}>
      <EngeFreundeSheet key={ichId} visible={offen?.aktion === "engefreunde"} onClose={()=>setOffen(null)}/>
      {/*
        Einstellungen ist der einzige Bereich ohne obere Leiste (so steht es im
        Prototyp). Damit fehlt aber auch derjenige, der sonst den Platz für
        Uhrzeit und Notch frei hält — die Reiter liefen bisher unter die
        Statusleiste. Dieser Bildschirm muss sich den Platz deshalb selbst
        nehmen.
      */}
      <View style={[styles.head, { paddingTop: insets.top + spacing.sm }]}>
        {/*
          Einstellungen 16.11., Kasten 1.4 (Henrik, 24.11.2026): oben steht
          immer, wo man ist — beim Blättern der aktuelle Abschnitt, in der
          Einzelansicht dessen Name. Die Pille des Abschnitts ist hervorgehoben
          und rückt ins Bild. Gleicher Kopf auf der Website (renderSettings).
        */}
        <View style={styles.kopfZeile}>
          {(nur || onBack) && (
            <Druck
              style={styles.back}
              onPress={nur ? () => onNurAbschnitt(null) : onBack}
              hitSlop={8}
              accessibilityLabel={nur ? 'Zurück zu allen Einstellungen' : 'Zurück'}
            >
              <Ionicons name="chevron-back" size={24} color={colors.text} />
            </Druck>
          )}
          <View style={[styles.kopfTexte, !(nur || onBack) && styles.kopfTexteOhnePfeil]}>
            {(nur || aktiv) && <Text style={styles.kopfOber} numberOfLines={1}>Einstellungen</Text>}
            <Text style={styles.kopfTitel} numberOfLines={1} testID="einstellungen-oberthema" accessibilityRole="header">
              {nur ? nur.title : aktiv ? SECTIONS.find((x) => x.id === aktiv)?.title : 'Einstellungen'}
            </Text>
          </View>
        </View>
        {!nur && (
          <View>
            <ScrollView
              ref={pillen}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.pills}
            >
              {SECTIONS.map((section) => {
                const istAktiv = section.id === aktiv;
                return (
                  <Druck
                    key={section.id}
                    onLayout={(e) => {
                      pillenX.current[section.id] = e.nativeEvent.layout.x;
                    }}
                    style={[styles.pill, istAktiv && styles.pillAktiv]}
                    onPress={() => scroll.current?.scrollTo({ y: offsets.current[section.id] ?? 0, animated: true })}
                    accessibilityRole="button"
                    accessibilityState={{ selected: istAktiv }}
                  >
                    <Text style={[styles.pillText, istAktiv && styles.pillTextAktiv]}>{section.title}</Text>
                  </Druck>
                );
              })}
            </ScrollView>
            {/* Weicher Auslauf rechts: „hier geht es weiter“ statt gekappter Pille. */}
            <LinearGradient
              colors={[verlaufAus(colors.surface2), colors.surface2]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.auslauf}
              pointerEvents="none"
            />
          </View>
        )}
      </View>

      <ScrollView
        {...scrollstelle}
        contentContainerStyle={styles.content}
        scrollEventThrottle={32}
        onScroll={(e) => {
          scrollstelle.onScroll(e);
          if (!nur) abschnittVerfolgen(e.nativeEvent.contentOffset.y);
        }}
      >
        {/*
          Der Kontowechsel gehoert nach ganz oben: Es ist die Einstellung, die
          das ganze uebrige Bild veraendert.
        */}
        {!nur && (
          <View style={styles.karte}>
            <Druck testID="einstellungen-konto" style={styles.konto} onPress={onSwitchAccount} accessibilityRole="button" accessibilityLabel="Konto wechseln oder hinzufügen">
              <Avatar id={user?.profile.id ?? 'me'} name={user?.profile.name ?? 'Konto'} size={sizes.avatarLg} />
              <View style={styles.kontoBody}>
                <Text style={styles.kontoName} numberOfLines={1}>{user?.profile.name ?? 'Nicht angemeldet'}</Text>
                <Text style={styles.kontoSub} numberOfLines={1}>
                  {user?.email ?? '—'}
                  {konten.length > 1 ? `  ·  ${konten.length} Konten` : ''}
                </Text>
              </View>
            </Druck>
            <Druck style={styles.wechselBtn} onPress={onSwitchAccount} accessibilityRole="button">
              <Ionicons name="swap-horizontal-outline" size={18} color={colors.brand} />
              <Text style={styles.wechselText}>Konto wechseln oder hinzufügen</Text>
            </Druck>
          </View>
        )}

        {(nur ? [nur] : SECTIONS).map((section) => {
          const punkte = section.items.filter((item) => !item.nurEltern || (bz.stand?.kinder.length ?? 0) > 0);
          return (
          <View
            key={section.id}
            onLayout={(e) => {
              offsets.current[section.id] = e.nativeEvent.layout.y;
            }}
          >
            {nur ? (
              <View style={styles.nurAbstand} />
            ) : (
              <Druck
                style={styles.sectionKopf}
                onPress={() => {
                  onNurAbschnitt(section.id);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${section.title}, alle anzeigen`}
              >
                <Text style={styles.sectionHead}>{section.title}</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.text3} />
              </Druck>
            )}
            <View style={styles.karte}>
              {section.id === 'hilfe' && <ModerationEintrag />}
              {punkte.map((item, nr) => {
                const rechts = item.aktion === 'nachrichtenfrist'
                  ? fristAnzeigen(einstellungen)
                  : item.sichtbar === 'nutzerstatus'
                  ? Sichtbarkeit.nutzerstatusZeile(wert(item), sicht(item.sichtbar).stufe, sicht(item.sichtbar).ausnahmen)
                  : item.wahl
                  ? wert(item)
                  : item.sichtbar
                  ? sichtText(item.sichtbar)
                  : item.aktion === 'entsperrcode' && bz.stand
                  ? bz.stand.eigene_art === 'eigen' ? 'Eigener Code' : 'Spenden-PIN'
                  : item.aktion === 'schriftgroesse'
                  ? schriftgroesse
                  : item.aktion === 'farbfilter'
                  ? Farbfilter.statusText(farbfilter)
                  : item.bz
                  ? bzText(item.bz)
                  : item.aktion === 'folgeanfragen'
                  ? (folgeanfragen.length > 0 ? String(folgeanfragen.length) : '')
                  : item.aktion === 'medienqualitaet'
                  ? Medienwahl.stufe(einstellungen)
                  : '';
                const schalterAn = item.toggle
                  ? item.toggle === 'theme'
                    ? isDark
                    : item.toggle === 'bildschirmsperre'
                      ? sperreLokal === 'an' || schalter('bildschirmsperre')
                      : schalter(item.toggle)
                  : false;
                const gesperrt = item.toggle === 'theme' && (themeSchreibt || einstellungen === null);
                const umlegen = (next: boolean) => {
                        if (item.toggle === 'theme') {
                          if (gesperrt) return;
                          setThemeSchreibt(true);
                          void einstellungSetzen('theme', next ? 'dark' : 'light')
                            .finally(() => setThemeSchreibt(false));
                          return;
                        }
                        if (item.toggle === KONTAKTE_SCHLUESSEL) {
                          if (!supabase) return;
                          void (async () => {
                            if (next) {
                              const a = await kontakteErlauben(supabase);
                              if (!a.ok) return onNotice(a.meldung);
                              await einstellungSetzen(KONTAKTE_SCHLUESSEL, 'an');
                              onNotice('Kontakte abgeglichen');
                            } else {
                              const weg = await kontakteEntfernen(supabase);
                              await einstellungSetzen(KONTAKTE_SCHLUESSEL, 'aus');
                              onNotice(weg ? 'Abgeglichene Nummern gelöscht' : 'Löschen hat nicht geklappt');
                            }
                          })();
                          return;
                        }
                        /*
                         * Kasten 4.7: Einschalten nur, wenn dieses Gerät prüfen
                         * kann und die Prüfung einmal klappt — sonst sperrte
                         * man sich mit einem Schalter aus, den man nicht testet.
                         */
                        if (item.toggle === 'bildschirmsperre') {
                          // Browser: nur der Stand, Schalten geht in der App (Paket B Teil 2, wie alte Website).
                          if (Platform.OS === 'web') return onNotice('Die Bildschirmsperre stellst du in der App ein — dort fragt sie Face ID oder deinen Gerätecode.');
                          /*
                           * R2 (Befunde 2, 3): gilt je Gerät. Ein- UND Ausschalten
                           * nur nach Gerätecode; auf dem Gerät gespeichert wird erst
                           * nach bestätigter Wirkung (Konto geschrieben).
                           */
                          void (async () => {
                            if (next && !(await sperreMoeglich())) {
                              return onNotice('Auf diesem Gerät ist kein Gerätecode eingerichtet — die Sperre hätte nichts zu prüfen.');
                            }
                            const r = await entsperrenFragen(next ? 'Bildschirmsperre einschalten' : 'Bildschirmsperre ausschalten');
                            if (!r.ok) return r.fehler ? onNotice(r.fehler) : undefined;
                            // R3 Befund 4: Erfolg erst melden, wenn auch dieses Gerät gespeichert hat.
                            if (!next && user?.id) {
                              const lokalOk = await sperreLokalSetzen(user.id, false).then(() => true, () => false);
                              if (!lokalOk) return onNotice('Auf diesem Gerät ließ sich die Sperre nicht ausschalten. Versuch es noch einmal.');
                            }
                            if (!(await einstellungSetzen('bildschirmsperre', next ? 'an' : 'aus'))) return;
                            if (next && user?.id) {
                              const lokalOk = await sperreLokalSetzen(user.id, true).then(() => true, () => false);
                              if (!lokalOk) return onNotice('Bildschirmsperre im Konto an — auf diesem Gerät gilt sie über das Konto.');
                            }
                            onNotice(next ? 'Bildschirmsperre an' : 'Bildschirmsperre aus');
                          })();
                          return;
                        }
                        /*
                         * Kasten 6.7 (E16-6): beim Wechsel auf öffentlich nimmt
                         * die Datenbank alle offenen Folgeanfragen an
                         * (folgeanfragen_bei_oeffentlich, Schema 150) — die
                         * Liste hier leert sich mit.
                         */
                        if (item.toggle === 'videoPrivate' || item.toggle === 'commPrivate') {
                          setPrivatSofort(next);
                          void einstellungSetzen(item.toggle, next ? 'an' : 'aus').then(async (ok) => {
                            if (!ok) return setPrivatSofort(null);
                            if (!next) folgeanfragenAlleAngenommen();
                            onNotice(next ? 'Profil ist jetzt privat' : 'Profil ist jetzt öffentlich');
                            // profiles.privat neu lesen, dann gilt wieder der wirksame Wert.
                            await neuLaden().catch(() => {});
                            setPrivatSofort(null);
                          });
                          return;
                        }
                        // 'an'/'aus' statt true/false: der Wert ist Text in
                        // der Datenbank, und beide Seiten schreiben dasselbe.
                        void einstellungSetzen(item.toggle as string, next ? 'an' : 'aus');
                };
                return (
                  <Druck
                    key={`${section.id}-${item.label}`}
                  testID={`einstellung-${section.id}-${item.toggle ?? item.label}`}
                    style={({ pressed }) => [styles.item, pressed && styles.itemGedrueckt]}
                    onPress={() => {
                      if (item.toggle) return umlegen(!schalterAn);
                      setBlattThema(section.title);
                      if (item.sichtbar) return setSichtOffen(item);
                      if (item.bz) return setBzOffen(item.bz);
                      oeffne(item, section.title);
                    }}
                    disabled={gesperrt}
                    accessibilityRole={item.toggle ? 'switch' : 'button'}
                    accessibilityState={item.toggle ? { checked: schalterAn, disabled: gesperrt } : undefined}
                    accessibilityLabel={rechts ? `${item.label}, ${rechts}` : item.label}
                  >
                    <View style={[styles.iconKachel, item.gefahr && styles.iconKachelGefahr]}>
                      <Ionicons name={item.icon} size={17} color={item.gefahr ? colors.danger : colors.brand} />
                    </View>
                    <View style={[styles.itemInnen, nr < punkte.length - 1 && styles.itemTrenner]}>
                      <View style={styles.itemLabelReihe}>
                        <Text style={[styles.itemLabel, item.gefahr && styles.danger]} numberOfLines={2}>
                          {item.label}
                        </Text>
                        {!!item.erklaerung && (
                          <Druck
                            onPress={() => {
                              setBlattThema(section.title);
                              setErklaerung({ titel: item.label, text: item.erklaerung! });
                            }}
                            hitSlop={10}
                            style={styles.infoI}
                            accessibilityRole="button"
                            accessibilityLabel={`Was bedeutet ${item.label}?`}
                            testID={`info-${item.toggle ?? item.label}`}
                          >
                            <Ionicons name="information-circle-outline" size={18} color={colors.text3} />
                          </Druck>
                        )}
                      </View>
                      {item.toggle ? (
                        <Schalter
                          value={schalterAn}
                          onValueChange={umlegen}
                          disabled={gesperrt}
                          accessibilityLabel={item.label}
                        />
                      ) : (
                        <>
                          {!!rechts && (
                            <Text style={styles.itemValue} numberOfLines={2}>
                              {rechts}
                            </Text>
                          )}
                          <Ionicons name="chevron-forward" size={17} color={colors.text3} />
                        </>
                      )}
                    </View>
                  </Druck>
                );
              })}
            </View>
          </View>
          );
        })}

        {/*
          Einstellungen 16.11., Q79 (Kasten 1.3): „Abmelden“ stand direkt unter
          Communitys und las sich wie ein Teil davon. Jetzt ein eigener Block
          mit Satz dazu — es betrifft das ganze Konto auf diesem Gerät.
        */}
        {!nur && (
          <View style={styles.abmeldenBlock}>
            <Text style={styles.sectionHeadFrei}>Konto auf diesem Gerät</Text>
            <View style={styles.karte}>
              <Druck
                style={({ pressed }) => [styles.item, pressed && styles.itemGedrueckt]}
                onPress={onLogout}
                testID="einstellungen-abmelden"
                accessibilityRole="button"
                accessibilityLabel="Abmelden"
              >
                <View style={[styles.iconKachel, styles.iconKachelGefahr]}>
                  <Ionicons name="log-out-outline" size={17} color={colors.danger} />
                </View>
                <View style={styles.itemInnen}>
                  <Text style={[styles.itemLabel, styles.danger]}>Abmelden</Text>
                </View>
              </Druck>
            </View>
            <Text style={styles.fussText}>
              Meldet nur dieses Konto ab. Weitere Konten auf diesem Gerät bleiben angemeldet.
            </Text>
          </View>
        )}
      </ScrollView>

      {/*
        * Sichtbarkeit in vier Stufen mit Ausnahmeliste. Die Aenderung geht
        * sofort in die Datenbank; scheitert sie, stellt useAktionen den
        * alten Stand wieder her und sagt warum.
        */}
      {sichtOffen?.sichtbar && (
        <SichtbarkeitSheet
          visible
          titel={sichtOffen.label}
          bereich={sichtOffen.sichtbar}
          stufe={sicht(sichtOffen.sichtbar).stufe}
          erlaubt={sicht(sichtOffen.sichtbar).erlaubt}
          gesperrt={sicht(sichtOffen.sichtbar).gesperrt}
          onStufe={async (stufe) => {
            await aktionen.sichtbarkeit(sichtOffen.sichtbar!, stufe, () => {});
            await neuLaden();
          }}
          onAusnahme={async (userId, liste) => {
            await aktionen.sichtbarkeitAusnahme(sichtOffen.sichtbar!, userId, liste, () => {});
            await neuLaden();
          }}
          // Follower/Gefolgte zusätzlich zu den Kontakten: bei Likes und beim Profil (Videos/Communitys).
          weitere={sichtOffen.sichtbar === 'ptt'
            ? Object.keys(alleNutzer).filter((id) => id !== 'me' && id !== ichId)
            : ['likes', 'profilbild_profil', 'info_profil', 'nutzerstatus'].includes(sichtOffen.sichtbar)
              ? folgeLeute ?? []
              : undefined}
          status={sichtOffen.sichtbar === 'nutzerstatus' ? {
            wert: wert(sichtOffen),
            optionen: STATUS,
            onWahl: async (wahl) => { await einstellungSetzen('nutzerstatus', wahl); },
          } : undefined}
          onClose={() => setSichtOffen(null)}
        />
      )}

      <FeedLenkenSheet visible={lenkenOffen} onClose={() => setLenkenOffen(false)} />
      {rechtstext && <RechtstextSheet id={rechtstext} onClose={() => setRechtstext(null)} />}
      {hilfeOffen && <HilfebereichSheet onClose={() => setHilfeOffen(false)} />}
      <MeldenSheet ziel={problemOffen ? { art: 'problem' } : null} onClose={() => setProblemOffen(false)} />
      <KontoLoeschenSheet
        visible={kontoLoeschenOffen}
        onClose={() => setKontoLoeschenOffen(false)}
        onDatenauskunft={() => datenauskunft(true)}
        onGeloescht={() => onNotice('Dein Konto ist gelöscht.')}
      />
      {datenexport && datenexport.konto === user?.id && (
        <DatenexportSheet key={`datenexport-${datenexport.konto}`} onClose={() => {
          setDatenexport(null);
          if (datenexport.vonKontoLoeschen) setKontoLoeschenOffen(true);
        }} />
      )}
      {kontostatus && <KontostatusSheet ansicht={kontostatus} onClose={() => setKontostatus(null)} />}
      {farbfilterOffen && (
        <FarbfilterSheet onClose={() => setFarbfilterOffen(false)} onNotice={onNotice} />
      )}
      {schriftgroesseOffen && <SchriftgroesseSheet onClose={() => setSchriftgroesseOffen(false)} />}
      {bzOffen && <BildschirmzeitSheet ansicht={bzOffen} onClose={() => setBzOffen(null)} />}
      {geheimnis && <SicherheitscodeSheet art={geheimnis} onClose={() => setGeheimnis(null)} onNotice={onNotice} />}
      {zweiFaktorOffen && <ZweiFaktorSheet onClose={() => setZweiFaktorOffen(false)} />}
      {geraeteOffen && <GeraeteSheet onClose={() => setGeraeteOffen(false)} />}
      {folgeanfragenOffen && <FolgeanfragenSheet onClose={() => setFolgeanfragenOffen(false)} />}
      {medienBlatt === 'autodownload' && <AutoDownloadSheet onClose={() => setMedienBlatt(null)} />}
      {medienBlatt === 'medienqualitaet' && <MedienqualitaetSheet onClose={() => setMedienBlatt(null)} />}
      {medienBlatt === 'speicher' && <SpeicherSheet onClose={() => setMedienBlatt(null)} />}
      {erklaerung && (
        <EinstellungSheet titel={erklaerung.titel} info={erklaerung.text} onClose={() => setErklaerung(null)} />
      )}

      {offen?.eingabe && (
        <FormularSheet
          visible
          title={offen.label}
          felder={offen.eingabe}
          knopf="Speichern"
          onClose={() => setOffen(null)}
          onSubmit={(werte) => {
            const fehler = offen.pruefen?.(werte);
            if (fehler) return fehler;
            /*
             * Die Altersangabe geht wirklich in die Datenbank. Vorher stand
             * hier ein Formular, an dem gar nichts hing: man trug einen
             * Erziehungsberechtigten ein und es passierte nichts.
             *
             * Das Ergebnis wird nicht abgewartet, weil das Blatt sonst
             * haengen bliebe — die Meldung kommt hinterher, und bei einem
             * Fehler (unbekannter Nutzername, unglaubwuerdiges Datum) nennt
             * sie den Grund.
             */
            if (offen.aktion === 'alter') {
              void (async () => {
                const ergebnis = await aktionen.altersangabe(
                  werte.geburtsdatum?.trim() ?? '',
                  werte.guardian?.trim() || undefined
                );
                if (!ergebnis) return;
                await neuLaden();
                onNotice(
                  ergebnis.brauchtFreigabe
                    ? `${ergebnis.alter} Jahre — die Freigabe ist angefragt`
                    : `${ergebnis.alter} Jahre — keine Freigabe nötig`
                );
              })();
              setOffen(null);
              return null;
            }

            /*
             * Die Telefonnummer wirklich speichern — in `profiles.phone`,
             * woraus die Kontaktinfo im Profil liest. Der Grund eines
             * Fehlschlags wird durchgereicht: "zu kurz" und "gehört schon zu
             * einem anderen Konto" verlangen Verschiedenes vom Nutzer.
             */
            if (offen.aktion === 'telefon') {
              void (async () => {
                const ergebnis = await aktionen.telefon(werte.nummer ?? '');
                onNotice(ergebnis.ok ? `Telefonnummer gespeichert: ${ergebnis.wert}` : ergebnis.wert);
              })();
              setOffen(null);
              return null;
            }

            // Entsperrcode und Passwort: seit Kasten 4 eigene Blätter (SicherheitscodeSheet).
            onNotice(offen.fertig ?? 'Gespeichert');
            return null;
          }}
          onNotice={onNotice}
        />
      )}

      {sicherungOffen && user && <ChatSicherungSheet key={user.id} chats={alleChats} onClose={() => setSicherungOffen(false)} />}
      {fristOffen && <NachrichtenfristSheet onClose={() => setFristOffen(false)} />}
      {chatHintergrundOffen && <ChatHintergrundSheet onClose={() => setChatHintergrundOffen(false)} />}

      {offen?.liste === 'blockiert' && (
        <BlockierteListeSheet
          titel={offen.label}
          bereich={offen.listeBereich ?? null}
          onClose={() => setOffen(null)}
          onNotice={onNotice}
        />
      )}

      {offen?.stummliste && (
        <StummlisteSheet titel={offen.label} art={offen.stummliste} onClose={() => setOffen(null)} onNotice={onNotice} />
      )}

      {offen?.liste === 'insights' && <InhaltsInsightsSheet key={`insights-${ichId}`} onClose={() => setOffen(null)} />}

      {offen && offen.liste !== 'insights' && !offen.stummliste && offen.aktion !== "engefreunde" && !offen.eingabe && offen.liste !== 'blockiert' && (
        <EinstellungSheet
          titel={offen.liste === 'archiv' && archivAuswahl ? 'Chat archivieren' : offen.label}
          wahl={offen.wahl}
          aktuell={wert(offen)}
          /*
           * Nach Runde 3 (E16-1.6): erst speichern, dann schließen. Scheitert
           * es, bleibt das Blatt offen, sagt es und die Auswahl springt zurück
           * (der EinstellungenContext dreht den Wert selbst zurück).
           */
          onWahl={(w) => {
            if (!offen.wahlKey) {
              setOffen(null);
              return onNotice(`${offen.label}: ${w}`);
            }
            setWahlFehler(null);
            void (async () => {
              const ok = await setzen(offen.wahlKey as string, w);
              if (!ok) return setWahlFehler('Das ließ sich gerade nicht speichern. Bitte versuch es noch einmal.');
              setOffen(null);
              onNotice(`${offen.label}: ${w}`);
            })();
          }}
          zeilen={offen.liste ? listeVon(offen.liste).zeilen : undefined}
          leer={offen.liste ? listeVon(offen.liste).leer : undefined}
          fehler={offen.liste === 'gefolgt' || (offen.liste === 'glocke' && glocken) ? profilMeldung : wahlFehler}
          knopf={offen.liste === 'glocke' && !glocken && profilMeldung ? 'Erneut versuchen' :
            offen.liste === 'glocke' && onProfileSuchen ? 'Weitere Profile finden' :
            offen.liste === 'gefolgt' && onProfileSuchen ? 'Neue Personen folgen' : offen.liste === 'archiv' ? (archivAuswahl ? 'Zurück zum Archiv' : 'Chat archivieren') :
            offen.liste && listeVon(offen.liste).fehler ? 'Erneut versuchen' : undefined}
          onKnopf={() =>
            offen.liste === 'glocke' && !glocken && profilMeldung ? setGlockenAbruf((n) => n + 1) :
            offen.liste === 'glocke' && onProfileSuchen ? onProfileSuchen('glocke') :
            offen.liste === 'gefolgt' && onProfileSuchen ? onProfileSuchen('gefolgt') :
            offen.liste === 'archiv' ? setArchivAuswahl(!archivAuswahl) :
            offen.liste === 'verlauf'
              ? verlaufLaden()
              : offen.liste === 'kontoanalysen'
              ? setOffen({ ...offen }) // lädt die Analysen neu (Effekt hängt an `offen`)
              : listenLaden()
          }
          info={offen.info}
          onClose={() => setOffen(null)}
        />
      )}
    </View>
    </OberthemaKontext.Provider>
  );
};

/*
 * Einstellungen 16.11., Kasten 1.1 (Henrik: „Design muss hochqualitativ
 * aussehen, grundlegend neu“). Aufbau wie die Systemeinstellungen von iOS:
 * graue Seite, weiße Karten mit runden Ecken, farbige Symbolkachel je Zeile,
 * Trennlinie erst ab dem Text. Zeilen haben eine Mindest- statt fester Höhe,
 * damit lange Beschriftungen und große Schrift umbrechen statt abzuschneiden
 * (Kasten 1.6). Gleiche Gestaltung auf der Website (.einst-* in styles.css).
 */
const styles = themenStyles((colors) => ({
  screen: { flex: 1, backgroundColor: colors.surface2 },
  head: { backgroundColor: colors.surface2, paddingBottom: spacing.sm },
  kopfZeile: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingRight: spacing.lg },
  back: { paddingLeft: spacing.md, paddingRight: spacing.xs, paddingVertical: spacing.xs },
  kopfTexte: { flex: 1, minWidth: 0, paddingLeft: spacing.xs },
  kopfTexteOhnePfeil: { paddingLeft: spacing.lg },
  kopfOber: { ...typography.overline, color: colors.text3, textTransform: 'uppercase' },
  kopfTitel: { ...typography.title, fontSize: 24, color: colors.text },
  pills: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  auslauf: { position: 'absolute', right: 0, bottom: 0, width: 28, top: 0 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pillAktiv: { backgroundColor: colors.brand, borderColor: colors.brand },
  pillText: { ...typography.small, fontWeight: '600', color: colors.text2 },
  pillTextAktiv: { color: colors.white },
  content: { paddingBottom: spacing.xxl + spacing.xl, paddingTop: spacing.sm },
  nurAbstand: { height: spacing.sm },
  sectionKopf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.lg + spacing.md,
    paddingTop: spacing.xl,
    paddingBottom: spacing.sm,
    alignSelf: 'flex-start',
  },
  sectionHead: { ...typography.overline, color: colors.text3, textTransform: 'uppercase' },
  sectionHeadFrei: {
    ...typography.overline,
    color: colors.text3,
    textTransform: 'uppercase',
    paddingHorizontal: spacing.lg + spacing.md,
    paddingBottom: spacing.sm,
  },
  karte: {
    marginHorizontal: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  konto: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.md,
  },
  kontoBody: { flex: 1, minWidth: 0 },
  kontoName: { color: colors.text, ...typography.h2 },
  kontoSub: { color: colors.text3, marginTop: 2, ...typography.preview },
  wechselBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.brandSoft,
  },
  wechselText: { color: colors.brand, ...typography.name },
  item: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.lg, minHeight: 52 },
  itemGedrueckt: { backgroundColor: colors.surface3 },
  iconKachel: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: colors.brandSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconKachelGefahr: { backgroundColor: colors.dangerSoft },
  itemInnen: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginLeft: spacing.md,
    paddingRight: spacing.lg,
    paddingVertical: 10,
  },
  itemTrenner: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  itemLabel: { flexShrink: 1, ...typography.body, color: colors.text },
  // Kasten 4.7: Beschriftung + „i“ nebeneinander, die Reihe nimmt den Platz.
  itemLabelReihe: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  infoI: { padding: 2 },
  itemValue: { ...typography.preview, color: colors.text3, maxWidth: '45%', textAlign: 'right' },
  danger: { color: colors.danger },
  abmeldenBlock: { marginTop: spacing.xxl },
  fussText: {
    ...typography.small,
    fontWeight: '400',
    color: colors.text3,
    paddingHorizontal: spacing.lg + spacing.md,
    paddingTop: spacing.sm,
  },
}));
