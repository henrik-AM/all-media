/*
 * Alert im Browser (Paket B Teil 2, 15.12.2026): react-native-web liefert ein
 * leeres `Alert.alert`. Hier mit den Browser-Dialogen nachgebaut:
 *  - kein oder ein Knopf: window.alert, danach dessen onPress
 *  - ein Abbrechen-Knopf und eine Aktion: window.confirm → Aktion oder Abbrechen
 *  - mehr Aktionen: nacheinander per confirm angeboten (erste Zusage gilt)
 * Gegenstück: rueckfrage.ts (App: Alert aus react-native).
 */
import type { AlertButton } from 'react-native';

function alertWeb(titel: string, text?: string, knoepfe?: AlertButton[]) {
  const inhalt = [titel, text].filter(Boolean).join('\n\n');
  const liste = knoepfe ?? [];
  const abbrechen = liste.find((k) => k.style === 'cancel');
  const aktionen = liste.filter((k) => k !== abbrechen);
  if (aktionen.length === 0) {
    window.alert(inhalt);
    abbrechen?.onPress?.();
    return;
  }
  if (aktionen.length === 1 && !abbrechen) {
    window.alert(inhalt);
    aktionen[0].onPress?.();
    return;
  }
  for (const k of aktionen) {
    const frage = aktionen.length === 1 ? inhalt : `${inhalt}\n\n→ ${k.text ?? 'OK'}?`;
    if (window.confirm(frage)) {
      k.onPress?.();
      return;
    }
  }
  abbrechen?.onPress?.();
}

export const Alert = { alert: alertWeb };
