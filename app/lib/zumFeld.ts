import { useEffect, useRef } from 'react';
import { Keyboard, Platform, type LayoutChangeEvent, type ScrollViewInstance } from 'react-native';

/**
 * Hält in einem Blatt das angetippte Feld über der Tastatur: geht sie auf,
 * schrumpft die Rollfläche, und das Feld lag dann unter „Speichern“ (iPhone SE)
 * oder unter der Tastatur (24.12.2026). Im Browser rollt der Browser selbst.
 *
 * `feld(key)` gehört an ein direktes Kind der ScrollView, `fokus(key)` ans Eingabefeld.
 */
export function useZumFeld(offen: boolean) {
  const rolle = useRef<ScrollViewInstance>(null);
  const oben = useRef<Record<string, number>>({});
  const imFokus = useRef<string | null>(null);
  const rollen = () => {
    const y = imFokus.current ? oben.current[imFokus.current] : undefined;
    if (Platform.OS !== 'web' && y !== undefined) rolle.current?.scrollTo({ y, animated: true });
  };
  // Erst wenn sie ganz da ist: vorher begrenzt iOS das Rollen auf die alte Höhe.
  useEffect(() => {
    if (!offen) return;
    const lauscher = Keyboard.addListener('keyboardDidShow', rollen);
    return () => lauscher.remove();
  }, [offen]);
  return {
    rolle,
    feld: (key: string) => ({ onLayout: (e: LayoutChangeEvent) => { oben.current[key] = e.nativeEvent.layout.y; } }),
    fokus: (key: string) => ({
      onFocus: () => { imFokus.current = key; rollen(); },
      onBlur: () => { if (imFokus.current === key) imFokus.current = null; },
    }),
  };
}
