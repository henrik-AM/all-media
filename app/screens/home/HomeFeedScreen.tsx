// Einstellungsfeedback 11.26, Kasten 6.7 (E16-6): Folgen/Angefragt/Gefolgt.
const FolgeRegel = require('../../../gemeinsam/folgen') as typeof import('../../../gemeinsam/folgen');
const Einzelbeitrag = require('../../../gemeinsam/einzelbeitrag') as typeof import('../../../gemeinsam/einzelbeitrag');
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Image, Pressable, StyleSheet, View } from 'react-native';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import { KiLabel } from '../../components/KiLabel';
import { Glocke } from '../../components/Glocke';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Avatar } from '../../components/Avatar';
import { StoryAvatar } from '../../components/StoryAvatar';
import { CommentSheet } from '../../components/CommentSheet';
import { BeitragOptionenSheet, OptionenBeitrag } from '../../components/BeitragOptionenSheet';
import { FeedZurueck } from '../../components/FeedZurueck';
import { Karussell } from '../../components/Karussell';
import { Motiv } from '../../components/Motiv';
import { StoryRail } from '../../components/StoryRail';
import { PersonenVorschlaege } from '../../components/PersonenVorschlaege';
import { useReposts } from '../../contexts/RepostContext';
import { useFarbthema, colors, radius, sizes, spacing, themenStyles, typography } from '../../constants/design';
import { kommentarZeile, likeZeile } from '../../lib/kommentare';
import { compactNumber } from '../../lib/zahlen';
import { haptic } from '../../lib/haptics';
import { UmfrageKarte } from '../../components/UmfrageKarte';
import { ladeUmfragen } from '../../lib/daten';
import { useSupabase } from '../../contexts/SupabaseContext';
import { Umfrage } from '../../types';
import { useDaten } from '../../contexts/DatenContext';
import { useProfil } from '../../contexts/ProfilContext';
import { useAktionen } from '../../lib/useAktionen';
import { useImpressionen } from '../../lib/useImpressionen';
import { useZielOeffnen } from '../../lib/ziele';
import type { ExplorerZiel } from '../videos/ExplorerScreen';
import { Post, Story } from '../../types';
import { useScrollstelle } from '../../lib/scrollstelle';
import type { FeedMerkzettel } from '../../lib/rueckweg';
import { MarkierterText } from '../../components/MarkierterText';

interface Props {
  stories: Story[];
  onOpenStory: (story: Story) => void;
  onOpenProfile: (userId: string) => void;
  /** Oeffnet das Teilen-Blatt mit dem Personen-Raster. */
  onShare: (post: Post) => void;
  /**
   * Kennung des Beitrags, bei dem der Feed aufgehen soll.
   *
   * Dafuer gibt es ihn: eine Kachel im Profil war bis zum 18.09.2026 nicht
   * zu oeffnen — ein Fingertipp gab nur „Beitrag: <kennung>" als Hinweis aus.
   * Ein eigener Detailbildschirm waere die zweite Stelle, an der ein Beitrag
   * gezeichnet wird, mit eigenem Herz, eigenem Kommentarblatt und eigenem
   * Teilen. Der Feed kann das alles schon; er muss nur an der richtigen
   * Stelle anfangen.
   */
  startBei?: string | null;
  einzelZiel?: string | null;
  /** Kasten M23-1: gesetzt, wenn ein einzelner Beitrag von woanders geöffnet wurde. */
  onZurueck?: () => void;
  /** Kasten M23-1: Stelle im Feed, solange ein Profil darüber offen ist. */
  merk?: FeedMerkzettel;
  /** Nachtrag 4.3: Kommentar aus einer Mitteilung — Blatt öffnet sich dort. */
  startKommentar?: { beitrag: string; kommentar: string } | null;
  /** Wird gerufen, sobald dorthin gesprungen wurde — einmal, nicht bei jedem Neubau. */
  onStartErreicht?: () => void;
  onNotice: (message: string) => void;
  /** Ort und Sound am Beitrag fuehren auf ihre Seite (lib/ziele.ts). */
  onOpenExplorer?: (ziel: ExplorerZiel) => void;
}

