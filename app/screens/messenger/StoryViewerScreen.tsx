import React, { useContext, useEffect, useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Image, Keyboard, KeyboardAvoidingView, Platform, StyleSheet, View } from 'react-native';
import { useBrowserTasten } from '../../lib/browserTasten';
import { useBrowserTastatur } from '../../lib/browserTastatur';
import { Text, TextInput } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Motiv } from '../../components/Motiv';
import { Avatar } from '../../components/Avatar';
import { useFarbthema, colors, radius, shadow, sizes, spacing, themenStyles, typography } from '../../constants/design';
import { useDaten } from '../../contexts/DatenContext';
import { StoryAnsichtenSheet, StoryOptionenSheet } from '../../components/StoryOptionenSheet';
import { useZiehenZumSchliessen } from '../../lib/ziehen';
import { Contact, Story } from '../../types';
import { useAktionen } from '../../lib/useAktionen';
import { Videoflaeche, istVideo as istVideoAdresse } from '../../components/Videoflaeche';
import { StoryOverlaySchicht } from '../../components/StoryOverlaySchicht';
import { KiLabel } from '../../components/KiLabel';
import { ActionSheet } from '../../components/ActionSheet';
import { AuthContext } from '../../contexts/AuthContext';
import { ohneMarkierung } from '../../lib/storyMarkierung';

const StoryRegeln = require('../../../gemeinsam/story') as typeof import('../../../gemeinsam/story');
const SammlungRegel = require('../../../gemeinsam/sammlungen') as typeof import('../../../gemeinsam/sammlungen');

/**
 * Kasten 17.1: der Betrachter spielt ein Highlight ab — wie bei Instagram.
 * Dieselbe Bedienung (Balken, Tippen links/rechts, nach unten wischen),
 * dazu der Name des Highlights im Kopf. Beim eigenen Highlight führt das
 * Mehr-Menü zu „Highlight bearbeiten" (Titelbild, Inhalt), „Aus Highlight
 * entfernen" und „Highlight löschen" — dieselben Wege wie bisher im Raster.
 */
export interface HighlightModus {
  name: string;
  /** Das eigene Highlight: dann gibt es die Verwaltungspunkte. */
  eigen: boolean;
  onBearbeiten?: () => void;
  onEntfernen?: (story: Story) => void;
  onLoeschen?: () => void;
}

/*
 * Kasten 11.4: Standdauer eines Bildes und Obergrenze eines Videos stehen in
 * gemeinsam/story.js — die Website blättert im selben Takt. Kasten 15: die
 * Obergrenze ist seitdem 60 s, so lang wie die Kamera aufnimmt; vorher
 * brach der Betrachter nach 30 s ab, mitten in einer 45-s-Story.
 */
const DURATION = StoryRegeln.DAUER_BILD;
/** Wie oft Videoflaeche (genau) den Stand meldet — der Balken gleitet dazwischen. */
const MELDETAKT = 0.25;

interface Props {
  story: Story;
  /** Alle Storys - damit auch die eigene Aufnahme blaetterbar ist. */
  alle: Story[];
  /**
   * Eigene Story wieder entfernen — genau die, die gerade läuft. Bis zum
   * 29.09.2026 löschte der Knopf immer die erste eigene, weil es nur eine gab.
   */
  onDelete?: (story: Story) => void;
  /** Text, Filter und Markierungen der eigenen Story ändern (OF Allein 15). */
  onBearbeiten?: (story: Story) => void;
  /** Man hat die eigene Markierung aus dieser fremden Story genommen. */
  onAusgetragen?: (storyId: string) => void;
  /** Eine weitere eigene Story aufnehmen (Kasten 11.4). */
  onWeitere?: () => void;
  onClose: () => void;
  /** Antwort auf die Story — landet im Chat mit dieser Person. */
  /** false heißt: nicht gesendet. */
  /** nochDa: läuft beim Eintreffen noch dieselbe Story? Sonst nicht in den Chat springen. */
  onReply: (story: Story, text: string, nochDa: () => boolean) => Promise<boolean>;
  /** Fuer die Liste "wer hat sie gesehen". */
  contacts?: Contact[];
  /** `storyId`: die Story, die gerade lief — Zurück aus dem Profil führt zu ihr. */
  onOpenProfile?: (userId: string, storyId: string) => void;
  onNotice: (message: string) => void;
  /** Wenn eine Story angesehen wird - zum Markieren als viewed. */
  onStoryViewed?: (storyId: string) => void;
  onLiked?: (storyId: string, an: boolean) => void;
  /** Nur fuer `npm run mac:bilder`: nicht von selbst weiterblaettern. */
  standbild?: boolean;
  /** Kasten 17.1: die Storys gehoeren zu einem Highlight. */
  highlight?: HighlightModus;
}

