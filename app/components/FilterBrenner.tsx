import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView as WebViewRoh } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import { filterFlaechen, ZEICHNEN } from '../lib/filterZeichnen';
import { passFaktor } from '../lib/medienBearbeitung';
import { wegwerfen } from '../lib/videoSchnitt';

const WebView = WebViewRoh as unknown as React.ComponentClass<WebViewProps>;

export interface Brenner {
  /** Gibt ein neues JPEG mit eingerechnetem Filter zurück. */
  brennen: (uri: string, filter: string) => Promise<string>;
}
interface Auftrag { nr: number; html: string; fertig: (daten: string) => void; fehler: (e: Error) => void }

/**
 * Kasten 9.6: Ein Foto in Chat oder Beitrag hat kein Feld für den Filter — er
 * muss ins Bild. React Native kann das nicht selbst, expo-image-manipulator
 * auch nicht; die ohnehin eingebaute WebView hat ein Canvas. Sie lädt nichts
 * aus dem Netz, das Bild steckt als Daten in der Seite.
 */
export const FilterBrenner = forwardRef<Brenner>(function FilterBrenner(_props, ref) {
  const [auftrag, setAuftrag] = useState<Auftrag | null>(null);
  const offen = useRef<Auftrag | null>(null);
  offen.current = auftrag;
  useEffect(() => () => offen.current?.fehler(new Error('Kamera geschlossen')), []);

  useImperativeHandle(ref, () => ({
    async brennen(uri, filter) {
      const flaechen = filterFlaechen(filter);
      if (!flaechen.length) return uri;
      const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
      const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
      let bild = await ImageManipulator.manipulate(uri).renderAsync();
      // Eine größere Zeichenfläche bleibt in der WebView leer (OF Allein 16).
      const f = passFaktor(bild.width, bild.height);
      if (f < 1) {
        const gross = bild;
        bild = await ImageManipulator.manipulate(uri).resize({ width: Math.floor(gross.width * f), height: Math.floor(gross.height * f) }).renderAsync();
        gross.release?.();
      }
      // saveAsync legt immer auch eine Datei an; gebraucht wird nur ihr Inhalt.
      const { base64, uri: zwischendatei } = await bild.saveAsync({ base64: true, compress: 0.92, format: SaveFormat.JPEG });
      wegwerfen(zwischendatei);
      bild.release?.();
      const html = `<html><body><img id="b" src="data:image/jpeg;base64,${base64}"><script>
        var zeichnen = ${ZEICHNEN};
        var b = document.getElementById('b');
        function los() { try { window.ReactNativeWebView.postMessage(zeichnen(b, ${JSON.stringify(flaechen)}, 0.9)); } catch (e) { window.ReactNativeWebView.postMessage('fehler ' + e.message); } }
        if (b.complete && b.naturalWidth) los(); else { b.onload = los; b.onerror = function () { window.ReactNativeWebView.postMessage('fehler Bild'); }; }
      </script></body></html>`;
      const daten = await new Promise<string>((fertig, fehler) => {
        const uhr = setTimeout(() => fehler(new Error('Zeit abgelaufen')), 30000);
        setAuftrag({
          nr: Date.now(), html,
          fertig: (d) => { clearTimeout(uhr); fertig(d); },
          fehler: (e) => { clearTimeout(uhr); fehler(e); },
        });
      }).finally(() => setAuftrag(null));
      const datei = new File(Paths.cache, `filter-${Date.now()}.jpg`);
      await datei.write(daten.slice(daten.indexOf(',') + 1), { encoding: 'base64' });
      return datei.uri;
    },
  }), []);

  if (!auftrag) return null;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', width: 2, height: 2, opacity: 0.01 }}>
      <WebView
        key={auftrag.nr}
        source={{ html: auftrag.html }}
        originWhitelist={['about:blank']}
        javaScriptEnabled
        incognito
        onMessage={(e) => {
          const d = e.nativeEvent.data;
          if (d.startsWith('data:image/jpeg')) auftrag.fertig(d);
          else auftrag.fehler(new Error(d));
        }}
        onError={() => auftrag.fehler(new Error('Seite nicht geladen'))}
      />
    </View>
  );
});
