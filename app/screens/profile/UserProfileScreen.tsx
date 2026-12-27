import { Profilbanner } from '../../components/Profilbanner';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Druck } from '../../components/Druck';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Motiv } from '../../components/Motiv';
import { Avatar } from '../../components/Avatar';
import { KiLabel } from '../../components/KiLabel';
import { StoryAvatar } from '../../components/StoryAvatar';
import { EmptyState } from '../../components/EmptyState';
import { useFarbthema, colors, radius, sizes, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { NameMitPronomen, ProfilLinks } from '../../components/ProfilAngaben';
import { useAktionen } from '../../lib/useAktionen';
import { useProfil } from '../../contexts/ProfilContext';
import { ProfilOptionenSheet } from '../../components/ProfilOptionenSheet';
import { useKachelHoehe } from '../../lib/raster';
import { compactNumber } from '../../lib/zahlen';
import { useSupabase } from '../../contexts/SupabaseContext';
import { useKiKonto } from '../../lib/kiKonto';
import * as Aktion from '../../lib/aktionen';
import { ladePerson } from '../../lib/daten';
import type { Merkzettel } from '../../lib/rueckweg';
import { useScrollstelle } from '../../lib/scrollstelle';
import { GemeinsameFreunde } from '../../components/GemeinsameFreunde';
import { SpendeKarte } from '../../components/SpendeKarte';
import { SammlungOrdner } from '../../components/SammlungOrdner';
import { HighlightBetrachter } from '../../components/HighlightBetrachter';
import type { HighlightModus } from '../messenger/StoryViewerScreen';
import { Story } from '../../types';

// Ringfarbe und -stärke je Gattung — gleich in App und Website (Kasten 12.9).
const SammlungRegel = require('../../../gemeinsam/sammlungen') as typeof import('../../../gemeinsam/sammlungen');
import type { BlockBereich } from '../../../gemeinsam/blockieren';
const BlockRegel = require('../../../gemeinsam/blockieren') as typeof import('../../../gemeinsam/blockieren');
// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt, privates Profil.
const FolgeRegel = require('../../../gemeinsam/folgen') as typeof import('../../../gemeinsam/folgen');
const RING = sizes.storyRing;
const RING_STRICH = SammlungRegel.ringstaerke(RING);
const RING_INNEN = RING - 2 * RING_STRICH - 4;

type Tab = 'grid' | 'repost' | 'tagged';


interface Props {
  userId: string;
  onBack: () => void;
  onMessage: (userId: string) => void;
  onAvatarPress?: () => void;
  /**
   * Nach dem Blockieren-Blatt (Kasten 6.4, E16-6): die Bereiche danach.
   * Die Shell nimmt die Person bei einer Messenger-Sperre aus den Kontakten.
   */
  onBlockiert?: (userId: string, bereiche: BlockBereich[]) => void;
  /**
   * Einstellungsfeedback 11.26, Kasten 6.4 (E16-6): aus welchem Bereich das
   * Profil geöffnet wurde — Videos oder Communitys. Er ist im Blockieren-
   * Blatt vorausgewählt.
   */
  bereich?: 'videos' | 'communitys';
  /** „Gemeinsame Freunde“ zeigen — nur im Bereich Videos (Henrik, 15.12.2026). */
  gemeinsameFreunde?: boolean;
  onOpenProfil?: (userId: string) => void;
  onOpenFollowers?: (userId: string) => void;
  onOpenFollowing?: (userId: string) => void;
  /**
   * Eine Kachel im Raster öffnen — der Beitrag selbst, nicht ein Hinweis
   * darauf. Siehe `kachelOeffnen` in App.tsx.
   */
  onOpenKachel?: (kachel: { id: string; kind?: string }) => void;
  onNotice: (message: string) => void;
  /** Kasten M23-1: Reiter und Scrollstelle fürs Zurückkommen. */
  merk?: Merkzettel;
}

export const UserProfileScreen = ({ userId, onBack, onMessage, onAvatarPress, onBlockiert, bereich = 'videos', gemeinsameFreunde = false, onOpenProfil, onOpenFollowers, onOpenFollowing, onOpenKachel, onNotice, merk }: Props) => {
  useFarbthema();
  const scrollstelle = useScrollstelle(merk);
  const { profile: alleProfile, users: alleNutzer, ichId, personMerken, contacts, chats } = useDaten();
  const kachelHoehe = useKachelHoehe();
  const { istStumm, istBlockiert, blockiertBereiche, folgeZustand, folgenUmschalten } = useProfil();
  /*
   * Kasten 6.4 (E16-6): „Nachricht" öffnet den Messenger-Chat, wenn es einen
   * Kontakt oder Chat gibt, sonst den Community-Chat (bereichFuer in
   * App.tsx). Gesperrt ist er, wenn die Person in genau diesem Bereich
   * blockiert ist.
   */
  const chatBereich: BlockBereich =
    contacts.some((c) => c.id === userId) || chats.some((c) => !c.isGroup && c.userId === userId) ? 'messenger' : 'communitys';
  const nachrichtGesperrt = istBlockiert(userId, chatBereich);
  const hierBlockiert = istBlockiert(userId, bereich) || nachrichtGesperrt;
  const [optionenOffen, setOptionenOffen] = useState(false);
  const { supabase } = useSupabase();
  const [banner, setBanner] = useState<{ profil: string; betrachter: string; wahl: string } | null>(null);
  useEffect(() => {
    if (!supabase || !ichId || bereich !== 'videos' || hierBlockiert) return;
    let aktiv = true;
    supabase.rpc('videos_profilbanner', { profil: userId }).then(({ data, error }) => {
      if (aktiv) setBanner(!error && typeof data === 'string' ? { profil: userId, betrachter: ichId, wahl: data } : null);
    });
    return () => { aktiv = false; };
  }, [supabase, ichId, userId, bereich, hierBlockiert]);

  /*
   * Codex-Fund 05.11.2026: useDaten kennt nur die ersten 500 Profile
   * (ladeNutzer). Ein Datenbanktreffer der Suche oder ein Mitglied außerhalb
   * davon zeigte deshalb „Profil nicht verfügbar". Fehlt die Person im
   * Bestand, wird sie hier einmal per ID nachgeladen (ladePerson, dieselben
   * Spalten und RLS wie der Bestand). Laden und Fehler sind getrennte
   * Zustände: nach einem Fehler oder „gibt es nicht" wird NICHT erneut
   * geladen — sonst liefe bei jedem Zeichnen eine neue Abfrage.
   */
  const [nachgeladen, setNachgeladen] = useState<{
    id: string;
    stand: 'laedt' | 'da' | 'fehlt' | 'fehler';
    eintrag?: Awaited<ReturnType<typeof ladePerson>>;
  } | null>(null);
  const imBestand = Boolean(alleNutzer[userId] && alleProfile[userId]);

  useEffect(() => {
    if (imBestand || !supabase || !ichId) return;
    if (nachgeladen?.id === userId) return; // schon geladen, lädt oder gescheitert
    let abgebrochen = false;
    setNachgeladen({ id: userId, stand: 'laedt' });
    ladePerson(supabase, ichId, userId)
      .then((eintrag) => {
        if (abgebrochen) return;
        setNachgeladen({ id: userId, stand: eintrag ? 'da' : 'fehlt', eintrag });
        // Codex-Fund Runde 2: in den gemeinsamen Bestand, damit Optionen
        // (Blockieren/Melden), Follower und Gefolgt die Person auch finden.
        if (eintrag) personMerken(eintrag, ichId);
      })
      .catch((e) => {
        console.error('Profil nachladen fehlgeschlagen:', e?.message ?? e);
        if (!abgebrochen) setNachgeladen({ id: userId, stand: 'fehler' });
      });
    return () => {
      abgebrochen = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imBestand, supabase, ichId, userId]);

  const eigenGeladen = nachgeladen?.id === userId ? nachgeladen : null;
  const person = alleNutzer[userId] ?? eigenGeladen?.eintrag?.user;
  const bestandProfil = alleProfile[userId] ?? eigenGeladen?.eintrag?.profile;
  const [profile, setProfile] = useState(bestandProfil);
  const kiKonto = useKiKonto(userId, profile?.posts);
  const [tab, setTab] = useState<Tab>((merk?.tab as Tab | undefined) ?? 'grid');

  // Nachziehen, sobald das Profil aus der Datenbank da ist — und beim
  // Wechsel auf eine andere Person. Siehe HomeFeedScreen.
  useEffect(() => {
    setProfile(bestandProfil);
  }, [bestandProfil, userId]);

  /*
   * Den Aufruf vermerken — einmal je geoeffnetem Profil.
   *
   * Ohne das bleibt die Profilstatistik in den Einstellungen dauerhaft bei
   * null: sie kann nur zaehlen, was jemand aufschreibt. Das eigene Profil
   * zaehlt nicht mit, darum kuemmert sich `profilAufrufVermerken`.
   */
  /*
   * Die drei Reiter, aus der Datenbank.
   *
   * Bis zum 03.09.2026 stand im ersten Reiter eine Konstante mit zwoelf
   * Kacheln — bei jedem Menschen dieselben zwoelf, ob er nun drei Beitraege
   * hatte oder gar keinen. Direkt darueber stand die echte Zahl aus
   * `profile_zahlen`; die Anzeige widersprach sich also selbst. Die beiden
   * anderen Reiter waren fest leer, obwohl es `reposts` und `post_tags`
   * inzwischen gibt.
   *
   * Geladen wird erst beim Oeffnen des jeweiligen Reiters: das Raster sieht
   * jeder sofort, Reposts und Markierungen sieht kaum jemand an.
   */
  const [kacheln, setKacheln] = useState<Record<Tab, Aktion.Rasterkachel[] | null>>({
    grid: null,
    repost: null,
    tagged: null,
  });

  /*
   * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): ein privates Profil zeigt
   * Beiträge, Reposts und Highlights nur angenommenen Followern — die
   * Datenbank liefert sie anderen gar nicht (privat_nur_follower, Schema
   * 150). Statt eines leeren Rasters steht dann ein Hinweis. Der Zustand
   * kommt aus ProfilContext (follows.angenommen), nicht aus diesem Bildschirm.
   */
  const zustand = folgeZustand(userId);
  const inhaltSichtbar = FolgeRegel.inhaltSichtbar(
    (alleNutzer[userId] ?? eigenGeladen?.eintrag?.user)?.privat,
    userId === ichId,
    zustand
  );

  // Neu laden, sobald sich die Person oder die Sichtbarkeit ändert — etwa
  // wenn die Folgeanfrage angenommen ist.
  useEffect(() => {
    setKacheln({ grid: null, repost: null, tagged: null });
  }, [userId, inhaltSichtbar]);

  useEffect(() => {
    if (!supabase || !inhaltSichtbar || kacheln[tab] !== null) return;
    let abgebrochen = false;
    const holen =
      tab === 'grid'
        ? Aktion.beitraegeVon
        : tab === 'repost'
          ? Aktion.repostsVon
          : Aktion.markierteBeitraege;
    holen(supabase, userId)
      .then((liste) => {
        if (!abgebrochen) setKacheln((vorher) => ({ ...vorher, [tab]: liste }));
      })
      .catch((e) => console.error('Profilraster laden fehlgeschlagen:', e?.message ?? e));
    return () => {
      abgebrochen = true;
    };
  }, [supabase, userId, tab, kacheln, inhaltSichtbar]);

  /*
   * "Nachrichten senden deaktivieren" — Sichtbarkeitsbereich `dm`.
   *
   * Gefragt wird, bevor der Knopf dasteht. Dasselbe Argument wie bei
   * "Auf dem Geraet sichern" in StoryOptionenSheet: ein Knopf, der beim
   * Antippen "darfst du nicht" sagt, ist die schlechtere Antwort als einer,
   * der von vornherein gesperrt ist und den Grund danebenschreibt.
   *
   * Anfangswert `true` — sonst blitzt der Knopf bei jedem Profil kurz
   * gesperrt auf, waehrend die Antwort noch unterwegs ist. Schreiben kann
   * ohnehin nur, wen die Datenbank laesst (Schema 22).
   */
  const [darfSchreiben, setDarfSchreiben] = useState(true);

  useEffect(() => {
    if (!supabase || !ichId || userId === ichId) return;
    let abgebrochen = false;
    Aktion.darfAngeschriebenWerden(supabase, userId, ichId)
      .then((erlaubt) => {
        if (!abgebrochen) setDarfSchreiben(erlaubt);
      })
      .catch(() => setDarfSchreiben(false));
    return () => {
      abgebrochen = true;
    };
  }, [supabase, ichId, userId]);

  /*
   * Playlists und Highlights mit ihren Titelbildern (Kasten 12.7–12.9).
   *
   * Bis hierher standen im fremden Profil nur die Highlight-NAMEN aus
   * `profiles.highlights`, jeder Kreis mit demselben Platzhalter und grauem
   * Rand; Playlists fehlten ganz. Die Website zeigt dieselbe Person mit
   * Bildern (/api/sammlungen?user=…). Jetzt dieselbe Quelle wie das eigene
   * Profil; kommt die Abfrage nicht durch, bleiben die Namen als Rückfall.
   */
  const [sammlungen, setSammlungen] = useState<Aktion.Sammlung[] | null>(null);
  useEffect(() => {
    setSammlungen(null);
    if (!supabase || !person || !inhaltSichtbar) return;
    let abgebrochen = false;
    Promise.all([Aktion.sammlungenVon(supabase, userId, 'playlist'), Aktion.sammlungenVon(supabase, userId, 'highlight')])
      .then(([pl, hl]) => {
        if (!abgebrochen) setSammlungen([...pl, ...hl]);
      })
      .catch(() => undefined);
    return () => {
      abgebrochen = true;
    };
    // Codex-Fund Runde 2: an der Person hängend. Beim Nachladen fehlt sie im
    // ersten Durchlauf; nur mit [supabase, userId] liefe der Effekt danach
    // nie wieder, Playlists fehlten und Highlights blieben ohne ID.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase, userId, person?.id, inhaltSichtbar]);

  /*
   * Kasten 17.1/17.2: eine Sammlung im FREMDEN Profil öffnen.
   *
   * Bis zum 01.10.2026 antwortete ein Tipp hier mit einem Hinweis
   * („Playlist „Gaming"") — der Kreis sah aus wie eine Tür und war eine
   * Wand. Jetzt wie im eigenen Profil: die Playlist als Ordner, das
   * Highlight im Story-Betrachter. Ohne Löschen und ohne Titelbild — das
   * darf nur der Besitzer, und die Datenbank (sammlungen_aendern,
   * Schema 46) ließe es ohnehin nicht zu.
   *
   * Lesen dürfen es alle Angemeldeten (sammlungen_lesen); welcher Beitrag
   * und welche Story davon sichtbar sind, entscheiden die Regeln von posts
   * und stories — eine Story im Highlight nur mit sichtbar_fuer (Schema 48).
   */
  const [ordner, setOrdner] = useState<{ sammlung: Aktion.Sammlung; kacheln: Aktion.Rasterkachel[] } | null>(null);
  const [highlightOffen, setHighlightOffen] = useState<{
    storys: Story[];
    start?: string;
    highlight: HighlightModus;
  } | null>(null);
  const [sammlungLaedt, setSammlungLaedt] = useState(false);

  const sammlungOeffnen = async (s: Aktion.Sammlung) => {
    if (!s.id || !supabase) return onNotice(`„${s.name}" lässt sich gerade nicht öffnen`);
    if (sammlungLaedt) return;
    setSammlungLaedt(true);
    try {
      if (s.art === 'playlist') {
        setOrdner({ sammlung: s, kacheln: await Aktion.sammlungInhalt(supabase, s.id) });
        return;
      }
      const storys = await Aktion.highlightStorys(supabase, s.id, ichId);
      // Leer heißt hier auch: nichts davon darfst du sehen. Welches von
      // beiden, sagt der Hinweis absichtlich nicht.
      if (!storys.length) return onNotice(`In „${s.name}" ist gerade nichts zu sehen`);
      setHighlightOffen({ storys, highlight: { name: s.name, eigen: false } });
    } catch (fehler: any) {
      onNotice(fehler?.message ?? 'Das ließ sich nicht laden');
    } finally {
      setSammlungLaedt(false);
    }
  };

  const aktionen = useAktionen(onNotice);
  useEffect(() => {
    void aktionen.profilAufruf(userId);
    // Absichtlich nur an `userId` haengend: `aktionen` wird bei jedem
    // Zeichnen neu gebaut, und dann zaehlte ein Scrollen als Aufruf.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  if (!person || !profile) {
    // Ohne Verbindung lädt nichts — dann gleich der Leertext, kein ewiger Kreisel.
    const laedt = !imBestand && !!supabase && !!ichId && (!eigenGeladen || eigenGeladen.stand === 'laedt');
    // Mit Zurück-Knopf — ohne ihn war „Profil nicht verfügbar" eine Sackgasse.
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Druck style={styles.back} onPress={onBack} hitSlop={6} accessibilityLabel="Zurück">
            <Ionicons name="arrow-back" size={22} color={colors.text} />
          </Druck>
          <View style={{ width: 22 }} />
        </View>
        {laedt ? (
          <View style={styles.laden}>
            <ActivityIndicator color={colors.text3} />
          </View>
        ) : (
          <EmptyState
            icon="person-outline"
            title="Profil nicht verfügbar"
            text={eigenGeladen?.stand === 'fehler' ? 'Das Profil ließ sich gerade nicht laden.' : undefined}
          />
        )}
      </SafeAreaView>
    );
  }

  /*
   * Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Henrik — „…nicht nur ein
   * Button im Frontend“. Hier drehte der Knopf bis zum 03.12.2026 nur den
   * Zustand dieses Bildschirms um und zählte den Follower hoch; in `follows`
   * landete nichts. Jetzt derselbe Weg wie im Feed (ProfilContext schreibt,
   * liest `angenommen` zurück und meldet). Gezählt wird nur ein angenommenes
   * Folgen — eine offene Anfrage ist noch kein Follower.
   */
  const toggleFollow = () => {
    folgenUmschalten(userId, onNotice);
  };
  const warGefolgt = Boolean(bestandProfil?.isFollowing);
  const istGefolgt = zustand === 'gefolgt';
  const followerZahl = profile.followers + (istGefolgt && !warGefolgt ? 1 : !istGefolgt && warGefolgt ? -1 : 0);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Druck style={styles.back} onPress={onBack} hitSlop={6} accessibilityRole="button" accessibilityLabel="Zurück">
          <Ionicons name="arrow-back" size={22} color={colors.text} />
        </Druck>
        <Text style={styles.handle}>{person.handle}</Text>
        <Druck onPress={() => setOptionenOffen(true)} hitSlop={6} accessibilityLabel="Profiloptionen">
          <Ionicons name="information-circle-outline" size={22} color={colors.text2} />
        </Druck>
      </View>

      <ScrollView {...scrollstelle}>
        {bereich === 'videos' && !hierBlockiert && inhaltSichtbar && banner?.profil === userId && banner.betrachter === ichId && (
          <Profilbanner wahl={banner.wahl} bild={person.bildProfil !== false ? person.avatar : null} />
        )}
        <View style={styles.top}>
          {/* Kasten 11.1: vorher ein fester Markenring, der IMMER dastand —
              auch ohne Story. Jetzt der echte Ring; mit Story öffnet das Bild
              die Story, ohne das große Profilbild. */}
          <StoryAvatar
            id={userId}
            name={person.name}
            size={94}
            bereich="videos"
            onPressOhneStory={() => onAvatarPress?.()}
          />
          <View style={styles.stats}>
            {[
              { value: profile.posts, label: 'Beiträge' },
              { value: followerZahl, label: 'Follower' },
              { value: profile.following, label: 'Gefolgt' },
            ].map((stat) => (
              <Druck key={stat.label} style={styles.stat} onPress={() => {
                if (stat.label === 'Follower') onOpenFollowers?.(userId);
                else if (stat.label === 'Gefolgt') onOpenFollowing?.(userId);
                else onNotice(stat.label);
              }}>
                <Text style={styles.statValue}>{compactNumber(stat.value)}</Text>
                <Text style={styles.statLabel}>{stat.label}</Text>
              </Druck>
            ))}
          </View>
        </View>

        <View style={styles.about}>
          {/* Kasten 1.3h: Pronomen und Links wie im eigenen Profil. */}
          <NameMitPronomen name={person.name} pronomen={profile.pronomen} style={styles.name} />
          {/* G15-5: Kontolabel ab 3 KI-Beiträgen in 30 Tagen (ki_konten, Schema 171). */}
          {kiKonto && <KiLabel art="konto" style={{ marginTop: 4, marginBottom: 2 }} />}
          <Text style={styles.bio}>{profile.bio}</Text>
          {/*
            Henrik: "Links in Profilbeschreibungen muessen anklickbar sein."
            Im eigenen Profil und auf der Website ging der Link laengst auf;
            hier, auf einem fremden Profil, blendete er bis zum 02.09.2026 nur
            seine eigene Adresse als Hinweis ein.
          */}
          <ProfilLinks links={profile.links ?? (profile.link ? [{ url: profile.link, titel: '' }] : [])} onNotice={onNotice} />
        </View>

        {gemeinsameFreunde && !hierBlockiert && inhaltSichtbar && userId !== ichId ? (
          <GemeinsameFreunde key={userId} userId={userId} name={person.name} onOpenProfil={onOpenProfil} />
        ) : null}

        {hierBlockiert ? (
          <View style={styles.hinweis}>
            <Ionicons name="ban-outline" size={17} color={colors.text2} />
            <Text style={styles.hinweisText}>
              {person.name} ist blockiert ({BlockRegel.namen(blockiertBereiche(userId))}).
              {nachrichtGesperrt ? ' Ihr könnt euch keine Nachrichten schreiben.' : ''}
            </Text>
          </View>
        ) : !darfSchreiben ? (
          /*
            Der dritte Grund, aus dem hier kein Chat zustande kommt — und der
            einzige, der nicht von mir ausgeht: die Person hat "Nachrichten
            senden" fuer mich abgeschaltet (Sichtbarkeitsbereich `dm`).

            Bewusst ohne Angabe, welche Stufe dahintersteckt. Ob "Niemand"
            oder "Alle bis auf dich" — das zu unterscheiden waere eine
            Auskunft ueber eine Liste, die absichtlich privat ist.
          */
          <View style={styles.hinweis}>
            <Ionicons name="chatbubble-ellipses-outline" size={17} color={colors.text2} />
            <Text style={styles.hinweisText}>
              {person.name} empfängt keine Nachrichten.
            </Text>
          </View>
        ) : istStumm(userId) ? (
          <View style={styles.hinweis}>
            <Ionicons name="volume-mute-outline" size={17} color={colors.text2} />
            <Text style={styles.hinweisText}>{person.name} ist stummgeschaltet.</Text>
          </View>
        ) : null}

        <View style={styles.buttons}>
          <Druck
            style={[styles.button, !FolgeRegel.leise(zustand) && styles.buttonPrimary]}
            onPress={toggleFollow}
            accessibilityRole="button"
            testID="profil-folgen"
          >
            <Text style={[styles.buttonText, !FolgeRegel.leise(zustand) && styles.buttonTextPrimary]}>
              {FolgeRegel.knopfText(zustand)}
            </Text>
          </Druck>
          <Druck
            style={[styles.button, (nachrichtGesperrt || !darfSchreiben) && styles.buttonAus]}
            disabled={nachrichtGesperrt || !darfSchreiben}
            onPress={() => onMessage(userId)}
          >
            <Text style={styles.buttonText}>Nachricht</Text>
          </Druck>
        </View>

        {/* Kasten 12.3: Spendenziel mit Einzelheiten, auch im fremden Profil. */}
        {!!profile.spende && (
          <SpendeKarte spende={profile.spende} empfaengerId={userId} name={person.name} onNotice={onNotice} />
        )}

        {!inhaltSichtbar ? (
          <View style={styles.privat} testID="profil-privat">
            <Ionicons name="lock-closed-outline" size={30} color={colors.text2} />
            <Text style={styles.privatText}>{FolgeRegel.HINWEIS_PRIVAT}</Text>
          </View>
        ) : (
        <>
        {(sammlungen ?? profile.highlights.map((name) => ({ id: '', art: 'highlight' as const, name, anzahl: 0, bild: null }))).length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.highlights}>
            {(sammlungen ?? profile.highlights.map((name) => ({ id: '', art: 'highlight' as const, name, anzahl: 0, bild: null }))).map((s) => (
              <Druck
                key={`${s.art}-${s.id || s.name}`}
                style={styles.highlight}
                onPress={() => void sammlungOeffnen(s)}
                accessibilityLabel={`${s.art === 'playlist' ? 'Playlist' : 'Highlight'} ${s.name}`}
                testID={`sammlung-${s.art}`}
              >
                {/*
                  Rund, Rand in der Farbe der Gattung — Prototyp: Playlist
                  #FF0A0A, Highlight #FF990A (gemeinsam/sammlungen.js).
                */}
                <View style={[styles.highlightRing, { borderColor: SammlungRegel.ringfarbe(s.art) }]}>
                  <Motiv
                    id={`${s.art.slice(0, 2)}-${s.name}`}
                    icon={s.art === 'playlist' ? 'play' : 'image-outline'}
                    iconSize={18}
                    bild={s.bild ?? undefined}
                    style={styles.highlightInner}
                  />
                </View>
                <Text style={styles.highlightLabel} numberOfLines={1}>
                  {s.name}
                </Text>
              </Druck>
            ))}
          </ScrollView>
        )}

        <View style={styles.tabs}>
          {([
            { key: 'grid', icon: 'grid-outline' },
            { key: 'repost', icon: 'repeat' },
            { key: 'tagged', icon: 'person-outline' },
          ] as { key: Tab; icon: React.ComponentProps<typeof Ionicons>['name'] }[]).map((item) => (
            <Druck
              key={item.key}
              style={[styles.tab, tab === item.key && styles.tabActive]}
              onPress={() => {
                if (merk) merk.tab = item.key;
                setTab(item.key);
              }}
            >
              <Ionicons
                name={item.icon}
                size={22}
                color={tab === item.key ? colors.text : colors.text3}
              />
            </Druck>
          ))}
        </View>

        {(kacheln[tab] ?? []).length > 0 ? (
          <View style={styles.grid}>
            {(kacheln[tab] ?? []).map((eintrag) => (
              <Druck
                key={`${tab}-${eintrag.id}`}
                style={[styles.gridItem, { height: kachelHoehe }]}
                onPress={() => onOpenKachel?.(eintrag)}
                testID={`profil-kachel-${eintrag.id}`}
              >
                {/*
                  Bei einem Video steht in mediaUrl eine .mp4 — ins Raster
                  gehoert das Standbild dazu. Motiv nimmt, was da ist, und
                  zeichnet sonst die Farbflaeche.
                */}
                <Motiv
                  id={eintrag.id}
                  bild={eintrag.thumbnail ?? eintrag.mediaUrl ?? undefined}
                  icon={eintrag.kind === 'post' ? 'image-outline' : 'play-outline'}
                  iconSize={20}
                  style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
                />
                {!!eintrag.medienAnzahl&&eintrag.medienAnzahl>1&&<Text style={{position:'absolute',top:6,right:6,color:'white',backgroundColor:'#0009',borderRadius:8,padding:5}}>1/{eintrag.medienAnzahl}</Text>}
                {eintrag.kiGeneriert && <KiLabel art="kachel" />}
                {eintrag.kind !== 'post' && (
                  <View style={styles.gridBadge}>
                    <Ionicons name="play" size={13} color={colors.white} />
                  </View>
                )}
                {tab !== 'grid' && (
                  <View style={styles.gridMarke}>
                    <Ionicons name={tab === 'repost' ? 'repeat' : 'person'} size={12} color={colors.white} />
                  </View>
                )}
              </Druck>
            ))}
          </View>
        ) : (
          <EmptyState
            icon={tab === 'grid' ? 'image-outline' : tab === 'repost' ? 'repeat' : 'person-outline'}
            title={
              kacheln[tab] === null
                ? 'Wird geladen …'
                : tab === 'grid'
                  ? 'Noch keine Beiträge'
                  : tab === 'repost'
                    ? 'Keine Reposts'
                    : 'Keine Markierungen'
            }
            /*
              Bei Reposts und Markierungen sagt „nichts da" absichtlich nicht,
              ob es nichts gibt oder ob die Person es verbirgt. Ein „verborgen"
              waere selbst die Auskunft, die die Einstellung verhindern soll.
            */
            text={kacheln[tab] === null ? '' : 'Hier ist noch nichts.'}
          />
        )}
        </>
        )}
      </ScrollView>

      {/* Kasten 17.2: die Playlist als Ordner — nur ansehen, nichts verwalten. */}
      <SammlungOrdner
        offen={ordner}
        onClose={() => setOrdner(null)}
        leerText={`${person.name} hat hier noch nichts hineingelegt.`}
        onKachel={(k) => {
          setOrdner(null);
          onOpenKachel?.(k);
        }}
      />

      {/* Kasten 17.1: das Highlight im Story-Betrachter, wie bei Instagram. */}
      <HighlightBetrachter
        offen={highlightOffen}
        onClose={() => setHighlightOffen(null)}
        onNotice={onNotice}
      />

      <ProfilOptionenSheet
        visible={optionenOffen}
        userId={userId}
        onClose={() => setOptionenOffen(false)}
        onNotice={onNotice}
        onBlockiert={onBlockiert}
        bereich={bereich}
      />
    </SafeAreaView>
  );
};

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  laden: { paddingVertical: 56, alignItems: 'center' },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  back: { width: 30, alignItems: 'center' },
  handle: { flex: 1, color: colors.text, ...typography.h3 },

  top: { flexDirection: 'row', alignItems: 'center', gap: 20, paddingHorizontal: spacing.lg, paddingTop: 18, paddingBottom: 12 },
  ring: { padding: 3, borderRadius: 47, borderWidth: 2.5, borderColor: colors.brand },
  stats: { flex: 1, flexDirection: 'row', justifyContent: 'space-around' },
  stat: { alignItems: 'center', gap: 2 },
  statValue: { color: colors.text, fontSize: 17, fontWeight: '700' },
  statLabel: { color: colors.text2, ...typography.preview },

  about: { paddingHorizontal: spacing.lg, paddingBottom: 12 },
  name: { color: colors.text, fontSize: 15, fontWeight: '700' },
  bio: { marginTop: 3, color: colors.text, ...typography.message, lineHeight: 20 },

  buttons: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: 14 },
  button: {
    flex: 1,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonPrimary: { backgroundColor: colors.brand },
  buttonText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  buttonTextPrimary: { color: colors.white },

  highlights: { gap: 14, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  highlight: { width: sizes.storyRing, alignItems: 'center' },
  highlightRing: {
    width: RING,
    height: RING,
    borderRadius: RING / 2,
    borderWidth: RING_STRICH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightInner: {
    width: RING_INNEN,
    height: RING_INNEN,
    borderRadius: RING_INNEN / 2,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  highlightLabel: { marginTop: 6, color: colors.text2, fontSize: 11.5 },

  hinweis: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
  },
  hinweisText: { flex: 1, ...typography.preview, color: colors.text2 },
  buttonAus: { opacity: 0.45 },
  // Kasten 6.7 (E16-6): Hinweis statt Raster bei einem privaten Profil.
  privat: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: 36,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  privatText: { ...typography.message, color: colors.text2, textAlign: 'center', lineHeight: 20 },

  tabs: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.text },

  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  gridItem: {
    width: '33.333%',
    borderWidth: 1,
    borderColor: colors.surface,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  gridBadge: { position: 'absolute', top: 6, right: 6 },
  gridMarke: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