/*
 * Der Viewer folgt Henriks Rueckmeldung:
 *  1. Das Herz bleibt rot, solange die Story geliked ist.
 *  2. Sobald im Antwortfeld etwas steht, laeuft die Zeit nicht weiter.
 *  3. Eine Antwort landet wirklich im Chat mit dieser Person.
 *  4. Tippen links/rechts blaettert zur vorigen/naechsten Story.
 */
/*
 * Schnelles Umschalten der Reihe nach schreiben, sonst gewinnt die langsamere
 * Antwort (Kasten 2.6). Je Story und nicht je Betrachter: dieselbe Story lässt
 * sich schließen und in Videos wieder öffnen, während das Like noch unterwegs
 * ist. Die Laufnummer hält fest, welches Tippen das letzte war.
 */
const likeKette = new Map<string, Promise<unknown>>();
const likeNr = new Map<string, number>();

export const StoryViewerScreen = ({
  story,
  alle,
  onClose,
  onReply,
  onLiked,
  onNotice,
  onDelete,
  onBearbeiten,
  onAusgetragen,
  onWeitere,
  contacts = [],
  onOpenProfile,
  onStoryViewed,
  standbild = false,
  highlight,
}: Props) => {
  useFarbthema();
  const { users: alleNutzer } = useDaten();
  // Das Herz an einer Story stand bisher nur im Bildschirm — beim naechsten
  // Oeffnen war es wieder grau. Die Website schreibt nach story_likes.
  const aktion = useAktionen(onNotice);
  const [ansichtenOffen, setAnsichtenOffen] = useState(false);
  const [optionenOffen, setOptionenOffen] = useState(false);
  /** Auch dort ohne eigenes Schild, wo die Liste nicht aus App.tsx kommt (Highlights). */
  const [ausgetragen, setAusgetragen] = useState<string[]>([]);
  const { user } = useContext(AuthContext);
  // Kasten 17.1: das Mehr-Menue des eigenen Highlights.
  const [highlightMenue, setHighlightMenue] = useState(false);
  const insets = useSafeAreaInsets();
  // Die eigene Story ist nur dabei, wenn wirklich etwas aufgenommen wurde.
  const stories = alle.filter((s) => (!s.own || s.mediaUri) && (highlight || !StoryRegeln.abgelaufen(s)))
    .map((s) => (ausgetragen.includes(s.id) ? ohneMarkierung(s, user?.id) : s));
  /*
   * Gemerkt wird die Story, nicht ihre Stelle: läuft während des Ansehens eine
   * andere ab (Kasten 2.1), verschiebt sich die Liste, und mit einer Stelle
   * stünde plötzlich eine andere Person da — samt halb getippter Antwort.
   * Kommt die Liste erst später, wird die verlangte Story dann gefunden.
   */
  const [laufendeId, setLaufendeId] = useState(story.id);
  const stelleRef = useRef(0);
  const gefunden = stories.findIndex((s) => s.id === laufendeId);
  // Ist die laufende selbst weg (abgelaufen, gelöscht), rückt die nächste nach.
  const index = gefunden >= 0 ? gefunden : stelleRef.current;
  const [liked, setLiked] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(stories.map((s) => [s.id, !!s.liked]))
  );
  // Der Entwurf gehört zu genau einer Story (Kasten 2.4).
  const [entwurf, setEntwurf] = useState({ id: '', text: '' });
  const [fokus, setFokus] = useState(false);
  const [sendet, setSendet] = useState(false);
  const [zieht, setZieht] = useState(false);
  const verdeckt = useBrowserTastatur();
  /*
   * Android rechnet die offene Tastatur in den unteren Rand ein. Im Hauptfenster
   * ist das genau der nötige Abstand; im Modal (Highlight) schrumpft zusätzlich
   * das Fenster, dort stünde das Feld sonst doppelt hoch.
   */
  const [hoehe, setHoehe] = useState(0);
  const geschrumpft = Platform.OS === 'android' && hoehe > 0 && Dimensions.get('screen').height - hoehe > 150;

  const current: Story | undefined = stories[index];
  const person = current ? alleNutzer[current.userId] : undefined;
  const istEigene = !!current?.own;
  const reply = entwurf.id === current?.id ? entwurf.text : '';
  /*
   * Die Zeit steht, solange getippt wird, ein Entwurf dasteht, ein Blatt offen
   * ist oder gezogen wird. Als Ableitung und nicht als Schalter: vorher hob das
   * Schließen eines Blatts die Pause auch dann auf, wenn noch Text im Feld stand.
   *
   * standbild: nur fuer `npm run mac:bilder`, damit die Story waehrend der
   * Aufnahme nicht weiterblaettert.
   */
  const paused =
    standbild || fokus || zieht || ansichtenOffen || optionenOffen || highlightMenue || reply.trim().length > 0;
  const progress = useRef(new Animated.Value(0)).current;

  /*
   * Endlosschleife, die keiner sah.
   *
   * Vorher hingen an diesem Effekt `current` und `onStoryViewed`. Beide sind
   * bei jedem Aufbau neu: `onStoryViewed` ist in App.tsx eine Pfeilfunktion
   * im Markup, und `current` kommt aus `alle`, das die Meldung "gesehen"
   * gerade neu gebaut hat. Melden → neuer Aufbau → wieder melden. React
   * brach mit "Maximum update depth exceeded" ab.
   *
   * Aufgefallen ist es erst, als der Story-Betrachter wieder in den Bildern
   * auftauchte — vorher zeigte `mac:bilder` an seiner Stelle die Chatliste.
   */
  const meldeGesehen = useRef(onStoryViewed);
  meldeGesehen.current = onStoryViewed;
  const aktuelleId = current?.id;
  const aktuelleEigene = !!current?.own;

  useEffect(() => {
    if (!aktuelleId) return;
    stelleRef.current = index;
    if (aktuelleId !== laufendeId) setLaufendeId(aktuelleId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktuelleId, index]);

  // Die Leisten räumt App.tsx; eine Story aus einer Chat-Karte steht in keiner und läuft hier ab.
  const [, neuZeichnen] = useState(0);
  const laeuftAb = highlight ? undefined : current?.bis;
  useEffect(() => {
    if (!laeuftAb) return;
    const uhr = setTimeout(() => neuZeichnen((n) => n + 1), Math.min(Math.max(Date.parse(laeuftAb) - Date.now(), 0) + 50, 2 ** 31 - 1));
    return () => clearTimeout(uhr);
  }, [laeuftAb]);

  // Nichts mehr da (die letzte ist abgelaufen): zu statt leer.
  const schliessen = useRef(onClose);
  schliessen.current = onClose;
  const leer = !current;
  useEffect(() => {
    if (leer) schliessen.current();
  }, [leer]);

  // Beim Wechsel zur nächsten Story ist die Tastatur zu.
  useEffect(() => {
    Keyboard.dismiss();
    setFokus(false);
  }, [aktuelleId]);

  // Android: „Zurück“ schließt nur die Tastatur, das Feld behielte den Fokus und die Story stünde.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const horcher = Keyboard.addListener('keyboardDidHide', () => Keyboard.dismiss());
    return () => horcher.remove();
  }, []);

  useEffect(() => {
    progress.setValue(0);
    if (!aktuelleEigene && aktuelleId) {
      meldeGesehen.current?.(aktuelleId);
    }
  }, [aktuelleId, aktuelleEigene, progress]);

  /*
   * Ein Video bestimmt seine Dauer selbst: der Balken folgt der Wiedergabe
   * (onFortschritt), weiter geht es an ihrem Ende (onEnde) oder nach 60 s.
   * Bis zum 29.09.2026 zeigte der Betrachter Videos als Standbild — die App
   * legte jede Story als 'image' an, auch ein aufgenommenes Video.
   *
   * Kasten 15: lässt sich das Video nicht abspielen, zeigt Videoflaeche das
   * Standbild — und der Betrachter behandelt die Story ab da wie ein Bild
   * (6 s, dann weiter). Vorher blieb er stehen: er wartete auf ein Ende,
   * das nie kam.
   */
  const [kaputtesVideo, setKaputtesVideo] = useState<string | null>(null);
  const istVideoMedium =
    current?.mediaType === 'video' || (!current?.mediaType && istVideoAdresse(current?.mediaUri));
  /** Läuft die Zeit nach dem Video (true) oder nach der Uhr (false)? */
  const istVideoStory = istVideoMedium && kaputtesVideo !== current?.id;

  useEffect(() => {
    if (istVideoStory) {
      progress.stopAnimation();
      return;
    }
    if (paused) {
      progress.stopAnimation();
      return;
    }

    let remaining = DURATION;
    progress.stopAnimation((value: number) => {
      remaining = DURATION * (1 - value);
    });

    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: remaining,
      useNativeDriver: false,
    });
    animation.start(({ finished }) => {
      if (!finished) return;
      if (index < stories.length - 1) setLaufendeId(stories[index + 1].id);
      else schliessen.current();
    });
    return () => animation.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aktuelleId, index, paused, progress, stories.length, istVideoStory]);

  /*
   * Kasten 15: der Balken dauert so lange wie das Video. Videoflaeche meldet
   * (mit `genau`) alle 0,25 s Stand und Länge; bis zur nächsten Meldung
   * gleitet der Balken gleichmäßig weiter. Vorher wurde auf ganze Sekunden
   * gesprungen — eine 4-s-Story hatte vier Stufen statt eines Balkens.
   */
  const videoFortschritt = (bei: number, gesamt: number) => {
    const laenge = StoryRegeln.storyDauer('video', gesamt) / 1000;
    if (paused) {
      progress.setValue(Math.min(bei / laenge, 1));
      return;
    }
    Animated.timing(progress, {
      toValue: Math.min((bei + MELDETAKT) / laenge, 1),
      duration: MELDETAKT * 1000,
      easing: Easing.linear,
      useNativeDriver: false,
    }).start();
    if (bei >= laenge) videoEnde();
  };
  /*
   * Nur einmal je Story weiter: am Ende melden sich `playToEnd` und der
   * letzte Stand beinahe gleichzeitig. Bei der letzten Story hiess das
   * zweimal onClose().
   */
  const weiterVon = useRef<string | null>(null);
  // Zurückgeblättert auf dieselbe Story: ihr Ende zählt wieder.
  useEffect(() => {
    weiterVon.current = null;
  }, [aktuelleId]);
  const videoEnde = () => {
    if (!current || weiterVon.current === current.id) return;
    weiterVon.current = current.id;
    if (index < stories.length - 1) setLaufendeId(stories[index + 1].id);
    else onClose();
  };

  /*
   * Kasten 11.4: ein Balken je Story der Person, die gerade läuft — wie bei
   * Instagram. Vorher gab es genau einen Balken, weil es je Person genau
   * eine Story gab. Die Liste ist nach Person gruppiert (StoryRegeln.ordnen),
   * darum reicht es, die Nachbarn mit derselben Person zu zählen.
   */
  const gruppe = stories.filter((s) => s.userId === current?.userId);
  const stelle = gruppe.findIndex((s) => s.id === current?.id);

  const width = progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] });

  /*
   * Punkt 5: nach unten wischen beendet den Betrachter.
   *
   * Vorher gab es nur den kleinen Pfeil oben links - und der liegt genau
   * dort, wo beim Halten des Handys die andere Hand ist. Die Schwelle liegt
   * hoeher als bei einem Blatt (140 statt 100): eine Vollbild-Ebene soll
   * nicht schon bei einem Verrutschen weggehen.
   *
   * Waehrend des Ziehens steht die Zeit still, sonst laeuft die Story im
   * Hintergrund weiter und springt beim Zurueckfedern zur naechsten.
   */
  const ziehen = useZiehenZumSchliessen(onClose, {
    schwelle: 140,
    onStart: () => setZieht(true),
    onAbbruch: () => setZieht(false),
  });

  const go = (step: number) => {
    const next = index + step;
    if (next < 0 || next >= stories.length) return onClose();
    setEntwurf({ id: '', text: '' });
    setLaufendeId(stories[next].id);
  };

  useBrowserTasten((taste) => {
    const dialogs = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
    if (dialogs.length && !dialogs[dialogs.length - 1].querySelector('[data-testid="story-betrachter"]')) return false;
    if (taste !== 'ArrowLeft' && taste !== 'ArrowRight') return false;
    go(taste === 'ArrowLeft' ? -1 : 1);
    return true;
  });

  const laeuftGerade = useRef<string | null>(null);
  useEffect(() => {
    laeuftGerade.current = current?.id ?? null;
    return () => { laeuftGerade.current = null; };
  }, [current?.id]);

  const send = async () => {
    const text = reply.trim();
    if (!text) return onNotice('Bitte etwas schreiben');
    if (!current || sendet) return;
    const { id } = current;
    Keyboard.dismiss();
    // Erst leeren, wenn die Antwort angekommen ist. Bis dahin hält der Entwurf die Zeit an.
    setSendet(true);
    const da = await onReply(current, text, () => laeuftGerade.current === id);
    setSendet(false);
    if (da) setEntwurf((e) => (e.id === id && e.text.trim() === text ? { id: '', text: '' } : e));
  };

  // Aus einer Chat-Karte geöffnet ist der eigene Stand unbekannt: nachladen. Bis dahin ist das Herz gesperrt.
  const [geprueft, setGeprueft] = useState<string | null>(null);
  const unbekannt = current && !current.own && current.liked === undefined ? current.id : null;
  useEffect(() => {
    if (!unbekannt) return;
    let aktiv = true;
    void (likeKette.get(unbekannt) ?? Promise.resolve()).then(() => aktion.storyGeliked(unbekannt)).then((an) => {
      if (!aktiv) return;
      if (an) setLiked((prev) => ({ ...prev, [unbekannt]: true }));
      setGeprueft(unbekannt);
    });
    return () => { aktiv = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unbekannt]);

  if (!current) return null;

  /** "vor 3 Min." aus dem Aufnahmezeitpunkt (ISO aus created_at). */
  const alter = () => {
    // Im Highlight liegen Storys von vor Wochen — dort Tage, Wochen, Datum.
    if (highlight) return SammlungRegel.storyAlter(current.aufgenommen ?? null);
    const zeit = current.aufgenommen ? Date.parse(current.aufgenommen) : NaN;
    if (!Number.isFinite(zeit)) return '';
    const min = Math.floor((Date.now() - zeit) / 60000);
    if (min < 1) return 'gerade eben';
    if (min < 60) return `vor ${min} Min.`;
    return `vor ${Math.floor(min / 60)} Std.`;
  };

  return (
    <Animated.View
      testID="story-betrachter"
      onLayout={(e) => setHoehe(e.nativeEvent.layout.height)}
      {...ziehen.griff}
      style={[
        styles.container,
        { paddingTop: insets.top, paddingBottom: verdeckt || (geschrumpft ? 0 : insets.bottom) },
        ziehen.ziehStil,
      ]}
    >
      {/* Kasten 2.3: das Antwortfeld steht über der Tastatur. Auf Android macht das der untere Rand oben. */}
      <KeyboardAvoidingView style={styles.fuellt} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* Ein Balken je Story dieser Person, Zurueck-Pfeil links, Mehr-Menue rechts. */}
      <View style={styles.bars} testID="story-balken">
        {gruppe.map((s, i) => (
          <View key={s.id} style={styles.bar} testID="story-balken-einzeln">
            {i < stelle ? (
              <View style={[styles.fill, { width: '100%' }]} />
            ) : i === stelle ? (
              <Animated.View style={[styles.fill, { width }]} />
            ) : null}
          </View>
        ))}
      </View>

      <View style={styles.head}>
        <Druck testID="story-schliessen" onPress={onClose} hitSlop={10} accessibilityLabel="Story schließen">
          <Ionicons name="arrow-back" size={24} color={colors.white} />
        </Druck>
        <Avatar id={current.userId} name={person?.name ?? current.name} size={sizes.avatarSm} />
        <Druck
          style={styles.who}
          disabled={istEigene || !onOpenProfile}
          accessibilityLabel="Autorenprofil öffnen"
          onPress={() => {
            onClose();
            onOpenProfile?.(current.userId, current.id);
          }}
        >
          <Text style={styles.name} numberOfLines={1}>
            {istEigene ? (highlight ? 'Dein Highlight' : 'Deine Story') : person?.name ?? current.name}
          </Text>
          <Text style={styles.time} numberOfLines={1} testID={highlight ? 'highlight-kopf' : undefined}>
            {highlight ? `${highlight.name} · ${alter()}` : `${alter()}${current.bearbeitetAm ? ' · Bearbeitet' : ''}`}
          </Text>
          {/* G15-5 (Gegenprüfung R1/8): Story aus einem KI-Beitrag. */}
          {current.kiGeneriert ? <KiLabel art="zeile" /> : null}
        </Druck>
        <Druck
          onPress={() => {
            Keyboard.dismiss();
            if (highlight?.eigen) return setHighlightMenue(true);
            setOptionenOffen(true);
          }}
          hitSlop={10}
          accessibilityLabel={highlight?.eigen ? 'Highlight-Optionen' : 'Mehr'}
        >
          <Ionicons name="ellipsis-horizontal-circle-outline" size={24} color={colors.white} />
        </Druck>
      </View>

      <View style={styles.stage} collapsable={false}>
        {current.mediaUri && istVideoMedium ? (
          <Videoflaeche
            key={current.id}
            id={current.id}
            quelle={current.mediaUri}
            laeuft={!paused}
            stumm={false}
            fuellen="contain"
            style={styles.bild}
            genau
            onFortschritt={videoFortschritt}
            onEnde={videoEnde}
            onFehler={() => setKaputtesVideo(current.id)}
          />
        ) : current.mediaUri ? (
          <Image source={{ uri: current.mediaUri }} style={styles.bild} resizeMode="contain" />
        ) : (
          <Motiv
            id={current.id}
            icon="image-outline"
            iconSize={40}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
          />
        )}
        {/* Verlauf oben und unten: Name, Uhrzeit und Bildunterschrift lagen
            direkt auf dem Motiv. Solange dort Schwarz stand, ging das gut —
            sobald ein echtes Foto oder eine helle Fläche darunterliegt, ist
            weiße Schrift darauf nicht mehr lesbar. Jede Story-App löst das
            so. Die Verläufe liegen unter den Bedienelementen. */}
        <LinearGradient
          colors={['rgba(0,0,0,0.55)', 'transparent']}
          style={styles.schleierOben}
          pointerEvents="none"
        />
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.6)']}
          style={styles.schleierUnten}
          pointerEvents="none"
        />
        {/* Kasten 11.6: Text, Filter und Markierungen — als Daten gespeichert,
            hier gezeichnet. Dieselbe Schicht zeigt die Bearbeitung. */}
        <StoryOverlaySchicht
          overlays={current.overlays}
          onMarkierung={(userId) => {
            onClose();
            onOpenProfile?.(userId, current.id);
          }}
        />
        {current.caption ? <Text style={styles.caption}>{current.caption}</Text> : null}
        <Druck
          accessibilityLabel="Vorherige Story"
          testID="story-zurueck"
          style={[styles.zone, styles.zoneLeft]}
          onPress={() => go(-1)}
        />
        <Druck
          accessibilityLabel="Nächste Story"
          testID="story-weiter"
          style={[styles.zone, styles.zoneRight]}
          onPress={() => go(1)}
        />
        {/* Kasten 2.4: bei offener Tastatur schließt ein Tipp aufs Bild nur sie. */}
        {fokus ? (
          <Druck
            accessibilityLabel="Tastatur schließen"
            testID="story-tastatur-zu"
            style={StyleSheet.absoluteFill}
            onPress={() => Keyboard.dismiss()}
          />
        ) : null}
      </View>

      {istEigene ? (
        // Sich selbst antwortet man nicht - stattdessen der Blick darauf,
        // wer die Story gesehen hat.
        <View style={styles.foot}>
          <Druck
            style={styles.ansichten}
            onPress={() => setAnsichtenOffen(true)}
          >
            <Ionicons name="eye-outline" size={20} color={colors.white} />
            <Text style={styles.ansichtenText}>Ansichten</Text>
          </Druck>
          {highlight?.eigen && highlight.onBearbeiten ? (
            // Instagram: im eigenen Highlight steht unten „Bearbeiten" statt
            // „Weitere" — wer sein Highlight ansieht, will es pflegen, nicht
            // gleich eine neue Story aufnehmen.
            <Druck
              onPress={() => {
                onClose();
                highlight.onBearbeiten?.();
              }}
              hitSlop={8}
              accessibilityLabel="Highlight bearbeiten"
              style={styles.weitere}
            >
              <Ionicons name="create-outline" size={22} color={colors.white} />
              <Text style={styles.ansichtenText}>Bearbeiten</Text>
            </Druck>
          ) : onWeitere && !highlight ? (
            <Druck
              onPress={() => {
                onClose();
                onWeitere();
              }}
              hitSlop={8}
              accessibilityLabel="Weitere Story hinzufügen"
              style={styles.weitere}
            >
              <Ionicons name="add-circle-outline" size={22} color={colors.white} />
              <Text style={styles.ansichtenText}>Weitere</Text>
            </Druck>
          ) : null}
          {highlight ? null : (
            <Druck
              accessibilityLabel="Story löschen"
              onPress={() => {
                onDelete?.(current);
                onClose();
              }}
              hitSlop={8}
            >
              <Ionicons name="trash-outline" size={22} color={colors.white} />
            </Druck>
          )}
        </View>
      ) : (
      <View style={styles.foot}>
        <TextInput
          style={styles.reply}
          value={reply}
          onChangeText={(text) => setEntwurf({ id: current.id, text })}
          placeholder="Antworten"
          testID="story-antwort"
          placeholderTextColor="rgba(255,255,255,0.6)"
          onFocus={() => setFokus(true)}
          onBlur={() => setFokus(false)}
          // Henrik: "Antworten auf Stories nicht per Enter absenden.
          // Stattdessen einen kleinen Senden-Button mit Pfeil verwenden."
          // Deshalb kein onSubmitEditing - der Pfeil daneben schickt ab.
          returnKeyType="default"
          blurOnSubmit={false}
        />
        <Druck
          style={[styles.senden, !reply.trim() && styles.sendenAus]}
          onPress={send}
          disabled={!reply.trim() || sendet}
          hitSlop={8}
          accessibilityLabel="Antwort senden"
          testID="story-antwort-senden"
        >
          <Ionicons name="send" size={17} color="#fff" />
        </Druck>
        <Druck
          onPress={() => {
            const next = !liked[current.id];
            const { id } = current;
            const nr = (likeNr.get(id) ?? 0) + 1;
            likeNr.set(id, nr);
            const zeigen = (an: boolean) => {
              setLiked((prev) => ({ ...prev, [id]: an }));
              onLiked?.(id, an);
            };
            zeigen(next);
            onNotice(next ? `Dir gefällt die Story von ${person?.name ?? current.name}` : 'Gefällt-mir entfernt');
            likeKette.set(id, (likeKette.get(id) ?? Promise.resolve()).then(() =>
              aktion.storyLike(id, next, () => {
                if (likeNr.get(id) === nr) zeigen(!next);
              })
            ));
          }}
          accessibilityLabel={liked[current.id] ? 'Gefällt mir entfernen' : 'Gefällt mir'}
          testID="story-like"
          disabled={!!unbekannt && geprueft !== unbekannt}
          hitSlop={8}
        >
          <Ionicons
            name={liked[current.id] ? 'heart' : 'heart-outline'}
            size={24}
            color={liked[current.id] ? colors.danger : colors.white}
          />
        </Druck>
      </View>
      )}
      </KeyboardAvoidingView>

      {ansichtenOffen && (
        <StoryAnsichtenSheet
          story={current}
          onClose={() => setAnsichtenOffen(false)}
          onOpenProfile={(userId) => {
            onClose();
            onOpenProfile?.(userId, current.id);
          }}
        />
      )}

      {/*
        Kasten 17.1: das eigene Highlight. „Story löschen" steht hier bewusst
        nicht — eine Story im Highlight zu löschen nimmt sie auch aus allen
        anderen Highlights. Herausnehmen ist, was man hier meint.
      */}
      {highlight?.eigen ? (
        <ActionSheet
          visible={highlightMenue}
          title={highlight.name}
          untertitel="Dein Highlight"
          items={[
            ...(highlight.onBearbeiten
              ? [{ key: 'bearbeiten', label: 'Highlight bearbeiten', icon: 'create-outline' as const }]
              : []),
            ...(highlight.onEntfernen
              ? [{ key: 'entfernen', label: 'Aus Highlight entfernen', icon: 'remove-circle-outline' as const }]
              : []),
            ...(highlight.onLoeschen
              ? [{ key: 'loeschen', label: 'Highlight löschen', icon: 'trash-outline' as const, gefahr: true }]
              : []),
          ]}
          onSelect={(key) => {
            setHighlightMenue(false);
            onClose();
            if (key === 'bearbeiten') return highlight.onBearbeiten?.();
            if (key === 'entfernen') return highlight.onEntfernen?.(current);
            if (key === 'loeschen') return highlight.onLoeschen?.();
          }}
          onClose={() => setHighlightMenue(false)}
        />
      ) : null}

      {optionenOffen && (
        <StoryOptionenSheet
          story={current}
          eigene={istEigene}
          onClose={() => setOptionenOffen(false)}
          onBearbeiten={onBearbeiten && !highlight ? () => onBearbeiten(current) : undefined}
          onAusgetragen={() => { setAusgetragen((v) => [...v, current.id]); onAusgetragen?.(current.id); }}
          onDelete={() => {
            onDelete?.(current);
            onClose();
          }}
          onNotice={onNotice}
        />
      )}
    </Animated.View>
  );
};

