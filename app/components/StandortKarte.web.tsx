/*
 * Die Kartenflaeche von „Standort senden" im Browser (Paket B Teil 2,
 * 15.12.2026). Gegenstueck zu StandortKarte.tsx: dieselbe Karte (OSM,
 * Start Deutschland, feste Nadel liegt in StandortWahl darueber), aber
 * Leaflet direkt im Dokument statt in einer WebView — siehe lib/leafletLaden.ts.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import { leafletLaden } from '../lib/leafletLaden';

export interface StandortKartenSteuerung {
  hinZu: (lat: number, lng: number) => void;
  zoomEin: () => void;
  zoomAus: () => void;
}

export const StandortKarte = forwardRef<StandortKartenSteuerung, { onMitte: (lat: number, lng: number) => void }>(
  ({ onMitte }, ref) => {
    const behaelter = useRef<HTMLDivElement | null>(null);
    const karte = useRef<any>(null);
    const melden = useRef(onMitte);
    melden.current = onMitte;
    const [fehler, setFehler] = useState('');

    useEffect(() => {
      let weg = false;
      let beobachter: ResizeObserver | null = null;
      leafletLaden().then((L) => {
        if (weg || !behaelter.current) return;
        const map = L.map(behaelter.current, { zoomControl: false, zoomSnap: 0, bounceAtZoomLimits: false })
          .setView([51.1657, 10.4515], 5);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap', maxZoom: 19,
        }).addTo(map);
        const mitteMelden = () => {
          const c = map.getCenter();
          melden.current(Number(c.lat), Number(c.lng));
        };
        map.on('moveend', mitteMelden);
        karte.current = map;
        if (typeof ResizeObserver !== 'undefined') {
          beobachter = new ResizeObserver(() => map.invalidateSize());
          beobachter.observe(behaelter.current);
        }
        // Wie 'bereit' in der App: ohne diese erste Mitte bliebe „Diesen Ort senden" gesperrt.
        mitteMelden();
      }).catch((e: Error) => { if (!weg) setFehler(e.message); });
      return () => {
        weg = true;
        beobachter?.disconnect();
        karte.current?.remove();
        karte.current = null;
      };
    }, []);

    useImperativeHandle(ref, () => ({
      hinZu: (lat, lng) => karte.current?.setView([Number(lat), Number(lng)], 16, { animate: true }),
      zoomEin: () => karte.current?.zoomIn(1),
      zoomAus: () => karte.current?.zoomOut(1),
    }));

    return (
      <View style={styles.flaeche}>
        {React.createElement('div', {
          ref: behaelter,
          className: 'am-karte',
          'data-testid': 'standort-karte-web',
          style: { width: '100%', height: '100%', touchAction: 'none' },
        })}
        {!!fehler && (
          <View style={[StyleSheet.absoluteFill, styles.mitte]} pointerEvents="none">
            <Text>{fehler}</Text>
          </View>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  flaeche: { flex: 1, backgroundColor: '#e8e8e8' },
  mitte: { alignItems: 'center', justifyContent: 'center' },
});
