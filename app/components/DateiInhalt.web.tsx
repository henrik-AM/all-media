import React from 'react';
import type { GeoeffnetesDokument } from '../lib/dokument';

/**
 * Im Browser nur PDF: Die blob:-Adresse trägt den Typ application/pdf, den
 * lib/dokument.ts nach dem Kopf der Datei setzt, nie nach Angabe des Absenders.
 */
export function DateiInhalt({ datei }: { datei: GeoeffnetesDokument; onFehler: () => void }) {
  return (
    <iframe
      data-testid="datei-inhalt"
      title={datei.name}
      src={datei.uri}
      style={{ flex: 1, width: '100%', height: '100%', border: 0, background: '#fff' }}
    />
  );
}