const styles = themenStyles((colors) => ({
  bild: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, width: '100%', height: '100%' },
  ansichten: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ansichtenText: { color: colors.white, ...typography.body },
  weitere: { flexDirection: 'row', alignItems: 'center', gap: 6 },

  container: { flex: 1, backgroundColor: colors.black },
  fuellt: { flex: 1 },
  bars: { flexDirection: 'row', gap: 4, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  bar: { flex: 1, height: 2.5, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.3)', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: colors.white },

  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  who: { flex: 1 },
  name: { color: colors.white, ...typography.name },
  time: { color: 'rgba(255,255,255,0.75)', fontSize: 11.5 },

  // Der Grund gehört auf die Fläche selbst: Über durchsichtigen Rändern stünde der S/W-Ton sonst als Grau.
  stage: { flex: 1, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  schleierOben: { position: 'absolute', top: 0, left: 0, right: 0, height: 120 },
  schleierUnten: { position: 'absolute', bottom: 0, left: 0, right: 0, height: 160 },
  caption: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.lg,
    color: colors.white,
    textAlign: 'center',
    ...typography.message,
    fontWeight: '500',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  zone: { position: 'absolute', top: 0, bottom: 0, width: '32%' },
  zoneLeft: { left: 0 },
  zoneRight: { right: 0 },

  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  /* Senden-Pfeil neben dem Antwortfeld. Ausgegraut, solange nichts dasteht -
     ein Pfeil, der eine leere Antwort schickt, waere schlimmer als keiner. */
  senden: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brand,
    ...shadow.brand,
  },
  sendenAus: { opacity: 0.35, transform: [{ scale: 0.92 }] },
  reply: {
    flex: 1,
    height: 42,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.4)',
    paddingHorizontal: spacing.lg,
    color: colors.white,
    // Unter 16 px vergrößert Safari beim Antippen die ganze Seite; das Herz rutschte aus dem Bild.
    ...(Platform.OS === 'web' ? { fontSize: 16 } : null),
  },
}));
