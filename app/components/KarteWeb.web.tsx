/*
 * Die Karte im Browser (Paket B Teil 2, 15.12.2026).
 *
 * In der App laeuft Leaflet in einer WebView (KarteWeb.tsx). Im Web gibt es
 * react-native-webview nicht, und ein iframe mit eigenem HTML scheiterte an
 * der CSP der Website (`script-src 'self'` gilt auch fuer `srcdoc`). Deshalb
 * zeichnet Leaflet hier direkt in ein <div> dieser Seite — so wie die alte
 * Website. Verhalten wie in der App: dieselben Kacheln, Nadeln, Knoepfe,
 * Vorschau und Steuerung von aussen (zoomAuf, zuruecksetzen).
 *
 * Sicherheit: Namen kommen nur ueber textContent in Popup und Schild
 * (wie textKnoten in KarteWeb.tsx), Farben nur ueber farbePruefen.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Text } from './AppText';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Druck } from './Druck';
import { KARTEN_STILE, farbePruefen } from './karteGemeinsam';
import type { KartenSteuerung, Pin } from './karteGemeinsam';
import { leafletLaden } from '../lib/leafletLaden';

export { KARTEN_STILE } from './karteGemeinsam';
export type { KartenSteuerung, Pin } from './karteGemeinsam';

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

function textKnoten(text: unknown): HTMLElement {
  const el = document.createElement('span');
  el.textContent = String(text == null ? '' : text);
  return el;
}

export const KarteWeb = forwardRef<KartenSteuerung, Props>(
  (
    {
      pins, aktiv, onPinPress, hoehe = 320, vollbild, onVollbild, eigenerStandort, pruefStilOffen,
      start, stilStart = 0, vorschau = false, onKarteTippen, vorschauLabel,
    },
    ref
  ) => {
    const behaelter = useRef<HTMLDivElement | null>(null);
    const karte = useRef<any>(null);
    const kacheln = useRef<any>(null);
    const ichNadeln = useRef<any[]>([]);
    const [bereit, setBereit] = useState(0);
    const [fehler, setFehler] = useState('');
    const [stilIndex, setStilIndex] = useState(stilStart);
    const stilRef = useRef(stilStart);
    stilRef.current = stilIndex;
    const [stilOffen, setStilOffen] = useState(Boolean(pruefStilOffen));
    const stil = KARTEN_STILE[stilIndex];
    const pinPress = useRef(onPinPress);
    pinPress.current = onPinPress;

    const mitte = start && Number.isFinite(start.lat) && Number.isFinite(start.lng)
      ? { lat: Number(start.lat), lng: Number(start.lng), zoom: Number(start.zoom) || 12 }
      : { lat: 51.5, lng: 10, zoom: 4 };

    /*
     * Wie in der App: die Karte wird neu aufgebaut, wenn sich Nadeln, der
     * aktive Pin, der Start oder die Vorschau aendern (dort entsteht dann ein
     * neues HTML). Der Stil bleibt dabei erhalten (stilRef).
     */
    const pinSchluessel = pins.map(p => `${p.id}|${p.lat}|${p.lng}|${p.name}|${p.farbe ?? ''}`).join(';');
    const startSchluessel = start ? `${start.lat}|${start.lng}|${start.zoom}` : '';

    useEffect(() => {
      let weg = false;
      let beobachter: ResizeObserver | null = null;
      leafletLaden().then((L) => {
        if (weg || !behaelter.current) return;
        const map = L.map(behaelter.current, {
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
        }).setView([mitte.lat, mitte.lng], mitte.zoom);
        const s = KARTEN_STILE[stilRef.current] ?? KARTEN_STILE[0];
        kacheln.current = L.tileLayer(s.url, { attribution: s.quelle, maxZoom: s.maxZoom }).addTo(map);
        for (const pin of pins) {
          const id = String(pin.id ?? '');
          const istAktiv = id === String(aktiv || '');
          const farbe = farbePruefen(pin.farbe);
          const nadel = L.circleMarker([Number(pin.lat), Number(pin.lng)], {
            radius: istAktiv ? 12 : 8,
            fillColor: istAktiv ? '#ff3b30' : farbe,
            color: '#fff',
            weight: 2.5,
            opacity: 1,
            fillOpacity: 1,
          }).bindPopup(textKnoten(pin.name)).addTo(map);
          if (istAktiv) {
            const schild = L.tooltip({ permanent: true, direction: 'top', offset: [0, -20], className: 'pin-label' });
            schild.setContent(textKnoten(pin.name));
            nadel.bindTooltip(schild);
          }
          nadel.on('click', () => pinPress.current?.(id));
        }
        karte.current = map;
        // Graue Kacheln nach Hoehen- oder Vollbildwechsel vermeiden.
        if (typeof ResizeObserver !== 'undefined') {
          beobachter = new ResizeObserver(() => map.invalidateSize());
          beobachter.observe(behaelter.current);
        }
        setFehler('');
        setBereit((n) => n + 1);
      }).catch((e: Error) => { if (!weg) setFehler(e.message); });
      return () => {
        weg = true;
        beobachter?.disconnect();
        ichNadeln.current = [];
        kacheln.current = null;
        karte.current?.remove();
        karte.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pinSchluessel, aktiv, startSchluessel, vorschau]);

    // Der eigene Ort haengt am Schalter im Screen, nicht an der Karte.
    const ichLat = eigenerStandort?.lat ?? null;
    const ichLng = eigenerStandort?.lng ?? null;
    useEffect(() => {
      const map = karte.current;
      const L = (window as any).L;
      if (!map || !L) return;
      ichNadeln.current.forEach((n) => map.removeLayer(n));
      ichNadeln.current = [];
      if (ichLat === null || ichLng === null) return;
      ichNadeln.current.push(L.circleMarker([ichLat, ichLng], {
        radius: 18, fillColor: '#0a84ff', stroke: false, fillOpacity: 0.2, interactive: false,
      }).addTo(map));
      ichNadeln.current.push(L.circleMarker([ichLat, ichLng], {
        radius: 8, fillColor: '#0a84ff', color: '#fff', weight: 3, opacity: 1, fillOpacity: 1,
      }).bindPopup('Du').addTo(map));
    }, [ichLat, ichLng, bereit]);

    const stilWaehlen = (index: number) => {
      const s = KARTEN_STILE[index];
      setStilIndex(index);
      setStilOffen(false);
      const map = karte.current;
      const L = (window as any).L;
      if (!map || !L) return;
      if (kacheln.current) map.removeLayer(kacheln.current);
      kacheln.current = L.tileLayer(s.url, { attribution: s.quelle, maxZoom: s.maxZoom }).addTo(map);
    };

    useImperativeHandle(ref, () => ({
      zoomAuf: (pinId: string) => {
        const pin = pins.find(p => p.id === pinId);
        if (pin) karte.current?.setView([Number(pin.lat), Number(pin.lng)], 16, { animate: true });
      },
      zuruecksetzen: () => {
        karte.current?.setView([mitte.lat, mitte.lng], mitte.zoom, { animate: true });
      },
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
            <Text style={styles.schildText}>{fehler}</Text>
          </View>
        )}

        {/* Vorschau: eine durchsichtige Flaeche ueber der ganzen Karte faengt
            den Tipp ab. Als echter Knopf statt als Klick auf die Karte,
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
            Karte - in der Karte selbst wuerden sie mitzoomen. */}
        {!vorschau && (
        <View style={styles.werkzeuge} pointerEvents="box-none">
          <View style={styles.zoomStack}>
            <Druck
              style={styles.werkzeug}
              onPress={() => karte.current?.zoomIn(1)}
              accessibilityLabel="Hineinzoomen"
            >
              <Ionicons name="add-outline" size={18} color="#1a1d21" />
            </Druck>
            <Druck
              style={styles.werkzeug}
              onPress={() => karte.current?.zoomOut(1)}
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
  flaeche: {
    flex: 1,
    backgroundColor: '#e8e8e8',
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
