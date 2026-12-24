/*
 * Die Karte in der App: Leaflet in einer WebView. Der Aufbau (Nadeln, Stapel,
 * Grenzen) steht in gemeinsam/karte.js und gilt auch im Browser
 * (KarteWeb.web.tsx); die Knoepfe darueber in KartenWerkzeuge.tsx.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { WebView as WebViewRoh } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import { KartenWerkzeuge } from './KartenWerkzeuge';
import { KARTEN_QUELLE } from './karteQuelle';
import { KARTEN_STILE, LEAFLET_CSS, LEAFLET_JS, nadelDaten, startAusschnitt } from './karteGemeinsam';
import type { KartenProps, KartenSteuerung } from './karteGemeinsam';

// Weiter von hier erreichbar wie bisher (ExplorerScreen, FriendMapScreen).
export { KARTEN_STILE } from './karteGemeinsam';
export type { KartenSteuerung, Pin } from './karteGemeinsam';

/*
 * react-native-webview 13.10 deklariert die Komponente noch fuer die alten
 * React-Typen. Unter React 19 verengt TypeScript die Props deshalb auf `never`
 * und lehnt jedes einzelne Attribut ab. Der Bausatz laeuft, nur die
 * Typbeschreibung hinkt hinterher - deshalb hier einmal gerade gerueckt
 * statt an jeder Verwendungsstelle.
 */
const WebView = WebViewRoh as unknown as React.ComponentClass<
  WebViewProps & { ref?: React.Ref<WebViewRoh> }
>;

/*
 * Werte in das Skript der WebView geben — als Daten, nicht als Quelltext.
 *
 * WARUM: Bis zum 03.09.2026 wurden die Nadeln hier als JavaScript-Text
 * zusammengesetzt (`name: '${p.name}'`). Ein einziger Apostroph im Namen
 * eines Kontakts brach aus dem String aus, und alles danach lief als Code in
 * der WebView — die ueber `window.ReactNativeWebView.postMessage` in die App
 * hineinreicht und in deren Skript die Standorte aller Kartenkontakte des
 * Opfers stehen.
 *
 * JSON.stringify erzeugt gueltige Daten. Das `<` wird zusaetzlich maskiert,
 * weil ein `</script>` im Wert sonst den Block beenden wuerde — JSON allein
 * schuetzt davor nicht.
 */
const alsDaten = (wert: unknown): string =>
  JSON.stringify(wert).replace(/</g, '\\u003c').replace(/\u2028|\u2029/g, m =>
    m === '\u2028' ? '\\u2028' : '\\u2029'
  );

/*
 * Das HTML traegt nur, was sich nie aendert. Nadeln, Auswahl, eigener Ort und
 * Ansicht kommen nachtraeglich hinein (`hineinreichen`). Bis zum 23.12.2026
 * standen sie im HTML: jeder Tipp auf einen Kontakt baute die Karte neu und
 * warf den Ausschnitt zurueck — der Zoom auf die Person ging dabei verloren.
 */
const makeHtmlMap = (
  start: { lat: number; lng: number; zoom: number },
  stilIndex: number,
  vorschau: boolean,
  personen: boolean
) => `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <!--
    "user-scalable=no" ist die Bedingung dafuer, dass Zoomen mit zwei Fingern
    bei Leaflet ankommt. Ohne die Angabe vergroessert die WebView selbst die
    ganze Seite (Henrik, 07.09.2026: "Pinch-Zoom fehlt (nur +/-).").
  -->
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <!-- Leaflet vom eigenen Server (Kasten RS 1, 22.10.2026), nie von cdnjs. -->
  <link rel="stylesheet" href="${LEAFLET_CSS}" />
  <script src="${LEAFLET_JS}"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body { height: 100%; overflow: hidden; touch-action: none; overscroll-behavior: none; -webkit-text-size-adjust: 100%; -webkit-user-select: none; user-select: none; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    #map { width: 100%; height: 100%; }
    .leaflet-popup-content { font-size: 14px; }
    .leaflet-control-attribution { font-size: 9px; }
    .pin-label { background-color: rgba(0,0,0,0.7); color: white; font-size: 12px; font-weight: 600; padding: 4px 8px; border-radius: 4px; border: none; }
    .pin-label::before { border-top-color: rgba(0,0,0,0.7); }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>${KARTEN_QUELLE}</script>
  <script>
    function melden(m) { window.ReactNativeWebView.postMessage(JSON.stringify(m)); }
    if (window.L && window.Karte) {
      window.karte = Karte.erstellen(L, document.getElementById('map'), ${alsDaten({
        start,
        stil: KARTEN_STILE[stilIndex] ?? KARTEN_STILE[0],
        vorschau,
        personen,
      })}, melden);
      melden({ type: 'bereit' });
    } else {
      document.getElementById('map').textContent = 'Die Karte ließ sich nicht laden';
    }
  </script>
</body>
</html>`;