export const HomeFeedScreen = ({
  stories,
  onOpenStory,
  onOpenProfile,
  onShare,
  startBei,
  einzelZiel,
  onZurueck,
  merk,
  startKommentar,
  onStartErreicht,
  onNotice,
  onOpenExplorer,
}: Props) => {
  useFarbthema();
  const ziel = useZielOeffnen(onOpenExplorer, onNotice);
  const { posts: alleBeitraege, users: alleNutzer, ichId, keinInteresse, neuLaden } = useDaten();
  const { istRepostet, umschalten } = useReposts();
  // Was hier passiert, geht in die Datenbank — siehe lib/useAktionen.ts.
  const aktion = useAktionen(onNotice);
  // Und was gesehen wird, ebenfalls — siehe lib/useImpressionen.ts.
  const { sichtbarWechsel, sichtbarkeit } = useImpressionen('feed');
  const [sichtbareMedien,setSichtbareMedien]=useState<Set<string>>(new Set());
  const wechselRef=useRef(sichtbarWechsel);wechselRef.current=sichtbarWechsel;
  const merkRef=useRef(merk);merkRef.current=merk;
  const medienSichtbarWechsel=useRef((info:Parameters<typeof sichtbarWechsel>[0])=>{
    wechselRef.current(info);
    const erster=info.viewableItems[0]?.index;if(merkRef.current&&erster!=null)merkRef.current.platz=erster;
    setSichtbareMedien(new Set(info.viewableItems.filter(v=>v.isViewable).map(v=>v.item.id)));
  }).current;
  // Eigene Beitraege stehen oben - sie kommen aus dem gemeinsamen Zustand,
  // damit sie auch im Profilraster auftauchen.
  const { eigeneBeitraege, folgeZustand, folgenUmschalten } = useProfil();
  const [posts, setPosts] = useState<Post[]>(alleBeitraege);

  /*
   * Die Beitraege kommen aus der Datenbank, nicht mehr aus dem Quelltext.
   *
   * useState nimmt seinen Anfangswert nur beim allerersten Aufbau. Solange
   * die Beispieldaten fest im Code standen, waren sie da genau da. Jetzt
   * werden sie geladen — beim ersten Aufbau ist die Liste leer, und ohne
   * diesen Effekt blieb sie es fuer immer. Der Feed war dauerhaft leer,
   * obwohl die Daten Sekundenbruchteile spaeter ankamen.
   */
  useEffect(() => {
    setPosts(alleBeitraege);
  }, [alleBeitraege]);

  // Neue eigene Beitraege wandern in dieselbe Liste wie alle anderen. Sonst
  // wuerden Like, Speichern und Repost bei ihnen nichts tun - sie waeren
  // dann naemlich gar nicht im Zustand, den diese Knoepfe aendern.
  useEffect(() => {
    setPosts((prev) => {
      const neue = eigeneBeitraege.filter((p) => !prev.some((x) => x.id === p.id));
      return neue.length ? [...neue, ...prev] : prev;
    });
  }, [eigeneBeitraege]);

  /*
   * An den Beitrag springen, den das Profilraster gemeint hat.
   *
   * Erst wenn er wirklich in der Liste steht — beim ersten Aufbau ist sie
   * leer, und ein Sprung ins Leere bliebe folgenlos, ohne dass jemand es
   * merkt. `onStartErreicht` meldet zurueck, damit der Wunsch danach
   * geloescht wird: sonst spraenge der Feed bei jedem Neubau wieder dorthin,
   * und man kaeme nie mehr nach oben.
   */
  const liste = useRef<FlatList<Post>>(null);
  const { ref: _ohne, ...stelle } = useScrollstelle(merk, { liste, aus: !!startBei });
  // Ohne die Zeilen darüber wäre die Liste zu kurz für den Sprung zurück.
  const [zuerst] = useState(() => Math.max(10, (merk?.platz ?? 0) + 3));

  /*
   * "Kein Interesse" aus dem Drei-Punkte-Menue (Schema 55) faellt aus dem
   * Feed - ausser man kommt ueber genau diesen Beitrag aus dem Profil.
   */
  const sichtbarePosts = useMemo(
    () => posts.filter((p) => Einzelbeitrag.imFeed(p,einzelZiel||startBei,keinInteresse)),
    [posts, keinInteresse, startBei, einzelZiel]
  );

  useEffect(() => {
    if (!startBei) return;
    const platz = sichtbarePosts.findIndex((p) => p.id === startBei);
    if (platz < 0) return;
    // `viewPosition: 0` setzt den Beitrag an den oberen Rand — so, wie man es
    // von einer geoeffneten Kachel erwartet.
    liste.current?.scrollToIndex({ index: platz, viewPosition: 0, animated: false });
    onStartErreicht?.();
  }, [startBei, sichtbarePosts, onStartErreicht]);

  const [commentsFor, setCommentsFor] = useState<string | null>(merk?.kommentare ?? null);
  useEffect(() => { if (merk) merk.kommentare = commentsFor; }, [merk, commentsFor]);
  // Nachtrag 4.3: aus einer Mitteilung gleich ins Blatt, beim Kommentar.
  const [springeZu, setSpringeZu] = useState<string | null>(null);
  useEffect(() => {
    if (!startKommentar) return;
    setSpringeZu(startKommentar.kommentar);
    setCommentsFor(startKommentar.beitrag);
  }, [startKommentar]);
  const [optionenFuer, setOptionenFuer] = useState<OptionenBeitrag | null>(null);

  const update = (id: string, change: (post: Post) => Post) =>
    setPosts((prev) => prev.map((p) => (p.id === id ? change(p) : p)));

  /*
   * Umschalten und schreiben.
   *
   * Bis zum 01.09.2026 stand hier nur die erste Zeile: die Anzeige wechselte,
   * und das war alles. Beim naechsten Start der App war das Herz wieder grau,
   * und auf der Website tauchte das Like nie auf.
   *
   * `zurueck` stellt den alten Stand wieder her, falls das Schreiben scheitert.
   */
  const toggleLike = (post: Post) => {
    const zurueck = () =>
      update(post.id, (p) => ({ ...p, liked: post.liked, likes: post.likes }));
    update(post.id, (p) => ({ ...p, liked: !p.liked, likes: p.likes + (p.liked ? -1 : 1) }));
    aktion.like(post.id, zurueck);
  };

  /*
   * Doppeltipp auf das Bild likt — von Henrik gewuenscht, am 01.09.2026
   * nachgetragen. Er nimmt nie weg: wer versehentlich zweimal tippt, soll
   * nicht sein Like verlieren. So halten es Instagram und TikTok auch.
   *
   * Der Tipp liegt auf dem Bild und nicht auf der ganzen Karte. Auf der
   * Karte wuerde er beim Blaettern durch die Bildunterschrift ausloesen.
   */
  const letzterTipp = useRef(0);
  const [herzAuf, setHerzAuf] = useState<string | null>(null);
  const herz = useRef(new Animated.Value(0)).current;

  const bildGetippt = useCallback(
    (post: Post) => {
      const jetzt = Date.now();
      if (jetzt - letzterTipp.current >= 260) {
        letzterTipp.current = jetzt;
        return;
      }
      letzterTipp.current = 0;

      setHerzAuf(post.id);
      herz.setValue(0);
      Animated.sequence([
        Animated.spring(herz, { toValue: 1, useNativeDriver: true, friction: 4 }),
        Animated.timing(herz, { toValue: 0, duration: 260, delay: 300, useNativeDriver: true }),
      ]).start(() => setHerzAuf(null));

      haptic.impact('light');
      if (!post.liked) toggleLike(post);
    },
    // toggleLike haengt an update und aktion, beide sind stabil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [herz]
  );

  /*
   * Die Umfragen zu den Beitraegen im Feed. Sie kommen in einem Rutsch fuer
   * alle sichtbaren Beitraege — je Beitrag eine Abfrage waeren bei zwanzig
   * Karten zwanzig Anfragen beim Blaettern.
   */
  const { supabase } = useSupabase();
  const [umfragen, setUmfragen] = useState<Record<string, Umfrage>>({});

  const umfragenHolen = useCallback(async () => {
    if (!supabase || !posts.length) return;
    try {
      setUmfragen(
        await ladeUmfragen(supabase, ichId, 'post', posts.map((p) => p.id))
      );
    } catch (e: any) {
      console.error('Umfragen laden fehlgeschlagen:', e?.message ?? e);
    }
  }, [supabase, ichId, posts]);

  useEffect(() => {
    umfragenHolen();
  }, [umfragenHolen]);

  const toggleSave = (post: Post) => {
    const zurueck = () => update(post.id, (p) => ({ ...p, saved: post.saved }));
    update(post.id, (p) => ({ ...p, saved: !p.saved }));
    onNotice(post.saved ? 'Nicht mehr gespeichert' : 'Gespeichert');
    aktion.speichern(post.id, zurueck);
  };

  /*
   * Folgen haengt an der Person, nicht am Beitrag - siehe ProfilContext.
   * Vorher wurde nur dieser eine Beitrag geaendert; ein zweiter Beitrag
   * derselben Person zeigte weiter "Folgen".
   */
  const toggleFollow = (post: Post) => {
    // folgenUmschalten schreibt selbst in die Datenbank (ProfilContext) —
    // hier noch einmal zu schreiben wuerde es sofort wieder rueckgaengig
    // machen.
    // Kasten 6.7 (E16-6): die Meldung kommt, wenn die Datenbank geantwortet
    // hat — bei einem privaten Profil „Folgeanfrage gesendet".
    folgenUmschalten(post.userId, onNotice);
  };

  const toggleRepost = (post: Post) => {
    const jetztAn = umschalten('post', post.id, post.description);
    update(post.id, (p) => ({
      ...p,
      reposted: jetztAn,
      reposts: p.reposts + (jetztAn ? 1 : -1),
    }));
    onNotice(jetztAn ? 'Repostet' : 'Repost zurückgenommen');
    aktion.repost(post.id, () => {
      umschalten('post', post.id, post.description);
      update(post.id, (p) => ({ ...p, reposted: post.reposted, reposts: post.reposts }));
    });
  };

  const toggleNotify = async (post: Post) => {
    const an = await aktion.hinweis(post.id, !post.notify);
    if (an === null) return;
    setPosts((prev) => prev.map((eintrag) => eintrag.userId === post.userId ? { ...eintrag, notify: an } : eintrag));
    onNotice(an ? 'Profilglocke an' : 'Profilglocke aus');
    void neuLaden();
  };

  const renderPost = ({ item }: { item: Post }) => {
    const author = alleNutzer[item.userId];

    return (
      <View style={styles.post} testID={`beitrag-${item.id}`}>
        <View style={styles.head}>
          {/* Kasten 11.1: Story-Ring am Beitragskopf — auch am eigenen Beitrag.
              Mit Story öffnet das Bild die Story, ohne das Profil. */}
          <StoryAvatar
            id={item.userId}
            name={author?.name ?? ''}
            size={40}
            bereich="videos"
            onPressOhneStory={() => onOpenProfile(item.userId)}
          />
          <Druck style={styles.who} onPress={() => onOpenProfile(item.userId)}>
            <Text style={styles.name} numberOfLines={1}>
              {author?.name}
            </Text>
            {/* Ohne Ort steht dort nur die Musik - vorher begann die Zeile
                mit einem einsamen Mittelpunkt. */}
            <View style={styles.subRow}>
              {item.location && (
                <Druck onPress={() => ziel.ort(item.location)} hitSlop={4}>
                  <Text style={styles.sub}>{item.location}</Text>
                </Druck>
              )}
              {item.location && item.music && <Text style={styles.sub}> · </Text>}
              {item.music && (
                <Druck onPress={() => ziel.sound(item.music)} hitSlop={4}>
                  <Text style={styles.sub}>{item.music}</Text>
                </Druck>
              )}
            </View>
            {/* G15-5: KI-Label in der Vollansicht des Beitrags. */}
            {item.kiGeneriert && <KiLabel art="zeile" style={{ marginTop: 3 }} />}
          </Druck>
          {/* Am eigenen Beitrag stehen weder "Folgen" noch die Glocke. Vorher
              konnte man sich selbst folgen und sich selbst benachrichtigen
              lassen - derselbe Fehler wie bei Punkt 62, wo sich die eigene
              Community verlassen liess. */}
          {item.userId !== 'me' && (
            <>
              <Druck
                style={[styles.follow, FolgeRegel.leise(folgeZustand(item.userId)) && styles.followActive]}
                onPress={() => toggleFollow(item)}
              >
                <Text style={[styles.followText, FolgeRegel.leise(folgeZustand(item.userId)) && styles.followTextActive]}>
                  {FolgeRegel.knopfText(folgeZustand(item.userId))}
                </Text>
              </Druck>
              <Druck
                style={styles.bell}
                onPress={() => toggleNotify(item)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={item.notify ? 'Profilglocke deaktivieren' : 'Profilglocke aktivieren'}
              >
                <Glocke an={!!item.notify} grund={colors.surface} />
              </Druck>
            </>
          )}
          {/* Drei-Punkte-Menue, Vorbild TikTok (components/BeitragOptionenSheet). */}
          <Druck
            style={styles.bell}
            onPress={() =>
              setOptionenFuer({ id: item.id, userId: item.userId, mediaUri: item.mediaUri, video: /\.(mp4|mov|m4v|webm)/i.test(item.mediaUri ?? '') })
            }
            hitSlop={6}
            accessibilityLabel="Mehr" testID={`beitrag-mehr-${item.id}`}
          >
            <Ionicons name="ellipsis-horizontal" size={19} color={colors.text2} />
          </Druck>
        </View>

        {/*
          * Eine Umfrage ersetzt das Bild. Ein Beitrag hat entweder ein Motiv
          * oder eine Frage — beides uebereinander waere eine Karte, bei der
          * man nicht weiss, worauf man tippen soll.
          */}
        {umfragen[item.id] ? (
          <UmfrageKarte
            umfrage={umfragen[item.id]}
            onStimme={async (optionId) => {
              await aktion.umfrageStimmen(umfragen[item.id].id, optionId, () => {});
              umfragenHolen();
            }}
          />
        ) : (
        <Pressable style={styles.media} onPress={() => bildGetippt(item)}
          // Sonst fasst iOS das Karussell zu einem Element zusammen: „Nächstes Medium“ und „Vollbild“ wären mit VoiceOver unerreichbar.
          accessible={!item.medien?.length}>
          {item.medien?.length ? <Karussell beitrag={item} sichtbar={sichtbareMedien.has(item.id)}/> : item.mediaUri ? (
            <Image source={{ uri: item.mediaUri }} style={styles.mediaBild} />
          ) : (
            <Motiv id={item.id} bild={item.standbild ?? item.mediaUri} icon="image-outline" iconSize={38} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
          )}

          {herzAuf === item.id && (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.herz,
                {
                  opacity: herz,
                  transform: [
                    { scale: herz.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.1] }) },
                  ],
                },
              ]}
            >
              <Ionicons name="heart" size={88} color="rgba(255,255,255,0.95)" />
            </Animated.View>
          )}
        </Pressable>
        )}

        <View style={styles.actions}>
          <Druck onPress={() => toggleLike(item)} hitSlop={6} accessibilityLabel="Gefällt mir" testID={`beitrag-like-${item.id}`}>
            <Ionicons
              name={item.liked ? 'heart' : 'heart-outline'}
              size={26}
              color={item.liked ? '#FF3040' : colors.text}
            />
          </Druck>
          <Druck onPress={() => setCommentsFor(item.id)} hitSlop={6} accessibilityLabel="Kommentieren" testID={`beitrag-kommentar-${item.id}`}>
            <Ionicons name="chatbubble-outline" size={24} color={colors.text} />
          </Druck>
          <Druck onPress={() => onShare(item)} hitSlop={6} accessibilityLabel="Beitrag senden" testID={`beitrag-teilen-${item.id}`}>
            <Ionicons name="paper-plane-outline" size={24} color={colors.text} />
          </Druck>
          <Druck style={styles.repost} onPress={() => toggleRepost(item)} hitSlop={6} accessibilityLabel="Reposten" testID={`beitrag-repost-${item.id}`}>
            <Ionicons
              name="repeat"
              size={26}
              color={istRepostet('post', item.id) ? colors.success : colors.text}
            />
            {item.reposts > 0 && (
              <Text style={styles.repostZahl}>{compactNumber(item.reposts)}</Text>
            )}
          </Druck>
          <Druck style={styles.actionEnd} onPress={() => toggleSave(item)} hitSlop={6} accessibilityLabel="Speichern" testID={`beitrag-speichern-${item.id}`}>
            <Ionicons
              name={item.saved ? 'bookmark' : 'bookmark-outline'}
              size={24}
              color={colors.text}
            />
          </Druck>
        </View>

        {item.likes > 0 && (
          <Text style={styles.likes}>{likeZeile(item.likes, item.likedBy)}</Text>
        )}
        <MarkierterText
          style={styles.description}
          davor={<><Text style={styles.bold}>{author?.name}</Text>{' '}</>}
          text={item.description}
        />
        <Druck onPress={() => setCommentsFor(item.id)}>
          <Text style={styles.commentsLink}>{kommentarZeile(item.comments)}</Text>
        </Druck>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        {onZurueck && <FeedZurueck onPress={onZurueck} />}
      </View>

      <FlatList
        ref={liste}
        {...stelle}
        initialNumToRender={zuerst}
        data={sichtbarePosts}
        /*
         * Kasten 23: „Personen, die du kennen könntest" nach dem zweiten
         * Beitrag (bei nur einem Beitrag danach, ganz ohne Beitrag unten).
         * Hängt an der Zeile, nicht in `data` — sonst verschöben sich die
         * Indizes, an denen `startBei` und die Impressionen hängen.
         * Gegenstück: renderHomeFeed() in web/public/app.js.
         */
        renderItem={({ item, index }) =>
          index === Math.min(1, sichtbarePosts.length - 1) ? (
            <>
              {renderPost({ item })}
              <PersonenVorschlaege bereich="videos" onOpenProfile={onOpenProfile} onNotice={onNotice} />
            </>
          ) : (
            renderPost({ item })
          )
        }
        ListFooterComponent={
          sichtbarePosts.length === 0 ? (
            <PersonenVorschlaege bereich="videos" onOpenProfile={onOpenProfile} onNotice={onNotice} />
          ) : undefined
        }
        keyExtractor={(item) => item.id}
        /*
         * Beitraege sind unterschiedlich hoch (Bild, Beschreibung, Umfrage),
         * eine feste Zeilenhoehe gaebe es also nicht ehrlich. Ohne sie kann
         * `scrollToIndex` daneben greifen, solange die Zeile noch nicht
         * gemessen ist. Dann erst ans Ende des Gemessenen, damit weitere Zeilen
         * entstehen, und noch einmal (OF Allein 22: Ohne diesen Schritt blieb der
         * Feed bei einem Beitrag weit hinten einfach oben stehen).
         */
        onScrollToIndexFailed={({ index, averageItemLength }) => {
          liste.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
          setTimeout(() => {
            liste.current?.scrollToIndex({ index, viewPosition: 0, animated: false });
          }, 120);
        }}
        ListHeaderComponent={<StoryRail stories={stories} onPress={onOpenStory} />}
        /*
         * Mitschreiben, was tatsaechlich gesehen wurde — die Grundlage des
         * spaeteren Feed-Rankings. Sichtbar heisst hier 60 Prozent der
         * Flaeche und mindestens eine Sekunde; siehe lib/impressionen.ts.
         */
        onViewableItemsChanged={medienSichtbarWechsel}
        viewabilityConfig={sichtbarkeit}
      />

      <BeitragOptionenSheet beitrag={optionenFuer} onClose={() => setOptionenFuer(null)} onNotice={onNotice} />

      <CommentSheet
        onNotice={onNotice}
        targetId={commentsFor}
        springeZu={springeZu}
        onClose={() => {
          setCommentsFor(null);
          setSpringeZu(null);
        }}
        onCountChange={(id, count) => update(id, (p) => ({ ...p, comments: count }))}
      />
    </View>
  );
};

