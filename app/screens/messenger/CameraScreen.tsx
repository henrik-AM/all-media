import { aktuelleVorgabe, iosAufnahme, videoQualitaet } from '../../lib/medienwahl';
import * as Reel from '../../../gemeinsam/reel';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, PanResponder, Platform, StatusBar, View, type GestureResponderEvent } from 'react-native';
import { webVideoGeht, webVideoStarten, type WebAufnahme } from '../../lib/webVideoAufnahme';
import { webKameraLesen, webKameraStellen, webVorne, type WebKamera } from '../../lib/webKamera';
import { fotoAufbereiten } from '../../lib/aufnahmeBild';
import { useGeraeteLage } from '../../lib/geraeteLage';
import {
  blitzWahl, ebene, raender, rahmen, TIMER, VERHAELTNISSE, weitLinse, zoomGriff, zoomHalten, zoomMarken, zoomRasten, zoomStart, zoomWert,
  type Blitz, type KameraMedium, type Verhaeltnis, type ZoomArt,
} from '../../lib/kameraRegeln';
import { Text } from '../../components/AppText';
import { Druck } from '../../components/Druck';
import { Toast, useMeldung } from '../../components/Toast';
import { FilterUeberlagerung } from '../../components/FilterBild';
import { FilterBrenner, type Brenner } from '../../components/FilterBrenner';
import { EinstellFeld, MediumEbene, ZielEbene, Zoomlineal, type Einstellung } from '../../components/KameraTeile';
import * as ImagePicker from 'expo-image-picker';
import {
  CameraView,
  useCameraPermissions,
  useMicrophonePermissions,
  type CameraCapturedPicture,
} from 'expo-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MedienEditor, medienEditorZurueck } from '../../components/MedienEditor';
import { BILD_NEUTRAL, type EntwurfMedium } from '../../lib/medienBearbeitung';
import { InsightSheet, InsightWahl } from '../../components/InsightSheet';
import { FILTER, filterZu } from '../../constants/filter';
import { useFarbthema, colors, radius, spacing, themenStyles, typography } from '../../constants/design';
import { erlaubnisSichern } from '../../lib/kameraErlaubnis';
import { useAktionen } from '../../lib/useAktionen';
import { istWebm, WEBM_GRUND } from '../../lib/videoFormat';
import { useDaten } from '../../contexts/DatenContext';

// Kasten 15: Länge und Größe einer Video-Story — dieselbe Datei wie die Website.
const StoryRegeln = require('../../../gemeinsam/story') as typeof import('../../../gemeinsam/story');

/**
 * So lange wartet der Auslöser nach einem Objektivwechsel höchstens (iPhone). Baut das Gerät
 * dafür die Sitzung um, meldet expo-camera danach die Objektive neu (addDevice): Dann geht es
 * sofort weiter. Bleibt die Meldung einmal aus, wechselt das Gerät ohne Umbau, und niemand wartet mehr.
 */
const UMBAU_MS = { unklar: 1500, ja: 4000, nein: 0 };

type Mode = 'photo' | 'video';
type Stufe = ReturnType<typeof videoQualitaet>;

/**
 * Ein Schritt zurück in der offenen Kamera: Blatt → Zielfrage → Aufnahme → Sucher.
 * Für Zurück-Taste, Escape, Browser-Zurück und `onRequestClose`; false = nichts mehr zu schließen.
 */
/** Läuft gerade Timer, Foto oder Video? Dann darf sich nichts davorschieben. */
export const kameraBelegt = { current: false };
export const kameraZurueck: { current: (() => boolean) | null } = { current: null };

interface Props {
  /** Als Unterpunkt der oberen Leiste, also ohne Schliessen-Schaltflaeche. */
  embedded?: boolean;
  /** Platz, den die obere Leiste braucht. Das Bild läuft dahinter durch, die Knöpfe stehen darunter. */
  oben?: number;
  onClose: () => void;
  /** Kasten 11.4: mit Art, damit ein Video als Video in die Story geht. Der Filter geht als Vorgabe in die Bearbeitung. */
  onCaptured?: (uri: string, mediaTyp: 'image' | 'video', filter: string) => void;
  /** Aufnahme in einen Chat schicken. */
  onAnChat?: (uri: string) => void;
  /**
   * Steht das Ziel schon fest — die Kamera kam aus einem Chat —, geht die
   * Aufnahme ohne Rückfrage dorthin. `false` heißt: hat nicht geklappt oder
   * geht noch weiter, die Aufnahme bleibt stehen.
   */
  direktZu?: (uri: string, sekunden: number | undefined, melden: (text: string) => void, medium: KameraMedium) => void | boolean | Promise<void | boolean>;
  /** Die Kamera steht in einem eigenen Fenster: Meldungen der App lägen dahinter, sie zeigt sie selbst. */
  imFenster?: boolean;
  /** OF Allein 16: „Bearbeiten“ an der fertigen Aufnahme anbieten (Beitrag, Reel, Querformat). */
  bearbeitbar?: boolean;
  zielVideo?: boolean;
  /** Das Ziel nimmt nur Fotos an (Chat, Ortsseite): kein Videomodus, keine Videos aus der Galerie. */
  nurFoto?: boolean;
  /**
   * Die Kamera kam über das Plus an der eigenen Story.
   *
   * Henrik, 07.09.2026: "Story-Plus-Button zeigt unnötig „Was möchtest du
   * damit machen"-Dialog (nur bei normaler Kamera nötig)." Wer auf das Plus
   * an der Story tippt, hat das Ziel schon genannt. Die Frage danach ist eine
   * Rückfrage nach etwas, das gerade gesagt wurde.
   */
  zielStory?: boolean;
  /** Womit die Kamera aufgeht. „Reels“ und „Querformat“ im Erstellen-Menü beginnen mit Video. */
  startModus?: Mode;
  /**
   * Die Aufnahme liegt beim Aufrufer, wenn die Kamera unterwegs abgebaut wird
   * (Story-Bearbeitung, Beitragsformular). Zurück führt dann wieder zu ihr.
   */
  medium?: KameraMedium | null;
  onMedium?: (m: KameraMedium | null) => void;
  onNotice: (message: string) => void;
}

/*
 * Punkt 17: die Kamera nimmt auf und fragt danach, was mit der Aufnahme
 * geschehen soll. Vorher landete jedes Foto stillschweigend in der Story —
 * wer es jemandem schicken wollte, musste den Umweg über den Chat nehmen.
 *
 * Seit Kasten 9 (24.12.2026) erst nach „Weiter“ und bildschirmfüllend.
 * Gefragt wird nur, wenn das Ziel wirklich offen ist. Kam die Kamera aus
 * einem Chat (`direktZu`) oder vom Plus an der eigenen Story (`zielStory`),
 * steht es schon fest.
 *
 * WARUM „ALS BEITRAG VERÖFFENTLICHEN" HIER NICHT MEHR STEHT
 *
 * Henrik, 07.09.2026: „Beiträge nur Videos, nicht Messenger — Messenger
 * privat/nummerbasiert, Videos öffentlich." Das ist keine Geschmacksfrage,
 * sondern die Trennlinie zwischen den beiden Bereichen der App. Ein Knopf,
 * der aus der privaten Kamera heraus etwas öffentlich stellt, führt genau
 * über diese Linie — und zwar aus Versehen, denn er stand zwischen drei
 * Zielen, die alle im Messenger bleiben. Beiträge entstehen im Videos-Bereich.
 */
