import React, { forwardRef, useEffect, useId, useImperativeHandle, useState } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEventListener } from 'expo';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Motiv } from './Motiv';
import { aktiveWiedergabe } from '../lib/tonModus';

/*
 * Die Fläche, in der ein Video wirklich läuft.
 *
 * Vorher gab es das nicht. Jeder Bildschirm zeigte ein Standbild, darüber
 * einen Wiedergabeknopf, und ein Zähler lief im Sekundentakt hoch —
 * unabhängig davon, ob überhaupt etwas abgespielt wurde. Es gab auch nichts
 * abzuspielen: die „Videos" in den Testdaten waren PNG-Dateien.
 *
 * Diese Komponente entscheidet an der Adresse, was zu tun ist:
 *
 *   - endet sie auf .mp4/.mov/.m4v/.webm → echtes Video, expo-video spielt es
 *   - sonst → das Standbild, und wenn es keines gibt, die Farbfläche aus
 *     Motiv
 *
 * Damit bleibt jeder Bildschirm unverändert benutzbar, auch wenn zu einem
 * Beitrag (noch) kein Video hinterlegt ist. Genau das ist der Normalfall bei
 * selbst aufgenommenen Bildern.
 *
 * WARUM expo-video UND NICHT expo-av
 * ----------------------------------
 * expo-av steht in package.json und bringt eine Video-Komponente mit — in
 * Expo Go (SDK 57) ist der native Teil davon aber nicht mehr enthalten. Ein
 * Import genügt, und die App startet gar nicht erst: „Cannot find native
 * module 'ExponentAV'", roter Bildschirm, nichts geht mehr. Aufgefallen ist
 * das erst im Simulator; die Typprüfung ist damit vollkommen zufrieden.
 * expo-video ist der Nachfolger und in Expo Go vorhanden.
 *
 * Die gleiche Entscheidung trifft die Website in web/public/app.js
 * (medienFlaeche) — beide Seiten müssen denselben Stand zeigen.
 */

export const istVideo = (adresse?: string) =>
  !!adresse && /\.(mp4|mov|m4v|webm)(\?.*)?$/i.test(adresse);

export interface VideoSteuerung {
  /** Auf eine Sekunde springen — für Kapitelmarken und die Fortschrittsleiste. */
  springen: (sekunde: number) => void;
  /** Abspielgeschwindigkeit, 1 ist normal. */
  tempo: (faktor: number) => void;
}

interface Props {
  /** Kennung des Beitrags — bestimmt die Ersatzfarbfläche. */
  id: string;
  /** Adresse des Videos oder des Bildes. */
  quelle?: string;
  /** Standbild, das vor dem ersten Bild und im Raster steht. */
  standbild?: string;
  /** Läuft gerade? Der Bildschirm behält die Hoheit über Start und Pause. */
  laeuft?: boolean;
  stumm?: boolean;
  schleife?: boolean;
  /** 'cover' füllt die Fläche, 'contain' zeigt das ganze Bild. */
  fuellen?: 'cover' | 'contain';
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  iconSize?: number;
  dunkel?: boolean;
  style?: ViewStyle;
  /** Meldet Stand und Gesamtlänge in Sekunden — für Zeit und Leiste. */
  onFortschritt?: (bei: number, gesamt: number) => void;
  /** Einmal am Ende, wenn nicht in Schleife gespielt wird. */
  onEnde?: () => void;
  /**
   * Kasten 15: das Video lässt sich nicht abspielen. Der Story-Betrachter
   * wartete sonst auf ein Ende, das nie kam, und blieb stehen.
   */
  onFehler?: () => void;
  /**
   * Kasten 15: Stand und Länge auf Viertelsekunden statt ganz gerundet.
   * Der Story-Balken einer 5-s-Story sprang sonst in fünf Stufen.
   */
  genau?: boolean;
  /**
   * Darf das Video überhaupt geladen werden? Ohne Quelle zeigt die Fläche nur
   * das Standbild. Der Video-Feed hält so nur das sichtbare Reel geladen: Ein angehaltener Spieler puffert trotzdem, und die
   * Liste hielt bis zu 21 davon gleichzeitig. Das ist Datenverkehr, den
   * Supabase als Egress zählt (Sperre vom 10.10.2026).
   */
  laden?: boolean;
}