export const KarteWeb = forwardRef<KartenSteuerung, KartenProps>(
  (
    {
      pins, aktiv, onPinPress, personen = false, onStapel, hoehe = 320, vollbild, onVollbild, obenFrei, eigenerStandort,
      pruefStilOffen, start, stilStart = 0, vorschau = false, onKarteTippen, vorschauLabel,
    },
    ref
  ) => {
    const webViewRef = useRef<WebViewRoh>(null);
    const [stilIndex, setStilIndex] = useState(stilStart);
    // Zaehlt jeden fertigen Aufbau der WebView, auch nach einem Neustart durch iOS.
    const [bereit, setBereit] = useState(0);
    // Wer auf einen Kontakt tippt, bevor die Karte steht, landet danach trotzdem bei ihm.
    const vorgemerkt = useRef<[number, number, boolean] | null>(null);

    /** Ein Aufruf an die Steuerung aus gemeinsam/karte.js; Argumente nur als Daten. */
    const rufen = (name: string, ...werte: unknown[]) =>
      webViewRef.current?.injectJavaScript(
        `window.karte && window.karte.${name}(${werte.map(alsDaten).join(', ')}); true;`
      );

    const ausschnitt = startAusschnitt(start);
    const startSchluessel = `${ausschnitt.lat}|${ausschnitt.lng}|${ausschnitt.zoom}`;
    const html = useMemo(
      () => makeHtmlMap(ausschnitt, stilStart, vorschau, personen),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [startSchluessel, stilStart, vorschau, personen]
    );

    const nadeln = alsDaten([pins.map(nadelDaten), aktiv ?? '', eigenerStandort ? nadelDaten(eigenerStandort) : null]);
    useEffect(() => {
      if (bereit) webViewRef.current?.injectJavaScript(`window.karte && window.karte.nadelnSetzen.apply(null, ${nadeln}); true;`);
    }, [bereit, nadeln]);

    useEffect(() => {
      if (bereit) rufen('stilSetzen', KARTEN_STILE[stilIndex]);
    }, [bereit, stilIndex]);

    useEffect(() => {
      if (!bereit || !vorgemerkt.current) return;
      rufen('zoomAuf', ...vorgemerkt.current);
      vorgemerkt.current = null;
    }, [bereit]);

    useImperativeHandle(ref, () => ({
      zoomAuf: (pinId: string) => {
        const pin = [...pins, ...(eigenerStandort ? [eigenerStandort] : [])].find(p => p.id === pinId);
        if (!pin) return;
        if (bereit) rufen('zoomAuf', Number(pin.lat), Number(pin.lng), !!pin.ungefaehr);
        else vorgemerkt.current = [Number(pin.lat), Number(pin.lng), !!pin.ungefaehr];
      },
      zuruecksetzen: () => rufen('startAnsicht'),
    }));

    return (
      <View style={[styles.container, { height: hoehe }, vollbild && styles.containerVoll]}>
        <WebView
          ref={webViewRef}
          source={{ html }}
          style={styles.webview}
          onMessage={(event) => {
            try {
              const msg = JSON.parse(event.nativeEvent.data);
              if (msg.type === 'bereit') setBereit((n) => n + 1);
              else if (msg.type === 'pin') onPinPress?.(String(msg.id));
              else if (msg.type === 'stapel' && Array.isArray(msg.ids)) onStapel?.(msg.ids.map(String));
            } catch (e) {
              console.error('WebView message parse error:', e);
            }
          }}
          // iOS beendet WebViews im Hintergrund; ohne das bleibt die Karte danach weiss.
          // Bis zum neuen „bereit“ gilt sie nicht als bereit, sonst ginge ein Tipp dazwischen verloren.
          onContentProcessDidTerminate={() => { setBereit(0); webViewRef.current?.reload(); }}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          /*
           * Sicherheitspruefung 03.09.2026, Fund 16.
           *
           * Ohne diese beiden Angaben darf die WebView zu jeder Adresse
           * weiternavigieren, die der angezeigte Inhalt vorgibt. Die Karte
           * traegt Namen aus der Datenbank — also Text, den andere Nutzer
           * geschrieben haben. Die Karte selbst wird als HTML uebergeben
           * (Quelle `about:blank`) und navigiert nie irgendwohin; Kacheln,
           * Leaflet und Bilder sind Unterressourcen und nicht betroffen.
           */
          originWhitelist={['about:blank']}
          onShouldStartLoadWithRequest={(anfrage) =>
            anfrage.url === 'about:blank' || anfrage.url.startsWith('about:')
          }
        />
        <KartenWerkzeuge
          hoehe={hoehe}
          stilIndex={stilIndex}
          onStil={setStilIndex}
          onEin={() => rufen('zoomEin')}
          onAus={() => rufen('zoomAus')}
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
    /* Derselbe Rand wie im Browser (`margin: 0 16px`). */
    marginHorizontal: 16,
  },
  /* Im Vollbild fuellt die Karte den Bereich - kein Rand, keine Ecken. */
  containerVoll: {
    borderRadius: 0,
    marginHorizontal: 0,
  },
  webview: {
    backgroundColor: 'transparent',
  },
});
