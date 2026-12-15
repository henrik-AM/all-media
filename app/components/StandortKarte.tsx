/*
 * Die Kartenflaeche von „Standort senden" (StandortWahl.tsx) in der App:
 * Leaflet in einer WebView. Inhalt unveraendert aus StandortWahl.tsx
 * herausgezogen (Paket B Teil 2, 15.12.2026), damit der Browser eine eigene
 * Flaeche bekommt (StandortKarte.web.tsx) und Suche/Senden nur einmal stehen.
 */
import { WEBSITE } from '../../gemeinsam/erstellen';
import React, { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView as WebViewRoh } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';

// Dieselbe Typ-Begradigung wie in KarteWeb.tsx (react-native-webview 13 + React 19).
const WebView = WebViewRoh as unknown as React.ComponentClass<
  WebViewProps & { ref?: React.Ref<WebViewRoh> }
>;

export interface StandortKartenSteuerung {
  hinZu: (lat: number, lng: number) => void;
  zoomEin: () => void;
  zoomAus: () => void;
}

/*
 * Leaflet-Karte mit fester Nadel in der Mitte: man schiebt die Karte unter
 * die Nadel (WhatsApp/Uber-Muster) — zuverlaessiger als Tippen auf einen
 * Punkt, und mit dem Finger sieht man, wohin die Nadel zeigt. Nach jedem
 * Verschieben meldet die Karte ihre Mitte an die App.
 *
 * Alles, was hineingeht, sind Zahlen; kein Text aus Daten landet als
 * Quelltext im Skript (siehe alsDaten in KarteWeb.tsx).
 *
 * Leaflet kommt vom eigenen Website-Server wie in KarteWeb.tsx — bis zum
 * 07.11.2026 von cdnjs.cloudflare.com, einem Dienst, der in der
 * Datenschutzerklärung nicht steht (Richtlinie 7.1, test:recht).
 */
const KARTE_HTML = `<!DOCTYPE html>
<html><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<link rel="stylesheet" href="${WEBSITE}/lib/leaflet-1.9.4/leaflet.css" />
<script src="${WEBSITE}/lib/leaflet-1.9.4/leaflet.js"></script>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { touch-action: none; height: 100%; }
  #map { width: 100%; height: 100vh; }
  .leaflet-control-attribution { font-size: 9px; }
</style></head>
<body><div id="map"></div>
<script>
  var map = L.map('map', { zoomControl: false, zoomSnap: 0, bounceAtZoomLimits: false })
    .setView([51.1657, 10.4515], 5);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap', maxZoom: 19
  }).addTo(map);
  function melden(art) {
    var c = map.getCenter();
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: art, lat: c.lat, lng: c.lng }));
  }
  map.on('moveend', function () { melden('mitte'); });
  window.hinZu = function (lat, lng) { map.setView([lat, lng], 16, { animate: true }); };
  window.zoomEin = function () { map.zoomIn(1); };
  window.zoomAus = function () { map.zoomOut(1); };
  melden('bereit');
</script></body></html>`;

export const StandortKarte = forwardRef<StandortKartenSteuerung, { onMitte: (lat: number, lng: number) => void }>(
  ({ onMitte }, ref) => {
    const webRef = useRef<WebViewRoh>(null);
    const html = useMemo(() => KARTE_HTML, []);
    useImperativeHandle(ref, () => ({
      hinZu: (lat, lng) => webRef.current?.injectJavaScript(`window.hinZu(${Number(lat)}, ${Number(lng)}); true;`),
      zoomEin: () => webRef.current?.injectJavaScript('window.zoomEin(); true;'),
      zoomAus: () => webRef.current?.injectJavaScript('window.zoomAus(); true;'),
    }));
    return (
      <WebView
        ref={webRef}
        source={{ html }}
        style={{ backgroundColor: 'transparent' }}
        scrollEnabled={false}
        originWhitelist={['about:blank']}
        onShouldStartLoadWithRequest={(a) => a.url === 'about:blank' || a.url.startsWith('about:')}
        onMessage={(e) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if ((m.type === 'mitte' || m.type === 'bereit') && Number.isFinite(m.lat) && Number.isFinite(m.lng)) {
              onMitte(Number(m.lat), Number(m.lng));
            }
          } catch {
            /* fremde Nachricht — nichts tun */
          }
        }}
      />
    );
  }
);