export const Videoflaeche = forwardRef<VideoSteuerung, Props>(function Videoflaeche(
  {
    id,
    quelle,
    standbild,
    laeuft = false,
    stumm = true,
    schleife = false,
    fuellen = 'cover',
    icon = 'play-outline',
    iconSize = 32,
    dunkel = false,
    style,
    onFortschritt,
    onEnde,
    onFehler,
    genau = false,
    laden = true,
  },
  ref
) {
  // Ganze Sekunden für Zeitanzeigen, Viertelsekunden für den Story-Balken.
  const runden = (wert: number) => (genau ? Math.round(wert * 4) / 4 : Math.floor(wert));
  const spielbar = istVideo(quelle) && laden;
  /*
   * Ein Video, das sich nicht laden lässt, darf nicht als schwarze Fläche
   * stehen bleiben. Dann tritt das Standbild an seine Stelle — sichtbar ist
   * dasselbe wie vorher, nur ohne Wiedergabe.
   */
  const [fehler, setFehler] = useState(false);
  useEffect(() => { setFehler(false); }, [quelle, laden]);

  /*
   * useVideoPlayer ist ein Hook und muss deshalb bei jedem Aufbau laufen,
   * auch wenn es gar kein Video gibt — sonst wechselt die Zahl der Hooks
   * zwischen zwei Durchläufen und React bricht ab. Ohne Quelle bekommt er
   * null; das ist ausdrücklich erlaubt.
   */
  const spieler = useVideoPlayer(spielbar ? quelle! : null, (p) => {
    p.loop = schleife;
    p.muted = stumm;
    p.timeUpdateEventInterval = genau ? 0.25 : 0.5;
  });

  useEventListener(spieler, 'timeUpdate', ({ currentTime }) => {
    onFortschritt?.(runden(currentTime), runden(spieler.duration || 0));
  });

  /*
   * Die Laenge schon beim Laden melden, nicht erst beim Abspielen. Sonst
   * richteten sich Leiste und Kapitel bis zum ersten Play nach dem Text im
   * Beitrag ("24:10" bei einer Datei von einer Minute) — Kasten 6.4.
   */
  useEventListener(spieler, 'sourceLoad', ({ duration }) => {
    if (duration > 0) onFortschritt?.(runden(spieler.currentTime || 0), runden(duration));
  });

  useEventListener(spieler, 'playToEnd', () => {
    if (!schleife) onEnde?.();
  });

  useEventListener(spieler, 'statusChange', ({ status, error }) => {
    if (status === 'error' || error) {
      setFehler(true);
      onFehler?.();
    }
    // Beim Wechsel auf ein anderes Video entsteht ein neuer Spieler, und
    // sourceLoad kann feuern, bevor der Horcher haengt. Dann blieb die
    // Laenge aus dem Beitragstext stehen ("7:44" bei einer Minute).
    if (status === 'readyToPlay' && spieler.duration > 0) {
      onFortschritt?.(runden(spieler.currentTime || 0), runden(spieler.duration));
    }
  });

  // Und falls beides schon vorbei war, bevor die Horcher hingen: nachsehen.
  // Dieser Effekt laeuft nach den useEventListener-Effekten darueber.
  useEffect(() => {
    if (spieler.duration > 0) onFortschritt?.(runden(spieler.currentTime || 0), runden(spieler.duration));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spieler]);

  useEffect(() => { spieler.loop = schleife; }, [spieler, schleife]);
  useEffect(() => { spieler.muted = stumm; }, [spieler, stumm]);

  useEffect(() => {
    if (!spielbar || fehler) return;
    if (laeuft) spieler.play();
    else spieler.pause();
  }, [spieler, spielbar, fehler, laeuft]);

  /*
   * Ein Video, das hörbar läuft, meldet sich in lib/tonModus.ts an. Solange
   * es läuft, schweigt der Nachrichtenton — sonst müsste er die Audiositzung
   * auf „Stummschalter gilt" stellen, und das laufende Video verstummte
   * mitten im Ansehen (Kasten 20.1). Den Modus für das Video selbst setzt
   * expo-video beim Abspielen allein.
   */
  const kennung = useId();
  const hoerbar = spielbar && !fehler && laeuft && !stumm;
  useEffect(() => {
    aktiveWiedergabe(kennung, hoerbar);
    return () => aktiveWiedergabe(kennung, false);
  }, [kennung, hoerbar]);

  useImperativeHandle(ref, () => ({
    springen: (sekunde) => { spieler.currentTime = Math.max(0, sekunde); },
    tempo: (faktor) => { spieler.playbackRate = faktor; },
  }), [spieler]);

  if (!spielbar || fehler) {
    return (
      <Motiv
        id={id}
        // Ein zurückgehaltenes Video gehört nicht in ein Bild.
        bild={laden ? standbild ?? quelle : standbild}
        icon={icon}
        iconSize={iconSize}
        dunkel={dunkel}
        fuellen={fuellen}
        style={style}
      />
    );
  }

  return (
    <View style={[styles.flaeche, style]}>
      <VideoView
        player={spieler}
        /*
         * Im Browser ist die Fläche ein <video>: `inset: 0` allein streckt es
         * nicht, es bliebe in der Größe der Datei oben links stehen (24.12.2026).
         */
        style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }]}
        contentFit={fuellen}
        /* Die App hat ihre eigene Leiste; zwei übereinander sehen nach Fehler aus. */
        nativeControls={false}
        allowsPictureInPicture={false}
        // iOS legt sonst seinen Live-Text-Knopf über das Video und fängt dort das Antippen ab.
        allowsVideoFrameAnalysis={false}
        /*
         * Kasten 21: Auf Android zeichnet expo-video sonst in eine
         * SurfaceView — eine eigene Ebene des Systems, an der die
         * Farbfilter-Flächen (mixBlendMode) vorbeigehen. Mit TextureView
         * liegt das Bild im normalen Ansichtsbaum und wird mitgefiltert.
         * Fest gesetzt, weil die Eigenschaft zur Laufzeit nicht wechseln darf.
         */
        surfaceType="textureView"
      />
    </View>
  );
});

const styles = StyleSheet.create({
  flaeche: { overflow: 'hidden', backgroundColor: '#000' },
});
