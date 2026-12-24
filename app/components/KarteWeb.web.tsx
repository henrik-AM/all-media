/*
 * Die Karte im Browser (Paket B Teil 2, 15.12.2026).
 *
 * In der App laeuft Leaflet in einer WebView (KarteWeb.tsx). Im Web gibt es
 * react-native-webview nicht, und ein iframe mit eigenem HTML scheiterte an
 * der CSP der Website (`script-src 'self'` gilt auch fuer `srcdoc`). Deshalb
 * zeichnet Leaflet hier direkt in ein <div> dieser Seite. Aufbau und Verhalten
 * kommen wie in der App aus gemeinsam/karte.js, die Knoepfe aus
 * KartenWerkzeuge.tsx.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { KartenWerkzeuge } from './KartenWerkzeuge';
import { KARTEN_STILE, nadelDaten, startAusschnitt } from './karteGemeinsam';
import type { KartenProps, KartenSteuerung } from './karteGemeinsam';
import type { KartenGriff } from '../../gemeinsam/karte';
import { leafletLaden } from '../lib/leafletLaden';

const Karte = require('../../gemeinsam/karte') as typeof import('../../gemeinsam/karte');

export { KARTEN_STILE } from './karteGemeinsam';
export type { KartenSteuerung, Pin } from './karteGemeinsam';

export const KarteWeb = forwardRef<KartenSteuerung, KartenProps>(
  (
    {
      pins, aktiv, onPinPress, personen = false, onStapel, hoehe = 320, vollbild, onVollbild, obenFrei, eigenerStandort,
      pruefStilOffen, start, stilStart = 0, vorschau = false, onKarteTippen, vorschauLabel,
    },
    ref
  ) => {
    const behaelter = useRef<HTMLDivElement | null>(null);
    const griff = useRef<KartenGriff | null>(null);
    const [bereit, setBereit] = useState(0);
    // Wie in der App: ein Tipp vor dem Aufbau wird nachgeholt.
    const vorgemerkt = useRef<[number, number, boolean] | null>(null);
    const [fehler, setFehler] = useState('');
    const [stilIndex, setStilIndex] = useState(stilStart);
    const rueckruf = useRef({ onPinPress, onStapel });
    rueckruf.current = { onPinPress, onStapel };

    const ausschnitt = startAusschnitt(start);
    const startSchluessel = `${ausschnitt.lat}|${ausschnitt.lng}|${ausschnitt.zoom}`;

    // Einmal bauen. Nadeln, Auswahl und Ansicht kommen in den Effekten darunter.
    useEffect(() => {
      let weg = false;
      let beobachter: ResizeObserver | null = null;
      leafletLaden().then((L) => {
        if (weg || !behaelter.current) return;
        const karte = Karte.erstellen(
          L,
          behaelter.current,
          { start: ausschnitt, stil: KARTEN_STILE[stilStart] ?? KARTEN_STILE[0], vorschau, personen },
          (m) => {
            if (m.type === 'pin') rueckruf.current.onPinPress?.(m.id);
            else rueckruf.current.onStapel?.(m.ids);
          }
        );
        griff.current = karte;
        // Graue Kacheln nach Hoehen- oder Vollbildwechsel vermeiden.
        if (typeof ResizeObserver !== 'undefined') {
          beobachter = new ResizeObserver(() => karte.groesse());
          beobachter.observe(behaelter.current);
        }
        setFehler('');
        setBereit((n) => n + 1);
      }).catch((e: Error) => { if (!weg) setFehler(e.message); });
      return () => {
        weg = true;
        beobachter?.disconnect();
        griff.current?.entfernen();
        griff.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [startSchluessel, stilStart, vorschau, personen]);

    const nadeln = JSON.stringify([pins.map(nadelDaten), aktiv ?? '', eigenerStandort ? nadelDaten(eigenerStandort) : null]);
    useEffect(() => {
      const [liste, wer, ich] = JSON.parse(nadeln);
      griff.current?.nadelnSetzen(liste, wer, ich);
    }, [bereit, nadeln]);

    useEffect(() => {
      griff.current?.stilSetzen(KARTEN_STILE[stilIndex]);
    }, [bereit, stilIndex]);

    useEffect(() => {
      if (!griff.current || !vorgemerkt.current) return;
      griff.current.zoomAuf(...vorgemerkt.current);
      vorgemerkt.current = null;
    }, [bereit]);

    useImperativeHandle(ref, () => ({
      zoomAuf: (pinId: string) => {
        const pin = [...pins, ...(eigenerStandort ? [eigenerStandort] : [])].find(p => p.id === pinId);
        if (!pin) return;
        if (griff.current) griff.current.zoomAuf(Number(pin.lat), Number(pin.lng), !!pin.ungefaehr);
        else vorgemerkt.current = [Number(pin.lat), Number(pin.lng), !!pin.ungefaehr];
      },
      zuruecksetzen: () => griff.current?.startAnsicht(),
    }));

    return (
      <View style={[styles.container, { height: hoehe }, vollbild && styles.containerVoll]}>
        <View style={styles.flaeche}>
          {React.createElement('div', {
            ref: behaelter,
            className: 'am-karte',
            'data-testid': 'karte-web',
            style: { width: '100%', height: '100%', touchAction: 'none' },
          })}
        </View>
        {!!fehler && (
          <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]} pointerEvents="none">
            <Text style={styles.fehler}>{fehler}</Text>
          </View>
        )}
        <KartenWerkzeuge
          hoehe={hoehe}
          stilIndex={stilIndex}
          onStil={setStilIndex}
          onEin={() => griff.current?.zoomEin()}
          onAus={() => griff.current?.zoomAus()}
          vollbild={vollbild}
          onVollbild={onVollbild}
          obenFrei={obenFrei}
          pruefStilOffen={pruefStilOffen}
          vorschau={vorschau}
          onKarteTippen={onKarteTippen}
          vorschauLabel={vorschauLabel}
        />
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    borderRadius: 18,
    /* Derselbe Rand wie in der App (KarteWeb.tsx). */
    marginHorizontal: 16,
  },
  /* Im Vollbild fuellt die Karte den Bereich - kein Rand, keine Ecken. */
  containerVoll: {
    borderRadius: 0,
    marginHorizontal: 0,
  },
  flaeche: {
    flex: 1,
    backgroundColor: '#e8e8e8',
  },
  fehler: { fontSize: 11, fontWeight: '600', color: '#1a1d21' },
});