const styles = themenStyles((colors) => ({
  herz: { position: 'absolute', alignSelf: 'center', top: '34%' },

  repost: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 2 },
  repostZahl: { color: colors.success, fontSize: 12.5, fontWeight: '600' },

  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: 14, paddingBottom: 10 },
  title: { color: colors.text, ...typography.title },

  post: { paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },

  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: spacing.lg, paddingVertical: 10 },
  /*
   * Der Markenring um den Avatar im Beitragskopf ist weg — er stand für
   * nichts. Seit Kasten 11.1 (29.09.2026) steht dort der echte Story-Ring
   * (StoryAvatar), auf der Website derselbe.
   */
  who: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: 14, fontWeight: '700' },
  subRow: { flexDirection: 'row', marginTop: 1 },
  sub: { color: colors.text2, fontSize: 11.5 },
  follow: { paddingHorizontal: 13, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: colors.brand },
  /* Ein erledigter Zustand ("Gefolgt") ist ruhiger als die Aufforderung
     ("Folgen") — aber als Kante, nicht als graue Fläche. */
  followActive: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  followText: { color: colors.white, fontSize: 12.5, fontWeight: '600' },
  followTextActive: { color: colors.text2 },
  bell: { width: 30, alignItems: 'center' },

  media: { aspectRatio: 1, backgroundColor: colors.surface3, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  mediaBild: { width: '100%', height: '100%' },

  actions: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: spacing.lg, paddingTop: 10, paddingBottom: 6 },
  actionEnd: { marginLeft: 'auto' },

  likes: { paddingHorizontal: spacing.lg, color: colors.text, ...typography.preview },
  description: { paddingHorizontal: spacing.lg, paddingTop: 5, color: colors.text, ...typography.message, lineHeight: 20 },
  bold: { fontWeight: '700' },
  commentsLink: { paddingHorizontal: spacing.lg, paddingTop: 6, color: colors.text3, ...typography.preview },
}));
