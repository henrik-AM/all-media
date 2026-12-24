import React from 'react';
import { WebView as WebViewRoh } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';
import type { GeoeffnetesDokument } from '../lib/dokument';

// Dieselbe Typ-Begradigung wie in KarteWeb.tsx.
const WebView = WebViewRoh as unknown as React.ComponentType<WebViewProps>;

/** iOS zeigt PDF und Office selbst an. Ohne Skripte, ohne Netz, nur diese eine Datei. */
export function DateiInhalt({ datei, onFehler }: { datei: GeoeffnetesDokument; onFehler: () => void }) {
  return (
    <WebView
      testID="datei-inhalt"
      style={{ flex: 1, backgroundColor: '#fff' }}
      source={{ uri: datei.uri }}
      originWhitelist={['file://*', 'about:*']}
      allowingReadAccessToURL={datei.uri}
      javaScriptEnabled={false}
      domStorageEnabled={false}
      incognito
      onShouldStartLoadWithRequest={(r) => r.url.startsWith('file://') || r.url.startsWith('about:')}
      onError={onFehler}
    />
  );
}
