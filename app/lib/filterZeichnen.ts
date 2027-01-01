import { filterZu } from '../constants/filter';

/**
 * Der Filter als Zeichenbefehle für ein Canvas — dieselben Flächen wie
 * FilterUeberlagerung (components/FilterBild.tsx), damit das gespeicherte Bild
 * aussieht wie die Vorschau. Läuft im Browser direkt und in der App in einer
 * unsichtbaren WebView; deshalb Zahlen und kein React.
 */
export interface FilterFlaeche { farbe: string; deckung: number; modus?: 'saturation'; x: number; y: number; w: number; h: number }

export function filterFlaechen(filter: string): FilterFlaeche[] {
  const f = filterZu(filter);
  const ecke = f.ecken ?? 0;
  return [
    ...(f.staerke > 0 ? [{ farbe: f.ton, deckung: f.staerke, modus: f.modus, x: 0, y: 0, w: 1, h: 1 }] : []),
    ...(ecke ? [
      { farbe: '#000', deckung: ecke, x: 0, y: 0, w: 1, h: 0.16 },
      { farbe: '#000', deckung: ecke, x: 0, y: 0.84, w: 1, h: 0.16 },
      { farbe: '#000', deckung: ecke, x: 0, y: 0, w: 0.1, h: 1 },
      { farbe: '#000', deckung: ecke, x: 0.9, y: 0, w: 0.1, h: 1 },
    ] : []),
  ];
}

/** Als Text, weil dieselbe Funktion auch in die WebView wandert. */
export const ZEICHNEN = `function(bild, flaechen, qualitaet) {
  var c = document.createElement('canvas');
  c.width = bild.naturalWidth; c.height = bild.naturalHeight;
  var g = c.getContext('2d');
  g.drawImage(bild, 0, 0);
  flaechen.forEach(function (f) {
    g.globalCompositeOperation = f.modus || 'source-over';
    g.globalAlpha = f.deckung; g.fillStyle = f.farbe;
    g.fillRect(f.x * c.width, f.y * c.height, f.w * c.width, f.h * c.height);
  });
  return c.toDataURL('image/jpeg', qualitaet);
}`;
