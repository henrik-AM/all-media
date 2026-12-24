import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

/**
 * Wie viele Pixel die Bildschirmtastatur im Handy-Browser unten verdeckt.
 *
 * Safari und Chrome verkleinern beim Tippen nur den sichtbaren Ausschnitt
 * (visualViewport), nicht die Seite: ein Feld am unteren Rand läge darunter.
 * In der App immer 0 — dort übernimmt das KeyboardAvoidingView.
 */
export function useBrowserTastatur(): number {
  const [verdeckt, setVerdeckt] = useState(0);
  useEffect(() => {
    const sicht = Platform.OS === 'web' ? window.visualViewport : null;
    if (!sicht) return;
    const messen = () => {
      const rest = Math.round(window.innerHeight - sicht.height - sicht.offsetTop);
      // Kleinere Werte sind die ein- und ausfahrende Adressleiste oder Zoom.
      setVerdeckt(sicht.scale <= 1.05 && rest > 100 ? rest : 0);
    };
    messen();
    sicht.addEventListener('resize', messen);
    sicht.addEventListener('scroll', messen);
    return () => {
      sicht.removeEventListener('resize', messen);
      sicht.removeEventListener('scroll', messen);
    };
  }, []);
  return verdeckt;
}
