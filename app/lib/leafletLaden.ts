/*
 * Leaflet im Browser: einmal laden, dann fuer alle Karten der Seite. Nur von
 * `.web.tsx`-Dateien benutzt; die App laedt Leaflet in ihrer WebView.
 *
 * Warum kein WebView-Ersatz per iframe: Eine `srcdoc`-Seite erbt die CSP der
 * Website (`script-src 'self'`), ihr eingebettetes Skript wuerde geblockt.
 * Deshalb kommt Leaflet als normales Skript vom eigenen Server in dieselbe
 * Seite, wie auf der alten Website (web/public/index.html). Paket B Teil 2.
 */
import { LEAFLET_CSS, LEAFLET_JS } from '../components/karteGemeinsam';

let laden: Promise<any> | null = null;

/** Die Stile fuer das Namensschild am aktiven Pin (in der App stehen sie im HTML der WebView). */
const STIL = `
.am-karte .leaflet-popup-content { font-size: 14px; }
.am-karte .leaflet-control-attribution { font-size: 9px; }
.am-karte .pin-label { background-color: rgba(0,0,0,0.7); color: white; font-size: 12px; font-weight: 600; padding: 4px 8px; border-radius: 4px; border: none; }
.am-karte .pin-label::before { border-top-color: rgba(0,0,0,0.7); }
`;

export function leafletLaden(): Promise<any> {
  const w = window as any;
  if (w.L?.map) return Promise.resolve(w.L);
  if (laden) return laden;
  laden = new Promise((fertig, fehler) => {
    if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
      const css = document.createElement('link');
      css.rel = 'stylesheet';
      css.href = LEAFLET_CSS;
      document.head.appendChild(css);
      const stil = document.createElement('style');
      stil.textContent = STIL;
      document.head.appendChild(stil);
    }
    const skript = document.createElement('script');
    skript.src = LEAFLET_JS;
    skript.async = true;
    skript.onload = () => (w.L?.map ? fertig(w.L) : fehler(new Error('Leaflet fehlt')));
    skript.onerror = () => {
      laden = null; // naechster Versuch darf neu laden
      fehler(new Error('Die Karte ließ sich nicht laden'));
    };
    document.head.appendChild(skript);
  });
  return laden;
}