const ZIELE = [
  /*
   * Der Insight steht bewusst oben. Er ist die Gattung, fuer die diese
   * Kamera im Handbuch ueberhaupt da ist — eine Aufnahme an ausgewaehlte
   * Personen, die fuer die Insight Time zaehlt. Bis zum 01.09.2026 gab es
   * ihn hier gar nicht: die Kamera kannte nur Story, Chat und Beitrag.
   */
  { key: 'insight', label: 'Als Insight senden', icon: 'flash-outline' as const },
  { key: 'story', label: 'Zu deiner Story hinzufügen', icon: 'camera-outline' as const },
  { key: 'chat', label: 'An einen Chat senden', icon: 'chatbubble-outline' as const },
];

export const CameraScreen = ({
  embedded = false,
  oben,
  onClose,
  onCaptured,
  onAnChat,
  direktZu,
  zielVideo = false,
  nurFoto = false,
  zielStory = false,
  startModus,
  imFenster = false,
  bearbeitbar = false,
  medium: mediumAussen,
  onMedium,
  onNotice: onNoticeAussen,
}: Props) => {
  const { meldung, melden, meldungWeg } = useMeldung();
  const onNotice = imFenster ? melden : onNoticeAussen;
  useFarbthema();
  const insets = useSafeAreaInsets();
  const aktionen = useAktionen(onNotice);
  const { neuLaden, users } = useDaten();
  // Bunny nimmt nur MP4 an. Browser, die keines aufnehmen (Firefox), bieten Video gar nicht erst an.
  const videoGeht = Platform.OS !== 'web' || webVideoGeht();
  const modi: Mode[] = nurFoto || (!videoGeht && !zielVideo) ? ['photo'] : zielVideo ? ['video'] : ['photo', 'video'];
  const [mode, setMode] = useState<Mode>(zielVideo ? 'video' : nurFoto || !videoGeht ? 'photo' : startModus ?? 'photo');
  const [modiAuf, setModiAuf] = useState(false);
  const [feldAuf, setFeldAuf] = useState(false);
  const [busy, setBusy] = useState(false);
  const [buehne, setBuehne] = useState({ w: 0, h: 0 });

  const [mediumInnen, setMediumInnen] = useState<KameraMedium | null>(null);
  const medium = onMedium ? mediumAussen ?? null : mediumInnen;
  const mediumSetzen = (m: KameraMedium | null) => {
    if (!m) setZielFrage(false);
    (onMedium ?? setMediumInnen)(m);
  };
  const [zielFrage, setZielFrage] = useState(false);
  const [bearbeitet, setBearbeitet] = useState(false);
  const [insightOffen, setInsightOffen] = useState(false);
  /** Text am Weiter-Knopf, solange gesendet oder umgerechnet wird. */
  const [wartet, setWartet] = useState<string | null>(null);
  const brenner = useRef<Brenner>(null);

  // Einstellungen (9.6). Alle wirken auf die Aufnahme, was hier nicht wirken kann, wird nicht angeboten.
  const [filter, setFilter] = useState('keiner');
  const [blitz, setBlitz] = useState<Blitz>('off');
  const [verhaeltnis, setVerhaeltnis] = useState<Verhaeltnis>('voll');
  const [timer, setTimer] = useState<number>(0);
  const [videoStufe, setVideoStufe] = useState<Stufe>(videoQualitaet());
  const kanteHoechstens = aktuelleVorgabe().bildKante;
  const [fotoKante, setFotoKante] = useState<number | null>(kanteHoechstens);

  const kamera = useRef<CameraView>(null);
  // Browser: eigene Videoaufnahme, expo-camera kann dort nicht aufnehmen (Paket B Teil 2).
  const webAufnahme = useRef<WebAufnahme | null>(null);
  const weg = useRef(false);
  useEffect(() => {
    weg.current = false;
    return () => { weg.current = true; zaehlung.current++; webAufnahme.current?.stop(); };
  }, []);
  const [erlaubnis, erlaubnisFragen] = useCameraPermissions();
  const [mikro, mikroFragen] = useMicrophonePermissions();
  const [kameraBereit, setKameraBereit] = useState(false);
  const bereitRef = useRef(false);
  bereitRef.current = kameraBereit;
  const [richtung, setRichtung] = useState<'back' | 'front'>('back');
  const vorne = richtung === 'front';
  const [laeuft, setLaeuft] = useState(false);
  const [sekunden, setSekunden] = useState(0);
  const [zaehler, setZaehler] = useState<number | null>(null);
  const zaehlung = useRef(0);
  /** Der laufende Auslöseversuch; 0 = keiner. Ein Ref, damit auch zwei schnelle Drücke nur einen starten. */
  const versuch = useRef(0);
  const [startet, setStartet] = useState(false);
  /** Die laufende Videoaufnahme: `stopp` gilt auch, bevor der Browser das Mikrofon freigibt. */
  const lauf = useRef({ stopp: false, los: () => {} });
  const gesperrt = busy || laeuft || startet || zaehler !== null;
  useEffect(() => {
    kameraBelegt.current = gesperrt;
    return () => { kameraBelegt.current = false; };
  }, [gesperrt]);

  /*
   * Kasten 11.7: beim Öffnen gleich fragen. Vorher kam die Frage erst mit dem
   * Auslöser — und der meldete direkt danach „Die Kamera ist noch nicht
   * bereit", weil die Vorschau in diesem Moment erst entstand. Die Story-
   * Aufnahme schlug so beim ersten Versuch immer fehl.
   */
  useEffect(() => {
    if (erlaubnis && !erlaubnis.granted && erlaubnis.canAskAgain) void erlaubnisFragen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erlaubnis?.status]);

  /*
   * Das Mikrofon beim Wechsel auf Video fragen, nicht erst beim Auslösen: Das
   * iPhone hängt den Ton beim Umstellen an, Android bricht die Aufnahme ohne
   * Erlaubnis ab. Wer ablehnt, nimmt stumm auf (`mute` unten).
   */
  useEffect(() => {
    if (Platform.OS !== 'web' && mode === 'video' && erlaubnis?.granted && mikro && !mikro.granted && mikro.canAskAgain) void mikroFragen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, erlaubnis?.granted, mikro?.status]);

  // Während eine Aufnahme angesehen wird, ist die Kamera aus; danach beginnt sie neu.
  const kameraAn = !!erlaubnis?.granted && !medium;
  useEffect(() => { if (!kameraAn) setKameraBereit(false); }, [kameraAn]);

  /*
   * Android baut die Vorschau bei Modus- und Kamerawechsel neu auf: `ratio`
   * wirkt nur beim Anlegen, und der Bildschirmblitz wirft, solange noch die
   * Rückkamera angebunden ist (ExpoCameraView.setCameraFlashMode). Dazwischen
   * liegt eine Pause, denn die alte Vorschau löst beim Verschwinden alle
   * Kameras (cleanupCamera → unbindAll), auch eine schon angebundene neue.
   */
  const sitz = Platform.OS === 'android' ? mode + richtung : '';
  const [gebaut, setGebaut] = useState(sitz);
  const umbau = gebaut !== sitz;
  const grad = useGeraeteLage(laeuft, kameraAn && !umbau);
  useEffect(() => {
    if (!umbau) return;
    setKameraBereit(false);
    const uhr = setTimeout(() => setGebaut(sitz), 300);
    return () => clearTimeout(uhr);
  }, [umbau, sitz]);

  /** Bis zu 3 s auf die Vorschau warten, statt sofort aufzugeben. */
  const aufBereitWarten = async () => {
    for (let i = 0; i < 30 && !bereitRef.current; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    return bereitRef.current;
  };

  /* ------------------------------------------------ Was die Kamera kann */
  const [webKamera, setWebKamera] = useState<WebKamera | null>(null);
  /** Objektiv für alles unter 1×; null, solange keines gemeldet ist. */
  const [weite, setWeite] = useState<string | null>(null);
  const zoomArt = useMemo<ZoomArt | null>(() => {
    if (Platform.OS === 'web') return webKamera?.zoom ? { art: 'web', ...webKamera.zoom } : null;
    return Platform.OS === 'ios' ? { art: 'ios', weit: !!weite && !vorne } : { art: 'android' };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [webKamera?.zoom?.min, webKamera?.zoom?.max, !!weite, vorne]);
  const [stellung, setStellung] = useState(0);
  const zoomSchluessel = zoomArt ? JSON.stringify(zoomArt) : '';
  /** Ist das weite Objektiv an? Ein Ref genügt: Er ändert sich nur zusammen mit der Stellung. */
  const warWeit = useRef(false);
  /** Objektivwechsel: wann der letzte, wie viele noch ohne Meldung sind (jeder Umbau meldet sich einmal), und ob dieses Gerät dabei umbaut. */
  const wechsel = useRef({ seit: 0, offen: 0, weit: false, umbau: 'unklar' as keyof typeof UMBAU_MS });
  useEffect(() => { if (zoomArt) { warWeit.current = false; setStellung(zoomStart(zoomArt)); } }, [zoomSchluessel]); // eslint-disable-line react-hooks/exhaustive-deps
  const zoom = zoomArt ? zoomWert(zoomArt, stellung, warWeit.current) : null;
  const objektivWeit = !!zoom?.weit;
  // Erst hier zählen, nicht beim Ziehen: Nur was gezeichnet wurde, hat die Kamera bekommen.
  useEffect(() => {
    const w = wechsel.current;
    if (w.weit === objektivWeit) return;
    w.weit = objektivWeit; w.seit = Date.now(); w.offen++;
  }, [objektivWeit]);

  // Der Browser nennt Zoom, Licht und Größe erst, wenn der Strom läuft.
  const webStufe = Number.parseInt(videoStufe, 10);
  useEffect(() => {
    if (Platform.OS !== 'web' || !kameraAn) return;
    let aus = false;
    setWebKamera(null);
    (async () => {
      for (let i = 0; i < 40 && !aus; i++) {
        await new Promise((r) => setTimeout(r, 150));
        const k = webKameraLesen();
        if (!k || (i < 4 && !k.zoom)) continue;
        if (!aus) setWebKamera(k);
        return;
      }
    })();
    return () => { aus = true; };
  }, [kameraAn, richtung, kameraBereit]);
  const webLicht = blitz === 'on' && !!webKamera?.licht;
  const webStellen = (licht = false) => webKameraStellen({
    ...(zoom && zoomArt?.art === 'web' ? { zoom: zoom.wert } : {}),
    ...(webKamera?.licht ? { licht } : {}),
    ...(mode === 'video' && webKamera && webKamera.kurz >= 480 ? { kurz: Math.min(webStufe, webKamera.kurz) } : {}),
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || !webKamera || !kameraAn) return;
    void webStellen(laeuft && webLicht).then(() => {
      const k = webKameraLesen();
      if (k && !weg.current) setWebKamera((v) => (v && (v.breite !== k.breite || v.hoehe !== k.hoehe) ? { ...v, breite: k.breite, hoehe: k.hoehe } : v));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom?.wert, mode, webStufe, !!webKamera, kameraAn]);

  const blitze = blitzWahl(Platform.OS, mode === 'video', vorne, !!webKamera?.licht);
  const blitzJetzt: Blitz = blitze.includes(blitz) ? blitz : 'off';

  /* ------------------------------------------------- Wo das Bild liegt */
  const platzOben = oben ?? insets.top;
  /*
   * Ein Video lässt sich hier nicht zuschneiden. Damit das gespeicherte Video
   * der Vorschau entspricht, hat sie das Seitenverhältnis der Aufnahme: 16:9,
   * auf dem iPhone in 480p 4:3 (AVCaptureSession.Preset.vga640x480).
   */
  const quer = buehne.w > buehne.h;
  const videoFest = mode !== 'video' ? undefined
    : Platform.OS === 'web' ? (webKamera?.hoehe ? webKamera.breite / webKamera.hoehe : undefined)
    : ((r) => (quer ? 1 / r : r))(Platform.OS === 'ios' && videoStufe === '480p' ? 3 / 4 : 9 / 16);
  const bild = rahmen(buehne.w, buehne.h, mode === 'video' ? 'voll' : verhaeltnis, platzOben, videoFest);

  /* ------------------------------------------------------------- Zoom */
  const griff = useRef({ abstand: 0, start: 0 });
  const zoomStand = useRef({ zoomArt, stellung, frei: false });
  zoomStand.current = { zoomArt, stellung, frei: !busy && !medium };
  const stellen = (p: number) => {
    const art = zoomStand.current.zoomArt;
    if (!art) return;
    // Das Objektiv wechselt während einer Aufnahme nicht: der Schnitt bräche sie ab.
    const neu = Math.min(1, Math.max(0, laeuft || startet ? zoomHalten(art, p, warWeit.current) : p));
    warWeit.current = zoomWert(art, neu, warWeit.current).weit;
    setStellung(neu);
  };
  const stellenRef = useRef(stellen);
  stellenRef.current = stellen;
  const rasten = () => { const { zoomArt: z, stellung: p } = zoomStand.current; if (z) stellenRef.current(zoomRasten(z, p)); };
  const rastenRef = useRef(rasten);
  rastenRef.current = rasten;
  const abstand = (e: GestureResponderEvent) => {
    const [a, b] = e.nativeEvent.touches;
    return a && b ? Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY) : 0;
  };
  const zweiFinger = useRef(PanResponder.create({
    onStartShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2 && zoomStand.current.frei,
    onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2 && zoomStand.current.frei,
    onPanResponderGrant: (e) => { griff.current = { abstand: abstand(e), start: zoomStand.current.stellung }; },
    onPanResponderMove: (e) => {
      const d = abstand(e);
      const z = zoomStand.current.zoomArt;
      if (!d || !z) return;
      if (!griff.current.abstand) griff.current = { abstand: d, start: zoomStand.current.stellung };
      stellenRef.current(zoomGriff(z, griff.current.start, d / griff.current.abstand));
    },
    onPanResponderRelease: () => rastenRef.current(),
    onPanResponderTerminate: () => rastenRef.current(),
  })).current;

  /* --------------------------------------------- Aufnahme übernehmen */
  /** Was mit einer fertigen Aufnahme geschieht — einerlei woher sie kommt: erst ansehen. */
  const uebernehmen = (m: Omit<KameraMedium, 'filter'>): boolean => {
    if (m.typ === 'video' && istWebm(m.mime, m.uri)) { onNotice(WEBM_GRUND); return false; }
    if (zielVideo) {
      const fehler = m.typ !== 'video' ? 'Bitte ein Video aufnehmen oder wählen.' : Reel.pruefen(m.sekunden);
      if (fehler) { onNotice(fehler); return false; }
    }
    // Kasten 15: ein Galerie-Video über 60 s oder 50 MB wird keine Story.
    const grund = zielStory && m.typ === 'video' ? StoryRegeln.videoPruefen({ sekunden: m.sekunden, bytes: m.bytes }) : null;
    if (grund) { onNotice(grund); return false; }
    setFeldAuf(false);
    setModiAuf(false);
    // Ein Video fürs Beitragsformular kann keinen Filter tragen.
    mediumSetzen({ ...m, filter: m.typ === 'video' && direktZu ? 'keiner' : filter });
    return true;
  };

  /** Ein Bild oder Video aus der Galerie holen. `kuerzen`: zweiter Anlauf für ein zu langes Story-Video. */
  const ausGalerie = async (kuerzen = false) => {
    setBusy(true);
    let nochmal = false;
    try {
      // Ohne Bearbeitung liefert iOS die ursprüngliche MP4 statt eines neu verpackten
      // QuickTime-Videos; dafür braucht es die Erlaubnis für die Mediathek.
      let original = false;
      const videos = kuerzen || zielStory || mode === 'video';
      if (videos && !kuerzen) {
        const zugriff = await ImagePicker.requestMediaLibraryPermissionsAsync();
        // Für die Story geht es auch ohne: iOS verpackt das Video dann neu, Fotos betrifft es gar nicht.
        if (!zugriff.granted && !zielStory) { onNotice('Zugriff auf die Galerie nicht möglich'); return; }
        original = zugriff.granted;
      }
      const ergebnis = await ImagePicker.launchImageLibraryAsync({
        // Kasten 15: für die Story Foto ODER Video, wie bei Instagram.
        mediaTypes: kuerzen ? ['videos'] : zielStory ? ['images', 'videos'] : mode === 'photo' ? ['images'] : ['videos'],
        // Kasten 9.7: Die Bearbeitung von iOS schnitt jedes Foto quadratisch zu. Nur zum Kürzen eines Videos bleibt sie.
        allowsEditing: kuerzen,
        ...(original ? { videoExportPreset: ImagePicker.VideoExportPreset.Passthrough } : {}),
        quality: 1,
        // Ohne eigene Vorgabe reicht iOS das ungekürzte Original weiter (MediaHandler, passthrough).
        ...(kuerzen ? { videoExportPreset: ImagePicker.VideoExportPreset.H264_1920x1080, videoMaxDuration: StoryRegeln.VIDEO_SEKUNDEN_HOECHSTENS } : {}),
      });
      if (ergebnis.canceled || !ergebnis.assets.length) return;
      const wahl = ergebnis.assets[0];
      const istVideoWahl = wahl.type === 'video' || (!wahl.type && mode === 'video');
      if (!istVideoWahl) {
        const foto = await fotoAufbereiten(wahl.uri, { kante: fotoKante });
        uebernehmen({ ...foto, typ: 'image' });
        return;
      }
      // duration kommt vom Gerät in Millisekunden, im Browser in Sekunden.
      const dauer = wahl.duration ? wahl.duration / (Platform.OS === 'web' ? 1 : 1000) : null;
      const passt = uebernehmen({ uri: wahl.uri, typ: 'video', sekunden: dauer, bytes: wahl.fileSize ?? null, mime: wahl.mimeType, breite: wahl.width || undefined, hoehe: wahl.height || undefined });
      nochmal = !passt && Platform.OS === 'ios' && !kuerzen && zielStory;
    } catch {
      onNotice('Dieses Medium ließ sich nicht öffnen');
    } finally {
      if (!weg.current) setBusy(false);
    }
    if (nochmal && !weg.current) { onNotice('Zu groß für eine Story. Wähle das Video noch einmal und kürze es.'); await ausGalerie(true); }
  };

  /**
   * Der Ausloeser. Foto: ein Druck, ein Bild. Video: der erste Druck startet,
   * der zweite beendet — `recordAsync` gibt die Datei erst zurueck, wenn
   * `stopRecording` gerufen wurde. Mit Timer läuft vorher ein Zähler, ein
   * zweiter Druck bricht ihn ab.
   */
  const ausloesen = async () => {
    if (laeuft) {
      lauf.current.stopp = true;
      lauf.current.los();
      if (Platform.OS === 'web') webAufnahme.current?.stop();
      else kamera.current?.stopRecording();
      return;
    }
    if (zaehler !== null) { zaehlung.current++; versuch.current = 0; setZaehler(null); return; }
    if (versuch.current) return;
    const nr = ++zaehlung.current;
    versuch.current = nr;
    try {
      await aufnehmen(nr);
    } finally {
      // Ein abgebrochener Countdown wacht später auf: Er darf dem neuen Versuch nichts wegnehmen.
      if (versuch.current === nr) { versuch.current = 0; if (!weg.current) setStartet(false); }
    }
  };

  const aufnehmen = async (nr: number) => {
    // Kasten 11.7: abgelehnt heißt Hinweis mit Knopf in die Einstellungen.
    if (!(await erlaubnisSichern('kamera', erlaubnis, erlaubnisFragen, 'für die Aufnahme'))) {
      return onNotice('Ohne Kamerazugriff geht die Aufnahme nicht');
    }
    setFeldAuf(false);
    setModiAuf(false);
    if (timer) {
      for (let i = timer; i > 0; i--) {
        setZaehler(i);
        await new Promise((r) => setTimeout(r, 1000));
        if (zaehlung.current !== nr) return;
      }
      setZaehler(null);
    }
    setStartet(true);
    // Der Objektivwechsel läuft im Gerät nebenher und nimmt den Kameraeingang kurz heraus: Eine Aufnahme mittendrin bräche ab.
    const w = wechsel.current;
    while (w.offen && Date.now() - w.seit < UMBAU_MS[w.umbau]) await new Promise((r) => setTimeout(r, 50));
    if (w.offen && w.umbau === 'unklar') w.umbau = 'nein';
    w.offen = 0;
    if (!(await aufBereitWarten()) || !kamera.current) {
      if (weg.current) return;
      return onNotice('Die Kamera startet nicht. Schließe andere Apps, die sie nutzen, und versuche es noch einmal.');
    }
    if (weg.current) return;
    if (mode === 'video') await videoAufnehmen(kamera.current);
    else await fotoAufnehmen(kamera.current);
  };

  const videoAufnehmen = async (sicht: CameraView) => {
    if (!videoGeht) return onNotice('Dieser Browser kann keine Videos aufnehmen. Wähle eins aus der Galerie.');
    const grenze = zielVideo ? Reel.MAX_SEKUNDEN : StoryRegeln.VIDEO_SEKUNDEN_HOECHSTENS;
    const meiner = { stopp: false, los: () => {} };
    lauf.current = meiner;
    const vorherStopp = new Promise<null>((los) => { meiner.los = () => los(null); });
    setLaeuft(true);
    setSekunden(0);
    const beginn = Date.now();
    const uhr = setInterval(() => setSekunden(Math.floor((Date.now() - beginn) / 1000)), 500);
    try {
      if (Platform.OS === 'web') {
        if (webLicht) await webStellen(true);
        // Stopp während der Mikrofonfrage gibt die Kamera sofort frei; die späte Antwort räumt sich selbst weg.
        webAufnahme.current = await Promise.race([
          webVideoStarten(grenze, StoryRegeln.VIDEO_BYTES_HOECHSTENS, () => meiner.stopp || weg.current), vorherStopp,
        ]);
        if (!webAufnahme.current) return; // schon vor dem Start beendet
        const video = await webAufnahme.current.ergebnis;
        if (weg.current) return;
        const k = webKameraLesen();
        uebernehmen({ uri: video.uri, typ: 'video', sekunden: Math.min(grenze, video.sekunden), bytes: video.bytes, breite: k?.breite, hoehe: k?.hoehe });
        return;
      }
      /*
       * Kasten 15: Länge und Größe aus gemeinsam/story.js — die Website
       * hält beim Aufnehmen dieselben Grenzen ein. maxFileSize ist die
       * Grenze des Speichers; ohne sie scheiterte eine lange Aufnahme in
       * hoher Auflösung erst beim Hochladen.
       */
      const grenzen = {
        maxDuration: zielVideo ? Reel.MAX_SEKUNDEN : StoryRegeln.VIDEO_SEKUNDEN_HOECHSTENS,
        maxFileSize: StoryRegeln.VIDEO_BYTES_HOECHSTENS,
      };
      const ios = Platform.OS === 'ios' ? iosAufnahme(videoStufe) : null;
      let video;
      try {
        video = await sicht.recordAsync(ios ? { ...grenzen, codec: ios.codec } : grenzen);
      } catch (e) {
        // Kennt das Gerät H.264 hier nicht, scheitert schon der Start: dann ohne Vorgabe.
        if (!ios || Date.now() - beginn > 1000) throw e;
        video = await sicht.recordAsync(grenzen);
      }
      if (video?.uri && !weg.current) uebernehmen({ uri: video.uri, typ: 'video', sekunden: Math.min(grenze, (Date.now() - beginn) / 1000), geraetefest: Platform.OS === 'android' });
    } catch {
      if (!weg.current) onNotice('Die Aufnahme ist fehlgeschlagen');
    } finally {
      clearInterval(uhr);
      webAufnahme.current = null;
      if (Platform.OS === 'web' && webLicht) void webStellen(false);
      if (!weg.current) setLaeuft(false);
    }
  };

  const fotoAufnehmen = async (sicht: CameraView) => {
    setBusy(true);
    try {
      if (Platform.OS === 'web' && webLicht) { await webStellen(true); await new Promise((r) => setTimeout(r, 400)); }
      const foto: CameraCapturedPicture | undefined = await sicht.takePictureAsync({
        quality: 0.9,
        // Nur Web (expo-camera): sonst PNG – der Medienspeicher nimmt Fotos als JPEG.
        imageType: 'jpg',
        // Die Vorschau der Frontkamera ist gespiegelt; das Bild soll ihr entsprechen (Gerät: `mirror` unten).
        isImageMirror: Platform.OS === 'web' && webVorne(),
      });
      if (!foto?.uri || weg.current) return;
      const fertig = await fotoAufbereiten(foto.uri, { vorschau: bild.w / bild.h, kante: fotoKante });
      if (!weg.current) uebernehmen({ ...fertig, typ: 'image' });
    } catch (e: any) {
      console.warn('[kamera] Foto:', e?.message ?? e);
      if (!weg.current) onNotice('Das Foto ist fehlgeschlagen');
    } finally {
      if (Platform.OS === 'web' && webLicht) void webStellen(false);
      if (!weg.current) setBusy(false);
    }
  };

  const kameraWechseln = () => {
    const neu = vorne ? 'back' : 'front';
    setRichtung(neu);
    onNotice(neu === 'front' ? 'Frontkamera' : 'Rückkamera');
  };

  /* ----------------------------------------------- Weiter und Zurück */
  /** Fotos für Chat und Beitrag tragen den Filter im Bild, dort gibt es kein Feld dafür. */
  const mitFilter = async (m: KameraMedium) =>
    m.typ === 'image' && m.filter !== 'keiner' ? brenner.current!.brennen(m.uri, m.filter) : m.uri;

  /*
   * Die Aufnahme geht in die Story-Bearbeitung (Kasten 11.6); hochgeladen
   * wird beim Posten (useAktionen.storyAnlegen). Der Filter geht als Vorgabe
   * mit, die Story speichert ihn als Daten.
   */
  const alsStory = (m: KameraMedium) => {
    const grund = m.typ === 'video' ? StoryRegeln.videoPruefen({ sekunden: m.sekunden, bytes: m.bytes }) : null;
    if (grund) return onNotice(grund);
    onCaptured?.(m.uri, m.typ, m.filter);
  };

  const weiter = async () => {
    if (!medium || wartet) return;
    if (zielStory) return alsStory(medium);
    if (!direktZu) return setZielFrage(true);
    // Zu groß meldet sonst erst das Hochladen, nach dem ausgefüllten Formular.
    const zuGross = bearbeitbar && medium.typ === 'video' ? StoryRegeln.videoPruefen({ bytes: medium.bytes }) : null;
    if (zuGross) return onNotice(`${zuGross} Kürze es unter „Bearbeiten“.`);
    setWartet('Einen Moment …');
    try {
      const geklappt = await direktZu(await mitFilter(medium), medium.sekunden ?? undefined, onNotice, medium);
      if (geklappt !== false) mediumSetzen(null);
    } catch (e: any) {
      console.warn('[kamera] Weiter:', e?.message ?? e);
      onNotice('Das hat nicht geklappt. Deine Aufnahme ist noch da.');
    } finally {
      if (!weg.current) setWartet(null);
    }
  };

  const zielGewaehlt = async (key: string) => {
    if (!medium) return;
    if (key === 'insight') return setInsightOffen(true);
    if (key === 'story') return alsStory(medium);
    setWartet('Einen Moment …');
    try {
      onAnChat?.(await mitFilter(medium));
    } catch (e: any) {
      console.warn('[kamera] Filter:', e?.message ?? e);
      onNotice('Der Filter ließ sich nicht anwenden. Deine Aufnahme ist noch da.');
    } finally {
      if (!weg.current) setWartet(null);
    }
  };

  // Ein Chat nimmt Fotos an, Videos überträgt er noch nicht.
  const ziele = ZIELE.filter((z) => z.key !== 'chat' || medium?.typ === 'image');

  /** Im Browser hält die Adresse die ganze Aufnahme im Speicher. */
  const freigeben = (uri?: string) => { if (Platform.OS === 'web' && uri?.startsWith('blob:')) URL.revokeObjectURL(uri); };
  /** Der Filter der Kamera wird zum Rezept, damit er sich im Editor ändern und wegnehmen lässt. */
  const alsEntwurf = (m: KameraMedium): EntwurfMedium => ({
    id: 'kamera', url: m.uri, typ: m.typ, mime: m.mime, sekunden: m.sekunden ?? undefined, bytes: m.bytes, breite: m.breite, hoehe: m.hoehe, original: m.original,
    bild: m.bild ?? (m.typ === 'image' && m.filter !== 'keiner' ? { ...BILD_NEUTRAL, filter: m.filter } : undefined), schnitt: m.schnitt,
  });
  const bearbeitungUebernehmen = (e: EntwurfMedium) => {
    if (medium?.original && medium.uri !== e.url) freigeben(medium.uri);
    mediumSetzen({ uri: e.url, typ: e.typ, geraetefest: medium?.geraetefest, mime: e.mime, sekunden: e.sekunden, bytes: e.bytes, breite: e.breite, hoehe: e.hoehe, filter: 'keiner', original: e.original, bild: e.bild, schnitt: e.schnitt });
    setBearbeitet(false);
  };

  const verwerfen = () => {
    freigeben(medium?.uri);
    freigeben(medium?.original?.url);
    mediumSetzen(null);
  };

  const zurueck = () => {
    if (wartet) return true;
    if (bearbeitet && medium) return !!medienEditorZurueck.current?.();
    if (insightOffen) { setInsightOffen(false); return true; }
    if (medium && zielFrage) { setZielFrage(false); return true; }
    if (medium) { verwerfen(); return true; }
    if (feldAuf || modiAuf) { setFeldAuf(false); setModiAuf(false); return true; }
    if (!imFenster) return false;
    if (!laeuft) onClose();
    return true;
  };
  const zurueckRef = useRef(zurueck);
  zurueckRef.current = zurueck;
  useEffect(() => {
    const meins = () => zurueckRef.current();
    kameraZurueck.current = meins;
    return () => { if (kameraZurueck.current === meins) kameraZurueck.current = null; };
  }, []);

  /**
   * Den Insight wegschicken und melden, was mit den Ketten passiert ist.
   *
   * Die Rueckmeldung nennt die neue Insight Time, wo es eine gibt. Ohne sie
   * bliebe unklar, ob der Tag gezaehlt hat — und genau darum geht es bei
   * dieser Gattung. Steht die Kette noch offen, weil die Gegenseite heute
   * nichts geschickt hat, sagt die Meldung das ebenfalls.
   */
  const insightSenden = async (wahl: InsightWahl) => {
    if (!medium) return;
    setInsightOffen(false);
    setWartet('Wird gesendet …');

    const ergebnis = await aktionen.insightSenden(wahl.empfaenger, {
      mediaUrl: medium.uri,
      mediaTyp: medium.typ,
      filter: medium.filter,
      dauer: wahl.dauer,
      einmal: wahl.einmal,
      loeschtNachStunden: wahl.loeschtNachStunden || undefined,
      gespeichert: wahl.gespeichert,
    }).finally(() => setWartet(null));
    // Nicht angekommen: Aufnahme und Frage bleiben stehen, der Grund steht als Meldung da.
    if (!ergebnis) return;
    mediumSetzen(null);

    const gezaehlt = Object.entries(ergebnis.streaks).filter(([, tage]) => tage > 0);
    if (gezaehlt.length === 1) {
      const [id, tage] = gezaehlt[0];
      onNotice(`Insight gesendet — 📷 ${tage} mit ${users[id]?.name ?? 'dieser Person'}`);
    } else if (gezaehlt.length > 1) {
      onNotice(`Insight an ${wahl.empfaenger.length} gesendet — ${gezaehlt.length} Ketten laufen`);
    } else {
      onNotice('Insight gesendet — die Kette zählt, sobald zurückgeschickt wird');
    }

    await neuLaden();
  };

  /* ---------------------------------------------------- Einstellungen */
  const filterZeile = (keys: string[]) => ['keiner', ...keys].map((k) => ({ key: k, text: filterZu(k).label }));
  const STILE = ['sw', 'sepia', 'kino', 'nacht'];
  const FARBEN = FILTER.map((f) => f.key).filter((k) => k !== 'keiner' && !STILE.includes(k));
  // „Ohne“ in einer Zeile nimmt nur weg, was in dieser Zeile gewählt ist.
  const filterSetzen = (keys: string[]) => (k: string) => { if (k !== 'keiner' || keys.includes(filter)) setFilter(k); };
  const BLITZ_TEXT = mode === 'video' ? { off: 'Aus', on: 'An', auto: '' } : { off: 'Aus', on: 'An', auto: 'Automatisch' };
  const V_TEXT = { voll: 'Voll', '4:3': '4:3', '16:9': '16:9', '1:1': '1:1' };
  const videoStufen = (['480p', '720p', '1080p', '2160p'] as Stufe[]).filter((s) =>
    Platform.OS === 'web'
      ? s !== '2160p' && !!webKamera && Number.parseInt(s, 10) <= webKamera.kurz
      // 4K füllt die 50 MB je Datei in Sekunden; angeboten nur, wer „Original“ gewählt hat.
      : s !== '2160p' || videoQualitaet() === '2160p');
  const fotoKanten = [1280, 2048, 3072].filter((k) => !kanteHoechstens || k < kanteHoechstens);
  // Ein Video trägt den Filter nur als Story oder Insight, dort steht er als Daten daneben.
  const filterGeht = mode === 'photo' || !direktZu;
  const zeilen: Einstellung[] = [
    ...(blitze.length ? [{ key: 'blitz', titel: mode === 'video' ? 'Licht' : 'Blitz', icon: 'flash-outline' as const, wert: blitzJetzt,
      wahl: blitze.map((b) => ({ key: b, text: BLITZ_TEXT[b] })), setzen: (k: string) => setBlitz(k as Blitz) }] : []),
    ...(mode === 'photo' ? [{ key: 'verhaeltnis', titel: 'Verhältnis', icon: 'crop-outline' as const, wert: verhaeltnis,
      wahl: VERHAELTNISSE.map((v) => ({ key: v, text: V_TEXT[v] })), setzen: (k: string) => setVerhaeltnis(k as Verhaeltnis) }] : []),
    { key: 'timer', titel: 'Timer', icon: 'timer-outline', wert: String(timer),
      wahl: TIMER.map((t) => ({ key: String(t), text: t ? `${t} s` : 'Aus' })), setzen: (k) => setTimer(Number(k)) },
    ...(mode === 'video' && videoStufen.length ? [{ key: 'aufloesung', titel: 'Auflösung', icon: 'resize-outline' as const, wert: videoStufen.includes(videoStufe) ? videoStufe : videoStufen[videoStufen.length - 1],
      wahl: videoStufen.map((v) => ({ key: v, text: v === '2160p' ? '4K' : v })), setzen: (k: string) => setVideoStufe(k as Stufe) }] : []),
    ...(mode === 'photo' ? [{ key: 'aufloesung', titel: 'Auflösung', icon: 'resize-outline' as const, wert: String(fotoKante ?? 0),
      wahl: [...fotoKanten, kanteHoechstens ?? 0].map((k) => ({ key: String(k), text: k ? `${k} px` : 'Original' })), setzen: (k: string) => setFotoKante(Number(k) || null) }] : []),
    ...(filterGeht ? [
      { key: 'filter', titel: 'Filter', icon: 'color-filter-outline' as const, wert: FARBEN.includes(filter) ? filter : 'keiner', wahl: filterZeile(FARBEN), setzen: filterSetzen(FARBEN) },
      { key: 'stil', titel: 'Stile', icon: 'sparkles-outline' as const, wert: STILE.includes(filter) ? filter : 'keiner', wahl: filterZeile(STILE), setzen: filterSetzen(STILE) },
    ] : []),
  ];
  const filterJetzt = filterGeht ? filter : 'keiner';
  /** Was von der Vorgabe abweicht, steht auch bei geschlossenem Feld da. */
  const stand = [
    blitzJetzt !== 'off' && (mode === 'video' ? 'Licht an' : blitzJetzt === 'on' ? 'Blitz an' : 'Blitz auto'),
    mode === 'photo' && verhaeltnis !== 'voll' && verhaeltnis,
    timer > 0 && `${timer} s`,
    mode === 'video' && videoStufe,
    filterJetzt !== 'keiner' && filterZu(filterJetzt).label,
  ].filter(Boolean) as string[];

  const uhrText = `${Math.floor(sekunden / 60)}:${String(sekunden % 60).padStart(2, '0')}`;
  // Eingebettet endet die Bühne an der unteren Leiste, sonst am Bildschirmrand.
  const unten = embedded && !medium ? 0 : insets.bottom;
  /*
   * OF Allein 29: Quer gehalten dreht sich die ganze Bedienung, nicht nur ihre
   * Symbole. Die App bleibt aufs Hochformat festgelegt; die Vorschau dreht nicht
   * mit, sie zeigt die Welt ohnehin aufrecht. Hat sich das Fenster schon selbst
   * gedreht (großes Android-Gerät, iPad), ist die Bühne quer und hier nichts zu tun.
   */
  const liegt = Math.abs(grad) === 90 && !quer;
  const ebeneGrad = liegt ? grad : 0;
  const querLage = quer || liegt;
  const flaeche = [ebene(buehne.w, buehne.h, ebeneGrad), liegt && { transform: [{ rotate: `${grad}deg` }] }];
  const rand = raender(platzOben, unten, ebeneGrad);
  const randVoll = raender(insets.top, unten, ebeneGrad);
  // Auf dem Kopf gehalten drehen nur die Symbole.
  const dreh = { transform: [{ rotate: grad === 180 ? '180deg' : '0deg' }] };
  const seitlich = { left: rand.links + spacing.lg, right: rand.rechts + spacing.lg };
  const kopf = rand.oben + (embedded && !liegt ? 0 : spacing.sm);
  // Der Auslöser bleibt am unteren Ende des Geräts, egal wie herum es liegt.
  const links = ebeneGrad === -90;
  const knopfSeite = links ? { left: rand.links + spacing.lg } : { right: rand.rechts + spacing.lg };
  const nebenKnoepfen = { left: rand.links + (links ? 120 : spacing.lg), right: rand.rechts + (links ? spacing.lg : 120) };
  const MODUS = { photo: 'Foto', video: 'Video' } as const;

  return (
    <View
      style={styles.container}
      onLayout={(e) => setBuehne({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {/* Uhrzeit und Akku stehen auf dem Kamerabild. */}
      <StatusBar barStyle="light-content" />
      {/* Das Bild: liegt hinter allem und reicht bis an die Ränder. */}
      <View style={[styles.bild, { left: bild.x, top: bild.y, width: bild.w, height: bild.h }]} testID="kamera-bild" collapsable={false}>
        {kameraAn && !umbau && bild.w > 0 && (
          /*
           * 9.8: Die Vorschau bleibt während der Aufnahme stehen. Bis zum
           * 24.12.2026 trat hier „Wird verarbeitet …“ an ihre Stelle, sobald der
           * Auslöser gedrückt war; expo-camera beendet dann die Sitzung
           * (CameraView.removeFromSuperview → stopSession). Ohne Blitz war das
           * Foto meist schneller, mit Blitz geht dessen Messung voraus.
           */
          <CameraView
            ref={kamera}
            style={styles.voll}
            facing={richtung}
            mirror={vorne}
            // `screen`: die Frontkamera leuchtet mit dem Bildschirm.
            flash={mode === 'video' ? 'off' : blitzJetzt === 'on' && vorne ? 'screen' : blitzJetzt}
            // Video kennt keinen Blitz, nur Dauerlicht. Im Browser stellt es webKameraStellen.
            enableTorch={Platform.OS !== 'web' && mode === 'video' && laeuft && blitzJetzt === 'on'}
            mode={mode === 'photo' ? 'picture' : 'video'}
            mute={!mikro?.granted}
            // Android: die Vorschau soll denselben Ausschnitt zeigen wie das 16:9-Video.
            ratio={Platform.OS === 'android' && mode === 'video' ? '16:9' : undefined}
            zoom={Platform.OS === 'web' ? undefined : zoom?.wert ?? 0}
            selectedLens={Platform.OS === 'ios' && zoom?.weit ? weite ?? undefined : undefined}
            onAvailableLensesChanged={(e) => {
              if (wechsel.current.offen) { wechsel.current.offen--; wechsel.current.umbau = 'ja'; }
              setWeite(weitLinse(e.lenses.map((l) => l.deviceType)));
            }}
            // 9.1: quer gehalten wird quer aufgenommen, auch wenn die Oberfläche hochkant bleibt.
            responsiveOrientationWhenOrientationLocked
            // E16-10 (Q53): Vorgabe aus „Medienqualität“, hier änderbar.
            videoQuality={videoStufe}
            // Wirkt auf iOS nur zusammen mit dem Codec in recordAsync.
            videoBitrate={Platform.OS === 'ios' ? iosAufnahme(videoStufe)?.bitrate : undefined}
            onCameraReady={() => setKameraBereit(true)}
          />
        )}
        {/* Der Filter liegt schon ueber dem Sucher, nicht erst ueber der
            fertigen Aufnahme — sonst waehlt man blind. */}
        {kameraAn && <FilterUeberlagerung filter={filterJetzt} sucher />}
      </View>

      {/* Fläche für zwei Finger; ein Tippen daneben schließt offene Felder. */}
      <View
        style={[styles.voll, Platform.OS === 'web' && ({ touchAction: 'none' } as any)]}
        testID="kamera-flaeche"
        {...zweiFinger.panHandlers}
        onTouchEnd={(e) => { if (!e.nativeEvent.touches.length && (feldAuf || modiAuf)) { setFeldAuf(false); setModiAuf(false); } }}
      />

      {/* Alles Folgende dreht sich mit dem Gerät. */}
      <View style={[styles.ebene, flaeche]} pointerEvents="box-none" testID="kamera-ebene" collapsable={false}>
      {erlaubnis && !erlaubnis.granted && !medium && (
        <View style={[styles.voll, styles.frage]} pointerEvents="box-none">
          <Ionicons name="camera-outline" size={34} color="rgba(255,255,255,0.4)" />
          <Text style={styles.frageText}>
            {!erlaubnis.canAskAgain
              ? 'Der Kamerazugriff ist abgelehnt. Einschalten lässt er sich in den Einstellungen des Geräts.'
              : 'All Media darf noch nicht auf die Kamera'}
          </Text>
          <Druck style={styles.erlaubnisKnopf} onPress={() => void (erlaubnis.canAskAgain ? erlaubnisFragen() : Linking.openSettings())}>
            <Text style={styles.erlaubnisText}>{erlaubnis.canAskAgain ? 'Kamera erlauben' : 'Einstellungen öffnen'}</Text>
          </Druck>
        </View>
      )}

      {/* Oben: Schließen, Stand und der eine Einstellknopf. */}
      <View style={[styles.oben, seitlich, { top: kopf }]} pointerEvents="box-none">
        {embedded ? <View style={styles.rund0} /> : (
          <Druck style={styles.rund} onPress={onClose} disabled={gesperrt} hitSlop={8} accessibilityLabel="Kamera schließen" testID="kamera-schliessen">
            <Ionicons name="close" size={24} color={colors.white} style={dreh} />
          </Druck>
        )}
        <View style={styles.standReihe} pointerEvents="none">
          {laeuft ? (
            <View style={styles.schild} testID="kamera-laeuft">
              <View style={styles.laeuftPunkt} />
              <Text style={styles.schildText}>Aufnahme läuft · {uhrText}</Text>
            </View>
          ) : stand.map((t) => <View key={t} style={styles.schild}><Text style={styles.schildText}>{t}</Text></View>)}
        </View>
        <Druck
          style={[styles.rund, feldAuf && styles.rundAn]}
          onPress={() => { setFeldAuf((v) => !v); setModiAuf(false); }}
          disabled={gesperrt}
          hitSlop={8}
          accessibilityLabel="Kamera-Einstellungen"
          accessibilityState={{ expanded: feldAuf }}
          testID="kamera-einstellungen"
        >
          <Ionicons name="options-outline" size={22} color={feldAuf ? '#0B0B0C' : colors.white} style={dreh} />
        </Druck>
      </View>

      {zaehler !== null && <View style={[styles.voll, styles.mitte]} pointerEvents="none"><Text style={[styles.zaehler, dreh]} testID="kamera-zaehler">{zaehler}</Text></View>}
      {busy && !medium && (
        <View style={[styles.voll, styles.mitte]} pointerEvents="none">
          <View style={styles.schild}><ActivityIndicator color={colors.white} /><Text style={styles.schildText}>Wird verarbeitet …</Text></View>
        </View>
      )}

      {/* Unten (quer: rechts): Modus, Zoom, Auslöser. */}
      <View style={querLage ? styles.untenQuer : [styles.unten, { paddingBottom: unten + spacing.lg }]} pointerEvents="box-none">
        {feldAuf ? (
          <View style={querLage && [styles.feldQuer, nebenKnoepfen]}>
            <EinstellFeld zeilen={zeilen} hoechstens={Math.max(150, (liegt ? buehne.w : buehne.h) - rand.oben - (querLage ? 80 : 220) - rand.unten)} onZu={() => setFeldAuf(false)} />
          </View>
        ) : (
          <View style={[styles.reihe, querLage && [styles.reiheQuer, nebenKnoepfen]]} pointerEvents="box-none">
            <View>
              {modiAuf && (
                <View style={styles.modiListe} testID="kamera-modi">
                  {modi.filter((m) => m !== mode).map((m) => (
                    <Druck key={m} style={styles.modus} testID={`kamera-modus-${m}`} onPress={() => { setMode(m); setModiAuf(false); }}>
                      <Text style={styles.modusText}>{MODUS[m]}</Text>
                    </Druck>
                  ))}
                </View>
              )}
              <Druck
                style={[styles.modus, styles.modusAn]}
                onPress={() => modi.length > 1 && setModiAuf((v) => !v)}
                disabled={gesperrt}
                testID="kamera-modus"
                accessibilityLabel={modi.length > 1 ? `Modus ${MODUS[mode]}, ändern` : `Modus ${MODUS[mode]}`}
                accessibilityState={modi.length > 1 ? { expanded: modiAuf } : undefined}
              >
                <Text style={[styles.modusText, styles.modusTextAn]}>{MODUS[mode]}</Text>
                {modi.length > 1 && <Ionicons name={modiAuf ? 'chevron-down' : 'chevron-up'} size={14} color="#0B0B0C" />}
              </Druck>
            </View>
            {zoomArt && zoom && kameraAn && (
              <Zoomlineal
                marken={zoomMarken(zoomArt)}
                stellung={stellung}
                text={zoom.text}
                offenesEnde={zoomArt.art !== 'web'}
                gesperrt={busy}
                grad={ebeneGrad}
                onStellung={(p) => stellen(zoomRasten(zoomArt, p))}
                onLos={rasten}
              />
            )}
          </View>
        )}

        <View style={querLage ? [styles.knoepfeQuer, { top: kopf + 48 }, knopfSeite] : styles.knoepfe}>
          <Druck style={styles.seite} onPress={() => void ausGalerie()} disabled={gesperrt} accessibilityLabel="Aus der Galerie wählen" testID="kamera-galerie">
            <Ionicons name="image-outline" size={22} color={colors.white} style={dreh} />
          </Druck>

          <Druck
            style={styles.ausloeser}
            onPress={() => void ausloesen()}
            disabled={busy}
            testID="kamera-ausloeser"
            accessibilityLabel={laeuft ? 'Aufnahme beenden' : zaehler !== null ? 'Timer abbrechen' : mode === 'photo' ? 'Foto aufnehmen' : 'Video aufnehmen'}
          >
            <View style={[styles.ausloeserInnen, mode === 'video' && styles.ausloeserVideo, laeuft && styles.ausloeserStop]} />
          </Druck>

          <Druck style={styles.seite} onPress={kameraWechseln} disabled={gesperrt} accessibilityLabel="Kamera drehen" testID="kamera-drehen">
            <Ionicons name="camera-reverse-outline" size={22} color={colors.white} style={dreh} />
          </Druck>
        </View>
      </View>

      {medium && !zielFrage && !bearbeitet && (
        <MediumEbene medium={medium} grad={ebeneGrad} rand={randVoll} wartet={wartet} onVerwerfen={verwerfen} onBearbeiten={bearbeitbar ? () => setBearbeitet(true) : undefined} onWeiter={() => void weiter()} />
      )}
      {medium && zielFrage && (
        <ZielEbene medium={medium} grad={ebeneGrad} ziele={ziele} rand={randVoll} quer={querLage} wartet={wartet} ruht={insightOffen} onZurueck={() => setZielFrage(false)} onZiel={(k) => void zielGewaehlt(k)} />
      )}
      </View>
      {/* Editor und Blätter bleiben hochkant: Ihre Gesten rechnen in Bildschirmrichtung. */}
      {medium && bearbeitet && (
        <MedienEditor medium={alsEntwurf(medium)} oben={platzOben} unten={unten} onAbbrechen={() => setBearbeitet(false)} onFertig={bearbeitungUebernehmen} />
      )}
      <FilterBrenner ref={brenner} />
      {imFenster && <Toast message={meldung} onHide={meldungWeg} />}

      <InsightSheet
        visible={insightOffen && !!medium}
        uri={medium?.uri ?? null}
        video={medium?.typ === 'video'}
        filter={medium?.filter ?? 'keiner'}
        onClose={() => setInsightOffen(false)}
        onSenden={insightSenden}
      />
    </View>
  );
};

const styles = themenStyles((colors) => ({
  container: { flex: 1, backgroundColor: '#0B0B0C', overflow: 'hidden' },
  voll: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  mitte: { alignItems: 'center', justifyContent: 'center' },
  ebene: { position: 'absolute' },
  bild: { position: 'absolute', overflow: 'hidden', backgroundColor: '#000' },

  frage: { alignItems: 'center', justifyContent: 'center', gap: spacing.md, paddingHorizontal: spacing.xl, paddingBottom: 90 },
  frageText: { color: '#FFFFFF', textAlign: 'center', ...typography.body },
  erlaubnisKnopf: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: radius.pill, backgroundColor: colors.brand },
  erlaubnisText: { ...typography.small, color: '#FFFFFF', fontWeight: '700' },

  oben: { position: 'absolute', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  rund0: { width: 40, height: 40 },
  rund: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  rundAn: { backgroundColor: '#FFFFFF' },
  standReihe: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  schild: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.55)' },
  schildText: { ...typography.small, color: '#FFFFFF' },
  laeuftPunkt: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#E5484D' },
  zaehler: { fontSize: 120, fontWeight: '700', color: '#FFFFFF', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 12, textShadowOffset: { width: 0, height: 2 } },

  unten: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: spacing.md, paddingHorizontal: spacing.lg },
  untenQuer: { ...{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 } as const },
  reihe: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' },
  reiheQuer: { position: 'absolute', bottom: spacing.lg },
  feldQuer: { position: 'absolute', bottom: spacing.lg },
  /* Kasten 9.4: nur der gewählte Modus steht da, die übrigen klappen darüber auf. */
  modiListe: { position: 'absolute', left: 0, bottom: 44, gap: 6 },
  modus: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minWidth: 84, height: 38, paddingHorizontal: 16, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.6)' },
  modusAn: { backgroundColor: '#FFFFFF' },
  modusText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
  modusTextAn: { color: '#0B0B0C' },

  knoepfe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  knoepfeQuer: { position: 'absolute', bottom: spacing.lg, width: 72, alignItems: 'center', justifyContent: 'space-evenly' },
  seite: { width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' },
  ausloeser: { width: 70, height: 70, borderRadius: 35, borderWidth: 4, borderColor: '#FFFFFF', padding: 4 },
  ausloeserInnen: { flex: 1, borderRadius: 27, backgroundColor: '#FFFFFF' },
  ausloeserVideo: { backgroundColor: '#E5484D' },
  /* Laeuft die Aufnahme, wird aus dem Kreis ein Quadrat: der zweite Druck beendet das Video. */
  ausloeserStop: { borderRadius: 8, margin: 12 },
}));
