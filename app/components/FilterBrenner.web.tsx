import { forwardRef, useImperativeHandle } from 'react';
import { filterFlaechen } from '../lib/filterZeichnen';

export interface Brenner {
  brennen: (uri: string, filter: string) => Promise<string>;
}

/** Im Browser zeichnet das Canvas der Seite selbst (siehe FilterBrenner.tsx). */
export const FilterBrenner = forwardRef<Brenner>(function FilterBrenner(_props, ref) {
  useImperativeHandle(ref, () => ({
    async brennen(uri, filter) {
      const flaechen = filterFlaechen(filter);
      if (!flaechen.length) return uri;
      const bild = new Image();
      bild.src = uri;
      await bild.decode();
      const c = document.createElement('canvas');
      c.width = bild.naturalWidth;
      c.height = bild.naturalHeight;
      const g = c.getContext('2d')!;
      g.drawImage(bild, 0, 0);
      for (const f of flaechen) {
        g.globalCompositeOperation = f.modus ?? 'source-over';
        g.globalAlpha = f.deckung;
        g.fillStyle = f.farbe;
        g.fillRect(f.x * c.width, f.y * c.height, f.w * c.width, f.h * c.height);
      }
      const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
      if (!blob) throw new Error('Bild leer');
      return URL.createObjectURL(blob);
    },
  }), []);
  return null;
});
