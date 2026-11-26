import React, { forwardRef, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { WebView as WebViewRoh } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import { Druck } from './Druck';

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

export interface Pin {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** Die Avatarfarbe des Kontakts - dieselbe wie in der Liste darunter. */
  farbe?: string;
}

export interface KartenSteuerung {
  zoomAuf: (pinId: string) => void;
  zuruecksetzen: () => void;
}

/**
 * Die drei Kartenansichten hinter dem Ebenen-Knopf. Henrik: "Kartenansicht-
 * Umschalter (Satellit, etc.)".
 *
 * Alle drei Anbieter liefern ohne Schluessel und ohne Vertrag - es entstehen
 * keine Kosten. Dafuer gilt bei allen dreien eine Nutzungsgrenze fuer
 * automatisierte Zugriffe; fuer eine echte Veroeffentlichung braeuchte es
 * einen bezahlten Anbieter. Dieselbe Tabelle steht in `web/public/app.js`.
 */
export const KARTEN_STILE = [
  {
    key: 'standard',
    label: 'Standard',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    quelle: '© OpenStreetMap',
    maxZoom: 19,
  },
  {
    key: 'satellit',
    label: 'Satellit',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    quelle: '© Esri',
    maxZoom: 19,
  },
  {
    key: 'gelaende',
    label: 'Gelände',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    quelle: '© OpenTopoMap',
    maxZoom: 17,
  },
] as const;

interface Props {
  pins: Pin[];
  aktiv?: string | null;
  onPinPress?: (pinId: string) => void;
  hoehe?: number;
  vollbild?: boolean;
  onVollbild?: () => void;
  /**
   * Der eigene Standort. `null` heisst: nicht anzeigen. Henrik: "Standort
   * ausschalten wird nicht beachtet - der Nutzer wird noch angezeigt."
   */
  eigenerStandort?: { lat: number; lng: number } | null;
  /**
   * Nur fuer die Prueflaeufe: das Auswahlfenster der Kartenansichten steht
   * schon beim Aufbau offen. Ohne das kommt es in keinem Bild vor — der
   * Simulator laesst sich von aussen nicht antippen, und was nie fotografiert
   * wird, faellt auch nicht auf. Gegenstueck: `pruefSicht` im
   * Einstellungsbildschirm, Schalter `messenger/friendmap#karte:stile`.
   */
  pruefStilOffen?: boolean;
  /**
   * Wo die Karte beim Aufbau steht. Ohne Angabe wie bisher Mitteleuropa
   * (51.5/10, Stufe 4) — fuer die Friend-Map richtig, fuer einen einzelnen
   * Ort nicht: die Standortkarte im Explorer zeigte bis zum 28.09.2026 bei
   * jedem Ort ganz Deutschland, der Ort selbst war ein Punkt irgendwo darin.
   */
  start?: { lat: number; lng: number; zoom: number } | null;
  /** Mit welcher Kartenansicht die Karte beginnt (Index in KARTEN_STILE). */
  stilStart?: number;
  /**
   * Vorschau: die Karte ist nur ein Bild. Ziehen und Zoomen sind aus, die
   * Werkzeuge fehlen, und ein Tipp irgendwo auf die Flaeche ruft
   * `onKarteTippen`. Henrik, 21.09.2026 (Kasten 7.1): "Karte am Standort
   * antippbar -> springt in Kartenansicht wie bei der Friend-Map." Vorher
   * reagierte nur der kleine Vollbild-Knopf in der Ecke.
   */
  vorschau?: boolean;
  onKarteTippen?: () => void;
  /** Beschriftung der Vorschau fuer VoiceOver und `mac:tippen`. */
  vorschauLabel?: string;
}

/*
 * Eine Farbe aus den Daten, bevor sie in die Karte geht. Dieselbe Ueberlegung
 * wie in web/public/app.js: `profiles.color` darf jeder fuer sich selbst frei
 * setzen, also darf hier nur durch, was wirklich eine Farbe ist.
 */
const FARBE_STANDARD = '#007AFF';
function farbePruefen(wert?: string | null): string {
  const text = String(wert ?? '').trim();
  if (!text || text.length > 200) return FARBE_STANDARD;
  if (/[<>"'`;\\]/.test(text)) return FARBE_STANDARD;
  if (/^#[0-9a-f]{3,8}$/i.test(text)) return text;
  if (/^rgba?\(\s*[0-9.\s%,/]+\)$/i.test(text)) return text;
  if (/^(linear|radial)-gradient\(\s*[#0-9a-z.,()%\s-]+\)$/i.test(text)) return text;
  return FARBE_STANDARD;
}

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

const makeHtmlMap = (
  pins: Pin[],
  aktivId: string | null | undefined,
  stilIndex: number,
  start: { lat: number; lng: number; zoom: number } | null | undefined,
  vorschau: boolean
) => {
  const pinDaten = alsDaten(
    pins.map(p => ({
      id: String(p.id ?? ''),
      name: String(p.name ?? ''),
      lat: Number(p.lat),
      lng: Number(p.lng),
      farbe: farbePruefen(p.farbe),
    }))
  );
  /*
   * Die gewaehlte Ansicht, nicht immer die erste. Bis zum 28.09.2026 stand
   * hier KARTEN_STILE[0]: sobald die Karte neu aufgebaut wurde (ein anderer
   * Pin wurde aktiv), kamen die Standard-Kacheln zurueck, waehrend das
   * Schild oben links weiter "Satellit" sagte.
   */
  const stil = KARTEN_STILE[stilIndex] ?? KARTEN_STILE[0];
  const mitte = start && Number.isFinite(start.lat) && Number.isFinite(start.lng)
    ? { lat: Number(start.lat), lng: Number(start.lng), zoom: Number(start.zoom) || 12 }
    : { lat: 51.5, lng: 10, zoom: 4 };

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <!--
    "user-scalable=no" ist hier die Bedingung dafuer, dass Zoomen mit zwei
    Fingern ueberhaupt ankommt. Ohne die Angabe nimmt die WebView selbst die
    Kneifgeste entgegen und vergroessert die ganze Seite — Leaflet sieht davon
    nichts, und auf der Karte passiert nichts. Genau das war Henriks Befund
    vom 07.09.2026: "Pinch-Zoom fehlt (nur +/-)."
  -->
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <!--
    Leaflet kommt seit 22.10.2026 von unserer eigenen Website (web/public/lib/),
    nicht mehr von cdnjs (Cloudflare): kein Dritter bekommt die IP-Adresse und
    kein fremder Code laeuft in der Karte. Erst nach dem naechsten Deploy der
    Website vorhanden (Auftrag Recht/Sicherheit, Kasten RS 1).
  -->
  <link rel="stylesheet" href="https://all-media-website.onrender.com/lib/leaflet-1.9.4/leaflet.css" />
  <script src="https://all-media-website.onrender.com/lib/leaflet-1.9.4/leaflet.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; }
    /* Dasselbe noch einmal auf der Ebene des Browsers: iOS zoomt sonst die
       Seite, sobald zwei Finger aufliegen, und die Karte bleibt stehen. */
    html, body { touch-action: none; -webkit-text-size-adjust: 100%; }
    #map { width: 100%; height: 100vh; }
    .leaflet-popup-content { font-size: 14px; }
    /* Die Steuerung sitzt als echter Knopf ueber der Karte, nicht hier drin. */
    .leaflet-control-attribution { font-size: 9px; }
    .pin-label {
      background-color: rgba(0, 0, 0, 0.7);
      color: white;
      font-size: 12px;
      font-weight: 600;
      padding: 4px 8px;
      border-radius: 4px;
      border: none;
    }
    .pin-label::before { border-top-color: rgba(0, 0, 0, 0.7); }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const pins = ${pinDaten};
    const aktivId = ${alsDaten(aktivId || '')};

    /*
     * Text bleibt Text. Popup und Tooltip von Leaflet nehmen auch HTML
     * entgegen; ein Name wie <img src=x onerror=...> wuerde dort ausgefuehrt.
     * Darum immer ueber ein Element mit textContent.
     */
    function textKnoten(text) {
      const el = document.createElement('span');
      el.textContent = String(text == null ? '' : text);
      return el;
    }

    /*
     * touchZoom und zoomSnap: 0 gehoeren zusammen. Ohne zoomSnap rastet
     * Leaflet waehrend der Kneifgeste auf ganze Stufen ein — die Karte
     * ruckelt dann in Spruengen statt der Bewegung zu folgen, und es sieht
     * aus, als reagiere sie nicht.
     */
    const vorschau = ${vorschau ? 'true' : 'false'};
    const map = L.map('map', {
      zoomControl: false,
      touchZoom: !vorschau,
      dragging: !vorschau,
      doubleClickZoom: !vorschau,
      scrollWheelZoom: !vorschau,
      boxZoom: !vorschau,
      keyboard: !vorschau,
      bounceAtZoomLimits: false,
      zoomSnap: 0,
      zoomDelta: 0.6,
    }).setView([${mitte.lat}, ${mitte.lng}], ${mitte.zoom});
    window.startAnsicht = function () {
      map.setView([${mitte.lat}, ${mitte.lng}], ${mitte.zoom}, { animate: true });
    };

    // Die Kachelschicht wird beim Umschalten der Ansicht ausgetauscht, statt
    // die Seite neu zu laden - sonst springt der Ausschnitt jedes Mal zurueck.
    var kacheln = L.tileLayer('${stil.url}', {
      attribution: '${stil.quelle}',
      maxZoom: ${stil.maxZoom}
    }).addTo(map);

    window.stilSetzen = function (url, quelle, maxZoom) {
      if (kacheln) map.removeLayer(kacheln);
      kacheln = L.tileLayer(url, { attribution: quelle, maxZoom: maxZoom }).addTo(map);
    };

    // Die Knoepfe gehen weiterhin in ganzen Stufen. zoomDelta gilt nur der
    // Kneifgeste; ein Tippen auf Plus soll eine sichtbare Stufe bewegen.
    window.zoomEin = function () {
      map.zoomIn(1);
    };

    window.zoomAus = function () {
      map.zoomOut(1);
    };

    // Die eigene Nadel haengt am Schalter im Screen, nicht an der Karte.
    var ichNadeln = [];
    window.eigenenOrtSetzen = function (lat, lng) {
      ichNadeln.forEach(function (n) { map.removeLayer(n); });
      ichNadeln = [];
      if (lat === null) return;
      // Zwei Kreise: der weite blasse Ring hebt die eigene Nadel von den
      // Kontakten ab. Mit nur einem Punkt war sie von einem blauen Kontakt
      // nicht zu unterscheiden.
      ichNadeln.push(L.circleMarker([lat, lng], {
        radius: 18, fillColor: '#0a84ff', stroke: false,
        fillOpacity: 0.2, interactive: false
      }).addTo(map));
      ichNadeln.push(L.circleMarker([lat, lng], {
        radius: 8, fillColor: '#0a84ff', color: '#fff',
        weight: 3, opacity: 1, fillOpacity: 1
      }).bindPopup('Du').addTo(map));
    };

    pins.forEach(pin => {
      const isActive = pin.id === aktivId;
      const getInitials = (name) => {
        return name
          .split(' ')
          .map(w => w[0])
          .join('')
          .substring(0, 2)
          .toUpperCase();
      };
      const marker = L.circleMarker([pin.lat, pin.lng], {
        radius: isActive ? 12 : 8,
        fillColor: isActive ? '#ff3b30' : pin.farbe,
        // Weisser Rand: die Nutzerfarben sind kraeftig, aber auf einer
        // Satellitenkachel geht jede von ihnen ohne Absetzung unter.
        color: '#fff',
        weight: 2.5,
        opacity: 1,
        fillOpacity: 1
      })
        .bindPopup(textKnoten(pin.name))
        .addTo(map);

      // Label über dem Marker anzeigen wenn aktiv
      if (isActive) {
        const label = L.tooltip({
          permanent: true,
          direction: 'top',
          offset: [0, -20],
          className: 'pin-label'
        });
        label.setContent(textKnoten(pin.name));
        marker.bindTooltip(label);
      }

      // Initialen beim Herauszoomen anzeigen
      marker.on('add', function() {
        const initials = getInitials(pin.name);
        const updateLabel = () => {
          const zoom = map.getZoom();
          if (zoom < 10) {
            // Auch hier kein zusammengesetztes HTML: die Initialen kommen aus
            // dem Namen und gehen deshalb ueber textContent hinein.
            const knopf = document.createElement('div');
            knopf.setAttribute('style',
              'width:32px;height:32px;display:flex;align-items:center;' +
              'justify-content:center;border:2.5px solid white;' +
              'border-radius:50%;color:white;font-size:10px;font-weight:700');
            knopf.style.backgroundColor = pin.farbe;
            knopf.textContent = initials;
            this.setIcon(L.divIcon({
              html: knopf,
              iconSize: [32, 32],
              className: 'pin-initials'
            }));
          } else {
            this.setIcon(undefined);
          }
        };
        updateLabel();
        map.on('zoomend', updateLabel);
      });

      marker.on('click', () => {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'pin', id: pin.id }));
      });
    });
  </script>
</body>
</html>
  `;
};

export const KarteWeb = forwardRef<KartenSteuerung, Props>(
  (
    {
      pins, aktiv, onPinPress, hoehe = 320, vollbild, onVollbild, eigenerStandort, pruefStilOffen,
      start, stilStart = 0, vorschau = false, onKarteTippen, vorschauLabel,
    },
    ref
  ) => {
    const webViewRef = useRef<WebViewRoh>(null);
    const [stilIndex, setStilIndex] = useState(stilStart);
    // Fuer den Neuaufbau: das HTML soll die gerade gewaehlte Ansicht kennen,
    // ohne bei jedem Wechsel neu gebaut zu werden (stilSetzen tauscht dann
    // nur die Kachelschicht).
    const stilRef = useRef(stilStart);
    stilRef.current = stilIndex;
    /*
     * Henrik, 07.09.2026: "Kartenstil-Button switcht direkt statt
     * Auswahlfenster (Standard/Satellit/Gelände)." Wer von Standard auf
     * Gelaende will, musste vorher durch Satellit hindurch — und sah dabei
     * jedes Mal, wie die Kacheln neu luden. Jetzt liegt die Wahl offen.
     */
    const [stilOffen, setStilOffen] = useState(Boolean(pruefStilOffen));
    const stil = KARTEN_STILE[stilIndex];

    /*
     * Der eigene Ort wird nachtraeglich hineingereicht statt ins HTML
     * eingebaut: das HTML wird nur einmal aufgebaut, der Schalter im Screen
     * kann aber jederzeit umgelegt werden.
     */
    const ortHineinreichen = () => {
      const ort = eigenerStandort
        ? `${eigenerStandort.lat}, ${eigenerStandort.lng}`
        : 'null, null';
      webViewRef.current?.injectJavaScript(`window.eigenenOrtSetzen(${ort}); true;`);
    };

    React.useEffect(ortHineinreichen, [eigenerStandort?.lat ?? null, eigenerStandort?.lng ?? null]);

    const stilWaehlen = (index: number) => {
      const s = KARTEN_STILE[index];
      setStilIndex(index);
      setStilOffen(false);
      webViewRef.current?.injectJavaScript(
        `window.stilSetzen('${s.url}', '${s.quelle}', ${s.maxZoom}); true;`
      );
    };

    useImperativeHandle(ref, () => ({
      /*
       * Zoomstufe 16 statt 10. Henrik, 07.09.2026: der Sprung soll "nah
       * heranzoomen (Straßenebene)". Bei 10 sieht man das halbe Bundesland —
       * die Nadel steht dann irgendwo in einer Flaeche ohne Strassennamen,
       * und die Bewegung wirkt wie ein Fehlgriff.
       */
      zoomAuf: (pinId: string) => {
        const pin = pins.find(p => p.id === pinId);
        if (pin && webViewRef.current) {
          webViewRef.current.injectJavaScript(`
            map.setView([${pin.lat}, ${pin.lng}], 16, { animate: true });
            true;
          `);
        }
      },
      zuruecksetzen: () => {
        webViewRef.current?.injectJavaScript('window.startAnsicht(); true;');
      },
    }));

    /*
     * Das HTML nur neu bauen, wenn sich wirklich etwas an den Nadeln, dem
     * aktiven Pin oder dem Start aendert. Vorher entstand es bei jedem
     * Rendern neu; die WebView verglich zwar den Text, aber jede kleine
     * Aenderung (etwa der Stil) warf die Karte samt Ausschnitt zurueck.
     */
    const pinSchluessel = pins.map(p => `${p.id}|${p.lat}|${p.lng}|${p.name}|${p.farbe ?? ''}`).join(';');
    const startSchluessel = start ? `${start.lat}|${start.lng}|${start.zoom}` : '';
    const html = useMemo(
      () => makeHtmlMap(pins, aktiv, stilRef.current, start, vorschau),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [pinSchluessel, aktiv, startSchluessel, vorschau]
    );

    return (
      <View style={[styles.container, { height: hoehe }, vollbild && styles.containerVoll]}>
        <WebView
          ref={webViewRef}
          source={{ html }}
          style={styles.webview}
          onLoadEnd={ortHineinreichen}
          onMessage={(event) => {
            try {
              const msg = JSON.parse(event.nativeEvent.data);
              if (msg.type === 'pin' && onPinPress) {
                onPinPress(msg.id);
              }
            } catch (e) {
              console.error('WebView message parse error:', e);
            }
          }}
          scrollEnabled={false}
          /*
           * Sicherheitspruefung 03.09.2026, Fund 16.
           *
           * Ohne diese beiden Angaben darf die WebView zu jeder Adresse
           * weiternavigieren, die der angezeigte Inhalt vorgibt. Die Karte
           * traegt Pin-Namen und -Farben aus der Datenbank — also Text, den
           * andere Nutzer geschrieben haben. Ein Link darin haette die
           * WebView bisher auf eine fremde Seite fuehren koennen, die dann
           * innerhalb der App steht und ueber `postMessage` mit ihr redet.
           *
           * Die Karte selbst wird als HTML uebergeben (Quelle `about:blank`)
           * und navigiert nie irgendwohin; Kacheln, Leaflet und Bilder sind
           * Unterressourcen und von der Sperre nicht betroffen. Deshalb ist
           * es richtig, jede Navigation ausser der ersten abzulehnen.
           */
          originWhitelist={['about:blank']}
          onShouldStartLoadWithRequest={(anfrage) =>
            anfrage.url === 'about:blank' || anfrage.url.startsWith('about:')
          }
        />

        {/* Vorschau: eine durchsichtige Flaeche ueber der ganzen Karte faengt
            den Tipp ab. Als echter Knopf statt als Nachricht aus der WebView,
            damit VoiceOver und `mac:tippen` ihn finden. */}
        {vorschau && (
          <Druck
            style={StyleSheet.absoluteFill}
            onPress={onKarteTippen}
            accessibilityRole="button"
            accessibilityLabel={vorschauLabel || 'Karte öffnen'}
          />
        )}

        {/* Henrik: "Plus/Minus entfernen und durch einen diagonalen Pfeil
            ersetzen, der die Vollbildansicht oeffnet." Daneben der Umschalter
            fuer die Kartenansicht. Beide liegen als echte Knoepfe ueber der
            WebView - in der Karte selbst wuerden sie mitzoomen. */}
        {!vorschau && (
        <View style={styles.werkzeuge} pointerEvents="box-none">
          <View style={styles.zoomStack}>
            <Druck
              style={styles.werkzeug}
              onPress={() => webViewRef.current?.injectJavaScript('window.zoomEin(); true;')}
              accessibilityLabel="Hineinzoomen"
            >
              <Ionicons name="add-outline" size={18} color="#1a1d21" />
            </Druck>
            <Druck
              style={styles.werkzeug}
              onPress={() => webViewRef.current?.injectJavaScript('window.zoomAus(); true;')}
              accessibilityLabel="Herauszoomen"
            >
              <Ionicons name="remove-outline" size={18} color="#1a1d21" />
            </Druck>
          </View>
          <Druck
            style={styles.werkzeug}
            onPress={onVollbild}
            accessibilityLabel={vollbild ? 'Vollbild verlassen' : 'Karte im Vollbild'}
          >
            <Ionicons name={vollbild ? 'contract-outline' : 'expand-outline'} size={18} color="#1a1d21" />
          </Druck>
          <Druck
            style={[styles.werkzeug, stilOffen && styles.werkzeugAn]}
            onPress={() => setStilOffen((o) => !o)}
            accessibilityLabel={`Kartenansicht wählen, gerade ${stil.label}`}
          >
            <Ionicons name="layers-outline" size={18} color="#1a1d21" />
          </Druck>

          {/* Das Auswahlfenster haengt unter dem Knopf, nicht als Blatt von
              unten: es gehoert zur Karte und soll sie nicht verdecken. */}
          {stilOffen && (
            <View style={styles.stilFenster}>
              {KARTEN_STILE.map((s, i) => {
                const an = i === stilIndex;
                return (
                  <Druck
                    key={s.key}
                    style={[styles.stilZeile, an && styles.stilZeileAn]}
                    onPress={() => stilWaehlen(i)}
                    accessibilityLabel={s.label}
                  >
                    <Text style={[styles.stilText, an && styles.stilTextAn]}>{s.label}</Text>
                    {an && <Ionicons name="checkmark" size={15} color="#0a66ff" />}
                  </Druck>
                );
              })}
            </View>
          )}
        </View>
        )}

        {/* Das Schild sagt, welche Ansicht gerade gilt — der Knopf daneben
            oeffnet die Wahl. Bis zum 07.09.2026 gab es nur den Knopf, und der
            schaltete reihum weiter. */}
        {!vorschau && (
          <View style={styles.schild} pointerEvents="none">
            <Text style={styles.schildText}>{stil.label}</Text>
          </View>
        )}
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    borderRadius: 18,
    /* Derselbe Rand wie auf der Website (`margin: 0 16px`) - die beiden
       Fassungen sollen nebeneinander gleich aussehen. */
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
  werkzeuge: {
    position: 'absolute',
    right: 10,
    top: 10,
    gap: 6,
    alignItems: 'center',
  },
  zoomStack: {
    gap: 4,
  },
  werkzeug: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.94)',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
  },
  werkzeugAn: { backgroundColor: '#dbe8ff' },
  stilFenster: {
    /* Rechtsbuendig unter dem Ebenen-Knopf. `alignSelf` haelt es am rechten
       Rand, auch wenn der Text der drei Zeilen unterschiedlich breit ist. */
    alignSelf: 'flex-end',
    minWidth: 132,
    borderRadius: 11,
    paddingVertical: 4,
    backgroundColor: 'rgba(255,255,255,0.97)',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  stilZeile: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  stilZeileAn: { backgroundColor: 'rgba(10,102,255,0.08)' },
  stilText: { fontSize: 13, color: '#1a1d21' },
  stilTextAn: { fontWeight: '700', color: '#0a66ff' },

  schild: {
    position: 'absolute',
    left: 10,
    top: 10,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 9,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  schildText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1a1d21',
  },
});
